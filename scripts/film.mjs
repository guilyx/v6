// Render the About documentary: starts Vite, opens bake/film.html, renders frames, then encodes them with
// the narration into src/assets/doc/film.mp4 and writes a poster.
//   node scripts/film.mjs <frames-dir>                    render everything (in parallel parts), then encode
//   node scripts/film.mjs <frames-dir> --only 120,480     just those frames, for a quick look
import { createServer } from "vite";
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";

const { chromium } = createRequire(import.meta.url)("playwright");
const dir = process.argv[2] ?? "bake/out/frames";
const onlyArg = process.argv.indexOf("--only");
const only = onlyArg > 0 ? process.argv[onlyArg + 1].split(",").map(Number) : null;
mkdirSync(dir, { recursive: true });

// no hot reload: editing the site while this runs must not refresh the page mid-render
const server = await createServer({ server: { port: 5198, strictPort: true, hmr: false, watch: null }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const save = (i, data) => writeFileSync(`${dir}/${String(i).padStart(5, "0")}.jpg`, Buffer.from(data.split(",")[1], "base64"));

async function open() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on("pageerror", (e) => console.error(e));
  await page.goto("http://localhost:5198/bake/film.html");
  await page.waitForFunction(() => window.__film);
  const frames = await page.evaluate(() => window.__film.init());
  return { page, frames };
}

if (only) {
  const { page } = await open();
  for (const i of only) save(i, await page.evaluate((i) => window.__film.frame(i), i));
} else {
  // Software rendering uses a few cores per page; split the film into parts and render them side by side.
  // Each part first runs the swarm forward, without drawing, to where it starts, so the joins are seamless.
  const parts = Math.max(1, Math.min(3, cpus().length - 1));
  const first = await open();
  const total = first.frames;
  const pages = [first, ...(await Promise.all(Array.from({ length: parts - 1 }, open)))];
  const t0 = Date.now();
  let done = 0;
  await Promise.all(
    pages.map(async ({ page }, p) => {
      const a = Math.floor((p * total) / parts);
      const b = Math.floor(((p + 1) * total) / parts);
      await page.evaluate((a) => { for (let i = 0; i < a; i++) window.__film.frame(i, false); }, a);
      for (let i = a; i < b; i++) {
        save(i, await page.evaluate((i) => window.__film.frame(i), i));
        if (++done % 120 === 0) console.log(`${done}/${total} frames, ${((Date.now() - t0) / 1000 / done).toFixed(2)} s/frame overall`);
      }
    }),
  );
  mkdirSync("src/assets/doc", { recursive: true });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "24", "-i", `${dir}/%05d.jpg`, "-i", "bake/narration.mp3",
    "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", "35", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-ac", "1",
    "-shortest", "-movflags", "+faststart", "src/assets/doc/film.mp4"], { stdio: "inherit" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", `${dir}/00150.jpg`, "-q:v", "5", "-vf", "scale=640:-2", "src/assets/doc/poster.jpg"], { stdio: "inherit" });
  console.log("wrote src/assets/doc/film.mp4 and poster.jpg");
}
await browser.close();
await server.close();
