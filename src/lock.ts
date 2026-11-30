// The black screen you see first: a clock, notifications that know a bit too much, and glass that cracks
// when you wake it.

import { sfx, unlock } from "./sound";
import { session } from "./session";

interface Note {
  app: string;
  icon: string;
  color: string;
  body: string | (() => string);
  time: string;
  live?: boolean;
}

const NOTES: Note[] = [
  { app: "SIRB · SWARM 07", icon: "◆", color: "#2a6bff", body: "uav-12 dropped off the mesh at 03:13. The others went back for it.", time: "now" },
  { app: "UNIT 6", icon: "●", color: "#ff3b30", body: "Movement near the desk. Looking.", time: "now" },
  { app: "GRIP", icon: "?", color: "#8b5cf6", body: "You scored 2/5 explaining your own diff. Push blocked.", time: "6m ago" },
  {
    app: "THIS PAGE",
    icon: "◉",
    color: "#1c1f2b",
    body: () => {
      const t = session().seconds;
      return t < 2 ? "Someone just opened this page." : `You've been looking at a black screen for ${t} seconds.`;
    },
    time: "live",
    live: true,
  },
  { app: "AGENT", icon: "✓", color: "#1f9d55", body: "Proposed a repair. A rule approved it. Nobody had to wake up.", time: "2m ago" },
  { app: "SAVE DATA", icon: "▣", color: "#c2410c", body: "Memory card full. Delete 1998?", time: "1998" },
];

const SAFE = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function initLock(onWake: () => void): void {
  const lock = document.getElementById("lock")!;
  const time = document.getElementById("lock-time")!;
  const date = document.getElementById("lock-date")!;
  const ad = document.getElementById("lock-ad")!;
  const notes = document.getElementById("notes")!;
  const crack = document.getElementById("crack") as unknown as SVGSVGElement;

  const fmtLocal = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const fmtAD = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dubai" });

  const tick = () => {
    const now = new Date();
    time.textContent = fmtLocal.format(now);
    time.setAttribute("datetime", now.toISOString());
    date.textContent = fmtDate.format(now);
    ad.textContent = `Abu Dhabi ${fmtAD.format(now)}`;
  };
  tick();
  const clock = setInterval(tick, 1000);

  // Notifications arrive one by one, newest on top.
  let i = 0;
  const liveEls: { el: HTMLElement; note: Note }[] = [];
  const push = () => {
    if (i >= NOTES.length) return;
    const n = NOTES[i++];
    const li = document.createElement("li");
    li.className = "note";
    li.innerHTML = `<span class="note-icon" style="background:${n.color}">${n.icon}</span><span class="note-app">${n.app}</span><span class="note-time">${n.time}</span><p class="note-body"></p>`;
    const body = li.querySelector(".note-body") as HTMLElement;
    body.textContent = typeof n.body === "function" ? n.body() : n.body;
    if (n.live) liveEls.push({ el: body, note: n });
    notes.prepend(li);
    if (i > 1) sfx.chime();
  };
  push();
  const notesTimer = setInterval(push, 1900);
  const liveTimer = setInterval(() => {
    for (const { el, note } of liveEls) if (typeof note.body === "function") el.textContent = note.body();
  }, 1000);

  let woke = false;
  const wake = (x: number, y: number) => {
    if (woke) return;
    woke = true;
    unlock();
    clearInterval(notesTimer);
    clearInterval(liveTimer);
    if (SAFE()) {
      clearInterval(clock);
      onWake();
      return;
    }
    sfx.crack();
    drawCrack(crack, x, y, lock.clientWidth, lock.clientHeight);
    lock.classList.add("is-cracked");
    setTimeout(() => {
      lock.classList.add("is-off");
      sfx.powerOn();
    }, 650);
    setTimeout(() => {
      clearInterval(clock);
      onWake();
    }, 1120);
  };

  lock.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-sound], [data-mode]")) return;
    const x = e.clientX || lock.clientWidth / 2;
    const y = e.clientY || lock.clientHeight * 0.8;
    wake(x, y);
  });
  addEventListener("keydown", function onKey(e) {
    if (woke) return removeEventListener("keydown", onKey);
    if (e.key === "Tab" || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).closest?.("[data-sound], [data-mode]") && (e.key === "Enter" || e.key === " ")) return;
    e.preventDefault();
    wake(lock.clientWidth / 2, lock.clientHeight * 0.55);
  });
  (document.getElementById("wake") as HTMLButtonElement).focus({ preventScroll: true });
}

