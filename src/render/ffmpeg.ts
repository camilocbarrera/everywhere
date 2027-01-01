import { spawn, type StdioOptions } from "node:child_process";
import { once } from "node:events";
import { TripError } from "../trip.ts";

export function start(args: (string | number)[], stdio: StdioOptions = ["ignore", "pipe", "inherit"]) {
  const child = spawn("ffmpeg", ["-v", "error", "-y", ...args.map(String)], { stdio });
  const done = once(child, "close").then(
    ([code]) => {
      if (code) throw new Error(`ffmpeg stopped with code ${code}`);
    },
    (error) => {
      throw error.code === "ENOENT" ? new TripError("ffmpeg is missing. Install it and try again.") : error;
    },
  );
  return { child, done };
}

export const ffmpeg = (...args: (string | number)[]) => start(args).done;
