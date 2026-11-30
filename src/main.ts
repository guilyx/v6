import "@fontsource-variable/geist";
import "./styles.css";
import { initDoc } from "./doc";
import { initHero } from "./hero";

const top = document.getElementById("top-bar")!;
const heroEl = document.getElementById("top")!;
const about = document.getElementById("about")!;

// The CRT on the desk plays the documentary: clicking it brings you to About and starts it.
const tv = initHero(() => {
  about.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  doc.play();
});
const doc = initDoc(tv);

// The header goes solid once you're past the picture, and marks the section you're in.
const solid = () => top.classList.toggle("is-solid", scrollY > heroEl.offsetHeight - 70);
addEventListener("scroll", solid, { passive: true });
solid();
const links = [...top.querySelectorAll<HTMLAnchorElement>("nav a")];
const spy = new IntersectionObserver(
  (entries) => {
    for (const e of entries) if (e.isIntersecting) links.forEach((a) => a.setAttribute("aria-current", String(a.hash === `#${e.target.id}`)));
  },
  { rootMargin: "-45% 0px -50% 0px" },
);
document.querySelectorAll("main .sec").forEach((s) => spy.observe(s));
