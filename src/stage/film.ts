import { arrange, type Side } from "../arrange.ts";
import { director } from "../camera.ts";
import { EARTH_RADIUS, toLngLat, toVec, unit } from "../geo.ts";
import { mix, overshoot, ramp, smooth } from "../math.ts";
import { progress, timeline, type Leg } from "../timeline.ts";
import type { Trip } from "../trip.ts";
import { FRAME } from "../view.ts";
import { SCREEN, createInk } from "./ink.ts";
import { createLens, type Pixel } from "./lens.ts";
import { createMap } from "./map.ts";
import { createPlane } from "./plane.ts";

const UNITS = { km: 1_000, mi: 1_609.344 };
const PLANE = 260;
const ABOVE: Side = { dx: 0, dy: -1 };

export type Reel = { trip: Trip; credit: string; opening: { frames: number; fps: number }[] };

export async function createFilm(
  { trip, credit, opening }: Reel,
  canvas: HTMLCanvasElement,
  backdrop: HTMLElement,
) {
  const film = timeline(trip);
  const { legs, drop, takeoff, wide } = film;
  const names = film.finale.turns ? film.length - 1.7 : wide + 0.1;
  const camera = director(film);
  const label = { name: trip.label, country: trip.home.country };
  const numbers = new Intl.NumberFormat(trip.lang);
  const codes = film.places.flatMap((place) => place.country ?? []);
  const words = [...trip.title, trip.label, ...film.places.map((place) => place.name), "+0123456789.,kmi"];

  const [ink, map] = await Promise.all([createInk(canvas, words, codes), createMap(backdrop)]);
  const { ctx } = ink;
  const plane = createPlane();
  let view = camera(film.length);
  const lens = createLens(map.projection, () => toLngLat(view.center)[0]);

  const places = film.places.map((place) => ({
    ...place,
    spot: toVec(place.at),
    landings: legs.filter((leg) => leg.to.key === place.key),
    side: undefined as Side | undefined,
  }));
  const small = places.length > 14 ? 26 : places.length > 8 ? 32 : 38;

  map.visit(film.places);
  await seek(film.length);
  const pinned = places.filter(({ spot }) => lens.sees(spot));
  const boxes = pinned.map((place) => {
    const [x, y] = lens.project(place.spot);
    return { x, y, ...ink.measure(place, small) };
  });
  arrange(boxes, SCREEN, small * 0.5).forEach((side, i) => (pinned[i]!.side = side));

  function light(t: number) {
    const home = ramp(t, drop + 0.1, drop + 0.5);
    const arrivals = places.map(({ key, landings: [first] }) => {
      return [key, first ? ramp(t, first.end - 0.1, first.end + 0.25) : 0] as const;
    });
    map.light(new Map([...arrivals, [trip.home.key, home]]));
  }

  async function seek(t: number) {
    view = camera(t);
    map.look(view);
    light(t);
    await map.settled();
  }

  function drawTrail(leg: Leg, k: number) {
    if (k <= 0) return;
    const steps = Math.max(2, Math.ceil(64 * k));
    const points = Array.from({ length: steps + 1 }, (_, i): Pixel | undefined => {
      const p = leg.path((k * i) / steps);
      return lens.sees(p) ? lens.project(p) : undefined;
    });
    ink.trail(points, leg.color);
  }

  function flyPlane(leg: Leg, t: number) {
    const k = progress(leg, t);
    const at = leg.path(k);
    const pop =
      smooth(ramp(t, leg.start, leg.start + 0.13)) * (1 - 0.75 * smooth(ramp(t, leg.end - 0.13, leg.end)));
    const size = PLANE * pop;
    if (size < 1 || !lens.sees(at)) return;
    ink.shadow(lens.project(unit(at)), size, 0.42 * pop);
    const ahead = leg.path(k + 0.01);
    const picture = plane(
      {
        at,
        ahead,
        roll: -0.34 * Math.sin(Math.PI * k),
        size: (size * view.span) / FRAME.width / EARTH_RADIUS,
      },
      lens,
    );
    return () => ctx.drawImage(picture, 0, 0);
  }

  function drawPlace(place: (typeof places)[number], t: number, far: number) {
    const isHome = place.key === trip.home.key;
    const at = lens.project(place.spot);
    let alpha = 0;
    let pop = 1;
    let tint = "#e0b400";
    if (isHome) {
      const gone = legs[0]!.end;
      alpha = ramp(t, takeoff - 0.82, takeoff - 0.57) * (1 - ramp(t, gone - 0.15, gone + 0.1));
      pop = mix(0.7, 1, overshoot(ramp(t, takeoff - 0.82, takeoff - 0.47)));
    }
    for (const leg of place.landings) {
      if (t < leg.start) break;
      const next = legs[legs.indexOf(leg) + 1];
      const gone = next ? ramp(t, next.end - 0.18, next.end + 0.05) : 0;
      const shown = ramp(t, leg.start + 0.05, leg.start + 0.22) * (1 - gone);
      if (shown > 0) pop = mix(0.75, 1, overshoot(ramp(t, leg.start + 0.05, leg.start + 0.35)));
      alpha = Math.max(alpha, shown);
      tint = leg.color;
      if (lens.sees(place.spot)) ink.ripple(at, ramp(t, leg.end - 0.04, leg.end + 0.5));
    }
    if (film.finale.turns) alpha *= 1 - ramp(t, wide, wide + 0.4);
    const reached = isHome ? t > takeoff - 0.96 : t >= (place.landings[0]?.start ?? Infinity);
    if (!reached || !lens.sees(place.spot)) return;
    ink.dot(at);
    const { dx, dy } = place.side ?? ABOVE;
    return () =>
      ink.tag(place, {
        at,
        tint,
        side: { dx: dx * far, dy: mix(-1, dy, far) },
        size: mix(52, small, far),
        alpha: place.side ? Math.max(alpha, far) : alpha * (1 - far),
        pop: mix(pop, 1, far),
      });
  }

  function drawDistance(t: number, far: number) {
    const leg = legs.findLast((l) => t >= l.end - 0.04);
    if (!leg) return;
    const spot = toVec(leg.to.at);
    if (!lens.sees(spot)) return;
    const age = t - leg.end + 0.04;
    const amount = Math.max(1, Math.round(leg.metres / UNITS[trip.units]));
    const alpha = ramp(age, 0, 0.08) * (1 - ramp(age, 0.42, 0.6)) * (1 - far);
    ink.distance(
      `+${numbers.format(amount)}`,
      trip.units,
      lens.project(spot),
      leg.to.key === trip.home.key,
      alpha,
    );
  }

  function paintWorld(t: number) {
    const far = smooth(ramp(t, names, names + 0.8));
    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, FRAME.width, FRAME.height);
    ctx.drawImage(map.canvas, 0, 0, FRAME.width, FRAME.height);
    ink.shade(0.24 * smooth(ramp(t, takeoff - 0.87, takeoff - 0.07)));
    for (const leg of legs) drawTrail(leg, t < leg.start ? 0 : progress(leg, t));
    const airborne = legs.find((leg) => t >= leg.start && t < leg.end);
    const putPlane = airborne && flyPlane(airborne, t);
    const putTags = places.map((place) => drawPlace(place, t, far));
    putPlane?.();
    for (const put of putTags) put?.();
    drawDistance(t, far);
    ink.marquee(label, ramp(t, drop + 0.12, drop + 0.5), ramp(t, takeoff - 0.5, takeoff - 0.05));
    ink.credit(credit);
  }

  async function paintOpening(t: number) {
    const i = film.cuts.findLastIndex((cut) => t >= cut - 1e-6);
    const { frames, fps } = opening[i]!;
    const age = t - film.cuts[i]!;
    const frame = Math.min(frames - 1, Math.floor(age * fps + 1e-6));
    const image = await createImageBitmap(await (await fetch(`/opening/${i}/${frame + 1}.jpg`)).blob());
    ink.cover(image, frames === 1 ? 1.03 + 0.06 * age : 1);
    image.close();
  }

  return {
    ...film,
    async show(t: number) {
      if (t < film.globe) await paintOpening(t);
      else {
        await seek(t);
        paintWorld(t);
      }
      ink.title(trip.title, 1 - ramp(t, drop, drop + 0.12));
    },
  };
}
