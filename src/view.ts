import { EARTH_RADIUS, add, angle, compass, dot, scale, slerp, toVec, unit, type Vec3 } from "./geo.ts";
import { clamp, ramp, smooth, sum } from "./math.ts";

export const FRAME = { width: 1080, height: 1920, density: 2.5 };
/** Spans: the whole planet with air around it, and as close as the imagery stays sharp. */
export const PLANET = 13.9e6;
export const CLOSEST = 1_270;

const ROOM = { w: 740, h: 1100 };
const RAD = Math.PI / 180;

/** Where the camera looks. Span is how many metres of ground the frame is wide. */
export type View = { center: Vec3; span: number; pitch: number; bearing: number };

/** Flat over the whole planet, leaning in as the ground gets close. */
export const lean = (span: number) => smooth(ramp(Math.log2(span), Math.log2(12e6), Math.log2(2e5)));

export function zoomOf({ center, span }: View) {
  const around = 2 * Math.PI * EARTH_RADIUS * Math.cos(Math.asin(center[2]));
  return Math.log2((around * FRAME.width) / FRAME.density / (512 * span));
}

/** Where a point lands, in pixels from the middle of the frame. The same pinhole MapLibre looks through. */
export function sketch(view: View, point: Vec3): [x: number, y: number] {
  const [pitch, bearing] = [view.pitch * RAD, view.bearing * RAD];
  const [east, north] = compass(view.center);
  const ahead = add(scale(north, Math.cos(bearing)), east, Math.sin(bearing));
  const right = add(scale(east, Math.cos(bearing)), north, -Math.sin(bearing));
  const focal = FRAME.height * 1.5;
  const height = (focal * view.span) / FRAME.width / EARTH_RADIUS;
  const offset = add(point, view.center, -1);
  const up = dot(offset, view.center);
  const along = dot(offset, ahead);
  const depth = height + along * Math.sin(pitch) - up * Math.cos(pitch);
  const rise = along * Math.cos(pitch) + up * Math.sin(pitch);
  return [(focal * dot(offset, right)) / depth, (-focal * rise) / depth];
}

/** The middle of the smallest circle around every point. */
function middle(points: Vec3[]) {
  let center = points[0]!;
  for (let i = 1; i < 400; i++) {
    const farthest = points.reduce((a, b) => (angle(center, b) > angle(center, a) ? b : a));
    center = slerp(center, farthest, 1 / (i + 1));
  }
  return center;
}

/** Moves and zooms until every point sits inside the room, with space around it for names. */
function fit(points: Vec3[], center: Vec3): View {
  const at = (center: Vec3, span: number): View => ({
    center,
    span,
    pitch: 40 * lean(span),
    bearing: -8 * lean(span),
  });
  let view = at(center, clamp(angle(center, points[0]!) * EARTH_RADIUS * 3, CLOSEST, PLANET));
  for (let i = 0; i < 60; i++) {
    const spots = points.map((p) => sketch(view, p));
    const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const [east, north] = compass(view.center);
    const pixel = view.span / FRAME.width / EARTH_RADIUS;
    const nudged = add(
      add(view.center, east, ((left + right) / 2) * pixel),
      north,
      (-(top + bottom) / 2 / Math.cos(view.pitch * RAD)) * pixel,
    );
    const grow = Math.max((right - left) / ROOM.w, (bottom - top) / ROOM.h);
    view = at(unit(nudged), clamp(view.span * grow ** 0.7, CLOSEST, PLANET));
  }
  return view;
}

/** The side of the planet with the most points well in sight. */
function busiest(points: Vec3[]) {
  const sides = [-20, 0, 20, 40].flatMap((lat) =>
    Array.from({ length: 36 }, (_, i) => toVec([i * 10 - 180, lat])),
  );
  const score = (side: Vec3) => sum(points.map((p) => Math.max(0, dot(side, p) - 0.35)));
  return sides.reduce((a, b) => (score(b) > score(a) ? b : a));
}

/** The closing shot: everywhere at once, or a full turn of the planet when one side can't show it all. */
export function overview(points: Vec3[]): View & { turns: boolean } {
  const center = middle(points);
  const reach = Math.max(...points.map((p) => angle(center, p))) / RAD;
  const fromThePole = Math.abs(center[2]) > 0.82 && reach > 35;
  if (reach > 60 || fromThePole) {
    return { center: busiest(points), span: 12.4e6, pitch: 0, bearing: 0, turns: true };
  }
  return { ...fit(points, center), turns: false };
}
