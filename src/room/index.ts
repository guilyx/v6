import * as THREE from "three";
import { sfx } from "../sound";
import { buildDog } from "./dog";
import { buildInterior } from "./interior";
import { buildPost } from "./post";
import { osdTex } from "./screens";
import { buildOutside } from "./sky";
import { type SwarmMode, buildSwarm } from "./swarm";
import { type Hot, MINCHO, PIXEL, canvasTex, tagHot } from "./toon";

export interface RoomPick {
  id: string;
  sub?: string;
  label: string;
  note?: string;
  clickable: boolean;
}

export interface RoomApi {
  start(): void;
  focus(id: string | null, inset: { right: number; bottom: number }, instant?: boolean): void;
  play(key: string): void;
  swarm(mode: string): void;
  setRating(r: number): void;
}

interface Opts {
  onPick(p: RoomPick): void;
  onHover(p: RoomPick | null, x: number, y: number): void;
}

type V3 = [number, number, number];
/** Where the camera goes for each thing, as [position, target]. */
const VIEWS: Record<string, [V3, V3]> = {
  window: [
    [-0.75, 1.5, -1.15],
    [-7.5, 5.2, -60],
  ],
  pc: [
    [-0.98, 1.24, -1.38],
    [-1.12, 1.0, -2.6],
  ],
  tv: [
    [1.72, 1.02, -1.05],
    [2.0, 0.66, -2.62],
  ],
  notebook: [
    [-0.6, 1.25, -1.72],
    [-0.62, 0.72, -2.42],
  ],
  dog: [
    [1.35, 0.95, -0.2],
    [2.25, 0.28, -1.5],
  ],
  board: [
    [-1.55, 1.52, -1.55],
    [-2.98, 1.45, -2.0],
  ],
  phone: [
    [-0.36, 1.18, -1.8],
    [-0.42, 0.72, -2.42],
  ],
};

