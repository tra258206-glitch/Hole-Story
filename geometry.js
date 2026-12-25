/* Hole Story - geometry.js
 * Points, outlines and distance maps. All lengths are millimetres, y grows downwards.
 * A point is [x, y], an outline is a closed list of points.
 */

export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const polar = (c, r, t) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
export const unit = (a) => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
export const left = (a) => [a[1], -a[0]];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const turn = (p, t, c = [0, 0]) => {
  const s = Math.sin(t),
    k = Math.cos(t),
    x = p[0] - c[0],
    y = p[1] - c[1];
  return [c[0] + x * k - y * s, c[1] + x * s + y * k];
};

/** The same seed always gives the same "random" numbers, so a picture never changes by itself. */
export function random(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function area(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2;
}

export function perimeter(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += dist(poly[j], poly[i]);
  return s;
}

export function centre(poly) {
  let x = 0,
    y = 0,
    s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const k = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    x += (poly[j][0] + poly[i][0]) * k;
    y += (poly[j][1] + poly[i][1]) * k;
    s += k;
  }
  return s ? [x / (3 * s), y / (3 * s)] : poly[0];
}

export function box(points) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

export function inside(p, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/** n points at equal steps along a line, or around an outline when closed. */
export function resample(points, n, closed = false) {
  const p = closed ? [...points, points[0]] : points,
    at = [0];
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + dist(p[i - 1], p[i]));
  const total = at[at.length - 1],
    out = [];
  for (let i = 0, k = 1; i < n; i++) {
    const s = (total * i) / (closed ? n : Math.max(1, n - 1));
    while (k < p.length - 1 && at[k] < s) k++;
    out.push(mix(p[k - 1], p[k], at[k] > at[k - 1] ? clamp((s - at[k - 1]) / (at[k] - at[k - 1]), 0, 1) : 0));
  }
  return out;
}

export function length(line) {
  let s = 0;
  for (let i = 1; i < line.length; i++) s += dist(line[i - 1], line[i]);
  return s;
}

/** Point and direction at a share t (0..1) of a line. */
export function along(line, t) {
  const total = length(line),
    want = clamp(t, 0, 1) * total;
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const l = dist(line[i - 1], line[i]);
    if (s + l >= want || i === line.length - 1)
      return { p: mix(line[i - 1], line[i], l ? clamp((want - s) / l, 0, 1) : 0), d: unit(sub(line[i], line[i - 1])) };
    s += l;
  }
  return { p: line[0], d: [1, 0] };
}

/** Rounds off corners. */
export function smooth(points, times = 2, closed = true) {
  let p = points;
  for (let k = 0; k < times; k++) {
    const n = p.length;
    p = p.map((q, i) =>
      !closed && (i === 0 || i === n - 1)
        ? q
        : [(p[(i + n - 1) % n][0] + 2 * q[0] + p[(i + 1) % n][0]) / 4, (p[(i + n - 1) % n][1] + 2 * q[1] + p[(i + 1) % n][1]) / 4],
    );
  }
  return p;
}

/** A soft curve through a few points (Catmull-Rom). */
export function curve(points, step = 1, closed = false) {
  const n = points.length,
    at = (i) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]),
    out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)],
      m = Math.max(2, Math.ceil(dist(b, c) / step));
    for (let j = 0; j < m; j++) {
      const t = j / m,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1].map(
          (k) =>
            0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3),
        ),
      );
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** Smallest circle around all points. */
export function around(points) {
  let c = mul(points.reduce(add, [0, 0]), 1 / points.length);
  const far = (q) => {
    let best = 0,
      at = points[0];
    for (const p of points) {
      const d = dist(p, q);
      if (d > best) {
        best = d;
        at = p;
      }
    }
    return [best, at];
  };
  for (let i = 0; i < 400; i++) {
    const [, p] = far(c);
    c = mix(c, p, 1 / (i + 2));
  }
  return { c, r: far(c)[0] };
}

