/* Hole Story - stitches.js
 * The sewing stitches. Each function returns a list of stitches in the order a hand would sew them.
 *
 * A stitch is { a, b }: the needle comes up at a and goes down at b. Some have a kind k:
 *   loop  up at a, down at a again, a tiny stitch holds the loop at b  (lazy daisy)
 *   knot  up at a, the thread is wound twice around the needle, down beside a  (French knot)
 *   hook  up at a, down at b, the thread is caught at c  (blanket stitch)
 */

import {
  add,
  sub,
  mul,
  dist,
  polar,
  unit,
  left,
  turn,
  clamp,
  box,
  inside,
  length,
  along,
  resample,
  perimeter,
  random,
} from './geometry.js';

export const LONGEST = 8.5; // a longer stitch would catch on fingers and rings
export const SHORTEST = 1.2;

/** The straight pieces of a line that lie inside an outline (and outside the cut-outs). */
function spans(y, polys) {
  const xs = [];
  for (const poly of polys)
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const p = poly[i],
        q = poly[j];
      if (p[1] > y !== q[1] > y) xs.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
    }
  xs.sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}

/** Fills an area with rows of stitches. Narrow rows are one stitch, wide rows are laid like bricks.
 *  bend(p) can push the rows out of straight so that they follow a round body. */
export function fill(poly, { angle = 0, gap = 1, len = 6, without = [], seed = 1, wobble = 0.28, bend = null, satin = LONGEST } = {}) {
  const c = [0, 0],
    r = random(seed),
    to = (p) => turn(p, -angle, c),
    back = (p) => turn(p, angle, c),
    shapes = [poly, ...without].map((q) => q.map((p) => to(bend ? bend(p, -1) : p)));
  const b = box(shapes.flat()),
    n = Math.max(1, Math.round(b.h / gap)),
    step = b.h / n,
    bricks = [0, 0.5, 0.25, 0.75],
    rows = [];
  for (let i = 0; i < n; i++) {
    const y = b.y0 + (i + 0.5) * step;
    for (const [x0, x1] of spans(y, shapes)) {
      const w = x1 - x0,
        a = x0 + wobble * (r() - 0.5),
        z = x1 + wobble * (r() - 0.5);
      if (w < SHORTEST) continue;
      const cuts = [a];
      if (w > satin) {
        const m = Math.max(2, Math.round(w / len)),
          l = w / m,
          o = (bricks[i % 4] - 0.375) * l;
        for (let k = 1; k <= m; k++) {
          const x = x0 + k * l + o + (r() - 0.5) * l * 0.2;
          if (x - cuts[cuts.length - 1] > 1.7 && z - x > 1.7) cuts.push(x);
        }
        cuts.push(z);
        for (let k = cuts.length - 1; k > 0; k--) if (cuts[k] - cuts[k - 1] > LONGEST) cuts.splice(k, 0, (cuts[k] + cuts[k - 1]) / 2);
      } else cuts.push(z);
      rows.push({ y, i, cuts });
    }
  }
  // Sew neighbouring rows one after the other, so that the thread never has to travel far on the back.
  const out = [],
    left0 = new Set(rows.keys());
  let at = null;
  while (left0.size) {
    let best = -1,
      score = Infinity;
    for (const k of left0) {
      const q = rows[k],
        d = at ? Math.abs(q.y - at[1]) + 0.4 * Math.min(Math.abs(q.cuts[0] - at[0]), Math.abs(q.cuts[q.cuts.length - 1] - at[0])) : q.i;
      if (d < score) {
        score = d;
        best = k;
      }
    }
    left0.delete(best);
    const { y, cuts } = rows[best],
      flip = at && Math.abs(cuts[cuts.length - 1] - at[0]) < Math.abs(cuts[0] - at[0]),
      list = flip ? [...cuts].reverse() : cuts;
    if (list.length === 2) out.push({ a: [list[0], y], b: [list[1], y] });
    else for (let k = 1; k < list.length; k++) out.push({ a: [list[k], y], b: [list[k - 1], y] }); // back stitch: neighbours share a hole
    at = [out[out.length - 1].b[0], y];
    if (list.length > 2) at = [list[list.length - 1], y];
  }
  return out.map((s) => ({ a: place(s.a), b: place(s.b) }));
  function place(p) {
    const q = back(p);
    return bend ? bend(q, 1) : q;
  }
}

