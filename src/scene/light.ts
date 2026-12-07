import * as THREE from "three";

// The room's light, shared by the baked picture and the live desk: a cold, rain-filtered light through the window
// and a teal ambient. The warm light comes from the lamp, the neon and the screens (desk.ts).
export function lightRoom(scene: THREE.Scene, shadowSize: number): THREE.DirectionalLight {
  scene.add(new THREE.HemisphereLight(0x3c6470, 0x140e0c, 0.75));
  const win = new THREE.DirectionalLight(0x9fc4d0, 1.15);
  win.position.set(1.2, 4.2, -6.5);
  win.target.position.set(0, 0.7, -1.2);
  win.castShadow = true;
  win.shadow.mapSize.set(shadowSize, shadowSize);
  win.shadow.bias = -0.0006;
  Object.assign(win.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 16 });
  scene.add(win, win.target);
  return win;
}
