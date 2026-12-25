/* Hole Story - vision.js
 * Finds the hole in a photo. Runs on the phone, no photo is sent anywhere.
 *
 * Tap: the area grows from the finger outwards. Every pixel gets the smallest colour step that is needed
 * to reach it; then the program looks for the step size at which the area stays the same for longest.
 * That is the edge of the hole, whatever the colours are.
 *
 * Find by itself: people put the hole in the middle, so the frame of the photo is sound cloth. Colours that
 * never appear in the frame belong to a hole. This also works for checks and stripes.
 */

import { Field, area, box, perimeter, resample, smooth, centre, dist, hull, inside } from './geometry.js';

export const WORK = 720; // photos are read at this size (pixels on the long side)

/** Red, green, blue to L*a*b*, where equal steps look equally different. */
export function toLab(rgba, n) {
  const out = new Float32Array(n * 3),
    lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    lin[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < n; i++) {
    const r = lin[rgba[i * 4]],
      g = lin[rgba[i * 4 + 1]],
      b = lin[rgba[i * 4 + 2]];
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047),
      y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
      z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    out[i * 3] = 116 * y - 16;
    out[i * 3 + 1] = 500 * (x - y);
    out[i * 3 + 2] = 200 * (y - z);
  }
  return out;
}

/** Soft focus, so that single threads disappear (three box filters are nearly a Gauss filter). */
export function soften(v, w, h, c, r) {
  if (r < 1) return v;
  let a = v,
    b = new Float32Array(v.length);
  for (let k = 0; k < 6; k++) {
    const across = k % 2 === 0,
      n = across ? w : h,
      m = across ? h : w,
      s = across ? c : c * w,
      t = across ? c * w : c,
      d = 2 * r + 1;
    for (let j = 0; j < m; j++)
      for (let q = 0; q < c; q++) {
        const o = j * t + q;
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += a[o + Math.max(0, Math.min(n - 1, i)) * s];
        for (let i = 0; i < n; i++) {
          b[o + i * s] = sum / d;
          sum += a[o + Math.min(n - 1, i + r + 1) * s] - a[o + Math.max(0, i - r) * s];
        }
      }
    if (k === 0) {
      a = b;
      b = new Float32Array(v.length);
    } else [a, b] = [b, a];
  }
  return a;
}

export function open(rgba, w, h) {
  const lab = toLab(rgba, w * h),
    r = Math.max(1, Math.round(Math.max(w, h) / 420));
  return { w, h, lab, soft: soften(lab, w, h, 3, r) };
}

