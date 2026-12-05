// The swarm over the skyline: boids in the sky, and now and then a formation drawn on a pixel grid.
// No DOM in here, so it can run in a worker on an OffscreenCanvas and keep the page's main thread free.

export type SwarmMsg =
  | { type: "size"; w: number; h: number }
  | { type: "pointer"; x: number; y: number }
  | { type: "visible"; v: boolean };

type Canvas2D = HTMLCanvasElement | OffscreenCanvas;

const N = 110;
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

function sprite(r: number, g: number, b: number): Canvas2D {
  const c: Canvas2D = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(32, 32) : Object.assign(document.createElement("canvas"), { width: 32, height: 32 });
  const x = c.getContext("2d") as CanvasRenderingContext2D;
  const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, `rgba(255,255,255,1)`);
  grd.addColorStop(0.18, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(0.45, `rgba(${r},${g},${b},.35)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd;
  x.fillRect(0, 0, 32, 32);
  return c;
}

/** Starts the swarm drawing into canvas; returns the function that takes size, pointer and visibility. */
export function runSwarm(canvas: Canvas2D, opts: { AR: number; calm: boolean; w: number; h: number }): (m: SwarmMsg) => void {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const AR = opts.AR;
  const CALM = opts.calm;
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

  // Lights in the distance don't need retina pixels: the canvas is drawn at 1× and scaled by CSS.
  let cw = 0;
  let ch = 0;
  const size = (w: number, h: number) => {
    cw = canvas.width = Math.max(1, w);
    ch = canvas.height = Math.max(1, h);
  };
  size(opts.w, opts.h);

  // Neighbours come from a coarse grid, so each drone looks at a handful of others, not all of them.
  const R2 = 0.012;
  const CELL = Math.sqrt(R2);
  const GW = Math.ceil(AR / CELL) + 2;
  const GH = Math.ceil(1 / CELL) + 2;
  const head = new Int32Array(GW * GH);
  const nextIn = new Int32Array(N);
  const cellOf = (x: number, y: number) => (Math.min(GH - 1, Math.max(0, Math.floor(y / CELL) + 1)) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / CELL) + 1))) | 0;

  function step(dt: number, t: number): void {
    if (t > until) next(t);
    if (mode === "eye") eyeSlots(t);
    head.fill(-1);
    for (let i = 0; i < N; i++) {
      if (has[i]) continue;
      const c = cellOf(px[i], py[i]);
      nextIn[i] = head[c];
      head[c] = i;
    }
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
        const c0 = cellOf(px[i], py[i]);
        for (let gy = -1; gy <= 1; gy++)
          for (let gx = -1; gx <= 1; gx++) {
            for (let j = head[c0 + gy * GW + gx] ?? -1; j >= 0; j = nextIn[j]) {
              if (j === i) continue;
              const dx = px[j] - px[i];
              const dy = py[j] - py[i];
              const d2 = dx * dx + dy * dy;
              if (d2 > R2) continue;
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
    const r = Math.max(2.5, cw / 300);
    for (let i = 0; i < N; i++) {
      const strobe = (t * 0.8 + i * 0.137) % 1 > 0.985 ? 1.8 : 1;
      const rr = r * (has[i] ? 1.55 : 0.85) * strobe;
      ctx.drawImage(SPR[col[i]], (px[i] * s - rr) | 0, (py[i] * ch - rr) | 0, (rr * 2) | 0, (rr * 2) | 0);
    }
  }

  const handle = (m: SwarmMsg) => {
    if (m.type === "size") {
      size(m.w, m.h);
      draw(t);
    }
    if (m.type === "pointer") pointer = [m.x, m.y];
    if (m.type === "visible") {
      const was = visible;
      visible = m.v;
      if (visible && !was && !CALM) schedule();
    }
  };

  let t = 0;
  let visible = true;
  if (CALM) {
    formation(NAME, 0.03, "warm");
    for (let i = 0; i < N; i++) if (has[i]) [px[i], py[i]] = [tx[i], ty[i]];
    draw(0);
    return handle;
  }

  // 24 fps is plenty for lights in the distance, and nothing runs while the picture is off screen.
  const FRAME = 1000 / 24;
  let last = performance.now();
  let timer = 0;
  function schedule(): void {
    clearTimeout(timer);
    last = performance.now();
    timer = setTimeout(tick, FRAME) as unknown as number;
  }
  function tick(): void {
    if (!visible) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    step(Math.min(dt, 1 / 20), t);
    draw(t);
    timer = setTimeout(tick, FRAME) as unknown as number;
  }
  schedule();
  return handle;
}
