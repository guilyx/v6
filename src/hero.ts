import maskUrl from "./assets/hero/window-mask.png";
import type { SwarmMsg } from "./swarm";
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
  // (where the visor is on screen is measured on resize and scroll, never inside the mouse handler)
  const eye = $("eye");
  const visor = stage.querySelector<HTMLElement>(".visor")!;
  let vr = visor.getBoundingClientRect();
  const measure = () => (vr = visor.getBoundingClientRect());
  addEventListener("resize", measure, { passive: true });
  addEventListener("scroll", measure, { passive: true });
  let eyeX = 0;
  let eyeQueued = false;
  addEventListener(
    "pointermove",
    (e) => {
      eyeX = Math.max(-1, Math.min(1, ((e.clientX - (vr.left + vr.width / 2)) / innerWidth) * 2.2)) * vr.width * 0.32;
      if (eyeQueued) return;
      eyeQueued = true;
      requestAnimationFrame(() => {
        eye.style.setProperty("--ex", `${eyeX.toFixed(1)}px`);
        eyeQueued = false;
      });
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

// ── The swarm runs in a worker when the browser can hand it the canvas, on the page otherwise ──

function startSwarm(canvas: HTMLCanvasElement): void {
  // The window mask is a CSS mask: the compositor applies it, instead of a full-canvas pass per frame.
  canvas.style.setProperty("mask-image", `url(${maskUrl})`);
  canvas.style.setProperty("-webkit-mask-image", `url(${maskUrl})`);
  const AR = (hero.window[2] - hero.window[0]) / (hero.window[3] - hero.window[1]);
  // drawn at 1× (at most 1100 px wide): these are glows in the distance
  const dims = () => {
    const w = Math.min(1100, Math.round(canvas.clientWidth));
    return { w, h: Math.round((w * canvas.clientHeight) / Math.max(1, canvas.clientWidth)) };
  };

  let send: (m: SwarmMsg) => void = () => {};
  const queue: SwarmMsg[] = [];
  if ("transferControlToOffscreen" in canvas && typeof Worker !== "undefined") {
    const off = canvas.transferControlToOffscreen();
    const worker = new Worker(new URL("./swarm.worker.ts", import.meta.url), { type: "module" });
    worker.postMessage({ type: "init", canvas: off, AR, calm: CALM, ...dims() }, [off]);
    send = (m) => worker.postMessage(m);
  } else {
    send = (m) => queue.push(m);
    void import("./swarm").then(({ runSwarm }) => {
      const handle = runSwarm(canvas, { AR, calm: CALM, ...dims() });
      send = handle;
      queue.splice(0).forEach(handle);
    });
  }

  new ResizeObserver(() => send({ type: "size", ...dims() })).observe(canvas);
  let onScreen = true;
  const vis = () => send({ type: "visible", v: onScreen && !document.hidden });
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    vis();
  }).observe(canvas);
  document.addEventListener("visibilitychange", vis);

  // the eye formation follows the pointer; the canvas rect is measured on resize and scroll only
  let cr = canvas.getBoundingClientRect();
  const measure = () => (cr = canvas.getBoundingClientRect());
  addEventListener("resize", measure, { passive: true });
  addEventListener("scroll", measure, { passive: true });
  let px = 0;
  let py = 0;
  let queued = false;
  addEventListener(
    "pointermove",
    (e) => {
      px = ((e.clientX - cr.left) / cr.width - 0.5) * 2;
      py = ((e.clientY - cr.top) / cr.height - 0.4) * 2;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        send({ type: "pointer", x: px, y: py });
      });
    },
    { passive: true },
  );
}
