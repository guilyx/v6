// Turns the JSON from bench.cjs into two pictures in the site's look, and prints a markdown table.
//   node scripts/bench-chart.cjs <results.json> <out-dir>
// speed.png: every metric, before and after. speed-card.png: the three biggest changes, square.
// Medians of the runs; the table also gives the range. Needs Playwright with Chromium.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const [inFile, outDir] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(inFile, "utf8"));
const before = data.results.before;
const after = data.results.after;
const root = path.join(__dirname, "..");

// ---- numbers ----
const med = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const stats = (runs, k) => {
  const v = runs.map((r) => r[k]);
  return { med: med(v), min: Math.min(...v), max: Math.max(...v) };
};
const sec = (ms) => `${(ms / 1000).toFixed(2)} s`;
const ms = (v) => `${Math.round(v).toLocaleString("en-US")} ms`;
const METRICS = [
  { k: "idleBusy", name: "Main thread busy while idle", fmt: (v) => `${v.toFixed(1)}%`, verb: "less" },
  { k: "longTasks", name: "Long tasks while loading", fmt: ms, verb: "less" },
  { k: "slowFrames", name: "Slow frames while scrolling", fmt: (v) => `${Math.round(v)}`, verb: "fewer" },
  { k: "worstFrame", name: "Worst frame while scrolling", fmt: ms, verb: "shorter" },
  { k: "lcp", name: "Largest contentful paint", fmt: sec, verb: "faster" },
  { k: "load", name: "Page fully loaded", fmt: sec, verb: "faster" },
  { k: "fcp", name: "First contentful paint", fmt: sec, verb: "faster" },
  { k: "firstKB", name: "Bytes for the first screen", fmt: (v) => `${Math.round(v)} KB`, verb: "less" },
].map((m) => {
  const b = stats(before, m.k);
  const a = stats(after, m.k);
  const x = b.med / a.med;
  const factor = a.med === 0 ? "" : `${x.toFixed(x >= 5 ? 0 : 1)}×`;
  const gain = a.med === 0 ? "all gone" : `${factor} ${m.verb}`;
  return { ...m, b, a, factor, gain };
});
const byKey = Object.fromEntries(METRICS.map((m) => [m.k, m]));

// ---- the site's look ----
const C = {
  bg: "#0a0b1f",
  bg2: "#12143a",
  ink: "#efe8d6",
  muted: "#a3a8cf",
  rule: "rgba(239,232,214,0.12)",
  base: "#6a70a3",
  gold: "#ffe27a",
  red: "#ff3b30",
  before: "#ff4fa3", // the neon sign
  after: "#12a8ca", // the link cyan, darkened to sit in the chart band
};
const font = (file) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, file)).toString("base64")}`;
const CSS = `
@font-face{font-family:Geist;src:url(${font("node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2")}) format("woff2");font-weight:100 900}
@font-face{font-family:Dot;src:url(${font("bake/fonts/dotgothic16-bake.woff2")}) format("woff2")}
@font-face{font-family:Mincho;src:url(${font("bake/fonts/mincho-800-bake.woff2")}) format("woff2");font-weight:800}
html,body{margin:0;background:${C.bg}}
svg{display:block;font-family:Geist,sans-serif}
.dot{font-family:Dot,monospace}
.min{font-family:Mincho,serif;font-weight:800}`;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
// DotGothic is monospaced: "." and "," take a digit's width, so pull what follows them back in
const tight = (s) => esc(s).replace(/([.,])(\S+)/g, '$1<tspan dx="-0.18em">$2</tspan>');
const t = (x, y, s, size, fill, extra = "") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${extra.includes('"dot"') ? tight(s) : esc(s)}</text>`;
// bar with a 4 px rounded data end, square on the baseline
const bar = (x0, y, len, h, fill) => {
  if (len <= 0) return "";
  const r = Math.min(4, len, h / 2);
  const x1 = x0 + len;
  return `<path fill="${fill}" d="M${x0} ${y}H${x1 - r}Q${x1} ${y} ${x1} ${y + r}V${y + h - r}Q${x1} ${y + h} ${x1 - r} ${y + h}H${x0}Z"/>`;
};
const scan = (id, a) =>
  `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" opacity="${a}"/></pattern>`;
// the little tape-deck strip at the top of both pictures
const strip = (W, y) =>
  `<circle cx="27" cy="${y - 4}" r="5" fill="${C.red}"/>` +
  t(38, y, "REC  第六話  SPEED TEST", 13, C.muted, 'class="dot"') +
  t(W - 20, y, "CH 06", 13, C.muted, 'class="dot" text-anchor="end"');
const legend = (x, y) =>
  `<rect x="${x}" y="${y - 10}" width="12" height="12" rx="2" fill="${C.before}"/>` +
  t(x + 18, y, "Before", 13, C.ink) +
  `<rect x="${x + 80}" y="${y - 10}" width="12" height="12" rx="2" fill="${C.after}"/>` +
  t(x + 98, y, "After the speed pass", 13, C.ink);
const setup = `Emulated mid-range phone: 4× slower CPU, 1.6 Mbps, 150 ms. Median of ${data.runs} cold loads.`;

