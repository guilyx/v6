import * as THREE from "three";
import narrationUrl from "./assets/story/narration.mp3?url";
import { OVERVIEW, TALL, coverFov } from "./scene/cameras";
import { SECTIONS, buildDesk, type Section } from "./scene/desk";
import { buildDisplays } from "./scene/displays";
import { lightRoom } from "./scene/light";
import { buildPost } from "./scene/post";
import { buildOutside } from "./scene/sky";
import { buildSwarm } from "./scene/swarm";
import { KUFI, MINCHO, PIXEL } from "./scene/toon";
import type { Story, StoryHost } from "./story";

// The site: a desk at 3 a.m., live. You look at the whole desk; pick a screen and the camera parks square in
// front of it, then the section's HTML (index.html) is laid exactly over the glass. The CRT also plays the
// story: the camera dives into it, and the documentary plays on it, rendered live from the same room.

export type Stop = "desk" | Section;
const ORDER: Stop[] = ["desk", ...SECTIONS];
const STOP_FOV = 30;
/** The tallest each screen gets on a big display, in CSS px: past that, reading gets worse, not better. */
const MAX_H: Record<Section, number> = { about: 540, experience: 800, posts: 760, contact: 360 };
const GLIDE = 1.15;

interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  fov: number;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const tall = matchMedia(TALL);
const coarse = matchMedia("(pointer: coarse)").matches;

