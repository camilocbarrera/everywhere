import { distance, flightPath, toVec, type Vec3 } from "./geo.ts";
import { clamp, easeInOut, mix, ramp, sum } from "./math.ts";
import type { Place, Trip } from "./trip.ts";
import { CLOSEST, overview } from "./view.ts";

export type Leg = {
  from: Place;
  to: Place;
  start: number;
  end: number;
  metres: number;
  color: string;
  /** Metres of ground the frame is wide while this leg flies. */
  span: number;
  path: (k: number) => Vec3;
};
export type Timeline = ReturnType<typeof timeline>;

const COLORS = [
  "#2f86ff",
  "#f4718c",
  "#27cfd0",
  "#a8e35c",
  "#ff9d4d",
  "#5aa2ff",
  "#ffd83a",
  "#ff6f61",
  "#3fe0a0",
  "#8fd0ff",
];
const OPENING_PACE = [4, 4, 4, 4, 3, 3, 3, 3];
const FLIGHT_BUDGET = 80;
const LONG_HAUL = 5e6;

/** The film counts in ticks: whichever fraction of the song's beat is closest to a fifth of a second. */
export function tickOf(bpm: number) {
  const beat = 60 / bpm;
  return beat / 2 ** Math.round(Math.log2(beat / 0.2));
}

/**
 * Slow enough to follow at first, then faster. A busy year speeds up instead of running long,
 * but crossing the planet, or flying to another scale, always gets the time the camera needs.
 */
export function pace(spans: number[]) {
  const ticks = spans.map((_, i) => OPENING_PACE[i] ?? 2);
  for (let i = ticks.length - 1; i >= OPENING_PACE.length && sum(ticks) > FLIGHT_BUDGET; i--) ticks[i] = 1;
  return ticks.map((tick, i) => {
    const leap = Math.abs(Math.log2(spans[i]! / (spans[i - 1] ?? spans[i]!)));
    return Math.max(tick, leap > 2 || spans[i]! > LONG_HAUL ? 3 : leap > 1 ? 2 : 1);
  });
}

export function timeline(trip: Trip) {
  const tick = tickOf(trip.song.bpm);
  const clips = trip.opening.length;
  const clip = clips > 2 ? 3 : 4;
  const globe = clips * clip;
  const drop = globe + (clips ? 7 : 12);
  const takeoff = drop + 10;

  const flights = trip.stops.map((to, i) => {
    const from = trip.stops[i - 1] ?? trip.home;
    const [a, b] = [toVec(from.at), toVec(to.at)];
    const metres = distance(a, b);
    return { from, to, a, b, metres, span: clamp(metres * 0.77, CLOSEST, 8e6) };
  });
  const ticks = pace(flights.map((flight) => flight.span));
  const flown = new Map<string, number>();
  let clock = takeoff;
  const legs = flights.map(({ a, b, ...flight }, i): Leg => {
    const route = [flight.from.key, flight.to.key].sort().join();
    const repeat = flown.get(route) ?? 0;
    flown.set(route, repeat + 1);
    return {
      ...flight,
      start: clock * tick,
      end: (clock += ticks[i]!) * tick,
      color: COLORS[i % COLORS.length]!,
      path: flightPath(a, b, 0.13 + 0.03 * (repeat % 6)),
    };
  });

  const places = [...new Map([trip.home, ...trip.stops].map((place) => [place.key, place])).values()];
  const finale = overview(places.map((place) => toVec(place.at)));

  return {
    legs,
    places,
    finale,
    home: toVec(trip.home.at),
    cuts: trip.opening.map((_, i) => i * clip * tick),
    globe: globe * tick,
    drop: drop * tick,
    takeoff: takeoff * tick,
    wide: clock * tick,
    length: (clock + (finale.turns ? 20 : 12)) * tick,
  };
}

export function progress(leg: Leg, t: number) {
  const k = ramp(t, leg.start, leg.end - 0.05);
  return mix(k, easeInOut(k), 0.55);
}
