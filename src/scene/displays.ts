import * as THREE from "three";
import { MINCHO, PIXEL } from "./toon";

// What the desk's screens show when you're not reading them: a glance at each section. When the camera
// parks in front of a screen, the page lays the real section (index.html) exactly over it.
// Titles here are short on purpose; the full text lives in index.html.

export const HOUSES = [
  ["SIRB.AI", "2026–"],
  ["UNCHAINED LABS", "2024–"],
  ["TII", "2022–26"],
  ["COALESCENT", "2021–22"],
  ["CENTRALE NANTES", "2020–21"],
  ["HIVENTIVE", "2018–21"],
  ["INGENIARIUS", "2019"],
];
export const POSTS = ["A homemade Alexa", "Four portfolios", "zucman", "BTView", "rostree", "Building v4"];

function surface(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { c, g, tex };
}

export interface Displays {
  crt: THREE.CanvasTexture;
  monitor: THREE.CanvasTexture;
  phone: THREE.CanvasTexture;
  voice: THREE.CanvasTexture;
  clock: THREE.CanvasTexture;
  /** The CRT at rest: the case file's cover, and an invitation to play the story (again, once seen). */
  crtCover(t: number, again?: boolean): void;
  /** The CRT in the story: no signal. */
  crtReady(t: number): void;
  /** The case file, typed out over u (0..1); with open, STATUS blinks. */
  crtFile(u: number, t: number, open: boolean): void;
  monitorIdle(t: number): void;
  phoneIdle(t: number): void;
  /** listening: the bars move and it shows what it heard. */
  voiceDraw(t: number, listening: boolean): void;
  clockText(text: string): void;
}