/** Everything that belongs together with the place (x, y). Returns a mask or null. */
export function grow(img, x, y, { most = 0.45 } = {}) {
  const { w, h, soft: v } = img,
    n = w * h,
    steps = 90,
    cost = new Uint8Array(n),
    level = new Uint8Array(n).fill(255),
    start = Math.round(y) * w + Math.round(x);
  // The colour under the finger: the middle value of a small spot.
  const spot = [[], [], []],
    rad = Math.max(2, Math.round(Math.max(w, h) / 260));
  for (let j = -rad; j <= rad; j++)
    for (let i = -rad; i <= rad; i++) {
      const X = Math.max(0, Math.min(w - 1, Math.round(x) + i)),
        Y = Math.max(0, Math.min(h - 1, Math.round(y) + j));
      for (let c = 0; c < 3; c++) spot[c].push(v[(Y * w + X) * 3 + c]);
    }
  const seed = spot.map((s) => s.sort((a, b) => a - b)[s.length >> 1]);
  for (let i = 0; i < n; i++) {
    const d = Math.hypot((v[i * 3] - seed[0]) * 0.8, v[i * 3 + 1] - seed[1], v[i * 3 + 2] - seed[2]);
    cost[i] = Math.min(steps, Math.round(d));
  }
  // Flood in the order of the colour step (one bucket per step).
  const buckets = Array.from({ length: steps + 1 }, () => []),
    size = new Float64Array(steps + 1),
    touch = new Float64Array(steps + 1);
  level[start] = cost[start];
  buckets[cost[start]].push(start);
  for (let s = 0; s <= steps; s++) {
    const b = buckets[s];
    for (let k = 0; k < b.length; k++) {
      const i = b[k],
        X = i % w,
        Y = (i / w) | 0;
      size[s]++;
      if (X === 0 || Y === 0 || X === w - 1 || Y === h - 1) touch[s]++;
      for (const j of [X > 0 ? i - 1 : -1, X < w - 1 ? i + 1 : -1, Y > 0 ? i - w : -1, Y < h - 1 ? i + w : -1])
        if (j >= 0 && level[j] === 255) {
          const l = Math.max(s, cost[j]);
          level[j] = l;
          buckets[l].push(j);
        }
    }
  }
  for (let s = 1; s <= steps; s++) {
    size[s] += size[s - 1];
    touch[s] += touch[s - 1];
  }
  // The longest range of steps in which the area hardly changes.
  let best = -1,
    at = -1;
  const flats = [];
  for (let a = 3; a < steps; a++) {
    if (size[a] < 12 || size[a] > most * n || touch[a] > (w + h) * 0.06) continue;
    let b = a;
    while (b + 1 <= steps && size[b + 1] <= size[a] * 1.22 && touch[b + 1] <= (w + h) * 0.06) b++;
    flats.push({ a, b, area: size[a], score: (b - a) * (1 + 0.12 * Math.log10(size[a])) * (a < 7 ? 0.8 : 1) });
  }
  if (flats.length) {
    let pick = flats.reduce((p, q) => (q.score > p.score ? q : p));
    // A second, much larger range can follow when the colour runs out into the cloth: then the first one is the hole.
    const early = flats.filter(
      (q) => q.b < pick.a + 2 && q.b - q.a >= Math.max(5, 0.22 * (pick.b - pick.a)) && q.area < pick.area / 6 && q.area > n * 0.0002,
    );
    if (early.length) pick = early.reduce((p, q) => (q.score > p.score ? q : p));
    best = pick.score;
    at = Math.round(pick.a + (pick.b - pick.a) * 0.55);
  }
  if (at < 0 || best < 2) return null;
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = level[i] <= at ? 1 : 0;
  return { mask, sure: Math.min(1, best / 24) };
}

/** Distance to the nearest set cell with a cheap two-pass method (3-4 weights / 3). */
function near(mask, w, h, set = 1) {
  const d = new Uint16Array(w * h).fill(60000);
  for (let i = 0; i < d.length; i++) if (mask[i] === set) d[i] = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x) d[i] = Math.min(d[i], d[i - 1] + 3);
      if (y) {
        d[i] = Math.min(d[i], d[i - w] + 3);
        if (x) d[i] = Math.min(d[i], d[i - w - 1] + 4);
        if (x < w - 1) d[i] = Math.min(d[i], d[i - w + 1] + 4);
      }
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 3);
      if (y < h - 1) {
        d[i] = Math.min(d[i], d[i + w] + 3);
        if (x) d[i] = Math.min(d[i], d[i + w - 1] + 4);
        if (x < w - 1) d[i] = Math.min(d[i], d[i + w + 1] + 4);
      }
    }
  return d;
}

