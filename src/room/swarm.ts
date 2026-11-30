import * as THREE from "three";
import { PIXEL, rng } from "./toon";

// The swarm outside the window. Each light is a drone. They flock (boids, nearest neighbours only), or they
// hold a formation drawn on a grid, which makes them pixels: names, a rating, a sprite, an eye that follows
// the cursor. A drone can fail; the nearest spare takes its slot.

export type SwarmMode = "flock" | "name" | "eye" | "rating" | "time" | "robot" | "heart" | "hi";

const N = 300;
const GRID = 0.36; // metres between "pixels"

export interface Swarm {
  points: THREE.Points;
  update(dt: number, t: number, pointer: THREE.Vector2): void;
  set(mode: SwarmMode, hold?: number): void;
  drop(): void;
  setRating(r: number): void;
  setPixelScale(px: number): void;
}

const SPRITES: Record<string, string[]> = {
  robot: [
    "......#.......",
    "......#.......",
    "..##########..",
    ".############.",
    ".##..####..##.",
    ".##..####..##.",
    ".############.",
    ".###......###.",
    ".############.",
    "...##....##...",
    "..####..####..",
  ],
  heart: [
    "..###...###..",
    ".#####.#####.",
    "#############",
    "#############",
    ".###########.",
    "..#########..",
    "...#######...",
    "....#####....",
    ".....###.....",
    "......#......",
  ],
};

/** Rasterise text with the pixel font; every lit pixel is a cell. */
function textCells(lines: string[], px = 16): [number, number][] {
  const c = document.createElement("canvas");
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.font = `${px}px ${PIXEL}`;
  const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 2;
  const h = lines.length * (px + 3);
  c.width = w;
  c.height = h;
  g.font = `${px}px ${PIXEL}`;
  g.fillStyle = "#fff";
  g.textBaseline = "top";
  lines.forEach((l, i) => {
    const lw = g.measureText(l).width;
    g.fillText(l, Math.round((w - lw) / 2), i * (px + 3));
  });
  const data = g.getImageData(0, 0, w, h).data;
  const cells: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 140) cells.push([x - w / 2, h / 2 - y]);
  return cells;
}

function spriteCells(rows: string[]): [number, number][] {
  const cells: [number, number][] = [];
  const h = rows.length;
  const w = rows[0].length;
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && cells.push([(x - w / 2) * 1.6, (h / 2 - y) * 1.6])));
  return cells;
}

