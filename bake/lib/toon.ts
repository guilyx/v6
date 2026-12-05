import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Meshes on this layer get ink lines from the outline pass. */
export const INK = 1;

let grad: THREE.DataTexture | null = null;
/** Three flat tones per surface: shadow, mid, lit. That's the cel look. */
export function gradientMap(): THREE.DataTexture {
  if (!grad) {
    grad = new THREE.DataTexture(new Uint8Array([46, 128, 255]), 3, 1, THREE.RedFormat);
    grad.minFilter = THREE.NearestFilter;
    grad.magFilter = THREE.NearestFilter;
    grad.generateMipmaps = false;
    grad.needsUpdate = true;
  }
  return grad;
}

const cache = new Map<string, THREE.MeshToonMaterial>();
export function toon(color: THREE.ColorRepresentation, opts: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
  const key = opts.map || opts.emissiveMap || opts.transparent || opts.side ? "" : `${new THREE.Color(color).getHexString()}|${JSON.stringify(opts)}`;
  if (key && cache.has(key)) return cache.get(key)!;
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opts });
  if (key) cache.set(key, m);
  return m;
}

/** An unlit material that blooms: screens, LEDs, neon. */
export function glow(color: THREE.ColorRepresentation, strength = 1.6, opts: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });
  m.color.multiplyScalar(strength);
  return m;
}

type V3 = [number, number, number];

export interface MeshOpts {
  ink?: boolean;
  cast?: boolean;
  receive?: boolean;
  rot?: V3;
}

export function place<T extends THREE.Object3D>(o: T, pos: V3, opts: MeshOpts = {}): T {
  o.position.set(...pos);
  if (opts.rot) o.rotation.set(...opts.rot);
  if (opts.ink !== false) o.traverse((c) => c.layers.enable(INK));
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = opts.cast ?? true;
      c.receiveShadow = opts.receive ?? true;
    }
  });
  return o;
}

export function box(size: V3, mat: THREE.Material, pos: V3 = [0, 0, 0], opts: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.BoxGeometry(...size), mat), pos, opts);
}

export function rbox(size: V3, r: number, mat: THREE.Material, pos: V3 = [0, 0, 0], opts: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new RoundedBoxGeometry(size[0], size[1], size[2], 3, r), mat), pos, opts);
}

export function cyl(rt: number, rb: number, h: number, mat: THREE.Material, pos: V3 = [0, 0, 0], opts: MeshOpts & { seg?: number } = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, opts.seg ?? 24), mat), pos, opts);
}

export function sphere(r: number, mat: THREE.Material, pos: V3 = [0, 0, 0], opts: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat), pos, opts);
}

export function plane(w: number, h: number, mat: THREE.Material, pos: V3 = [0, 0, 0], opts: MeshOpts = {}): THREE.Mesh {
  return place(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), pos, opts);
}

/** A canvas you draw on once (or now and then) and use as a texture. */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Small deterministic random, so the room is the same on every visit. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PIXEL = '"DotGothic16", ui-monospace, monospace';
export const MINCHO = '"Shippori Mincho B1", serif';
export const KUFI = '"Reem Kufi", sans-serif';

/** Hotspot registry entry: what the cursor says, and what a click does. */
export interface Hot {
  id: string;
  sub?: string;
  label: string;
  note?: string;
  clickable: boolean;
  /** Called with true on hover, false on leave. */
  hover?: (on: boolean) => void;
}

export function tagHot(o: THREE.Object3D, hot: Hot): void {
  o.traverse((c) => {
    c.userData.hot = hot;
  });
}
