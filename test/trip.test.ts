import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { z } from "zod";
import airports from "../data/airports.json" with { type: "json" };
import { parseTrip, tripSchema, type Airports } from "../src/trip.ts";

const parse = (trip: object) =>
  parseTrip({ title: ["2026"], home: "AMS", stops: ["MIA"], ...trip }, airports as unknown as Airports);

test("airport codes are enough", () => {
  const trip = parse({ stops: ["MIA", "AMS"], places: { AMS: { name: "Mokum" } } });
  assert.deepEqual(
    trip.stops.map((s) => s.name),
    ["Miami", "Mokum"],
  );
  assert.equal(trip.home.country, "nl");
  assert.equal(trip.label, "Mokum, Netherlands");
});

test("countries speak the language of the trip", () => {
  assert.equal(parse({ home: "MAD", lang: "es" }).label, "Madrid, España");
});

test("home never keeps its exact spot", () => {
  const home = { at: [139.123456, 35.654321], country: "JP" };
  const trip = parse({ home: "den", places: { den: home } });
  assert.deepEqual(trip.home.at, [139.12, 35.65]);
  assert.equal(trip.label, "Japan");
});

test("mistakes say how to fix them", () => {
  const wrong: [object, RegExp][] = [
    [{ stops: ["the office"] }, /“the office” is not an airport I know/],
    [{ stops: ["MIA", "MIA"] }, /Stop 2, “Miami”/],
    [{ stops: ["AMS"] }, /Stop 1/],
    [{ stopps: [] }, /stopps/],
    [{ lang: "español" }, /language code/],
    [{ places: { AMS: { country: "uk" } } }, /two letter country code/],
    [{ places: { AMS: { at: [4.6, -740] } } }, /places\.AMS\.at/],
  ];
  for (const [trip, message] of wrong) {
    assert.throws(() => parse(trip), { name: "Error", message }, JSON.stringify(trip));
  }
});

test("trip.schema.json is up to date", async () => {
  const written = JSON.parse(await readFile(new URL("../trip.schema.json", import.meta.url), "utf8"));
  assert.deepEqual(written, z.toJSONSchema(tripSchema, { io: "input" }), "run: npm run data");
});