/** Stitches side by side from one edge to the other: stems, stripes, borders. */
export function band(one, two, gap = 1) {
  const n = Math.max(1, Math.round(Math.max(length(one), length(two)) / gap)),
    out = [];
  for (let i = 0; i <= n; i++) {
    const p = along(one, i / n).p,
      q = along(two, i / n).p;
    if (dist(p, q) < SHORTEST * 0.7) continue;
    out.push(i % 2 ? { a: q, b: p } : { a: p, b: q });
  }
  return out;
}

/** A line of constant or changing width, covered from side to side. width(t) is the full width at t = 0..1. */
export function rope(line, width, gap = 1, lean = 0.0) {
  const n = Math.max(1, Math.round(length(line) / gap)),
    out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      w = (typeof width === 'function' ? width(t) : width) / 2;
    if (w * 2 < SHORTEST) continue;
    const { p, d } = along(line, t),
      m = left(d),
      p1 = add(add(p, mul(m, w)), mul(d, lean * w)),
      p2 = add(add(p, mul(m, -w)), mul(d, -lean * w));
    out.push(i % 2 ? { a: p2, b: p1 } : { a: p1, b: p2 });
  }
  return out;
}

/** Back stitch: a line without gaps. */
export function back(line, step = 2.6, closed = false) {
  const l = closed ? perimeter(line) : length(line),
    n = Math.max(closed ? 3 : 1, Math.round(l / step)),
    p = resample(line, closed ? n : n + 1, closed),
    out = [];
  if (closed) p.push(p[0]);
  for (let i = 1; i < p.length; i++) out.push({ a: p[i], b: p[i - 1] });
  return out;
}

/** Running stitch: up, down, up, down, with a gap between the stitches. */
export function run(line, step = 3.2, space = 1.7, closed = false) {
  const l = closed ? perimeter(line) : length(line),
    n = Math.max(1, Math.round((l + (closed ? 0 : space)) / (step + space))),
    unitLen = (l + (closed ? 0 : space)) / n,
    on = (unitLen * step) / (step + space),
    path = closed ? [...line, line[0]] : line,
    out = [];
  for (let i = 0; i < n; i++) out.push({ a: along(path, (i * unitLen) / l).p, b: along(path, (i * unitLen + on) / l).p });
  return out;
}

/** A leaf or petal: stitches from the edge to the middle, left and right in turn (fishbone stitch). */
export function leaf(root, tip, width, gap = 1.1, belly = 0.45, slant = 0.9) {
  const d = sub(tip, root),
    l = Math.hypot(...d),
    u = unit(d),
    m = left(u),
    n = Math.max(3, Math.round(l / gap / 1.05)),
    out = [];
  const half = (t) => (width / 2) * Math.pow(Math.sin(Math.PI * Math.pow(clamp(t, 0, 1), Math.log(0.5) / Math.log(belly))), 0.85);
  out.push({ a: tip, b: add(tip, mul(u, -Math.min(l * 0.3, 4))) });
  for (let i = 1; i < n; i++) {
    const t = 1 - i / n,
      h = half(t);
    if (h < 0.55) continue;
    const mid = Math.max(0.02, t - (slant * h) / l);
    for (const s of i % 2 ? [1, -1] : [-1, 1])
      out.push({ a: add(add(root, mul(u, t * l)), mul(m, s * h)), b: add(add(root, mul(u, mid * l)), mul(m, -s * 0.25)) });
  }
  return out;
}

