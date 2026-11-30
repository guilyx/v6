import * as THREE from "three";
import {
  INK,
  PIXEL,
  box,
  canvasTex,
  cyl,
  glow,
  place,
  plane,
  rbox,
  rng,
  sphere,
  tagHot,
  toon,
} from "./toon";
import { CARTS, buildTerminal, cartLabel, crtMaterial, neonTex, posterTex } from "./screens";

// The room: an apartment ten floors up in Abu Dhabi, furnished by someone who grew up in 1996.
// Everything is boxes, cylinders and a few canvases, shaded in three flat tones.

export interface CartMesh {
  key: string;
  title: string;
  mesh: THREE.Group;
  home: THREE.Vector3;
  homeRot: THREE.Euler;
}

export interface Interior {
  group: THREE.Group;
  tvMat: THREE.ShaderMaterial;
  monitorMat: THREE.ShaderMaterial;
  tvLight: THREE.PointLight;
  carts: CartMesh[];
  slot: THREE.Vector3;
  consoleLed: THREE.Mesh;
  phone: THREE.Group;
  phoneGlow: THREE.Mesh;
  lampOn(on?: boolean): boolean;
  /** Called every frame. */
  update(dt: number, t: number): void;
}

const P = {
  wall: 0xb9b2df,
  wallLow: 0xa39bcb,
  ceiling: 0x9e97c6,
  trim: 0xf0edf7,
  base: 0x3c3756,
  pine: 0xd6b487,
  pineDark: 0xa98058,
  beige: 0xdcd3b8,
  beigeDark: 0xb7ad92,
  plastic: 0x2e3040,
  greyLight: 0xbebdcb,
  cart: 0x8f91a0,
  cable: 0x17182a,
  chair: 0x3e3758,
  cushion: 0xe0583c,
  leaf: 0x3f9b6a,
  leafDark: 0x2a6e4c,
  pot: 0xe7e2f0,
};

