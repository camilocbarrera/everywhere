import { arrayBuffer } from "node:stream/consumers";
import { mean, mix, sum } from "../math.ts";
import { start } from "./ffmpeg.ts";

const RATE = 11_025;
const HOP = 64;
export const STEP = HOP / RATE;

async function loudness(file: string, filter: string) {
  const mono = `-t 90 -ac 1 -ar ${RATE} -f f32le`.split(" ");
  const { child, done } = start(["-i", file, "-af", filter, ...mono, "-"]);
  const [raw] = await Promise.all([arrayBuffer(child.stdout!), done]);
  const samples = new Float32Array(raw, 0, raw.byteLength >> 2);
  return Array.from({ length: Math.floor(samples.length / HOP) }, (_, i) => {
    let energy = 0;
    for (const sample of samples.subarray(i * HOP, (i + 1) * HOP)) energy += sample * sample;
    return Math.sqrt(energy / HOP);
  });
}

/** Rises in loudness, which is where the hits are. */
function onsets(level: number[]) {
  const heard = level.map((v) => Math.log1p(100 * v));
  return heard.map((v, i) => Math.max(0, v - mean(heard.slice(Math.max(0, i - 4), i || 1))));
}

/** Songs repeat by the bar more than by the beat, so four, eight and sixteen beats weigh the most. */
const ECHOES = [
  [1, 0.75],
  [2, 0.5],
  [4, 1],
  [8, 1],
  [16, 1],
] as const;

function tempo(hits: number[]) {
  const centre = mean(hits);
  const flat = hits.map((v) => v - centre);
  const echo = (lag: number) => {
    const whole = Math.floor(lag);
    let total = 0;
    for (let i = whole + 1; i < flat.length; i++) {
      total += flat[i]! * mix(flat[i - whole]!, flat[i - whole - 1]!, lag - whole);
    }
    return total / Math.max(1, flat.length - whole);
  };
  const score = (bpm: number) => {
    const beat = 60 / bpm / STEP;
    return (
      sum(ECHOES.map(([beats, weight]) => weight * echo(beats * beat))) *
      Math.exp(-((Math.log2(bpm / 125) / 2) ** 2))
    );
  };
  const options = Array.from({ length: 1101 }, (_, i) => 70 + i / 10);
  const scores = options.map(score);
  return options[scores.indexOf(Math.max(...scores))]!;
}

/** Tempo, and the moment the song opens up: the biggest step from quiet to loud, set on its hit. */
export function analyse(full: number[], low: number[]) {
  const bass = onsets(low);
  const hits = onsets(full).map((v, i) => v + bass[i]!);
  const window = Math.round(2 / STEP);
  const level = full.map((v, i) => v + 2 * low[i]!);
  const rise = (i: number) =>
    mean(level.slice(i, i + window)) - mean(level.slice(Math.max(0, i - window), i));
  const spots = level
    .map((_, i) => i)
    .filter((i) => i % 8 === 0 && i * STEP > 1 && i + window / 2 < level.length);
  const step = spots.reduce((a, b) => (rise(b) > rise(a) ? b : a), spots[0] ?? 0);
  const near = Math.round(0.2 / STEP);
  const around = hits.map((_, i) => i).filter((i) => Math.abs(i - step) <= near);
  const hit = around.reduce((a, b) => (hits[b]! > hits[a]! ? b : a), step);
  return { bpm: Number(tempo(hits).toFixed(1)), drop: Number((hit * STEP).toFixed(2)) };
}

export async function listen(file: string) {
  return analyse(...(await Promise.all([loudness(file, "anull"), loudness(file, "lowpass=f=160")])));
}
