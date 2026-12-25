/* Hole Story - denim.js
 * The page is a piece of denim. It is woven here, thread by thread, and visitors may tear it:
 * every tear is read like a hole in a photo and mended with a picture.
 */

import { TAU, add, sub, mul, dist, box, inside, length, resample, hull, unit, left, random, clamp, curve } from './geometry.js';
import { read, rank } from './motifs.js';
import { strand, drawStitches, drawWork, shade } from './thread.js';

export const canvas = (w, h) =>
  Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

/** A piece of denim that repeats without a seam: blue threads run down, white threads run across,
 *  each blue thread goes over three white ones and under the fourth. */
export function weave(N = 512, seed = 5) {
  const cv = canvas(N, N),
    g = cv.getContext('2d'),
    im = g.createImageData(N, N),
    warps = N / 4,
    wefts = 96,
    r = random(seed),
    tone = Float32Array.from({ length: warps }, () => r() - 0.5),
    wt = Float32Array.from({ length: wefts }, () => r() - 0.5);
  // Long soft streaks, as washing leaves them. The grid wraps around.
  const field = (nx, ny) => {
    const v = Float32Array.from({ length: nx * ny }, () => r() - 0.5),
      s = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const X = (x / N) * nx,
        Y = (y / N) * ny,
        i = X | 0,
        j = Y | 0,
        a = s(X - i),
        b = s(Y - j),
        k = (p, q) => v[(q % ny) * nx + (p % nx)];
      return (k(i, j) * (1 - a) + k(i + 1, j) * a) * (1 - b) + (k(i, j + 1) * (1 - a) + k(i + 1, j + 1) * a) * b;
    };
  };
  const wide = field(5, 3),
    streak = field(64, 4),
    slub = field(warps, 16);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (x / 4) | 0,
        Y = (y / N) * wefts,
        j = Y | 0,
        u = (x % 4) / 1.5 - 1,
        v = (Y - j) * 2 - 1,
        k = (i + j) % 4,
        o = (y * N + x) * 4;
      const wash = 0.3 + 0.34 * wide(x, y) + 0.22 * streak(x, y);
      let c;
      if (k) {
        const along = ((k - 1) * 2 + v + 1) / 3 - 1,
          crown = Math.exp(-u * u * 1.1 - along * along * 0.8),
          t = clamp(wash * (0.35 + 0.8 * crown) + 0.1 * tone[i] + 0.16 * slub(x, y), 0, 1),
          s = 0.8 + 0.26 * Math.sqrt(Math.max(0, 1 - u * u * 0.8)) - 0.16 * Math.max(0, Math.abs(along) - 0.7) * 3;
        c = [36 + 70 * t, 58 + 78 * t, 100 + 78 * t].map((q) => q * s);
      } else {
        const s = 0.6 + 0.26 * Math.sqrt(Math.max(0, 1 - v * v * 0.8)) + 0.1 * wt[j] - 0.22 * Math.abs(u) ** 3 + 0.1 * wash;
        c = [158, 172, 190].map((q) => q * s);
      }
      for (let q = 0; q < 3; q++) im.data[o + q] = c[q] + (r() - 0.5) * 7;
      im.data[o + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  return cv;
}

