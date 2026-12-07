import "./fonts.css";
import * as THREE from "three";
import { OVERVIEW, type View } from "../src/scene/cameras";
import { buildDesk } from "../src/scene/desk";
import { buildDisplays } from "../src/scene/displays";
import { buildPost } from "../src/scene/post";
import { buildOutside } from "../src/scene/sky";
import { buildSwarm } from "../src/scene/swarm";
import { lightRoom } from "../src/scene/light";
import { KUFI, MINCHO, PIXEL } from "../src/scene/toon";

// Renders the first paint: the desk from the two overview cameras, as the live page will show it before
// anything moves. scripts/bake.mjs opens this page and calls window.__bake().

async function bake() {
  await Promise.all([
    document.fonts.load(`16px ${PIXEL}`, "ABCabc0123 ▶★λ→●○"),
    document.fonts.load(`800 40px ${MINCHO}`, "第六話ロボットは見ている待機中EPISODE06眼科夢Transmissions"),
    document.fonts.load(`700 40px ${KUFI}`, "مفتوح عين"),
  ]);
  const scene = new THREE.Scene();
  lightRoom(scene, 2048);
  const outside = buildOutside();
  outside.update(12.3, 3.1);
  scene.add(outside.group);
  const displays = buildDisplays();
  displays.crtCover(0);
  displays.monitorIdle(0);
  displays.phoneIdle(0);
  displays.voiceDraw(0, false);
  displays.clockText("03:14");
  const desk = buildDesk(displays);
  scene.add(desk.group);
  const swarm = buildSwarm();
  for (let i = 0; i < 240; i++) swarm.flock(1 / 30, i / 30);
  scene.add(swarm.points);

  const shot = (v: View, W: number, H: number) => {
    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const camera = new THREE.PerspectiveCamera(v.fov, W / H, 0.02, 1500);
    camera.position.set(...v.pos);
    camera.lookAt(...v.target);
    swarm.setScale(v.fov, H);
    const post = buildPost(renderer, scene, camera, W, H, 1, 8);
    post.grade.uniforms.uFade.value = 1;
    post.grade.uniforms.uGlitch.value = 0;
    post.composer.render(0);
    const url = renderer.domElement.toDataURL("image/png");
    renderer.dispose();
    return url;
  };
  return { wide: shot(OVERVIEW.wide, 2560, 1440), tall: shot(OVERVIEW.tall, 1080, 2340) };
}

(window as unknown as { __bake: typeof bake }).__bake = bake;
