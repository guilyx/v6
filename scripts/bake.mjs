// Render the first paint: starts Vite, opens bake/, saves the two pictures (wide and tall), then
// python3 scripts/bake-images.py turns them into the files the page loads.
// Usage: node scripts/bake.mjs <out-dir>
import { createServer } from "vite";
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

// Playwright is used as installed on the machine (npm i -g playwright, or npx playwright install chromium).
const { chromium } = createRequire(import.meta.url)("playwright");

const out = process.argv[2] ?? "bake/out";
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 5199, strictPort: true, hmr: false, watch: null }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.error(e));
page.on("console", (m) => m.type() === "error" && console.error(m.text()));
await page.goto("http://localhost:5199/bake/");
await page.waitForFunction(() => window.__bake);
const res = await page.evaluate(() => window.__bake());
const png = (d) => Buffer.from(d.split(",")[1], "base64");
writeFileSync(`${out}/wide.png`, png(res.wide));
writeFileSync(`${out}/tall.png`, png(res.tall));
console.log(`${out}/wide.png, ${out}/tall.png`);
await browser.close();
await server.close();
