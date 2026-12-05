// Turns the JSON from bench.cjs into a chart (PNG) and a markdown table.
//   node scripts/bench-chart.cjs <results.json> <out.png>
// Medians of the runs; the table also gives the range. Needs Playwright with Chromium.
const { chromium } = require("playwright");
const fs = require("fs");

const [inFile, outPng] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(inFile, "utf8"));
const before = data.results.before;
const after = data.results.after;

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
  const gain = a.med === 0 ? "all gone" : `${(b.med / a.med).toFixed(b.med / a.med >= 5 ? 0 : 1)}× ${m.verb}`;
  return { ...m, b, a, gain };
});

// ---- chart: one row per metric, each on its own scale (they don't share units) ----
const W = 540;
const PAD = 20;
const LABEL = 54; // "Before" / "After" column
const VALUE = 78; // room for the value label after the longest bar
const BAR = 20;
const GAP = 4;
const ROW = 96;
const TOP = 112;
const H = TOP + METRICS.length * ROW + 34;
const BLUE = "#257de0";
const ORANGE = "#f47230";
const T1 = "#191919";
const T2 = "#666666";

// bar with a 4 px rounded data end, square on the baseline
const bar = (x0, y, len, h, fill) => {
  if (len <= 0) return "";
  const r = Math.min(4, len, h / 2);
  const x1 = x0 + len;
  return `<path fill="${fill}" d="M${x0} ${y}H${x1 - r}Q${x1} ${y} ${x1} ${y + r}V${y + h - r}Q${x1} ${y + h} ${x1 - r} ${y + h}H${x0}Z"/>`;
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

let svg = "";
svg += `<text x="${PAD}" y="34" font-size="22" font-weight="700" fill="${T1}">Speed pass: before and after</text>`;
svg += `<text x="${PAD}" y="58" font-size="13" fill="${T2}">Emulated mid-range phone: 4× slower CPU, 1.6 Mbps, 150 ms latency.</text>`;
svg += `<text x="${PAD}" y="76" font-size="13" fill="${T2}">Median of ${data.runs} cold loads each. Shorter bars are better.</text>`;
// legend
svg += `<rect x="${PAD}" y="90" width="12" height="12" rx="2" fill="${BLUE}"/><text x="${PAD + 18}" y="100.5" font-size="13" fill="${T1}">Before</text>`;
svg += `<rect x="${PAD + 80}" y="90" width="12" height="12" rx="2" fill="${ORANGE}"/><text x="${PAD + 98}" y="100.5" font-size="13" fill="${T1}">After</text>`;

const x0 = PAD + LABEL;
const span = W - PAD - VALUE - x0;
METRICS.forEach((m, i) => {
  const y = TOP + i * ROW + 26;
  const max = Math.max(m.b.med, m.a.med) || 1;
  svg += `<line x1="${PAD}" x2="${W - PAD}" y1="${y - 26}" y2="${y - 26}" stroke="#e7e7e7" stroke-width="1"/>`;
  svg += `<text x="${PAD}" y="${y - 6}" font-size="15" font-weight="600" fill="${T1}">${esc(m.name)}</text>`;
  svg += `<text x="${W - PAD}" y="${y - 6}" font-size="15" font-weight="700" fill="${T1}" text-anchor="end">${esc(m.gain)}</text>`;
  [
    ["Before", m.b.med, BLUE],
    ["After", m.a.med, ORANGE],
  ].forEach(([label, v, c], j) => {
    const by = y + 6 + j * (BAR + GAP);
    const len = (v / max) * span;
    svg += `<text x="${PAD}" y="${by + 14.5}" font-size="12" fill="${T2}">${label}</text>`;
    svg += bar(x0, by, len, BAR, c);
    svg += `<text x="${x0 + len + 6}" y="${by + 14.5}" font-size="13" font-weight="600" fill="${T1}">${esc(m.fmt(v))}</text>`;
  });
  svg += `<line x1="${x0}" x2="${x0}" y1="${y + 2}" y2="${y + 10 + 2 * BAR + GAP}" stroke="#c2c2c2" stroke-width="1"/>`;
});
svg += `<text x="${PAD}" y="${H - 14}" font-size="12" fill="${T2}">Each row has its own scale. Source: scripts/bench.cjs, ${data.when.slice(0, 10)}.</text>`;

const html = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:#fff}svg{display:block;font-family:Inter,system-ui,sans-serif}
</style><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${svg}</svg>`;

// ---- table ----
const range = (m, s) => (s.min === s.max ? m.fmt(s.med) : `${m.fmt(s.min)}–${m.fmt(s.max)}`);
const rows = METRICS.map((m) => `| ${m.name} | ${m.fmt(m.b.med)} | ${m.fmt(m.a.med)} | ${m.gain} | ${range(m, m.b)} | ${range(m, m.a)} |`);
const table = ["| | Before | After | Change | Before range | After range |", "| -- | --: | --: | -- | --: | --: |", ...rows].join("\n");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: outPng, clip: { x: 0, y: 0, width: W, height: H } });
  await browser.close();
  console.log(table);
})();