export function buildDisplays(): Displays {
  const crt = surface(512, 384);
  const mon = surface(360, 512);
  const ph = surface(240, 512);
  const vo = surface(400, 250);
  const ck = surface(256, 72);

  const FILE: [string, string][] = [
    ["SUBJECT", "ERWIN"],
    ["RANK", "—"],
    ["PHOTOGRAPH", "NONE ON FILE"],
    ["ORIGIN", "WEST"],
    ["HOUSES", "3"],
    ["STATUS", "OPEN"],
  ];
  const amber = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#ffb347";
    g.shadowColor = "rgba(255,170,70,.7)";
    g.shadowBlur = 6;
  };

  return {
    crt: crt.tex,
    monitor: mon.tex,
    phone: ph.tex,
    voice: vo.tex,
    clock: ck.tex,

    crtCover(t, again = false) {
      const { g, tex } = crt;
      g.fillStyle = "#0a0604";
      g.fillRect(0, 0, 512, 384);
      amber(g);
      g.font = `22px ${PIXEL}`;
      g.fillText("CASE 06-117", 28, 46);
      g.fillText("CH 06", 400, 46);
      g.fillRect(28, 58, 456, 2);
      g.font = `800 46px ${MINCHO}`;
      g.fillText("THE FILE", 28, 140);
      g.font = `22px ${PIXEL}`;
      g.fillText("SUBJECT ...... ERWIN", 28, 196);
      g.fillText("STATUS ....... OPEN", 28, 232);
      if (Math.floor(t * 1.2) % 2 === 0) g.fillText(again ? "▶ PLAY IT AGAIN" : "▶ PLAY THE STORY", 28, 330);
      g.shadowBlur = 0;
      tex.needsUpdate = true;
    },
    crtReady(t) {
      const { g, tex } = crt;
      g.fillStyle = "#07090c";
      g.fillRect(0, 0, 512, 384);
      g.fillStyle = "rgba(200,220,230,.55)";
      g.font = `26px ${PIXEL}`;
      g.fillText("CH 06", 40, 64);
      if (Math.floor(t * 0.9) % 2 === 0) g.fillText("NO SIGNAL", 176, 200);
      tex.needsUpdate = true;
    },
    crtFile(u, t, open) {
      const { g, tex } = crt;
      g.fillStyle = "#0a0604";
      g.fillRect(0, 0, 512, 384);
      g.font = `22px ${PIXEL}`;
      amber(g);
      g.fillText("CASE 06-117", 28, 46);
      g.fillRect(28, 58, 456, 2);
      let left = Math.floor(u * 150);
      FILE.forEach(([k, val], i) => {
        const y = 102 + i * 44;
        const row = `${k} ${".".repeat(14 - k.length)} ${val}`;
        if (left <= 0) return;
        const shown = row.slice(0, left);
        left -= row.length;
        if (open && k === "STATUS" && Math.floor(t * 2) % 2 === 0) {
          const head = row.slice(0, row.length - val.length);
          g.fillText(head, 28, y);
          const x = 28 + g.measureText(head).width;
          g.fillRect(x - 4, y - 22, g.measureText(val).width + 8, 28);
          g.fillStyle = "#0a0604";
          g.fillText(val, x, y);
          g.fillStyle = "#ffb347";
        } else g.fillText(shown, 28, y);
      });
      if (u < 1 && Math.floor(t * 3) % 2 === 0) g.fillRect(28, 352, 14, 4);
      g.shadowBlur = 0;
      tex.needsUpdate = true;
    },

    monitorIdle(t) {
      const { g, tex } = mon;
      const bg = g.createLinearGradient(0, 0, 0, 512);
      bg.addColorStop(0, "#08232a");
      bg.addColorStop(1, "#020a0d");
      g.fillStyle = bg;
      g.fillRect(0, 0, 360, 512);
      g.fillStyle = "#6ff3ff";
      g.shadowColor = "rgba(111,243,255,.6)";
      g.shadowBlur = 5;
      g.font = `18px ${PIXEL}`;
      g.fillText("THE TRAIL", 22, 40);
      g.fillRect(22, 52, 316, 2);
      HOUSES.forEach(([name, yr], i) => {
        const y = 92 + i * 52;
        g.globalAlpha = i < 3 ? 1 : 0.6;
        g.font = `18px ${PIXEL}`;
        g.fillText(name, 22, y);
        g.font = `14px ${PIXEL}`;
        g.fillText(yr, 22, y + 20);
      });
      g.globalAlpha = 1;
      if (Math.floor(t * 1.5) % 2 === 0) g.fillRect(22, 470, 12, 18);
      g.shadowBlur = 0;
      tex.needsUpdate = true;
    },

    phoneIdle(t) {
      const { g, tex } = ph;
      // the wallpaper: a red-lit street at night, out of focus
      const bg = g.createLinearGradient(0, 0, 0, 512);
      bg.addColorStop(0, "#2a0d14");
      bg.addColorStop(0.55, "#120a12");
      bg.addColorStop(1, "#06070c");
      g.fillStyle = bg;
      g.fillRect(0, 0, 240, 512);
      g.fillStyle = "#efe8d6";
      g.font = `13px ${PIXEL}`;
      g.fillText("03:14", 16, 26);
      g.fillText("▮▮▮", 196, 26);
      g.font = `800 24px ${MINCHO}`;
      g.fillText("Transmissions", 16, 76);
      POSTS.forEach((p, i) => {
        const y = 118 + i * 62;
        g.fillStyle = "rgba(239,232,214,.1)";
        g.fillRect(12, y - 22, 216, 52);
        g.fillStyle = i === 0 ? "#ff6b5b" : "rgba(239,232,214,.35)";
        g.beginPath();
        g.arc(26, y - 4, 5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#efe8d6";
        g.font = `15px ${PIXEL}`;
        g.fillText(p, 40, y);
        g.fillStyle = "rgba(239,232,214,.5)";
        g.font = `12px ${PIXEL}`;
        g.fillText(i === 0 ? "OCT 2026" : "AUG 2026", 40, y + 18);
      });
      // it buzzes now and then
      g.fillStyle = `rgba(255,179,71,${Math.max(0, Math.sin(t * 0.7)) ** 8 * 0.5})`;
      g.fillRect(0, 0, 240, 4);
      tex.needsUpdate = true;
    },

    voiceDraw(t, listening) {
      const { g, tex } = vo;
      g.fillStyle = "#05080a";
      g.fillRect(0, 0, 400, 250);
      g.fillStyle = "#6ff3ff";
      g.font = `20px ${PIXEL}`;
      g.fillText(listening ? "● listening" : "○ leave a message", 22, 38);
      for (let k = 0; k < 30; k++) {
        const h = listening ? 8 + Math.abs(Math.sin(t * 9 + k * 0.7) * Math.sin(t * 2.3 + k)) * 70 : 4 + Math.abs(Math.sin(t * 1.3 + k * 0.5)) * 6;
        g.fillRect(24 + k * 12, 130 - h / 2, 7, h);
      }
      g.fillStyle = "#efe8d6";
      g.font = `17px ${PIXEL}`;
      g.fillText(listening ? "“lights down. warmer.”" : "I always reply.", 22, 222);
      tex.needsUpdate = true;
    },

    clockText(text) {
      const { g, tex } = ck;
      g.fillStyle = "#06120f";
      g.fillRect(0, 0, 256, 72);
      g.fillStyle = "#6ff3ff";
      g.font = `54px ${PIXEL}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 128, 38);
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      tex.needsUpdate = true;
    },
  };
}
