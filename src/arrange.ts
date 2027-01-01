import { clamp, mean, sum } from "./math.ts";

export type Box = { x: number; y: number; w: number; h: number };
export type Side = { dx: number; dy: number };

const SIDES: Side[] = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: 1, dy: -0.6 },
  { dx: -1, dy: -0.6 },
  { dx: 1, dy: 0.6 },
  { dx: -1, dy: 0.6 },
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
];

/** Centre of a label that sits on one side of a point. */
export const beside = ({ x, y, w, h }: Box, { dx, dy }: Side, gap: number): Box => ({
  x: x + dx * (w / 2 + gap),
  y: y + dy * (h / 2 + gap),
  w,
  h,
});

const shared = (a: number, b: number, gap: number) =>
  Math.max(0, Math.min(a, b, (a + b) / 2 - Math.abs(gap)));

export const overlap = (a: Box, b: Box) => shared(a.w, b.w, a.x - b.x) * shared(a.h, b.h, a.y - b.y);

/** Gives each label a side of its point, away from the crowd, in the order they ask. */
function seat(order: number[], labels: Box[], frame: Box, gap: number) {
  const dots = labels.map(({ x, y }) => ({ x, y, w: 8, h: 8 }));
  const crowd = { x: mean(labels.map((l) => l.x)), y: mean(labels.map((l) => l.y)) };
  const taken: Box[] = [];
  const sides: (Side | undefined)[] = labels.map(() => undefined);
  for (const i of order) {
    const label = labels[i]!;
    const area = label.w * label.h;
    const away = Math.atan2(label.y - crowd.y, label.x - crowd.x);
    const options = SIDES.map((side) => {
      const box = beside(label, side, gap);
      const roomy = { ...box, w: box.w + 12, h: box.h + 12 };
      const clash =
        sum([...taken, ...dots].map((other) => overlap(roomy, other))) + area - overlap(box, frame);
      const inward = 1 - Math.cos(Math.atan2(side.dy, side.dx) - away);
      return { side, box, clash, cost: clash + inward * area * 0.01 };
    });
    const best = options.reduce((a, b) => (b.cost < a.cost ? b : a));
    if (best.clash > area * 0.02) continue;
    taken.push(best.box);
    sides[i] = best.side;
  }
  return sides;
}

/**
 * Seats as many labels as it can. The ones left out ask first in the next round.
 * Whoever still has no room gets no side: an unnamed dot reads better than two names on top of each other.
 */
export function arrange(labels: Box[], frame: Box, gap: number): (Side | undefined)[] {
  let order = labels.map((_, i) => i);
  let best = seat(order, labels, frame, gap);
  for (let round = 0; round < 12 && best.includes(undefined); round++) {
    const sides = seat(order, labels, frame, gap);
    if (sides.filter(Boolean).length > best.filter(Boolean).length) best = sides;
    order = [...order.filter((i) => !sides[i]), ...order.filter((i) => sides[i])];
  }
  return best;
}

export function keepInside(box: Box, frame: Box): Box {
  const [x, y] = [(frame.w - box.w) / 2, (frame.h - box.h) / 2];
  return { ...box, x: clamp(box.x, frame.x - x, frame.x + x), y: clamp(box.y, frame.y - y, frame.y + y) };
}
