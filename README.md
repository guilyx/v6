# elejeune.me · v6

A desk at 3 a.m. in Abu Dhabi. The desk is the website.

![v6](public/og.jpg)

You land on a live, cel-shaded 3D desk under a rainy window: a city in amber smog outside, neon in Arabic
and Japanese, a 待機中 ("on standby") sign, a lamp, a plant, and Unit 6, a small robot asleep on its
charging pad. Each screen on the desk holds one section. Click one and the camera glides up to it:

| screen | section |
| -- | -- |
| the CRT on the game console | About, and the story |
| the tall monitor | Experience |
| the phone on its stand | Posts |
| the voice box | Contact |

The text sits on the screen itself, lined up with the glass, so it reads like the device is showing it.
Esc, the back button, the dock at the bottom or a swipe takes you back to the desk. Every section has its
own URL (`#about`, `#experience`, `#posts`, `#contact`).

Things that move: rain, the city's traffic and lights, a drone swarm over the skyline, the console's
clock (Abu Dhabi time), the robot's eye following your pointer (tap it to wake it up), sensor LEDs, and a
slight camera sway when you move the mouse.

## The story

A two-minute noir documentary, told like an old legend: a man from the west, three houses, machines that
learned to see, a swarm that did something nobody taught it. A British narrator reads it over a score.

It isn't a video. Press play and the camera dives into the CRT; the story is then shot live in the same
scene, 17 shots in a 16:9 frame with subtitles: rain on the glass, the towers through a long lens, a CCTV
corner camera, the robot's thermal vision with detection boxes, the room's sensors, the swarm losing a
drone and going back for it, the clock turning 03:00, Unit 6 waking up. The narration's audio is the
clock, so pausing, seeking and skipping just move through the audio and the scene follows. At the end the
camera climbs back out of the CRT onto the About screen.

## Speed

The first paint is a picture of the desk, baked at build time from the exact camera the live scene
starts on. The 3D engine (164 KB gzipped) loads after the page has loaded, renders behind the picture and
fades in, so you can't see the swap.

On an emulated mid-range phone (4× slower CPU, 1.6 Mbps, 150 ms), median of 5 cold loads, fresh browser
each run:

| | previous version (a picture) | this one (a live desk) |
| -- | --: | --: |
| first contentful paint | 0.44 s | 0.42 s |
| largest contentful paint | 0.95 s | 1.00 s |
| page loaded | 0.91 s | 1.05 s |
| bytes before the 3D starts | 115 KB | 154 KB |
| 3D engine, loaded after | none | 164 KB |

What keeps it light:

- The stylesheet is inlined and the two fonts the first screen needs are preloaded. The display fonts
  are cut to the glyphs the site uses (`scripts/fonts.sh`).
- The picture is AVIF, 23 to 95 KB depending on the screen, with a tall cut for phones and a wide one for
  everything else.
- The narration (1.4 MB) loads only when you press play.
- The renderer lowers its own resolution when frames get slow and raises it when they're fast, updates
  shadows every 8 frames, and stops when the tab is hidden.
- Without WebGL2 or JavaScript, the page is a plain document: the picture, then the four sections styled
  like their devices.

The earlier speed pass, on the picture-only version, is in `docs/` (`speed.png`, `speed-card.png`,
`speed-results.json`), measured with `scripts/bench.cjs`.

## How it's made

- **The scene** is three.js with toon materials, an ink pass for the line art (normals and depth),
  bloom, and a noir grade. It lives in `src/scene/`, and the same code renders the live desk and the baked
  picture.
- **Screens** are canvas textures drawn every tenth of a second (`src/scene/displays.ts`). When you go to
  a section, the camera lines up square with that screen and the section's HTML is placed over the
  screen's projected rectangle, sized with container units.
- **The bake:** `npm run bake` opens `bake/` in a headless browser and renders the overview twice (wide
  2560×1440, tall 1080×2340). `scripts/bake-images.py` writes AVIF/WebP to `src/assets/hero/` and the
  social card to `public/og.jpg`.
- **The voice** is [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open-weights TTS model
  (Apache-2.0), run locally with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). No API, no
  key. The script is `scripts/story.json`: `say` is what the model reads (dots make it pause), `sub` is
  the subtitle, `shot` names the shot. The narrator is Kokoro's `bm_george` (British, male), read slowly,
  with a little EQ, compression and a dark room reverb.
- **The score** is synthesized in `scripts/narrate.py` with numpy, no samples: rain, a low drone whose
  filter breathes, a minor pad for the legend, a warmer one for the night, a hit when the case reopens,
  and a faint beating tone under the last lines. It ducks under the voice.
- **Fonts:** Geist for reading, DotGothic16 for the machines, Shippori Mincho B1 for headings and
  subtitles, Reem Kufi for the Arabic neon.
- `prefers-reduced-motion` turns the camera glides into cuts and stops the sway, the grain and the text
  animations.

## Commands

```bash
npm install
npm run dev        # localhost:5173
npm run build      # typecheck, then build to dist/
```

Re-render the picture after changing the scene (needs Playwright's Chromium and Python with Pillow):

```bash
npm run bake
```

Re-record the narration after changing `scripts/story.json` (needs `pip install kokoro-onnx soundfile
numpy`, ffmpeg, and the two model files from the kokoro-onnx releases in one folder):

```bash
npm run narrate -- /path/to/kokoro-models
```

Re-cut the fonts after adding Japanese or Arabic text (needs `pip install fonttools brotli`):

```bash
scripts/fonts.sh
```

## Structure

```
index.html              the page: header, the four sections, the dock, the story's controls
src/main.ts             picks live or plain, fills in the transcript
src/app.ts              the live desk: renderer, camera stops, picking, routing
src/story.ts            the story: shots, looks, overlays, subtitles, controls
src/scene/              the scene (desk, room, city, swarm, robot, light, screens, cameras, post)
src/story.json          narration timings (written by narrate.py)
src/assets/hero/        the baked picture, wide and tall
src/assets/story/       the narration
src/fonts/              the cut-down display fonts
bake/                   the page the picture is rendered from
scripts/                bake, narrate, fonts, benchmark
scripts/story.json      the script
docs/                   the earlier speed pass's results and charts
```

Previous versions: [v5](https://github.com/guilyx/v5) · [v4](https://github.com/guilyx/v4) · [v3](https://github.com/guilyx/v3) · [v2](https://github.com/guilyx/v2) · [v1](https://github.com/guilyx/v1)
