import "@fontsource-variable/geist";
import "./styles.css";
import { initHero } from "./hero";
import { initOpening } from "./opening";

const top = document.getElementById("top-bar")!;
const heroEl = document.getElementById("top")!;

// The opening plays in place, over the picture: from the CRT on the desk, or the button under it.
const opening = initOpening();
initHero(opening.play);
document.getElementById("play")!.addEventListener("click", opening.play);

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
