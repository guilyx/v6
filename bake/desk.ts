import * as THREE from "three";
import { buildDog } from "./lib/dog";
import { CARTS, crtMaterial, neonTex, posterTex } from "./lib/screens";
import { INK, PIXEL, box, canvasTex, cyl, glow, place, plane, rbox, rng, sphere, toon } from "./lib/toon";

// The hero: a desk under a window at 3 a.m., seen head-on from the chair. Rendered once, at build time.
// Everything that moves on the page (the swarm, the CRT, the clock, the robot's eye) is drawn over the
// image in the browser; this file only has to say where those things are.

export interface Desk {
  group: THREE.Group;
  /** Handles the film animates. */
  parts: {
    screen: THREE.Mesh;
    tvLight: THREE.PointLight;
    lamp: THREE.SpotLight;
    warm: THREE.PointLight;
    bulb: THREE.Mesh;
    dog: ReturnType<typeof buildDog>;
    consoleDisplay: THREE.Mesh;
  };
  /** Points the page needs, in world space. */
  marks: Record<string, THREE.Vector3[]>;
}

const C = {
  wall: 0x7f8584,
  wallShade: 0x666b6b,
  trim: 0xa8a69e,
  desk: 0x5b3b29,
  deskEdge: 0x442b1e,
  curtain: 0x6d5d4f,
  tvBody: 0x24252e,
  console: 0x2e2f39,
  lamp: 0xa8432f,
  pot: 0x7e4a33,
  leaf: 0x3f6b52,
  leafDark: 0x22433a,
  mug: 0xe2d6c6,
  paper: 0xf6eedc,
  cable: 0x18161f,
};