// ---- speed.png: every metric, one row each, each on its own scale (they don't share units) ----
function detail() {
  const W = 540;
  const PAD = 20;
  const LABEL = 54;
  const VALUE = 84;
  const BAR = 20;
  const GAP = 4;
  const ROW = 96;
  const HEAD = 168;
  const H = HEAD + METRICS.length * ROW + 40;
  let s = `<defs>${scan("s1", 0.22)}</defs>`;
  s += `<rect width="${W}" height="${HEAD}" fill="${C.bg2}"/><rect width="${W}" height="${HEAD}" fill="url(#s1)"/>`;
  s += strip(W, 32);
  s += t(PAD, 76, "Before and after the speed pass", 25, C.ink, 'class="min"');
  s += t(PAD, 102, setup.split(". ")[0] + ".", 13, C.muted);
  s += t(PAD, 120, `Median of ${data.runs} cold loads each. Shorter bars are better.`, 13, C.muted);
  s += legend(PAD, 150);
  const x0 = PAD + LABEL;
  const span = W - PAD - VALUE - x0;
  METRICS.forEach((m, i) => {
    const y = HEAD + i * ROW + 34;
    const max = Math.max(m.b.med, m.a.med) || 1;
    if (i) s += `<line x1="${PAD}" x2="${W - PAD}" y1="${y - 34}" y2="${y - 34}" stroke="${C.rule}"/>`;
    s += t(PAD, y - 6, m.name, 15, C.ink, 'font-weight="600"');
    s += t(W - PAD, y - 6, m.gain, 15, C.gold, 'class="dot" text-anchor="end"');
    [
      ["Before", m.b.med, C.before],
      ["After", m.a.med, C.after],
    ].forEach(([label, v, c], j) => {
      const by = y + 6 + j * (BAR + GAP);
      const len = (v / max) * span;
      s += t(PAD, by + 14.5, label, 12, C.muted);
      s += bar(x0, by, len, BAR, c);
      s += t(x0 + len + 7, by + 15, m.fmt(v), 14, C.ink, 'class="dot"');
    });
    s += `<line x1="${x0}" x2="${x0}" y1="${y + 2}" y2="${y + 10 + 2 * BAR + GAP}" stroke="${C.base}"/>`;
  });
  s += t(PAD, H - 16, `Each row has its own scale. scripts/bench.cjs, ${data.when.slice(0, 10)}`, 12, C.muted, 'class="dot"');
  return { W, H, s };
}

// ---- speed-card.png: the three biggest changes, square, for sharing ----
function card() {
  const W = 540;
  const H = 540;
  const PAD = 20;
  let s = `<defs>${scan("s2", 0.12)}</defs>`;
  s += strip(W, 32);
  s += t(PAD, 80, "Same page. Far less work.", 30, C.ink, 'class="min"');
  s += legend(PAD, 112);
  const picks = [
    { m: byKey.idleBusy, big: byKey.idleBusy.factor, what: "less main-thread work while idle" },
    { m: byKey.longTasks, big: byKey.longTasks.factor, what: "less blocking while it loads" },
    { m: byKey.slowFrames, big: "0", what: "slow frames while scrolling" },
  ];
  const top = 132;
  const step = 108;
  const span = W - PAD * 2 - 150;
  picks.forEach((p, i) => {
    const y = top + i * step;
    s += `<line x1="${PAD}" x2="${W - PAD}" y1="${y}" y2="${y}" stroke="${C.rule}"/>`;
    s += t(PAD, y + 62, p.big, 58, C.gold, 'class="dot"');
    const x = PAD + 150;
    s += t(x, y + 30, p.what, 16, C.ink, 'font-weight="600"');
    const max = p.m.b.med || 1;
    [
      [p.m.b.med, C.before],
      [p.m.a.med, C.after],
    ].forEach(([v, c], j) => {
      const by = y + 44 + j * 24;
      const len = (v / max) * (span - 70);
      s += bar(x, by, len, 18, c);
      s += t(x + len + 7, by + 14, p.m.fmt(v), 13, C.ink, 'class="dot"');
    });
    s += `<line x1="${x}" x2="${x}" y1="${y + 40}" y2="${y + 90}" stroke="${C.base}"/>`;
  });
  const lcp = byKey.lcp;
  const kb = byKey.firstKB;
  const y = top + 3 * step;
  s += `<line x1="${PAD}" x2="${W - PAD}" y1="${y}" y2="${y}" stroke="${C.rule}"/>`;
  s += t(PAD, y + 28, `Main picture on screen: ${lcp.fmt(lcp.b.med)} → ${lcp.fmt(lcp.a.med)}. First screen: ${kb.fmt(kb.b.med)} → ${kb.fmt(kb.a.med)}.`, 13, C.ink);
  s += t(PAD, H - 18, setup, 11.5, C.muted, 'class="dot"');
  s += `<rect width="${W}" height="${H}" fill="url(#s2)" pointer-events="none"/>`;
  return { W, H, s };
}

// ---- table ----
const range = (m, s) => (s.min === s.max ? m.fmt(s.med) : `${m.fmt(s.min)}–${m.fmt(s.max)}`);
const rows = METRICS.map((m) => `| ${m.name} | ${m.fmt(m.b.med)} | ${m.fmt(m.a.med)} | ${m.gain} | ${range(m, m.b)} | ${range(m, m.a)} |`);
const table = ["| | Before | After | Change | Before range | After range |", "| -- | --: | --: | -- | --: | --: |", ...rows].join("\n");

(async () => {
  const browser = await chromium.launch();
  for (const [name, pic] of [
    ["speed.png", detail()],
    ["speed-card.png", card()],
  ]) {
    const page = await browser.newPage({ viewport: { width: pic.W, height: pic.H }, deviceScaleFactor: 2 });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${CSS}</style><svg xmlns="http://www.w3.org/2000/svg" width="${pic.W}" height="${pic.H}">${pic.s}</svg>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(outDir, name) });
    await page.close();
  }
  await browser.close();
  console.log(table);
})();