/** Main direction and size of a cloud of points. */
export function axis(points) {
  const c = mul(points.reduce(add, [0, 0]), 1 / points.length);
  let xx = 0,
    xy = 0,
    yy = 0;
  for (const p of points) {
    const x = p[0] - c[0],
      y = p[1] - c[1];
    xx += x * x;
    xy += x * y;
    yy += y * y;
  }
  const t = Math.atan2(2 * xy, xx - yy) / 2,
    d = [Math.cos(t), Math.sin(t)],
    e = [-d[1], d[0]];
  let a0 = Infinity,
    a1 = -Infinity,
    b0 = Infinity,
    b1 = -Infinity;
  for (const p of points) {
    const q = sub(p, c),
      a = q[0] * d[0] + q[1] * d[1],
      b = q[0] * e[0] + q[1] * e[1];
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
  }
  return { c: add(c, add(mul(d, (a0 + a1) / 2), mul(e, (b0 + b1) / 2))), angle: t, d, length: a1 - a0, width: b1 - b0 };
}

/** Distance to the nearest true cell, exact, in cells (Felzenszwalb and Huttenlocher). */
function distances(mask, w, h) {
  const INF = 1e12,
    f = new Float64Array(w * h),
    n = Math.max(w, h),
    v = new Int32Array(n),
    z = new Float64Array(n + 1),
    g = new Float64Array(n),
    o = new Float64Array(n);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] ? 0 : INF;
  const pass = (len, start, step) => {
    for (let i = 0; i < len; i++) g[i] = f[start + i * step];
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      o[q] = (q - v[k]) ** 2 + g[v[k]];
    }
    for (let q = 0; q < len; q++) f[start + q * step] = o[q];
  };
  for (let x = 0; x < w; x++) pass(h, x, w);
  for (let y = 0; y < h; y++) pass(w, y * w, 1);
  return f.map(Math.sqrt);
}

/** A map that knows for every place how far it is from the edge of some outlines: negative inside, positive outside. */
export class Field {
  constructor(polys, margin = 30, cell = 0.5) {
    const b = box(polys.flat());
    this.cell = cell;
    this.x0 = b.x0 - margin;
    this.y0 = b.y0 - margin;
    this.w = Math.ceil((b.w + 2 * margin) / cell) + 1;
    this.h = Math.ceil((b.h + 2 * margin) / cell) + 1;
    const { w, h } = this,
      m = new Uint8Array(w * h);
    for (const poly of polys) {
      for (let y = 0; y < h; y++) {
        const Y = this.y0 + (y + 0.003) * cell,
          xs = [];
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const p = poly[i],
            q = poly[j];
          if (p[1] > Y !== q[1] > Y) xs.push(p[0] + ((Y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2)
          for (let x = Math.max(0, Math.ceil((xs[k] - this.x0) / cell)); x <= Math.min(w - 1, (xs[k + 1] - this.x0) / cell); x++)
            m[y * w + x] = 1;
      }
    }
    const out = distances(m, w, h),
      inn = distances(
        m.map((v) => 1 - v),
        w,
        h,
      );
    this.v = new Float32Array(w * h);
    for (let i = 0; i < m.length; i++) this.v[i] = (m[i] ? 0.5 - inn[i] : out[i] - 0.5) * cell;
  }

  /** Signed distance at a point. */
  at(p) {
    const { w, h, v } = this,
      x = clamp((p[0] - this.x0) / this.cell, 0, w - 1.001),
      y = clamp((p[1] - this.y0) / this.cell, 0, h - 1.001),
      i = x | 0,
      j = y | 0,
      a = x - i,
      b = y - j,
      k = j * w + i;
    const off = Math.hypot(
      p[0] - clamp(p[0], this.x0, this.x0 + (w - 1) * this.cell),
      p[1] - clamp(p[1], this.y0, this.y0 + (h - 1) * this.cell),
    );
    return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + w] * (1 - a) + v[k + w + 1] * a) * b + off;
  }

