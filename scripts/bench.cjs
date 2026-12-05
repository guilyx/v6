// Before/after benchmark on an emulated mid-range phone: 4× slower CPU, slow 4G, 412×915 at DPR 2.6.
// Each run is a fresh browser context (empty cache). Versions alternate so neither gets a warmer machine.
//   node scripts/bench.cjs <runs> <out.json> <label>=<url> <label>=<url> ...
// Needs Playwright with Chromium (as installed on the machine).
const { chromium } = require("playwright");
const fs = require("fs");

const [runsArg, out, ...targets] = process.argv.slice(2);
const RUNS = Number(runsArg) || 5;
const sites = targets.map((t) => {
  const i = t.indexOf("=");
  return { label: t.slice(0, i), url: t.slice(i + 1) };
});

async function once(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Performance.enable");
  let bytes = 0;
  let counting = true;
  cdp.on("Network.loadingFinished", (e) => counting && (bytes += e.encodedDataLength));
  await page.addInitScript(() => {
    window.__m = { lcp: 0, fcp: 0, long: 0 };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__m.lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === "first-contentful-paint" && (window.__m.fcp = e.startTime))).observe({ type: "paint", buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__m.long += e.duration))).observe({ type: "longtask", buffered: true });
  });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(2000);
  // everything the first screen pulled in, before any scrolling
  counting = false;
  const firstKB = bytes / 1024;
  const m = await page.evaluate(() => ({ ...window.__m, load: performance.getEntriesByType("navigation")[0].loadEventEnd }));

  // 10 s of just looking at the page, with the mouse moving: how busy is the main thread?
  const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const a = await get();
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(80 + i * 12, 300 + (i % 5) * 20);
    await page.waitForTimeout(500);
  }
  const b = await get();
  const busy = ((b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp)) * 100;

  // scroll the whole page; count frames slower than ~30 fps
  const scroll = await page.evaluate(async () => {
    const times = [];
    let last = performance.now();
    let run = true;
    const tick = (t) => {
      times.push(t - last);
      last = t;
      if (run) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const H = document.documentElement.scrollHeight;
    for (let y = 0; y < H; y += 60) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 16));
    }
    run = false;
    return { slow: times.filter((d) => d > 34).length, worst: Math.max(...times) };
  });
  await ctx.close();
  return { fcp: m.fcp, lcp: m.lcp, load: m.load, longTasks: m.long, firstKB, idleBusy: busy, slowFrames: scroll.slow, worstFrame: scroll.worst };
}

(async () => {
  const browser = await chromium.launch();
  const results = Object.fromEntries(sites.map((s) => [s.label, []]));
  for (let r = 0; r < RUNS; r++) {
    for (const s of r % 2 ? [...sites].reverse() : sites) {
      const res = await once(browser, s.url);
      results[s.label].push(res);
      console.log(`run ${r + 1}/${RUNS} ${s.label}: ` + Object.entries(res).map(([k, v]) => `${k} ${Math.round(v * 10) / 10}`).join(", "));
    }
  }
  await browser.close();
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), runs: RUNS, profile: "412x915 @2.6x, CPU 4x slower, 1.6 Mbps / 150 ms", results }, null, 1));
})();
