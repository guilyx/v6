# elejeune.me · v6

A desk in Abu Dhabi at 3 a.m., and a short documentary about the person who sits there.

![v6](public/og.jpg)

The home page is one picture: a cel-shaded desk under a window, a CRT on a game console, a stack of
cartridges, a lamp, a plant, a 待機中 ("on standby") neon, and Unit 6, a small robot on its charging pad.
A few things on it are live:

- a drone swarm over the skyline: it flocks, spells ERWIN, draws a heart, and turns into an eye that
  follows your cursor
- the CRT boots, then offers a documentary; click it to play
- the console's clock shows the time in Abu Dhabi
- the robot's eye follows your cursor
- the lamp flickers, the neon buzzes, the coffee steams

Below it: About (with the documentary), Experience, Posts, Contact. Nothing else.

## Speed

The first screen on a phone is about 160 KB: the HTML with the CSS inlined (26 KB before compression),
17 KB of JS, two fonts (29 KB + 4 KB), the picture (70 KB AVIF) and the window mask (9 KB). The
documentary (3.3 MB, 88 s, H.264 with the narration in it) loads only when you press play, and streams.

Before and after the speed pass, on an emulated mid-range phone (4× slower CPU, 1.6 Mbps, 150 ms), median
of 5 cold loads each:

![Speed pass: before and after](docs/speed.png)

| | before | after | change |
| -- | --: | --: | -- |
| main thread busy while idle | 99.6% | 3.6% | 27× less |
| long tasks while loading | 2,775 ms | 180 ms | 15× less |
| slow frames while scrolling | 20 | 0 | all gone |
| worst frame while scrolling | 100 ms | 17 ms | 6× shorter |
| largest contentful paint | 2.03 s | 1.15 s | 1.8× faster |
| page fully loaded | 1.97 s | 1.10 s | 1.8× faster |
| first contentful paint | 0.60 s | 0.44 s | 1.4× faster |
| bytes for the first screen | 295 KB | 163 KB | 1.8× less |

`docs/speed-card.png` is the square version with the three biggest changes, for sharing.

To run it again, serve two builds (`npx vite preview --port …`) and:

```bash
node scripts/bench.cjs 5 docs/speed-results.json before=http://localhost:4174/ after=http://localhost:4175/
```

```bash
node scripts/bench-chart.cjs docs/speed-results.json docs
```

What made the difference:

- The swarm runs in a Web Worker on an OffscreenCanvas (`src/swarm.worker.ts`), at 1× resolution and
  24 fps, with neighbours found through a grid instead of every pair. The window mask is a CSS mask, not a
  pass over the canvas every frame. Browsers without OffscreenCanvas run the same code on the page.
- No blend modes, blur filters or backdrop blur on anything that moves; the scanlines cover only the
  picture; sections below the fold use `content-visibility: auto`.
- Pointer handlers never read layout; positions are measured on resize and scroll.
- The stylesheet is inlined and the two fonts the first screen needs are preloaded (`vite.config.ts`).
  The display fonts are cut to the glyphs the page shows: 4 KB each.
- `sizes` uses `vh`, not `svh`: the browser's preload scanner doesn't understand `svh` and fetched the
  2560 px picture on phones on top of the right one.
- Every asset has a hashed name and `vercel.json` caches `/assets/` for a year, so a second visit only
  fetches the HTML.

## How it's made

- **The picture is rendered once, at build time.** `bake/` is a three.js scene (toon materials, an ink
  pass for the line art, bloom). `npm run bake` opens it in a headless browser, renders 2560×1440, renders
  a mask of the window, and records where the screen, clock, robot eye, lamp and mug are. Then
  `scripts/bake-images.py` writes AVIF/WebP at three sizes and the mask to `src/assets/hero/`, plus
  `src/hero.json` and the social card.
  The page itself has no 3D.
- **The live layer** (`src/hero.ts`) positions plain elements over the picture from `src/hero.json`. The
  swarm (`src/swarm.ts`) is 110 dots on a canvas, clipped by the window mask so they fly behind the frame,
  drawn in a worker and paused when the picture is off screen.
- **The documentary** is a film rendered frame by frame from the same scene (`bake/film.ts`), one shot per
  narration line: a push out of the window, a dolly along the desk, a CCTV corner camera, a robot's
  machine-vision view with detection boxes, the swarm losing a drone and closing the gap, the clock turning
  17:00, a homemade voice assistant, a home-sensor readout, Unit 6 waking up. `npm run film` renders it
  (960×540, 24 fps) and muxes the narration into `src/assets/doc/film.mp4`. The player (`src/doc.ts`) adds
  subtitles from `src/doc.json` and a quiet chiptune synthesized in the browser (`src/bed.ts`).
- **The voice** is [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open-weights TTS model
  (Apache-2.0), run locally with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). No API, no
  key. The script lives in `scripts/documentary.json`: `say` is what the model reads, `sub` is what you see.
  The narrator is Kokoro's `bm_george` (British, male), unprocessed apart from a little EQ and levelling,
  read slowly, like a nature documentary. `narrate.py` takes an optional pitch shift, but it makes the
  voice sound more synthetic.
- **Fonts:** Geist for reading, DotGothic16 for the machine, Shippori Mincho B1 for headings. The last two
  are cut down to the glyphs the site uses (`scripts/fonts.sh`); the bake and film pages use fuller cuts
  in `bake/fonts/`.
- `prefers-reduced-motion` stops the swarm (it holds the name), the flicker and the steam.

## Commands

```bash
npm install
npm run dev        # localhost:5173
npm run build      # typecheck, then build to dist/
```

Re-render the picture after changing `bake/` (needs Playwright's Chromium and Python with Pillow):

```bash
npm run bake
```

Re-record the narration after changing `scripts/documentary.json` (needs `pip install kokoro-onnx
soundfile`, ffmpeg, and the two model files from the kokoro-onnx releases in one folder), then re-render the
film (about 20 minutes on a CPU):

```bash
npm run narrate -- /path/to/kokoro-models bm_george
```

```bash
npm run film
```

Re-cut the fonts after adding Japanese text: `scripts/fonts.sh` (needs `pip install fonttools brotli`).

## Structure

```
index.html              the page
src/main.ts             header, wiring
src/hero.ts             overlays on the picture; starts the swarm
src/swarm.ts            the swarm (src/swarm.worker.ts runs it off the main thread)
src/doc.ts              the documentary player
src/bed.ts              the music under it
src/hero.json           where things are in the picture (written by the bake)
src/doc.json            narration timings (written by narrate.py)
bake/                   the three.js scene the picture is rendered from
scripts/                bake, narrate, fonts, benchmark
docs/                   the benchmark's results and charts
src/assets/hero/        the picture, at three sizes, and the window mask
src/assets/doc/          the documentary film and its poster
bake/film.ts            the documentary's shots
bake/narration.mp3      the narration, before it's muxed into the film
```

Previous versions: [v5](https://github.com/guilyx/v5) · [v4](https://github.com/guilyx/v4) · [v3](https://github.com/guilyx/v3) · [v2](https://github.com/guilyx/v2) · [v1](https://github.com/guilyx/v1)
