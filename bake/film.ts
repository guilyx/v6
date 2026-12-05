import "./fonts.css";
import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import story from "../src/story.json";
import { buildDesk } from "./desk";
import { buildPost } from "./lib/post";
import { buildOutside } from "./lib/sky";
import { lightRoom } from "./lib/light";
import { KUFI, MINCHO, PIXEL, box, cyl, glow, place, rbox, toon } from "./lib/toon";

// The opening: a short noir film rendered frame by frame from the same scene as the hero. One shot per
// narration line (timings from src/story.json), three looks (film, CCTV, thermal vision), rain on the glass,
// overlays drawn in 2D on top. scripts/film.mjs opens bake/film.html, asks for every frame in order, and
// encodes them with the narration.

export const FPS = 24;
const W = 960;
const H = 540;
const T = story.duration;
type V3 = [number, number, number];
const v = (a: V3) => new THREE.Vector3(...a);
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

// ── the looks: film (noir: grain, rain on the glass), CCTV (mono green, barrel, noise), thermal ──
const Look = {
  uniforms: { tDiffuse: { value: null }, uMode: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 }, uRain: { value: 0 }, uRes: { value: new THREE.Vector2(W, H) } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uMode; uniform float uTime; uniform float uFade; uniform float uRain; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float lum(vec2 uv){ return dot(texture2D(tDiffuse, uv).rgb, vec3(0.299, 0.587, 0.114)); }
    // drops on the glass bend what's behind them; a few run down
    vec2 rain(vec2 uv, out float wet){
      float asp = uRes.x / uRes.y;
      vec2 off = vec2(0.0); wet = 0.0;
      for (int l = 0; l < 2; l++){
        float sc = l == 0 ? 11.0 : 23.0;
        vec2 p = uv * vec2(asp, 1.0) * sc;
        vec2 id = floor(p); vec2 f = fract(p) - 0.5;
        vec2 c = vec2(hash(id), hash(id + 17.3)) - 0.5;
        c *= 0.6;
        float r = 0.07 + 0.13 * hash(id + 3.1);
        float on = step(0.45, hash(id + 7.7));
        vec2 d = f - c;
        float k = smoothstep(r, r * 0.6, length(d * vec2(1.0, 0.85))) * on;
        off += d / r * k * (l == 0 ? 0.012 : 0.006);
        wet += k;
      }
      // runners: one per column, sliding down, a trail above
      vec2 q = uv * vec2(asp * 16.0, 1.0);
      float col = floor(q.x);
      float run = step(0.72, hash(vec2(col, 4.0)));
      float y = 1.0 - fract(uTime * (0.04 + 0.08 * hash(vec2(col, 9.0))) + hash(vec2(col, 2.0)));
      float x = fract(q.x) - 0.5 + sin(uv.y * 40.0 + col) * 0.06;
      float head = smoothstep(0.012, 0.0, length(vec2(x / (asp * 16.0) * 1.0, (uv.y - y)))) ;
      float trail = smoothstep(0.08, 0.0, abs(x)) * step(y, uv.y) * smoothstep(y + 0.25, y, uv.y) * 0.35;
      off += vec2(x * 0.02, 0.01) * (head + trail) * run;
      wet += (head + trail) * run;
      return off;
    }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv * 2.0 - 1.0;
      if (uMode > 0.5 && uMode < 1.5) { c *= 1.0 + 0.09 * dot(c, c); uv = c * 0.5 + 0.5; }
      float wet = 0.0;
      if (uRain > 0.0) { vec2 o = rain(uv, wet); uv += o * uRain; wet *= uRain; }
      vec3 col = texture2D(tDiffuse, uv).rgb;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      if (uMode < 0.5) {
        col += vec3(0.05, 0.04, 0.035) * clamp(wet, 0.0, 1.0);
        // grain is laid over on the page, not baked in: noise costs the video most of its bits
        col = max(vec3(0.0), (col - 0.16) * 1.12 + 0.16);
      } else if (uMode < 1.5) {
        float n = hash(floor(uv * uRes) + floor(uTime * 24.0));
        float g = pow(l, 0.75) * 1.25 + (n - 0.5) * 0.06;
        col = vec3(g * 0.78, g, g * 0.84);
        col *= 0.9 + 0.1 * step(0.5, fract(uv.y * uRes.y / 3.0));
        float roll = smoothstep(0.0, 0.02, abs(fract(uv.y - uTime * 0.12) - 0.5) - 0.48);
        col *= 0.85 + 0.15 * (1.0 - roll);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col = vec3(0.0);
      } else {
        // thermal: black, blood, amber, white; edges in a thin cold line
        vec2 px = 1.0 / uRes;
        float e = abs(lum(uv + vec2(px.x, 0.0)) - lum(uv - vec2(px.x, 0.0))) + abs(lum(uv + vec2(0.0, px.y)) - lum(uv - vec2(0.0, px.y)));
        float x = clamp(pow(l, 0.5) * 1.15, 0.0, 1.0);
        vec3 th = mix(vec3(0.01, 0.0, 0.02), vec3(0.42, 0.02, 0.06), smoothstep(0.0, 0.35, x));
        th = mix(th, vec3(1.0, 0.45, 0.06), smoothstep(0.3, 0.7, x));
        th = mix(th, vec3(1.0, 0.95, 0.75), smoothstep(0.7, 1.0, x));
        col = th + vec3(0.3, 0.9, 1.0) * smoothstep(0.03, 0.14, e) * 0.45;
      }
      col *= smoothstep(1.55, 0.3, length(c * vec2(0.9, 1.1))) * 0.4 + 0.6;
      gl_FragColor = vec4(col * uFade, 1.0);
    }
  `,
};

// ── a small swarm for the shots out of the window ──
function buildSwarm() {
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
        void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(2.0, 0.5 * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC * 2.4 * smoothstep(0.5, 0.1, d), 1.0); }`,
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
    setScale(fov: number) {
      uniforms.uScale.value = H / (2 * Math.tan((fov * Math.PI) / 360));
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

// ── film-only props: a homemade voice assistant, a sensor on the sill, a motion sensor ──
function buildExtras() {
  const g = new THREE.Group();
  // the rest of the room, which the hero never shows: floor, side walls, desk legs
  g.add(place(new THREE.Mesh(new THREE.PlaneGeometry(6, 5), toon(0x2e2622)), [0, 0, -0.5], { rot: [-Math.PI / 2, 0, 0] }));
  g.add(box([0.1, 3.2, 3.8], toon(0x6f7473), [-2.45, 1.6, -0.2]));
  g.add(box([0.1, 3.2, 3.8], toon(0x6f7473), [2.45, 1.6, -0.2]));
  g.add(box([5, 0.1, 3.8], toon(0x5d6261), [0, 3.15, -0.2]));
  for (const x of [-2.25, 2.25]) for (const z of [-0.98, -1.88]) g.add(box([0.05, 0.69, 0.05], toon(0x6e4630), [x, 0.345, z]));
  g.add(box([4.5, 0.4, 0.03], toon(0x6e4630), [0, 0.45, -1.9]));
  const scr = document.createElement("canvas");
  scr.width = 320;
  scr.height = 200;
  const sg = scr.getContext("2d")!;
  const tex = new THREE.CanvasTexture(scr);
  tex.colorSpace = THREE.SRGBColorSpace;
  const dev = new THREE.Group();
  dev.add(rbox([0.2, 0.13, 0.015], 0.006, toon(0x1c1d24)));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.112), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.z = 0.0081;
  dev.add(face);
  dev.add(box([0.03, 0.09, 0.02], toon(0x1c1d24), [0, -0.06, -0.03], { rot: [-0.5, 0, 0] }));
  dev.add(cyl(0.05, 0.05, 0.03, toon(0x2a2b35), [0.15, -0.05, 0.02]));
  dev.add(cyl(0.035, 0.035, 0.005, glow(0x6ff3ff, 1.2), [0.15, -0.033, 0.02], { ink: false }));
  place(dev, [-1.02, 0.83, -1.02], { rot: [-0.2, 0.55, 0] });
  g.add(dev);
  const sill = new THREE.Group();
  sill.add(rbox([0.07, 0.03, 0.07], 0.012, toon(0xeeeef5)));
  const led1 = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6), glow(0x7dff9a, 2.5));
  led1.position.set(0.02, 0.016, 0.03);
  sill.add(led1);
  place(sill, [1.05, 0.985, -1.9]);
  g.add(sill);
  const pir = new THREE.Group();
  pir.add(rbox([0.06, 0.06, 0.04], 0.015, toon(0xeeeef5)));
  pir.add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), toon(0xd8d8e2)).translateZ(0.02));
  const led2 = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), glow(0xff3b30, 2.5));
  led2.position.set(0.02, -0.02, 0.022);
  pir.add(led2);
  place(pir, [-1.05, 2.3, -1.93]);
  g.add(pir);
  return {
    group: g,
    sensors: { sill: v([1.05, 0.99, -1.9]), pir: v([-1.05, 2.3, -1.93]), dev: v([-1.02, 0.85, -1.02]) },
    draw(t: number, listening: boolean) {
      sg.fillStyle = "#06080a";
      sg.fillRect(0, 0, 320, 200);
      sg.fillStyle = "#6ff3ff";
      sg.font = `20px ${PIXEL}`;
      sg.fillText(listening ? "● listening" : "○ idle", 18, 34);
      for (let k = 0; k < 24; k++) {
        const h = listening ? 8 + Math.abs(Math.sin(t * 9 + k * 0.7) * Math.sin(t * 2.3 + k)) * 60 : 4;
        sg.fillRect(20 + k * 12, 110 - h / 2, 7, h);
      }
      sg.fillStyle = "#efe8d6";
      sg.font = `17px ${PIXEL}`;
      sg.fillText(listening ? "“lights down. warmer.”" : "", 18, 178);
      tex.needsUpdate = true;
      led1.visible = Math.floor(t * 2) % 2 === 0;
      led2.visible = Math.floor(t * 1.3) % 3 === 0;
    },
  };
}

