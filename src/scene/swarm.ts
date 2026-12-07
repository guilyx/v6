import * as THREE from "three";

type V3 = [number, number, number];
const v = (a: V3) => new THREE.Vector3(...a);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

export type Swarm = ReturnType<typeof buildSwarm>;

/** A flock of lights over the city: it wanders, and in the story it holds a grid, loses one, and goes back for it. */
export function buildSwarm() {
  const N = 96;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const center = v([-4, 9, -55]);
  for (let i = 0; i < N; i++) {
    pos.set([center.x + (hash(i) - 0.5) * 26, center.y + (hash(i + 50) - 0.5) * 8, center.z + (hash(i + 99) - 0.5) * 12], i * 3);
    vel.set([(hash(i + 3) - 0.5) * 3, 0, (hash(i + 7) - 0.5) * 2], i * 3);
    col.set([0.85, 0.93, 1], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  const uniforms = { uScale: { value: 300 } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: /* glsl */ `attribute vec3 aColor; uniform float uScale; varying vec3 vC;
        void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(2.0, 0.36 * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC * 1.5 * smoothstep(0.5, 0.1, d), 1.0); }`,
    }),
  );
  points.frustumCulled = false;
  // the grid they hold in "the fall": 12 × 6, facing the window
  const slots: THREE.Vector3[] = [];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 12; x++) slots.push(v([center.x - 11 + x * 2, center.y + 5 - y * 2, center.z]));
  const FALLEN = 41;
  const RESCUE = [40, 42, 29, 53];
  const from = new Float32Array(N * 3);

  return {
    points,
    /** Point size follows the lens: h is the drawing buffer's height in pixels. */
    setScale(fov: number, h: number) {
      uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
    },
    flock(dt: number, t: number) {
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        let ax = 0;
        let ay = 0;
        let az = 0;
        let n = 0;
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (let j = 0; j < N; j++) {
          if (j === i) continue;
          const q = j * 3;
          const dx = pos[q] - pos[o];
          const dy = pos[q + 1] - pos[o + 1];
          const dz = pos[q + 2] - pos[o + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 25) continue;
          n++;
          cx += dx;
          cy += dy;
          cz += dz;
          ax += (vel[q] - vel[o]) * 0.5;
          ay += (vel[q + 1] - vel[o + 1]) * 0.5;
          az += (vel[q + 2] - vel[o + 2]) * 0.5;
          if (d2 < 2) {
            ax -= dx * 2;
            ay -= dy * 2;
            az -= dz * 2;
          }
        }
        if (n) {
          ax = ax / n + (cx / n) * 0.3;
          ay = ay / n + (cy / n) * 0.3;
          az = az / n + (cz / n) * 0.3;
        }
        ax += (center.x - pos[o]) * 0.04 + Math.cos(t * 0.2) * 0.6;
        ay += (center.y - pos[o + 1]) * 0.12;
        az += (center.z - pos[o + 2]) * 0.05 + Math.sin(t * 0.2) * 0.4;
        vel[o] += ax * dt;
        vel[o + 1] += ay * dt;
        vel[o + 2] += az * dt;
        const sp = Math.hypot(vel[o], vel[o + 1], vel[o + 2]);
        const k = sp > 6 ? 6 / sp : sp < 2 ? 2 / (sp + 1e-6) : 1;
        vel[o] *= k;
        vel[o + 1] *= k;
        vel[o + 2] *= k;
        pos[o] += vel[o] * dt;
        pos[o + 1] += vel[o + 1] * dt;
        pos[o + 2] += vel[o + 2] * dt;
        col.set([0.85, 0.93, 1], o);
      }
      from.set(pos);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
    },
    /** u: 0..1 through the shot. They form a grid, one falls, its neighbours dive after it and carry it back. */
    fall(u: number, t: number) {
      const gather = smooth(0, 0.2, u);
      const tf = 0.28;
      const low = slots[FALLEN].clone().add(v([0.8, -9, 0]));
      const back = smooth(0.64, 0.94, u);
      const s0 = Math.min(1, Math.max(0, (u - tf) / 0.18));
      const down = slots[FALLEN].clone().lerp(low, s0 * s0).add(v([Math.sin(t * 9) * 0.25 * s0 * (1 - back), 0, 0]));
      const fallen = down.clone().lerp(slots[FALLEN], back);
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        let target: THREE.Vector3;
        let c: V3 = [0.85, 0.93, 1];
        if (i < slots.length) target = slots[i].clone().add(v([Math.sin(t * 1.3 + i) * 0.08, Math.cos(t * 1.7 + i) * 0.08, 0]));
        else target = v([center.x + 14 + (i % 4) * 1.2, center.y - 2 + Math.floor((i - 72) / 4) * 1.2, center.z + 4]);
        if (i === FALLEN && u > tf) {
          target = fallen;
          c = back > 0.5 ? [0.85, 0.93, 1] : [1, 0.15, 0.1];
        }
        const r = RESCUE.indexOf(i);
        if (r >= 0) {
          const k = smooth(0.4, 0.6, u) * (1 - back);
          const near = fallen.clone().add(v([Math.cos(r * 1.57) * 0.9, Math.sin(r * 1.57) * 0.9, 0]));
          target = target.clone().lerp(near, k);
          if (k > 0.02) c = [1, 0.7, 0.3];
        }
        const p = v([from[o], from[o + 1], from[o + 2]]).lerp(target, gather);
        pos.set([p.x, p.y, p.z], o);
        col.set(c, o);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
    },
  };
}
