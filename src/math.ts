export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ramp = (x: number, from: number, to: number) => clamp((x - from) / (to - from));
export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
export const mean = (list: number[]) => sum(list) / (list.length || 1);

export const smooth = (x: number) => x * x * (3 - 2 * x);
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
export const overshoot = (x: number) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
