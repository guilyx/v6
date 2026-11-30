import "@fontsource-variable/geist";
import "./styles.css";

import { initLock } from "./lock";
import { onSound, setSound, sfx, soundOn, wantMusic } from "./sound";
import { fmtTime, onSession, rated, sawSection, startSession } from "./session";
import type { RoomApi, RoomPick } from "./room";

const root = document.documentElement;
const HIFI = root.classList.contains("is-hifi");
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => [...el.querySelectorAll(s)] as T[];

const SECTIONS = ["now", "work", "projects", "writing", "about", "photos", "online"] as const;
type SectionId = (typeof SECTIONS)[number];
const TITLES: Record<SectionId, [string, string]> = {
  now: ["現在", "NOW"],
  work: ["仕事", "WORK"],
  projects: ["作品", "PROJECTS"],
  writing: ["文章", "WRITING"],
  about: ["自己紹介", "ABOUT"],
  photos: ["写真", "PHOTOS"],
  online: ["連絡", "ONLINE"],
};
/** Which thing in the room each section belongs to. */
const OBJECT: Record<SectionId, string> = {
  now: "window",
  work: "pc",
  projects: "tv",
  writing: "notebook",
  about: "dog",
  photos: "board",
  online: "phone",
};
const SECTION_OF: Record<string, SectionId> = {
  window: "now",
  pc: "work",
  tv: "projects",
  cart: "projects",
  console: "projects",
  notebook: "writing",
  dog: "about",
  board: "photos",
  phone: "online",
};

// ───────────── Shared: both modes ─────────────

function setMode(mode: "hifi" | "lofi"): void {
  try {
    localStorage.setItem("v6-mode", mode);
  } catch {
    /* ignore */
  }
  const url = new URL(location.href);
  url.search = "";
  location.href = url.toString();
}

$$<HTMLAnchorElement>("[data-mode]").forEach((a) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    setMode(a.dataset.mode as "hifi" | "lofi");
  }),
);

$$<HTMLButtonElement>("[data-sound]").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    setSound(!soundOn());
    if (soundOn()) sfx.select();
  }),
);
onSound((on) =>
  $$<HTMLButtonElement>("[data-sound]").forEach((b) => {
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "♪ Sound on" : "♪ Sound off";
  }),
);

// Theme (static page only).
$("#theme")?.addEventListener("click", () => {
  const next = root.dataset.theme === "light" ? "dark" : "light";
  root.dataset.theme = next;
  try {
    localStorage.setItem("v6-theme", next);
  } catch {
    /* ignore */
  }
});

// Why you got the static version.
if (!HIFI) {
  const notice = $("#notice");
  const text = $("#notice-text");
  const why = root.dataset.why;
  if (why === "nogl") {
    text.textContent = "This is the static version. Your browser can't draw the room (no WebGL), so here's everything as a page.";
    $("a", notice).parentElement!.hidden = true;
    notice.hidden = false;
    $$(".chip-go").forEach((a) => (a.hidden = true));
  } else if (why === "motion" || why === "weak") {
    text.textContent =
      why === "motion"
        ? "This is the static version, because your system asks for reduced motion. There's also a room: my desk at 3 a.m., a swarm outside the window, a CRT, and a robot in the corner that watches your cursor."
        : "This is the static version. Your device said it might struggle with the room: my desk at 3 a.m., a swarm outside the window, a CRT, and a robot in the corner that watches your cursor.";
    notice.hidden = false;
  }
}

