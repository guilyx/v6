# elejeune.me · v6 · Standby

A room at 3 a.m. in Abu Dhabi, behind a screen that's switched off.

![v6](public/og.jpg)

You land on a dead phone screen: a clock, and notifications that know a bit
too much ("You've been looking at a black screen for 12 seconds"). Press
start and the glass cracks, the tube collapses to a line, and you're in
Erwin's room: cel-shaded, ink-lined, lit by a desk lamp, a lava lamp, a pink
neon sign and the city. A drone swarm outside the window flocks, spells his
name, shows you your own rating, and sometimes turns into an eye that follows
your cursor. A robot in the corner watches you too.

Everything in the room opens a chapter of the site in a 16-bit text window.

## The room

| Thing | Opens | What it does |
| -- | -- | -- |
| The window | Now | ~300 drones. They flock (boids, nearest neighbours only), or hold a formation: `ERWIN`, `YOU ★3.2` (your live rating), a pixel robot, a heart, the time in Abu Dhabi, or an eye that tracks the cursor and blinks. Fail one and the nearest spare takes its slot. |
| The beige PC | Work | A CRT tailing a swarm log: a link drops, an agent reads the window, proposes a repair, a rule approves it. |
| The cartridges, the console, the TV | Projects | Click a cartridge: it flies into the console, the TV powers on from a line, static, then the project's clip plays with an on-screen "CH 03". Off, the TV is a black mirror. |
| The notebook | Writing | Posts and papers. |
| Unit 6 | About | A quadruped lying on its charging pad. Its eye follows your cursor; sit still and it looks at the camera instead. Click it and it stands up. |
| The corkboard | Photos | Polaroids of his photos. |
| The phone, face down | Online | It buzzes every half minute or so. |
| The desk lamp | | Click to switch it. |

Also in there: a 待機中 ("on standby") neon sign, a title-card poster, a split
AC, two maze trophies from Coimbra, a shelf of manga, a snake plant, and too
many cables.

**PLAYER 2** (top right) is what the page knows about you: time here, how far
your cursor has travelled, clicks, how often you switched tabs, and a rating
that moves with all of it. It's computed in your tab and never sent anywhere.

Keys: `1`–`7` open a chapter, `←` `→` move between them, `Esc` closes. Drag to
look around. Links like `/#projects` open a chapter after the screen wakes.

## Static version

The same HTML, laid out as a page: a game-manual light theme or the night
one. You get it with `?lofi`, without WebGL, with `prefers-reduced-motion`, or
on a device that reports 2 GB of memory or 2 cores. `?room` forces the room.
The choice is remembered.

## How it's built

- **Page first.** `index.html` holds every word. The room's windows, the
  static page and the no-WebGL fallback are the same sections; CSS decides
  the layout. The page's own JS is about 9 KB gzipped.
- **The room loads behind the black screen.** three.js comes in with a dynamic
  `import()` once the fonts are ready, and every shader is compiled before you
  press start.
- **Cel shading.** `MeshToonMaterial` with a three-step gradient map, an
  indigo hemisphere light for the shadows, moonlight through the window, hard
  shadows.
- **Ink.** A post pass renders the inked meshes' normals and depth, and
  darkens pixels where either jumps: outlines and creases, thinner with
  distance. Then bloom, then a grade (chromatic fringe, grain, vignette, a
  glitch knob for the wake-up).
- **The sky** is one shader: gradient, stars, flat two-tone clouds, a moon.
  **The city** is one instanced mesh whose shader draws the lit windows, fading
  them to their average when they get smaller than a pixel.
- **The CRTs** (monitor and TV) share a shader: barrel distortion, scanlines,
  colour fringe, static, the power-on line, and a dark glass with a sheen when
  off.
- **Sound** is all WebAudio and off by default: square-wave blips, a synthesized
  crack, a room tone, a phone buzz, and a short original chiptune loop (Am, F,
  C, G).
- **Fonts:** Geist for reading, DotGothic16 for the machine, Shippori Mincho
  B1 for title cards. The last two are cut down to the glyphs the site uses
  (`scripts/fonts.sh`), 73 KB together.
- It drops to 30 fps after 20 s without input, and stops when the tab is
  hidden.

Run with `?room&debug` to get `window.__room` (fast-forward the swarm, settle
the camera) for screenshots.

## Structure

```
index.html            all the content, the black screen, the room's chrome
src/main.ts           modes, the black screen hand-off, windows, title cards, viewer, rating
src/lock.ts           the black screen: clock, notifications, the crack
src/session.ts        PLAYER 2
src/sound.ts          every sound, and the loop
src/styles.css        night indigo, cream ink, 16-bit windows, the manual theme
src/room/index.ts     renderer, lights, camera rig, picking, cartridges and TV, loop
src/room/interior.ts  the room and everything in it
src/room/dog.ts       Unit 6: legs by two-link IK, a head that looks at things
src/room/swarm.ts     boids and pixel formations
src/room/sky.ts       sky, city, water, traffic, red lights
src/room/screens.ts   CRT shader, terminal, cartridge labels, poster, neon, OSD
src/room/post.ts      ink, bloom, grade
src/room/toon.ts      materials and small helpers
src/fonts/            the two subset fonts
public/work/          project clips and posters
public/photos/        photos at 800 and 1600 px
```

## Commands

| Command           | Action                             |
| :---------------- | :--------------------------------- |
| `npm install`     | Install dependencies               |
| `npm run dev`     | Dev server at `localhost:5173`     |
| `npm run build`   | Typecheck, then build to `./dist/` |
| `npm run preview` | Preview the build                  |
| `scripts/fonts.sh` | Re-cut the subset fonts after adding Japanese text |

Static output: deploy `dist/` anywhere (Vercel, Netlify, Pages).

Previous versions: [v5](https://github.com/guilyx/v5) · [v4](https://github.com/guilyx/v4) · [v3](https://github.com/guilyx/v3) · [v2](https://github.com/guilyx/v2) · [v1](https://github.com/guilyx/v1)