export function buildInterior(): Interior {
  const g = new THREE.Group();
  const r = rng(1996);

  // ───── Shell ─────
  const floorTex = canvasTex(1024, 1024, (c, w, h) => {
    const rr = rng(3);
    const n = 8;
    const pw = w / n;
    for (let i = 0; i < n; i++) {
      let y = -rr() * 400;
      while (y < h) {
        const len = 300 + rr() * 500;
        const tone = 0.86 + rr() * 0.2;
        c.fillStyle = `rgb(${Math.round(138 * tone)},${Math.round(98 * tone)},${Math.round(80 * tone)})`;
        c.fillRect(i * pw, y, pw, len);
        c.fillStyle = "rgba(50,28,30,.55)";
        c.fillRect(i * pw, y, pw, 3);
        // grain
        c.strokeStyle = "rgba(70,40,35,.18)";
        c.lineWidth = 2;
        for (let k = 0; k < 4; k++) {
          c.beginPath();
          const x0 = i * pw + 10 + rr() * (pw - 20);
          c.moveTo(x0, y + 10);
          c.bezierCurveTo(x0 + 8, y + len * 0.3, x0 - 8, y + len * 0.6, x0 + 2, y + len - 10);
          c.stroke();
        }
        y += len;
      }
      c.fillStyle = "rgba(40,22,26,.6)";
      c.fillRect(i * pw, 0, 3, h);
    }
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(4, 4);
  const floor = plane(6, 6.4, new THREE.MeshToonMaterial({ color: 0xffffff, map: floorTex, gradientMap: toon(0).gradientMap }), [0, 0, 0.2], {
    rot: [-Math.PI / 2, 0, 0],
    cast: false,
  });
  g.add(floor);

  const wall = toon(P.wall);
  const wallLow = toon(P.wallLow);
  const T = 0.1;
  // back wall, around the window (x -2.6..1.0, y 0.9..2.45)
  g.add(box([0.4, 2.7, T], wall, [-2.8, 1.35, -3.05]));
  g.add(box([2.0, 2.7, T], wall, [2.0, 1.35, -3.05]));
  g.add(box([3.6, 0.9, T], wallLow, [-0.8, 0.45, -3.05]));
  g.add(box([3.6, 0.25, T], wall, [-0.8, 2.575, -3.05]));
  // side walls, front wall, ceiling
  g.add(box([T, 2.7, 6.4], wall, [-3.05, 1.35, 0.2]));
  g.add(box([T, 2.7, 6.4], wall, [3.05, 1.35, 0.2]));
  g.add(box([6.2, 2.7, T], wall, [0, 1.35, 3.45]));
  g.add(box([6.2, T, 6.6], toon(P.ceiling), [0, 2.75, 0.2]));
  // baseboards
  const base = toon(P.base);
  g.add(box([0.02, 0.08, 6.3], base, [-2.99, 0.04, 0.2]));
  g.add(box([0.02, 0.08, 6.3], base, [2.99, 0.04, 0.2]));
  g.add(box([5.98, 0.08, 0.02], base, [0, 0.04, -2.99]));
  // wall socket and switch
  const trim = toon(P.trim);
  g.add(box([0.08, 0.12, 0.012], trim, [0.25, 0.28, -2.995]));
  g.add(box([0.012, 0.12, 0.08], trim, [-2.995, 1.15, -0.55]));
  // ceiling light, off
  g.add(cyl(0.26, 0.24, 0.05, toon(0xe9e6f4), [0, 2.675, -0.4], { seg: 40 }));

  // ───── Window ─────
  const frame = toon(P.trim);
  g.add(box([3.72, 0.05, 0.26], frame, [-0.8, 0.885, -2.9]));
  g.add(box([3.7, 0.06, 0.12], frame, [-0.8, 2.45, -3.0]));
  g.add(box([0.06, 1.6, 0.12], frame, [-2.6, 1.675, -3.0]));
  g.add(box([0.06, 1.6, 0.12], frame, [1.0, 1.675, -3.0]));
  g.add(box([0.04, 1.55, 0.08], frame, [0.6, 1.675, -3.0]));
  const glassTex = canvasTex(512, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const grd = c.createLinearGradient(0, h, w, 0);
    grd.addColorStop(0.0, "rgba(255,255,255,0)");
    grd.addColorStop(0.42, "rgba(255,255,255,0)");
    grd.addColorStop(0.47, "rgba(200,215,255,.22)");
    grd.addColorStop(0.5, "rgba(255,255,255,0)");
    grd.addColorStop(0.62, "rgba(200,215,255,.12)");
    grd.addColorStop(0.66, "rgba(255,255,255,0)");
    c.fillStyle = grd;
    c.fillRect(0, 0, w, h);
  });
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 1.55),
    new THREE.MeshBasicMaterial({ color: 0xb8c8ff, map: glassTex, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
  );
  glass.position.set(-0.8, 1.675, -2.985);
  glass.renderOrder = 5;
  g.add(glass);
  tagHot(glass, { id: "window", label: "The window", note: "The swarm is out tonight. Click to see what they're up to.", clickable: true });

  // curtains: cloth planes with folds, swaying a little in the AC's draught
  const curtainMat = new THREE.MeshToonMaterial({ color: 0x9fb3ec, gradientMap: toon(0).gradientMap, side: THREE.DoubleSide });
  const curtains: { mesh: THREE.Mesh; base: Float32Array; w: number; h: number; phase: number }[] = [];
  const makeCurtain = (x: number, w: number, phase: number) => {
    const geo = new THREE.PlaneGeometry(w, 1.95, 28, 14);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const base = new Float32Array(pos.array as Float32Array);
    const m = place(new THREE.Mesh(geo, curtainMat), [x, 1.56, -2.86]);
    m.castShadow = false;
    g.add(m);
    curtains.push({ mesh: m, base, w, h: 1.95, phase });
  };
  makeCurtain(-2.72, 0.52, 0);
  makeCurtain(1.18, 0.5, 2.1);
  g.add(cyl(0.012, 0.012, 4.3, toon(0xd8d4e6), [-0.8, 2.56, -2.86], { rot: [0, 0, Math.PI / 2] }));

  // ───── Desk ─────
  const pine = toon(P.pine);
  const pineDark = toon(P.pineDark);
  const desk = new THREE.Group();
  desk.add(box([1.82, 0.035, 0.72], pine, [-1.05, 0.7, -2.58]));
  for (const [x, z] of [
    [-1.93, -2.9],
    [-1.93, -2.26],
  ])
    desk.add(box([0.04, 0.68, 0.04], pineDark, [x, 0.34, z]));
  // drawers on the right
  desk.add(box([0.42, 0.66, 0.68], pine, [-0.39, 0.35, -2.58]));
  for (const y of [0.55, 0.33, 0.12]) {
    desk.add(box([0.38, 0.18, 0.01], pineDark, [-0.39, y, -2.236]));
    desk.add(box([0.1, 0.018, 0.02], toon(0xe8e2d2), [-0.39, y + 0.04, -2.225]));
  }
  g.add(desk);

  // the beige PC: a desktop case with the CRT monitor on top
  const beige = toon(P.beige);
  const beigeDark = toon(P.beigeDark);
  const pc = new THREE.Group();
  pc.add(rbox([0.46, 0.13, 0.4], 0.012, beige, [-1.12, 0.783, -2.66]));
  pc.add(box([0.14, 0.012, 0.01], toon(0x222230), [-1.25, 0.8, -2.458]));
  pc.add(box([0.14, 0.012, 0.01], toon(0x222230), [-1.25, 0.77, -2.458]));
  pc.add(box([0.03, 0.02, 0.01], beigeDark, [-0.95, 0.78, -2.458]));
  pc.add(box([0.012, 0.006, 0.004], glow(0x7dff9a, 2), [-1.0, 0.8, -2.457], { ink: false }));
  for (let k = 0; k < 6; k++) pc.add(box([0.006, 0.06, 0.006], beigeDark, [-0.86 - k * 0.018, 0.78, -2.458]));
  // monitor
  pc.add(rbox([0.44, 0.37, 0.06], 0.02, beige, [-1.12, 1.05, -2.5]));
  pc.add(rbox([0.38, 0.32, 0.3], 0.03, beige, [-1.12, 1.04, -2.7]));
  pc.add(rbox([0.26, 0.22, 0.12], 0.03, beigeDark, [-1.12, 1.03, -2.88]));
  pc.add(box([0.2, 0.025, 0.16], beigeDark, [-1.12, 0.86, -2.62]));
  const term = buildTerminal();
  const monitorMat = crtMaterial(term.tex, { bright: 1.8, lines: 190 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), monitorMat);
  screen.position.set(-1.12, 1.06, -2.468);
  pc.add(screen);
  // sticky notes
  const sticky = (txt: string, x: number, y: number, rot: number, color: string) => {
    const tex = canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
      c.fillStyle = "rgba(0,0,0,.08)";
      c.fillRect(0, 0, w, 18);
      c.fillStyle = "#1d1d3a";
      c.font = `22px ${PIXEL}`;
      txt.split("\n").forEach((l, i) => c.fillText(l, 10, 46 + i * 28));
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), new THREE.MeshToonMaterial({ map: tex, gradientMap: toon(0).gradientMap }));
    m.position.set(x, y, -2.468);
    m.rotation.z = rot;
    pc.add(m);
  };
  sticky("fix\nuav-12", -1.31, 1.2, 0.12, "#ffe27a");
  sticky("call\nmom", -0.92, 0.9, -0.08, "#ff9ec7");
  // keyboard
  const keysTex = canvasTex(512, 160, (c, w, h) => {
    c.fillStyle = "#cfc6aa";
    c.fillRect(0, 0, w, h);
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < 15; col++) {
        const kw = row === 4 && col > 3 && col < 10 ? 0 : 30;
        if (!kw) continue;
        c.fillStyle = "#ece4cc";
        c.fillRect(8 + col * 33, 8 + row * 30, kw, 26);
        c.fillStyle = "rgba(0,0,0,.18)";
        c.fillRect(8 + col * 33, 30 + row * 30, kw, 4);
      }
    c.fillStyle = "#ece4cc";
    c.fillRect(8 + 4 * 33, 8 + 4 * 30, 6 * 33 - 3, 26);
  });
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.022, 0.15), [beige, beige, new THREE.MeshToonMaterial({ map: keysTex, gradientMap: toon(0).gradientMap }), beige, beige, beige]);
  pc.add(place(kb, [-1.12, 0.729, -2.34], { rot: [0.05, 0, 0] }));
  pc.add(rbox([0.06, 0.028, 0.1], 0.014, beige, [-0.76, 0.731, -2.36], { rot: [0, -0.2, 0] }));
  g.add(pc);
  tagHot(pc, { id: "pc", label: "The beige PC", note: "Work: every job so far, in order. It's tailing a log from the swarm.", clickable: true });

  // the lamp
  const lampGroup = new THREE.Group();
  const lampMat = toon(0xe24a3b);
  lampGroup.add(cyl(0.075, 0.085, 0.022, lampMat, [0, 0.011, 0], { seg: 28 }));
  const arm1 = new THREE.Group();
  arm1.position.set(0, 0.02, 0);
  arm1.rotation.z = -0.35;
  arm1.add(cyl(0.008, 0.008, 0.34, toon(0x2b2b38), [0, 0.17, 0]));
  lampGroup.add(arm1);
  const arm2 = new THREE.Group();
  arm2.position.set(0, 0.34, 0);
  arm2.rotation.z = 1.75;
  arm2.add(cyl(0.008, 0.008, 0.3, toon(0x2b2b38), [0, 0.15, 0]));
  arm1.add(arm2);
  const shade = new THREE.Group();
  shade.position.set(0, 0.3, 0);
  shade.rotation.z = -0.55;
  shade.add(cyl(0.035, 0.09, 0.13, lampMat, [0, -0.04, 0], { seg: 28 }));
  const bulb = sphere(0.03, glow(0xfff0c8, 2.1), [0, -0.09, 0], { ink: false });
  shade.add(bulb);
  arm2.add(shade);
  lampGroup.position.set(-1.78, 0.718, -2.72);
  lampGroup.rotation.y = 0.5;
  place(lampGroup, [-1.78, 0.718, -2.72]);
  g.add(lampGroup);
  const lamp = new THREE.SpotLight(0xffb468, 3.4, 2.6, 0.8, 0.35, 1.5);
  lamp.position.set(-1.62, 1.1, -2.62);
  lamp.target.position.set(-1.6, 0.7, -2.28);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0008;
  lamp.shadow.camera.near = 0.05;
  g.add(lamp, lamp.target);
  tagHot(lampGroup, { id: "lamp", label: "Desk lamp", note: "Click to switch it.", clickable: true });
  let lampIsOn = true;

  // phone, face down
  const phone = new THREE.Group();
  phone.add(rbox([0.075, 0.009, 0.155], 0.006, new THREE.MeshStandardMaterial({ color: 0x0c0c12, roughness: 0.25, metalness: 0.4 })));
  phone.add(rbox([0.025, 0.003, 0.03], 0.004, toon(0x2a2a36), [-0.018, 0.005, -0.05]));
  phone.position.set(-0.42, 0.722, -2.42);
  phone.rotation.y = 0.32;
  place(phone, [-0.42, 0.722, -2.42], { rot: [0, 0.32, 0] });
  g.add(phone);
  const phoneGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.38),
    new THREE.MeshBasicMaterial({
      map: canvasTex(128, 128, (c, w, h) => {
        const grd = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        grd.addColorStop(0, "rgba(190,215,255,1)");
        grd.addColorStop(0.35, "rgba(140,170,255,.4)");
        grd.addColorStop(1, "rgba(140,170,255,0)");
        c.fillStyle = grd;
        c.fillRect(0, 0, w, h);
      }),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  phoneGlow.rotation.x = -Math.PI / 2;
  phoneGlow.rotation.z = 0.32;
  phoneGlow.position.set(-0.42, 0.7185, -2.42);
  g.add(phoneGlow);
  tagHot(phone, { id: "phone", label: "Phone, face down", note: "3 missed calls. How to reach me.", clickable: true });

  // notebook and pen
  const nb = new THREE.Group();
  nb.add(rbox([0.165, 0.022, 0.225], 0.006, toon(0x272c5c)));
  nb.add(box([0.158, 0.016, 0.004], toon(0xf2ead6), [0.003, 0, 0.112]));
  nb.add(box([0.012, 0.024, 0.228], toon(0xe24a3b), [0.05, 0.001, 0]));
  nb.add(cyl(0.005, 0.005, 0.15, toon(0x111122), [0.11, -0.004, 0.02], { rot: [Math.PI / 2, 0, 0.15] }));
  place(nb, [-0.72, 0.729, -2.36], { rot: [0, -0.22, 0] });
  g.add(nb);
  tagHot(nb, { id: "notebook", label: "Notebook", note: "Writing and papers.", clickable: true });

  // mug
  const mug = new THREE.Group();
  mug.add(cyl(0.038, 0.034, 0.09, toon(0xf4f1fa), [0, 0.045, 0]));
  mug.add(cyl(0.032, 0.032, 0.005, toon(0x3a2418), [0, 0.085, 0]));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 8, 16), toon(0xf4f1fa));
  handle.position.set(0.042, 0.048, 0);
  mug.add(handle);
  place(mug, [-0.68, 0.718, -2.74]);
  g.add(mug);
  tagHot(mug, { id: "mug", label: "Coffee", note: "Cold since midnight.", clickable: false });

  // chair, pushed back
  const chair = new THREE.Group();
  const chairMat = toon(P.chair);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    chair.add(box([0.3, 0.03, 0.04], toon(0x26233a), [Math.cos(a) * 0.15, 0.05, Math.sin(a) * 0.15], { rot: [0, -a, 0] }));
    chair.add(sphere(0.025, toon(0x15141f), [Math.cos(a) * 0.29, 0.025, Math.sin(a) * 0.29]));
  }
  chair.add(cyl(0.025, 0.025, 0.38, toon(0x8a8aa0), [0, 0.25, 0]));
  chair.add(rbox([0.48, 0.08, 0.46], 0.03, chairMat, [0, 0.47, 0]));
  chair.add(rbox([0.46, 0.5, 0.06], 0.03, chairMat, [0, 0.82, 0.22], { rot: [0.12, 0, 0] }));
  place(chair, [-0.05, 0, -1.78], { rot: [0, -0.75, 0] });
  g.add(chair);

  // ───── TV corner ─────
  const cab = new THREE.Group();
  const cabMat = toon(0x3d3552);
  cab.add(box([1.6, 0.04, 0.46], cabMat, [2.1, 0.44, -2.75]));
  cab.add(box([1.6, 0.04, 0.46], cabMat, [2.1, 0.04, -2.75]));
  cab.add(box([0.04, 0.44, 0.46], cabMat, [1.32, 0.24, -2.75]));
  cab.add(box([0.04, 0.44, 0.46], cabMat, [2.88, 0.24, -2.75]));
  cab.add(box([0.04, 0.44, 0.46], cabMat, [2.1, 0.24, -2.75]));
  cab.add(box([1.6, 0.44, 0.02], toon(0x241f33), [2.1, 0.24, -2.97]));
  // VHS tapes and game boxes in the cabinet
  for (let k = 0; k < 9; k++) {
    const hue = [0xe24a3b, 0x2f6bff, 0xffd23f, 0x1f9d55, 0xf4f1fa, 0x8b5cf6][k % 6];
    cab.add(box([0.04, 0.26 + (k % 3) * 0.02, 0.2], toon(hue), [2.2 + k * 0.07, 0.19 + (k % 3) * 0.01, -2.75]));
  }
  g.add(cab);

  const tv = new THREE.Group();
  const tvBody = toon(0x3a3c4a);
  tv.add(rbox([0.66, 0.54, 0.06], 0.03, tvBody, [2.42, 0.73, -2.5]));
  tv.add(rbox([0.6, 0.48, 0.36], 0.05, tvBody, [2.42, 0.72, -2.72]));
  tv.add(rbox([0.4, 0.32, 0.14], 0.04, toon(0x2c2e3a), [2.42, 0.71, -2.92]));
  for (let k = 0; k < 7; k++) tv.add(box([0.004, 0.035, 0.004], toon(0x1e1f29), [2.2 + k * 0.012, 0.495, -2.468]));
  tv.add(box([0.016, 0.016, 0.006], toon(0x1e1f29), [2.6, 0.497, -2.468]));
  tv.add(box([0.016, 0.016, 0.006], toon(0x1e1f29), [2.63, 0.497, -2.468]));
  const tvLed = box([0.008, 0.008, 0.004], glow(0xff3b30, 2.5), [2.67, 0.497, -2.467], { ink: false });
  tv.add(tvLed);
  // rabbit ears
  tv.add(cyl(0.03, 0.04, 0.02, toon(0x1e1f29), [2.42, 1.0, -2.75]));
  tv.add(cyl(0.003, 0.003, 0.36, toon(0xcfd2e0), [2.36, 1.15, -2.75], { rot: [0, 0, 0.45] }));
  tv.add(cyl(0.003, 0.003, 0.36, toon(0xcfd2e0), [2.5, 1.15, -2.78], { rot: [0.1, 0, -0.5] }));
  const tvMat = crtMaterial(null, { bright: 1.55, lines: 240 });
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.39), tvMat);
  tvScreen.position.set(2.42, 0.755, -2.468);
  tv.add(tvScreen);
  g.add(tv);
  tagHot(tv, {
    id: "tv",
    label: "The TV",
    note: "Projects. It's off. You can see the room in it.",
    clickable: true,
    hover: (on) => (tvMat.uniforms.uHover.value = on ? 1 : 0),
  });
  const tvLight = new THREE.PointLight(0x9fd8ff, 0, 3.4, 1.6);
  tvLight.position.set(2.42, 0.78, -2.1);
  g.add(tvLight);

  // a lava lamp, because it's 1996 in here
  const lava = new THREE.Group();
  const lavaMetal = toon(0x2b2b38);
  lava.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.0, 0), new THREE.Vector2(0.045, 0), new THREE.Vector2(0.026, 0.08), new THREE.Vector2(0.03, 0.085)], 24), lavaMetal));
  const lavaGlass = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(0.03, 0.085), new THREE.Vector2(0.042, 0.17), new THREE.Vector2(0.03, 0.27), new THREE.Vector2(0.018, 0.29)], 24),
    glow(0xff5a7a, 0.75, { transparent: true, opacity: 0.85 }),
  );
  lava.add(lavaGlass);
  lava.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.035, 20), lavaMetal).translateY(0.305));
  const blobs: THREE.Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.012 + k * 0.003, 12, 10), glow(0xffd35a, 1.8));
    b.position.set((k - 1.5) * 0.008, 0.1 + k * 0.04, 0);
    blobs.push(b);
    lava.add(b);
  }
  place(lava, [2.82, 0.46, -2.66], { ink: true, cast: false });
  lavaGlass.layers.disable(INK);
  blobs.forEach((b) => b.layers.disable(INK));
  g.add(lava);
  tagHot(lava, { id: "lava", label: "Lava lamp", note: "Bought in 2009. Still warming up.", clickable: false });
  const lavaLight = new THREE.PointLight(0xff7a6a, 1.4, 2.8, 1.4);
  lavaLight.position.set(2.62, 0.72, -2.35);
  g.add(lavaLight);

  // cartridges, standing on the cabinet
  const carts: CartMesh[] = [];
  const cartShell = toon(P.cart);
  CARTS.forEach((c, i) => {
    const m = new THREE.Group();
    m.add(rbox([0.078, 0.092, 0.02], 0.006, cartShell));
    m.add(box([0.07, 0.01, 0.016], toon(0x6f7180), [0, 0.046, 0]));
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.07), new THREE.MeshToonMaterial({ map: cartLabel(c, i), gradientMap: toon(0).gradientMap }));
    label.position.set(0, -0.004, 0.0105);
    m.add(label);
    const home = new THREE.Vector3(1.43 + i * 0.083, 0.509, -2.62 + (i % 2) * 0.01);
    const homeRot = new THREE.Euler(-0.16, (i - 3.5) * 0.03, 0);
    place(m, [home.x, home.y, home.z]);
    m.rotation.copy(homeRot);
    g.add(m);
    tagHot(m, { id: "cart", sub: c.key, label: `${c.title} · ${c.year}`, note: "Plug it in.", clickable: true });
    carts.push({ key: c.key, title: c.title, mesh: m, home, homeRot });
  });

  // the console, on the floor, and its controller on the cushion
  const con = new THREE.Group();
  con.add(rbox([0.32, 0.07, 0.24], 0.02, toon(0xbdbccb), [0, 0.035, 0]));
  con.add(box([0.12, 0.012, 0.03], toon(0x2b2b38), [0.02, 0.071, -0.03]));
  con.add(box([0.04, 0.012, 0.03], toon(0xe24a3b), [-0.1, 0.072, 0.06]));
  con.add(box([0.04, 0.012, 0.03], toon(0x8a8aa0), [-0.04, 0.072, 0.06]));
  const consoleLed = box([0.01, 0.01, 0.004], toon(0x3a1010), [0.12, 0.04, 0.121], { ink: false });
  con.add(consoleLed);
  place(con, [1.75, 0, -2.28], { rot: [0, -0.08, 0] });
  g.add(con);
  tagHot(con, { id: "console", label: "The console", note: "Still works. Blow on the cartridge first.", clickable: true });
  const slot = new THREE.Vector3(1.77, 0.12, -2.31);

  const cushion = rbox([0.56, 0.07, 0.56], 0.03, toon(P.cushion), [1.3, 0.035, -1.55], { rot: [0, 0.3, 0] });
  g.add(cushion);
  const pad = new THREE.Group();
  pad.add(rbox([0.16, 0.025, 0.07], 0.012, toon(0xbdbccb)));
  pad.add(box([0.03, 0.006, 0.008], toon(0x2b2b38), [-0.045, 0.014, 0]));
  pad.add(box([0.008, 0.006, 0.03], toon(0x2b2b38), [-0.045, 0.014, 0]));
  pad.add(cyl(0.008, 0.008, 0.006, toon(0xe24a3b), [0.04, 0.014, 0.008]));
  pad.add(cyl(0.008, 0.008, 0.006, toon(0x2f6bff), [0.06, 0.014, -0.008]));
  place(pad, [1.28, 0.085, -1.48], { rot: [0, 0.6, 0] });
  g.add(pad);
  tagHot(pad, { id: "pad", label: "Controller", note: "Player 2 is you.", clickable: false });

  // split AC over the TV, the most Abu Dhabi thing in here
  const ac = new THREE.Group();
  ac.add(rbox([0.86, 0.27, 0.2], 0.05, toon(0xf1eff8), [0, 0, 0]));
  ac.add(box([0.7, 0.02, 0.02], toon(0x9a98b0), [0, -0.1, 0.095]));
  ac.add(box([0.012, 0.012, 0.004], glow(0x7dff9a, 2), [0.33, -0.05, 0.101], { ink: false }));
  place(ac, [2.15, 2.28, -2.88]);
  g.add(ac);
  tagHot(ac, { id: "ac", label: "AC", note: "21°C. It hasn't been off since May.", clickable: false });

  // ───── Left wall: corkboard, poster, neon ─────
  const board = new THREE.Group();
  board.add(box([0.03, 0.66, 0.9], toon(0x8a5f3c), [0, 0, 0]));
  const cork = canvasTex(256, 256, (c, w, h) => {
    const rr = rng(9);
    c.fillStyle = "#c79a64";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 2400; k++) {
      c.fillStyle = rr() < 0.5 ? "rgba(120,80,40,.35)" : "rgba(240,200,150,.3)";
      c.fillRect(rr() * w, rr() * h, 1 + rr() * 2, 1 + rr() * 2);
    }
  });
  const corkPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.6), new THREE.MeshToonMaterial({ map: cork, gradientMap: toon(0).gradientMap }));
  corkPlane.rotation.y = Math.PI / 2;
  corkPlane.position.x = 0.016;
  board.add(corkPlane);
  const PHOTOS = ["yosemite-landscape", "clinton-ball", "togo-cooking-girls-clors", "skating-santa-monica", "maldives-hanging-shel", "parisbaguette", "zion-trail"];
  const loader = new THREE.TextureLoader();
  PHOTOS.forEach((name, i) => {
    const pol = new THREE.Group();
    pol.add(box([0.003, 0.2, 0.165], toon(0xf6f3ea), [0, 0, 0]));
    const tex = loader.load(`/photos/${name}-800.webp`, (t) => {
      const img = t.image as HTMLImageElement;
      const a = img.width / img.height;
      if (a > 1) {
        t.repeat.set(1 / a, 1);
        t.offset.set((1 - 1 / a) / 2, 0);
      } else {
        t.repeat.set(1, a);
        t.offset.set(0, (1 - a) / 2);
      }
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    const ph = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.145), new THREE.MeshToonMaterial({ map: tex, gradientMap: toon(0).gradientMap }));
    ph.rotation.y = Math.PI / 2;
    ph.position.set(0.002, 0.02, 0);
    pol.add(ph);
    pol.add(sphere(0.008, toon([0xe24a3b, 0xffd23f, 0x2f6bff][i % 3]), [0.01, 0.085, 0]));
    const col = i % 4;
    const row = Math.floor(i / 4);
    pol.position.set(0.02 + i * 0.0005, 0.14 - row * 0.27 + (r() - 0.5) * 0.03, -0.3 + col * 0.2 + row * 0.1);
    pol.rotation.x = (r() - 0.5) * 0.25;
    board.add(pol);
  });
  place(board, [-2.985, 1.45, -2.05]);
  g.add(board);
  tagHot(board, { id: "board", label: "Corkboard", note: "Photos, mostly from 2023.", clickable: true });

  const poster = plane(0.44, 0.62, new THREE.MeshToonMaterial({ map: posterTex(), gradientMap: toon(0).gradientMap }), [-2.993, 1.5, -1.25], {
    rot: [0, Math.PI / 2, 0],
  });
  g.add(poster);
  tagHot(poster, { id: "poster", label: "Poster", note: "第六話: the robot is watching.", clickable: false });

  const neonMat = new THREE.MeshBasicMaterial({ map: neonTex(), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  neonMat.color.setScalar(1.15);
  const neon = plane(0.78, 0.29, neonMat, [-2.98, 2.18, -2.05], { rot: [0, Math.PI / 2, 0], ink: false, cast: false });
  g.add(neon);
  const neonLight = new THREE.PointLight(0xff4fa3, 1.1, 2.6, 1.6);
  neonLight.position.set(-2.7, 2.15, -2.05);
  g.add(neonLight);
  tagHot(neon, { id: "neon", label: "待機中", note: "\"On standby.\"", clickable: false });

  // ───── Right wall: manga shelf and two trophies ─────
  const shelf = new THREE.Group();
  shelf.add(box([0.24, 0.03, 0.9], pine, [0, 0, 0]));
  shelf.add(box([0.24, 0.03, 0.9], pine, [0, 0.3, 0]));
  const spineCols = [0xe24a3b, 0xf4f1fa, 0x2f6bff, 0xffd23f, 0x1f9d55, 0xff8cc6, 0x8b5cf6, 0x15141f, 0xf97316];
  for (let k = 0; k < 26; k++) {
    const h = 0.17 + (k % 4) * 0.012;
    shelf.add(box([0.17, h, 0.026], toon(spineCols[Math.floor(r() * spineCols.length)]), [-0.01, 0.015 + h / 2, -0.42 + k * 0.03]));
  }
  for (const z of [-0.2, 0.15]) {
    const tro = new THREE.Group();
    tro.add(box([0.06, 0.03, 0.06], toon(0x2b2b38), [0, 0.015, 0]));
    tro.add(cyl(0.008, 0.012, 0.05, toon(0xe8b84a), [0, 0.055, 0]));
    const cup = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.008, 0), new THREE.Vector2(0.03, 0.01), new THREE.Vector2(0.036, 0.05), new THREE.Vector2(0.034, 0.06)], 20), toon(0xffc93c, { side: THREE.DoubleSide }));
    cup.position.y = 0.08;
    tro.add(cup);
    tro.position.set(0, 0.315, z);
    shelf.add(tro);
  }
  place(shelf, [2.88, 1.35, -1.55]);
  g.add(shelf);
  tagHot(shelf, { id: "trophies", label: "Two trophies", note: "Coimbra, 2019. Both maze competitions: mapped and unmapped.", clickable: false });

  // a snake plant by the window
  const plant = new THREE.Group();
  plant.add(cyl(0.13, 0.1, 0.26, toon(P.pot), [0, 0.13, 0]));
  plant.add(cyl(0.12, 0.12, 0.01, toon(0x3a2418), [0, 0.255, 0]));
  for (let k = 0; k < 11; k++) {
    const h = 0.4 + r() * 0.5;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.035, h, 4), toon(k % 3 ? P.leaf : P.leafDark));
    leaf.scale.set(1, 1, 0.25);
    const a = r() * Math.PI * 2;
    const d = r() * 0.07;
    leaf.position.set(Math.cos(a) * d, 0.26 + h / 2, Math.sin(a) * d);
    leaf.rotation.set((r() - 0.5) * 0.35, a, (r() - 0.5) * 0.35);
    plant.add(leaf);
  }
  place(plant, [0.62, 0, -2.7]);
  g.add(plant);
  tagHot(plant, { id: "plant", label: "Snake plant", note: "The only thing in here that isn't plugged in.", clickable: false });

  // ───── Cables everywhere ─────
  const cableMat = toon(P.cable);
  const cable = (pts: [number, number, number][], rad = 0.008) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, pts.length * 12), rad, 6), cableMat);
    m.castShadow = true;
    m.layers.enable(INK);
    g.add(m);
  };
  cable([[-1.12, 0.78, -2.87], [-1.0, 0.7, -2.96], [-0.9, 0.2, -2.97], [-0.6, 0.01, -2.9], [0.0, 0.01, -2.92], [0.25, 0.22, -2.99]]);
  cable([[-1.15, 0.95, -2.95], [-1.4, 0.5, -2.98], [-1.6, 0.01, -2.85], [-2.2, 0.01, -2.6], [-2.6, 0.01, -2.0], [-2.9, 0.01, -1.4], [-2.98, 0.2, -1.0]], 0.01);
  cable([[-0.76, 0.73, -2.4], [-0.7, 0.72, -2.6], [-0.95, 0.72, -2.85]], 0.004);
  cable([[2.42, 0.62, -2.97], [2.3, 0.3, -2.99], [2.1, 0.01, -2.95], [1.4, 0.01, -2.97], [0.6, 0.01, -2.96], [0.27, 0.22, -2.99]]);
  cable([[1.62, 0.04, -2.35], [1.55, 0.01, -2.0], [1.4, 0.01, -1.8], [1.32, 0.08, -1.55]], 0.005);
  cable([[1.9, 0.05, -2.38], [2.0, 0.01, -2.55], [2.35, 0.2, -2.9], [2.42, 0.5, -2.96]], 0.006);
  cable([[-0.2, 0.01, -2.2], [0.3, 0.01, -1.9], [0.9, 0.01, -2.1], [1.4, 0.01, -2.5], [1.6, 0.04, -2.32]], 0.009);
  // the dog's charger
  cable([[2.0, 0.01, -1.4], [2.6, 0.01, -1.2], [2.97, 0.15, -1.1]], 0.007);

  // ───── Animation ─────
  return {
    group: g,
    tvMat,
    monitorMat,
    tvLight,
    carts,
    slot,
    consoleLed,
    phone,
    phoneGlow,
    lampOn(on) {
      if (on !== undefined) {
        lampIsOn = on;
        lamp.visible = on;
        (bulb.material as THREE.MeshBasicMaterial).color.set(on ? 0xfff0c8 : 0x5a5248).multiplyScalar(on ? 2.1 : 1);
      }
      return lampIsOn;
    },
    update(dt, t) {
      term.update(dt);
      monitorMat.uniforms.uTime.value = t;
      tvMat.uniforms.uTime.value = t;
      // curtains: folds plus a slow sway near the hem
      for (const c of curtains) {
        const pos = c.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        for (let i = 0; i < pos.count; i++) {
          const x = c.base[i * 3];
          const y = c.base[i * 3 + 1];
          const v = 1 - (y + c.h / 2) / c.h; // 0 at the rod, 1 at the hem
          const fold = Math.sin((x / c.w) * Math.PI * 7) * 0.035;
          const sway = Math.sin(t * 0.7 + c.phase + x * 3) * 0.04 * v * v;
          arr[i * 3 + 2] = fold + sway;
          arr[i * 3] = x + Math.sin(t * 0.5 + c.phase) * 0.015 * v * v;
        }
        pos.needsUpdate = true;
        c.mesh.geometry.computeVertexNormals();
      }
      // the neon flickers now and then
      const fl = Math.sin(t * 37) > 0.97 || (t % 11 > 10.6 && Math.sin(t * 90) > 0) ? 0.35 : 1;
      neonMat.opacity = fl;
      neonLight.intensity = 1.1 * fl;
      tvLed.visible = tvMat.uniforms.uOn.value < 0.5;
      blobs.forEach((b, k) => {
        b.position.y = 0.17 + Math.sin(t * (0.25 + k * 0.07) + k * 2) * 0.075;
        b.scale.setScalar(1 + Math.sin(t * 0.6 + k) * 0.25);
      });
      lavaLight.intensity = 1.3 + Math.sin(t * 0.4) * 0.15;
    },
  };
}
