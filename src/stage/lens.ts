import { dot, toLngLat, type Vec3 } from "../geo.ts";
import { FRAME } from "../view.ts";
import type { Projection } from "./map.ts";

export type Vec4 = [x: number, y: number, z: number, w: number];
export type Pixel = [x: number, y: number];

const times = (m: ArrayLike<number>, x: number, y: number, z: number) =>
  [0, 1, 2, 3].map((i) => m[i]! * x + m[i + 4]! * y + m[i + 8]! * z + m[i + 12]!) as Vec4;

/**
 * MapLibre bends the globe into a flat map as it zooms in, and blends both on the way.
 * This is the same blend, on the CPU, for everything that is drawn on top of it.
 */
export function createLens(projection: () => Projection, centerLng: () => number) {
  const globe = (p: Vec3, view: Projection) => {
    const [sin, cos, t, relative] = view.tileOrigin;
    const r = relative ? (2 * t) / (t * t + 1) : 0;
    const origin = relative ? [sin * r, (t * t - 1) / (t * t + 1), cos * r] : [0, 0, 0];
    return times(view.mainMatrix, p[1] - origin[0]!, p[2] - origin[1]!, p[0] - origin[2]!);
  };

  const flat = (p: Vec3, view: Projection) => {
    const [lng, lat] = toLngLat(p);
    const turn = 360 * Math.round((centerLng() - lng) / 360);
    const sin = Math.sin((lat * Math.PI) / 180);
    const altitude = (Math.hypot(...p) - 1) / (2 * Math.PI * Math.sqrt(1 - sin * sin));
    const matrix = view.projectionTransition > 0 ? view.fallbackMatrix : view.mainMatrix;
    return times(matrix, (lng + turn + 180) / 360, 0.5 - Math.atanh(sin) / (2 * Math.PI), altitude);
  };

  const clip = (p: Vec3): Vec4 => {
    const view = projection();
    const k = view.projectionTransition;
    if (k >= 1) return globe(p, view);
    if (k <= 0) return flat(p, view);
    const [a, b] = [flat(p, view), globe(p, view)];
    return a.map((v, i) => v + (b[i]! - v) * k) as Vec4;
  };

  return {
    clip,

    project(p: Vec3): Pixel {
      const [x, y, , w] = clip(p);
      return [((x / w + 1) * FRAME.width) / 2, ((1 - y / w) * FRAME.height) / 2];
    },

    /** False on the far side of the planet. */
    sees(p: Vec3) {
      const { clippingPlane, projectionTransition } = projection();
      if (projectionTransition < 0.5) return true;
      const [x, y, z, w] = clippingPlane;
      return dot([z, x, y], p) + w > 0;
    },
  };
}
export type Lens = ReturnType<typeof createLens>;
