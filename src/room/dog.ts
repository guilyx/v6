import * as THREE from "three";
import { box, cyl, glow, place, rbox, sphere, toon } from "./toon";

// Unit 6. A quadruped made of rounded boxes, lying on its charging pad in standby. Two-link legs solved
// with the law of cosines, knees pointing back. The head follows whatever it's told to look at, which is
// usually your cursor.

const L1 = 0.17;
const L2 = 0.17;
const HIP_X = 0.17;
const HIP_Z = 0.092;
const HIP_DY = -0.035;

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  front: boolean;
}

export interface Dog {
  group: THREE.Group;
  head: THREE.Object3D;
  update(dt: number, t: number, look: THREE.Vector3): void;
  setAwake(on: boolean): void;
  awake(): boolean;
}

export function buildDog(): Dog {
  const white = toon(0xebe8f4);
  const dark = toon(0x363a4c);
  const mid = toon(0x8d93ad);
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: 0.15, metalness: 0.4 });
  const eyeRed = glow(0xff2a1f, 2.6);
  const eyeCyan = glow(0x6ff3ff, 2.4);

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  // torso, with dark side panels and a hump for the sensors
  body.add(rbox([0.46, 0.13, 0.2], 0.035, white));
  body.add(box([0.36, 0.06, 0.006], dark, [0, -0.01, 0.102]));
  body.add(box([0.36, 0.06, 0.006], dark, [0, -0.01, -0.102]));
  body.add(rbox([0.16, 0.035, 0.12], 0.012, mid, [-0.04, 0.075, 0]));
  body.add(box([0.05, 0.012, 0.012], glow(0xff2a1f, 1.8), [-0.04, 0.095, 0], { ink: false }));
  body.add(box([0.012, 0.03, 0.14], dark, [0.235, 0, 0]));
  // a number on its flank
  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, 0.035),
    new THREE.MeshBasicMaterial({ map: numberTex(), transparent: true, toneMapped: false }),
  );
  decal.position.set(0.1, 0.035, 0.1011);
  body.add(decal);

  // head on a neck
  const neck = new THREE.Group();
  neck.position.set(0.215, 0.07, 0);
  body.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  head.add(place(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.05, 12), dark), [0, 0.01, 0]));
  head.add(rbox([0.15, 0.09, 0.13], 0.028, white, [0.06, 0.05, 0]));
  head.add(rbox([0.03, 0.05, 0.112], 0.012, visorMat, [0.128, 0.052, 0]));
  // fins, so it reads as a head and not a box
  head.add(box([0.06, 0.035, 0.008], mid, [0.03, 0.105, 0.045], { rot: [0, 0, -0.35] }));
  head.add(box([0.06, 0.035, 0.008], mid, [0.03, 0.105, -0.045], { rot: [0, 0, -0.35] }));
  const eye = sphere(0.011, eyeRed, [0.144, 0.054, 0], { ink: false });
  head.add(eye);
  const eyeLight = new THREE.PointLight(0xff2a1f, 0.06, 0.6, 2);
  eyeLight.position.set(0.2, 0.05, 0);
  head.add(eyeLight);

  // legs
  const legs: Leg[] = [];
  for (const front of [true, false])
    for (const side of [1, -1]) {
      const hip = new THREE.Group();
      hip.position.set(front ? HIP_X : -HIP_X, HIP_DY, side * HIP_Z);
      body.add(hip);
      hip.add(sphere(0.035, dark));
      hip.add(rbox([0.05, L1 + 0.02, 0.05], 0.018, white, [0, -L1 / 2, side * 0.012]));
      const knee = new THREE.Group();
      knee.position.set(0, -L1, side * 0.012);
      hip.add(knee);
      knee.add(sphere(0.026, dark));
      knee.add(rbox([0.036, L2, 0.038], 0.014, mid, [0, -L2 / 2, 0]));
      knee.add(sphere(0.026, dark, [0, -L2, 0]));
      legs.push({ hip, knee, front });
    }

  // the charging pad it lies on
  const pad = new THREE.Group();
  pad.add(cyl(0.34, 0.36, 0.018, toon(0x23263a), [0, 0.009, 0], { seg: 40 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.006, 8, 64), glow(0x6ff3ff, 1.4));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.019;
  pad.add(ring);
  group.add(pad);

  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });

  let stand = 0; // 0 lying, 1 standing
  let want = 0;
  let yaw = 0;
  let pitch = 0;
  const tmp = new THREE.Vector3();
  const inv = new THREE.Matrix4();

  function solve(leg: Leg, fx: number, fy: number): void {
    const L = THREE.MathUtils.clamp(Math.hypot(fx, fy), Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.001);
    const a = Math.atan2(fx, -fy);
    const b = Math.acos(THREE.MathUtils.clamp((L1 * L1 + L * L - L2 * L2) / (2 * L1 * L), -1, 1));
    const t1 = a - b;
    const kx = L1 * Math.sin(t1);
    const ky = -L1 * Math.cos(t1);
    const ts = Math.atan2(fx - kx, -(fy - ky));
    leg.hip.rotation.z = t1;
    leg.knee.rotation.z = ts - t1;
  }

  return {
    group,
    head,
    awake: () => want > 0.5,
    setAwake(on) {
      want = on ? 1 : 0;
      eye.material = on ? eyeCyan : eyeRed;
      eyeLight.color.set(on ? 0x6ff3ff : 0xff2a1f);
      (ring.material as THREE.MeshBasicMaterial).color.set(on ? 0xff4fa3 : 0x6ff3ff).multiplyScalar(1.4);
    },
    update(dt, t, look) {
      stand += (want - stand) * Math.min(1, dt * 2.6);
      const e = stand * stand * (3 - 2 * stand);
      const breathe = Math.sin(t * 1.7) * 0.0035;
      const hipH = THREE.MathUtils.lerp(0.072, 0.3, e) + breathe;
      body.position.y = hipH - HIP_DY;
      // lying, the front paws reach forward; standing, they're under the hips
      body.rotation.z = (1 - e) * 0.02 + e * Math.sin(t * 0.8) * 0.01;
      for (const leg of legs) {
        const fx = leg.front ? THREE.MathUtils.lerp(0.13, 0.01, e) : THREE.MathUtils.lerp(-0.1, -0.01, e);
        solve(leg, fx, -hipH);
      }
      // look at the target, within what a neck allows
      group.updateMatrixWorld();
      inv.copy(group.matrixWorld).invert();
      tmp.copy(look).applyMatrix4(inv);
      const nx = tmp.x - 0.215;
      const ny = tmp.y - (body.position.y + 0.07);
      const nz = tmp.z;
      const ty = THREE.MathUtils.clamp(Math.atan2(-nz, nx), -1.1, 1.1);
      const tp = THREE.MathUtils.clamp(Math.atan2(ny, Math.hypot(nx, nz)), -0.45, 0.6);
      yaw += (ty - yaw) * Math.min(1, dt * 5);
      pitch += (tp - pitch) * Math.min(1, dt * 5);
      head.rotation.set(0, yaw, pitch, "YZX");
      eyeLight.intensity = 0.05 + 0.02 * Math.sin(t * 6);
    },
  };
}

function numberTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#363a4c";
  g.font = '800 46px "Shippori Mincho B1", serif';
  g.textBaseline = "middle";
  g.fillText("06", 8, 34);
  g.fillStyle = "#ff3b30";
  g.fillRect(84, 22, 30, 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