/** Closes gaps up to 2 r wide: threads that hang across the hole no longer cut it. Then takes off thin tails. */
function tidy(mask, w, h, r) {
  const grown = near(mask, w, h).map((v) => (v <= r * 3 ? 1 : 0)),
    back = near(grown, w, h, 0),
    closed = new Uint8Array(w * h);
  for (let i = 0; i < closed.length; i++) closed[i] = mask[i] || back[i] > r * 3 ? 1 : 0;
  // Fill islands: whatever cannot be reached from outside.
  const out = new Uint8Array(w * h),
    q = [];
  for (let x = 0; x < w; x++) q.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) q.push(y * w, y * w + w - 1);
  while (q.length) {
    const i = q.pop();
    if (closed[i] || out[i]) continue;
    out[i] = 1;
    const x = i % w;
    if (x) q.push(i - 1);
    if (x < w - 1) q.push(i + 1);
    if (i >= w) q.push(i - w);
    if (i < w * (h - 1)) q.push(i + w);
  }
  for (let i = 0; i < closed.length; i++) closed[i] = out[i] ? 0 : 1;
  const e = Math.max(1, Math.round(r * 0.4)),
    core = near(closed, w, h, 0).map((v) => (v > e * 3 ? 1 : 0)),
    wide = near(core, w, h),
    res = new Uint8Array(w * h);
  let kept = 0;
  for (let i = 0; i < res.length; i++) {
    res[i] = closed[i] && wide[i] <= (e + 1) * 3 ? 1 : 0;
    kept += res[i];
  }
  return kept > 8 ? res : closed;
}

/** Separate areas of a mask, largest first. */
export function parts(mask, w, h) {
  const seen = new Int32Array(w * h),
    list = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const id = list.length + 1,
      q = [s],
      cells = [];
    seen[s] = id;
    let edge = 0;
    while (q.length) {
      const i = q.pop(),
        x = i % w,
        y = (i / w) | 0;
      cells.push(i);
      if (!x || !y || x === w - 1 || y === h - 1) edge++;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && mask[j] && !seen[j]) {
          seen[j] = id;
          q.push(j);
        }
    }
    list.push({ cells, edge });
  }
  return list.sort((a, b) => b.cells.length - a.cells.length);
}

/** The outline of a mask as a smooth line, in pixels. */
export function outline(mask, w, h) {
  const v = Float32Array.from(mask, (m) => (m ? -1 : 1)),
    f = Object.create(Field.prototype),
    s = soften(v, w, h, 1, 1);
  for (let x = 0; x < w; x++) {
    s[x] = 1;
    s[(h - 1) * w + x] = 1;
  }
  for (let y = 0; y < h; y++) {
    s[y * w] = 1;
    s[y * w + w - 1] = 1;
  }
  Object.assign(f, { w, h, cell: 1, x0: 0.5, y0: 0.5, v: s });
  const loops = f.contour(0);
  if (!loops.length) return null;
  const loop = loops.sort((a, b) => area(b) - area(a))[0],
    n = Math.max(24, Math.min(260, Math.round(perimeter(loop) / 3)));
  return smooth(resample(loop, n, true), 2);
}

/** Cuts out the part of a mask that matters, so that the rest of the work is small. */
function crop(mask, w, h, pad) {
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0;
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      const x = i % w,
        y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const W = x1 - x0 + 1,
    H = y1 - y0 + 1,
    m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) m.set(mask.subarray((y + y0) * w + x0, (y + y0) * w + x0 + W), y * W);
  return { m, W, H, x0, y0 };
}

/** Mean colour of the pixels for which test(i) is true. */
function mean(img, box_, test) {
  const s = [0, 0, 0];
  let n = 0;
  const [x0, y0, x1, y1] = box_;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * img.w + x;
      if (test(i, x, y)) {
        n++;
        for (let c = 0; c < 3; c++) s[c] += img.soft[i * 3 + c];
      }
    }
  return n ? s.map((q) => q / n) : null;
}

