import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import airports from "../../data/airports.json" with { type: "json" };
import { TripError, parseTrip, type Airports, type Trip } from "../trip.ts";
import { ffmpeg } from "./ffmpeg.ts";

export const ROOT = resolve(import.meta.dirname, "../..");
export const CACHE = join(ROOT, ".cache");
const FPS = 30;
const LONGEST_CLIP = 2;
const PHOTO = /\.(jpe?g|png|webp|avif|heic)$/i;

export async function loadTrip(file: string): Promise<Trip> {
  const text = await readFile(file, "utf8").catch(() => {
    throw new TripError(`There is no ${file} yet. Start from examples/world.json, or ask your agent.`);
  });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new TripError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  const trip = parseTrip(json, airports as unknown as Airports);
  for (const media of [...trip.opening.map((clip) => clip.file), trip.song.file]) {
    if (media && !existsSync(media)) throw new TripError(`${file} mentions ${media}, which doesn't exist.`);
  }
  return trip;
}

/** Cuts each opening clip into frames, once per version of the file. */
export function prepareOpening(trip: Trip) {
  return Promise.all(
    trip.opening.map(async ({ file, from }) => {
      const { mtimeMs, size } = await stat(file);
      const id = createHash("sha1")
        .update([resolve(file), mtimeMs, size, from].join())
        .digest("hex")
        .slice(0, 12);
      const folder = join(CACHE, "opening", id);
      const photo = PHOTO.test(file);
      if (!existsSync(join(folder, "1.jpg"))) {
        await mkdir(folder, { recursive: true });
        const fill = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920";
        const cut = photo
          ? ["-i", file, "-frames:v", 1]
          : ["-ss", from, "-t", LONGEST_CLIP, "-i", file, "-r", FPS];
        await ffmpeg(...cut, "-vf", fill, "-q:v", 2, join(folder, "%d.jpg"));
      }
      const frames = (await readdir(folder)).length;
      if (!frames) throw new TripError(`${file} has no picture at second ${from}.`);
      return { folder, frames, fps: FPS };
    }),
  );
}