/** Outline of the same leaf, for a fabric patch or to trace. */
export function leafShape(root, tip, width, belly = 0.45) {
  const d = sub(tip, root),
    l = Math.hypot(...d),
    u = unit(d),
    m = left(u),
    a = [],
    b = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      h = (width / 2) * Math.pow(Math.sin(Math.PI * Math.pow(t, Math.log(0.5) / Math.log(belly))), 0.85) || 0,
      p = add(root, mul(u, t * l));
    a.push(add(p, mul(m, h)));
    b.unshift(add(p, mul(m, -h)));
  }
  return [...a, ...b.slice(1, -1)];
}

/** Lazy daisy: one loop. */
export const loop = (root, tip, width = 0) => [{ k: 'loop', a: root, b: tip, w: width || dist(root, tip) * 0.42 }];

export const knot = (p) => [{ k: 'knot', a: p, b: add(p, [0.5, 0.3]) }];

/** Straight stitches that cross in one point. */
export function star(p, r, rays = 4, spin = 0) {
  const out = [];
  for (let i = 0; i < rays; i++) {
    const t = spin + (i * Math.PI) / rays,
      k = i % 2 ? 0.68 : 1;
    out.push({ a: polar(p, r * k, t), b: polar(p, r * k, t + Math.PI) });
  }
  return out;
}

export const cross = (p, r, spin = 0) =>
  star(p, r, 2, spin + Math.PI / 4).map((s, i) =>
    i ? { a: polar(p, r, spin + (3 * Math.PI) / 4), b: polar(p, r, spin - Math.PI / 4) } : s,
  );

/** Blanket stitch around the edge of a patch: the thread lies along the edge and every step goes in. */
export function blanket(poly, depth = 3.2, step = 3, inwards = true) {
  const n = Math.max(6, Math.round(perimeter(poly) / step)),
    p = resample(poly, n, true),
    out = [],
    s = inwards ? 1 : -1;
  const sign = inside(add(p[0], mul(left(unit(sub(p[1], p[n - 1]))), 0.4)), poly) ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const m = left(unit(sub(p[(i + 1) % n], p[(i + n - 1) % n])));
    out.push({ k: 'hook', a: p[i], b: add(p[(i + 1) % n], mul(m, sign * s * depth)), c: p[(i + 1) % n] });
  }
  return out;
}

/** Herringbone: crossing stitches that pull the two sides of a tear together. */
export function herring(line, width, step = 3.4) {
  const l = length(line),
    n = Math.max(2, Math.round(l / step)),
    out = [],
    w = (t) => (typeof width === 'function' ? width(t) : width) / 2;
  const side = (t, s) => {
    const { p, d } = along(line, t);
    return add(p, mul(left(d), s * w(t)));
  };
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1;
    out.push({ a: side(i / n, s), b: side(Math.min(1, (i + 1.35) / n), -s) });
  }
  return out;
}

/** Puts pieces in an order in which the thread travels less: always go on with the nearest one. */
export function nearest(lists, from = null) {
  const rest = lists.filter((l) => l.length),
    out = [];
  let at = from || (rest[0] && rest[0][0].a);
  while (rest.length) {
    let k = 0,
      d = Infinity;
    rest.forEach((l, i) => {
      const e = dist(l[0].a, at);
      if (e < d) {
        d = e;
        k = i;
      }
    });
    const [l] = rest.splice(k, 1);
    out.push(...l);
    at = l[l.length - 1].b;
  }
  return out;
}

/** Thread needed on the front and the back, in millimetres, for one full strand of six. */
export function thread(stitches) {
  let s = 0,
    at = null;
  for (const q of stitches) {
    if (at) s += Math.min(12, dist(at, q.a));
    s +=
      q.k === 'loop'
        ? 2.6 * dist(q.a, q.b) + 3
        : q.k === 'knot'
          ? 14
          : q.k === 'hook'
            ? dist(q.a, q.c) + dist(q.c, q.b) * 2
            : dist(q.a, q.b);
    at = q.k === 'loop' ? q.b : q.b;
  }
  return s * 1.12;
}

/** Minutes for somebody who has not sewn much. */
export const minutes = (stitches) => stitches.reduce((s, q) => s + ({ loop: 24, knot: 26, hook: 14 }[q.k] || 9.5), 0) / 60;
