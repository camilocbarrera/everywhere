import { FRAME } from "../view.ts";
import { beside, keepInside, type Box, type Side } from "../arrange.ts";
import { clamp, ramp, smooth } from "../math.ts";
import type { Pixel } from "./lens.ts";

export const SCREEN: Box = {
  x: FRAME.width / 2,
  y: FRAME.height / 2,
  w: FRAME.width - 52,
  h: FRAME.height - 360,
};
const FLAG = { w: 1.12, h: 0.8, gap: 0.34 };
const sans = (size: number) => `600 ${size}px Inter`;
const display = (size: number) => `700 ${size}px "Sofia Sans Condensed"`;

export type Tag = { name: string; country?: string };
export type TagStyle = { at: Pixel; side: Side; size: number; alpha: number; tint: string; pop: number };
export type Ink = Awaited<ReturnType<typeof createInk>>;

export async function createInk(canvas: HTMLCanvasElement, words: string[], codes: string[]) {
  const ctx = canvas.getContext("2d")!;
  const flags = new Map<string, HTMLImageElement>();
  await Promise.all([
    document.fonts.load(sans(50), words.join("")),
    document.fonts.load(display(50), words.join("")),
    ...[...new Set(codes)].map(async (code) => {
      const image = new Image(640, 480);
      image.src = `/flags/${code}.svg`;
      await image.decode();
      flags.set(code, image);
    }),
  ]);

  const save = (draw: () => void) => {
    ctx.save();
    draw();
    ctx.restore();
  };
  const glow = (color: string, blur: number) => Object.assign(ctx, { shadowColor: color, shadowBlur: blur });

  function flag(code: string, x: number, y: number, w: number, h: number) {
    save(() => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, h * 0.14);
      ctx.clip();
      ctx.drawImage(flags.get(code)!, x, y, w, h);
    });
  }

  /** How far a point is past the edges, counting the strips where apps put their buttons. */
  const offFrame = ([x, y]: Pixel) => Math.max(-x, x - FRAME.width, 100 - y, y - (FRAME.height - 120));

  function measure({ name, country }: Tag, size: number) {
    ctx.font = sans(size);
    const badge = country ? size * (FLAG.w + FLAG.gap) : 0;
    return { w: size + badge + ctx.measureText(name).width, h: size * 1.75, badge };
  }

  return {
    ctx,
    measure,

    cover(image: CanvasImageSource & { width: number; height: number }, zoom = 1) {
      const k = Math.max(FRAME.width / image.width, FRAME.height / image.height) * zoom;
      const [w, h] = [image.width * k, image.height * k];
      ctx.drawImage(image, (FRAME.width - w) / 2, (FRAME.height - h) / 2, w, h);
    },

    shade(strength: number) {
      const fade = ctx.createLinearGradient(0, 0, 0, FRAME.height);
      for (const [at, alpha] of [
        [0, strength],
        [0.3, 0],
        [0.72, 0],
        [1, strength],
      ] as const) {
        fade.addColorStop(at, `rgba(0,0,0,${alpha})`);
      }
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, FRAME.width, FRAME.height);
    },

    trail(points: (Pixel | undefined)[], color: string) {
      save(() => {
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.beginPath();
        points.forEach((p, i) => p && (points[i - 1] ? ctx.lineTo(...p) : ctx.moveTo(...p)));
        for (const [width, stroke, alpha] of [
          [12, "#000", 0.22],
          [7.5, color, 1],
        ] as const) {
          Object.assign(ctx, { lineWidth: width, strokeStyle: stroke, globalAlpha: alpha });
          ctx.stroke();
        }
      });
    },

    shadow([x, y]: Pixel, size: number, alpha: number) {
      save(() => {
        Object.assign(ctx, { filter: "blur(14px)", globalAlpha: alpha, fillStyle: "#000" });
        ctx.beginPath();
        ctx.ellipse(x, y, size * 0.3, size * 0.145, 0, 0, 7);
        ctx.fill();
      });
    },

    dot([x, y]: Pixel) {
      save(() => {
        glow("rgba(0,0,0,.7)", 8);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, 7);
        ctx.fill();
      });
    },

    ripple([x, y]: Pixel, k: number) {
      if (k <= 0 || k >= 1) return;
      save(() => {
        Object.assign(ctx, { globalAlpha: 1 - k, strokeStyle: "#fff", lineWidth: 7 * (1 - k) + 2 });
        ctx.beginPath();
        ctx.ellipse(x, y, 14 + 62 * k, (14 + 62 * k) * 0.68, 0, 0, 7);
        ctx.stroke();
      });
    },

    tag(tag: Tag, { at: [x, y], side, size, alpha, tint, pop }: TagStyle) {
      const visible = alpha * (1 - ramp(offFrame([x, y]), 40, 220));
      if (visible <= 0.01) return;
      const { w, h, badge } = measure(tag, size);
      const box = keepInside(beside({ x, y, w, h }, side, size * 0.5), SCREEN);
      save(() => {
        ctx.translate(box.x, box.y);
        ctx.scale(pop, pop);
        ctx.translate(-w / 2, -h / 2);
        Object.assign(ctx, { globalAlpha: visible * 0.45, fillStyle: tint });
        ctx.beginPath();
        ctx.roundRect(0, 0, w, h, size * 0.3);
        ctx.fill();
        ctx.globalAlpha = visible;
        if (tag.country) flag(tag.country, size / 2, (h - size * FLAG.h) / 2, size * FLAG.w, size * FLAG.h);
        glow("rgba(0,0,0,.6)", size * 0.22);
        Object.assign(ctx, { font: sans(size), textBaseline: "middle", fillStyle: "#fff" });
        ctx.fillText(tag.name, size / 2 + badge, h / 2 + size * 0.04);
      });
    },

    /** The label of the fall, typed in and out letter by letter. */
    marquee({ name, country }: Tag, enter: number, leave: number) {
      if (enter <= 0 || leave >= 1) return;
      const letters = [...name];
      const order = (k: number, i: number) => smooth(clamp(k * 2 - i / (letters.length + 1)));
      const alpha = (i: number) => order(enter, i) * (1 - order(leave, i));
      save(() => {
        glow("rgba(0,0,0,.55)", 16);
        Object.assign(ctx, { textBaseline: "middle", fillStyle: "#fff", font: sans(76) });
        const size = Math.min(76, (76 * 860) / ctx.measureText(name).width);
        ctx.font = sans(size);
        const badge = country ? size * 1.47 : 0;
        const left = (FRAME.width - ctx.measureText(name).width - badge) / 2;
        ctx.globalAlpha = alpha(0);
        if (country) flag(country, left, 1480 - size * 0.41, size * 1.13, size * 0.82);
        letters.forEach((letter, i) => {
          ctx.globalAlpha = alpha(i + 1);
          ctx.fillText(letter, left + badge + ctx.measureText(letters.slice(0, i).join("")).width, 1483);
        });
      });
    },

    distance(amount: string, unit: string, [x, y]: Pixel, aside: boolean, alpha: number) {
      const visible = alpha * (1 - ramp(offFrame([x, y]), -100, 0));
      if (visible <= 0.01) return;
      save(() => {
        glow("rgba(0,0,0,.9)", 16);
        Object.assign(ctx, {
          globalAlpha: visible,
          textBaseline: "middle",
          fillStyle: "#fff",
          font: sans(34),
        });
        const small = ctx.measureText(unit).width;
        ctx.font = sans(66);
        const w = ctx.measureText(amount).width + 10 + small;
        const left = clamp(aside ? x - w - 44 : x - w / 2, 30, FRAME.width - 30 - w);
        const line = aside ? y : y + 78;
        for (let pass = 0; pass < 2; pass++) {
          ctx.font = sans(66);
          ctx.fillText(amount, left, line);
          ctx.font = sans(34);
          ctx.fillText(unit, left + w - small, line + 11);
        }
      });
    },

    title(lines: string[], alpha: number) {
      if (alpha <= 0) return;
      save(() => {
        ctx.font = display(98);
        const size = Math.min(98, (98 * 980) / Math.max(...lines.map((line) => ctx.measureText(line).width)));
        Object.assign(ctx, {
          globalAlpha: alpha,
          font: display(size),
          textAlign: "center",
          lineJoin: "round",
        });
        Object.assign(ctx, { lineWidth: size * 0.174, strokeStyle: "#000", fillStyle: "#fff" });
        const baseline = (i: number) => 1318 + (i - (lines.length - 1) / 2) * size * 1.02;
        lines.forEach((line, i) => ctx.strokeText(line, FRAME.width / 2, baseline(i)));
        lines.forEach((line, i) => ctx.fillText(line, FRAME.width / 2, baseline(i)));
      });
    },

    credit(text: string) {
      save(() => {
        Object.assign(ctx, { font: sans(19), fillStyle: "#fff", globalAlpha: 0.5, textAlign: "center" });
        ctx.fillText(text, FRAME.width / 2, FRAME.height - 30);
      });
    },
  };
}
