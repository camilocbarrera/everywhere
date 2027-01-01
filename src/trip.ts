import flags from "flag-icons/country.json" with { type: "json" };
import { z } from "zod";
import { distance, toVec, type LngLat } from "./geo.ts";

const codes = new Set(flags.map((flag) => flag.code));
const country = z
  .string()
  .toLowerCase()
  .refine((code) => codes.has(code), { error: "expected a two letter country code, like “jp”" });

const isLocale = (tag: string) => {
  try {
    return Intl.getCanonicalLocales(tag).length > 0;
  } catch {
    return false;
  }
};

const clip = z.union([
  z.string().transform((file) => ({ file, from: 0 })),
  z.strictObject({ file: z.string(), from: z.number().min(0).default(0) }),
]);

export const tripSchema = z.strictObject({
  $schema: z.string().optional(),
  title: z.array(z.string().min(1)).min(1).max(4).describe("What the film opens with, one string per line"),
  lang: z
    .string()
    .refine(isLocale, { error: "expected a language code, like “es”" })
    .default("en")
    .describe("Language of country names and numbers, like “es” or “pt-BR”"),
  label: z.string().optional().describe("Shown as the globe falls. Defaults to the city and country of home"),
  home: z.string().describe("Where the film takes off: an IATA code or a key of places"),
  stops: z
    .array(z.string())
    .min(1)
    .max(80)
    .describe("Every landing in order, returns included: IATA codes or keys of places"),
  places: z
    .record(
      z.string(),
      z.strictObject({
        name: z.string().min(1).optional(),
        at: z.tuple([z.number().min(-180).max(180), z.number().min(-85).max(85)]).optional(),
        country: country.optional(),
      }),
    )
    .default({})
    .describe("Places without an airport, or new names for the ones that have one. “at” is [lng, lat]"),
  opening: z.array(clip).max(4).default([]).describe("Up to four photos or videos, shown before the globe"),
  song: z
    .strictObject({
      file: z.string().optional(),
      bpm: z.number().min(50).max(220).default(148),
      drop: z.number().min(0).default(0).describe("Second of the song where the globe should start to fall"),
    })
    .prefault({}),
  units: z.enum(["km", "mi"]).default("km"),
});

export type Airports = Record<string, [city: string, country: string, lng: number, lat: number]>;
export type Place = { key: string; name: string; at: LngLat; country?: string };
export type Trip = Omit<z.output<typeof tripSchema>, "$schema" | "home" | "stops" | "places" | "label"> & {
  label: string;
  home: Place;
  stops: Place[];
};

export class TripError extends Error {}

export function countryName(code: string, lang: string) {
  return new Intl.DisplayNames([lang], { type: "region" }).of(code.slice(0, 2).toUpperCase()) ?? code;
}

/** About a kilometre: enough to fly from your neighbourhood without showing your door. */
const blur = ([lng, lat]: LngLat): LngLat => [Number(lng.toFixed(2)), Number(lat.toFixed(2))];

export function parseTrip(input: unknown, airports: Airports): Trip {
  const parsed = tripSchema.safeParse(input);
  if (!parsed.success) throw new TripError(z.prettifyError(parsed.error));
  const { $schema, home: homeKey, stops: stopKeys, places, label, ...rest } = parsed.data;

  const known = new Map<string, Place>();
  const resolve = (key: string): Place => {
    const seen = known.get(key);
    if (seen) return seen;
    const own = places[key];
    const airport = airports[key];
    const at = own?.at ?? airport?.slice(2);
    if (!at) {
      throw new TripError(
        `“${key}” is not an airport I know. Add it to places: "${key}": { "name": …, "at": [lng, lat] }`,
      );
    }
    const place: Place = {
      key,
      name: own?.name ?? airport?.[0] ?? key,
      at: own?.at && key === homeKey ? blur(own.at) : (at as LngLat),
      country: own?.country ?? airport?.[1],
    };
    known.set(key, place);
    return place;
  };

  const home = resolve(homeKey);
  const stops = stopKeys.map(resolve);
  [home, ...stops].reduce((from, to, i) => {
    if (distance(toVec(from.at), toVec(to.at)) < 50) {
      throw new TripError(`Stop ${i}, “${to.name}”, is where the plane already was. Remove it.`);
    }
    return to;
  });

  const nation = home.country && countryName(home.country, rest.lang);
  const city = places[homeKey]?.at ? undefined : home.name;
  return { ...rest, home, stops, label: label ?? ([city, nation].filter(Boolean).join(", ") || home.name) };
}
