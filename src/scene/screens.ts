import * as THREE from "three";
import { MINCHO, PIXEL, canvasTex } from "./toon";

// Everything in the room that's drawn rather than modelled: the CRT shader, the terminal on the beige PC,
// the cartridge labels, the title-card poster, the neon sign.

export function crtMaterial(map: THREE.Texture | null, opts: { bright?: number; lines?: number; offTint?: THREE.ColorRepresentation } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      uMap: { value: map },
      uOsd: { value: null as THREE.Texture | null },
      uOsdA: { value: 0 },
      uHas: { value: map ? 1 : 0 },
      uOn: { value: map ? 1 : 0 },
      uPower: { value: map ? 1 : 0 },
      uStatic: { value: 0 },
      uTime: { value: 0 },
      uBright: { value: opts.bright ?? 1.5 },
      uLines: { value: opts.lines ?? 240 },
      uOff: { value: new THREE.Color(opts.offTint ?? 0x0a0d14) },
      uHover: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uMap; uniform sampler2D uOsd; uniform float uOsdA; uniform float uHas; uniform float uOn; uniform float uPower;
      uniform float uStatic; uniform float uTime; uniform float uBright; uniform float uLines; uniform vec3 uOff; uniform float uHover;
      float hash(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      vec2 barrel(vec2 uv){ vec2 c = uv*2.0-1.0; c *= 1.0 + 0.07*dot(c,c); return c*0.5+0.5; }
      void main(){
        vec2 uv = barrel(vUv);
        vec2 c = vUv*2.0-1.0;
        float inside = step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);
        // a little horizontal wobble, like a tape
        uv.x += sin(uv.y*180.0 + uTime*8.0) * 0.0007 * uOn;
        vec3 img = uHas > 0.5 ? texture2D(uMap, uv).rgb : vec3(0.0);
        // chromatic fringe
        if (uHas > 0.5) { img.r = texture2D(uMap, uv + vec2(0.0018,0.0)).r; img.b = texture2D(uMap, uv - vec2(0.0018,0.0)).b; }
        float n = hash(vec3(floor(uv*vec2(260.0,200.0)), floor(uTime*24.0)));
        img = mix(img, vec3(n*0.9), uStatic);
        if (uOsdA > 0.0) { vec4 o = texture2D(uOsd, uv); img = mix(img, o.rgb, o.a * uOsdA); }
        float sl = 0.78 + 0.22*sin(uv.y*uLines*3.14159);
        float vig = smoothstep(1.35, 0.5, length(c*vec2(0.85,1.05)));
        // the tube powers on from a line in the middle
        float band = step(abs(vUv.y-0.5), max(0.002, uPower*0.5));
        float line = (1.0 - smoothstep(0.0, 0.006, abs(vUv.y-0.5))) * step(0.001, uPower) * (1.0 - uPower);
        vec3 col = img * sl * vig * uBright * uOn * band * inside + vec3(1.6,1.7,1.9) * line * 3.0;
        // off, it's a black mirror: dark glass, a soft highlight, a reflection band
        float d = length(c*vec2(0.9,1.1));
        vec3 off = uOff * (0.7 + 0.5*smoothstep(1.2, 0.1, d));
        float s = vUv.x*0.55 + vUv.y*0.85;
        off += vec3(0.10,0.11,0.16) * smoothstep(0.62,0.7,s) * smoothstep(0.86,0.7,s);
        off += vec3(0.05,0.05,0.08) * smoothstep(0.25,0.3,s) * smoothstep(0.38,0.3,s);
        off += vec3(0.06,0.08,0.12) * uHover;
        col += off * (1.0 - uOn);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// ── The terminal on the beige PC ──

const SCRIPT = [
  "UNIT-6 BIOS v0.6   (C)1998",
  "MEMORY TEST  640K OK",
  "",
  "> login erwin",
  "welcome back. it's 3 a.m.",
  "> tail -f swarm07.log",
];

function logBlock(r: () => number): string[] {
  const u = String(3 + Math.floor(r() * 28)).padStart(2, "0");
  const v = String(3 + Math.floor(r() * 28)).padStart(2, "0");
  const lam = (0.6 + r() * 0.35).toFixed(2);
  const kinds = [
    [`uav-${u}  link lost (rssi -9${Math.floor(r() * 9)})`, `agent   reading the last 8 s`, `agent   link flap, not a dead node`, `agent   proposes: relay via uav-${v}`, `rules   approved. bounded, reversible`, `uav-${u}  back on the mesh`, `swarm   whole again. l2 ${lam}`],
    [`uav-${u}  motor 3 current high`, `agent   reading the last 12 s`, `agent   bearing wear, not a fault`, `agent   proposes: land at next slot`, `rules   approved. a human is told`, `uav-${v}  takes slot ${u}`, `swarm   formation closed`],
    [`gcs     mission 2231 queued`, `score   0.91. weakest branch: rtl`, `rules   go`, `swarm   34 airborne`, `unit-6  someone is at the desk`, `unit-6  looking`, `unit-6  still looking`],
  ];
  return kinds[Math.floor(r() * kinds.length)];
}

export interface Terminal {
  tex: THREE.CanvasTexture;
  update(dt: number): void;
}

export function buildTerminal(): Terminal {
  const W = 512;
  const H = 384;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const lines: string[] = [];
  let queue = [...SCRIPT];
  let typing = "";
  let target = "";
  let acc = 0;
  let pause = 0;
  let blink = 0;
  let seed = 7;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Dubai" });
  const LH = 21;
  const MAX = Math.floor((H - 40) / LH);

  const draw = () => {
    g.fillStyle = "#03100a";
    g.fillRect(0, 0, W, H);
    g.font = `17px ${PIXEL}`;
    g.textBaseline = "top";
    g.shadowColor = "rgba(125,255,154,.7)";
    g.shadowBlur = 6;
    g.fillStyle = "#7dff9a";
    const shown = [...lines, typing + (blink % 1 < 0.5 ? "█" : "")].slice(-MAX);
    shown.forEach((l, i) => g.fillText(l, 18, 34 + i * LH));
    g.shadowBlur = 0;
    g.fillStyle = "#1f5f34";
    g.fillRect(0, 0, W, 24);
    g.fillStyle = "#03100a";
    g.font = `14px ${PIXEL}`;
    g.fillText(`SWARM07  ABU DHABI ${clock.format(new Date())}`, 12, 5);
    tex.needsUpdate = true;
  };

  return {
    tex,
    update(dt) {
      blink += dt;
      acc += dt;
      if (acc < 0.05) return;
      acc = 0;
      if (pause > 0) {
        pause -= 0.05;
        draw();
        return;
      }
      if (!target) {
        if (!queue.length) {
          const ts = clock.format(new Date());
          queue = logBlock(r).map((l) => `${ts} ${l}`);
          queue.push("");
        }
        target = queue.shift()!;
        if (target === "") {
          lines.push("");
          target = "";
          pause = 1.4;
          draw();
          return;
        }
      }
      const isCmd = target.startsWith(">");
      typing = target.slice(0, typing.length + (isCmd ? 1 : 3));
      if (typing.length >= target.length) {
        lines.push(typing);
        if (lines.length > 60) lines.splice(0, 20);
        typing = "";
        target = "";
        pause = isCmd ? 0.5 : 0.18 + r() * 0.3;
      }
      draw();
    },
  };
}

// ── Cartridge labels ──

export interface CartInfo {
  key: string;
  title: string;
  color: string;
  year: string;
}

export const CARTS: CartInfo[] = [
  { key: "grip", title: "grip", color: "#8b5cf6", year: "2026" },
  { key: "pymapf", title: "PyMAPF", color: "#16a34a", year: "2021" },
  { key: "kymatics", title: "Kymatics", color: "#f97316", year: "2026" },
  { key: "flybots", title: "flybots", color: "#0ea5e9", year: "2026" },
  { key: "rostree", title: "rostree", color: "#e11d48", year: "2026" },
  { key: "jupyddl", title: "PDDL", color: "#ca8a04", year: "2020" },
  { key: "roue", title: "roue", color: "#db2777", year: "2026" },
  { key: "clanker-labs", title: "Clanker", color: "#0d9488", year: "2026" },
];

export function cartLabel(c: CartInfo, i: number): THREE.CanvasTexture {
  return canvasTex(256, 280, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, c.color);
    grd.addColorStop(1, "#111");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // speed lines
    g.save();
    g.globalAlpha = 0.18;
    g.fillStyle = "#fff";
    for (let k = -4; k < 12; k++) {
      g.beginPath();
      g.moveTo(k * 34, h);
      g.lineTo(k * 34 + 14, h);
      g.lineTo(k * 34 + 14 + 160, 0);
      g.lineTo(k * 34 + 160, 0);
      g.fill();
    }
    g.restore();
    // a big shape behind the title, different per cart
    g.save();
    g.globalAlpha = 0.35;
    g.fillStyle = "#fff";
    g.translate(w * 0.62, h * 0.48);
    g.rotate(i * 0.7);
    g.beginPath();
    const sides = 3 + (i % 4);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      g.lineTo(Math.cos(a) * 86, Math.sin(a) * 86);
    }
    g.fill();
    g.restore();
    // the top band
    g.fillStyle = "#0b0b12";
    g.fillRect(0, 0, w, 44);
    g.fillStyle = "#f4f1ff";
    g.font = `20px ${PIXEL}`;
    g.textBaseline = "middle";
    g.fillText("ELJ-SOFT", 14, 23);
    g.fillStyle = "#ffe27a";
    g.textAlign = "right";
    g.fillText(c.year, w - 14, 23);
    g.textAlign = "left";
    // title, outlined, slanted like a box-art logo
    g.save();
    g.translate(16, h * 0.62);
    g.transform(1, 0, -0.18, 1, 0, 0);
    const fs = c.title.length > 6 ? 44 : 56;
    g.font = `${fs}px ${PIXEL}`;
    g.lineWidth = 8;
    g.strokeStyle = "#0b0b12";
    g.lineJoin = "round";
    g.strokeText(c.title.toUpperCase(), 0, 0);
    g.fillStyle = "#ffffff";
    g.fillText(c.title.toUpperCase(), 0, 0);
    g.restore();
    g.fillStyle = "rgba(255,255,255,.8)";
    g.font = `16px ${PIXEL}`;
    g.fillText("1 PLAYER", 16, h - 22);
  });
}

