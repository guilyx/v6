import posterUrl from "./assets/doc/poster.jpg";
import doc from "./doc.json";
import { startBed, stopBed } from "./bed";
import type { Tv } from "./hero";

// The About documentary: a film rendered offline from the same scene as the hero (bake/film.ts), with the
// narration muxed in (scripts/narrate.py, an open TTS model run locally). Subtitles come from src/doc.json,
// the same timings the film was cut to. Nothing loads until you press play.

const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function initDoc(tv: Tv): { play(): void } {
  const $ = (id: string) => document.getElementById(id)!;
  const root = $("doc");
  const film = $("doc-video") as HTMLVideoElement;
  const sub = $("doc-sub");
  const fill = $("doc-fill");
  const time = $("doc-time");
  const track = $("doc-track");
  const playBtn = $("doc-play");
  const lines = doc.lines;
  const total = doc.duration;

  // the length comes from the narration, so re-recording never leaves a stale number on the page
  $("doc-big-t").textContent = `A short documentary about me · ${mmss(total)}`;
  time.textContent = `0:00 / ${mmss(total)}`;
  track.setAttribute("aria-valuemax", String(Math.round(total)));
  $("doc-tx").innerHTML = lines.map((l) => `<li>${l.sub}</li>`).join("");

  // the poster only loads when the player is about to be seen (lazy images load far too early on phones)
  const poster = root.querySelector<HTMLImageElement>(".doc-poster")!;
  const io = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      poster.src = posterUrl;
      io.disconnect();
    },
    { rootMargin: "300px 0px" },
  );
  io.observe(root);

  function show(t: number): void {
    const line = lines.find((l) => t >= l.start - 0.1 && t <= l.end + 0.35);
    sub.textContent = line ? line.sub : "";
    fill.style.width = `${Math.min(100, (t / total) * 100)}%`;
    time.textContent = `${mmss(t)} / ${mmss(total)}`;
    track.setAttribute("aria-valuenow", String(Math.round(t)));
  }

  let raf = 0;
  const loop = () => {
    show(film.currentTime);
    tv.show("▶ PLAY", `${mmss(film.currentTime)} / ${mmss(total)}`, "ABOUT.DOC", film.currentTime / total);
    raf = requestAnimationFrame(loop);
  };

  function play(): void {
    root.classList.add("is-started");
    if (film.ended) film.currentTime = 0;
    void film.play();
  }

  film.addEventListener("play", () => {
    playBtn.textContent = "❚❚";
    playBtn.setAttribute("aria-label", "Pause");
    if (!CALM) startBed();
    cancelAnimationFrame(raf);
    loop();
  });
  film.addEventListener("pause", () => {
    playBtn.textContent = "▶";
    playBtn.setAttribute("aria-label", "Play");
    stopBed();
    cancelAnimationFrame(raf);
    show(film.currentTime);
    tv.idle();
  });
  film.addEventListener("ended", () => {
    sub.textContent = "";
    tv.idle();
  });

  $("doc-big").addEventListener("click", play);
  film.addEventListener("click", () => (film.paused ? play() : film.pause()));
  playBtn.addEventListener("click", () => (film.paused ? play() : film.pause()));
  const seek = (t: number) => {
    root.classList.add("is-started");
    film.currentTime = Math.max(0, Math.min(total - 0.1, t));
    show(film.currentTime);
  };
  track.addEventListener("click", (e) => {
    const r = track.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * total);
  });
  track.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") seek(film.currentTime + 5);
    if (e.key === "ArrowLeft") seek(film.currentTime - 5);
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (film.paused) play();
      else film.pause();
    }
  });

  return { play };
}
