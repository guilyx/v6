import filmUrl from "./assets/story/film.mp4";
import story from "./story.json";

// The opening: a two-minute film rendered offline from the same scene as the hero (bake/film.ts), with the
// narration and score muxed in (scripts/narrate.py). It plays in place, over the picture. Subtitles come
// from src/story.json, the same timings the film was cut to. Nothing loads until you press play.

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const LENGTH = mmss(Math.round(story.duration));

export function initOpening(): { play(): void } {
  const $ = (id: string) => document.getElementById(id)!;
  const cine = $("cine");
  const film = $("film") as HTMLVideoElement;
  const sub = $("cine-sub");
  const fill = $("cine-fill");
  const time = $("cine-time");
  const track = $("cine-track");
  const btn = $("cine-play");
  const lines = story.lines;
  const total = story.duration;

  // the length comes from the narration, so re-recording never leaves a stale number on the page
  $("slate-meta").textContent = `${LENGTH} · sound on`;
  track.setAttribute("aria-valuemax", String(Math.round(total)));
  $("tx").innerHTML = lines.map((l) => `<li>${l.sub}</li>`).join("");

  function show(t: number): void {
    const line = lines.find((l) => t >= l.start - 0.1 && t <= l.end + 0.4);
    if (sub.textContent !== (line?.sub ?? "")) sub.textContent = line?.sub ?? "";
    fill.style.width = `${Math.min(100, (t / total) * 100)}%`;
    time.textContent = `${mmss(t)} / ${LENGTH}`;
    track.setAttribute("aria-valuenow", String(Math.round(t)));
  }

  let raf = 0;
  const loop = () => {
    show(film.currentTime);
    raf = requestAnimationFrame(loop);
  };

  function open(): void {
    cine.hidden = false;
    document.body.classList.add("is-cine");
    requestAnimationFrame(() => cine.classList.add("is-on"));
  }
  function close(): void {
    cine.classList.remove("is-on");
    document.body.classList.remove("is-cine");
    setTimeout(() => {
      if (!cine.classList.contains("is-on")) cine.hidden = true;
    }, 450);
  }

  function play(): void {
    if (!film.src) film.src = filmUrl;
    open();
    if (film.ended) film.currentTime = 0;
    void film.play();
  }

  film.addEventListener("play", () => {
    btn.textContent = "❚❚";
    btn.setAttribute("aria-label", "Pause");
    cancelAnimationFrame(raf);
    loop();
  });
  film.addEventListener("pause", () => {
    btn.textContent = "▶";
    btn.setAttribute("aria-label", "Play");
    cancelAnimationFrame(raf);
    show(film.currentTime);
  });
  film.addEventListener("ended", () => {
    sub.textContent = "";
    $("play-label").textContent = "Watch it again";
    close();
    document.getElementById("about")!.scrollIntoView({ behavior: "smooth" });
  });

  const toggle = () => (film.paused ? play() : film.pause());
  film.addEventListener("click", toggle);
  btn.addEventListener("click", toggle);
  $("cine-skip").addEventListener("click", () => {
    film.pause();
    close();
    document.getElementById("about")!.scrollIntoView({ behavior: "smooth" });
  });
  const seek = (t: number) => {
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
  });
  addEventListener("keydown", (e) => {
    if (cine.hidden) return;
    if (e.key === "Escape") $("cine-skip").click();
    if (e.key === " " && document.activeElement === document.body) {
      e.preventDefault();
      toggle();
    }
  });

  return { play };
}