// Rating. Nothing is sent; the page just rates you back.
const RATE_REPLY = [
  "",
  "One star. Noted. Your own rating just went down 0.4, which seems fair to both of us.",
  "Two stars. I'll take it personally, then I'll take it to standup.",
  "Three stars. Honest. Thanks.",
  "Four stars. Your rating went up 0.3. That's how this works now.",
  "Five stars. Your rating went up 0.3. It was sent to no one: there's no server.",
];
$$<HTMLButtonElement>("[data-star]").forEach((b, _, all) => {
  const n = Number(b.dataset.star);
  b.addEventListener("mouseenter", () => all.forEach((x) => x.classList.toggle("is-lit", Number(x.dataset.star) <= n)));
  b.addEventListener("click", () => {
    all.forEach((x) => {
      x.dataset.on = String(Number(x.dataset.star) <= n);
      x.setAttribute("aria-checked", String(x === b));
    });
    $("#rate-a").textContent = RATE_REPLY[n];
    rated(n);
    if (n >= 4) sfx.coin();
    else sfx.back();
  });
});
$(".stars")?.addEventListener("mouseleave", () =>
  $$<HTMLButtonElement>("[data-star]").forEach((x) => x.classList.toggle("is-lit", x.dataset.on === "true")),
);

// The viewer: photos in both modes, clips in the static page.
const viewer = $<HTMLDialogElement>("#viewer");
const vMedia = $("#viewer-media");
const vCap = $("#viewer-cap");
const photos = $$<HTMLAnchorElement>("#photo-grid a");
let vList: { kind: "img" | "video"; src: string; cap: string; poster?: string }[] = [];
let vIndex = 0;
function showViewer(i: number): void {
  vIndex = (i + vList.length) % vList.length;
  const it = vList[vIndex];
  vMedia.replaceChildren();
  if (it.kind === "img") {
    const img = new Image();
    img.src = it.src;
    img.alt = it.cap;
    vMedia.appendChild(img);
  } else {
    const v = document.createElement("video");
    v.src = it.src;
    v.poster = it.poster ?? "";
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.autoplay = true;
    v.controls = true;
    vMedia.appendChild(v);
  }
  vCap.textContent = it.cap;
  if (!viewer.open) viewer.showModal();
}
photos.forEach((a, i) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    vList = photos.map((p) => ({ kind: "img" as const, src: p.href, cap: p.dataset.caption ?? "" }));
    showViewer(i);
  }),
);
viewer.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (t === viewer || t.classList.contains("viewer-close")) viewer.close();
  const dir = t.closest<HTMLElement>("[data-dir]")?.dataset.dir;
  if (dir) showViewer(vIndex + Number(dir));
});
viewer.addEventListener("close", () => vMedia.replaceChildren());
viewer.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") showViewer(vIndex + 1);
  if (e.key === "ArrowLeft") showViewer(vIndex - 1);
});

const clipButtons = $$<HTMLButtonElement>("[data-play]");
function playInViewer(key: string): void {
  vList = clipButtons.map((b) => {
    const k = b.dataset.play!;
    const name = b.closest("li")?.querySelector("h3")?.firstChild?.textContent?.trim() ?? k;
    return { kind: "video" as const, src: `/work/${k}.mp4`, poster: `/work/${k}.webp`, cap: name };
  });
  showViewer(clipButtons.findIndex((b) => b.dataset.play === key));
}

if (!HIFI) {
  clipButtons.forEach((b) => b.addEventListener("click", () => playInViewer(b.dataset.play!)));
} else {
  startRoomMode();
}

// ───────────── The room ─────────────

