import doc from "./doc.json";
import hero from "./hero.json";

// The live layer over the baked picture. Every position comes from src/hero.json, which the bake writes:
// pixel coordinates in the 2560×1440 render, placed here as percentages of the stage.

const [W, H] = hero.size;
const LEN = `${String(Math.floor(doc.duration / 60)).padStart(2, "0")}:${String(Math.round(doc.duration % 60)).padStart(2, "0")}`;
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;

type Pt = number[];
function place(el: HTMLElement, a: Pt, b: Pt): void {
  el.style.left = `${(Math.min(a[0], b[0]) / W) * 100}%`;
  el.style.top = `${(Math.min(a[1], b[1]) / H) * 100}%`;
  el.style.width = `${(Math.abs(b[0] - a[0]) / W) * 100}%`;
  el.style.height = `${(Math.abs(b[1] - a[1]) / H) * 100}%`;
}
function at(el: HTMLElement, p: Pt): void {
  el.style.left = `${(p[0] / W) * 100}%`;
  el.style.top = `${(p[1] / H) * 100}%`;
}

export interface Tv {
  show(top: string, mid: string, bottom: string, progress?: number): void;
  idle(): void;
}

export function initHero(onPlay: () => void): Tv {
  const $ = (id: string) => document.getElementById(id)!;
  const stage = $("stage");
  const tvEl = $("tv");
  tvEl.setAttribute("aria-label", `Play the documentary about Erwin, ${LEN.replace(/^0/, "")}`);
  place(tvEl, hero.screen[0], hero.screen[1]);
  place($("clock"), hero.clock[0], hero.clock[1]);
  place(stage.querySelector<HTMLElement>(".visor")!, hero.visor[0], hero.visor[1]);
  place(stage.querySelector<HTMLElement>(".neon")!, hero.neon[0], hero.neon[1]);
  at(stage.querySelector<HTMLElement>(".lamp")!, hero.bulb[0]);
  at(stage.querySelector<HTMLElement>(".steam")!, hero.mug[0]);
  const [wx0, wy0, wx1, wy1] = hero.window;
  const canvas = $("swarm") as HTMLCanvasElement;
  place(canvas, [wx0, wy0], [wx1, wy1]);

  // ── the console's clock: Abu Dhabi time ──
  const clock = $("clock");
  const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dubai" });
  const tick = () => {
    const [h, m] = fmt.format(new Date()).split(":");
    clock.innerHTML = `${h}<span class="colon">:</span>${m}`;
  };
  tick();
  setInterval(tick, 10000);

  // ── Unit 6's eye follows the pointer ──
  const eye = $("eye");
  const visor = stage.querySelector<HTMLElement>(".visor")!;
  addEventListener(
    "pointermove",
    (e) => {
      const r = visor.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / innerWidth;
      eye.style.setProperty("--ex", `${Math.max(-1, Math.min(1, dx * 2.2)) * r.width * 0.32}px`);
    },
    { passive: true },
  );

  // ── the CRT ──
  const tvState = $("tv-state");
  const tvCh = $("tv-ch");
  const tvMid = $("tv-mid");
  const tvBot = $("tv-bot");
  let booted = false;
  const tv: Tv = {
    show(top, mid, bottom, progress) {
      tvState.textContent = top;
      tvBot.textContent = bottom;
      tvMid.innerHTML = progress === undefined ? `<span class="blink">${mid}</span>` : `<span class="tv-bar"><i style="width:${progress * 100}%"></i></span><span>${mid}</span>`;
    },
    idle() {
      if (!booted) return;
      tvCh.textContent = "CH 06";
      tv.show("■ READY", "▶ PRESS PLAY", `ABOUT.DOC · ${LEN}`);
    },
  };
  let pct = 0;
  const boot = setInterval(
    () => {
      pct = Math.min(100, pct + 4 + Math.random() * 9);
      tv.show("▶▶ LOADING", `${Math.round(pct)}%`, `ABOUT.DOC · ${LEN}`, pct / 100);
      if (pct >= 100) {
        clearInterval(boot);
        booted = true;
        tv.idle();
      }
    },
    CALM ? 1 : 140,
  );
  tvEl.addEventListener("click", onPlay);

  startSwarm(canvas);
  return tv;
}

// ── The swarm: boids in the sky, and now and then a formation drawn on a pixel grid ──

const N = 150;
type Mode = "flock" | "name" | "eye" | "heart";
const HEART = [".##...##.", "####.####", "#########", ".#######.", "..#####..", "...###...", "....#...."];
// A 5×7 dot font: few enough dots that every one of them is a drone.
const GLYPHS: Record<string, string[]> = {
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#.#.#", "#..##", "#...#", "#...#"],
};