// ── The poster: a title card ──

export function posterTex(): THREE.CanvasTexture {
  return canvasTex(512, 720, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff";
    g.textBaseline = "alphabetic";
    const sx = (s: string, x: number, y: number, size: number, scale = 0.82) => {
      g.save();
      g.translate(x, y);
      g.scale(scale, 1);
      g.font = `800 ${size}px ${MINCHO}`;
      g.fillText(s, 0, 0);
      g.restore();
    };
    sx("第六話", 40, 110, 64);
    sx("ロボットは", 40, 300, 104);
    sx("見ている", 40, 430, 120);
    sx("EPISODE:06", 40, 560, 48);
    sx("THE ROBOT", 40, 620, 48);
    sx("IS WATCHING", 40, 680, 48);
  });
}

// ── The neon sign: 待機中, "on standby" ──

export function neonTex(): THREE.CanvasTexture {
  return canvasTex(640, 240, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = `800 170px ${MINCHO}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.shadowColor = "#ff4fa3";
    g.shadowBlur = 26;
    g.strokeStyle = "#ff8cc6";
    g.lineWidth = 10;
    g.strokeText("待機中", w / 2, h / 2 + 8);
    g.shadowBlur = 0;
    g.strokeStyle = "#ffe6f3";
    g.lineWidth = 3;
    g.strokeText("待機中", w / 2, h / 2 + 8);
  });
}

/** What the TV shows over the picture for a couple of seconds: channel and title. */
export function osdTex(): { tex: THREE.CanvasTexture; set(title: string): void } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 384;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return {
    tex,
    set(title) {
      g.clearRect(0, 0, c.width, c.height);
      g.font = `30px ${PIXEL}`;
      g.textBaseline = "top";
      g.lineWidth = 6;
      g.strokeStyle = "rgba(0,0,0,.8)";
      g.fillStyle = "#7dff9a";
      g.strokeText("CH 03", 34, 30);
      g.fillText("CH 03", 34, 30);
      g.fillStyle = "#ffffff";
      g.strokeText(`▶ ${title.toUpperCase()}`, 34, 70);
      g.fillText(`▶ ${title.toUpperCase()}`, 34, 70);
      tex.needsUpdate = true;
    },
  };
}