function startRoomMode(): void {
  startSession();
  const stage = $("#stage");
  const page = $("#content");
  const scroller = $("#page-scroll");
  const tip = $("#tip");
  const card = $("#card-title");
  const hint = $("#hint");
  const player = $("#player");
  let room: RoomApi | null = null;
  let open: SectionId | null = null;
  let woke = false;

  // PLAYER 2
  const pTime = $("#p-time");
  const pDist = $("#p-dist");
  const pClicks = $("#p-clicks");
  const pAway = $("#p-away");
  const pLocal = $("#p-local");
  const pRating = $("#p-rating");
  const localFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone?.split("/").pop()?.replace(/_/g, " ") ?? "";
  let lastRating = 3;
  onSession((s) => {
    pTime.textContent = fmtTime(s.seconds);
    pDist.textContent = `${s.meters.toFixed(1)} m`;
    pClicks.textContent = String(s.clicks);
    pAway.textContent = s.away === 1 ? "1 time" : `${s.away} times`;
    pLocal.textContent = `${localFmt.format(new Date())}${tz ? ` · ${tz}` : ""}`;
    pRating.textContent = `★ ${s.rating.toFixed(1)}`;
    if (s.rating !== lastRating) {
      pRating.animate([{ color: s.rating > lastRating ? "#7dff9a" : "#ff6b6b" }, { color: "" }], { duration: 1200 });
      lastRating = s.rating;
    }
    room?.setRating(s.rating);
  });
  $(".player-toggle").addEventListener("click", () => {
    const on = player.classList.toggle("is-open");
    $(".player-toggle").setAttribute("aria-expanded", String(on));
    sfx.cursor();
  });

  // Load the room while the black screen is up.
  const fonts = document.fonts?.ready ?? Promise.resolve();
  const roomReady = fonts
    .then(() => import("./room"))
    .then(({ createRoom }) => createRoom(stage, { onPick, onHover }))
    .then((r) => {
      room = r;
      return r;
    })
    .catch((err) => {
      console.error(err);
      setMode("lofi");
      return null;
    });

  initLock(() => {
    woke = true;
    root.classList.remove("is-locked");
    stage.classList.add("is-loading");
    wantMusic(true);
    void roomReady.then((r) => {
      stage.classList.remove("is-loading");
      if (!r) return;
      stage.classList.add("is-on");
      r.start();
      const fromHash = location.hash.slice(1) as SectionId;
      if (SECTIONS.includes(fromHash)) setTimeout(() => openSection(fromHash, { card: false }), 700);
    });
  });

  function onHover(p: RoomPick | null, x: number, y: number): void {
    stage.classList.toggle("is-pointing", !!p?.clickable);
    if (!p) {
      tip.classList.remove("is-on");
      return;
    }
    tip.innerHTML = `<b>${p.label}</b>${p.note ? `<small>${p.note}</small>` : ""}`;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const tx = Math.min(innerWidth - w - 8, x + 16);
    const ty = y + 18 + h > innerHeight - 8 ? y - h - 12 : y + 18;
    tip.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    tip.classList.add("is-on");
  }

  function onPick(p: RoomPick): void {
    hint.classList.add("is-gone");
    if (p.id === "lamp") {
      sfx.click();
      return;
    }
    const sec = SECTION_OF[p.id];
    if (!sec) return;
    if (p.id === "cart" && p.sub) {
      playCart(p.sub);
      return;
    }
    openSection(sec);
  }

  function playCart(key: string): void {
    $$("#carts li").forEach((li) => li.classList.toggle("is-playing", li.dataset.cart === key));
    if (open !== "projects") openSection("projects");
    room?.play(key);
    const li = $(`#carts li[data-cart="${key}"]`);
    li?.scrollIntoView({ block: "nearest", behavior: CALM ? "auto" : "smooth" });
  }
  clipButtons.forEach((b) => b.addEventListener("click", () => playCart(b.dataset.play!)));

  function titleCard(id: SectionId): void {
    if (CALM) return;
    const n = SECTIONS.indexOf(id) + 1;
    $("#ct-ep").textContent = `EPISODE ${String(n).padStart(2, "0")}`;
    $("#ct-jp").textContent = TITLES[id][0];
    $("#ct-en").textContent = TITLES[id][1];
    card.classList.remove("is-on");
    void card.offsetWidth;
    card.classList.add("is-on");
  }

  function openSection(id: SectionId, opts: { card?: boolean } = {}): void {
    if (!woke) return;
    const first = open === null;
    const changed = open !== id;
    open = id;
    $$(".sec").forEach((s) => s.classList.toggle("is-active", s.id === id));
    root.classList.add("is-panel");
    $("#win-ep").textContent = `${String(SECTIONS.indexOf(id) + 1).padStart(2, "0")} / 07`;
    $("#win-title").textContent = TITLES[id][1];
    $$<HTMLButtonElement>(".dock [data-open]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.open === id)));
    if (changed) {
      scroller.scrollTop = 0;
      if (opts.card !== false && first) titleCard(id);
      sfx.select();
    }
    room?.focus(OBJECT[id], panelInset());
    sawSection(id);
    history.replaceState(null, "", `#${id}`);
    hint.classList.add("is-gone");
    tip.classList.remove("is-on");
    page.focus({ preventScroll: true });
  }

  function closeSection(): void {
    if (!open) return;
    open = null;
    root.classList.remove("is-panel");
    $$<HTMLButtonElement>(".dock [data-open]").forEach((b) => b.setAttribute("aria-current", "false"));
    room?.focus(null, panelInset());
    history.replaceState(null, "", location.pathname + location.search);
    sfx.back();
  }

  function panelInset(): { right: number; bottom: number } {
    if (!root.classList.contains("is-panel")) return { right: 0, bottom: 0 };
    const r = page.getBoundingClientRect();
    return innerWidth >= 900 ? { right: innerWidth - r.left + 8, bottom: 0 } : { right: 0, bottom: innerHeight - r.top + 8 };
  }

  $$<HTMLButtonElement>(".dock [data-open]").forEach((b) => {
    b.addEventListener("click", () => openSection(b.dataset.open as SectionId));
    b.addEventListener("mouseenter", () => sfx.cursor());
  });
  $$<HTMLButtonElement>("[data-step]").forEach((b) =>
    b.addEventListener("click", () => {
      if (!open) return;
      const i = SECTIONS.indexOf(open) + Number(b.dataset.step);
      openSection(SECTIONS[(i + SECTIONS.length) % SECTIONS.length], { card: false });
    }),
  );
  $("[data-close]").addEventListener("click", closeSection);
  $("[data-home]").addEventListener("click", (e) => {
    e.preventDefault();
    closeSection();
  });
  // Section links inside the page (#work etc.) open that section instead of scrolling.
  page.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    const id = a?.getAttribute("href")?.slice(1) as SectionId | undefined;
    if (id && SECTIONS.includes(id)) {
      e.preventDefault();
      openSection(id, { card: false });
    }
  });

  const swarmNote = $("#swarm-note");
  const SWARM_NOTES: Record<string, string> = {
    flock: "No leader, no plan. Each one watches its seven nearest neighbours.",
    eye: "Move your cursor. It follows.",
    name: "Every pixel is a drone.",
    drop: "One fell. The nearest spare flies in and takes its slot. That's the job, more or less.",
  };
  $$<HTMLButtonElement>("[data-swarm]").forEach((b) =>
    b.addEventListener("click", () => {
      const mode = b.dataset.swarm!;
      room?.swarm(mode);
      swarmNote.textContent = SWARM_NOTES[mode] ?? "";
      $$<HTMLButtonElement>("[data-swarm]").forEach((x) => x.setAttribute("aria-pressed", String(x === b && mode !== "drop")));
      if (mode === "drop") sfx.drop();
      else sfx.select();
    }),
  );

  addEventListener("keydown", (e) => {
    if (!woke || viewer.open) return;
    if (e.key === "Escape" && open) closeSection();
    if (open && (e.key === "ArrowRight" || e.key === "ArrowLeft") && !(e.target as HTMLElement).closest("input, textarea")) {
      const i = SECTIONS.indexOf(open) + (e.key === "ArrowRight" ? 1 : -1);
      openSection(SECTIONS[(i + SECTIONS.length) % SECTIONS.length], { card: false });
    }
    const n = Number(e.key);
    if (!open && n >= 1 && n <= 7 && !e.metaKey && !e.ctrlKey) openSection(SECTIONS[n - 1]);
  });

  addEventListener("resize", () => room?.focus(open ? OBJECT[open] : null, panelInset(), true));
  setTimeout(() => hint.classList.add("is-gone"), 14000);
}