export async function start(): Promise<void> {
  const html = document.documentElement;
  await Promise.all([
    document.fonts.load(`16px ${PIXEL}`, "ABCabc0123 ▶★λ→●○▮"),
    document.fonts.load(`800 40px ${MINCHO}`, "第六話ロボットは見ている待機中眼科夢ERWIN"),
    document.fonts.load(`700 40px ${KUFI}`, "مفتوح عين"),
  ]).catch(() => undefined);

  // ── renderer ──
  const canvas = document.createElement("canvas");
  canvas.className = "gl";
  canvas.setAttribute("aria-hidden", "true");
  document.querySelector(".poster")!.after(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  const maxPr = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 1.75);
  let pr = maxPr;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // ── the room ──
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, innerWidth / innerHeight, 0.02, 1500);
  lightRoom(scene, 1024);
  const outside = buildOutside();
  scene.add(outside.group);
  const displays = buildDisplays();
  const desk = buildDesk(displays);
  desk.parts.lamp.shadow.mapSize.set(1024, 1024);
  scene.add(desk.group);
  const swarm = buildSwarm();
  for (let i = 0; i < 240; i++) swarm.flock(1 / 30, i / 30);
  scene.add(swarm.points);
  const post = buildPost(renderer, scene, camera, innerWidth, innerHeight, pr, coarse ? 2 : 4);
  post.grade.uniforms.uFade.value = 1;
  const crt = desk.parts.screen.material as THREE.ShaderMaterial;
  const glass = (s: Section) => desk.screens[s].mesh.material as THREE.MeshBasicMaterial | THREE.ShaderMaterial;

  // ── the page around it ──
  const panels = Object.fromEntries(SECTIONS.map((s) => [s, document.getElementById(s)!])) as Record<Section, HTMLElement>;
  const tags = Object.fromEntries(SECTIONS.map((s) => [s, document.querySelector<HTMLElement>(`.tag[data-s="${s}"]`)!])) as Record<Section, HTMLElement>;
  const dockLinks = [...document.querySelectorAll<HTMLAnchorElement>(".dock a")];
  const header = document.querySelector<HTMLElement>(".top")!;
  const dock = document.querySelector<HTMLElement>(".dock")!;

  // ── where the camera goes ──
  const tmpM = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);

  function overview(): Pose & { target: THREE.Vector3; sway: number } {
    const v = tall.matches ? OVERVIEW.tall : OVERVIEW.wide;
    const pos = new THREE.Vector3(...v.pos);
    const target = new THREE.Vector3(...v.target);
    tmpM.lookAt(pos, target, up);
    return { pos, target, quat: new THREE.Quaternion().setFromRotationMatrix(tmpM), fov: coverFov(v, innerWidth / innerHeight), sway: tall.matches ? 0.5 : 1 };
  }

  /** Square in front of a screen, far enough back that it fills the free part of the viewport. */
  function stopAt(s: Section): { pose: Pose; rect: Rect } {
    const W = innerWidth;
    const H = innerHeight;
    const scr = desk.screens[s];
    const c = scr.mesh.getWorldPosition(new THREE.Vector3());
    const q = scr.mesh.getWorldQuaternion(new THREE.Quaternion());
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const top = header.offsetHeight + 8;
    const bottom = dock.offsetHeight + (W < 700 ? 12 : 20);
    const side = W < 700 ? 10 : 32;
    const aw = Math.min(W - 2 * side, 1180);
    const ah = Math.min(H - top - bottom, MAX_H[s]);
    const ax = W / 2;
    const ay = top + (H - top - bottom) / 2;
    const k = (2 * Math.tan(THREE.MathUtils.degToRad(STOP_FOV) / 2)) / H;
    const d = Math.max(scr.h / (ah * k), scr.w / (aw * k));
    const pw = scr.w / (d * k);
    const ph = scr.h / (d * k);
    // slide the camera in the screen's plane so the screen lands in the middle of the free area
    const pos = c
      .addScaledVector(n, d)
      .addScaledVector(r, -(ax - W / 2) * d * k)
      .addScaledVector(u, (ay - H / 2) * d * k);
    return { pose: { pos, quat: q, fov: STOP_FOV }, rect: { x: ax - pw / 2, y: ay - ph / 2, w: pw, h: ph } };
  }

  // ── moving between them ──
  let at: Stop = "desk";
  let going: Stop = "desk";
  let glide: { from: Pose; to: Pose; t: number; dur: number; arc: number } | null = null;
  let swayW = 1;
  const sway = new THREE.Vector2();
  const swayTo = new THREE.Vector2();
  let ov = overview();

  function pose(p: Pose): void {
    camera.position.copy(p.pos);
    camera.quaternion.copy(p.quat);
    if (camera.fov !== p.fov) {
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
    }
  }
  function current(): Pose {
    return { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
  }
  function place(el: HTMLElement, r: Rect): void {
    el.style.setProperty("--x", `${r.x}px`);
    el.style.setProperty("--y", `${r.y}px`);
    el.style.setProperty("--w", `${r.w}px`);
    el.style.setProperty("--h", `${r.h}px`);
  }

  function mark(stop: Stop): void {
    html.dataset.at = stop;
    dockLinks.forEach((a) => a.setAttribute("aria-current", String(a.dataset.go === stop)));
    document.title = stop === "desk" ? "Erwin Lejeune · Robotics" : `${panels[stop].dataset.title} · Erwin Lejeune`;
  }

  function go(stop: Stop, focus = false): void {
    if (story?.active) return;
    if (stop === going && !glide) {
      if (stop !== "desk" && focus) panels[stop].focus({ preventScroll: true });
      return;
    }
    if (going !== "desk") panels[going].classList.remove("is-on");
    going = stop;
    mark(stop);
    hover(null);
    const to = stop === "desk" ? (ov = overview()) : stopAt(stop).pose;
    const from = current();
    const dist = from.pos.distanceTo(to.pos);
    glide = { from, to, t: 0, dur: reduced.matches ? 0.001 : GLIDE * (0.75 + Math.min(0.5, dist * 0.25)), arc: dist * 0.16 };
    pendingFocus = focus;
  }
  let pendingFocus = false;

  function arrive(): void {
    at = going;
    glide = null;
    if (at === "desk") return;
    const { pose: p, rect } = stopAt(at);
    pose(p);
    place(panels[at], rect);
    panels[at].classList.add("is-on");
    if (pendingFocus) panels[at].focus({ preventScroll: true });
    pendingFocus = false;
  }

  // ── URL: #about, #experience, #posts, #contact; nothing for the desk ──
  const fromHash = (): Stop => {
    const h = location.hash.slice(1);
    return (SECTIONS as string[]).includes(h) ? (h as Section) : "desk";
  };
  function navigate(stop: Stop, focus: boolean): void {
    const url = stop === "desk" ? location.pathname + location.search : `#${stop}`;
    if (fromHash() !== stop) history.pushState(null, "", url);
    go(stop, focus);
  }
  addEventListener("popstate", () => go(fromHash()));
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-go]");
    if (!a) return;
    e.preventDefault();
    // a click from the keyboard (detail 0) moves focus into the section
    navigate(a.dataset.go as Stop, e.detail === 0);
  });
  addEventListener("keydown", (e) => {
    if (story?.active || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    const i = ORDER.indexOf(going);
    if (e.key === "Escape" && going !== "desk") navigate("desk", false);
    else if (e.key === "ArrowRight") navigate(ORDER[(i + 1) % ORDER.length], false);
    else if (e.key === "ArrowLeft") navigate(ORDER[(i + ORDER.length - 1) % ORDER.length], false);
    else return;
    e.preventDefault();
  });

  // ── pointing at things ──
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(0, 0.2);
  let hovered: Section | "dog" | null = null;
  const hotList = [...SECTIONS.map((s) => desk.hot[s]), desk.parts.dog.group];
  function pick(x: number, y: number): Section | "dog" | null {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hotList, true)[0];
    for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) {
      if (o.userData.section) return o.userData.section as Section;
      if (o === desk.parts.dog.group) return "dog";
    }
    return null;
  }
  function hover(h: Section | "dog" | null): void {
    if (h === hovered) return;
    if (hovered && hovered !== "dog") {
      tags[hovered].classList.remove("is-hot");
      bright(hovered, 1);
    }
    hovered = h;
    canvas.style.cursor = h ? "pointer" : "";
    if (h && h !== "dog") {
      tags[h].classList.add("is-hot");
      bright(h, 1.35);
    }
  }
  function bright(s: Section, k: number): void {
    const m = glass(s);
    if (s === "about") (m as THREE.ShaderMaterial).uniforms.uBright.value = 1.5 * k;
    else (m as THREE.MeshBasicMaterial).color.setScalar(1.25 * k);
  }
  let wake = 0;
  addEventListener(
    "pointermove",
    (e) => {
      swayTo.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      if (e.pointerType === "mouse" && at === "desk" && !glide && !story?.active && e.target === canvas) hover(pick(e.clientX, e.clientY));
      else if (e.target !== canvas) hover(null);
    },
    { passive: true },
  );
  let down: { x: number; y: number; t: number } | null = null;
  addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }), { passive: true });
  addEventListener("pointerup", (e) => {
    if (!down || story?.active) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    const quick = performance.now() - down.t < 650;
    down = null;
    // a swipe sideways moves to the next screen
    if (e.pointerType !== "mouse" && quick && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      const i = ORDER.indexOf(going);
      navigate(ORDER[(i + (dx < 0 ? 1 : ORDER.length - 1)) % ORDER.length], false);
      return;
    }
    if (e.target !== canvas || Math.hypot(dx, dy) > 10) return;
    const h = pick(e.clientX, e.clientY);
    if (going !== "desk") {
      // tapping the room around a screen goes back to the desk
      if (h !== going) navigate("desk", false);
      return;
    }
    if (h === "dog") {
      wake = 4;
      desk.parts.dog.setAwake(true);
    } else if (h) navigate(h, false);
  });

  // ── the story ──
  let story: Story | null = null;
  let watched = false;
  const playButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-story]")];
  playButtons.forEach((b) => b.addEventListener("click", play));
  let audio: HTMLAudioElement | null = null;
  let dive: { t: number; from: Pose; to: Pose } | null = null;

  function play(): void {
    if (story?.active || dive) return;
    // iOS only lets sound start inside the tap, so it starts here, before anything else
    audio ??= Object.assign(new Audio(narrationUrl), { preload: "auto" });
    audio.currentTime = 0;
    void audio.play().catch(() => undefined);
    import("./story")
      .then((m) => (story ??= m.createStory(host)))
      .catch(() => {
        // no story today: come back out
        dive = null;
        html.classList.remove("is-story");
        fadeIn = 0;
        go("about");
      });
    hover(null);
    html.classList.add("is-story");
    if (going !== "desk") panels[going].classList.remove("is-on");
    going = at = "about";
    mark("about");
    // into the glass: from wherever we are, square to the CRT, then through it
    const s = stopAt("about").pose;
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(s.quat);
    const c = desk.screens.about.mesh.getWorldPosition(new THREE.Vector3());
    const into = { pos: c.addScaledVector(n, 0.06), quat: s.quat, fov: STOP_FOV };
    glide = null;
    dive = { t: 0, from: current(), to: into };
  }

  const host: StoryHost = {
    renderer,
    scene,
    camera,
    post,
    desk,
    displays,
    swarm,
    outside,
    audio: () => audio!,
    frame(box) {
      // the story is shot 16:9; the canvas shrinks to its frame and comes back after
      if (box) {
        Object.assign(canvas.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
        renderer.setPixelRatio(pr);
        renderer.setSize(box.w, box.h, false);
        post.setSize(box.w, box.h, pr);
        camera.aspect = box.w / box.h;
      } else {
        canvas.removeAttribute("style");
        resize();
      }
      camera.updateProjectionMatrix();
    },
    done() {
      html.classList.remove("is-story");
      watched = true;
      // back out of the glass, to the file on the CRT
      const s = stopAt("about");
      const n = new THREE.Vector3(0, 0, 1).applyQuaternion(s.pose.quat);
      const c = desk.screens.about.mesh.getWorldPosition(new THREE.Vector3());
      pose({ pos: c.addScaledVector(n, 0.06), quat: s.pose.quat, fov: STOP_FOV });
      post.grade.uniforms.uFade.value = 0;
      fadeIn = 0;
      going = "about";
      glide = { from: current(), to: s.pose, t: 0, dur: 1.4, arc: 0 };
      pendingFocus = true;
      shadowsDirty = true;
    },
  };
  let fadeIn = 1;

  // ── sizes ──
  function resize(): void {
    const W = innerWidth;
    const H = innerHeight;
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    post.setSize(W, H, pr);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    swarm.setScale(camera.fov, H * pr);
    ov = overview();
    if (glide) glide.to = going === "desk" ? ov : stopAt(going as Section).pose;
    else if (at !== "desk") arrive();
  }
  let resizeT = 0;
  addEventListener("resize", () => {
    if (story?.active) return story.resize();
    cancelAnimationFrame(resizeT);
    resizeT = requestAnimationFrame(resize);
  });
  tall.addEventListener("change", () => !story?.active && resize());

  // ── the loop ──
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dubai" });
  const dogLook = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upV = new THREE.Vector3();
  let t = 0;
  let last = performance.now();
  let frames = 0;
  let slow = 0;
  let fast = 0;
  let drawT = 0;
  let shadowsDirty = true;
  let raf = 0;

  function tick(now: number): void {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    frames++;

    // keep it smooth: drop the resolution if frames run long, raise it back slowly if there's room
    if (frames > 30) {
      if (dt > 1 / 40) slow++;
      else if (dt < 1 / 58) fast++;
      if (slow > 20 && pr > 0.75) {
        pr = Math.max(0.75, pr - 0.25);
        slow = fast = 0;
        story?.active ? story.resize() : resize();
      } else if (fast > 600 && pr < maxPr) {
        pr = Math.min(maxPr, pr + 0.25);
        slow = fast = 0;
        story?.active ? story.resize() : resize();
      }
    }

    if (story?.active) {
      story.tick(dt);
      return;
    }

    // camera: a glide, a dive into the CRT, or resting (with a little sway on the desk)
    if (dive) {
      dive.t += dt;
      const u = Math.min(1, dive.t / 1.6);
      const e = ease(u);
      camera.position.lerpVectors(dive.from.pos, dive.to.pos, e);
      camera.quaternion.slerpQuaternions(dive.from.quat, dive.to.quat, Math.min(1, e * 1.4));
      camera.fov = THREE.MathUtils.lerp(dive.from.fov, dive.to.fov, e);
      camera.updateProjectionMatrix();
      crt.uniforms.uStatic.value = THREE.MathUtils.smoothstep(u, 0.55, 1) * 0.8;
      post.grade.uniforms.uFade.value = 1 - THREE.MathUtils.smoothstep(u, 0.8, 1);
      if (u >= 1 && story) {
        dive = null;
        crt.uniforms.uStatic.value = 0;
        story.start();
        return;
      }
    } else if (glide) {
      glide.t += dt;
      const u = Math.min(1, glide.t / glide.dur);
      const e = ease(u);
      camera.position.lerpVectors(glide.from.pos, glide.to.pos, e);
      // a little lift and pull-back on the way, like a camera on a jib
      camera.position.y += Math.sin(Math.PI * e) * glide.arc * 0.35;
      camera.position.z += Math.sin(Math.PI * e) * glide.arc;
      camera.quaternion.slerpQuaternions(glide.from.quat, glide.to.quat, e);
      camera.fov = THREE.MathUtils.lerp(glide.from.fov, glide.to.fov, e);
      camera.updateProjectionMatrix();
      swayW = Math.max(0, swayW - dt * 4);
      if (u >= 1) arrive();
    } else if (at === "desk") {
      swayW = Math.min(1, swayW + dt * 1.5);
      sway.lerp(reduced.matches ? sway.set(0, 0) : swayTo, Math.min(1, dt * 2.5));
      right.set(1, 0, 0).applyQuaternion(ov.quat);
      upV.set(0, 1, 0).applyQuaternion(ov.quat);
      const k = swayW * ov.sway;
      camera.position.copy(ov.pos).addScaledVector(right, sway.x * 0.07 * k).addScaledVector(upV, -sway.y * 0.035 * k);
      camera.lookAt(ov.target);
      if (camera.fov !== ov.fov) {
        camera.fov = ov.fov;
        camera.updateProjectionMatrix();
      }
    }
    if (fadeIn < 1) {
      fadeIn = Math.min(1, fadeIn + dt * 1.6);
      post.grade.uniforms.uFade.value = fadeIn;
    }

    // the room
    outside.update(12.3 + t * 0.4, t * 1.2);
    swarm.flock(dt, t);
    swarm.setScale(camera.fov, renderer.domElement.height);
    crt.uniforms.uTime.value = t;
    if (wake > 0 && (wake -= dt) <= 0) desk.parts.dog.setAwake(false);
    if (at === "desk" && !glide) {
      // the robot follows the pointer; elsewhere it watches the camera
      ndc.set(sway.x, -sway.y);
      ray.setFromCamera(ndc, camera);
      dogLook.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 1.6);
    } else dogLook.copy(camera.position);
    desk.parts.dog.update(dt, t, dogLook);
    desk.parts.leds.forEach((l, i) => (l.visible = Math.floor(t * (1.3 + i * 0.4) + i) % 3 !== 0));
    drawT += dt;
    if (drawT > 0.1) {
      drawT = 0;
      if (!dive) displays.crtCover(t, watched);
      else displays.crtReady(t);
      displays.monitorIdle(t);
      displays.phoneIdle(t);
      displays.voiceDraw(t, hovered === "contact");
      displays.clockText(clock.format(new Date()));
    }
    if (shadowsDirty || frames % 8 === 0) {
      renderer.shadowMap.needsUpdate = true;
      shadowsDirty = false;
    }

    // labels follow their screens while the desk is in view
    if (going === "desk" || glide) {
      for (const s of SECTIONS) {
        const p = desk.anchors[s].clone().project(camera);
        tags[s].style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
      }
    }
    post.composer.render(dt);

    if (frames === 3) html.classList.add("is-live");
  }

  // pause when the tab is away
  document.addEventListener("visibilitychange", () => {
    cancelAnimationFrame(raf);
    if (document.hidden) {
      audio && story?.active && audio.pause();
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(tick);
  });

  resize();
  pose(ov);
  mark("desk");
  renderer.compile(scene, camera);
  raf = requestAnimationFrame(tick);
  // a link straight to a section: show the desk for a beat, then go
  const first = fromHash();
  if (first !== "desk") setTimeout(() => go(first), reduced.matches ? 0 : 700);
}
