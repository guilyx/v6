import "../src/styles.css";
import * as THREE from "three";
import { buildDesk } from "./desk";
import { buildPost } from "./lib/post";
import { buildOutside } from "./lib/sky";
import { MINCHO, PIXEL } from "./lib/toon";

// Renders the hero once. scripts/bake.mjs opens this page and calls window.__bake().

const W = 2560;
const H = 1440;

async function bake() {
  await Promise.all([
    document.fonts.load(`16px ${PIXEL}`, "ABCabc0123 ▶★λ→"),
    document.fonts.load(`800 40px ${MINCHO}`, "第六話ロボットは見ている待機中EPISODE06"),
  ]);
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, W / H, 0.05, 1500);
  camera.position.set(0, 1.14, 0.5);
  camera.lookAt(0, 1.14 + Math.tan(0.08) * 2.5, -2);

  scene.add(new THREE.HemisphereLight(0x6d62c0, 0x2a1830, 0.95));
  const moon = new THREE.DirectionalLight(0xb4c0ff, 1.6);
  moon.position.set(1.2, 4.2, -6.5);
  moon.target.position.set(0, 0.7, -1.2);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.0006;
  Object.assign(moon.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 16 });
  scene.add(moon, moon.target);

  const outside = buildOutside();
  outside.update(12.3);
  scene.add(outside.group);
  const desk = buildDesk();
  scene.add(desk.group);

  // full picture
  const post = buildPost(renderer, scene, camera, W, H, 1, 8);
  post.grade.uniforms.uFade.value = 1;
  post.grade.uniforms.uGlitch.value = 0;
  post.composer.render(0);
  const full = renderer.domElement.toDataURL("image/png");

  // mask: white where you see outside, black where you see the room
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const swap = new Map<THREE.Object3D, THREE.Material | THREE.Material[]>();
  desk.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    swap.set(m, m.material);
    if (m.userData.neon) {
      const src = m.material as THREE.MeshBasicMaterial;
      m.material = new THREE.MeshBasicMaterial({ color: 0x000000, map: src.map, transparent: true });
    } else m.material = black;
  });
  outside.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if ((o as THREE.Points).isPoints) o.visible = false;
    else if (m.isMesh) {
      swap.set(m, m.material);
      m.material = white;
    }
  });
  const maskR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  maskR.setPixelRatio(1);
  maskR.setSize(W, H);
  maskR.setClearColor(0xffffff);
  maskR.render(scene, camera);
  const mask = maskR.domElement.toDataURL("image/png");
  swap.forEach((mat, m) => ((m as THREE.Mesh).material = mat));

  // where things are, in image pixels
  const px = (v: THREE.Vector3) => {
    const p = v.clone().project(camera);
    return [Math.round(((p.x + 1) / 2) * W * 10) / 10, Math.round(((1 - p.y) / 2) * H * 10) / 10];
  };
  const marks: Record<string, number[][]> = {};
  for (const [k, vs] of Object.entries(desk.marks)) marks[k] = vs.map(px);
  return { full, mask, marks, size: [W, H] };
}

(window as unknown as { __bake: typeof bake }).__bake = bake;
