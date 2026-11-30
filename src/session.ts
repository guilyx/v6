// PLAYER 2: what a page could know about you without asking. All of it stays in this tab.

type Listener = (s: Session) => void;

export interface Session {
  seconds: number;
  meters: number;
  clicks: number;
  away: number;
  sections: Set<string>;
  rating: number;
}

const s: Session = { seconds: 0, meters: 0, clicks: 0, away: 0, sections: new Set(), rating: 3.0 };
const subs = new Set<Listener>();
let lastX = -1;
let lastY = -1;
let bonus = 0;
// CSS pixels to metres, at the 96 dpi CSS assumes.
const PX_M = 0.0254 / 96;

function recompute(): void {
  const r = 3 + 0.12 * s.sections.size + Math.min(0.6, s.seconds / 300) + Math.min(0.3, s.clicks * 0.01) - 0.15 * s.away + bonus;
  s.rating = Math.max(1, Math.min(5, Math.round(r * 10) / 10));
}

function emit(): void {
  recompute();
  subs.forEach((fn) => fn(s));
}

export function session(): Session {
  return s;
}

export function onSession(fn: Listener): void {
  subs.add(fn);
  fn(s);
}

export function sawSection(id: string): void {
  if (!s.sections.has(id)) {
    s.sections.add(id);
    emit();
  }
}

/** The visitor rated Erwin; the page rates them back. */
export function rated(stars: number): void {
  bonus = stars >= 4 ? 0.3 : stars <= 2 ? -0.4 : 0;
  emit();
}

export function startSession(): void {
  addEventListener(
    "pointermove",
    (e) => {
      if (lastX >= 0) s.meters += Math.hypot(e.clientX - lastX, e.clientY - lastY) * PX_M;
      lastX = e.clientX;
      lastY = e.clientY;
    },
    { passive: true },
  );
  addEventListener("pointerdown", () => s.clicks++, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) s.away++;
    emit();
  });
  setInterval(() => {
    if (!document.hidden) s.seconds++;
    emit();
  }, 1000);
}

export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}
