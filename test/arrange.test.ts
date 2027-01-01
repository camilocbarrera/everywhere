import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, beside, overlap, type Box } from "../src/arrange.ts";

const frame: Box = { x: 540, y: 960, w: 1028, h: 1560 };
const label = (x: number, y: number): Box => ({ x, y, w: 260, h: 66 });
const boxes = (labels: Box[]) =>
  arrange(labels, frame, 19).flatMap((side, i) => (side ? beside(labels[i]!, side, 19) : []));

test("overlap of nested boxes is the smaller one", () => {
  assert.equal(overlap(label(540, 960), frame), 260 * 66);
  assert.equal(overlap(label(0, 0), label(300, 0)), 0);
});

test("neighbours lean away from each other", () => {
  const [left, right] = arrange([label(400, 900), label(600, 900)], frame, 19);
  assert.ok(left!.dx < 0 && right!.dx > 0);
});

test("names never touch, and the ones without room go unnamed", () => {
  const crowd = Array.from({ length: 24 }, (_, i) => label(430 + (i % 6) * 45, 900 + Math.floor(i / 6) * 45));
  const placed = boxes(crowd);
  assert.ok(placed.length > 3 && placed.length < crowd.length);
  placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => assert.ok(overlap(a, b) < a.w * a.h * 0.03)));
});

test("whoever is left out gets to choose first", () => {
  const port = [label(540, 900), label(560, 930), label(520, 960), label(545, 985)];
  assert.ok(arrange(port, frame, 19).every(Boolean));
});

test("names stay in the frame", () => {
  for (const [x, y] of [
    [40, 960],
    [1040, 960],
    [540, 190],
    [540, 1730],
  ] as const) {
    const [box] = boxes([label(x, y)]);
    assert.ok(box && overlap(box, frame) > box.w * box.h * 0.97, `${x},${y}`);
  }
});
