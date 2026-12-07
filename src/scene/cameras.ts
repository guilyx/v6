import * as THREE from "three";

// Where the camera sits when you're looking at the whole desk. There are two: a wide one for screens
// wider than tall, and a tall one for phones held upright. The build bakes a picture from each (the first
// paint, before WebGL is up), and the live camera matches it exactly, so the swap is invisible. The tall one
// is made for the narrowest phones; on anything wider, the picture's top and bottom are cropped instead.

export interface View {
  pos: [number, number, number];
  target: [number, number, number];
  /** Vertical field of view, degrees. */
  fov: number;
  /** The baked picture's aspect. */
  aspect: number;
}

export const OVERVIEW: { wide: View; tall: View } = {
  wide: { pos: [0, 1.2, 0.95], target: [0, 1.15, -2], fov: 44, aspect: 16 / 9 },
  tall: { pos: [0.26, 1.45, 1.8], target: [0.26, 1.1, -1.6], fov: 88, aspect: 9 / 19.5 },
};

/** The media query that picks the tall picture; the page and the camera use the same one. */
export const TALL = "(max-aspect-ratio: 1/1)";

/**
 * The picture is scaled to cover the viewport (object-fit: cover). When the viewport is wider than the
 * picture, its top and bottom are cropped, so the live camera narrows its vertical field to match.
 */
export function coverFov(v: View, aspect: number): number {
  if (aspect <= v.aspect) return v.fov;
  return THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(v.fov) / 2) * v.aspect) / aspect));
}