/** One try: grow from one place, clean up, trace. */
function once(img, x, y) {
  const { w, h } = img,
    g = grow(img, x, y);
  if (!g) return null;
  let count = 0;
  for (const m of g.mask) count += m;
  const r = Math.max(1, Math.min(9, Math.round(Math.sqrt(count) * 0.055))),
    c = crop(g.mask, w, h, 3 * r + 4),
    at = (Math.round(y) - c.y0) * c.W + Math.round(x) - c.x0;
  const take = (mask) => {
    const all = parts(mask, c.W, c.H),
      own = all.find((p) => p.cells.includes(at)) || all[0];
    if (!own) return null;
    const m = new Uint8Array(mask.length);
    for (const i of own.cells) m[i] = 1;
    return outline(m, c.W, c.H);
  };
  const tidied = tidy(c.m, c.W, c.H, r);
  let poly = take(tidied);
  if (!poly || area(poly) < 14) return null;
  // Thick loose ends make dents into a round hole: close them too.
  if (area(poly) / area(hull(poly)) > 0.8)
    poly = take(tidy(tidied, c.W, c.H, Math.max(r, Math.min(3 * r, Math.round(Math.sqrt(count) * 0.13))))) || poly;
  return { poly: poly.map(([X, Y]) => [X + c.x0, Y + c.y0]), sure: g.sure, share: count / (w * h) };
}

/** The hole under the finger as an outline in pixels, or null. A finger often lands on a loose thread,
 *  so a few places around it are tried as well and the clearest answer wins. */