export function buildSwarm(camPos: THREE.Vector3): Swarm {
  const r = rng(42);
  // The plane the formations are drawn on: out past the window, facing the desk.
  const center = new THREE.Vector3(-9.5, 8.0, -62);
  const normal = camPos.clone().sub(center).normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right).normalize();

  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const tgt = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const tcol = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const phase = new Float32Array(N);
  const has = new Uint8Array(N); // 1 = holds a slot in the formation
  const state = new Uint8Array(N); // 0 ok, 1 falling, 2 gone
  const slotOf = new Int32Array(N).fill(-1);

  for (let i = 0; i < N; i++) {
    pos[i * 3] = center.x + (r() - 0.5) * 30;
    pos[i * 3 + 1] = center.y + (r() - 0.5) * 10;
    pos[i * 3 + 2] = center.z + (r() - 0.5) * 16;
    vel[i * 3] = (r() - 0.5) * 4;
    vel[i * 3 + 2] = (r() - 0.5) * 2;
    col.set([0.9, 0.95, 1], i * 3);
    tcol.set([0.9, 0.95, 1], i * 3);
    size[i] = 1;
    phase[i] = r() * 100;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  const uniforms = { uTime: { value: 0 }, uScale: { value: 400 } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aPhase;
        uniform float uTime; uniform float uScale;
        varying vec3 vC; varying float vS;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // the anti-collision strobe: a short flash now and then
          float strobe = step(0.985, fract(uTime * 0.7 + aPhase));
          vC = aColor * (1.0 + strobe * 1.5);
          vS = aSize;
          gl_PointSize = max(1.5, aSize * uScale * 0.34 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vS;
        void main(){
          if (vS < 0.01) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.12, d);
          gl_FragColor = vec4(vC * 2.2 * core, 1.0);
        }
      `,
    }),
  );
  points.frustumCulled = false;

  let mode: SwarmMode = "hi";
  let slots: THREE.Vector3[] = [];
  let slotCol: [number, number, number][] = [];
  let rating = 3;
  let autoAt = 0;
  let holdUntil = 0;
  let seq = 0;
  const AUTO: [SwarmMode, number][] = [
    ["flock", 9],
    ["name", 7],
    ["flock", 10],
    ["eye", 12],
    ["flock", 9],
    ["rating", 6],
    ["flock", 9],
    ["robot", 7],
    ["flock", 9],
    ["time", 6],
    ["flock", 9],
    ["heart", 6],
  ];

  const toWorld = (u: number, v: number, depth = 0) =>
    center.clone().addScaledVector(right, u).addScaledVector(up, v).addScaledVector(normal, depth);

  function layout(cells: [number, number][], color: [number, number, number], scale = GRID): void {
    let c = cells;
    if (c.length > N - 12) {
      // too many pixels: keep an even subset
      const step = c.length / (N - 12);
      c = Array.from({ length: N - 12 }, (_, k) => c[Math.floor(k * step)]);
    }
    slots = c.map(([x, y]) => toWorld(x * scale, y * scale, (r() - 0.5) * 0.3));
    slotCol = c.map(() => color);
    assign();
  }

  /** Hand out slots: sort both drones and slots left to right, so the morph reads as a sweep. */
  function assign(): void {
    has.fill(0);
    slotOf.fill(-1);
    const alive = [...Array(N).keys()].filter((i) => state[i] === 0);
    const proj = (i: number) => (pos[i * 3] - center.x) * right.x + (pos[i * 3 + 2] - center.z) * right.z;
    alive.sort((a, b) => proj(a) - proj(b));
    const order = slots.map((_, k) => k).sort((a, b) => slots[a].dot(right) - slots[b].dot(right));
    // spread the drones evenly over the slots so spares are scattered, not all on one side
    const n = Math.min(order.length, alive.length);
    for (let k = 0; k < n; k++) {
      const i = alive[Math.floor((k * alive.length) / n)];
      const s = order[k];
      has[i] = 1;
      slotOf[i] = s;
      tgt.set([slots[s].x, slots[s].y, slots[s].z], i * 3);
      tcol.set(slotCol[s], i * 3);
    }
    for (let i = 0; i < N; i++) if (!has[i] && state[i] === 0) tcol.set([0.45, 0.5, 0.75], i * 3);
  }

  function eyeSlots(pointer: THREE.Vector2, t: number): void {
    const W = 9.5;
    const H = 3.6;
    const blinkT = t % 5.3;
    const lid = blinkT < 0.16 ? 0.08 : 1;
    const pts: [number, number][] = [];
    const c: [number, number, number][] = [];
    for (let k = 0; k <= 36; k++) {
      const s = -1 + (2 * k) / 36;
      const y = H * (1 - s * s) * lid;
      pts.push([W * s, y], [W * s, -y]);
      c.push([1, 0.97, 0.92], [1, 0.97, 0.92]);
    }
    const ix = THREE.MathUtils.clamp(pointer.x, -1, 1) * W * 0.42;
    const iy = THREE.MathUtils.clamp(pointer.y, -1, 1) * H * 0.35 * lid;
    const R = 2.4 * Math.min(1, lid * 1.5);
    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * Math.PI * 2;
      pts.push([ix + Math.cos(a) * R, iy + Math.sin(a) * R * lid]);
      c.push([0.45, 0.95, 1]);
    }
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const rr = k === 0 ? 0 : 0.75;
      pts.push([ix + Math.cos(a) * rr, iy + Math.sin(a) * rr * lid]);
      c.push([1, 0.18, 0.15]);
    }
    if (slots.length !== pts.length) {
      slots = pts.map(([x, y]) => toWorld(x, y));
      slotCol = c;
      assign();
      return;
    }
    pts.forEach(([x, y], k) => slots[k].copy(toWorld(x, y)));
    for (let i = 0; i < N; i++) {
      const s = slotOf[i];
      if (s >= 0) tgt.set([slots[s].x, slots[s].y, slots[s].z], i * 3);
    }
  }

  function apply(m: SwarmMode): void {
    mode = m;
    if (m === "flock") {
      slots = [];
      has.fill(0);
      slotOf.fill(-1);
      for (let i = 0; i < N; i++) if (state[i] === 0) tcol.set([0.9, 0.95, 1], i * 3);
      return;
    }
    if (m === "name") layout(textCells(["ERWIN"], 16), [1, 0.92, 0.78], 0.5);
    if (m === "hi") layout(textCells(["HI."], 16), [1, 0.92, 0.78], 0.62);
    if (m === "rating") layout(textCells(["YOU", `★${rating.toFixed(1)}`], 16), [1, 0.86, 0.42], 0.4);
    if (m === "time") {
      const t = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dubai" }).format(new Date());
      layout(textCells([t], 16), [0.55, 0.95, 1], 0.46);
    }
    if (m === "robot") layout(spriteCells(SPRITES.robot), [0.9, 0.95, 1], 0.42);
    if (m === "heart") layout(spriteCells(SPRITES.heart), [1, 0.4, 0.7], 0.42);
    if (m === "eye") {
      slots = [];
      eyeSlots(new THREE.Vector2(), 1);
    }
    if (m === "robot") {
      // two red eyes
      slots.forEach((s, k) => {
        const u = s.clone().sub(center).dot(right);
        const v = s.clone().sub(center).dot(up);
        if (v > 0.2 && v < 2.2 && Math.abs(Math.abs(u) - 3.5) < 1.2) slotCol[k] = [1, 0.2, 0.15];
      });
      assign();
    }
  }

  const tmp = new THREE.Vector3();
  let spareTimer = 0;

  return {
    points,
    set(m, hold = 20) {
      apply(m);
      holdUntil = performance.now() / 1000 + hold;
    },
    setRating(v) {
      rating = v;
    },
    setPixelScale(px) {
      uniforms.uScale.value = px;
    },
    drop() {
      // a drone holding a slot if there is one, otherwise any
      const cands = [...Array(N).keys()].filter((i) => state[i] === 0 && (has[i] || !slots.length));
      if (!cands.length) return;
      const i = cands[Math.floor(r() * cands.length)];
      state[i] = 1;
      tcol.set([1, 0.15, 0.1], i * 3);
      col.set([1, 0.15, 0.1], i * 3);
      vel[i * 3 + 1] = 1.5;
      const s = slotOf[i];
      has[i] = 0;
      slotOf[i] = -1;
      if (s >= 0) {
        // the nearest spare goes for the gap after a beat
        setTimeout(() => {
          let best = -1;
          let bd = Infinity;
          for (let j = 0; j < N; j++) {
            if (state[j] || has[j]) continue;
            const d = tmp.set(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]).distanceToSquared(slots[s] ?? center);
            if (d < bd) {
              bd = d;
              best = j;
            }
          }
          if (best >= 0 && slots[s]) {
            has[best] = 1;
            slotOf[best] = s;
            tgt.set([slots[s].x, slots[s].y, slots[s].z], best * 3);
            tcol.set(slotCol[s], best * 3);
            col.set([0.4, 1, 0.55], best * 3);
          }
        }, 450);
      }
    },
    update(dt, t, pointer) {
      uniforms.uTime.value = t;
      const now = performance.now() / 1000;
      if (now > holdUntil && now > autoAt) {
        const [m, d] = AUTO[seq++ % AUTO.length];
        apply(m);
        autoAt = now + d;
      }
      if (mode === "eye") eyeSlots(pointer, t);

      // the fallen come back from below after a while
      spareTimer += dt;
      if (spareTimer > 1) {
        spareTimer = 0;
        for (let i = 0; i < N; i++)
          if (state[i] === 2 && r() < 0.12) {
            state[i] = 0;
            pos.set([center.x + (r() - 0.5) * 20, -18, center.z + (r() - 0.5) * 10], i * 3);
            vel.set([0, 3, 0], i * 3);
            tcol.set([0.45, 0.5, 0.75], i * 3);
            size[i] = 1;
          }
      }

      const k = 3.2;
      const damp = 2 * Math.sqrt(k) * 0.85;
      const h = Math.min(dt, 1 / 30);
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        if (state[i] === 2) continue;
        let ax = 0;
        let ay = 0;
        let az = 0;
        const px = pos[o];
        const py = pos[o + 1];
        const pz = pos[o + 2];
        if (state[i] === 1) {
          ay = -9.8;
          ax = Math.sin(t * 9 + i) * 2;
          if (py < -22) {
            state[i] = 2;
            size[i] = 0;
          }
        } else if (has[i]) {
          const wob = 0.08;
          ax = k * (tgt[o] + Math.sin(t * 1.3 + phase[i]) * wob - px) - damp * vel[o];
          ay = k * (tgt[o + 1] + Math.cos(t * 1.7 + phase[i]) * wob - py) - damp * vel[o + 1];
          az = k * (tgt[o + 2] - pz) - damp * vel[o + 2];
        } else {
          // boids: separation, alignment, cohesion, from neighbours within reach
          let cx = 0;
          let cy = 0;
          let cz = 0;
          let vx = 0;
          let vy = 0;
          let vz = 0;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let n = 0;
          for (let j = 0; j < N; j++) {
            if (j === i || state[j] || has[j]) continue;
            const q = j * 3;
            const dx = pos[q] - px;
            const dy = pos[q + 1] - py;
            const dz = pos[q + 2] - pz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > 16) continue;
            n++;
            cx += dx;
            cy += dy;
            cz += dz;
            vx += vel[q];
            vy += vel[q + 1];
            vz += vel[q + 2];
            if (d2 < 1.4) {
              const inv = 1 / (d2 + 0.05);
              sx -= dx * inv;
              sy -= dy * inv;
              sz -= dz * inv;
            }
          }
          if (n) {
            ax += (cx / n) * 0.35 + (vx / n - vel[o]) * 0.9 + sx * 1.4;
            ay += (cy / n) * 0.35 + (vy / n - vel[o + 1]) * 0.9 + sy * 1.4;
            az += (cz / n) * 0.35 + (vz / n - vel[o + 2]) * 0.9 + sz * 1.4;
          }
          // stay in the window's view: a soft box around the formation plane, and a slow swirl
          const ox = px - center.x;
          const oy = py - center.y;
          const oz = pz - (center.z - (slots.length ? 14 : 0));
          ax += -ox * (Math.abs(ox) > 13 ? 0.9 : 0.06) + Math.cos(t * 0.15) * 0.8;
          ay += -oy * (Math.abs(oy) > 5 ? 1.2 : 0.1);
          az += -oz * (Math.abs(oz) > 8 ? 0.9 : 0.08) + Math.sin(t * 0.15) * 0.6;
        }
        let nvx = vel[o] + ax * h;
        let nvy = vel[o + 1] + ay * h;
        let nvz = vel[o + 2] + az * h;
        if (!has[i] && state[i] === 0) {
          const sp = Math.hypot(nvx, nvy, nvz);
          const lo = 2.2;
          const hi = 6.5;
          const f = sp < lo ? lo / (sp + 1e-6) : sp > hi ? hi / sp : 1;
          nvx *= f;
          nvy *= f;
          nvz *= f;
        }
        vel[o] = nvx;
        vel[o + 1] = nvy;
        vel[o + 2] = nvz;
        pos[o] = px + nvx * h;
        pos[o + 1] = py + nvy * h;
        pos[o + 2] = pz + nvz * h;
        // colours ease toward their target
        const e = Math.min(1, h * 2.5);
        col[o] += (tcol[o] - col[o]) * e;
        col[o + 1] += (tcol[o + 1] - col[o + 1]) * e;
        col[o + 2] += (tcol[o + 2] - col[o + 2]) * e;
        size[i] = has[i] ? 1.35 : slots.length ? 0.55 : 0.8;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
    },
  };
}
