import assert from "node:assert/strict";
import { test } from "node:test";
import { STEP, analyse } from "../src/render/beat.ts";

/** Kicks on every beat and quiet hats between them, soft until the drop. */
function song(bpm: number, drop: number, seconds = 40) {
  const beat = 60 / bpm;
  const hit = (t: number, every: number, decay: number) =>
    Math.exp((-(((t - drop) % every) + every) % every) * decay);
  const times = Array.from({ length: Math.floor(seconds / STEP) }, (_, i) => i * STEP);
  const volume = (t: number) => (t >= drop - STEP / 2 ? 0.5 : 0.08);
  const low = times.map((t) => volume(t) * hit(t, beat, 22));
  return [low.map((v, i) => v + volume(times[i]!) * 0.2 * hit(times[i]! + beat / 2, beat, 90)), low] as const;
}

for (const [bpm, drop] of [
  [148, 3.04],
  [92, 8.1],
  [120, 5],
  [174, 11.03],
] as const) {
  test(`hears ${bpm} bpm and a drop at ${drop} s`, () => {
    const heard = analyse(...song(bpm, drop));
    const octave = Math.log2(heard.bpm / bpm);
    assert.ok(Math.abs(octave - Math.round(octave)) < 0.003, `heard ${heard.bpm}`);
    assert.ok(Math.abs(heard.drop - drop) < 0.03, `heard ${heard.drop}`);
  });
}