export function tap(img, x, y) {
  const { w, h } = img,
    d = Math.max(w, h) / 90,
    tries = [],
    under = [0, 1, 2].map(
      (c) => img.soft[(Math.round(Math.max(0, Math.min(h - 1, y))) * w + Math.round(Math.max(0, Math.min(w - 1, x)))) * 3 + c],
    );
  for (const [i, j] of [
    [0, 0],
    [0.8, 0],
    [-0.8, 0],
    [0, 0.8],
    [0, -0.8],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    const X = Math.max(1, Math.min(w - 2, x + i * d)),
      Y = Math.max(1, Math.min(h - 2, y + j * d)),
      t = once(img, X, Y);
    if (!t) continue;
    const b = box(t.poly),
      solid = area(t.poly) / Math.max(1, area(hull(t.poly))),
      fine = Math.min(b.w, b.h) > d * 0.9 && solid > 0.45;
    if (!i && !j && fine && t.sure > 0.15 && t.share < 0.3) return t;
    if (!fine || t.share > 0.12 || !(inside([x, y], t.poly) || Math.min(...t.poly.map((p) => dist(p, [x, y]))) < 1.6 * d)) continue;
    // Cloth around a small hole also "contains" the finger, but it looks like what lies outside.
    const k = Math.round(Y) * w + Math.round(X),
      step = Math.hypot(...under.map((u, c) => u - img.soft[k * 3 + c]));
    tries.push({ ...t, score: t.sure * (0.35 + 0.65 * solid) * (step > 30 && t.share > 0.03 ? 0.4 : 1) });
  }
  return tries.length ? tries.sort((p, q) => q.score - p.score)[0] : null;
}

/** Tapping on the photo itself. Small holes are looked at again from close up.
 *  look(x, y, side, size) must return the pixels of a square part of the photo, drawn size x size large.
 *  img is the small copy of the photo, k its scale, (x, y) the finger in pixels of the photo. */
export function touch(img, k, x, y, look) {
  const back = (t, f) => t && { ...t, poly: t.poly.map(f) },
    first = back(tap(img, x * k, y * k), (p) => [p[0] / k, p[1] / k]),
    b = first && box(first.poly);
  if (b && Math.min(b.w, b.h) * k > 24 && first.share < 0.03) return first;
  const side = (Math.max(img.w, img.h) / k) * 0.25,
    size = 440,
    x0 = x - side / 2,
    y0 = y - side / 2,
    near_ = open(look(x0, y0, side, size), size, size),
    t = tap(near_, size / 2, size / 2),
    e = t && box(t.poly);
  if (!t || t.share > 0.3 || e.x0 < 6 || e.y0 < 6 || e.x1 > size - 6 || e.y1 > size - 6) return first;
  // A large first answer is only given up for a small, compact one: otherwise it was a gap between two threads.
  if (first && first.share >= 0.03) {
    const compact = Math.min(e.w, e.h) / Math.max(e.w, e.h) > 0.45 && area(t.poly) / area(hull(t.poly)) > 0.85;
    if (!compact || t.sure < 0.45 || area(t.poly) * (side / size) ** 2 > area(first.poly) / 6) return first;
  }
  return back(t, (p) => [x0 + (p[0] * side) / size, y0 + (p[1] * side) / size]);
}

/** Looks for holes without help. Returns outlines in pixels, best first. */
export function find(img, most = 14) {
  const { w, h, soft: v } = img,
    n = w * h,
    B = 5,
    L = 22,
    A = 52,
    key = (i) => {
      const l = Math.min(L - 1, (v[i * 3] / B) | 0),
        a = Math.max(0, Math.min(A - 1, ((v[i * 3 + 1] + 128) / B) | 0)),
        b = Math.max(0, Math.min(A - 1, ((v[i * 3 + 2] + 128) / B) | 0));
      return (l * A + a) * A + b;
    };
  const hist = new Float32Array(L * A * A),
    rim = Math.round(Math.min(w, h) * 0.15),
    frame = (x, y) => x < rim || y < rim || x >= w - rim || y >= h - rim;
  let total = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (frame(x, y)) {
        hist[key(y * w + x)]++;
        total++;
      }
  // Colours next to a colour of the frame also count as cloth, darker and lighter ones more than others (folds, shade).
  const seen = new Float32Array(hist.length);
  for (let i = 0; i < hist.length; i++)
    if (hist[i]) {
      const b = i % A,
        a = ((i / A) | 0) % A,
        l = (i / A / A) | 0;
      for (let dl = -2; dl <= 2; dl++)
        for (let da = -1; da <= 1; da++)
          for (let db = -1; db <= 1; db++) {
            const p = l + dl,
              q = a + da,
              r = b + db;
            if (p < 0 || q < 0 || r < 0 || p >= L || q >= A || r >= A) continue;
            seen[(p * A + q) * A + r] += hist[i] * (Math.abs(dl) === 2 ? 0.5 : 1);
          }
    }
  const rare = (limit) => {
    const m = new Uint8Array(n);
    for (let i = 0; i < n; i++) m[i] = seen[key(i)] < total * limit ? 1 : 0;
    return m;
  };
  let out = judge(tidy(rare(0.0012), w, h, 3));
  if (!out.length) {
    // The colour of the hole also appears in the stripes of the cloth. But a hole is thicker than a stripe.
    const m = tidy(rare(0.1), w, h, 2),
      d = near(m, w, h, 0);
    let stripe = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (frame(x, y)) stripe = Math.max(stripe, d[y * w + x]);
    const all = parts(m, w, h),
      edge = Math.max(12, ...all.filter((p) => p.cells.some((i) => frame(i % w, (i / w) | 0))).map((p) => p.cells.length)),
      large = all.filter((p) => !p.edge && p.cells.length > 2.6 * edge && !p.cells.some((i) => frame(i % w, (i / w) | 0)));
    if (large.length) {
      const u = new Uint8Array(n);
      for (const p of large) for (const i of p.cells) u[i] = 1;
      out = judge(u);
    }
    if (!out.length && stripe < Math.min(w, h) * 0.2) {
      const core = d.map((q) => (q > stripe * 1.35 + 3 ? 1 : 0)),
        wide = near(Uint8Array.from(core), w, h);
      out = judge(m.map((q, i) => (q && wide[i] <= stripe * 1.5 + 4 ? 1 : 0)));
    }
  }
  return out;

  function judge(mask) {
    const list = [];
    for (const p of parts(mask, w, h).slice(0, 30)) {
      const share = p.cells.length / n;
      if (share < 0.0003 || share > 0.4 || p.edge > 2) continue;
      const one = new Uint8Array(n);
      for (const i of p.cells) one[i] = 1;
      const c = crop(one, w, h, 16),
        d = near(c.m, c.W, c.H, 0),
        far = near(c.m, c.W, c.H),
        at = (i) => (((i / c.W) | 0) + c.y0) * w + (i % c.W) + c.x0;
      let deep = -1;
      for (let i = 0; i < d.length; i++) if (c.m[i] && (deep < 0 || d[i] > d[deep])) deep = i;
      if (d[deep] < 8) continue;
      // How much does it differ from the cloth right around it?
      const back = new Map();
      for (let i = 0; i < d.length; i++) back.set(at(i), i);
      const all = [c.x0, c.y0, c.x0 + c.W - 1, c.y0 + c.H - 1],
        f = mean(img, all, (j) => c.m[back.get(j)]),
        g = mean(img, all, (j) => {
          const q = far[back.get(j)];
          return q > 9 && q < 42;
        }),
        gap = g ? Math.hypot(f[0] - g[0], f[1] - g[1], f[2] - g[2]) : 0;
      if (gap < 9) continue;
      // Start from the place farthest from the edge and grow again: this gives the exact edge.
      const own = outline(c.m, c.W, c.H);
      if (!own) continue;
      const rough = own.map(([x, y]) => [x + c.x0, y + c.y0]),
        t = once(img, (deep % c.W) + c.x0, ((deep / c.W) | 0) + c.y0),
        a = area(rough),
        b = t ? area(t.poly) : 0;
      list.push({
        poly: t && b > a * 0.6 && (b < a * 2.2 || (b < a * 9 && t.sure > 0.4 && t.share < 0.12)) ? t.poly : rough,
        gap,
        share,
        sure: t ? t.sure : 0.3,
        colour: f,
      });
    }
    // Pieces of one tear, cut apart by threads: close together and of the same colour.
    for (let i = 0; i < list.length; i++)
      for (let j = list.length - 1; j > i; j--) {
        const a = list[i],
          b = list[j],
          same = Math.hypot(...a.colour.map((q, c) => q - b.colour[c])) < 22,
          close = Math.min(...a.poly.map((p) => Math.min(...b.poly.map((q) => dist(p, q)))));
        if (inside(centre(b.poly), a.poly) || inside(centre(a.poly), b.poly)) {
          if (area(b.poly) > area(a.poly)) a.poly = b.poly;
          list.splice(j, 1);
          continue;
        }
        if (!same || close > Math.max(w, h) * 0.02) continue;
        const m = new Uint8Array(n),
          put = (poly) => {
            const e = box(poly);
            for (let y = Math.max(0, e.y0 | 0); y <= Math.min(h - 1, e.y1); y++)
              for (let x = Math.max(0, e.x0 | 0); x <= Math.min(w - 1, e.x1); x++) if (inside([x + 0.5, y + 0.5], poly)) m[y * w + x] = 1;
          };
        put(a.poly);
        put(b.poly);
        const all = parts(tidy(m, w, h, Math.ceil(close / 2) + 2), w, h);
        if (all.length !== 1) continue;
        const u = new Uint8Array(n);
        for (const q of all[0].cells) u[q] = 1;
        const joined = outline(u, w, h);
        if (joined) {
          a.poly = joined;
          a.share += b.share;
          list.splice(j, 1);
          j = list.length;
        }
      }
    if (!list.length) return [];
    // Small specks next to a large hole are dirt or loose threads; many small ones are moth holes.
    const top = Math.max(...list.map((o) => Math.sqrt(o.share) * o.gap));
    return list
      .filter((o) => Math.sqrt(o.share) * o.gap > top * 0.22)
      .sort((a, b) => b.share - a.share)
      .slice(0, most);
  }
}

/** The two points that are farthest apart: what the person has to measure. */
export function longest(polys) {
  const p = polys.flat();
  let best = [p[0], p[0]],
    d = 0;
  for (let i = 0; i < p.length; i += Math.max(1, Math.floor(p.length / 400)))
    for (let j = i + 1; j < p.length; j++) {
      const e = dist(p[i], p[j]);
      if (e > d) {
        d = e;
        best = [p[i], p[j]];
      }
    }
  return best[0][0] <= best[1][0] ? best : [best[1], best[0]];
}
