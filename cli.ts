#!/usr/bin/env node
import { parseArgs } from "node:util";
import { listen } from "./src/render/beat.ts";
import { loadTrip } from "./src/render/project.ts";
import { serve } from "./src/render/server.ts";
import { render, stills } from "./src/render/studio.ts";
import { timeline } from "./src/timeline.ts";
import { TripError } from "./src/trip.ts";

const HELP = `
  everywhere check   [trip.json]              what the film will show, and when
  everywhere preview [trip.json]              watch it in the browser, reloading as you edit
  everywhere stills  <seconds,…> [trip.json]  single frames, in out/stills
  everywhere render  [trip.json] [--fps 60]   the film, in out
  everywhere beat    <song>                   tempo and drop of a song
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { fps: { type: "string", default: "60" }, port: { type: "string", default: "4321" } },
});
const [command, ...args] = positionals;

async function check(file = "trip.json") {
  const trip = await loadTrip(file);
  const film = timeline(trip);
  const row = (t: number, text: string) => console.log(`${t.toFixed(2).padStart(6)}s  ${text}`);
  film.cuts.forEach((cut, i) => row(cut, trip.opening[i]!.file));
  row(film.globe, trip.title.join(" "));
  row(film.drop, trip.label);
  for (const { start, from, to, metres } of film.legs) {
    row(start, `${from.name} → ${to.name}  ${Math.round(metres / 1000).toLocaleString("en")} km`);
  }
  row(film.length, "end");
  const nowhere = film.places.filter((place) => !place.country).map((place) => place.name);
  if (nowhere.length) console.log(`\nNo country, so no flag: ${nowhere.join(", ")}`);
}

function meter() {
  const began = performance.now();
  return (done: number, total: number) => {
    const seconds = ((performance.now() - began) / 1000).toFixed(0);
    if (process.stdout.isTTY) process.stdout.write(`\r${done}/${total} frames, ${seconds} s`);
    if (done === total) console.log(process.stdout.isTTY ? "" : `${total} frames, ${seconds} s`);
  };
}

const commands: Record<string, () => Promise<unknown>> = {
  check: () => check(args[0]),
  async preview() {
    const file = args[0] ?? "trip.json";
    await loadTrip(file);
    console.log((await serve(file, { port: Number(values.port), watch: true })).url);
  },
  async stills() {
    const times = (args[0] ?? "").split(",").map(Number);
    if (!args[0] || times.some(Number.isNaN))
      throw new TripError("Which seconds? Like: everywhere stills 1,4.5,12");
    const file = args[1] ?? "trip.json";
    const { length } = timeline(await loadTrip(file));
    if (times.some((t) => t < 0 || t > length))
      throw new TripError(`The film ends at ${length.toFixed(2)} s.`);
    console.log((await stills(file, times)).join("\n"));
  },
  async render() {
    console.log(
      (await render(args[0] ?? "trip.json", { fps: Number(values.fps), onFrame: meter() })).join("\n"),
    );
  },
  async beat() {
    if (!args[0]) throw new TripError("Which song? Like: everywhere beat media/song.m4a");
    console.log(JSON.stringify({ file: args[0], ...(await listen(args[0])) }));
  },
};

try {
  const run = commands[command ?? ""];
  if (run) await run();
  else console.log(HELP);
} catch (error) {
  if (!(error instanceof TripError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
