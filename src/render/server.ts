import { createReadStream } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer, type Plugin } from "vite";
import type { Reel } from "../stage/film.ts";
import { TripError } from "../trip.ts";
import { IMAGERY, tile } from "./imagery.ts";
import { ROOT, loadTrip, prepareOpening } from "./project.ts";

const FLAGS = join(ROOT, "node_modules/flag-icons/flags/4x3");

function reel(tripFile: string): Plugin {
  let opening: Awaited<ReturnType<typeof prepareOpening>> = [];
  const load = async () => {
    const trip = await loadTrip(tripFile);
    opening = await prepareOpening(trip);
    return { trip, credit: IMAGERY.credit, opening: opening.map(({ frames, fps }) => ({ frames, fps })) };
  };

  const routes: [RegExp, type: string, (...parts: string[]) => Promise<string | Buffer>][] = [
    [/^\/reel\.json$/, "application/json", async () => JSON.stringify((await load()) satisfies Reel)],
    [/^\/tiles\/(\d+\/\d+\/\d+)$/, "image/jpeg", (path = "") => tile(path)],
    [/^\/flags\/([a-z-]+)\.svg$/, "image/svg+xml", (code) => readFile(join(FLAGS, `${code}.svg`))],
    [
      /^\/opening\/(\d+)\/(\d+)\.jpg$/,
      "image/jpeg",
      (i, n) => readFile(join(opening[Number(i)]!.folder, `${n}.jpg`)),
    ],
  ];

  return {
    name: "reel",
    configureServer(server) {
      server.watcher.add(resolve(tripFile));
      server.watcher.on("change", (file) => {
        if (file === resolve(tripFile)) server.ws.send({ type: "full-reload" });
      });
      server.middlewares.use(async (request, response, next) => {
        const path = (request.url ?? "").split("?")[0]!;
        if (path === "/song") {
          const { song } = await loadTrip(tripFile);
          return song.file ? createReadStream(song.file).pipe(response) : response.writeHead(204).end();
        }
        for (const [pattern, type, answer] of routes) {
          const match = pattern.exec(path);
          if (!match) continue;
          try {
            const body = await answer(...match.slice(1));
            return response.writeHead(200, { "content-type": type }).end(body);
          } catch (error) {
            const { message } = error as Error;
            if (!(error instanceof TripError)) console.error(message);
            return response.writeHead(error instanceof TripError ? 422 : 502).end(message);
          }
        }
        next();
      });
    },
  };
}

export async function serve(tripFile: string, { port = 0, watch = false } = {}) {
  const cacheDir = join(tmpdir(), `everywhere-${process.pid}`);
  const server = await createServer({
    root: ROOT,
    cacheDir,
    configFile: false,
    logLevel: "error",
    server: { host: "127.0.0.1", port, hmr: watch && undefined, watch: watch ? undefined : null },
    optimizeDeps: { include: ["maplibre-gl", "three", "topojson-client"], noDiscovery: true },
    plugins: [reel(tripFile)],
  });
  await server.listen();
  const address = server.httpServer!.address();
  const bound = address && typeof address === "object" ? address.port : port;
  return {
    url: `http://127.0.0.1:${bound}`,
    async close() {
      await server.close();
      await rm(cacheDir, { recursive: true, force: true });
    },
  };
}
