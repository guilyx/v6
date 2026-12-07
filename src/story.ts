import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import story from "./story.json";
import type { Desk } from "./scene/desk";
import type { Displays } from "./scene/displays";
import type { Post } from "./scene/post";
import type { Outside } from "./scene/sky";
import type { Swarm } from "./scene/swarm";
import { MINCHO, PIXEL } from "./scene/toon";

// The story: a two-minute documentary, played on the CRT. The camera has gone through the glass; what you
// see is the same room, shot live: one shot per narration line (timings from src/story.json, cut to the
// narration made by scripts/narrate.py), three looks (film, CCTV, the robot's thermal vision), rain on the
// lens, and the overlays drawn in 2D on top. The narration is the clock: every frame is drawn at its time.

export interface StoryHost {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  post: Post;
  desk: Desk;
  displays: Displays;
  swarm: Swarm;
  outside: Outside;
  audio(): HTMLAudioElement;
  /** Fit the canvas to the story's frame (CSS px), or back to the window with null. */
  frame(box: Box | null): void;
  /** The story is over: climb back out of the screen. */
  done(): void;
}
export interface Story {
  readonly active: boolean;
  start(): void;
  tick(dt: number): void;
  resize(): void;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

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
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ── the looks: film (rain on the lens), CCTV (mono green, barrel, noise), thermal ──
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
      vec2 q = uv * vec2(asp * 16.0, 1.0);
      float col = floor(q.x);
      float run = step(0.72, hash(vec2(col, 4.0)));
      float y = 1.0 - fract(uTime * (0.04 + 0.08 * hash(vec2(col, 9.0))) + hash(vec2(col, 2.0)));
      float x = fract(q.x) - 0.5 + sin(uv.y * 40.0 + col) * 0.06;
      float head = smoothstep(0.012, 0.0, length(vec2(x / (asp * 16.0), (uv.y - y))));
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

interface Cam {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
  fov: number;
}
interface Shot {
  look: 0 | 1 | 2;
  bars: boolean;
  cam(u: number, t: number): Cam;
  rain?: (u: number) => number;
}
const lerpCam = (p0: V3, p1: V3, t0: V3, t1: V3, fov: number, f1 = fov) => (u: number) => {
  const e = ease(u);
  return { pos: v(p0).lerp(v(p1), e), tgt: v(t0).lerp(v(t1), e), fov: fov + (f1 - fov) * e };
};
const handheld = (c: Cam, t: number, amt = 1) => {
  c.pos.add(v([Math.sin(t * 1.3) * 0.006 * amt, Math.sin(t * 1.9 + 1) * 0.004 * amt, 0]));
  c.tgt.add(v([Math.sin(t * 0.9 + 2) * 0.012 * amt, Math.sin(t * 1.1) * 0.008 * amt, 0]));
  return c;
};
const wet = () => 1;

export function createStory(host: StoryHost): Story {
  const { renderer, camera, post, desk, displays, swarm, outside } = host;
  const $ = (id: string) => document.getElementById(id)!;
  const root = $("story");
  const frameEl = $("story-frame");
  const ov = $("story-ov") as HTMLCanvasElement;
  const o = ov.getContext("2d")!;
  const sub = $("story-sub");
  const fill = $("story-fill");
  const time = $("story-time");
  const track = $("story-track");
  const pauseBtn = $("story-pause");
  const LENGTH = mmss(T);
  track.setAttribute("aria-valuemax", String(Math.round(T)));

  const crt = desk.parts.screen.material as THREE.ShaderMaterial;
  const consoleMat = desk.parts.consoleDisplay.material as THREE.MeshBasicMaterial;
  const look = new ShaderPass(Look);
  const lines = story.lines;
  const starts = lines.map((l, i) => (i === 0 ? 0 : l.start - 0.35));
  const at = (name: string) => lines.findIndex((l) => l.shot === name);
  const FILE_AT = at("file");
  const DARK_AT = at("clock");
  const OPEN_AT = at("open");
  const ROBOT_SHOTS = new Set(["eye", "robot", "learned", "end"]);
  const TITLE = T - 4.6;
  const dogLook = v([0, 1.14, 0.5]);
  const eye = desk.parts.eye;

  // the voice box, square on, from its own screen
  const vs = desk.screens.contact.mesh;
  const vc = vs.getWorldPosition(new THREE.Vector3());
  const vn = new THREE.Vector3(0, 0, 1).applyQuaternion(vs.getWorldQuaternion(new THREE.Quaternion()));
  const vp0 = vc.clone().addScaledVector(vn, 0.5).add(v([0, 0.05, 0]));
  const vp1 = vc.clone().addScaledVector(vn, 0.38).add(v([0, 0.03, 0]));
  const sensorsAt = [...desk.marks.sensors, desk.marks.voice[0]];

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
    voice: { look: 0, bars: true, cam: (u, t) => handheld({ pos: vp0.clone().lerp(vp1, ease(u)), tgt: vc.clone(), fov: 30 }, t, 0.6) },
    sensors: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.6, 1.55, 0.15], [0.4, 1.5, 0.05], [0, 1.2, -1.8], [0, 1.15, -1.8], 62)(u), t, 0.6) },
    open: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.25, 1.15, -0.6], [0.12, 1.1, -0.78], [0, 1.07, -1.42], [0, 1.07, -1.42], 34, 30)(u), t, 0.3) },
    robot: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.5, 0.92, -0.85], [0.66, 0.88, -1.02], [1.0, 0.82, -1.42], [1.0, 0.84, -1.42], 38, 30)(u), t, 0.3) },
    learned: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.45, 0.98, -0.75], [0.55, 0.95, -0.88], [1.0, 0.86, -1.42], [1.0, 0.87, -1.42], 36, 30)(u), t, 0.2) },
    end: { look: 0, bars: true, cam: (u, t) => handheld(lerpCam([0.1, 1.35, 0.35], [0.5, 1.02, -0.62], [0.4, 0.95, -1.6], [1.0, 0.9, -1.42], 50, 32)(u), t, 0.5) },
  };

  let active = false;
  let box: Box = { x: 0, y: 0, w: W, h: H };
  let t0 = 0;
  let k = 1;

  function layout(): void {
    const vw = innerWidth;
    const vh = innerHeight;
    const tallView = vh > vw;
    const bar = 64;
    let w = vw;
    let h = (vw * 9) / 16;
    const maxH = vh - bar - (tallView ? 170 : 16);
    if (h > maxH) {
      h = maxH;
      w = (h * 16) / 9;
    }
    const y = tallView ? Math.max(64, (vh - bar - h) / 2 - 50) : (vh - bar - h) / 2;
    box = { x: Math.round((vw - w) / 2), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
    root.classList.toggle("is-tall", tallView);
    Object.assign(frameEl.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    const dpr = Math.min(2, devicePixelRatio || 1);
    ov.width = Math.round(box.w * dpr);
    ov.height = Math.round(box.h * dpr);
    k = ov.width / W;
    host.frame(box);
    look.uniforms.uRes.value.set(box.w, box.h);
  }

  function show(t: number): void {
    const line = lines.find((l) => t >= l.start - 0.1 && t <= l.end + 0.4);
    if (sub.textContent !== (line?.sub ?? "")) sub.textContent = line?.sub ?? "";
    fill.style.width = `${Math.min(100, (t / T) * 100)}%`;
    time.textContent = `${mmss(t)} / ${LENGTH}`;
    track.setAttribute("aria-valuenow", String(Math.round(t)));
  }

  // controls
  const audio = () => host.audio();
  function toggle(): void {
    const a = audio();
    if (a.paused) void a.play().catch(() => undefined);
    else a.pause();
  }
  pauseBtn.addEventListener("click", toggle);
  $("story-skip").addEventListener("click", () => finish());
  const seek = (x: number) => {
    const r = track.getBoundingClientRect();
    audio().currentTime = Math.max(0, Math.min(1, (x - r.left) / r.width)) * T;
  };
  track.addEventListener("click", (e) => seek(e.clientX));
  addEventListener("keydown", (e) => {
    if (!active) return;
    if (e.key === "Escape") finish();
    else if (e.key === " " && document.activeElement?.tagName !== "BUTTON") toggle();
    else if (e.key === "ArrowRight") audio().currentTime = Math.min(T, audio().currentTime + 5);
    else if (e.key === "ArrowLeft") audio().currentTime = Math.max(0, audio().currentTime - 5);
    else return;
    e.preventDefault();
  });
  const sync = () => {
    pauseBtn.textContent = audio().paused ? "▶" : "❚❚";
    pauseBtn.setAttribute("aria-label", audio().paused ? "Play" : "Pause");
  };

  function start(): void {
    active = true;
    root.hidden = false;
    const a = audio();
    a.addEventListener("play", sync);
    a.addEventListener("pause", sync);
    a.addEventListener("ended", finish);
    sync();
    if (a.paused) void a.play().catch(() => sync());
    t0 = a.currentTime;
    post.composer.insertPass(look, post.composer.passes.length - 1);
    post.grade.uniforms.uFade.value = 1;
    crt.uniforms.uPower.value = 1;
    consoleMat.color.setScalar(1.3);
    layout();
    requestAnimationFrame(() => root.classList.add("is-on"));
    pauseBtn.focus({ preventScroll: true });
  }

  function finish(): void {
    if (!active) return;
    active = false;
    const a = audio();
    a.pause();
    a.removeEventListener("ended", finish);
    root.classList.remove("is-on");
    root.hidden = true;
    sub.textContent = "";
    post.composer.removePass(look);
    post.bloom.strength = 0.75;
    crt.uniforms.uPower.value = 1;
    crt.uniforms.uStatic.value = 0;
    desk.parts.dog.setAwake(false);
    if (eye) eye.visible = true;
    swarm.points.visible = true;
    // the climb out starts first, so the resize that follows aims it at the right place
    host.done();
    host.frame(null);
  }

  let lastShot = "";
  function tick(dt: number): void {
    const t = Math.min(T, audio().currentTime);
    if (t >= T - 0.05) return finish();
    let i = starts.findIndex((s, j) => t >= s && t < (starts[j + 1] ?? Infinity));
    if (i < 0) i = lines.length - 1;
    const line = lines[i];
    const end = starts[i + 1] ?? T;
    const u = Math.min(1, (t - starts[i]) / (end - starts[i]));
    const shot = SHOTS[line.shot];
    const cam = shot.cam(u, t);
    camera.position.copy(cam.pos);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.lookAt(cam.tgt);
    swarm.setScale(cam.fov, renderer.domElement.height);

    swarm.points.visible = line.shot !== "towers";
    if (line.shot === "fall") swarm.fall(u, t);
    else if (line.shot === "mercy") swarm.fall(1, t);
    else swarm.flock(dt, t);
    outside.update(12.3 + t * 0.4, t * 1.2);

    // the CRT: no signal, then the case file; dark through the night; the file again at the end, blinking
    crt.uniforms.uTime.value = t;
    crt.uniforms.uStatic.value = 0.04;
    crt.uniforms.uPower.value = 1;
    displays.clockText("03:14");
    if (i < FILE_AT) displays.crtReady(t);
    else if (i === FILE_AT) displays.crtFile(Math.min(1, u * 1.25), t, false);
    else if (i < DARK_AT) displays.crtFile(1, t, false);
    else if (i === DARK_AT) {
      displays.clockText(u < 0.38 ? "02:59" : "03:00");
      crt.uniforms.uPower.value = 1 - smooth(0.42, 0.6, u);
      crt.uniforms.uStatic.value = u > 0.38 && u < 0.6 ? 0.7 : 0.04;
      displays.crtFile(1, t, false);
    } else if (i < OPEN_AT) crt.uniforms.uPower.value = 0;
    else {
      crt.uniforms.uPower.value = i === OPEN_AT ? smooth(0.02, 0.22, u) : 1;
      displays.crtFile(1, t, true);
    }
    displays.voiceDraw(t, line.shot === "voice" && u > 0.12 && u < 0.85);
    desk.parts.leds.forEach((l, n) => (l.visible = Math.floor(t * (1.3 + n * 0.4) + n) % 3 !== 0));
    const awake = (line.shot === "learned" && u > 0.3) || line.shot === "end";
    if (awake !== desk.parts.dog.awake()) desk.parts.dog.setAwake(awake);
    // the close-up: the eye is dark, then flickers on
    if (eye) {
      const big = line.shot === "eye";
      eye.scale.setScalar(big ? 1.5 : 1);
      eye.visible = !big || (u > 0.6 && !(u > 0.63 && u < 0.66));
    }
    post.bloom.strength = awake ? 0.35 : 0.75; // up close, the lit face would bloom into a blur
    desk.parts.dog.update(dt, t, awake && line.shot !== "eye" ? camera.position : dogLook);
    if (line.shot !== lastShot || ROBOT_SHOTS.has(line.shot)) renderer.shadowMap.needsUpdate = true;
    lastShot = line.shot;

    look.uniforms.uMode.value = shot.look;
    look.uniforms.uTime.value = t;
    look.uniforms.uRain.value = shot.rain ? shot.rain(u) : 0;
    const cut = Math.min(t - starts[i], end - t);
    look.uniforms.uFade.value = Math.min(1, 0.25 + cut * 3) * (1 - smooth(TITLE - 1.6, TITLE - 0.2, t)) * smooth(t0, t0 + 1.2, t) * smooth(0, 2.5, t);
    post.composer.render(dt);

    // 2D on top
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, ov.width, ov.height);
    o.setTransform(k, 0, 0, k, 0, 0);
    if (shot.bars) {
      o.fillStyle = "#000";
      const bh = Math.round((H - W / 2.39) / 2);
      o.fillRect(0, 0, W, bh);
      o.fillRect(0, H - bh, W, bh);
    }
    o.textBaseline = "top";
    if (shot.look === 1) cctv(t);
    if (shot.look === 2) vision(t, u);
    if (line.shot === "sensors") sensors(t, u);
    if (line.shot === "mercy") mercy(u);
    if (t > TITLE - 0.4) title(t - TITLE);
    show(t);
  }

  /** The word, then the stamp on the file. */
  function mercy(u: number): void {
    const g = o;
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
      const z = 1 + (1 - s) * 0.6;
      g.scale(z, z);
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
  function title(dt: number): void {
    const g = o;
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

  function hud(color: string, size = 18): void {
    o.fillStyle = color;
    o.font = `${size}px ${PIXEL}`;
  }

  function cctv(t: number): void {
    hud("rgba(220,255,230,.9)");
    o.fillText("CASE 06-117 · CAM 02", 28, 24);
    const s = Math.floor(7 + t);
    // up top, out of the subtitles' way
    o.fillText(`2026-12-01  03:${String(14 + Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`, 28, 50);
    if (Math.floor(t * 1.6) % 2 === 0) {
      o.fillStyle = "#ff3b30";
      o.beginPath();
      o.arc(W - 96, 34, 7, 0, Math.PI * 2);
      o.fill();
      hud("rgba(220,255,230,.9)");
      o.fillText("REC", W - 82, 24);
    }
  }

  const OBJECTS: { label: string; c: V3; s: V3; p: number }[] = [
    { label: "MUG", c: [-0.27, 0.8, -1.2], s: [0.13, 0.13, 0.12], p: 0.97 },
    { label: "CRT", c: [0, 1.07, -1.45], s: [0.56, 0.46, 0.4], p: 0.94 },
    { label: "LAMP", c: [-0.68, 0.98, -1.62], s: [0.3, 0.5, 0.25], p: 0.91 },
    { label: "PLANT", c: [-1.32, 1.05, -1.62], s: [0.6, 0.62, 0.5], p: 0.88 },
    { label: "CARTRIDGE ×8", c: [0.62, 0.92, -1.6], s: [0.3, 0.37, 0.16], p: 0.93 },
    { label: "CONTROLLER", c: [0.12, 0.755, -1.06], s: [0.17, 0.03, 0.08], p: 0.86 },
    { label: "PHONE", c: [0.4, 0.82, -1.14], s: [0.1, 0.17, 0.08], p: 0.79 },
    { label: "SPEAKER", c: [vc.x, vc.y - 0.01, vc.z], s: [0.26, 0.19, 0.12], p: 0.83 },
  ];
  function rect(c: V3 | THREE.Vector3, s: V3): number[] | null {
    const cv = Array.isArray(c) ? c : [c.x, c.y, c.z];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let q = 0; q < 8; q++) {
      const p = v([cv[0] + ((q & 1) - 0.5) * s[0], cv[1] + (((q >> 1) & 1) - 0.5) * s[1], cv[2] + (((q >> 2) & 1) - 0.5) * s[2]]).project(camera);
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
  function vision(t: number, u: number): void {
    const g = o;
    hud("rgba(255,240,220,.92)", 17);
    g.fillText("UNIT-6 · THERMAL · DEPTH", 26, 22);
    let n = 0;
    OBJECTS.forEach((ob, q) => {
      const r = rect(ob.c, ob.s);
      if (!r) return;
      n++;
      const j = (hash(q * 13 + Math.floor(t * 8)) - 0.5) * 3;
      const [x0, y0, x1, y1] = r.map((z) => z + j);
      g.strokeStyle = q % 2 ? "#6ff3ff" : "#ffb347";
      g.lineWidth = 2;
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      const p = (ob.p - hash(q + Math.floor(t * 3)) * 0.03).toFixed(2);
      const txt = `${ob.label} ${p}`;
      g.fillStyle = g.strokeStyle;
      g.fillRect(x0, y0 - 20, g.measureText(txt).width + 10, 20);
      g.fillStyle = "#06070f";
      g.fillText(txt, x0 + 5, y0 - 19);
    });
    hud("rgba(255,240,220,.92)", 17);
    g.fillText(`OBJECTS ${n}   HUMANS 0`, 26, 46);
    // late in the shot, something on the window that isn't an object
    if (u > 0.62 && Math.floor(t * 6) % 4 !== 0) {
      const r = rect([-0.35, 1.7, -2.0], [0.4, 0.75, 0.02]);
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

  function sensors(t: number, u: number): void {
    const g = o;
    g.globalAlpha = smooth(0.06, 0.16, u);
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
    hud("#ffb347", 16);
    g.fillText("ROOM · RECORDS", x, y - 6);
    rows.forEach(([key, val], q) => {
      if (u < 0.2 + q * 0.11) return;
      hud("rgba(239,232,214,.7)", 16);
      g.fillText(key, x, y + 24 + q * 30);
      hud(key.startsWith("SLEEP") ? "#ff6b5b" : "#efe8d6", 16);
      g.textAlign = "right";
      g.fillText(val, x + 258, y + 24 + q * 30);
      g.textAlign = "left";
    });
    for (const p of sensorsAt) {
      const s = p.clone().project(camera);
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

  return {
    get active() {
      return active;
    },
    start,
    tick,
    resize: layout,
  };
}