// ── what the CRT and the console show ──
function buildScreens() {
  const crt = document.createElement("canvas");
  crt.width = 512;
  crt.height = 384;
  const cg = crt.getContext("2d")!;
  const crtTex = new THREE.CanvasTexture(crt);
  crtTex.colorSpace = THREE.SRGBColorSpace;
  const clock = document.createElement("canvas");
  clock.width = 256;
  clock.height = 72;
  const kg = clock.getContext("2d")!;
  const clockTex = new THREE.CanvasTexture(clock);
  clockTex.colorSpace = THREE.SRGBColorSpace;
  const FILE: [string, string][] = [
    ["SUBJECT", "ERWIN"],
    ["RANK", "—"],
    ["PHOTOGRAPH", "NONE ON FILE"],
    ["ORIGIN", "WEST"],
    ["HOUSES", "3"],
    ["STATUS", "OPEN"],
  ];
  return {
    crtTex,
    clockTex,
    ready(t: number) {
      cg.fillStyle = "#07090c";
      cg.fillRect(0, 0, 512, 384);
      cg.fillStyle = "rgba(200,220,230,.55)";
      cg.font = `26px ${PIXEL}`;
      cg.fillText("CH 06", 40, 64);
      if (Math.floor(t * 0.9) % 2 === 0) cg.fillText("NO SIGNAL", 176, 200);
      crtTex.needsUpdate = true;
    },
    /** The case file, typed out over u (0..1); with open, the status blinks. */
    file(u: number, t: number, open: boolean) {
      cg.fillStyle = "#0a0604";
      cg.fillRect(0, 0, 512, 384);
      cg.font = `22px ${PIXEL}`;
      cg.fillStyle = "#ffb347";
      cg.shadowColor = "rgba(255,170,70,.7)";
      cg.shadowBlur = 6;
      cg.fillText("CASE 06-117", 28, 46);
      cg.fillRect(28, 58, 456, 2);
      let left = Math.floor(u * 150);
      FILE.forEach(([k, val], i) => {
        const y = 102 + i * 44;
        const row = `${k} ${".".repeat(14 - k.length)} ${val}`;
        if (left <= 0) return;
        const shown = row.slice(0, left);
        left -= row.length;
        if (open && k === "STATUS" && Math.floor(t * 2) % 2 === 0) {
          cg.fillText(shown.slice(0, row.length - val.length), 28, y);
          const x = 28 + cg.measureText(row.slice(0, row.length - val.length)).width;
          cg.fillRect(x - 4, y - 22, cg.measureText(val).width + 8, 28);
          cg.fillStyle = "#0a0604";
          cg.fillText(val, x, y);
          cg.fillStyle = "#ffb347";
        } else cg.fillText(shown, 28, y);
      });
      if (u < 1 && Math.floor(t * 3) % 2 === 0) cg.fillRect(28 + (left > 0 ? 0 : 0), 352, 14, 4);
      cg.shadowBlur = 0;
      crtTex.needsUpdate = true;
    },
    clock(text: string) {
      kg.fillStyle = "#06120f";
      kg.fillRect(0, 0, 256, 72);
      kg.fillStyle = "#6ff3ff";
      kg.font = `54px ${PIXEL}`;
      kg.textAlign = "center";
      kg.textBaseline = "middle";
      kg.fillText(text, 128, 38);
      clockTex.needsUpdate = true;
    },
  };
}

