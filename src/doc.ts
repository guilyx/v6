import doc from "./doc.json";
import hero from "./hero.json";
import { startBed, stopBed } from "./bed";
import type { Tv } from "./hero";

// The About documentary: one narration file (rendered offline with an open TTS model, see
// scripts/narrate.py), subtitles, and a shot per line. Shots are crops of the hero picture, photos, or
// black title cards, so the whole film costs one MP3 and a few images already on the site.

const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PHOTOS = ["yosemite-landscape", "togo-cooking-girls-clors", "santabarabarapier"];
const [HW, HH] = hero.size;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const tc = (s: number) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A crop of the hero centred on a point, zoomed in. */
function heroCrop(fx: number, fy: number, zoom: number): string {
  const pos = (f: number) => Math.max(0, Math.min(100, ((f * zoom - 0.5) / (zoom - 1)) * 100));
  return `background-image:image-set(url(/hero/hero-1920.avif) type('image/avif'), url(/hero/hero-1920.webp) type('image/webp'));background-size:${zoom * 100}% auto;background-position:${pos(fx)}% ${pos(fy)}%`;
}

function shotHtml(shot: string): string {
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2 / HW, (a[1] + b[1]) / 2 / HH];
  if (shot === "window") {
    const [x0, y0, x1, y1] = hero.window;
    return `<div class="shot-img" style="${heroCrop((x0 + x1) / 2 / HW, (y0 + (y1 - y0) * 0.38) / HH, 1.7)}"></div>`;
  }
  if (shot === "desk") {
    const [fx, fy] = mid(hero.screen[0], hero.screen[1]);
    return `<div class="shot-img" style="${heroCrop(fx, fy + 0.05, 1.45)}"></div>`;
  }
  if (shot === "robot") {
    const [fx, fy] = mid(hero.visor[0], hero.visor[1]);
    return `<div class="shot-img" style="${heroCrop(fx - 0.01, fy + 0.03, 3.4)}"></div>`;
  }
  if (shot === "photos")
    return PHOTOS.map((p, i) => `<div class="shot-img" data-i="${i}" style="background-image:url(/photos/${p}-800.webp);opacity:${i ? 0 : 1};transition:opacity .8s"></div>`).join("");
  const [a, b, c] = shot.replace("card:", "").split("|");
  return `<p class="a">${a}</p><p class="b">${b}</p>${c ? `<p class="c">${c}</p>` : ""}`;
}

export function initDoc(tv: Tv): { play(): void } {
  const $ = (id: string) => document.getElementById(id)!;
  const root = $("doc");
  const audio = $("doc-audio") as HTMLAudioElement;
  const shotBox = $("doc-shot");
  const sub = $("doc-sub");
  const state = $("doc-state");
  const tcEl = $("doc-tc");
  const fill = $("doc-fill");
  const time = $("doc-time");
  const track = $("doc-track");
  const playBtn = $("doc-play");
  const lines = doc.lines;
  const total = doc.duration;

  // the transcript, for reading and for search engines
  $("doc-tx").innerHTML = lines.map((l) => `<li>${l.sub}</li>`).join("");

  let shots: HTMLElement[] = [];
  function build(): void {
    if (shots.length) return;
    shots = lines.map((l) => {
      const el = document.createElement("div");
      el.className = `shot ${l.shot.startsWith("card:") ? "shot-card" : ""}`;
      el.innerHTML = shotHtml(l.shot);
      shotBox.appendChild(el);
      return el;
    });
  }

  let current = -1;
  function show(t: number): void {
    let k = lines.findIndex((l, i) => t >= l.start - 0.25 && t < (lines[i + 1]?.start ?? Infinity) - 0.25);
    if (t < lines[0].start - 0.25) k = 0;
    if (k !== current && k >= 0) {
      shots[current]?.classList.remove("is-on");
      shots[k].classList.add("is-on");
      // restart the slow zoom on each new shot
      shots[k].querySelectorAll<HTMLElement>(".shot-img").forEach((el) => {
        el.style.animation = "none";
        void el.offsetWidth;
        el.style.animation = "";
      });
      current = k;
    }
    const line = lines[k];
    sub.textContent = line && t >= line.start - 0.1 && t <= line.end + 0.35 ? line.sub : "";
    if (line?.shot === "photos") {
      const i = Math.min(PHOTOS.length - 1, Math.floor(((t - line.start) / (line.end - line.start)) * PHOTOS.length));
      shots[k].querySelectorAll<HTMLElement>("[data-i]").forEach((el) => (el.style.opacity = String(Number(el.dataset.i) === i ? 1 : 0)));
    }
    fill.style.width = `${(t / total) * 100}%`;
    time.textContent = `${mmss(t)} / ${mmss(total)}`;
    tcEl.textContent = tc(t);
    track.setAttribute("aria-valuenow", String(Math.round(t)));
  }

  let raf = 0;
  const loop = () => {
    show(audio.currentTime);
    tv.show("▶ PLAY", `${mmss(audio.currentTime)} / ${mmss(total)}`, "ABOUT.DOC", audio.currentTime / total);
    raf = requestAnimationFrame(loop);
  };

  function play(): void {
    build();
    root.classList.add("is-started");
    if (audio.ended) audio.currentTime = 0;
    void audio.play();
  }
  function pause(): void {
    audio.pause();
  }

  audio.addEventListener("play", () => {
    state.textContent = "▶ PLAY";
    playBtn.textContent = "❚❚";
    playBtn.setAttribute("aria-label", "Pause");
    if (!CALM) startBed();
    cancelAnimationFrame(raf);
    loop();
  });
  audio.addEventListener("pause", () => {
    state.textContent = audio.ended ? "■ END" : "❚❚ PAUSE";
    playBtn.textContent = "▶";
    playBtn.setAttribute("aria-label", "Play");
    stopBed();
    cancelAnimationFrame(raf);
    show(audio.currentTime);
    tv.idle();
  });
  audio.addEventListener("ended", () => {
    sub.textContent = "";
    tv.idle();
  });

  $("doc-big").addEventListener("click", play);
  playBtn.addEventListener("click", () => (audio.paused ? play() : pause()));
  const seek = (t: number) => {
    build();
    root.classList.add("is-started");
    audio.currentTime = Math.max(0, Math.min(total - 0.1, t));
    show(audio.currentTime);
  };
  track.addEventListener("click", (e) => {
    const r = track.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * total);
  });
  track.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") seek(audio.currentTime + 5);
    if (e.key === "ArrowLeft") seek(audio.currentTime - 5);
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (audio.paused) play();
      else pause();
    }
  });

  return { play };
}
