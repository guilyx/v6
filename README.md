# elejeune.me · v6

It never rains in this city. A two-minute noir opening, then the file.

![v6](public/og.jpg)

The home page is one picture: a cel-shaded desk under a rainy window at night, a city in amber smog
outside with neon in Arabic and Japanese, a CRT on a game console, a lamp, a plant, a 待機中 ("on
standby") neon, and Unit 6, a small robot asleep on its charging pad. A few things on it are live:

- rain on the glass, and film grain over the whole page
- a drone swarm over the skyline: it flocks, spells ERWIN, draws a heart, and turns into an eye that
  follows your cursor
- the CRT shows a case file; click it (or the button under the picture) to play the opening
- the console's clock shows the time in Abu Dhabi
- the robot's eye follows your cursor
- the lamp flickers, the neon buzzes, the coffee steams

The opening is a two-minute film told like an old legend: a man from the west, three houses, machines
that learned to see, a swarm that did something nobody taught it. It plays in place, over the picture,
with subtitles. Below it: the file (About), the trail (Experience), transmissions (Posts), and a way to
leave a message. Nothing else.

## Speed

The first screen on a phone is about 115 KB: the HTML with the CSS inlined, 15 KB of JS, two fonts, the
picture (AVIF, 29 to 73 KB depending on the screen) and the window mask. The rain and the grain are CSS
and cost nothing to download. The opening (6 MB, 2 minutes, H.264 with the narration and score in it)
loads only when you press play, and streams. On the same emulated phone as below, the noir page loads
in 0.95 s (largest paint), with the main thread idle 97% of the time and no slow frames.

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
- **The opening** is a film rendered frame by frame from the same scene (`bake/film.ts`), one shot per
  narration line: rain on the glass, the city, the robot's eye flickering on, a case file typed out on
  the CRT, three towers through a long lens, a thermal view with detection boxes, a CCTV corner camera, the
  swarm losing a drone and going back for it, the clock turning 03:00, a homemade voice assistant, the
  room's own records, and Unit 6 waking up and looking at you. The look is noir: teal shadows, amber
  highlights, letterbox, drops on the lens. `npm run film` renders it (960×540, 24 fps) and muxes the
  soundtrack into `src/assets/story/film.mp4`. The player (`src/opening.ts`) adds subtitles from
  `src/story.json`. Grain is laid over on the page rather than baked in, which keeps the video small.
- **The voice** is [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open-weights TTS model
  (Apache-2.0), run locally with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). No API, no
  key. The script lives in `scripts/story.json`: `say` is what the model reads (dots make it pause), `sub`
  is what you see, `shot` names the shot the film cuts to. The narrator is Kokoro's `bm_george` (British,
  male), read slowly, with a little EQ, compression and a dark room reverb.
- **The score** is synthesized in `scripts/narrate.py` with numpy, no samples: rain, a low drone whose
  filter breathes, a minor pad for the legend, a warmer one for the night, a hit when the case reopens,
  and a faint beating tone under the last lines. It ducks under the voice, and the whole mix is levelled
  in one linear pass so the quiet opening stays quiet.
- **Fonts:** Geist for reading, DotGothic16 for the machine, Shippori Mincho B1 for headings and the
  narration, Reem Kufi for the Arabic neon. All but Geist are cut down to the glyphs that are used
  (`scripts/fonts.sh`); the bake and film pages use fuller cuts in `bake/fonts/`.
- `prefers-reduced-motion` stops the swarm (it holds the name), the rain, the grain, the flicker and the
  steam.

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

Re-record the narration after changing `scripts/story.json` (needs `pip install kokoro-onnx
soundfile numpy`, ffmpeg, and the two model files from the kokoro-onnx releases in one folder), then
re-render the film (about 15 minutes on a CPU):

```bash
npm run narrate -- /path/to/kokoro-models
```

```bash
npm run film
```

Re-cut the fonts after adding Japanese or Arabic text: `scripts/fonts.sh` (needs `pip install fonttools
brotli`).

## Structure

```
index.html              the page
src/main.ts             header, wiring
src/hero.ts             overlays on the picture; starts the swarm
src/swarm.ts            the swarm (src/swarm.worker.ts runs it off the main thread)
src/opening.ts          the opening's player and subtitles
src/hero.json           where things are in the picture (written by the bake)
src/story.json          narration timings (written by narrate.py)
bake/                   the three.js scene the picture is rendered from
scripts/                bake, narrate, fonts, benchmark
docs/                   the benchmark's results and charts
src/assets/hero/        the picture, at three sizes, and the window mask
src/assets/story/       the opening film
scripts/story.json      the script
bake/film.ts            the opening's shots
bake/narration.mp3      the soundtrack, before it's muxed into the film
```

Previous versions: [v5](https://github.com/guilyx/v5) · [v4](https://github.com/guilyx/v4) · [v3](https://github.com/guilyx/v3) · [v2](https://github.com/guilyx/v2) · [v1](https://github.com/guilyx/v1)
