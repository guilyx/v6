import "@fontsource-variable/geist";
import "./styles.css";
import story from "./story.json";

// Without WebGL (or without JavaScript) the page is a plain document: the picture of the desk, then the four
// sections. With it, the desk goes live and the sections move onto its screens (src/app.ts).

const html = document.documentElement;
const len = Math.round(story.duration);
document.querySelectorAll("[data-len]").forEach((el) => (el.textContent = `${Math.floor(len / 60)}:${String(len % 60).padStart(2, "0")}`));
document.getElementById("tx")!.innerHTML = story.lines.map((l) => `<li>${l.sub}</li>`).join("");

function webgl(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

if (webgl()) {
  html.classList.add("live");
  const go = () => import("./app")
    .then((m) => m.start())
    .catch((e) => {
      console.error(e);
      html.classList.remove("live", "is-live", "is-story");
      document.querySelector("canvas.gl")?.remove();
    });
  // the picture of the desk paints first; the live scene loads behind it and fades in
  if (document.readyState === "complete") go();
  else addEventListener("load", go, { once: true });
}
