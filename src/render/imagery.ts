import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { CACHE } from "./project.ts";

/** Any {z}/{y}/{x} source of JPEG tiles works. Whoever it is, their credit stays on screen. */
export const IMAGERY = {
  url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  credit: "Imagery: Esri, Vantor, Earthstar Geographics",
};

const pending = new Map<string, Promise<Buffer>>();

async function download(tile: string, file: string) {
  const [z = "", y = "", x = ""] = tile.split("/");
  const url = IMAGERY.url.replace("{z}", z).replace("{y}", y).replace("{x}", x);
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url).catch(() => undefined);
    if (response?.ok) {
      const image = Buffer.from(await response.arrayBuffer());
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, image);
      return image;
    }
    await wait(300 * 2 ** attempt);
  }
  throw new Error(`No imagery for tile ${tile}`);
}

export async function tile(path: string) {
  const file = join(CACHE, "tiles", `${path}.jpg`);
  const kept = await readFile(file).catch(() => undefined);
  if (kept) return kept;
  if (!pending.has(path))
    pending.set(
      path,
      download(path, file).finally(() => pending.delete(path)),
    );
  return pending.get(path)!;
}