export function buildDesk(): Desk {
  const g = new THREE.Group();
  const r = rng(6);
  const marks: Record<string, THREE.Vector3[]> = {};

  // ── Wall with a window: opening x -1.35..1.35, y 0.95..2.38, at z = -2 ──
  const wall = toon(C.wall);
  const T = 0.12;
  g.add(box([2.0, 3.2, T], wall, [-2.35, 1.4, -2.06]));
  g.add(box([2.0, 3.2, T], wall, [2.35, 1.4, -2.06]));
  g.add(box([2.7, 0.95, T], toon(C.wallShade), [0, 0.475, -2.06]));
  g.add(box([2.7, 0.7, T], wall, [0, 2.73, -2.06]));
  const trim = toon(C.trim);
  // frame, sill, the middle bar and the transom
  g.add(box([2.86, 0.07, 0.3], trim, [0, 0.93, -1.93]));
  g.add(box([2.8, 0.08, 0.16], trim, [0, 2.4, -2.0]));
  g.add(box([0.08, 1.5, 0.16], trim, [-1.38, 1.66, -2.0]));
  g.add(box([0.08, 1.5, 0.16], trim, [1.38, 1.66, -2.0]));
  g.add(box([0.06, 1.46, 0.1], trim, [0, 1.66, -2.0]));
  g.add(box([2.7, 0.05, 0.1], trim, [0, 2.02, -2.0]));
  // a latch on the middle bar
  g.add(box([0.03, 0.1, 0.03], toon(0xd8a850), [0, 1.55, -1.94]));
  marks.window = [new THREE.Vector3(-1.34, 2.36, -2.0), new THREE.Vector3(1.34, 0.97, -2.0)];

  // curtains, gathered at both sides
  const curtainMat = new THREE.MeshToonMaterial({ color: C.curtain, gradientMap: toon(0).gradientMap, side: THREE.DoubleSide });
  for (const [x, w] of [
    [-1.52, 0.36],
    [1.52, 0.36],
  ]) {
    const geo = new THREE.PlaneGeometry(w, 2.4, 24, 4);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / w) * Math.PI * 6) * 0.04);
    geo.computeVertexNormals();
    const m = place(new THREE.Mesh(geo, curtainMat), [x, 1.55, -1.86]);
    g.add(m);
  }
  g.add(cyl(0.014, 0.014, 4.2, toon(0x6e4630), [0, 2.62, -1.86], { rot: [0, 0, Math.PI / 2] }));

  // ── Left wall: neon. Right wall: the title-card poster ──
  const neonMat = new THREE.MeshBasicMaterial({ map: neonTex(), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  neonMat.color.setScalar(1.25);
  // the neon hangs in the window, on two chains from the frame
  const neon = plane(0.56, 0.21, neonMat, [-0.72, 2.16, -1.95], { ink: false, cast: false });
  neon.userData.neon = true;
  g.add(neon);
  for (const x of [-0.95, -0.49]) g.add(cyl(0.003, 0.003, 0.17, toon(0x9a9aa8), [x, 2.3, -1.95]));
  const neonLight = new THREE.PointLight(0xff4fa3, 1.4, 2.0, 1.4);
  neonLight.position.set(-0.72, 2.1, -1.7);
  g.add(neonLight);
  marks.neon = [new THREE.Vector3(-1.0, 2.265, -1.95), new THREE.Vector3(-0.44, 2.055, -1.95)];

  const poster = plane(0.46, 0.65, new THREE.MeshToonMaterial({ map: posterTex(), gradientMap: toon(0).gradientMap }), [1.84, 1.62, -1.99]);
  poster.rotation.z = 0.02;
  g.add(poster);

  // ── The desk ──
  const desk = toon(C.desk);
  g.add(box([4.8, 0.05, 1.05], desk, [0, 0.715, -1.42]));
  g.add(box([4.8, 0.03, 0.02], toon(C.deskEdge), [0, 0.705, -0.895]));

  // ── CRT on the console ──
  const con = new THREE.Group();
  con.add(rbox([0.5, 0.1, 0.36], 0.015, toon(C.console), [0, 0.05, 0]));
  con.add(box([0.22, 0.015, 0.06], toon(0x15151c), [-0.06, 0.1, -0.05]));
  const consoleDisplay = box([0.14, 0.04, 0.005], glow(0x0b1a16, 1), [0.13, 0.055, 0.181], { ink: false });
  con.add(consoleDisplay);
  for (let k = 0; k < 4; k++) con.add(box([0.03, 0.012, 0.01], toon(0x5a5c6b), [-0.18 + k * 0.045, 0.03, 0.18]));
  con.add(box([0.01, 0.01, 0.004], glow(0xff3b30, 2.4), [-0.21, 0.065, 0.182], { ink: false }));
  place(con, [0, 0.74, -1.5]);
  g.add(con);
  marks.clock = [new THREE.Vector3(0.06, 0.815, -1.318), new THREE.Vector3(0.2, 0.775, -1.318)];

  const tv = new THREE.Group();
  const tvBody = toon(C.tvBody);
  tv.add(rbox([0.56, 0.46, 0.06], 0.025, tvBody, [0, 0.23, 0.2]));
  tv.add(rbox([0.5, 0.42, 0.34], 0.04, tvBody, [0, 0.22, 0.0]));
  tv.add(rbox([0.34, 0.28, 0.14], 0.04, toon(0x1c1d24), [0, 0.21, -0.2]));
  // buttons and a grille under the screen
  for (let k = 0; k < 9; k++) tv.add(box([0.004, 0.03, 0.004], toon(0x111118), [-0.22 + k * 0.012, 0.04, 0.232]));
  for (let k = 0; k < 3; k++) tv.add(cyl(0.01, 0.01, 0.01, toon(0x55576a), [0.14 + k * 0.035, 0.04, 0.232], { rot: [Math.PI / 2, 0, 0] }));
  const brand = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.025),
    new THREE.MeshBasicMaterial({
      transparent: true,
      toneMapped: false,
      map: canvasTex(256, 40, (c) => {
        c.fillStyle = "#c9c3b4";
        c.font = `26px ${PIXEL}`;
        c.textBaseline = "middle";
        c.fillText("ELJ-06", 4, 21);
      }),
    }),
  );
  brand.position.set(-0.17, 0.43, 0.2305);
  tv.add(brand);
  // the screen is drawn by the page; here it's a dark glass
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.315), crtMaterial(null, { offTint: 0x0d1030 }));
  screen.position.set(0, 0.245, 0.2315);
  tv.add(screen);
  place(tv, [0, 0.84, -1.52]);
  g.add(tv);
  marks.screen = [
    new THREE.Vector3(-0.21, 0.84 + 0.245 + 0.1575, -1.52 + 0.2315),
    new THREE.Vector3(0.21, 0.84 + 0.245 - 0.1575, -1.52 + 0.2315),
  ];
  const tvLight = new THREE.PointLight(0x5fd8ff, 1.4, 1.8, 1.5);
  tvLight.position.set(0, 1.08, -1.05);
  g.add(tvLight);

  // controller in front of it
  const pad = new THREE.Group();
  pad.add(rbox([0.16, 0.024, 0.07], 0.012, toon(0xbdbccb)));
  pad.add(box([0.03, 0.006, 0.008], toon(0x2b2b38), [-0.045, 0.014, 0]));
  pad.add(box([0.008, 0.006, 0.03], toon(0x2b2b38), [-0.045, 0.014, 0]));
  pad.add(cyl(0.008, 0.008, 0.006, toon(0xe24a3b), [0.04, 0.014, 0.008]));
  pad.add(cyl(0.008, 0.008, 0.006, toon(0x2f6bff), [0.06, 0.014, -0.008]));
  place(pad, [0.12, 0.752, -1.06], { rot: [0, -0.18, 0] });
  g.add(pad);

  // ── Left: lamp, plant, pens, a notebook, the mug ──
  const lampGroup = new THREE.Group();
  const lampMat = toon(C.lamp);
  lampGroup.add(cyl(0.08, 0.09, 0.025, lampMat, [0, 0.012, 0], { seg: 28 }));
  const arm = new THREE.Group();
  arm.position.y = 0.02;
  arm.rotation.z = 0.18;
  arm.add(cyl(0.008, 0.008, 0.42, toon(0x6e4630), [0, 0.21, 0]));
  lampGroup.add(arm);
  const head = new THREE.Group();
  head.position.y = 0.42;
  head.rotation.z = -0.95;
  head.add(cyl(0.04, 0.11, 0.15, lampMat, [0, -0.05, 0], { seg: 28 }));
  const bulb = sphere(0.035, glow(0xfff0c8, 1.35), [0, -0.11, 0], { ink: false });
  head.add(bulb);
  arm.add(head);
  place(lampGroup, [-0.72, 0.74, -1.62]);
  g.add(lampGroup);
  lampGroup.updateMatrixWorld(true);
  marks.bulb = [bulb.getWorldPosition(new THREE.Vector3())];
  const lamp = new THREE.SpotLight(0xffb066, 2.3, 2.4, 0.95, 0.5, 1.3);
  lamp.position.copy(marks.bulb[0]).add(new THREE.Vector3(0.02, -0.02, 0));
  lamp.target.position.set(-0.45, 0.74, -1.15);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0006;
  g.add(lamp, lamp.target);
  const warm = new THREE.PointLight(0xffa860, 0.9, 2.6, 1.3);
  warm.position.copy(marks.bulb[0]).add(new THREE.Vector3(0, 0.12, -0.15));
  g.add(warm);

  // a big leafy plant, flat-shaded leaves
  const plant = new THREE.Group();
  plant.add(cyl(0.2, 0.15, 0.3, toon(C.pot), [0, 0.15, 0], { seg: 28 }));
  plant.add(cyl(0.21, 0.21, 0.03, toon(0xa8552f), [0, 0.3, 0], { seg: 28 }));
  plant.add(cyl(0.18, 0.18, 0.01, toon(0x3a2418), [0, 0.305, 0]));
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.bezierCurveTo(0.09, 0.06, 0.1, 0.2, 0, 0.3);
  leafShape.bezierCurveTo(-0.1, 0.2, -0.09, 0.06, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 10);
  for (let k = 0; k < 26; k++) {
    const stem = new THREE.Group();
    const a = (k / 26) * Math.PI * 2 + r() * 0.4;
    const tilt = 0.25 + r() * 0.9;
    stem.position.set(Math.cos(a) * 0.05, 0.31, Math.sin(a) * 0.05);
    stem.rotation.set(0, -a + Math.PI / 2, 0);
    const len = 0.18 + r() * 0.3;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, len, 5), toon(C.leafDark));
    s.position.y = len / 2;
    const bend = new THREE.Group();
    bend.rotation.z = -tilt;
    bend.add(s);
    const leaf = new THREE.Mesh(leafGeo, toon(k % 3 ? C.leaf : C.leafDark, { side: THREE.DoubleSide }));
    const sc = 0.7 + r() * 0.6;
    leaf.scale.setScalar(sc);
    leaf.position.y = len;
    leaf.rotation.set(-0.6 + r() * 0.4, 0, -0.4 + r() * 0.8);
    bend.add(leaf);
    stem.add(bend);
    plant.add(stem);
  }
  place(plant, [-1.32, 0.74, -1.62]);
  g.add(plant);

  // pen cup
  const cup = new THREE.Group();
  cup.add(cyl(0.045, 0.045, 0.11, toon(0x3c6e8f), [0, 0.055, 0]));
  for (let k = 0; k < 4; k++) cup.add(cyl(0.005, 0.005, 0.2, toon([0xffd23f, 0xe24a3b, 0x2b2b38, 0x2f6bff][k]), [Math.cos(k * 1.7) * 0.02, 0.13, Math.sin(k * 1.7) * 0.02], { rot: [(k - 1.5) * 0.12, 0, (k - 1.5) * 0.1] }));
  place(cup, [-1.0, 0.74, -1.22]);
  g.add(cup);

  // an open notebook with handwriting
  const book = new THREE.Group();
  const pageTex = canvasTex(512, 360, (c, w, h) => {
    c.fillStyle = "#e4d8bf";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(60,90,160,.25)";
    for (let y = 40; y < h; y += 26) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
    c.fillStyle = "rgba(0,0,0,.12)";
    c.fillRect(w / 2 - 2, 0, 4, h);
    c.fillStyle = "#26305e";
    c.font = `20px ${PIXEL}`;
    ["swarm07: link flap", "agent → propose", "rule → approve", "", "λ2 > 0.6 ok"].forEach((l, i) => c.fillText(l, 18, 62 + i * 26));
    ["todo", "- v6", "- reply to mail", "- sleep?"].forEach((l, i) => c.fillText(l, w / 2 + 18, 62 + i * 26));
  });
  book.add(box([0.34, 0.012, 0.24], toon(0x2a2f5a), [0, 0.006, 0]));
  const pages = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.225), new THREE.MeshToonMaterial({ map: pageTex, gradientMap: toon(0).gradientMap }));
  pages.rotation.x = -Math.PI / 2;
  pages.position.y = 0.0135;
  book.add(pages);
  book.add(cyl(0.005, 0.005, 0.15, toon(0x111122), [0.06, 0.02, 0.03], { rot: [Math.PI / 2, 0, 0.9] }));
  place(book, [-0.58, 0.74, -1.12], { rot: [0, 0.12, 0] });
  g.add(book);

  const mug = new THREE.Group();
  mug.add(cyl(0.05, 0.045, 0.11, toon(C.mug), [0, 0.055, 0]));
  mug.add(cyl(0.043, 0.043, 0.005, toon(0x3a2418), [0, 0.1, 0]));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 16), toon(C.mug));
  handle.position.set(-0.055, 0.058, 0);
  mug.add(handle);
  place(mug, [-0.27, 0.74, -1.2]);
  g.add(mug);
  marks.mug = [new THREE.Vector3(-0.27, 0.86, -1.2)];

  // ── Right: a stack of cartridges, the phone, Unit 6, sticky notes ──
  const stack = new THREE.Group();
  const order = [0, 1, 4, 3, 6, 5, 7, 2];
  order.forEach((ci, k) => {
    const c = CARTS[ci];
    const w = 0.26 + (k % 3) * 0.015;
    const spine = canvasTex(512, 64, (cx, cw, ch) => {
      cx.fillStyle = c.color;
      cx.fillRect(0, 0, cw, ch);
      cx.fillStyle = "rgba(0,0,0,.25)";
      cx.fillRect(0, ch - 10, cw, 10);
      cx.fillStyle = "#0b0b12";
      cx.fillRect(0, 0, 70, ch);
      cx.fillStyle = "#ffe27a";
      cx.font = `30px ${PIXEL}`;
      cx.textBaseline = "middle";
      cx.fillText("▶", 20, ch / 2);
      cx.fillStyle = "#fff";
      cx.font = `38px ${PIXEL}`;
      cx.fillText(c.title.toUpperCase(), 92, ch / 2 + 1);
      cx.fillStyle = "rgba(255,255,255,.7)";
      cx.font = `24px ${PIXEL}`;
      cx.textAlign = "right";
      cx.fillText(c.year, cw - 16, ch / 2);
    });
    const side = toon(0x2a2b35);
    const front = new THREE.MeshToonMaterial({ map: spine, gradientMap: toon(0).gradientMap });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.15), [side, side, toon(0x31323d), side, front, side]);
    m.position.set((r() - 0.5) * 0.03, 0.0225 + k * 0.046, 0);
    m.rotation.y = (r() - 0.5) * 0.12;
    stack.add(m);
  });
  place(stack, [0.62, 0.74, -1.6]);
  g.add(stack);

  const phone = new THREE.Group();
  phone.add(rbox([0.078, 0.009, 0.16], 0.006, new THREE.MeshStandardMaterial({ color: 0x0c0c12, roughness: 0.25, metalness: 0.4 })));
  phone.add(rbox([0.026, 0.003, 0.03], 0.004, toon(0x2a2a36), [-0.018, 0.005, -0.05]));
  place(phone, [0.5, 0.745, -1.12], { rot: [0, 0.4, 0] });
  g.add(phone);

  const notes = [
    ["fix uav-12", "#ffe27a", 1.02, -1.06, 0.2],
    ["call mom", "#ff9ec7", 1.16, -1.16, -0.15],
  ] as const;
  for (const [txt, col, x, z, rot] of notes) {
    const tex = canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = col;
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#1d1d3a";
      c.font = `22px ${PIXEL}`;
      c.fillText(txt, 10, 50);
    });
    const n = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.075), new THREE.MeshToonMaterial({ map: tex, gradientMap: toon(0).gradientMap }));
    n.rotation.set(-Math.PI / 2, 0, rot);
    n.position.set(x, 0.7425, z);
    g.add(n);
  }

  // Unit 6, desk-sized, lying on its pad and looking at you
  const dog = buildDog();
  dog.group.scale.setScalar(0.62);
  dog.group.position.set(1.0, 0.74, -1.42);
  dog.group.rotation.y = -Math.PI / 2 - 0.35;
  g.add(dog.group);
  dog.update(0.016, 0, new THREE.Vector3(0, 1.12, 0.35));
  for (let i = 0; i < 60; i++) dog.update(0.05, i * 0.05, new THREE.Vector3(0, 1.12, 0.35));
  dog.group.updateMatrixWorld(true);
  marks.eye = [dog.head.localToWorld(new THREE.Vector3(0.144, 0.054, 0))];
  marks.visor = [dog.head.localToWorld(new THREE.Vector3(0.143, 0.077, 0.056)), dog.head.localToWorld(new THREE.Vector3(0.143, 0.027, -0.056))];

  // cables, because it's that kind of desk
  const cableMat = toon(C.cable);
  const cable = (pts: [number, number, number][], rad = 0.006) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, rad, 6), cableMat);
    m.castShadow = true;
    m.layers.enable(INK);
    g.add(m);
  };
  cable([[0.06, 0.75, -1.08], [0.0, 0.745, -1.2], [-0.12, 0.745, -1.3], [-0.2, 0.76, -1.36]], 0.004);
  cable([[0.0, 1.0, -1.72], [0.3, 0.75, -1.85], [0.9, 0.745, -1.8], [1.4, 0.745, -1.9], [1.7, 0.6, -1.98]], 0.007);
  cable([[-0.72, 0.75, -1.68], [-0.9, 0.745, -1.85], [-1.6, 0.745, -1.9], [-1.8, 0.5, -1.98]], 0.006);

  return { group: g, marks, parts: { screen, tvLight, lamp, warm, bulb, dog, consoleDisplay } };
}
