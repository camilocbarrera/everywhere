import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { test } from "node:test";
import { director, jolt } from "../src/camera.ts";
import { EARTH_RADIUS, angle, distance, flightPath, toLngLat, toVec, unit } from "../src/geo.ts";
import { sum } from "../src/math.ts";
import airports from "../data/airports.json" with { type: "json" };
import { loadTrip } from "../src/render/project.ts";
import { parseTrip, type Airports } from "../src/trip.ts";
import { pace, tickOf, timeline } from "../src/timeline.ts";
import { overview, sketch } from "../src/view.ts";

const examples = new URL("../examples/", import.meta.url).pathname;
const films = await Promise.all(
  (await readdir(examples))
    .filter((file) => file.endsWith(".json"))
    .map(async (file) => [file, timeline(await loadTrip(examples + file))] as const),
);

const hops = ["MAN", "DUB", "AMS", "CDG", "MAD", "BCN", "FCO", "MXP", "VIE", "PRG", "WAW"];
const busy = {
  title: ["Busy"],
  home: "LHR",
  stops: [...hops, ...hops].flatMap((hop, i) => (i === 15 ? [hop, "LHR", "SYD", "LHR"] : [hop, "LHR"])),
};
films.push(["a busy year", timeline(parseTrip(busy, airports as unknown as Airports))]);

test("a tick is always near a fifth of a second and lands on the beat", () => {
  for (let bpm = 50; bpm <= 220; bpm++) {
    const tick = tickOf(bpm);
    assert.ok(tick > 0.14 && tick < 0.29, `${bpm} bpm gives ${tick}`);
    assert.ok(Number.isInteger(Math.log2(60 / bpm / tick)));
  }
});

test("a long year doesn't make a long film", () => {
  const flights = (count: number) => pace(Array.from({ length: count }, () => 1e6));
  assert.deepEqual(flights(10), [4, 4, 4, 4, 3, 3, 3, 3, 2, 2]);
  for (const count of [20, 40, 60]) assert.ok(sum(flights(count)) <= 80, `${count} flights`);
  assert.ok(sum(flights(80)) <= 100);
});

test("flights start and land on the ground, and cross the date line", () => {
  const [tokyo, honolulu] = [toVec([140.39, 35.77]), toVec([-157.92, 21.32])];
  const path = flightPath(tokyo, honolulu, 0.13);
  assert.ok(angle(path(0), tokyo) < 1e-9 && angle(path(1), honolulu) < 1e-9);
  assert.ok(Math.abs(toLngLat(path(0.5))[0]) > 165);
  assert.ok(Math.hypot(...path(0.5)) > 1.02);
  assert.ok(Math.abs(distance(tokyo, honolulu) - 6.13e6) < 3e4);
});

for (const [file, film] of films) {
  const camera = director(film);

  test(`${file}: the camera never jumps`, () => {
    for (let t = film.globe + 1 / 60; t < film.length; t += 1 / 60) {
      const push = jolt(camera, t);
      assert.ok(push < 30, `${push.toFixed(0)} px at ${t.toFixed(2)} s`);
    }
  });

  test(`${file}: the plane stays in the frame`, () => {
    for (const leg of film.legs) {
      const k = 0.5;
      const t = leg.start + (leg.end - 0.05 - leg.start) * k;
      const { center, span } = camera(t);
      const away = (angle(center, unit(leg.path(k))) * EARTH_RADIUS) / span;
      assert.ok(away < 0.5, `${leg.from.name} → ${leg.to.name} is ${away.toFixed(2)} frames away`);
    }
  });
}

test("every place has room for its name in the closing shot", () => {
  const trips: [number, number][][] = [
    [
      [-77.1, -12],
      [-72, -13.5],
      [-76.3, -13.8],
      [-70.8, -33.4],
      [-80.3, 25.8],
      [-71.6, -16.3],
      [-74.1, 4.7],
    ],
    [
      [2.15, 41.4],
      [2.18, 41.385],
    ],
    [
      [18.9, 69.7],
      [15.6, 78.2],
      [25, 60.3],
    ],
    [
      [177.4, -17.8],
      [-175.1, -21.2],
      [174.8, -37],
      [-157.9, 21.3],
      [140.4, 35.8],
    ],
  ];
  for (const trip of trips) {
    const spots = trip.map(toVec);
    const view = overview(spots);
    assert.equal(view.turns, false);
    for (const [x, y] of spots.map((spot) => sketch(view, spot))) {
      assert.ok(Math.abs(x) < 400 && Math.abs(y) < 600, `${x.toFixed()},${y.toFixed()} in ${trip[0]}`);
    }
  }
});

test("the closing shot fits everywhere, or turns the planet", () => {
  const at = (...points: [number, number][]) => overview(points.map(toVec));
  const town = at([2.15, 41.4], [2.2, 41.38]);
  assert.equal(town.turns, false);
  assert.ok(town.span > 4_000 && town.span < 20_000);
  const around = at([-9, 39], [140, 36], [-122, 37]);
  assert.ok(around.turns && Math.abs(toLngLat(around.center)[1]) < 41);
  assert.equal(at([18.9, 69.7], [15.6, 78.2]).turns, false);
  assert.equal(at([179, -18], [-175, -21]).turns, false);
  assert.ok(Math.abs(toLngLat(at([179, -18], [-175, -21]).center)[0]) > 175);
});