  /** The outlines at a certain distance from the edge (marching squares). */
  contour(level = 0) {
    const { w, h, v, cell } = this,
      next = new Map();
    // Every crossing point lies on one grid edge; the number of that edge is its name.
    const point = (e) => {
      const i = e >> 1,
        x = i % w,
        y = (i / w) | 0,
        j = e & 1 ? i + w : i + 1,
        t = (level - v[i]) / (v[j] - v[i]);
      return e & 1 ? [x, y + t] : [x + t, y];
    };
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const k = y * w + x,
          code = (v[k] < level) | ((v[k + 1] < level) << 1) | ((v[k + w + 1] < level) << 2) | ((v[k + w] < level) << 3);
        if (code === 0 || code === 15) continue;
        const T = 2 * k,
          R = 2 * (k + 1) + 1,
          B = 2 * (k + w),
          L = 2 * k + 1;
        const go = {
          1: [[L, T]],
          2: [[T, R]],
          3: [[L, R]],
          4: [[R, B]],
          5: [
            [L, T],
            [R, B],
          ],
          6: [[T, B]],
          7: [[L, B]],
          8: [[B, L]],
          9: [[B, T]],
          10: [
            [T, R],
            [B, L],
          ],
          11: [[B, R]],
          12: [[R, L]],
          13: [[R, T]],
          14: [[T, L]],
        }[code];
        for (const [p, q] of go) next.set(p, q);
      }
    const loops = [];
    while (next.size) {
      const first = next.keys().next().value,
        loop = [];
      for (let k = first; next.has(k);) {
        loop.push(point(k));
        const q = next.get(k);
        next.delete(k);
        k = q;
      }
      if (loop.length > 5) loops.push(loop.map(([x, y]) => [this.x0 + x * cell, this.y0 + y * cell]));
    }
    return loops;
  }
}

/** The middle line of a long shape, from one tip to the other. */
export function spine(poly, field) {
  const { w, h, v, cell, x0, y0 } = field,
    cells = new Set(),
    k = (x, y) => y * w + x;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (v[k(x, y)] < 0 && inside([x0 + x * cell, y0 + y * cell], poly)) cells.add(k(x, y));
  if (cells.size < 4) {
    const a = axis(poly);
    return [sub(a.c, mul(a.d, a.length / 2)), add(a.c, mul(a.d, a.length / 2))];
  }
  const steps = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [1, -1, 1.414],
    [-1, 1, 1.414],
    [-1, -1, 1.414],
  ];
  const walk = (from, cost) => {
    const d = new Map([[from, 0]]),
      prev = new Map(),
      heap = [[0, from]];
    const up = (i) => {
      while (i) {
        const q = (i - 1) >> 1;
        if (heap[q][0] <= heap[i][0]) break;
        [heap[q], heap[i]] = [heap[i], heap[q]];
        i = q;
      }
    };
    const pop = () => {
      const top = heap[0],
        e = heap.pop();
      if (heap.length) {
        heap[0] = e;
        let i = 0;
        for (;;) {
          let m = i;
          for (const q of [2 * i + 1, 2 * i + 2]) if (q < heap.length && heap[q][0] < heap[m][0]) m = q;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    let last = from;
    while (heap.length) {
      const [s, c] = pop();
      if (s > d.get(c)) continue;
      last = c;
      const x = c % w,
        y = (c / w) | 0;
      for (const [dx, dy, l] of steps) {
        const q = k(x + dx, y + dy);
        if (!cells.has(q)) continue;
        const t = s + l * cost(q);
        if (!(t >= d.get(q))) {
          d.set(q, t);
          prev.set(q, c);
          heap.push([t, q]);
          up(heap.length - 1);
        }
      }
    }
    return { last, prev };
  };
  const a = walk(cells.values().next().value, () => 1).last,
    b = walk(a, () => 1).last,
    back = walk(a, (q) => 1 + 6 / (0.3 - v[q]) ** 1.5).prev,
    path = [];
  for (let q = b; q !== undefined; q = back.get(q)) path.push([x0 + (q % w) * cell, y0 + ((q / w) | 0) * cell]);
  const n = clamp(Math.round(length(path) / 2), 6, 60);
  return smooth(resample(path, n), 3, false);
}
