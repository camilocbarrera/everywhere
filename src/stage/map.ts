import {
  Map as MapLibre,
  setWorkerUrl,
  type CustomRenderMethodInput,
  type ExpressionSpecification,
  type GeoJSONSource,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { MultiPolygon, Polygon, Position } from "geojson";
import atlas from "world-atlas/countries-50m.json";
import { FRAME, zoomOf, type View } from "../view.ts";
import { toLngLat, type LngLat } from "../geo.ts";

type Country = { type: "Feature"; id: number; geometry: MultiPolygon; properties: {} };

/** Fiji and Russia cross the date line. Counting past 180° keeps their borders in one piece. */
function unwrap(ring: Position[]) {
  let last = ring[0]![0]!;
  return ring.map(([lng, lat]) => [(last = lng! + 360 * Math.round((last - lng!) / 360)), lat!]);
}

const topology = atlas as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topology, topology.objects.countries).features.map(({ geometry }, id): Country => {
  const { type, coordinates } = geometry as Polygon | MultiPolygon;
  const polygons = type === "Polygon" ? [coordinates] : coordinates;
  return {
    type: "Feature",
    id,
    properties: {},
    geometry: { type: "MultiPolygon", coordinates: polygons.map((rings) => rings.map(unwrap)) },
  };
});

const near = (lng: number, other: number) => lng + 360 * Math.round((other - lng) / 360);

function inside([lng, y]: LngLat, ring: Position[]) {
  const x = near(lng, ring[0]![0]!);
  let odd = false;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring.at(i - 1)!;
    if (y1! > y !== y2! > y && x < ((x2! - x1!) * (y - y1!)) / (y2! - y1!) + x1!) odd = !odd;
  });
  return odd;
}

/** The country under a point. Ports and small islands fall in the sea at this scale, so nearby counts. */
function countryAt(at: LngLat): Country | undefined {
  const around = countries.find(({ geometry }) =>
    geometry.coordinates.some(
      ([shore, ...lakes]) => inside(at, shore!) && !lakes.some((lake) => inside(at, lake)),
    ),
  );
  if (around) return around;
  const gap = ({ geometry }: Country) => {
    const shores = geometry.coordinates.flatMap(([shore]) => shore!);
    return shores.reduce(
      (least, [x, y]) => Math.min(least, Math.hypot(near(at[0], x!) - x!, at[1] - y!)),
      Infinity,
    );
  };
  const [nearest] = countries
    .map((country) => ({ country, gap: gap(country) }))
    .sort((a, b) => a.gap - b.gap);
  return nearest && nearest.gap < 0.5 ? nearest.country : undefined;
}

setWorkerUrl(workerUrl);

export type Projection = CustomRenderMethodInput["defaultProjectionData"];

export async function createMap(container: HTMLElement) {
  const lit: ExpressionSpecification = ["coalesce", ["feature-state", "lit"], 0];
  const byZoom = (peak: number): ExpressionSpecification => [
    "interpolate",
    ["linear"],
    ["zoom"],
    6,
    ["*", peak, lit],
    8.5,
    0,
  ];
  const map = new MapLibre({
    container,
    pixelRatio: FRAME.density,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    maxPitch: 70,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    style: {
      version: 8,
      projection: { type: "globe" },
      sources: {
        imagery: {
          type: "raster",
          tiles: [`${location.origin}/tiles/{z}/{y}/{x}`],
          tileSize: 160,
          maxzoom: 17,
        },
        countries: { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0.1 },
      },
      layers: [
        { id: "sea", type: "background", paint: { "background-color": "#0a2140" } },
        {
          id: "imagery",
          type: "raster",
          source: "imagery",
          paint: {
            "raster-fade-duration": 0,
            "raster-contrast": 0.1,
            "raster-saturation": 0.12,
            "raster-brightness-min": ["interpolate", ["linear"], ["zoom"], 9, 0, 13, 0.07],
          },
        },
        {
          id: "land",
          type: "fill",
          source: "countries",
          paint: { "fill-color": "#1e8bff", "fill-opacity": byZoom(0.2) },
        },
        {
          id: "borders",
          type: "line",
          source: "countries",
          layout: { "line-join": "round" },
          paint: { "line-color": "#2b95ff", "line-width": 1.6, "line-opacity": byZoom(1) },
        },
      ],
    },
  });
  await map.once("load");

  let projection: Projection | undefined;
  map.addLayer({
    id: "lens",
    type: "custom",
    renderingMode: "3d",
    render: (_, input) => void (projection = input.defaultProjectionData),
  });

  const visited = new Map<string, number>();

  return {
    canvas: map.getCanvas(),
    projection: () => projection!,

    /** Countries to light up later, by the key of the place that lights them. */
    visit(places: { key: string; at: LngLat }[]) {
      const found = places.flatMap(({ key, at }) => {
        const country = countryAt(at);
        if (country) visited.set(key, country.id);
        return country ?? [];
      });
      const source = map.getSource<GeoJSONSource>("countries");
      source!.setData({ type: "FeatureCollection", features: [...new Set(found)] });
    },

    light(levels: Map<string, number>) {
      const byCountry = new Map<number, number>();
      for (const [key, level] of levels) {
        const id = visited.get(key);
        if (id !== undefined) byCountry.set(id, Math.max(level, byCountry.get(id) ?? 0));
      }
      for (const [id, level] of byCountry) map.setFeatureState({ source: "countries", id }, { lit: level });
    },

    look(view: View) {
      map.jumpTo({
        center: toLngLat(view.center),
        zoom: zoomOf(view),
        pitch: view.pitch,
        bearing: view.bearing,
      });
    },

    async settled() {
      const idle = map.once("idle");
      map.triggerRepaint();
      await idle;
    },
  };
}
