/* Hole Story - letters.js
 * Embroiders words. A letter is drawn once with a font, its outline is traced, and the outline is filled
 * with satin stitches, so every language that the font can write can be sewn.
 */

import { Field } from './geometry.js';
import { soften } from './vision.js';
import { fill } from './stitches.js';
import { drawStitches } from './thread.js';

const known = new Map(),
  BIG = 120;

/** Stitches of one letter. One em is 1; the base line is y = 0. */
function letter(ch, font, gap, angle, make) {
  const key = ch + font + gap + angle;
  if (known.has(key)) return known.get(key);
  const cv = make(BIG * 1.9, BIG * 2.1),
    g = cv.getContext('2d', { willReadFrequently: true }),
    x0 = BIG * 0.35,
    y0 = BIG * 1.45,
    { width: w, height: h } = cv;
  g.font = font.replace('$', BIG);
  g.fillStyle = '#000';
  g.fillText(ch, x0, y0);
  const a = g.getImageData(0, 0, w, h).data,
    v = new Float32Array(w * h),
    f = Object.create(Field.prototype);
  let any = false;
  for (let i = 0; i < v.length; i++) {
    v[i] = 1 - a[i * 4 + 3] / 127.5;
    any = any || v[i] < 0;
  }
  let out = [];
  if (any) {
    Object.assign(f, { w, h, cell: 1, x0: 0.5, y0: 0.5, v: soften(v, w, h, 1, 1) });
    const loops = f.contour(0).map((l) => l.filter((_, i) => i % 2 === 0).map(([x, y]) => [(x - x0) / BIG, (y - y0) / BIG]));
    const k = 100;
    out = fill(
      loops[0].map(([x, y]) => [x * k, y * k]),
      {
        angle,
        gap: gap * k,
        without: loops.slice(1).map((l) => l.map(([x, y]) => [x * k, y * k])),
        len: gap * k * 7,
        satin: 60,
        wobble: gap * k * 0.25,
        seed: ch.charCodeAt(0),
      },
    ).map((s) => ({ a: [s.a[0] / k, s.a[1] / k], b: [s.b[0] / k, s.b[1] / k] }));
  }
  known.set(key, out);
  return out;
}

/** Lays out words in lines and returns the stitches of every line, in units of the font size. */
export function sew(text, { font, width = Infinity, gap = 0.055, angle = -0.5, line = 1.12, align = 'left' }, make) {
  const g = make(8, 8).getContext('2d');
  g.font = font.replace('$', 100);
  const size = (s) => g.measureText(s).width / 100,
    lines = [];
  let now = '';
  for (const word of text.split(' ')) {
    const t = now ? now + ' ' + word : word;
    if (now && size(t) > width) {
      lines.push(now);
      now = word;
    } else now = t;
  }
  lines.push(now);
  const wide = Math.max(...lines.map(size)),
    out = [];
  lines.forEach((l, n) => {
    const chars = [...l],
      shift = align === 'center' ? (wide - size(l)) / 2 : 0;
    chars.forEach((ch, i) => {
      if (ch === ' ') return;
      const x = shift + size(chars.slice(0, i + 1).join('')) - size(ch),
        y = n * line;
      for (const s of letter(ch, font, gap, angle, make)) out.push({ a: [s.a[0] + x, s.a[1] + y], b: [s.b[0] + x, s.b[1] + y] });
    });
  });
  return { stitches: out, lines, width: wide, height: (lines.length - 1) * line + 1.3, gap };
}

/** Draws sewn words; size = font size in pixels. */
export function paint(ctx, sewn, x, y, size, colour, px = 1, upto = Infinity, from = 0) {
  ctx.save();
  ctx.translate(x, y);
  const w = sewn.gap * 1.06,
    k = size;
  ctx.scale(k * w, k * w);
  const s =
    sewn.at === w
      ? sewn.scaled
      : ((sewn.at = w), (sewn.scaled = sewn.stitches.map((q) => ({ a: [q.a[0] / w, q.a[1] / w], b: [q.b[0] / w, q.b[1] / w] }))));
  drawStitches(ctx, [{ thread: 0, stitches: s }], [colour], k * w * px, { from, to: upto });
  ctx.restore();
}