const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export async function createRoom(stage: HTMLElement, opts: Opts): Promise<RoomApi> {
  // The canvases draw with web fonts; make sure the glyphs they need are in.
  await Promise.all([
    document.fonts.load(`16px ${PIXEL}`, "ABCabc0123 ▶★█スタンバイ"),
    document.fonts.load(`800 40px ${MINCHO}`, "第六話ロボットは見ている待機中EPISODE06"),
  ]).catch(() => undefined);

  const coarse = matchMedia("(pointer: coarse)").matches;
  const pr = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 1.75);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(pr);
  let W = stage.clientWidth || innerWidth;
  let H = stage.clientHeight || innerHeight;
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-label", "Erwin's room at night. Everything in it is also in the menu below.");
  renderer.domElement.tabIndex = -1;
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, W / H, 0.05, 1500);

  // ── Light: indigo fill, moonlight through the window, and whatever's switched on in here ──
  scene.add(new THREE.HemisphereLight(0x5f6cf0, 0x22143a, 0.95));
  const moon = new THREE.DirectionalLight(0xb4c4ff, 2.2);
  moon.position.set(-3.2, 5.5, -8.5);
  moon.target.position.set(0.2, 0, -0.8);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.02;
  Object.assign(moon.shadow.camera, { left: -6.5, right: 6.5, top: 6, bottom: -6, near: 1, far: 26 });
  scene.add(moon, moon.target);
  const fill = new THREE.PointLight(0x8a6cff, 0.35, 6, 1.5);
  fill.position.set(0.4, 1.3, 0.6);
  scene.add(fill);

  const outside = buildOutside();
  scene.add(outside.group);
  const room = buildInterior();
  scene.add(room.group);

  const dog = buildDog();
  dog.group.position.set(2.3, 0, -1.55);
  // face the middle of the room
  dog.group.rotation.y = Math.atan2(-2.55, -1.7);
  scene.add(dog.group);
  tagHot(dog.group, { id: "dog", label: "Unit 6", note: "Standby. Still watching. Click to wake it.", clickable: true });

  // ── Camera rig ──
  const base = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 52 };
  function baseView(): void {
    const a = W / H;
    const k = THREE.MathUtils.clamp((1.6 - a) / 1.05, 0, 1); // 0 wide, 1 tall
    base.pos.set(THREE.MathUtils.lerp(0.15, 0.35, k), THREE.MathUtils.lerp(1.42, 1.48, k), THREE.MathUtils.lerp(2.4, 2.95, k));
    base.tgt.set(THREE.MathUtils.lerp(-0.2, -0.05, k), THREE.MathUtils.lerp(1.08, 1.0, k), -2.6);
    base.fov = THREE.MathUtils.lerp(52, 72, k);
  }
  baseView();
  const cur = { pos: base.pos.clone(), tgt: base.tgt.clone(), fov: base.fov };
  const from = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 52 };
  const to = { pos: base.pos.clone(), tgt: base.tgt.clone(), fov: base.fov };
  let tween = 1;
  let focusId: string | null = null;
  const shift = { x: 0, y: 0, tx: 0, ty: 0 };
  const look = { yaw: 0, pitch: 0, dragYaw: 0, dragPitch: 0 };

  const swarm = buildSwarm(base.pos);
  scene.add(swarm.points);

  function viewFor(id: string | null): { pos: THREE.Vector3; tgt: THREE.Vector3; fov: number } {
    if (!id || !VIEWS[id]) return { pos: base.pos.clone(), tgt: base.tgt.clone(), fov: base.fov };
    const [p, t] = VIEWS[id];
    const pos = new THREE.Vector3(...p);
    const tgt = new THREE.Vector3(...t);
    const a = W / H;
    // on tall screens, back off so the thing still fits across
    if (a < 1.2 && id !== "window") pos.sub(tgt).multiplyScalar(1 + (1.2 - a) * 1.1).add(tgt);
    return { pos, tgt, fov: a < 1 ? 62 : 50 };
  }

  // ── Post ──
  const post = buildPost(renderer, scene, camera, W, H, pr, coarse ? 2 : 4);

  // ── The 16-bit cursor that bobs over whatever you point at ──
  const arrow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: canvasTex(64, 64, (g) => {
        g.fillStyle = "#0b0622";
        g.beginPath();
        g.moveTo(8, 12);
        g.lineTo(56, 12);
        g.lineTo(32, 52);
        g.fill();
        g.fillStyle = "#ffe27a";
        g.beginPath();
        g.moveTo(16, 18);
        g.lineTo(48, 18);
        g.lineTo(32, 44);
        g.fill();
      }),
      depthTest: false,
      transparent: true,
      toneMapped: false,
    }),
  );
  arrow.scale.setScalar(0.06);
  arrow.visible = false;
  arrow.renderOrder = 20;
  scene.add(arrow);

  // ── Picking ──
  const ray = new THREE.Raycaster();
  const pickables: THREE.Object3D[] = [];
  room.group.traverse((o) => (o as THREE.Mesh).isMesh && pickables.push(o));
  dog.group.traverse((o) => (o as THREE.Mesh).isMesh && pickables.push(o));
  const ndc = new THREE.Vector2(0, 0);
  const pointer = { x: W / 2, y: H / 2, moved: true, inside: false, lastMove: performance.now() };
  let hovered: Hot | null = null;
  let hoveredObj: THREE.Object3D | null = null;
  const box3 = new THREE.Box3();

  function rootOf(o: THREE.Object3D, hot: Hot): THREE.Object3D {
    let r = o;
    while (r.parent && r.parent.userData.hot === hot) r = r.parent;
    return r;
  }

  function pick(): { hot: Hot; obj: THREE.Object3D } | null {
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, false);
    for (const h of hits) {
      const hot = h.object.userData.hot as Hot | undefined;
      if ((h.object as THREE.Mesh).material && ((h.object as THREE.Mesh).material as THREE.Material).visible === false) continue;
      if (!hot) return null;
      return { hot, obj: rootOf(h.object, hot) };
    }
    return null;
  }

  function setHover(p: { hot: Hot; obj: THREE.Object3D } | null): void {
    const hot = p?.hot ?? null;
    const changed = hot !== hovered || (hot?.sub && hot.sub !== hovered?.sub);
    if (changed) {
      hovered?.hover?.(false);
      hot?.hover?.(true);
      if (hot?.clickable) sfx.cursor();
      // carts lift a little when you point at them
      for (const c of room.carts) c.mesh.userData.lift = c.key === hot?.sub ? 1 : 0;
    }
    hovered = hot;
    hoveredObj = p?.obj ?? null;
    if (hot && hoveredObj) {
      box3.setFromObject(hoveredObj);
      arrow.position.set((box3.min.x + box3.max.x) / 2, box3.max.y + 0.07, (box3.min.z + box3.max.z) / 2);
      arrow.visible = hot.clickable && hot.id !== "window";
    } else arrow.visible = false;
    opts.onHover(hot ? { id: hot.id, sub: hot.sub, label: hot.label, note: hot.note, clickable: hot.clickable } : null, pointer.x, pointer.y);
  }

  const el = renderer.domElement;
  let down: { x: number; y: number; yaw: number; pitch: number; drag: boolean; id: number } | null = null;
  el.addEventListener("pointermove", (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.moved = true;
    pointer.inside = true;
    pointer.lastMove = performance.now();
    ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1);
    if (down) {
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (!down.drag && Math.hypot(dx, dy) > 7) {
        down.drag = true;
        stage.classList.add("is-dragging");
        setHover(null);
      }
      if (down.drag) {
        const s = (camera.fov * Math.PI) / 180 / H;
        look.dragYaw = THREE.MathUtils.clamp(down.yaw + dx * s, -0.85, 0.85);
        look.dragPitch = THREE.MathUtils.clamp(down.pitch + dy * s, -0.35, 0.35);
      }
    }
  });
  el.addEventListener("pointerleave", () => {
    pointer.inside = false;
    setHover(null);
  });
  el.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY, yaw: look.dragYaw, pitch: look.dragPitch, drag: false, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1);
  });
  const up = (e: PointerEvent) => {
    if (!down) return;
    const wasDrag = down.drag;
    down = null;
    stage.classList.remove("is-dragging");
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (wasDrag) return;
    const p = pick();
    if (p?.hot.clickable) click(p.hot);
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", () => {
    down = null;
    stage.classList.remove("is-dragging");
  });

  function click(hot: Hot): void {
    if (hot.id === "lamp") room.lampOn(!room.lampOn());
    if (hot.id === "dog") {
      dog.setAwake(true);
      sfx.whir();
    }
    if (hot.id === "phone") phoneBuzz = 0;
    opts.onPick({ id: hot.id, sub: hot.sub, label: hot.label, note: hot.note, clickable: hot.clickable });
  }

  // ── Cartridges and the TV ──
  const video = document.createElement("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  const vtex = new THREE.VideoTexture(video);
  vtex.colorSpace = THREE.SRGBColorSpace;
  const osd = osdTex();
  room.tvMat.uniforms.uOsd.value = osd.tex;
  let playing: string | null = null;
  let tvPower = 0;
  let tvPowerTo = 0;
  let staticT = 0;
  let osdT = 0;
  const cartAnim = new Map<string, { t: number; from: THREE.Vector3; to: THREE.Vector3; fromRot: THREE.Euler; toRot: THREE.Euler }>();

  function moveCart(key: string, toSlot: boolean): void {
    const c = room.carts.find((x) => x.key === key);
    if (!c) return;
    const to = toSlot ? room.slot.clone() : c.home.clone();
    const toRot = toSlot ? new THREE.Euler(0, -0.08, 0) : c.homeRot.clone();
    cartAnim.set(key, { t: 0, from: c.mesh.position.clone(), to, fromRot: c.mesh.rotation.clone(), toRot });
  }

  function play(key: string): void {
    if (playing === key) return;
    if (playing) moveCart(playing, false);
    playing = key;
    moveCart(key, true);
    setTimeout(() => {
      sfx.clunk();
      room.consoleLed.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b30).multiplyScalar(2.5), toneMapped: false });
      tvPowerTo = 1;
      staticT = 0.45;
      sfx.static();
      video.src = `/work/${key}.mp4`;
      void video.play().catch(() => undefined);
      room.tvMat.uniforms.uMap.value = vtex;
      room.tvMat.uniforms.uHas.value = 1;
      osd.set(room.carts.find((c) => c.key === key)?.title ?? key);
      osdT = 2.6;
    }, CALM ? 0 : 520);
  }

  // ── Phone ──
  let phoneBuzz = 0;
  let phoneNext = 4;

  // ── API ──
  let started = false;
  let fadeT = 0;
  let glitchT = 0;

  const api: RoomApi = {
    start() {
      started = true;
      fadeT = 0;
      glitchT = CALM ? 0 : 0.5;
      swarm.set("hi", 6);
      resize();
    },
    focus(id, inset, instant) {
      focusId = id;
      const v = viewFor(id);
      from.pos.copy(cur.pos);
      from.tgt.copy(cur.tgt);
      from.fov = cur.fov;
      to.pos.copy(v.pos);
      to.tgt.copy(v.tgt);
      to.fov = v.fov;
      tween = instant || CALM ? 1 : 0;
      if (tween === 1) {
        cur.pos.copy(to.pos);
        cur.tgt.copy(to.tgt);
        cur.fov = to.fov;
      }
      shift.tx = inset.right / 2;
      shift.ty = inset.bottom / 2;
      look.dragYaw = 0;
      look.dragPitch = 0;
      if (id !== "dog" && dog.awake()) setTimeout(() => focusId !== "dog" && dog.setAwake(false), 2500);
      if (id === "dog") dog.setAwake(true);
    },
    play,
    swarm(mode) {
      if (mode === "drop") swarm.drop();
      else swarm.set(mode as SwarmMode, 25);
    },
    setRating(r) {
      swarm.setRating(r);
    },
  };

  // ── Size ──
  function resize(): void {
    W = stage.clientWidth || innerWidth;
    H = stage.clientHeight || innerHeight;
    renderer.setSize(W, H);
    post.setSize(W, H);
    camera.aspect = W / H;
    baseView();
    if (!focusId) {
      to.pos.copy(base.pos);
      to.tgt.copy(base.tgt);
      to.fov = base.fov;
      if (tween >= 1) {
        cur.pos.copy(base.pos);
        cur.tgt.copy(base.tgt);
        cur.fov = base.fov;
      }
    }
    swarm.setPixelScale((H * pr) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  }
  addEventListener("resize", resize);

  // ── Loop ──
  const timer = new THREE.Timer();
  timer.connect(document);
  const lookTarget = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let acc = 0;
  let t = 0;
  let shadowTick = 0;

  // Compile every shader now, behind the black screen, so waking it doesn't stutter.
  renderer.compile(scene, camera);
  renderer.shadowMap.needsUpdate = true;
  post.composer.render(0);

  function frame(now: number): void {
    requestAnimationFrame(frame);
    timer.update(now);
    if (document.hidden || !started) return;
    const dt = Math.min(timer.getDelta(), 0.1);
    // after a while with nothing happening, drop to 30 fps
    const idle = performance.now() - pointer.lastMove > 20000 && !playing && tween >= 1;
    acc += dt;
    if (idle && acc < 1 / 30) return;
    const step = acc;
    acc = 0;
    t += step;

    // camera
    if (tween < 1) {
      tween = Math.min(1, tween + step / 1.15);
      const e = ease(tween);
      cur.pos.lerpVectors(from.pos, to.pos, e);
      cur.tgt.lerpVectors(from.tgt, to.tgt, e);
      cur.fov = THREE.MathUtils.lerp(from.fov, to.fov, e);
    }
    const par = focusId ? 0.25 : 1;
    const pyaw = pointer.inside && !coarse ? -ndc.x * 0.05 * par : 0;
    const ppitch = pointer.inside && !coarse ? ndc.y * 0.025 * par : 0;
    look.yaw += (pyaw + look.dragYaw - look.yaw) * Math.min(1, step * 4);
    look.pitch += (ppitch + look.dragPitch - look.pitch) * Math.min(1, step * 4);
    camera.position.copy(cur.pos);
    dir.copy(cur.tgt).sub(cur.pos);
    const dist = dir.length();
    const yaw0 = Math.atan2(dir.x, dir.z) + look.yaw;
    const pitch0 = Math.asin(THREE.MathUtils.clamp(dir.y / dist, -1, 1)) + look.pitch;
    tmp.set(Math.sin(yaw0) * Math.cos(pitch0), Math.sin(pitch0), Math.cos(yaw0) * Math.cos(pitch0)).multiplyScalar(dist).add(cur.pos);
    camera.lookAt(tmp);
    if (Math.abs(camera.fov - cur.fov) > 0.01) {
      camera.fov = cur.fov;
      camera.updateProjectionMatrix();
      swarm.setPixelScale((H * pr) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    }
    shift.x += (shift.tx - shift.x) * Math.min(1, step * 5);
    shift.y += (shift.ty - shift.y) * Math.min(1, step * 5);
    if (Math.abs(shift.x) > 0.5 || Math.abs(shift.y) > 0.5) camera.setViewOffset(W, H, shift.x, shift.y, W, H);
    else if (camera.view) camera.clearViewOffset();
    camera.updateMatrixWorld();

    // hover, once per frame at most
    if (pointer.moved && pointer.inside && !down?.drag) {
      pointer.moved = false;
      setHover(pick());
    }
    if (arrow.visible) arrow.position.y += Math.sin(t * 6) * 0.0006;

    // the dog looks at your cursor, or at you if you've gone still
    const still = performance.now() - pointer.lastMove > 7000;
    if (focusId === "dog" || still || coarse) lookTarget.copy(camera.position);
    else {
      ray.setFromCamera(ndc, camera);
      lookTarget.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 2.6);
    }
    dog.update(step, t, lookTarget);

    // carts
    for (const c of room.carts) {
      const a = cartAnim.get(c.key);
      if (a) {
        a.t = Math.min(1, a.t + step / 0.5);
        const e = ease(a.t);
        c.mesh.position.lerpVectors(a.from, a.to, e);
        c.mesh.position.y += Math.sin(e * Math.PI) * 0.25;
        c.mesh.rotation.set(
          THREE.MathUtils.lerp(a.fromRot.x, a.toRot.x, e),
          THREE.MathUtils.lerp(a.fromRot.y, a.toRot.y, e) + Math.sin(e * Math.PI) * 0.6,
          THREE.MathUtils.lerp(a.fromRot.z, a.toRot.z, e),
        );
        if (a.t >= 1) cartAnim.delete(c.key);
      } else if (c.key !== playing) {
        const lift = (c.mesh.userData.lift as number) || 0;
        const y = c.home.y + lift * 0.02;
        c.mesh.position.y += (y - c.mesh.position.y) * Math.min(1, step * 10);
      }
    }

    // the TV
    tvPower += (tvPowerTo - tvPower) * Math.min(1, step * 7);
    room.tvMat.uniforms.uPower.value = tvPower;
    room.tvMat.uniforms.uOn.value = tvPower > 0.02 ? 1 : 0;
    staticT = Math.max(0, staticT - step);
    room.tvMat.uniforms.uStatic.value = staticT > 0 ? 0.85 : 0.04;
    osdT = Math.max(0, osdT - step);
    room.tvMat.uniforms.uOsdA.value = Math.min(1, osdT * 2);
    room.tvLight.intensity = tvPower * (1.3 + Math.sin(t * 13) * 0.08 + (staticT > 0 ? 0.6 : 0));

    // the phone buzzes now and then
    phoneNext -= step;
    if (phoneNext <= 0 && started) {
      phoneNext = 26 + Math.random() * 20;
      phoneBuzz = 1.1;
      sfx.buzz();
    }
    if (phoneBuzz > 0) {
      phoneBuzz = Math.max(0, phoneBuzz - step);
      const on = phoneBuzz % 0.45 > 0.2;
      room.phone.position.x = -0.42 + (on ? Math.sin(t * 90) * 0.002 : 0);
      room.phone.rotation.y = 0.32 + (on ? Math.sin(t * 70) * 0.03 : 0);
    }
    (room.phoneGlow.material as THREE.MeshBasicMaterial).opacity = Math.min(1, phoneBuzz * 2) * 0.9;

    room.update(step, t);
    swarm.update(step, t, ndc);
    outside.update(t);

    // fade in, with a glitch, when the screen wakes
    if (started) fadeT = Math.min(1, fadeT + step / (CALM ? 0.01 : 0.7));
    glitchT = Math.max(0, glitchT - step);
    post.grade.uniforms.uFade.value = started ? fadeT : 0;
    post.grade.uniforms.uGlitch.value = glitchT > 0 ? glitchT * 1.6 : Math.random() < 0.002 ? 0.25 : 0;
    post.grade.uniforms.uTime.value = t;

    // shadows only move when the dog or a cartridge does: 20 updates a second is plenty
    if ((shadowTick = (shadowTick + 1) % 3) === 0) renderer.shadowMap.needsUpdate = true;
    post.composer.render(step);
  }
  requestAnimationFrame(frame);

  if (/[?&]debug\b/.test(location.search)) {
    (window as unknown as { __room: unknown }).__room = {
      swarmSteps(n: number, mode?: string) {
        if (mode) swarm.set(mode as SwarmMode, 60);
        for (let i = 0; i < n; i++) swarm.update(1 / 60, t + i / 60, ndc);
      },
      settle() {
        tween = 1;
        cur.pos.copy(to.pos);
        cur.tgt.copy(to.tgt);
        cur.fov = to.fov;
      },
    };
  }

  return api;
}
