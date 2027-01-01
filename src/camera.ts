import { EARTH_RADIUS, add, compass, dot, scale, slerp, toLngLat, toVec, unit, type Vec3 } from "./geo.ts";
import { easeInOut, mix, ramp, sigmoid, smooth } from "./math.ts";
import { progress, type Timeline } from "./timeline.ts";
import { FRAME, PLANET, lean, type View } from "./view.ts";

const CITY = 40e3;

const spin = (at: Vec3, degrees: number) => {
  const [lng, lat] = toLngLat(at);
  return toVec([lng + degrees, lat]);
};
const blend = (a: number, b: number, k: number) => 2 ** mix(Math.log2(a), Math.log2(b), k);

export function director(film: Timeline): (t: number) => View {
  const { legs, home, drop, takeoff, globe, finale } = film;
  const touchdown = takeoff - 0.35;
  const arrival = Math.min(legs[0]!.span, CITY);

  const ground = (t: number): Vec3 => {
    if (t < takeoff) return home;
    const leg = legs.find((l) => t < l.end);
    return leg ? unit(leg.path(progress(leg, t))) : toVec(legs.at(-1)!.to.at);
  };

  /** One S curve per change of scale. Averaging the steps would make the zoom tremble. */
  const spanAt = (t: number) =>
    2 **
    legs.reduce((level, leg, i) => {
      const before = legs[i - 1]?.span ?? arrival;
      return level + Math.log2(leg.span / before) * sigmoid(9.7 * (t - leg.start));
    }, Math.log2(arrival));

  /** Looks at where the plane was and will be, so the camera leads and settles on its own. */
  const follow = (t: number) => {
    let center: Vec3 = [0, 0, 0];
    for (let i = -12; i <= 12; i++) center = add(center, ground(t + i * 0.045), Math.exp(-((i / 5.5) ** 2)));
    return { center: unit(center), span: spanAt(t) };
  };

  const landing = follow(touchdown);
  const [homeLng, homeLat] = toLngLat(home);

  const fall = (t: number) => {
    const drift = 1 - (1 - ramp(t, globe, drop)) ** 2;
    const dive = ramp(t, drop, touchdown);
    const k = easeInOut(dive) * 0.72 + smooth(dive) * 0.28;
    const orbit = PLANET * (1 - 0.07 * drift);
    const span = blend(orbit, landing.span, k);
    const above = toVec([homeLng + 52 - 66 * drift, homeLat * 0.5 + 10]);
    return { center: slerp(landing.center, above, (span / orbit) ** 0.9 * (1 - k)), span };
  };

  return (t) => {
    const { center, span } = t < touchdown ? fall(t) : follow(t);
    const sway = 7 * Math.sin((t - takeoff) * 0.7) * smooth(ramp(t, touchdown, takeoff + 0.5));
    const out = smooth(ramp(t, film.wide - 0.25, film.wide + 1));
    const turn = finale.turns ? 360 * smooth(ramp(t, film.wide - 0.25, film.length - 0.9)) : 0;
    return {
      center: spin(slerp(center, finale.center, out), turn),
      span: blend(span, finale.span, out),
      pitch: mix(50 * lean(span), finale.pitch, out),
      bearing: mix((sway - 24) * lean(span), finale.bearing, out),
    };
  };
}

/** How much the picture changes speed from one frame to the next, in pixels. A glide stays under 30. */
export function jolt(camera: (t: number) => View, t: number, dt = 1 / 60) {
  const [a, b, c] = [camera(t - dt), camera(t), camera(t + dt)];
  const [east, north] = compass(b.center);
  const px = (EARTH_RADIUS / b.span) * FRAME.width;
  const pull = add(add(a.center, c.center), scale(b.center, -2));
  const zoom = Math.log2((a.span * c.span) / b.span ** 2) * FRAME.width;
  return Math.hypot(dot(pull, east) * px, dot(pull, north) * px, zoom);
}