/** A spider-web crack from (cx, cy): rays that wander, a few branches, rings between neighbouring rays. */
function drawCrack(svg: SVGSVGElement, cx: number, cy: number, w: number, h: number): void {
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  const NS = "http://www.w3.org/2000/svg";
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const reach = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  const n = 9 + Math.floor(Math.random() * 4);
  const rays: [number, number][][] = [];
  const paths: { d: string; width: number; dim: boolean; delay: number }[] = [];
  const toD = (pts: [number, number][]) => pts.map((p, k) => `${k ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");

  for (let r = 0; r < n; r++) {
    let a = (r / n) * Math.PI * 2 + rnd(-0.22, 0.22);
    const len = reach * rnd(0.45, 1.05);
    const pts: [number, number][] = [[cx, cy]];
    let x = cx;
    let y = cy;
    let d = 0;
    while (d < len) {
      const s = rnd(14, 46) * (1 + d / 400);
      a += rnd(-0.2, 0.2);
      x += Math.cos(a) * s;
      y += Math.sin(a) * s;
      d += s;
      pts.push([x, y]);
      if (x < -40 || y < -40 || x > w + 40 || y > h + 40) break;
      // branches
      if (d > 60 && Math.random() < 0.16) {
        let ba = a + (Math.random() < 0.5 ? -1 : 1) * rnd(0.4, 0.9);
        let bx = x;
        let by = y;
        const bp: [number, number][] = [[bx, by]];
        const bl = rnd(30, 160);
        for (let bd = 0; bd < bl; ) {
          const bs = rnd(10, 30);
          ba += rnd(-0.25, 0.25);
          bx += Math.cos(ba) * bs;
          by += Math.sin(ba) * bs;
          bd += bs;
          bp.push([bx, by]);
        }
        paths.push({ d: toD(bp), width: rnd(0.5, 1), dim: true, delay: 60 + d * 0.35 });
      }
    }
    rays.push(pts);
    paths.push({ d: toD(pts), width: rnd(1, 2.1), dim: false, delay: 0 });
  }

  // Rings: join neighbouring rays at a few radii, with a jag in the middle.
  const at = (ray: [number, number][], rad: number): [number, number] | null => {
    for (const p of ray) if (Math.hypot(p[0] - cx, p[1] - cy) >= rad) return p;
    return null;
  };
  for (const rad of [rnd(22, 40), rnd(70, 110), rnd(150, 220)]) {
    for (let r = 0; r < n; r++) {
      if (Math.random() < 0.3) continue;
      const p = at(rays[r], rad);
      const q = at(rays[(r + 1) % n], rad);
      if (!p || !q) continue;
      const mx = (p[0] + q[0]) / 2 + rnd(-8, 8);
      const my = (p[1] + q[1]) / 2 + rnd(-8, 8);
      paths.push({ d: `M${p[0]} ${p[1]}L${mx} ${my}L${q[0]} ${q[1]}`, width: rnd(0.5, 1.1), dim: Math.random() < 0.5, delay: 40 + rad * 0.6 });
    }
  }

  const frag = document.createDocumentFragment();
  // A couple of shards near the impact catch the light.
  for (let r = 0; r < n; r += 3) {
    const p = at(rays[r], 60);
    const q = at(rays[(r + 1) % n], 50);
    if (!p || !q) continue;
    const s = document.createElementNS(NS, "path");
    s.setAttribute("d", `M${cx} ${cy}L${p[0]} ${p[1]}L${q[0]} ${q[1]}Z`);
    s.setAttribute("class", "shard");
    frag.appendChild(s);
  }
  const els: [SVGPathElement, number][] = [];
  for (const p of paths) {
    const el = document.createElementNS(NS, "path");
    el.setAttribute("d", p.d);
    el.setAttribute("stroke-width", String(p.width));
    if (p.dim) el.setAttribute("class", "dim");
    frag.appendChild(el);
    els.push([el, p.delay]);
  }
  svg.appendChild(frag);
  for (const [el, delay] of els) {
    const L = el.getTotalLength();
    el.style.strokeDasharray = `${L}`;
    el.style.strokeDashoffset = `${L}`;
    el.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], {
      duration: 180 + L * 0.35,
      delay,
      easing: "cubic-bezier(.2,.9,.3,1)",
      fill: "forwards",
    });
  }
}
