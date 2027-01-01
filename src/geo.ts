export type LngLat = [lng: number, lat: number];

/** A point in earth radii from the centre of the planet, so its length is its altitude. */
export type Vec3 = [x: number, y: number, z: number];

export const EARTH_RADIUS = 6_371_008.8;
const RAD = Math.PI / 180;

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: Vec3) => scale(a, 1 / Math.hypot(...a));

export function toVec([lng, lat]: LngLat): Vec3 {
  const r = Math.cos(lat * RAD);
  return [r * Math.cos(lng * RAD), r * Math.sin(lng * RAD), Math.sin(lat * RAD)];
}
export const toLngLat = ([x, y, z]: Vec3): LngLat => [
  Math.atan2(y, x) / RAD,
  Math.atan2(z, Math.hypot(x, y)) / RAD,
];

export const angle = (a: Vec3, b: Vec3) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
export const distance = (a: Vec3, b: Vec3) => angle(a, b) * EARTH_RADIUS;

export function slerp(a: Vec3, b: Vec3, k: number): Vec3 {
  const t = angle(a, b);
  return t < 1e-9 ? a : unit(add(scale(a, Math.sin((1 - k) * t)), b, Math.sin(k * t)));
}

/** East and north at a point on the ground. */
export function compass(at: Vec3): [east: Vec3, north: Vec3] {
  const east = unit(cross([0, 0, 1], at));
  return [east, cross(at, east)];
}

/** A great circle that lifts off the ground and leans to its right, so a round trip draws a loop. */
export function flightPath(a: Vec3, b: Vec3, lean: number): (k: number) => Vec3 {
  const reach = angle(a, b);
  const right = unit(cross(b, a));
  return (k) => {
    const hump = (4 * k * (1 - k) * reach) / (1 + reach);
    const ground = unit(add(slerp(a, b, k), right, hump * lean));
    return scale(ground, 1 + hump * 0.2);
  };
}