function textCells(text: string): [number, number][] {
  const out: [number, number][] = [];
  const w = text.length * 6 - 1;
  [...text].forEach((ch, k) => GLYPHS[ch].forEach((row, y) => [...row].forEach((c, x) => c === "#" && out.push([k * 6 + x - w / 2, y - 3]))));
  return out;
}

function sprite(r: number, g: number, b: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const x = c.getContext("2d")!;
  const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, `rgba(255,255,255,1)`);
  grd.addColorStop(0.18, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(0.45, `rgba(${r},${g},${b},.35)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd;
  x.fillRect(0, 0, 32, 32);
  return c;
}

function startSwarm(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d")!;
  const mask = new Image();
  mask.src = "/hero/window-mask.png";
  const AR = (hero.window[2] - hero.window[0]) / (hero.window[3] - hero.window[1]);
  const SPR = { white: sprite(200, 235, 255), warm: sprite(255, 226, 170), cyan: sprite(110, 240, 255), red: sprite(255, 70, 60), pink: sprite(255, 110, 180) };
  type Spr = keyof typeof SPR;

  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const vx = new Float32Array(N);
  const vy = new Float32Array(N);
  const tx = new Float32Array(N);
  const ty = new Float32Array(N);
  const has = new Uint8Array(N);
  const col: Spr[] = Array(N).fill("white");
  for (let i = 0; i < N; i++) {
    px[i] = 0.3 + Math.random() * (AR - 0.6);
    py[i] = 0.12 + Math.random() * 0.4;
    vx[i] = (Math.random() - 0.5) * 0.2;
    vy[i] = (Math.random() - 0.5) * 0.05;
  }
  // formations sit in the left pane, under the neon and clear of the middle bar
  const CX = AR * 0.255;
  const CY = 0.385;
  let mode: Mode = "flock";
  let eyeMap: number[] = [];
  let pointer = [0, 0];
  addEventListener(
    "pointermove",
    (e) => {
      const r = canvas.getBoundingClientRect();
      pointer = [((e.clientX - r.left) / r.width - 0.5) * 2, ((e.clientY - r.top) / r.height - 0.4) * 2];
    },
    { passive: true },
  );

  function formation(cells: [number, number][], s: number, color: Spr): void {
    const pts = cells.length > N ? cells.filter((_, k) => k % Math.ceil(cells.length / N) === 0) : cells;
    const order = [...Array(N).keys()].sort((a, b) => px[a] - px[b]);
    const slots = pts.map(([x, y]) => [CX + x * s, CY + y * s]).sort((a, b) => a[0] - b[0]);
    has.fill(0);
    slots.forEach((p, k) => {
      const i = order[Math.floor((k * N) / slots.length)];
      has[i] = 1;
      tx[i] = p[0];
      ty[i] = p[1];
      col[i] = color;
    });
    for (let i = 0; i < N; i++) if (!has[i]) col[i] = "white";
  }
  function eyeSlots(t: number, init = false): void {
    const lid = t % 5 < 0.15 ? 0.1 : 1;
    const pts: [number, number, Spr][] = [];
    for (let k = 0; k <= 26; k++) {
      const s = -1 + (2 * k) / 26;
      const y = 0.11 * (1 - s * s) * lid;
      pts.push([0.33 * s, y, "white"], [0.33 * s, -y, "white"]);
    }
    const ix = Math.max(-1, Math.min(1, pointer[0] * 2 + 1)) * 0.14;
    const iy = Math.max(-1, Math.min(1, pointer[1])) * 0.04 * lid;
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      pts.push([ix + Math.cos(a) * 0.075, iy + Math.sin(a) * 0.075 * lid, "cyan"]);
    }
    for (let k = 0; k < 5; k++) pts.push([ix + (k ? Math.cos(k * 1.57) * 0.025 : 0), iy + (k ? Math.sin(k * 1.57) * 0.025 * lid : 0), "red"]);
    if (init) {
      // pair drones and points left to right once, then keep the pairing so nobody crosses paths
      const order = [...Array(N).keys()].sort((p, q) => px[p] - px[q]);
      const byX = pts.map((_, k) => k).sort((p, q) => pts[p][0] - pts[q][0]);
      has.fill(0);
      eyeMap = [];
      byX.forEach((k, j) => {
        const i = order[Math.floor((j * N) / byX.length)];
        has[i] = 1;
        eyeMap[k] = i;
      });
      for (let i = 0; i < N; i++) if (!has[i]) col[i] = "white";
    }
    pts.forEach(([x, y, c], k) => {
      const i = eyeMap[k];
      if (i === undefined) return;
      tx[i] = CX + x;
      ty[i] = CY + y;
      col[i] = c;
    });
  }
  const NAME = textCells("ERWIN");
  const HEART_CELLS: [number, number][] = [];
  HEART.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && HEART_CELLS.push([(x - 4) * 1.5, (y - 3) * 1.5])));
  const SEQ: [Mode, number][] = [
    ["flock", 7],
    ["name", 6],
    ["flock", 8],
    ["eye", 9],
    ["flock", 8],
    ["heart", 5],
  ];
  let seq = -1;
  let until = 0;
  function next(t: number): void {
    seq = (seq + 1) % SEQ.length;
    const [m, d] = SEQ[seq];
    mode = m;
    until = t + d;
    if (m === "flock") {
      has.fill(0);
      col.fill("white");
    }
    if (m === "name") formation(NAME, 0.03, "warm");
    if (m === "heart") formation(HEART_CELLS, 0.024, "pink");
    if (m === "eye") eyeSlots(t, true);
  }

  let cw = 0;
  let ch = 0;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const size = () => {
    cw = Math.round(canvas.clientWidth * dpr);
    ch = Math.round(canvas.clientHeight * dpr);
    canvas.width = cw;
    canvas.height = ch;
  };
  new ResizeObserver(size).observe(canvas);
  size();

  function step(dt: number, t: number): void {
    if (t > until) next(t);
    if (mode === "eye") eyeSlots(t);
    for (let i = 0; i < N; i++) {
      let ax = 0;
      let ay = 0;
      if (has[i]) {
        ax = 9 * (tx[i] - px[i]) - 5.4 * vx[i];
        ay = 9 * (ty[i] - py[i]) - 5.4 * vy[i];
      } else {
        let cx = 0;
        let cy = 0;
        let mx = 0;
        let my = 0;
        let sx = 0;
        let sy = 0;
        let n = 0;
        for (let j = 0; j < N; j++) {
          if (j === i || has[j]) continue;
          const dx = px[j] - px[i];
          const dy = py[j] - py[i];
          const d2 = dx * dx + dy * dy;
          if (d2 > 0.012) continue;
          n++;
          cx += dx;
          cy += dy;
          mx += vx[j];
          my += vy[j];
          if (d2 < 0.0009) {
            sx -= dx / (d2 + 1e-4);
            sy -= dy / (d2 + 1e-4);
          }
        }
        if (n) {
          ax += (cx / n) * 0.8 + (mx / n - vx[i]) * 1.2 + sx * 0.0016;
          ay += (cy / n) * 0.8 + (my / n - vy[i]) * 1.2 + sy * 0.0016;
        }
        // stay in the sky, above the towers, inside the window
        if (px[i] < 0.12) ax += 0.6;
        if (px[i] > AR - 0.12) ax -= 0.6;
        if (py[i] < 0.1) ay += 0.5;
        if (py[i] > 0.52) ay -= 0.6;
        const sp = Math.hypot(vx[i], vy[i]);
        if (sp < 0.06) {
          ax += vx[i] * 2;
          ay += vy[i] * 2;
        }
      }
      vx[i] += ax * dt;
      vy[i] += ay * dt;
      if (!has[i]) {
        const sp = Math.hypot(vx[i], vy[i]);
        if (sp > 0.22) {
          vx[i] *= 0.22 / sp;
          vy[i] *= 0.22 / sp;
        }
      }
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
    }
  }

  function draw(t: number): void {
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, cw, ch);
    ctx.globalCompositeOperation = "lighter";
    const s = cw / AR;
    const r = Math.max(3, cw / 300);
    for (let i = 0; i < N; i++) {
      const strobe = (t * 0.8 + i * 0.137) % 1 > 0.985 ? 1.8 : 1;
      const rr = r * (has[i] ? 1.55 : 0.85) * strobe;
      ctx.drawImage(SPR[col[i]], px[i] * s - rr, py[i] * ch - rr, rr * 2, rr * 2);
    }
    if (mask.complete && mask.naturalWidth) {
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(mask, 0, 0, cw, ch);
    }
  }

  if (CALM) {
    formation(NAME, 0.03, "warm");
    for (let i = 0; i < N; i++) if (has[i]) [px[i], py[i]] = [tx[i], ty[i]];
    mask.onload = () => draw(0);
    draw(0);
    return;
  }

  // 30 fps is plenty for lights in the distance; nothing runs when the picture is off screen
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
  let last = performance.now();
  let acc = 0;
  let t = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!visible || document.hidden) return;
    acc += dt;
    if (acc < 1 / 30) return;
    t += acc;
    step(Math.min(acc, 1 / 20), t);
    acc = 0;
    draw(t);
  };
  requestAnimationFrame(frame);
}