interface Shot {
  look: 0 | 1 | 2;
  bars: boolean;
  cam(u: number, t: number): { pos: THREE.Vector3; tgt: THREE.Vector3; fov: number };
  rain?: (u: number) => number;
}

const lerpCam = (p0: V3, p1: V3, t0: V3, t1: V3, fov: number, f1 = fov) => (u: number) => {
  const e = ease(u);
  return { pos: v(p0).lerp(v(p1), e), tgt: v(t0).lerp(v(t1), e), fov: fov + (f1 - fov) * e };
};
const handheld = (c: { pos: THREE.Vector3; tgt: THREE.Vector3; fov: number }, t: number, amt = 1) => {
  c.pos.add(v([Math.sin(t * 1.3) * 0.006 * amt, Math.sin(t * 1.9 + 1) * 0.004 * amt, 0]));
  c.tgt.add(v([Math.sin(t * 0.9 + 2) * 0.012 * amt, Math.sin(t * 1.1) * 0.008 * amt, 0]));
  return c;
};
const wet = () => 1;

// one per narration line, named in scripts/story.json
const SHOTS: Record<string, Shot> = {
  rain: { look: 0, bars: true, rain: wet, cam: (u, t) => handheld(lerpCam([0.3, 1.62, -1.7], [0.24, 1.6, -1.86], [3, 8, -60], [5, 7, -60], 44, 40)(u), t, 0.5) },
  window: { look: 0, bars: true, rain: (u) => 1 - smooth(0.2, 0.7, u), cam: (u, t) => handheld(lerpCam([0.45, 1.72, -1.55], [0.15, 1.32, -0.55], [4, 7, -60], [0, 0.95, -1.6], 40, 52)(u), t) },
  desk: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([-1.0, 0.98, -0.82], [0.95, 0.98, -0.82], [-0.6, 0.86, -1.55], [1.2, 0.86, -1.55], 42)(u), t) },
  eye: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.76, 0.91, -1.0], [0.81, 0.905, -1.07], [1.0, 0.885, -1.42], [1.0, 0.885, -1.42], 30, 26)(u), t, 0.2) },
  file: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.0, 1.1, -0.72], [0.0, 1.1, -0.92], [0, 1.09, -1.4], [0, 1.09, -1.4], 44, 38)(u), t, 0.3) },
  towers: { look: 0, bars: true, rain: wet, cam: (u, t) => handheld(lerpCam([-0.1, 1.6, -1.85], [-0.1, 1.6, -1.85], [-24, 90, -310], [-12, 93, -310], 30, 26)(u), t, 0.4) },
  vision: { look: 2, bars: false, cam: (u) => lerpCam([1.2, 1.08, -0.95], [1.15, 1.06, -0.95], [-0.2, 0.78, -1.45], [-0.85, 0.82, -1.5], 66)(u) },
  cctv: { look: 1, bars: false, cam: (u) => lerpCam([1.55, 2.45, -0.35], [1.5, 2.4, -0.45], [-0.2, 0.75, -1.55], [-0.1, 0.8, -1.5], 88, 72)(u) },
  fall: { look: 0, bars: true, rain: wet, cam: (u, t) => handheld(lerpCam([-0.25, 1.7, -1.8], [-0.25, 1.7, -1.8], [-4, 9.5, -55], [-4, 9.2, -55], 30, 26)(u), t, 0.5) },
  mercy: { look: 0, bars: true, rain: wet, cam: (u, t) => handheld(lerpCam([-0.25, 1.7, -1.8], [-0.25, 1.7, -1.8], [-4, 9.2, -55], [-4, 9.0, -55], 26, 24)(u), t, 0.3) },
  clock: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.3, 0.88, -0.78], [0.2, 0.95, -0.72], [0.12, 0.82, -1.33], [0.02, 1.02, -1.4], 30, 40)(u), t, 0.4) },
  voice: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([-0.72, 0.93, -0.72], [-0.78, 0.91, -0.78], [-1.02, 0.84, -1.02], [-1.02, 0.84, -1.04], 30)(u), t, 0.6) },
  sensors: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.6, 1.55, 0.15], [0.4, 1.5, 0.05], [0, 1.2, -1.8], [0, 1.15, -1.8], 62)(u), t, 0.6) },
  open: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.25, 1.15, -0.6], [0.12, 1.1, -0.78], [0, 1.07, -1.42], [0, 1.07, -1.42], 34, 30)(u), t, 0.3) },
  robot: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.5, 0.92, -0.85], [0.66, 0.88, -1.02], [1.0, 0.82, -1.42], [1.0, 0.84, -1.42], 38, 30)(u), t, 0.3) },
  learned: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.45, 0.98, -0.75], [0.55, 0.95, -0.88], [1.0, 0.86, -1.42], [1.0, 0.87, -1.42], 36, 30)(u), t, 0.2) },
  end: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.1, 1.35, 0.35], [0.5, 1.02, -0.62], [0.4, 0.95, -1.6], [1.0, 0.9, -1.42], 50, 32)(u), t, 0.5) },
};

