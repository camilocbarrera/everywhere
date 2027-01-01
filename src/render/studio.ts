import { once } from "node:events";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { basename, join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { timeline } from "../timeline.ts";
import { TripError } from "../trip.ts";
import { FRAME } from "../view.ts";
import { ffmpeg, start } from "./ffmpeg.ts";
import { ROOT, loadTrip } from "./project.ts";
import { serve } from "./server.ts";

export const OUT = join(ROOT, "out");
const COLOR = "-color_primaries bt709 -color_trc bt709 -colorspace bt709";
const H264 = `-c:v libx264 -preset medium -crf 19 -maxrate 26M -bufsize 40M ${COLOR}`.split(" ");
const TO_VIDEO_RANGE =
  "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p";

const split = <T>(list: T[], parts: number) =>
  Array.from({ length: parts }, (_, i) =>
    list.slice(Math.floor((i * list.length) / parts), Math.floor(((i + 1) * list.length) / parts)),
  ).filter((part) => part.length);

async function launch() {
  const args = ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"];
  if (process.platform === "darwin") args.push("--use-angle=metal");
  return chromium
    .launch({ channel: "chrome", args })
    .catch(() => chromium.launch({ args }))
    .catch(() => {
      throw new TripError(
        "No browser to draw with. Install Chrome, or run: npx playwright-core install chromium",
      );
    });
}

async function openStudio(tripFile: string) {
  const trip = await loadTrip(tripFile);
  const [server, browser] = await Promise.all([serve(tripFile), launch()]);
  return {
    trip,
    async page() {
      const page = await browser.newPage({
        viewport: { width: FRAME.width / FRAME.density, height: FRAME.height / FRAME.density },
      });
      const failure = new Promise<never>((_, reject) => page.on("pageerror", reject));
      failure.catch(() => {});
      await page.goto(`${server.url}/?render`);
      await Promise.race([page.waitForFunction(() => window.film, null, { timeout: 45_000 }), failure]);
      return page;
    },
    close: () => Promise.all([browser.close(), server.close()]),
  };
}

const grab = async (page: Page, t: number, quality: number) =>
  Buffer.from(
    await page.evaluate(([t, quality]) => window.film!.grab(t, quality), [t, quality] as const),
    "base64",
  );

const crew = (jobs: number) =>
  Math.min(jobs, Number(process.env.WORKERS) || Math.min(5, Math.ceil(availableParallelism() / 2)));

export async function stills(tripFile: string, times: number[]) {
  const studio = await openStudio(tripFile);
  const folder = join(OUT, "stills", basename(tripFile, ".json"));
  await mkdir(folder, { recursive: true });
  try {
    const files = await Promise.all(
      split(times, crew(times.length)).map(async (part) => {
        const page = await studio.page();
        const written: string[] = [];
        for (const t of part) {
          const file = join(folder, `${t.toFixed(2).padStart(5, "0")}.jpg`);
          await writeFile(file, await grab(page, t, 0.9));
          written.push(file);
        }
        return written;
      }),
    );
    return files.flat();
  } finally {
    await studio.close();
  }
}

/** Every worker draws and encodes its own stretch of the film. The stretches are then joined as they are. */
export async function render(
  tripFile: string,
  { fps = 60, onFrame = (_done: number, _total: number) => {} } = {},
) {
  await ffmpeg("-version");
  const studio = await openStudio(tripFile);
  const { song } = studio.trip;
  const { drop, length } = timeline(studio.trip);
  const frames = Array.from({ length: Math.round(length * fps) }, (_, i) => i);
  const name = basename(tripFile, ".json");
  const silent = join(OUT, `${name}-silent.mp4`);
  const parts = join(OUT, `.${name}`);
  await mkdir(parts, { recursive: true });

  let drawn = 0;
  try {
    const files = await Promise.all(
      split(frames, crew(frames.length)).map(async (part, i) => {
        const page = await studio.page();
        const file = join(parts, `${i}.mp4`);
        const jpegs = ["-f", "image2pipe", "-c:v", "mjpeg", "-framerate", fps, "-i", "-"];
        const encoder = start(
          [...jpegs, "-vf", TO_VIDEO_RANGE, ...H264, file],
          ["pipe", "inherit", "inherit"],
        );
        const input = encoder.child.stdin!;
        try {
          for (const frame of part) {
            if (!input.write(await grab(page, frame / fps, 0.96))) await once(input, "drain");
            onFrame(++drawn, frames.length);
          }
        } finally {
          input.end();
        }
        await encoder.done;
        return file;
      }),
    );
    const list = join(parts, "list.txt");
    await writeFile(list, files.map((file) => `file '${file.replaceAll("'", "'\\''")}'`).join("\n"));
    await ffmpeg("-f", "concat", "-safe", 0, "-i", list, "-c", "copy", "-movflags", "+faststart", silent);
  } finally {
    await studio.close();
    await rm(parts, { recursive: true, force: true });
  }

  if (!song.file) return [silent];
  const scored = join(OUT, `${name}.mp4`);
  const lead = song.drop - drop;
  const align =
    lead >= 0 ? `atrim=start=${lead},asetpts=PTS-STARTPTS` : `adelay=${Math.round(-lead * 1000)}:all=1`;
  const mix = `[1:a]${align},apad,atrim=end=${length},afade=t=out:st=${length - 0.8}:d=0.8[a]`;
  const streams = "-map 0:v -map [a] -c:v copy -c:a aac -b:a 256k -movflags +faststart".split(" ");
  await ffmpeg("-i", silent, "-i", song.file, "-filter_complex", mix, ...streams, scored);
  return [scored, silent];
}
