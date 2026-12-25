/* Hole Story - thread.js
 * Draws thread and fabric so that they look like thread and fabric.
 * Every stitch is painted on its own: shadow, dark sides, twisted strands, a light top, and dark ends where it dives into the cloth.
 */

import { sub, mul, add, mix, dist, unit, left, random, box } from './geometry.js';

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const tone = (c, k) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, k <= 1 ? v * k : v + (255 - v) * (k - 1))))).join()})`;
const LIGHT = -2.3; // the light comes from the top left

/** One piece of thread through some points. w = width in mm. The canvas must be scaled to millimetres. */
export function strand(ctx, pts, colour, w, px, seed = 1, dive = true) {
  const c = typeof colour === 'string' ? rgb(colour) : colour,
    r = random(seed * 7 + 3),
    a = pts[0],
    b = pts[pts.length - 1],
    d = unit(sub(b, a)),
    m = left(d),
    l = dist(a, b);
  const sheen = 0.9 + 0.13 * Math.abs(Math.sin(Math.atan2(d[1], d[0]) - LIGHT)) + (r() - 0.5) * 0.07;
  const line = (off, width, style, cut = 0) => {
    ctx.beginPath();
    const go = (p) => add(p, mul(m, off));
    if (pts.length === 2) {
      const p = go(mix(a, b, cut)),
        q = go(mix(b, a, cut));
      ctx.moveTo(...p);
      ctx.lineTo(...q);
    } else {
      ctx.moveTo(...go(pts[0]));
      for (let i = 1; i < pts.length - 1; i++) {
        const q = mix(pts[i], pts[i + 1], 0.5);
        ctx.quadraticCurveTo(...go(pts[i]), ...(i === pts.length - 2 ? go(b) : go(q)));
      }
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  line(0, w * 1.04, tone(c, 0.56 * sheen));
  line(0, w * 0.82, tone(c, 0.84 * sheen));
  if (w * px < 2.4) {
    line(-w * 0.1, w * 0.4, tone(c, 1.06 * sheen), 0.08);
    return;
  }
  // Three of the six strands lie on top.
  for (const [o, k] of [
    [-0.26, 1.14],
    [0.02, 1.02],
    [0.28, 0.9],
  ])
    line(w * (o + (r() - 0.5) * 0.06), w * 0.25, tone(c, k * sheen), 0.03 + r() * 0.05);
  if (w * px > 4) {
    ctx.globalAlpha = 0.5;
    line(-w * 0.24, w * 0.09, tone(c, 1.5), 0.14 + r() * 0.1);
    ctx.globalAlpha = 1;
    // The twist: small slanted marks.
    const n = Math.floor(l / (w * 1.5));
    ctx.lineWidth = w * 0.07;
    ctx.strokeStyle = tone(c, 0.62);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    if (pts.length === 2)
      for (let i = 1; i < n; i++) {
        const p = mix(a, b, (i + r() * 0.5) / n);
        ctx.moveTo(...add(p, add(mul(m, w * 0.4), mul(d, -w * 0.35))));
        ctx.lineTo(...add(p, add(mul(m, -w * 0.4), mul(d, w * 0.35))));
      }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (dive)
    for (const [p, s] of [
      [a, 1],
      [b, -1],
    ]) {
      const q = add(p, mul(d, s * -0.22 * w)),
        g = ctx.createRadialGradient(...q, 0, ...q, w * 0.62);
      g.addColorStop(0, 'rgba(10,12,24,.36)');
      g.addColorStop(1, 'rgba(10,12,24,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(...q, w * 0.62, 0, 7);
      ctx.fill();
    }
}

/** Points of the thread that can be seen for one stitch. */
export function visible(s) {
  if (s.k === 'loop') {
    const d = sub(s.b, s.a),
      m = left(unit(d)),
      w = s.w / 2,
      side = (k) => [
        s.a,
        add(mix(s.a, s.b, 0.32), mul(m, k * w * 0.75)),
        add(mix(s.a, s.b, 0.72), mul(m, k * w)),
        add(mix(s.a, s.b, 0.97), mul(m, k * w * 0.42)),
        s.b,
      ];
    return [side(1), side(-1), [mix(s.a, s.b, 0.95), add(s.b, mul(unit(d), 1.3))]];
  }
  if (s.k === 'hook')
    return [
      [s.a, s.c],
      [s.c, s.b],
    ];
  return [[s.a, s.b]];
}

/** Stitches number from..to of a list of groups. begin(group) is called before the first stitch of a group. */
export function drawStitches(ctx, groups, colours, px, { from = 0, to = Infinity, shadow = true, width = 1, begin = null } = {}) {
  let k = 0;
  for (const g of groups) {
    if (begin && k >= from && k < to) begin(g);
    const c = rgb(colours[g.thread]),
      w = (g.w || 1) * width,
      first = Math.max(0, from - k),
      last = Math.min(g.stitches.length, to - k);
    if (shadow && last > first) {
      ctx.save();
      ctx.translate(0.22 * w, 0.34 * w);
      ctx.strokeStyle = 'rgba(8,10,24,.30)';
      ctx.lineCap = 'round';
      ctx.lineWidth = w * 1.15;
      ctx.beginPath();
      for (let i = first; i < last; i++)
        if (g.stitches[i].k !== 'knot')
          for (const p of visible(g.stitches[i])) {
            ctx.moveTo(...p[0]);
            for (const q of p.slice(1)) ctx.lineTo(...q);
          }
      ctx.stroke();
      ctx.restore();
    }
    for (let i = first; i < last; i++) {
      const s = g.stitches[i];
      if (s.k === 'knot') knotAt(ctx, s.a, c, w * 1.05, px, i + 11 * k);
      else visible(s).forEach((p, j) => strand(ctx, p, c, w, px, i * 3 + j + k));
    }
    k += g.stitches.length;
    if (k >= to) break;
  }
}

function knotAt(ctx, p, c, w, px, seed) {
  const r = w * 0.98,
    spin = random(seed)() * 6;
  ctx.fillStyle = 'rgba(8,10,24,.34)';
  ctx.beginPath();
  ctx.arc(p[0] + 0.28 * w, p[1] + 0.4 * w, r * 1.06, 0, 7);
  ctx.fill();
  const g = ctx.createRadialGradient(p[0] - r * 0.35, p[1] - r * 0.4, r * 0.1, ...p, r);
  g.addColorStop(0, tone(c, 1.32));
  g.addColorStop(0.55, tone(c, 1));
  g.addColorStop(1, tone(c, 0.55));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(...p, r, 0, 7);
  ctx.fill();
  if (w * px > 3) {
    ctx.lineWidth = w * 0.1;
    ctx.strokeStyle = tone(c, 0.58);
    ctx.globalAlpha = 0.75;
    for (const [q, a, b] of [
      [0.62, 0, 4.4],
      [0.3, 1.6, 5.4],
    ]) {
      ctx.beginPath();
      ctx.arc(...p, r * q, spin + a, spin + b);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------- Fabric ---------- */

const tiles = new Map();
/** A small piece of fabric that repeats. Kinds: plain, linen, check, dots, stripe. 1 tile = 16 mm. */
function tile(kind, colour, make) {
  const key = kind + colour;
  if (tiles.has(key)) return tiles.get(key);
  const N = 192,
    k = N / 16,
    cv = make(N, N),
    g = cv.getContext('2d'),
    c = rgb(colour),
    r = random(5),
    im = g.createImageData(N, N),
    pale = c.map((v) => v + (255 - v) * 0.62);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const X = x / k,
        Y = y / k,
        i = Math.floor(x / 4),
        j = Math.floor(y / 4),
        over = (i + j) % 2,
        u = ((x % 4) - 1.5) / 2,
        v = ((y % 4) - 1.5) / 2;
      let q = c;
      if (kind === 'check') {
        const a = X % 8 < 4,
          b = Y % 8 < 4;
        q = a && b ? c : a || b ? c.map((s, n) => (s + pale[n]) / 2) : pale;
      }
      if (kind === 'dots') {
        const a = Math.hypot((X % 8) - 4, (Y % 8) - 4) < 1.25 || Math.hypot(((X + 4) % 8) - 4, ((Y + 4) % 8) - 4) < 1.25;
        q = a ? pale : c;
      }
      if (kind === 'stripe') q = X % 4 < 1.4 ? pale : c;
      const s = 0.9 + 0.16 * (over ? 1 - u * u : 1 - v * v) - 0.05 + (r() - 0.5) * 0.07;
      for (let n = 0; n < 3; n++) im.data[(y * N + x) * 4 + n] = q[n] * s;
      im.data[(y * N + x) * 4 + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  tiles.set(key, cv);
  return cv;
}

const trace = (ctx, polys) => {
  ctx.beginPath();
  for (const p of polys) {
    p.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
    ctx.closePath();
  }
};

export function cloth(ctx, polys, kind, colour, make, spin = 0) {
  const p = ctx.createPattern(tile(kind, colour, make), 'repeat');
  if (p.setTransform) {
    const s = 16 / 192,
      c = Math.cos(spin) * s,
      d = Math.sin(spin) * s;
    p.setTransform({ a: c, b: d, c: -d, d: c, e: 0, f: 0 });
  }
  trace(ctx, polys);
  ctx.fillStyle = p;
  ctx.fill();
}

/** The shade that the edge of a hole throws on whatever lies below. The canvas must be clipped to the hole. */
export function shade(ctx, holes, px, depth = 1) {
  const b = box(holes.flat()),
    m = 12;
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x0 - m, b.y0 - m, b.w + 2 * m, b.h + 2 * m);
  for (const h of holes) {
    h.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
    ctx.closePath();
  }
  ctx.fillStyle = '#0a0d1e';
  ctx.shadowColor = 'rgba(8,10,26,.85)';
  ctx.shadowBlur = 2.4 * px * depth;
  ctx.shadowOffsetX = 0.7 * px * depth;
  ctx.shadowOffsetY = 1.1 * px * depth;
  ctx.fill('evenodd');
  ctx.restore();
}

/** A patch that lies behind the cloth: it shows only through the holes, a little in the shade. */
export function behind(ctx, holes, kind, colour, make, px) {
  ctx.save();
  cloth(ctx, holes, kind, colour, make, 0.06);
  ctx.clip();
  shade(ctx, holes, px);
  ctx.restore();
}

/** A patch cut to a shape that lies on top of the cloth. */
export function onTop(ctx, polys, kind, colour, make, px) {
  ctx.save();
  ctx.shadowColor = 'rgba(6,8,20,.6)';
  ctx.shadowBlur = 1.1 * px;
  ctx.shadowOffsetX = 0.25 * px;
  ctx.shadowOffsetY = 0.5 * px;
  trace(ctx, polys);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
  ctx.save();
  cloth(ctx, polys, kind, colour, make, -0.05);
  ctx.clip();
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  trace(ctx, polys);
  ctx.stroke();
  ctx.restore();
}

/** Draws a whole piece of work in the order in which it is made: patch behind, then shapes and stitches. */
export function drawWork(ctx, d, holes, make, px, { from = 0, to = Infinity, patch = true } = {}) {
  if (!from && patch && d.patch) behind(ctx, holes, 'plain', d.patch.colour, make, px);
  drawStitches(ctx, d.groups, d.colours, px, {
    from,
    to,
    begin: (g) => {
      if (g.patch === undefined) return;
      const q = d.top[g.patch];
      onTop(ctx, q.polys, q.cloth, d.colours[q.colour], make, px);
    },
  });
}