/** Draws a hole: worn cloth around it, white paper below, threads that still hang on. The canvas is scaled to millimetres. */
export function wound(ctx, poly, px, seed = 1, open = 1) {
  const r = random(seed),
    path = () => {
      ctx.beginPath();
      poly.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
      ctx.closePath();
    },
    b = box(poly);
  ctx.save();
  ctx.lineJoin = 'round';
  for (const [w, a] of [
    [7, 0.05],
    [4.8, 0.07],
    [3, 0.1],
    [1.4, 0.16],
  ]) {
    path();
    ctx.lineWidth = w;
    ctx.strokeStyle = `rgba(196,212,232,${a})`;
    ctx.stroke();
  }
  path();
  ctx.fillStyle = '#E9E6DD';
  ctx.fill();
  ctx.save();
  ctx.clip();
  shade(ctx, [poly], px, 0.9);
  ctx.restore();
  const pull = (a, c, sag, n = 9) => {
    const m = left(unit(sub(c, a))),
      k = [sag, (r() - 0.5) * 0.4, (r() - 0.5) * 0.3];
    return Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return add(
        [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t],
        mul(m, k[0] * 4 * t * (1 - t) + k[1] * Math.sin(TAU * t) + k[2] * Math.sin(1.5 * TAU * t)),
      );
    });
  };
  const loose = [];
  for (let y = b.y0 + 0.4; y < b.y1; y += 0.66) {
    const xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const p = poly[i],
        q = poly[j];
      if (p[1] > y !== q[1] > y) xs.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const w = xs[k + 1] - xs[k];
      if (w < 1.4 || r() > 0.84 * open) continue;
      const a = [xs[k] - 0.7, y + (r() - 0.5) * 0.3],
        c = [xs[k + 1] + 0.7, y + (r() - 0.5) * 0.3];
      if (r() < 0.2) {
        const t = 0.2 + r() * 0.4;
        loose.push(
          [pull(a, [xs[k] + w * t, y + r() * 2.4], (r() - 0.5) * 1.4), 0],
          [pull(c, [xs[k + 1] - w * (1 - t) * (0.5 + r() * 0.4), y + r() * 2.2], (r() - 0.5) * 1.4), 0],
        );
      } else loose.push([pull(a, c, (r() - 0.3) * 0.09 * Math.min(w, 16)), 0]);
    }
  }
  const total = poly.reduce((l, p, i) => l + dist(p, poly[(i + 1) % poly.length]), 0);
  for (let t = 0; t < total; t += 0.5 + r() * 0.7) {
    let i = 0,
      s = t;
    while (s > dist(poly[i], poly[(i + 1) % poly.length])) {
      s -= dist(poly[i], poly[(i + 1) % poly.length]);
      i = (i + 1) % poly.length;
    }
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      d = unit(sub(q, p)),
      at = add(p, mul(d, s));
    let m = left(d);
    if (!inside(add(at, mul(m, 0.3)), poly)) m = mul(m, -1);
    const a = (r() - 0.5) * 1.3,
      e = [m[0] * Math.cos(a) - m[1] * Math.sin(a), m[0] * Math.sin(a) + m[1] * Math.cos(a)],
      l = 0.5 - Math.log(1 - r() * 0.95) * 0.62;
    loose.push([pull(add(at, mul(e, -0.6)), add(at, mul(e, l)), (r() - 0.5) * l * 0.5, 6), r() < 0.4 ? 1 : 0]);
  }
  for (const [p, blue] of loose) strand(ctx, p, blue ? [92, 122, 162] : [226, 230, 230], blue ? 0.26 : 0.34, px, 1, false);
  ctx.restore();
}

/** Makes a hole from what a finger did. path is in millimetres. */
export function ripped(path, seed) {
  const r = random(seed),
    l = length(path),
    b = box(path),
    wide = Math.hypot(b.w, b.h);
  const ragged = (c, a, bb, t) => {
    const k = Array.from({ length: 9 }, (_, i) => [((r() - 0.5) * 0.34) / (i + 2) ** 0.8, r() * TAU]),
      n = 60;
    return Array.from({ length: n }, (_, i) => {
      const u = (i * TAU) / n;
      let q = 1;
      k.forEach(([m, p], f) => {
        q += m * Math.cos((f + 2) * u + p);
      });
      const x = a * q * Math.cos(u),
        y = bb * q * Math.sin(u);
      return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)];
    });
  };
  if (wide < 3) return ragged(path[0], 2 + r() * 1.8, 1.8 + r() * 1.3, r() * 3);
  if (l > 2.3 * wide && wide > 7) {
    const h = resample(hull(path), 60, true),
      c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    return h.map((p) => add(c, mul(sub(p, c), 0.96 + 0.08 * r())));
  }
  const n = clamp(Math.round(l / 1.1), 8, 80),
    line = resample(path.length > 3 ? curve(resample(path, clamp(Math.round(l / 7), 3, 16)), 1) : path, n),
    w = clamp(3.4 + l * 0.055, 3.4, 8),
    one = [],
    two = [];
  let p = 0,
    q = 0;
  for (let i = 0; i < n; i++) {
    const d = unit(sub(line[Math.min(n - 1, i + 1)], line[Math.max(0, i - 1)])),
      m = left(d),
      h = (w / 2) * Math.pow(Math.sin((Math.PI * (i + 0.15)) / (n - 0.7)), 0.62) || 0;
    p = p * 0.6 + (r() - 0.5) * 0.8;
    q = q * 0.6 + (r() - 0.5) * 0.8;
    one.push(add(line[i], mul(m, h + p * Math.min(1, h))));
    two.unshift(add(line[i], mul(m, -h - q * Math.min(1, h))));
  }
  return [...one, ...two];
}

/** The squares of 3 mm that a picture touches: two pictures only get in each other's way where both have stitches. */
const places = (d) =>
  (d.places ||= new Set(
    d.groups.flatMap((g) =>
      g.stitches.flatMap((s) =>
        [s.a, s.b, [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]].map((p) => Math.floor(p[0] / 3) * 1000 + Math.floor(p[1] / 3)),
      ),
    ),
  ));
const shared = (a, b) => {
  let n = 0;
  for (const k of a) if (b.has(k)) n++;
  return n;
};
const holesUnder = (polys, w) => {
  const at = places(w.design);
  let n = 0;
  for (const p of polys) for (const q of p) if (at.has(Math.floor(q[0] / 3) * 1000 + Math.floor(q[1] / 3))) n++;
  return n > 6;
};