async function setup() {
  await Promise.all([document.fonts.load(`16px ${PIXEL}`, "ABC ▶■●✓"), document.fonts.load(`800 40px ${MINCHO}`, "慈悲眼科夢ERWIN LEJEUNE UNEXPLAINED"), document.fonts.load(`700 40px ${KUFI}`, "مفتوح عين")]);
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, W / H, 0.02, 1500);
  lightRoom(scene, 1024);
  const outside = buildOutside();
  scene.add(outside.group);
  const desk = buildDesk();
  scene.add(desk.group);
  desk.parts.lamp.shadow.mapSize.set(1024, 1024);
  // the robot's eye, a little bigger and further out of the visor so the camera can find it
  let eye: THREE.Object3D | null = null;
  desk.parts.dog.head.traverse((m) => {
    const geo = (m as THREE.Mesh).geometry as THREE.SphereGeometry | undefined;
    if (geo?.parameters?.radius === 0.011) {
      m.scale.setScalar(1.5);
      m.position.x += 0.006;
      eye = m;
    }
  });
  const swarm = buildSwarm();
  scene.add(swarm.points);
  const extras = buildExtras();
  scene.add(extras.group);
  const screens = buildScreens();
  const crt = desk.parts.screen.material as THREE.ShaderMaterial;
  crt.uniforms.uMap.value = screens.crtTex;
  crt.uniforms.uHas.value = 1;
  crt.uniforms.uOn.value = 1;
  crt.uniforms.uPower.value = 1;
  (desk.parts.consoleDisplay.material as THREE.MeshBasicMaterial).map = screens.clockTex;
  (desk.parts.consoleDisplay.material as THREE.MeshBasicMaterial).color.setScalar(1.3);

  const post = buildPost(renderer, scene, camera, W, H, 1, 4);
  post.grade.uniforms.uFade.value = 1;
  post.grade.uniforms.uGlitch.value = 0;
  const look = new ShaderPass(Look);
  post.composer.insertPass(look, post.composer.passes.length - 1);

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const o = out.getContext("2d")!;

  const lines = story.lines;
  const starts = lines.map((l, i) => (i === 0 ? 0 : l.start - 0.35));
  const at = (name: string) => lines.findIndex((l) => l.shot === name);
  const FILE_AT = at("file");
  const DARK_AT = at("clock");
  const OPEN_AT = at("open");
  const ROBOT_SHOTS = new Set(["eye", "robot", "learned", "end"]);
  const TITLE = T - 4.6;
  let shadowsDone = false;
  const dogLook = v([0, 1.14, 0.5]);

  /** Render frame i. With draw=false, only advance the swarm (to start a render part way through). */
  function frame(i: number, draw = true): string {
    const t = i / FPS;
    let k = starts.findIndex((s, j) => t >= s && t < (starts[j + 1] ?? Infinity));
    if (k < 0) k = lines.length - 1;
    const line = lines[k];
    const end = starts[k + 1] ?? T;
    const u = Math.min(1, (t - starts[k]) / (end - starts[k]));
    const shot = SHOTS[line.shot];
    const cam = shot.cam(u, t);
    camera.position.copy(cam.pos);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(cam.tgt);
    swarm.setScale(cam.fov);

    // what's happening in the room
    swarm.points.visible = line.shot !== "towers";
    if (line.shot === "fall") swarm.fall(u, t);
    else if (line.shot === "mercy") swarm.fall(1, t);
    else swarm.flock(1 / FPS, t);
    if (!draw) return "";
    outside.update(12.3 + t * 0.4, t * 1.2);

    // the CRT: no signal, then the case file; dark through the night; the file again at the end, blinking
    crt.uniforms.uTime.value = t;
    crt.uniforms.uStatic.value = 0.04;
    crt.uniforms.uPower.value = 1;
    screens.clock("03:14");
    if (k < FILE_AT) screens.ready(t);
    else if (k === FILE_AT) screens.file(Math.min(1, u * 1.25), t, false);
    else if (k < DARK_AT) screens.file(1, t, false);
    else if (k === DARK_AT) {
      screens.clock(u < 0.38 ? "02:59" : "03:00");
      crt.uniforms.uPower.value = 1 - smooth(0.42, 0.6, u);
      crt.uniforms.uStatic.value = u > 0.38 && u < 0.6 ? 0.7 : 0.04;
      screens.file(1, t, false);
    } else if (k < OPEN_AT) crt.uniforms.uPower.value = 0;
    else {
      crt.uniforms.uPower.value = k === OPEN_AT ? smooth(0.02, 0.22, u) : 1;
      screens.file(1, t, true);
    }
    extras.draw(t, line.shot === "voice" && u > 0.12 && u < 0.85);
    const awake = (line.shot === "learned" && u > 0.3) || line.shot === "end";
    desk.parts.dog.setAwake(awake);
    // the close-up: the eye is dark, then flickers on
    if (eye) (eye as THREE.Object3D).visible = line.shot !== "eye" || (u > 0.6 && !(u > 0.63 && u < 0.66));
    post.bloom.strength = awake ? 0.35 : 0.75; // up close, the lit face would bloom into a blur
    desk.parts.dog.update(1 / FPS, t, awake && line.shot !== "eye" ? camera.position : dogLook);
    if (!shadowsDone || ROBOT_SHOTS.has(line.shot)) {
      renderer.shadowMap.needsUpdate = true;
      shadowsDone = true;
    }

    // look, rain on the glass, fades between shots, the last fade to black
    look.uniforms.uMode.value = shot.look;
    look.uniforms.uTime.value = t;
    look.uniforms.uRain.value = shot.rain ? shot.rain(u) : 0;
    const cut = Math.min(t - starts[k], end - t);
    look.uniforms.uFade.value = Math.min(1, 0.25 + cut * 3) * (1 - smooth(TITLE - 1.6, TITLE - 0.2, t)) * smooth(0, 2.5, t);
    post.composer.render(1 / FPS);

    // 2D on top
    o.drawImage(renderer.domElement, 0, 0);
    if (shot.bars) {
      o.fillStyle = "#000";
      const bh = Math.round((H - W / 2.39) / 2);
      o.fillRect(0, 0, W, bh);
      o.fillRect(0, H - bh, W, bh);
    }
    o.textBaseline = "top";
    if (shot.look === 1) cctv(o, t);
    if (shot.look === 2) vision(o, t, u, camera);
    if (line.shot === "sensors") sensors(o, t, u, camera, extras.sensors);
    if (line.shot === "mercy") mercy(o, u);
    if (t > TITLE - 0.4) title(o, t - TITLE);
    return out.toDataURL("image/jpeg", 0.9);
  }

  /** The word, then the stamp on the file. */
  function mercy(g: CanvasRenderingContext2D, u: number) {
    const a = smooth(0.0, 0.12, u);
    g.globalAlpha = a;
    g.fillStyle = "rgba(0,0,0,.5)";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#efe8d6";
    g.font = `800 120px ${MINCHO}`;
    g.textAlign = "center";
    g.fillText("慈悲", W / 2, H / 2 - 110);
    g.globalAlpha = 1;
    const s = smooth(0.62, 0.68, u);
    if (s > 0) {
      g.save();
      g.translate(W / 2, H / 2 + 72);
      g.rotate(-0.08);
      const k = 1 + (1 - s) * 0.6;
      g.scale(k, k);
      g.globalAlpha = s * 0.92;
      g.strokeStyle = "#e2231a";
      g.fillStyle = "#e2231a";
      g.lineWidth = 4;
      g.font = `800 40px ${MINCHO}`;
      g.textBaseline = "middle";
      const w = g.measureText("UNEXPLAINED").width + 44;
      g.strokeRect(-w / 2, -32, w, 64);
      g.strokeRect(-w / 2 + 6, -26, w - 12, 52);
      g.fillText("UNEXPLAINED", 0, 2);
      g.restore();
      g.globalAlpha = 1;
    }
    g.textAlign = "left";
    g.textBaseline = "top";
  }

  /** Over black: the name, wide, and the case number under it. */
  function title(g: CanvasRenderingContext2D, dt: number) {
    const a = smooth(0, 1.2, dt) * (1 - smooth(3.6, 4.4, dt));
    if (a <= 0) return;
    g.globalAlpha = a;
    g.fillStyle = "#efe8d6";
    g.textAlign = "center";
    g.font = `800 44px ${MINCHO}`;
    g.letterSpacing = "18px";
    g.fillText("ERWIN LEJEUNE", W / 2 + 9, H / 2 - 40);
    g.letterSpacing = "6px";
    g.font = `16px ${PIXEL}`;
    g.fillStyle = "rgba(239,232,214,.6)";
    g.fillText("CASE 06-117 · OPEN", W / 2 + 3, H / 2 + 26);
    g.letterSpacing = "0px";
    g.textAlign = "left";
    g.globalAlpha = 1;
  }

  function hud(g: CanvasRenderingContext2D, color: string, size = 18) {
    g.fillStyle = color;
    g.font = `${size}px ${PIXEL}`;
  }

  function cctv(g: CanvasRenderingContext2D, t: number) {
    hud(g, "rgba(220,255,230,.9)");
    g.fillText("CASE 06-117 · CAM 02", 28, 24);
    const s = Math.floor(7 + t);
    g.fillText(`2026-12-01  03:${String(14 + Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`, 28, H - 44);
    if (Math.floor(t * 1.6) % 2 === 0) {
      g.fillStyle = "#ff3b30";
      g.beginPath();
      g.arc(W - 96, 34, 7, 0, Math.PI * 2);
      g.fill();
      hud(g, "rgba(220,255,230,.9)");
      g.fillText("REC", W - 82, 24);
    }
  }

  const OBJECTS: { label: string; c: V3; s: V3; p: number }[] = [
    { label: "MUG", c: [-0.27, 0.8, -1.2], s: [0.13, 0.13, 0.12], p: 0.97 },
    { label: "CRT", c: [0, 1.07, -1.45], s: [0.56, 0.46, 0.4], p: 0.94 },
    { label: "LAMP", c: [-0.68, 0.98, -1.62], s: [0.3, 0.5, 0.25], p: 0.91 },
    { label: "PLANT", c: [-1.32, 1.05, -1.62], s: [0.6, 0.62, 0.5], p: 0.88 },
    { label: "CARTRIDGE ×8", c: [0.62, 0.92, -1.6], s: [0.3, 0.37, 0.16], p: 0.93 },
    { label: "CONTROLLER", c: [0.12, 0.755, -1.06], s: [0.17, 0.03, 0.08], p: 0.86 },
    { label: "PHONE", c: [0.5, 0.75, -1.12], s: [0.09, 0.02, 0.16], p: 0.79 },
  ];
  function rect(c: V3, s: V3, cam: THREE.Camera) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const p = v([c[0] + ((k & 1) - 0.5) * s[0], c[1] + (((k >> 1) & 1) - 0.5) * s[1], c[2] + (((k >> 2) & 1) - 0.5) * s[2]]).project(cam);
      if (p.z > 1) return null;
      const x = ((p.x + 1) / 2) * W;
      const y = ((1 - p.y) / 2) * H;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return null;
    return [x0, y0, x1, y1];
  }
  function vision(g: CanvasRenderingContext2D, t: number, u: number, cam: THREE.Camera) {
    hud(g, "rgba(255,240,220,.92)", 17);
    g.fillText("UNIT-6 · THERMAL · DEPTH", 26, 22);
    let n = 0;
    OBJECTS.forEach((ob, k) => {
      const r = rect(ob.c, ob.s, cam);
      if (!r) return;
      n++;
      const j = (hash(k * 13 + Math.floor(t * 8)) - 0.5) * 3;
      const [x0, y0, x1, y1] = r.map((q) => q + j);
      g.strokeStyle = k % 2 ? "#6ff3ff" : "#ffb347";
      g.lineWidth = 2;
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      const p = (ob.p - hash(k + Math.floor(t * 3)) * 0.03).toFixed(2);
      const txt = `${ob.label} ${p}`;
      g.fillStyle = g.strokeStyle;
      g.fillRect(x0, y0 - 20, g.measureText(txt).width + 10, 20);
      g.fillStyle = "#06070f";
      g.fillText(txt, x0 + 5, y0 - 19);
    });
    hud(g, "rgba(255,240,220,.92)", 17);
    g.fillText(`OBJECTS ${n}   HUMANS 0`, 26, H - 42);
    // late in the shot, something on the window that isn't an object
    if (u > 0.62 && Math.floor(t * 6) % 4 !== 0) {
      const r = rect([-0.35, 1.7, -2.0], [0.4, 0.75, 0.02], cam);
      if (r) {
        g.strokeStyle = "#ff3b30";
        g.setLineDash([6, 5]);
        g.strokeRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
        g.setLineDash([]);
        g.fillStyle = "#ff3b30";
        g.fillText("PERSON? 0.31 (REFLECTION)", r[0], r[3] + 6);
      }
    }
  }

  function sensors(g: CanvasRenderingContext2D, t: number, u: number, cam: THREE.Camera, at: Record<string, THREE.Vector3>) {
    const a = smooth(0.06, 0.16, u);
    g.globalAlpha = a;
    const rows: [string, string][] = [
      ["PRESENCE", "1"],
      ["LIGHT", "3 lx"],
      ["AIR", `${612 + Math.floor(Math.sin(t) * 6)} ppm CO₂`],
      ["AWAKE", "19 h 42 m"],
      ["SLEEP (EST.)", "04:10"],
    ];
    const x = W - 300;
    const y = 104;
    g.fillStyle = "rgba(4,6,8,.74)";
    g.fillRect(x - 16, y - 16, 290, rows.length * 30 + 40);
    hud(g, "#ffb347", 16);
    g.fillText("ROOM · RECORDS", x, y - 6);
    rows.forEach(([k, val], i) => {
      if (u < 0.2 + i * 0.11) return;
      hud(g, "rgba(239,232,214,.7)", 16);
      g.fillText(k, x, y + 24 + i * 30);
      hud(g, k.startsWith("SLEEP") ? "#ff6b5b" : "#efe8d6", 16);
      g.textAlign = "right";
      g.fillText(val, x + 258, y + 24 + i * 30);
      g.textAlign = "left";
    });
    for (const p of Object.values(at)) {
      const s = p.clone().project(cam);
      if (s.z > 1) continue;
      const sx = ((s.x + 1) / 2) * W;
      const sy = ((1 - s.y) / 2) * H;
      g.strokeStyle = "rgba(255,179,71,.75)";
      g.lineWidth = 1;
      g.beginPath();
      g.arc(sx, sy, 9 + Math.sin(t * 5) * 2, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(x - 16, y + 10);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  return { frames: Math.ceil(T * FPS), frame };
}

let api: Awaited<ReturnType<typeof setup>> | null = null;
(window as unknown as { __film: unknown }).__film = {
  async init() {
    api = await setup();
    return api.frames;
  },
  frame(i: number, draw = true) {
    return api!.frame(i, draw);
  },
};