/** The denim behind the page and everything that happens to it. */
export class Denim {
  constructor(el, { scale, free, onchange }) {
    Object.assign(this, { el, scale, free, onchange, works: [], tile: weave(), g: el.getContext('2d'), run: 0, seed: 3 });
    this.size();
  }

  size() {
    const { el } = this,
      dpr = Math.min(2, window.devicePixelRatio || 1),
      w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.mm = this.scale(w);
    this.px = this.mm * dpr;
    this.works = [];
    this.paint();
  }

  /** The bare cloth, in the rectangle b (mm) or everywhere. */
  bare(b) {
    const { g, tile, dpr, px, el } = this,
      p = (this.pattern ||= g.createPattern(tile, 'repeat'));
    p.setTransform?.(new DOMMatrix([(dpr / 2) * 1.5, 0, 0, (dpr / 2) * 1.5, 0, 0]));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = p;
    if (b) g.fillRect(Math.floor(b.x0 * px), Math.floor(b.y0 * px), Math.ceil((b.x1 - b.x0) * px) + 2, Math.ceil((b.y1 - b.y0) * px) + 2);
    else g.fillRect(0, 0, el.width, el.height);
  }

  /** Draws the cloth and all finished work again, clipped to b if given. */
  paint(b) {
    const { g, px } = this;
    g.save();
    if (b) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath();
      g.rect(Math.floor(b.x0 * px), Math.floor(b.y0 * px), Math.ceil((b.x1 - b.x0) * px) + 2, Math.ceil((b.y1 - b.y0) * px) + 2);
      g.clip();
    }
    this.bare(b);
    g.setTransform(px, 0, 0, px, 0, 0);
    for (const w of this.works) this.draw(w, w.upto ?? Infinity);
    g.restore();
  }

  draw(w, upto) {
    const { g, px } = this;
    if (!w.design) {
      for (const [i, p] of w.holes.entries()) wound(g, p, px, w.seed + i);
      return;
    }
    drawWork(g, w.design, w.H.holes, canvas, px, { to: upto });
  }

  /** Everything the finger has torn since the last picture becomes one new picture. */
  tear(polys, { pick = 0, seconds = 2.6, want, wait = 320 } = {}) {
    const all = [...polys],
      H = read(all),
      sheet = { x0: 1, y0: 1, x1: this.el.clientWidth / this.mm - 1, y1: this.el.clientHeight / this.mm - 1 },
      list = rank(H, sheet).filter((l) => l.id !== 'name');
    const work = { holes: all, H, list, seed: this.seed++, at: 0 };
    if (want)
      work.at = Math.max(
        0,
        list.findIndex((l) => l.id === want),
      );
    else work.at = pick % list.length;
    this.works = this.works.filter((w) => !w.design || !holesUnder(all, w));
    this.works.push(work);
    this.last = work;
    this.paint();
    return this.mend(work, seconds, wait);
  }

  /** Sews the chosen picture over the hole, stitch by stitch. */
  mend(work, seconds = 2.6, wait = 320) {
    const id = ++this.run,
      item = work.list[work.at],
      old = work.design;
    work.design = item.design;
    const total = item.design.count;
    const mine = places(item.design);
    this.works = this.works.filter((w) => w === work || !w.design || shared(mine, places(w.design)) < 5);
    this.onchange?.(item, work.H);
    if (!seconds) {
      work.upto = Infinity;
      this.paint();
      return Promise.resolve();
    }
    work.upto = 0;
    if (old) this.paint();
    const { g, px } = this;
    return new Promise((done) => {
      let t0 = 0,
        n = 0,
        began = false;
      const step = (t) => {
        if (id !== this.run) {
          work.upto = Infinity;
          return done(false);
        }
        t0 ||= t;
        const u = clamp((t - t0 - (old ? 0 : wait)) / 1000 / seconds, 0, 1);
        if (u > 0) {
          g.setTransform(px, 0, 0, px, 0, 0);
          if (!began) {
            began = true;
            work.upto = 0;
            this.paint();
            g.setTransform(px, 0, 0, px, 0, 0);
          }
          const to = Math.round(total * (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2));
          if (to > n) {
            drawStitches(g, item.design.groups, item.design.colours, px, { from: n, to });
            n = to;
            work.upto = n;
          }
        }
        if (u < 1) requestAnimationFrame(step);
        else {
          work.upto = Infinity;
          done(true);
        }
      };
      if (!old) {
        work.design = null;
        this.paint();
        work.design = item.design;
      }
      requestAnimationFrame(step);
    });
  }

  another() {
    const w = this.last;
    if (!w) return;
    w.at = (w.at + 1) % w.list.length;
    this.mend(w, 1.8);
  }

  /** Shows the tear while the finger is still moving. */
  live(polys) {
    this.run++;
    this.paint();
    const { g, px } = this;
    g.setTransform(px, 0, 0, px, 0, 0);
    polys.forEach((p, i) => wound(g, p, px, this.seed + i));
  }
}
