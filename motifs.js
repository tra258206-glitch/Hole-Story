/* Hole Story - motifs.js
 * Turns a hole into a picture. No picture here is a finished drawing: each one is a recipe that starts
 * from the outline of the hole, grows around it until every edge is safely covered or held, and only then
 * adds the parts that make it a moon, a whale or a pond.
 *
 * A recipe gets the hole (see read) and returns
 *   { colours, patch, groups: [{ name, thread, tech, stitches, poly }] }   (thread = number of the colour)
 */

import {
  TAU,
  add,
  sub,
  mul,
  mix,
  dist,
  polar,
  unit,
  left,
  turn,
  clamp,
  box,
  area,
  perimeter,
  centre,
  inside,
  resample,
  length,
  along,
  smooth,
  curve,
  hull,
  around,
  axis,
  random,
  Field,
  spine,
} from './geometry.js';
import { fill, band, rope, back, run, leaf, loop, knot, star, cross, blanket, nearest, thread, minutes } from './stitches.js';

export const COVER = 3; // a picture reaches at least this far over the edge of the hole (mm)
export const PATCH = 12; // the patch behind is this much larger than the hole on every side
export const SMALL = 8; // holes up to this width can be closed with thread alone

/** Reads the shape of the hole: how big, how round, one or many, long or short. */
export function read(holes) {
  const list = [...holes].sort((a, b) => area(b) - area(a)).map((h) => resample(h, clamp(Math.round(perimeter(h) / 0.8), 24, 260), true));
  const field = new Field(list, 34, 0.5),
    all = list.flat(),
    ring = around(all),
    main = list[0],
    a = axis(main),
    size = list.reduce((s, h) => s + area(h), 0);
  const deep = Math.max(
    ...list.map((h) => {
      const c = box(h);
      let d = 0;
      for (let y = c.y0; y <= c.y1; y += 0.5) for (let x = c.x0; x <= c.x1; x += 0.5) d = Math.max(d, -field.at([x, y]));
      return d;
    }),
  );
  const many = list.length > 1 && (list.length > 2 || area(list[1]) > area(main) * 0.35 || ring.r > around(main).r * 1.35),
    solid = area(main) / area(hull(main)),
    round = area(main) / (Math.PI * ring.r ** 2);
  const line = spine(main, field),
    long = length(line) / Math.max(1, 2 * deep);
  const bend = Math.abs(angleBetween(line)),
    kind = many ? 'many' : long > 3 ? (bend > 1 ? 'corner' : 'tear') : round > 0.72 && solid > 0.9 ? 'round' : solid > 0.9 ? 'oval' : 'odd';
  return {
    holes: list,
    main,
    field,
    all,
    c: ring.c,
    r: ring.r,
    axis: a,
    line,
    long,
    bend,
    solid,
    round,
    kind,
    deep,
    size,
    w: box(all).w,
    h: box(all).h,
    needsPatch: deep * 2 > SMALL,
  };
}

function angleBetween(line) {
  const n = line.length,
    a = unit(sub(line[Math.floor(n * 0.35)], line[0])),
    b = unit(sub(line[n - 1], line[Math.floor(n * 0.65)]));
  return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
}

/** Grows a body around the hole. shape(t) gives the radius of the ideal body in direction t (any unit).
 *  The body is made just big enough, and where the hole still sticks out, it bulges. */
export function hug(H, c, shape, { margin = COVER + 0.6, least = 0, soft = 3, n = 120, give = 0.16 } = {}) {
  const reach = new Float64Array(n),
    ideal = new Float64Array(n);
  for (let i = 0; i < n; i++) ideal[i] = shape((i * TAU) / n);
  for (const p of H.all) {
    const d = sub(p, c),
      r = Math.hypot(...d) + margin,
      i = Math.round(((Math.atan2(d[1], d[0]) + TAU) / TAU) * n);
    for (let k = -3; k <= 3; k++) {
      const j = (i + k + n) % n,
        w = Math.cos(((k * TAU) / n) * 1.2);
      reach[j] = Math.max(reach[j], r * w);
    }
  }
  // The scale that leaves only small bulges.
  const need = [...reach].map((r, i) => r / ideal[i]).sort((a, b) => a - b),
    k = Math.max(least, need[n - 1] / (1 + give), need[Math.floor(n * 0.86)]);
  let r = [...ideal].map((v, i) => {
    const a = v * k,
      b = reach[i];
    return b > a ? b : a;
  });
  const bulge = Math.max(0, ...need.map((v) => v / k - 1));
  for (let t = 0; t < soft; t++) r = r.map((v, i) => Math.max(reach[i], (r[(i + n - 1) % n] + 2 * v + r[(i + 1) % n]) / 4));
  return {
    c,
    k,
    bulge,
    r: (t) => {
      const x = ((((t / TAU) * n) % n) + n) % n,
        i = Math.floor(x);
      return r[i % n] * (1 - x + i) + r[(i + 1) % n] * (x - i);
    },
    poly: r.map((v, i) => polar(c, v, (i * TAU) / n)),
  };
}

const circle = (c, r, n = 48) =>
  Array.from({ length: n }, (_, i) => polar(c, typeof r === 'function' ? r((i * TAU) / n) : r, (i * TAU) / n));
const ellipse = (c, a, b, t = 0, n = 48) =>
  Array.from({ length: n }, (_, i) => add(c, turn([a * Math.cos((i * TAU) / n), b * Math.sin((i * TAU) / n)], t)));
const superellipse =
  (a, b, e = 2) =>
  (t) =>
    Math.pow(Math.pow(Math.abs(Math.cos(t)) / a, e) + Math.pow(Math.abs(Math.sin(t)) / b, e), -1 / e);
const G = (name, thread, tech, stitches, more = {}) => ({ name, thread, tech, stitches, ...more });
const tilt = (H, most = 0.6) => {
  let t = H.axis.angle;
  if (t > Math.PI / 2) t -= Math.PI;
  if (t < -Math.PI / 2) t += Math.PI;
  return H.axis.length / H.axis.width < 1.15 ? 0 : clamp(t, -most, most);
};

/** A place around the picture that is free, for stars and flowers. */
function scatter(H, body, count, { near = 4, far = 14, apart = 7, seed = 3, from = 0, to = TAU } = {}) {
  const r = random(seed),
    out = [];
  for (let i = 0; i < 400 && out.length < count; i++) {
    const t = from + r() * (to - from),
      p = polar(body.c, body.r(t) + near + r() * (far - near), t);
    if (out.every((q) => dist(p, q) > apart)) out.push(p);
  }
  return out;
}

/** Fills an area and remembers its outline, so that it can also be made from a piece of fabric. */
const area_ = (name, thread, poly, o = {}, more = {}) => G(name, thread, 'fill', fill(poly, o), { poly, ...more });
/** Away from the hole, at any place. */
const away = (H, p) => {
  const o = H.field;
  return unit([o.at([p[0] + 0.8, p[1]]) - o.at([p[0] - 0.8, p[1]]), o.at([p[0], p[1] + 0.8]) - o.at([p[0], p[1] - 0.8])]);
};
/** Short stitches over the edge of the hole, like grass or eyelashes: from the patch out into the cloth. */
function edge(H, { inn = 1.6, out = 3.4, step = 1.7, uneven = 0.3, seed = 4, level = 0.3 } = {}) {
  const r = random(seed),
    lists = [];
  for (const h of H.field.contour(level)) {
    const p = smooth(h, 4),
      n = Math.max(8, Math.round(perimeter(p) / step)),
      s = [];
    resample(p, n, true).forEach((q, i) => {
      const w = away(H, q),
        a = add(q, mul(w, -inn * (1 + uneven * (r() - 0.5)))),
        b = add(q, mul(w, out * (1 + uneven * 2 * (r() - 0.5))));
      s.push(i % 2 ? { a: b, b: a } : { a, b });
    });
    lists.push(s);
  }
  return nearest(lists);
}
/** A petal with a round tip, covered lengthwise. */
const petalShape = (root, t, l, w, point = 1) => {
  const p = [];
  for (let i = 0; i < 26; i++) {
    const u = (i / 26) * TAU,
      x = 0.5 - 0.5 * Math.cos(u),
      y = ((Math.sin(u) * w) / 2) * Math.pow(x, 0.28) * Math.pow(1 - x * 0.15, point);
    p.push(add(root, turn([x * l, y], t)));
  }
  return p;
};
/** Lines that follow the hole at a distance, like rings in water. */
const ring = (H, level, step, space) =>
  nearest(
    H.field
      .contour(level)
      .filter((l) => perimeter(l) > 12)
      .map((l) => run(smooth(l, 6), step, space, true)),
  );
/** The place in the hole that is farthest from its edge. */
function heart(H, poly = H.main) {
  const b = box(poly);
  let best = -1,
    at = H.c;
  for (let y = b.y0; y <= b.y1; y += 0.5)
    for (let x = b.x0; x <= b.x1; x += 0.5) {
      const d = -H.field.at([x, y]);
      if (d > best && inside([x, y], poly)) {
        best = d;
        at = [x, y];
      }
    }
  return { c: at, r: best };
}
const smile = (c, w, h) => curve([add(c, [-w, 0]), add(c, [0, h]), add(c, [w, 0])], 0.6);

export const M = {};

/* ---------- Round holes ---------- */

M.moon = (H) => {
  const b = hug(H, H.c, () => 1, { least: 9 }),
    R = b.k,
    face = R > 11,
    craters = [
      [-0.42, -0.42, 0.24],
      [-0.02, -0.7, 0.13],
      [0.6, -0.28, 0.13],
    ].map(([x, y, r]) => circle(add(b.c, mul([x, y], R)), Math.max(1.5, r * R), 28));
  const eye = (s) => {
    const e = add(b.c, [s * R * 0.3, R * 0.06]),
      w = R * 0.15;
    return curve([add(e, [-w, 0]), add(e, [0, w * 0.75]), add(e, [w, 0])], 0.6);
  };
  const stars = scatter(H, b, 7, { near: 4.5, far: Math.max(11, R * 0.55), apart: R * 0.62, seed: 12 });
  return {
    colours: ['#F6E3A1', '#DDBE6A', '#3A3357', '#FFF6D8', '#F29C9C'],
    patch: { colour: '#E9D38C' },
    body: b,
    groups: [
      area_('moon', 0, b.poly, { angle: -0.32, without: craters }),
      G(
        'craters',
        1,
        'fill',
        craters.flatMap((c, i) => fill(c, { angle: 1.1, seed: i })),
      ),
      ...(face
        ? [
            G(
              'face',
              2,
              'back',
              [...back(eye(-1), 1.8), ...back(eye(1), 1.8), ...back(smile(add(b.c, [0, R * 0.34]), R * 0.1, R * 0.06), 1.6)],
              { w: 0.8 },
            ),
            G(
              'cheeks',
              4,
              'fill',
              [-1, 1].flatMap((s) => fill(circle(add(b.c, [s * R * 0.52, R * 0.3]), Math.max(1.4, R * 0.105), 20), { angle: 0 })),
            ),
          ]
        : []),
      G('stars', 3, 'star', nearest(stars.map((p, i) => star(p, [2.8, 1.7, 2.2][i % 3], i % 3 === 1 ? 2 : 4, i * 0.4)))),
    ],
  };
};

M.sunflower = (H) => {
  const b = hug(H, H.c, () => 1, { least: 6.5, margin: COVER + 0.2 }),
    R = b.k,
    n = clamp(Math.round((TAU * R) / 7.6), 9, 20),
    L = clamp(R * 0.82, 8.5, 15),
    petals = [],
    under = [],
    spin = 0.17;
  for (let i = 0; i < n; i++) {
    const t = spin + (i * TAU) / n,
      w = ((TAU * (b.r(t) + L * 0.5)) / n) * 0.98,
      u = t + Math.PI / n;
    under.push(fill(petalShape(polar(b.c, b.r(u) + L * 0.16, u), u, L * 0.88, w * 0.74), { angle: u, gap: 1.12, seed: i + 40 }));
    petals.push(fill(petalShape(polar(b.c, b.r(t) - 1.2, t), t, L * 0.98, w), { angle: t, gap: 1.08, seed: i }));
  }
  const seeds = [],
    m = Math.floor((TAU * (R - 1.6)) / 2.7);
  for (let i = 0; i < m; i++) {
    const t = (i * TAU) / m;
    seeds.push(...knot(polar(b.c, b.r(t) - 1.7, t)));
  }
  return {
    colours: ['#F6BE37', '#DE861F', '#6B3F22', '#A0662F'],
    patch: { colour: '#6B3F22' },
    body: b,
    groups: [
      G('petals', 1, 'fill', under.flat()),
      G('petals', 0, 'fill', petals.flat()),
      area_('seeds', 2, b.poly, { angle: 0.5 }),
      G('knots', 3, 'knot', seeds),
    ],
  };
};

M.snail = (H) => {
  const s = H.axis.d[0] < 0 ? -1 : 1,
    b = hug(H, H.c, () => 1, { least: 8 }),
    R = b.k,
    c = b.c,
    at = (x, y) => add(c, [s * x * R, y * R]);
  const body = curve(
    [
      at(1.32, 1.12),
      at(0.7, 0.72),
      at(-0.6, 0.7),
      at(-1.02, 0.34),
      at(-1.12, -0.16),
      at(-1.42, -0.34),
      at(-1.72, -0.12),
      at(-1.7, 0.42),
      at(-1.36, 1.02),
      at(-0.7, 1.2),
      at(0.4, 1.2),
    ],
    0.8,
    true,
  );
  const spiral = [];
  for (let t = 0.4; t < TAU * 2.15; t += 0.16) {
    const q = t / (TAU * 2.15);
    spiral.push(polar(c, b.r(s > 0 ? t : Math.PI - t) * (q * 0.88), s > 0 ? t : Math.PI - t));
  }
  const horn = [
    [at(-1.36, -0.34), at(-1.3, -0.86)],
    [at(-1.6, -0.26), at(-1.8, -0.76)],
  ];
  const grass = [];
  const r = random(9);
  for (let x = -1.7; x < 1.75; x += 0.26) {
    const p = at(x + r() * 0.1, 1.3 + r() * 0.06);
    grass.push({ a: p, b: add(p, [(r() - 0.5) * 2.4, -2.4 - r() * 2.4]) });
  }
  return {
    colours: ['#E9864F', '#F7CFA0', '#8C3F2B', '#F3E3C3', '#7FA65A', '#3A2A33'],
    patch: { colour: '#E9864F' },
    body: b,
    groups: [
      area_('body', 3, body, { angle: 0.12 * s }),
      area_('shell', 0, b.poly, { angle: -0.5 * s }, { cloth: 'dots' }),
      G('spiral', 2, 'back', back(spiral, 2.6), { w: 1.15 }),
      G(
        'horns',
        3,
        'back',
        horn.flatMap((l) => back(l, 3)),
        { w: 0.8 },
      ),
      G('eyes', 5, 'knot', [...knot(horn[0][1]), ...knot(horn[1][1])]),
      G('smile', 5, 'back', back(smile(at(-1.52, 0.22), R * 0.09, R * 0.05), 1.4), { w: 0.6 }),
      G('grass', 4, 'line', grass),
    ],
  };
};

M.planet = (H) => {
  const b = hug(H, H.c, () => 1, { least: 8 }),
    R = b.k,
    c = b.c,
    t0 = -0.38,
    stripes = [],
    cut = [-1.4, -0.52, -0.2, 0.22, 0.55, 1.4],
    to = (p) => turn(p, t0, c);
  for (let i = 0; i < 5; i++) {
    const y0 = cut[i] * R,
      y1 = cut[i + 1] * R,
      wave = (x, y) => y + Math.sin((x / R) * 2.2 + i) * R * 0.05;
    const top = [],
      bot = [];
    for (let x = -1.2; x <= 1.21; x += 0.1) {
      top.push([x * R, i ? wave(x * R, y0) : y0]);
      bot.unshift([x * R, i < 4 ? wave(x * R + 0, y1) + 0 : y1]);
    }
    if (i) for (let k = 0; k < top.length; k++) top[k] = stripes[i - 1].bot[top.length - 1 - k];
    stripes.push({ top, bot, poly: [...top, ...bot].map((p) => to(add(c, p))) });
  }
  const clip = (poly) => clipTo(poly, b.poly),
    A = R * 1.72,
    B = R * 0.42,
    ringAt = (k, t) => to(add(c, [A * k * Math.cos(t), B * k * Math.sin(t)]));
  const arc = (k) => {
    const p = [];
    for (let t = -1.12; t <= Math.PI + 1.121; t += 0.05) p.push(ringAt(k * (1 - 0.1 * Math.max(0, -Math.sin(t))), t));
    return p;
  };
  const hoop = band(arc(1.06), arc(0.8), 1.05).flatMap(({ a, b: e }) => {
    // the far side of the ring disappears behind the planet
    if (turn(sub(mix(a, e, 0.5), c), -t0)[1] > 0) return [{ a, b: e }];
    const ia = inside(a, b.poly),
      ie = inside(e, b.poly);
    if (ia && ie) return [];
    if (ia || ie) {
      let [o, i] = ia ? [e, a] : [a, e];
      for (let k = 0; k < 8; k++) {
        const q = mix(o, i, 0.5);
        if (inside(q, b.poly)) i = q;
        else {
          const z = mix(q, i, 0.5);
          if (inside(z, b.poly)) {
            i = q;
            break;
          }
          i = mix(i, z, 0.5);
        }
      }
      return dist(o, i) > 1 ? [{ a: o, b: i }] : [];
    }
    return [{ a, b: e }];
  });
  const stars = scatter(H, hug(H, c, superellipse(1.7, 1), { least: R }), 6, { near: 3, far: 10, apart: R * 0.8, seed: 5 });
  return {
    colours: ['#EFA08B', '#F6D2A8', '#C8617A', '#8ED1C6', '#FFF3D0'],
    patch: { colour: '#EFA08B' },
    body: b,
    groups: [
      ...stripes.map((s, i) =>
        area_('planet', [0, 1, 2, 1, 0][i], clip(s.poly), { angle: t0, seed: i + 1 }, { cloth: i === 2 ? 'dots' : 'plain' }),
      ),
      G('ring', 3, 'band', hoop),
      G('stars', 4, 'star', nearest(stars.map((p, i) => star(p, [2.3, 1.5][i % 2], i % 2 ? 2 : 3, i)))),
    ],
  };
};

/** The part of one outline that lies in another convex-like outline (Sutherland-Hodgman on the hull). */
function clipTo(poly, by) {
  let out = poly;
  const h = hull(by),
    s = Math.sign(
      h.reduce((v, p, i) => {
        const q = h[(i + 1) % h.length];
        return v + p[0] * q[1] - q[0] * p[1];
      }, 0),
    );
  for (let i = 0; i < h.length; i++) {
    const a = h[i],
      b = h[(i + 1) % h.length],
      side = (p) => s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])),
      inp = out;
    out = [];
    for (let k = 0; k < inp.length; k++) {
      const p = inp[k],
        q = inp[(k + 1) % inp.length],
        u = side(p),
        v = side(q);
      if (u >= 0) out.push(p);
      if (u >= 0 !== v >= 0) out.push(mix(p, q, u / (u - v)));
    }
    if (!out.length) return out;
  }
  return out;
}

/* ---------- Any hole: its own outline stays a part of the picture ---------- */

M.pond = (H) => {
  const h = heart(H),
    k = clamp(h.r * 0.62, 0, 8),
    big = h.r > 5.5,
    c = add(h.c, [0, k * 0.1]),
    at = (x, y) => add(c, [x * k, y * k]);
  const duck = curve(
    [
      at(-1.0, -0.12),
      at(-0.55, 0.12),
      at(-0.1, -0.05),
      at(0.08, -0.55),
      at(0.38, -0.92),
      at(0.78, -0.78),
      at(0.86, -0.4),
      at(0.62, -0.08),
      at(0.7, 0.3),
      at(0.36, 0.7),
      at(-0.42, 0.72),
      at(-0.88, 0.4),
    ],
    0.5,
    true,
  );
  const reeds = [],
    out = around(H.field.contour(5.5)[0] || H.main),
    r = random(6);
  for (let i = 0; i < 3; i++) {
    const y = out.c[1] + out.r * 0.42 - i * 1.2,
      x =
        Math.max(
          ...crossings(
            (H.field.contour(3.4)[0] || H.main).map(([u, v]) => [v, u]),
            y,
          ),
          out.c[0] + out.r * 0.5,
        ) -
        0.6 +
        i * 2.6,
      p = [x, y],
      q = add(p, [(i - 1) * 1.6 + 1, -11 - r() * 4 - out.r * 0.12]);
    reeds.push([p, q]);
  }
  return {
    colours: ['#7DB9D9', '#F6C445', '#5E9B57', '#CFE8F2', '#E8742E', '#26324F', '#8A5A34'],
    patch: { colour: '#4C93BF' },
    groups: [
      G('grass', 2, 'line', edge(H, { inn: 1.8, out: 3.4, step: 1.5, uneven: 0.7 })),
      ...(big
        ? [
            G('water', 3, 'run', [...run([at(-1.7, 0.95), at(-0.5, 0.95)], 2.4, 1.3), ...run([at(0.4, 1.0), at(1.7, 1.0)], 2.4, 1.3)], {
              w: 0.7,
            }),
            area_('duck', 1, duck, { angle: 0.25 }),
            G('beak', 4, 'line', [
              { a: at(0.8, -0.62), b: at(1.22, -0.5) },
              { a: at(0.82, -0.46), b: at(1.2, -0.44) },
            ]),
            G('eye', 5, 'knot', knot(at(0.52, -0.62)), { w: 0.8 }),
            G('wing', 4, 'back', back(curve([at(-0.62, 0.16), at(-0.25, 0.42), at(0.2, 0.22)], 0.5), 1.8), { w: 0.7 }),
          ]
        : []),
      G('ripples', 0, 'run', ring(H, 6.2, 3.6, 1.9)),
      G('ripples', 3, 'run', ring(H, 9.4, 3.2, 2.4), { w: 0.85 }),
      G('ripples', 0, 'run', ring(H, 12.8, 2.4, 3.2), { w: 0.7 }),
      G(
        'reeds',
        2,
        'back',
        reeds.flatMap((l) => back(l, 4)),
      ),
      G(
        'reeds',
        6,
        'band',
        reeds.flatMap(([p, q]) => rope([mix(p, q, 0.78), mix(p, q, 1.12)], 2.3, 1)),
      ),
    ],
  };
};

M.monster = (H) => {
  // The body is the hole itself, made bigger: whatever the shape of the mouth, the monster fits.
  const big = H.kind === 'tear' || H.kind === 'corner',
    D = clamp(5 + H.r * 0.28, 7, 10.5),
    skin = smooth(H.field.contour(D).sort((a, b) => area(b) - area(a))[0], 16),
    c = centre(skin),
    r = random(8),
    fur = [],
    o = H.field,
    lip = 2.6;
  const out = (p) => unit([o.at([p[0] + 0.6, p[1]]) - o.at([p[0] - 0.6, p[1]]), o.at([p[0], p[1] + 0.6]) - o.at([p[0], p[1] - 0.6])]),
    rows = Math.max(2, Math.round((D - lip) / 2.3));
  for (let k = rows - 1; k >= 0; k--) {
    const line =
        k === rows - 1 ? skin : smooth(o.contour(lip + 1.2 + ((k + 0.2) * (D - lip)) / rows).sort((a, b) => area(b) - area(a))[0], 10),
      n = Math.round(perimeter(line) / 1.6),
      q = resample(line, n, true);
    q.forEach((p, i) => {
      const w = turn(out(p), (r() - 0.5) * 0.75),
        l = 3.4 + r() * 2.4,
        a = add(p, mul(w, 0.6 + r() * 2)),
        e = add(p, mul(w, -l * 0.72));
      if (o.at(e) > lip - 0.9) fur.push({ a: i % 2 ? a : e, b: i % 2 ? e : a, k });
    });
  }
  const lips = edge(H, { inn: 0.8, out: lip + 0.3, step: 1.02, uneven: 0 });
  const teeth = [],
    tb = box(H.main),
    tw = clamp(tb.w / 8, 2.8, 4.8);
  for (let x = tb.x0 + tw * 0.8, i = 0; x < tb.x1 - tw * 0.5; x += tw * 1.25, i++)
    for (const up of [1, -1]) {
      if (up < 0 && i % 2 === 0) continue;
      const ys = crossings(H.main, x),
        top = up > 0 ? ys[0] : ys[ys.length - 1],
        hgt = ys.length ? Math.abs(ys[ys.length - 1] - ys[0]) : 0;
      if (hgt < 4) continue;
      const l = Math.min(tw * 1.3, hgt * 0.4),
        tri = [
          [x - tw / 2, top - up * 0.3],
          [x + tw / 2, top - up * 0.3],
          [x + tw * 0.14, top + up * l],
          [x - tw * 0.14, top + up * l],
        ];
      teeth.push(fill(tri, { angle: Math.PI / 2, gap: 0.95 }));
    }
  const sb = box(skin),
    e = clamp(sb.w * 0.092, 3, 5.6),
    at = (x) => {
      const ys = crossings(skin, c[0] + x);
      return [c[0] + x, ys[0]];
    },
    ey = (big ? [-1.05, 1.05] : [-1, 0, 1]).map((s) => add(at(s * e * 2.05), [0, -e * (s ? 0.15 : 0.35)]));
  const horn = (s) => {
    const p = at(s * Math.min(sb.w * 0.36, e * 5.2));
    return rope([add(p, [0, 1.5]), add(p, [s * e * 0.35, -e * 0.7]), add(p, [s * e * 0.2, -e * 1.9])], (u) => e * 0.95 * (1 - u) + 1.2, 1);
  };
  return {
    colours: ['#7A5BB5', '#F2799A', '#FFFBEF', '#2A2140', '#F4C04A'],
    patch: { colour: '#4A1730' },
    body: { c, poly: skin },
    groups: [
      G('horns', 4, 'band', [...horn(-1), ...horn(1)]),
      G(
        'fur',
        0,
        'line',
        fur.map(({ a, b }) => ({ a, b })),
        { w: 1.05 },
      ),
      G('lips', 1, 'band', lips),
      G('teeth', 2, 'fill', nearest(teeth)),
      G(
        'eyes',
        2,
        'fill',
        ey.flatMap((p, i) => fill(circle(p, i === 1 && !big ? e * 1.1 : e, 30), { angle: Math.PI / 2 })),
      ),
      G(
        'pupils',
        3,
        'fill',
        ey.flatMap((p, i) =>
          fill(circle(add(p, [(big ? [0.3, -0.3] : [0.3, 0, -0.3])[i] * e, e * 0.28]), e * 0.5, 22), { angle: 0, gap: 0.9 }),
        ),
      ),
      G(
        'shine',
        2,
        'knot',
        ey.flatMap((p, i) => knot(add(p, [((big ? [0.3, -0.3] : [0.3, 0, -0.3])[i] - 0.16) * e, e * 0.1]))),
        { w: 0.6 },
      ),
    ],
  };
};

function crossings(poly, x) {
  const ys = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const p = poly[i],
      q = poly[j];
    if (p[0] > x !== q[0] > x) ys.push(p[1] + ((x - p[0]) * (q[1] - p[1])) / (q[0] - p[0]));
  }
  return ys.sort((a, b) => a - b);
}

M.peek = (H) => {
  const h = heart(H),
    e = clamp(h.r * 0.44, 1.8, 6),
    wide = crossings(
      H.main.map(([x, y]) => [y, x]),
      h.c[1],
    ),
    x0 = wide[0],
    x1 = wide[wide.length - 1],
    gap = Math.min(e * 1.15, (x1 - x0) / 2 - e - 0.5),
    up = add(h.c, [0, -h.r * 0.1]),
    eyes = [
      [-gap, 0],
      [gap, 0],
    ].map((d) => add(up, d)),
    paws = [],
    nails = [];
  const fw = clamp(H.w * 0.075, 1.9, 2.9);
  for (const s of [-1, 1]) {
    // fingers that hold on to the lower edge
    const x = h.c[0] + s * clamp((x1 - x0) * 0.33, fw * 2.2, 14);
    for (let i = -1; i <= 1; i++) {
      const X = x + i * fw * 1.18,
        ys = crossings(H.main, X);
      if (!ys.length) continue;
      const y = ys[ys.length - 1],
        l = fw * (i ? 1.45 : 1.75);
      paws.push(
        rope(
          [
            [X, y - 1.5],
            [X, y + l],
          ],
          (t) => fw * Math.sqrt(1 - Math.max(0, (t - 0.72) / 0.28) ** 2 * 0.72),
          1,
        ),
      );
    }
  }
  return {
    colours: ['#F2B134', '#FFF9E3', '#20193A', '#7FD1AE', '#E4572E'],
    patch: { colour: '#231C3F' },
    groups: [
      G('edge', 0, 'line', edge(H, { inn: 1.2, out: 3.6, step: 1.9, uneven: 0.15 }), { w: 1.05 }),
      G('outline', 4, 'run', ring(H, 6.4, 3.4, 1.8)),
      G(
        'eyes',
        1,
        'fill',
        eyes.flatMap((p) => fill(circle(p, e, 30), { angle: Math.PI / 2 })),
      ),
      G(
        'pupils',
        2,
        'fill',
        eyes.flatMap((p) => fill(circle(add(p, [e * 0.12, e * 0.16]), Math.max(1.1, e * 0.52), 22), { angle: 0, gap: 0.9 })),
      ),
      G(
        'shine',
        1,
        'knot',
        eyes.flatMap((p) => knot(add(p, [-e * 0.08, -e * 0.08]))),
        { w: 0.55 },
      ),
      G('paws', 3, 'band', nearest(paws)),
      ...(nails.length ? [G('nails', 4, 'knot', nails)] : []),
    ],
  };
};

M.egg = (H) => {
  const raw = smooth(H.field.contour(4.4).sort((a, b) => area(b) - area(a))[0], 14),
    c = centre(raw),
    n = 120,
    white = resample(raw, n, true).map((p, i) =>
      add(p, mul(unit(sub(p, c)), 0.9 + 0.9 * Math.sin((i / n) * TAU * 5 + 1) + 0.5 * Math.sin((i / n) * TAU * 3))),
    );
  const h = heart(H),
    y = mix(h.c, c, 0.35),
    R = clamp(Math.sqrt(area(white) / Math.PI) * 0.44, 4.5, 13),
    yolk = circle(y, R, 44),
    shine = ellipse(add(y, [-R * 0.38, -R * 0.42]), R * 0.26, R * 0.15, -0.6, 20);
  return {
    colours: ['#FFFDF4', '#F7A823', '#FFE9A8', '#C98A45', '#E9E2CF'],
    patch: { colour: '#F7F2E4' },
    body: { c, r: () => 0, poly: white },
    groups: [
      area_('white', 0, white, { angle: 0.18, without: [yolk] }),
      G('rim', 3, 'back', back(smooth(white, 2), 3, true), { w: 0.9 }),
      area_('yolk', 1, yolk, { angle: -0.6 }),
      G('shine', 2, 'fill', fill(shine, { angle: -0.6 })),
      G('pepper', 3, 'knot', scatterIn(white, yolk, 6, 21).flatMap(knot), { w: 0.6 }),
    ],
  };
};

function scatterIn(poly, not, count, seed) {
  const r = random(seed),
    b = box(poly),
    out = [];
  for (let i = 0; i < 500 && out.length < count; i++) {
    const p = [b.x0 + r() * b.w, b.y0 + r() * b.h];
    if (
      [
        [0, 0],
        [2.6, 0],
        [-2.6, 0],
        [0, 2.6],
        [0, -2.6],
      ].every((d) => inside(add(p, d), poly) && !inside(add(p, d), not)) &&
      out.every((q) => dist(p, q) > 5)
    )
      out.push(p);
  }
  return out;
}

M.web = (H) => {
  const h = heart(H),
    c = mix(h.c, H.c, 0.4),
    n = 9,
    r = random(4),
    t = Array.from({ length: n }, (_, i) => ((i + (r() - 0.5) * 0.35) * TAU) / n + 0.2),
    reach = hug(H, c, () => 1, { margin: 7, soft: 4, least: 11 }),
    R = t.map((a) => reach.r(a) + 1 + r() * 4),
    rings = Math.max(3, Math.round(reach.k / 4.6)),
    spokes = [],
    net = [];
  t.forEach((a, i) => {
    const p = polar(c, R[i], a),
      m = Math.max(1, Math.ceil(R[i] / 7.5)),
      l = [];
    for (let k = m; k > 0; k--) l.push({ a: mix(c, p, (k - 1) / m), b: mix(c, p, k / m) });
    spokes.push(i % 2 ? l.reverse() : l.reverse());
  });
  for (let k = 1; k <= rings; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        f = (k - 0.25) / rings,
        p = polar(c, R[i] * f * 0.93, t[i]),
        q = polar(c, R[j] * f * 0.93, t[j] + (j ? 0 : TAU)),
        sag = mix(mix(p, q, 0.5), c, 0.1),
        l = dist(p, sag) + dist(sag, q);
      if (l > 7.5) net.push({ a: sag, b: p }, { a: q, b: sag });
      else net.push({ a: p, b: q });
    }
  const x = polar(c, R[2] * 1.0, t[2]),
    drop = 9 + H.r * 0.25,
    s = [x[0] + 1, x[1] + drop],
    legs = [];
  for (const d of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const u = -0.75 + i * 0.5,
        k = add(s, [d * 3.1, u * 2.6 - 0.8]);
      legs.push({ a: add(s, [d * 0.8, u * 0.8]), b: k }, { a: k, b: add(k, [d * 1.5, 1.7 + i * 0.15]) });
    }
  return {
    colours: ['#F5F3EA', '#E4572E', '#1C1830', '#A9B7D6'],
    patch: { colour: '#39346B' },
    groups: [
      G('edge', 3, 'line', edge(H, { inn: 1.2, out: 2.6, step: 2.1, uneven: 0.2 }), { w: 0.8 }),
      G('spokes', 0, 'back', spokes.flat(), { w: 0.8 }),
      G('net', 0, 'line', net, { w: 0.7 }),
      G('thread', 0, 'back', back([x, add(s, [0, -2.4])], 4), { w: 0.5 }),
      G('legs', 2, 'line', legs, { w: 0.6 }),
      area_('spider', 1, ellipse(s, 2.4, 3, 0, 26), { angle: 0 }),
      G('eyes', 0, 'knot', [...knot(add(s, [-0.8, 1.2])), ...knot(add(s, [0.8, 1.2]))], { w: 0.5 }),
    ],
  };
};

M.whale = (H) => {
  const t = tilt(H, 0.35),
    shape = (a) => superellipse(1.5, 1, 2.3)(a) * (1 + 0.08 * Math.cos(a)),
    b = hug(H, H.c, (a) => shape(a - t), { least: 8.5, soft: 5 }),
    R = b.k,
    c = b.c,
    at = (x, y) => add(c, turn([x * R, y * R], t));
  const tail = curve(
    [
      at(1.18, -0.3),
      at(1.55, -0.62),
      at(1.7, -1.0),
      at(1.52, -1.42),
      at(1.86, -1.38),
      at(2.02, -1.12),
      at(2.26, -1.34),
      at(2.56, -1.24),
      at(2.3, -0.82),
      at(2.02, -0.62),
      at(1.72, 0.02),
      at(1.25, 0.42),
    ],
    0.8,
    true,
  );
  const all = unite([b.poly, tail]),
    belly = b.poly.filter((_, i) => {
      const a = (i * TAU) / b.poly.length - t;
      return Math.sin(a) > 0.28;
    }),
    low = [...belly.map((p) => mix(p, c, 0.0))],
    cut = curve([low[low.length - 1], at(-0.8, 0.52), at(0.2, 0.62), low[0]], 0.8);
  const bellyPoly = [...low, ...cut.slice(1, -1)],
    lines = [0.3, 0.62].map((k) =>
      curve([at(-1.28 + k * 0.42, 0.52 + k * 0.36), at(-0.3, 0.7 + k * 0.42), at(0.68 - k * 0.2, 0.56 + k * 0.34)], 0.8),
    );
  const sp = at(-0.42, -1.08),
    drops = [
      [-0.55, -0.55],
      [-0.22, -0.86],
      [0.22, -0.86],
      [0.55, -0.55],
    ].map(([x, y]) => add(sp, turn([x * R * 0.72, y * R * 0.72], t))),
    jets = [-1, 1].map((d) => curve([sp, add(sp, turn([d * R * 0.08, -R * 0.36], t)), add(sp, turn([d * R * 0.34, -R * 0.52], t))], 0.7));
  const wave = (y, x0, x1) => {
    const p = [];
    for (let x = x0; x <= x1; x += 0.08) p.push(at(x, y + 0.09 * Math.sin(x * 5.2)));
    return p;
  };
  return {
    colours: ['#5FA8D3', '#DCEFF5', '#1E2A4A', '#F7F3E8', '#9FD3E6', '#F29C9C'],
    patch: { colour: '#5FA8D3' },
    body: b,
    groups: [
      area_('whale', 0, all, { angle: t + 0.04, without: [bellyPoly] }),
      area_('belly', 1, bellyPoly, { angle: t }),
      G(
        'belly',
        0,
        'back',
        lines.flatMap((l) => back(l, 2.8)),
        { w: 0.7 },
      ),
      G('eye', 2, 'knot', knot(at(-0.92, 0.08)), { w: 1.25 }),
      G('smile', 2, 'back', back(curve([at(-1.3, 0.26), at(-1.12, 0.4), at(-0.92, 0.36)], 0.5), 1.7), { w: 0.7 }),
      G('cheek', 5, 'fill', fill(circle(at(-0.68, 0.3), Math.max(1.2, R * 0.1), 16), { angle: t })),
      G(
        'water',
        4,
        'back',
        jets.flatMap((l) => back(l, 2.4)),
      ),
      G(
        'drops',
        3,
        'loop',
        drops.flatMap((p) => loop(p, add(p, turn([0, R * 0.22 + 1.2], t)))),
      ),
      G('waves', 4, 'run', [...run(wave(1.36, -1.7, 1.6), 3.4, 1.8), ...run(wave(1.62, -1.2, 2.1), 3.4, 1.8)]),
    ],
  };
};

/** One outline around several overlapping ones. */
function unite(polys) {
  return smooth(new Field(polys, 4, 0.4).contour(0.05).sort((a, b) => area(b) - area(a))[0], 3);
}

M.cat = (H) => {
  const b = hug(H, H.c, superellipse(1.12, 0.98, 2.3), { least: 8.5, soft: 5 }),
    R = b.k,
    c = b.c,
    at = (x, y) => add(c, [x * R, y * R]);
  const ear = (s) => curve([at(s * 0.3, -0.8), at(s * 0.62, -1.22), at(s * 0.9, -1.56), at(s * 1.02, -1.2), at(s * 1.06, -0.4)], 0.8, true),
    inner = (s) => [at(s * 0.58, -0.98), at(s * 0.88, -1.34), at(s * 0.94, -0.78)],
    all = unite([b.poly, ear(-1), ear(1)]);
  const eye = (s) => ellipse(at(s * 0.44, 0.02), R * 0.19, R * 0.22, 0, 28),
    nose = [at(-0.1, 0.3), at(0.1, 0.3), at(0, 0.42)],
    wh = [-1, 1].flatMap((s) =>
      [
        [0.3, 0.02],
        [0.44, 0],
        [0.58, -0.03],
      ].flatMap(([y, k]) => back([at(s * 0.62, y), at(s * 1.42, y + (y - 0.44) * 0.5 + k)], 5)),
    );
  const stripes = [
    [0, -0.92, 0, -0.52],
    [-0.24, -0.86, -0.17, -0.56],
    [0.24, -0.86, 0.17, -0.56],
  ].map(([x, y, u, v]) => rope([at(x, y), at(u, v)], (q) => R * 0.12 * (1 - q * 0.6) + 0.8, 1));
  return {
    colours: ['#F0A04B', '#FBE3C0', '#2B2140', '#C9682A', '#F29C9C', '#9BC53D'],
    patch: { colour: '#F0A04B' },
    body: b,
    groups: [
      area_('cat', 0, all, { angle: 0.08 }),
      G(
        'ears',
        4,
        'fill',
        [-1, 1].flatMap((s) => fill(inner(s), { angle: s * 1.1 })),
      ),
      G('stripes', 3, 'band', stripes.flat()),
      area_('muzzle', 1, ellipse(at(0, 0.5), R * 0.42, R * 0.27, 0, 36), { angle: 0 }),
      G(
        'eyes',
        5,
        'fill',
        [-1, 1].flatMap((s) => fill(eye(s), { angle: Math.PI / 2 })),
      ),
      G(
        'pupils',
        2,
        'fill',
        [-1, 1].flatMap((s) =>
          fill(ellipse(at(s * 0.44, 0.03), Math.max(1.1, R * 0.095), R * 0.17, 0, 24), { angle: Math.PI / 2, gap: 0.85 }),
        ),
      ),
      G(
        'shine',
        1,
        'knot',
        [-1, 1].flatMap((s) => knot(at(s * 0.44 - 0.04, -0.06))),
        { w: 0.6 },
      ),
      G('nose', 4, 'fill', fill(nose, { angle: 0, gap: 0.9 })),
      G(
        'mouth',
        2,
        'back',
        [...back(smile(at(-0.13, 0.47), R * 0.13, R * 0.09), 1.6), ...back(smile(at(0.13, 0.47), R * 0.13, R * 0.09), 1.6)],
        { w: 0.7 },
      ),
      G('whiskers', 1, 'back', wh, { w: 0.6 }),
    ],
  };
};

/* ---------- Long tears ---------- */

M.branch = (H) => {
  const r = random(3),
    flip = H.line[0][1] < H.line[H.line.length - 1][1],
    line = flip ? [...H.line].reverse() : H.line,
    ext = (p, q, d) => add(p, mul(unit(sub(p, q)), d)),
    full = smooth([ext(line[0], line[2], 9), ...line, ext(line[line.length - 1], line[line.length - 3], 12)], 4, false),
    L = length(full),
    half = (t) => Math.max(0, -H.field.at(along(full, t).p));
  const over = Array.from({ length: 41 }, (_, i) => {
      const t = i / 40,
        d = H.field.at(along(full, t).p);
      return Math.max(d < 0 ? 2 * (half(t) + COVER - 0.8) : Math.max(0, 2 * (COVER - 0.8 - d)), 3.4 - 2.2 * t);
    }),
    soft = over.map((v, i) => Math.max(v, (over[Math.max(0, i - 1)] + v + over[Math.min(40, i + 1)]) / 3)),
    stem = (t) => {
      const x = clamp(t, 0, 1) * 40,
        i = Math.min(39, Math.floor(x));
      return soft[i] * (1 - x + i) + soft[i + 1] * (x - i);
    };
  const leaves = [[], []],
    berries = [],
    n = clamp(Math.round(L / 8), 4, 14);
  for (let i = 0; i < n; i++) {
    const t = 0.07 + (0.86 * i) / (n - 1),
      s = i % 2 ? 1 : -1,
      { p, d } = along(full, t),
      m = mul(left(d), s),
      w = stem(t) / 2,
      g = 13.5 + 2 * Math.sin(i * 1.7) - 4 * t,
      dir = unit(add(mul(m, 0.8), mul(d, 0.66))),
      root = add(p, mul(m, w - 0.8));
    leaves[i % 3 === 2 ? 1 : 0].push(leaf(root, add(root, mul(dir, g)), g * 0.52, 1.15, 0.44, 0.85));
    if (i % 3 === 1) berries.push([add(p, mul(m, -(w - 0.6))), add(p, add(mul(m, -(w + 3.6 + r())), mul(d, 1.6)))]);
  }
  const tip = full[full.length - 1],
    d = unit(sub(tip, full[full.length - 3]));
  leaves[1].push(leaf(add(tip, mul(d, -1)), add(tip, mul(d, 9)), 5, 1.15, 0.42, 0.85));
  const bark = [-0.22, 0.24]
    .map((o) => {
      const p = [];
      for (let t = 0.06; t < 0.8; t += 0.02) {
        const q = along(full, t);
        if (stem(t) > 4) p.push(add(q.p, mul(left(q.d), o * stem(t) + Math.sin(t * 40) * 0.25)));
      }
      return p;
    })
    .filter((p) => p.length > 4);
  return {
    colours: ['#6E9A4C', '#7C4F2E', '#E4572E', '#A9C77E', '#B07F4F'],
    patch: { colour: '#7C4F2E' },
    groups: [
      G('stem', 1, 'band', rope(full, stem, 1, 0.25)),
      G(
        'bark',
        4,
        'run',
        bark.flatMap((l) => run(l, 4.5, 2.2)),
        { w: 0.7 },
      ),
      G('leaves', 0, 'leaf', nearest(leaves[0])),
      G('leaves', 3, 'leaf', nearest(leaves[1])),
      G(
        'stalks',
        1,
        'line',
        berries.map(([a, b]) => ({ a, b })),
        { w: 0.8 },
      ),
      G('berries', 2, 'fill', nearest(berries.map(([, q], i) => fill(circle(q, 2, 18), { angle: i })))),
      G(
        'shine',
        3,
        'knot',
        berries.flatMap(([, q]) => knot(add(q, [-0.6, -0.7]))),
        { w: 0.45 },
      ),
    ].filter((g) => g.stitches.length),
  };
};

const nearestOn = (line, p) => line.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b));

M.caterpillar = (H) => {
  const a0 = H.line[0],
    a1 = H.line[H.line.length - 1],
    flip = Math.abs(a1[0] - a0[0]) < 0.7 * Math.abs(a1[1] - a0[1]) ? a0[1] < a1[1] : a0[0] > a1[0],
    line = flip ? [...H.line].reverse() : H.line,
    ext = (p, q, d) => add(p, mul(unit(sub(p, q)), d)),
    full = smooth([ext(line[0], line[2], 5), ...line, ext(line[line.length - 1], line[line.length - 3], 4)], 3, false),
    L = length(full),
    half = (t) => Math.max(0, -H.field.at(along(full, t).p));
  const R = Math.max(5, ...Array.from({ length: 40 }, (_, i) => half(i / 39) + COVER + 0.4)),
    n = Math.max(4, Math.round(L / (R * 1.25))),
    seg = [],
    legs = [],
    dots = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      { p, d } = along(full, t),
      a = Math.atan2(d[1], d[0]),
      w = (L / n) * 0.62,
      h = R * (0.86 + 0.14 * Math.sin(Math.PI * t));
    const o = superellipse(w, h, 2.8),
      body = Array.from({ length: 40 }, (_, k) => {
        const u = (k * TAU) / 40;
        return add(p, turn(polar([0, 0], o(u), u), a));
      });
    seg.push(fill(body, { angle: a + Math.PI / 2, gap: 1, satin: 9 }));
    let m = left(d);
    if (m[1] < 0) m = mul(m, -1);
    for (const k of [-0.3, 0.3]) {
      const q = add(p, add(mul(m, h - 0.4), mul(d, k * w * 1.1)));
      legs.push(rope([q, add(q, mul(m, 2.6))], 1.7, 0.9));
    }
    dots.push(add(p, mul(m, -h * 0.42)));
  }
  const { p: e, d } = along(full, 1),
    hr = R * 1.22,
    c = add(e, mul(d, hr * 0.72)),
    head = circle(c, hr, 40),
    sx = d[0] < 0 ? -1 : 1,
    eyes = [-0.12, 0.52].map((x) => add(c, [sx * x * hr, -hr * 0.1]));
  const ant = [-0.35, 0.35].map((x) =>
    curve([add(c, [x * hr * 0.8, -hr * 0.85]), add(c, [x * hr * 1.1, -hr * 1.35]), add(c, [x * hr * 1.9, -hr * 1.62])], 0.7),
  );
  return {
    colours: ['#9BC53D', '#5E9B57', '#F2C14E', '#2B2140', '#E4572E', '#F29C9C'],
    patch: { colour: '#7FA65A' },
    groups: [
      G('legs', 4, 'band', nearest(legs)),
      G('body', 0, 'band', seg.filter((_, i) => i % 2 === 0).flat()),
      G('body', 1, 'band', seg.filter((_, i) => i % 2).flat()),
      G('dots', 2, 'knot', dots.flatMap(knot), { w: 1.2 }),
      area_('head', 2, head, { angle: 0.1 }),
      G('eyes', 3, 'knot', eyes.flatMap(knot), { w: 1.3 }),
      G('smile', 3, 'back', back(smile(add(c, [sx * hr * 0.2, hr * 0.26]), hr * 0.3, hr * 0.2), 1.7), { w: 0.8 }),
      G(
        'cheeks',
        5,
        'fill',
        [-0.38, 0.78].flatMap((x) => fill(circle(add(c, [sx * x * hr, hr * 0.22]), Math.max(1.1, hr * 0.13), 14), {})),
      ),
      G(
        'horns',
        4,
        'back',
        ant.flatMap((l) => back(l, 2.2)),
        { w: 0.8 },
      ),
      G(
        'horns',
        4,
        'knot',
        ant.flatMap((l) => knot(l[l.length - 1])),
        { w: 1.2 },
      ),
    ],
  };
};

M.peas = (H) => {
  // The tear stays open: it is the pod, and the peas look out of it.
  const flip = H.line[0][0] > H.line[H.line.length - 1][0],
    line = flip ? [...H.line].reverse() : H.line,
    L = length(line),
    o = H.field,
    peas = [];
  const size = (s) => clamp(-o.at(along(line, clamp(s / L, 0, 1)).p) * 1.22, 0, 7);
  for (let s = 1; s < L;) {
    if (size(s) < 1.7) {
      s += 0.5;
      continue;
    }
    let q = s + size(s);
    for (let k = 0; k < 8; k++) q = (q + s + size(q)) / 2;
    const e = size(q);
    if (e < 1.7) {
      s += 0.8;
      continue;
    }
    if (q + e * 0.3 > L) break;
    peas.push(circle(along(line, q / L).p, e, 28));
    s = q + e + 0.3;
  }
  const a = line[0],
    z = line[line.length - 1],
    da = unit(sub(a, line[2])),
    dz = unit(sub(z, line[line.length - 3])),
    stalk = curve([add(a, mul(da, 2.5)), add(a, mul(da, 8)), add(add(a, mul(da, 13)), [-0.5, -4])], 0.8),
    tail = curve([add(z, mul(dz, 2.5)), add(z, mul(dz, 6)), add(add(z, mul(dz, 8.5)), [0.6, -2.4])], 0.8),
    s = add(a, mul(da, 5));
  const curl = [];
  for (let t = 0; t < 8.6; t += 0.3)
    curl.push(add(add(a, mul(da, 9)), [-1 - t * 0.75 + (1 + t * 0.22) * (Math.cos(t) - 1), 3 + t * 0.62 + (1 + t * 0.22) * Math.sin(t)]));
  return {
    colours: ['#4F8F4E', '#C9E27E', '#2F6B3C', '#F9FFE6'],
    patch: { colour: '#2F6B3C' },
    groups: [
      G('pod', 0, 'band', edge(H, { inn: 1.0, out: 4.0, step: 1.02, uneven: 0 })),
      G('seam', 2, 'back', nearest(o.contour(4.5).map((l) => back(smooth(l, 5), 3, true))), { w: 0.9 }),
      G('peas', 1, 'fill', nearest(peas.map((p, i) => fill(p, { angle: 0.4 + i * 0.5 })))),
      G(
        'shine',
        3,
        'knot',
        peas.map((p) => {
          const b = box(p);
          return knot([b.x0 + b.w * 0.32, b.y0 + b.h * 0.3])[0];
        }),
        { w: 0.55 },
      ),
      G('stalk', 2, 'band', [...rope(stalk, (t) => 2.8 - t * 0.8, 1), ...rope(tail, (t) => 2.4 - t * 1.1, 1)]),
      G('leaves', 0, 'leaf', [...leaf(s, add(s, [-4.5, -9]), 5, 1.15), ...leaf(s, add(s, [3.6, -9.5]), 5, 1.15)]),
      G('curl', 2, 'back', back(curl, 2), { w: 0.7 }),
    ],
  };
};

/* ---------- Many small holes ---------- */

/** The shortest net that joins all points. */
function join(points) {
  const inn = [0],
    rest = points.map((_, i) => i).slice(1),
    out = [];
  while (rest.length) {
    let best = [Infinity];
    for (const i of inn)
      for (const j of rest) {
        const d = dist(points[i], points[j]);
        if (d < best[0]) best = [d, i, j];
      }
    out.push([best[1], best[2]]);
    inn.push(best[2]);
    rest.splice(rest.indexOf(best[2]), 1);
  }
  return out;
}

M.stars = (H) => {
  const spots = H.holes.map((h) => {
      const c = centre(h),
        r = Math.max(...h.map((p) => dist(p, c)));
      return { c, r };
    }),
    big = spots.map(({ r }) => Math.max(4.2, (r + 2.4) / 0.78)),
    five = (c, R, spin) =>
      Array.from({ length: 10 }, (_, i) => polar(c, i % 2 ? R * 0.78 : R * 1.45, spin - Math.PI / 2 + (i * Math.PI) / 5));
  const polys = spots.map(({ c }, i) => five(c, big[i], (i * 0.7) % 0.6)),
    lines = join(spots.map((s) => s.c))
      .map(([i, j]) => {
        const l = resample([spots[i].c, spots[j].c], 80).filter((p) => !inside(p, polys[i]) && !inside(p, polys[j]));
        return [l[0], l[l.length - 1]];
      })
      .filter(([a, b]) => a && dist(a, b) > 2.4);
  const ringed = hug(H, H.c, () => 1, { margin: 8, least: 10 }),
    r = random(2),
    dust = [];
  for (let i = 0; i < 900 && dust.length < 12; i++) {
    const p = polar(ringed.c, ringed.k * 1.12 * Math.sqrt(r()), r() * TAU);
    if (H.field.at(p) > 9 && dust.every((q) => dist(p, q) > 7) && lines.every(([a, b]) => dist(nearestOn(resample([a, b], 12), p), p) > 3))
      dust.push(p);
  }
  return {
    colours: ['#F4C04A', '#CFE0F5', '#FFF6D8', '#F39A5B'],
    patch: { colour: '#F4C04A' },
    groups: [
      G('stars', 0, 'fill', nearest(polys.map((p, i) => starFill(spots[i].c, p)))),
      G(
        'lines',
        1,
        'run',
        nearest(
          lines.map((l) =>
            dist(...l) < 5 ? [{ a: mix(...l, 0.12), b: mix(...l, 0.88) }] : run([mix(...l, 0.04), mix(...l, 0.96)], 2.6, 1.7),
          ),
        ),
        { w: 0.8 },
      ),
      G('dust', 2, 'star', nearest(dust.map((p, i) => (i % 3 ? cross(p, 1.2, i) : star(p, 1.9, 3, i)))), { w: 0.75 }),
    ],
  };
};
/** A star made of five kites, each covered from its spine: the light changes from ray to ray. */
function starFill(c, p) {
  const out = [];
  for (let i = 0; i < 10; i += 2) {
    const tip = p[i],
      a = p[(i + 9) % 10],
      b = p[(i + 1) % 10];
    const n = Math.max(4, Math.round(dist(c, tip) / 1.15));
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        q = mix(c, tip, t),
        u = 1 - Math.abs(t - (dist(c, a) * 0.81) / dist(c, tip));
      const w = t < 0.39 ? t / 0.39 : (1 - t) / 0.61,
        x = mix(q, add(q, sub(a, mix(c, tip, (dist(c, a) * 0.809) / dist(c, tip)))), w),
        y = mix(q, add(q, sub(b, mix(c, tip, (dist(c, b) * 0.809) / dist(c, tip)))), w);
      if (dist(x, y) > 1.1 && u > -1) out.push(k % 2 ? { a: x, b: y } : { a: y, b: x });
    }
  }
  return out;
}

M.bees = (H) => {
  const spots = H.holes.map((h) => {
      const c = centre(h),
        a = axis(h),
        r = Math.max(...h.map((p) => dist(p, c)));
      return { c, r, a: a.length / a.width > 1.3 ? a.angle : 0 };
    }),
    g = { yellow: [], dark: [], wings: [], eyes: [], sting: [] },
    paths = [];
  spots.forEach(({ c, r, a }, i) => {
    let t = clamp(a, -0.5, 0.5) + ((i % 3) - 1) * 0.22;
    const s = i % 2 ? -1 : 1,
      W = Math.max(6.4, r + 4.2),
      K = Math.max(4.6, r + COVER + 0.3),
      at = (x, y) => add(c, turn([s * x * W, y * K], t)),
      o = superellipse(W, K, 2.3),
      body = Array.from({ length: 40 }, (_, k) => add(c, turn(polar([0, 0], o((k * TAU) / 40), (k * TAU) / 40), t)));
    const rows = fill(body, { angle: t + Math.PI / 2, gap: 1, satin: 12 });
    for (const q of rows) {
      const x = (turn(sub(q.a, c), -t)[0] * s) / W;
      (x > 0.62 || (x > -0.02 && x < 0.3) || (x > -0.66 && x < -0.36) ? g.dark : g.yellow).push(q);
    }
    {
      const q = Math.min(1, 10.5 / (K * 1.4)),
        wing = (x, y, u, v, w) => {
          const p = at(x, y);
          return loop(p, mix(p, at(u, v), q), K * w * q);
        };
      g.wings.push(...wing(0.1, -0.86, -0.3, -2.25, 0.95), ...wing(0.22, -0.86, 0.5, -2.15, 0.85));
    }
    g.eyes.push(...knot(at(0.8, -0.18)));
    g.sting.push(
      { a: at(-0.98, 0), b: at(-1.3, 0.02) },
      ...[0.02, 0.3].map((y) => ({ a: at(0.95, -0.4), b: at(1.28 - y * 0.2, -1.0 - y) })),
    );
  });
  spots.forEach(({ c, r }, i) => {
    // a dotted trail with a loop, where there is room for it
    const s = i % 2 ? -1 : 1,
      W = Math.max(6.4, r + 4.2),
      clear = (p) =>
        spots.every((q, k) => dist(p, q.c) > (k === i ? W + 0.5 : q.r + 8) && (k === i || dist(p, add(q.c, [0, -9])) > q.r + 6)) &&
        paths.every((l) => l.every((q) => dist(p, q) > 3));
    let best = null;
    for (const [bend, size, curl] of [
      [1, 1, 1],
      [-1, 1, 1],
      [1, 0.7, 1],
      [-1, 0.7, 1],
      [1, 0.6, 0],
      [-1, 0.6, 0],
      [2.2, 0.5, 0],
      [-2.2, 0.5, 0],
    ]) {
      const l = [];
      for (let t = 0; t <= 1.001; t += 0.025) {
        const u = t * TAU * 1.12;
        l.push(
          add(c, [
            -s * (W * 1.42 + size * (17 * t + curl * 4.4 * Math.sin(u))),
            bend * size * (curl * -3.4 * (1 - Math.cos(u)) + 5 * t * (curl ? 1 : t * 2)) + W * 0.02,
          ]),
        );
      }
      if (l.slice(2).every(clear)) {
        best = l;
        break;
      }
    }
    if (best) paths.push(best);
  });
  return {
    colours: ['#F5BE3B', '#2B2140', '#EAF4F7', '#FFFFFF'],
    patch: { colour: '#F5BE3B' },
    groups: [
      G('wings', 2, 'loop', g.wings, { w: 0.8 }),
      G('bodies', 0, 'band', g.yellow),
      G('stripes', 1, 'band', g.dark),
      G('feelers', 1, 'line', g.sting, { w: 0.7 }),
      G('eyes', 3, 'knot', g.eyes, { w: 0.7 }),
      G(
        'flight',
        2,
        'run',
        paths.flatMap((l) => run(l, 1.7, 2)),
        { w: 0.7 },
      ),
    ],
  };
};

M.bouquet = (H) => {
  const spots = H.holes.map((h) => {
      const c = centre(h);
      return { c, r: Math.max(...h.map((p) => dist(p, c))) };
    }),
    b = box(H.all),
    knotAt = [clamp(H.c[0], b.x0 + b.w * 0.3, b.x1 - b.w * 0.3), b.y1 + clamp(H.r * 0.42, 14, 24)],
    stems = [],
    petals = [[], [], []],
    hearts = [[], []],
    leaves = [],
    tails = [];
  spots.forEach(({ c, r }, i) => {
    const R = Math.max(2.6, r + 2.2),
      n = [7, 9, 6][i % 3],
      L = Math.max(4.6, R * 1.05),
      w = (TAU * (R + L * 0.45)) / n;
    for (let k = 0; k < n; k++) {
      const t = ((k + i * 0.3) * TAU) / n;
      petals[i % 3].push(fill(petalShape(polar(c, R - 1.2, t), t, L + 1.2, w * 0.95), { angle: t, gap: 1.05, seed: k }));
    }
    hearts[i % 3 === 0 ? 1 : 0].push(fill(circle(c, R, 28), { angle: i }));
    const s = curve([add(c, [0, R]), add(mix(c, knotAt, 0.5), [(c[0] - knotAt[0]) * 0.22, 0]), knotAt], 1),
      e = add(knotAt, [(knotAt[0] - c[0]) * 0.34, 9 + (i % 3) * 1.6]);
    stems.push(
      back(
        s.filter((p) => spots.every((q, k) => dist(p, q.c) > (k === i ? R + 0.3 : q.r + 2.4))),
        3.4,
      ),
      back([knotAt, e], 3.4),
    );
    if (i % 2 === 0) {
      const q = along(s, 0.62),
        m = mul(left(q.d), c[0] < knotAt[0] ? 1 : -1),
        g = add(q.p, add(mul(m, -7.5), mul(q.d, -4)));
      if (spots.every((z) => dist(g, z.c) > z.r + 7)) leaves.push(leaf(q.p, g, 4.2, 1.15, 0.45, 0.85));
    }
  });
  const bow = [-1, 1].flatMap((s) => [
    curve(
      [knotAt, add(knotAt, [s * 4, -3.4]), add(knotAt, [s * 8, -2.6]), add(knotAt, [s * 8, 1.6]), add(knotAt, [s * 4, 1.4]), knotAt],
      0.8,
    ),
    curve([knotAt, add(knotAt, [s * 2.4, 4]), add(knotAt, [s * 3.4, 8.5])], 0.8),
  ]);
  return {
    colours: ['#F29C9C', '#FFF6E3', '#8EC9F0', '#F4C04A', '#8A4B2F', '#6E9A4C', '#E4572E'],
    patch: { colour: '#F4C04A' },
    groups: [
      G('stems', 5, 'back', stems.flat()),
      G('leaves', 5, 'leaf', nearest(leaves)),
      ...petals.map((p, i) => G('petals', i, 'fill', p.flat())),
      G('hearts', 3, 'fill', nearest(hearts[0])),
      G('hearts', 4, 'fill', nearest(hearts[1])),
      G(
        'bow',
        6,
        'back',
        bow.flatMap((l) => back(l, 2.4)),
        { w: 1.1 },
      ),
      G('knot', 6, 'fill', fill(ellipse(knotAt, 2, 1.6, 0, 18), { angle: Math.PI / 2 })),
    ].filter((g) => g.stitches.length),
    tails,
  };
};

/* ---------- Your name ---------- */

export function bits(name) {
  const letters = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return [...(letters || 'mend')].map((l) => ('aeiouy02468'.includes(l) ? 1 : 0));
}
M.name = (H, { name = 'Hole Story' } = {}) => {
  const s = clamp(H.r / 6, 3.6, 5),
    b = hug(H, H.c, superellipse(1, 1, 5), { margin: 7, least: 13, soft: 0 }),
    nx = Math.ceil(b.k / s),
    word = bits(name),
    c = b.c,
    rows = [],
    cols = [],
    frame = nx * s;
  for (let k = -nx + 1; k < nx; k++) {
    const v = word[(k + nx - 1) % word.length],
      u = word[(k + nx - 1 + Math.ceil(word.length / 2)) % word.length],
      l = [],
      m = [];
    for (let i = -nx; i < nx; i++) {
      if ((i + nx + v) % 2 === 0) l.push({ a: add(c, [i * s + 0.45, k * s]), b: add(c, [(i + 1) * s - 0.45, k * s]) });
      if ((i + nx + u) % 2 === 0) m.push({ a: add(c, [k * s, i * s + 0.45]), b: add(c, [k * s, (i + 1) * s - 0.45]) });
    }
    rows.push((k + nx) % 2 ? l : l.reverse().map((q) => ({ a: q.b, b: q.a })));
    cols.push((k + nx) % 2 ? m : m.reverse().map((q) => ({ a: q.b, b: q.a })));
  }
  const sq = (d) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => add(c, [x * (frame + d), y * (frame + d)]));
  return {
    colours: ['#F7F3E8', '#E4572E'],
    patch: { colour: '#E4572E' },
    body: b,
    groups: [
      G('edge', 1, 'line', edge(H, { inn: 1.2, out: 2.6, step: 2.1, uneven: 0.1 }), { w: 0.8 }),
      G('rows', 0, 'run', rows.flat(), { w: 0.9 }),
      G('columns', 0, 'run', cols.flat(), { w: 0.9 }),
      G(
        'frame',
        0,
        'back',
        sq(1.8).flatMap((p, i, all) => back([p, all[(i + 1) % 4]], 3.4)),
        { w: 0.9 },
      ),
    ],
  };
};

/* ---------- Which picture for which hole ---------- */

/** How well a picture goes with a kind of hole, 0 to 1, before looking at the exact shape. */
const TASTE = {
  round: {
    moon: 0.95,
    sunflower: 0.92,
    snail: 0.93,
    monster: 0.9,
    planet: 0.89,
    cat: 0.88,
    peek: 0.86,
    web: 0.85,
    egg: 0.82,
    pond: 0.81,
    whale: 0.8,
    name: 0.6,
  },
  oval: {
    whale: 0.96,
    monster: 0.95,
    pond: 0.9,
    cat: 0.85,
    egg: 0.88,
    peek: 0.89,
    snail: 0.8,
    moon: 0.78,
    planet: 0.77,
    web: 0.8,
    sunflower: 0.75,
    name: 0.6,
  },
  odd: {
    monster: 0.95,
    egg: 0.94,
    pond: 0.92,
    peek: 0.9,
    whale: 0.8,
    web: 0.76,
    cat: 0.74,
    name: 0.66,
    moon: 0.6,
    snail: 0.6,
    planet: 0.58,
    sunflower: 0.55,
  },
  tear: { caterpillar: 0.97, peas: 0.93, branch: 0.92, monster: 0.9, name: 0.55 },
  corner: { caterpillar: 0.96, branch: 0.94, monster: 0.88, peas: 0.8, pond: 0.74, name: 0.6 },
  many: { stars: 0.97, bees: 0.95, bouquet: 0.93, name: 0.75 },
};
export const ALL = Object.keys(M);
/** Colours that lie right on the cloth and must stand out from it. Eyes and teeth do not count: they lie on other stitches. */
export const OPEN = {
  moon: [0, 3],
  sunflower: [0, 1],
  snail: [0, 3, 4],
  planet: [0, 3, 4],
  pond: [0, 2, 3],
  monster: [0],
  peek: [0, 4],
  egg: [],
  web: [0],
  whale: [0, 4],
  cat: [0],
  branch: [0, 1, 3],
  caterpillar: [0, 1, 4],
  peas: [0],
  stars: [0, 1, 2],
  bees: [0, 2],
  bouquet: [0, 1, 2, 5],
  name: [0],
};
/** Pictures made of lines only: here the thread has to be much lighter or much darker than the cloth. */
export const LINES = ['web', 'name'];

/** What a picture needs from the hole. */
const NEEDS = {
  peek: (H) => H.deep > 5,
  pond: (H) => H.deep > 3.4,
  monster: (H) => H.deep > 1.6 && H.w > 12,
  web: (H) => H.deep > 4 && H.r < 32,
  peas: (H) => H.deep > 2.2,
  egg: (H) => H.r > 4,
  name: (H) => H.r < 45,
  bouquet: (H) => H.holes.length < 14,
};

/** All pictures that suit this hole, best first. area = the piece of cloth in the photo, if known. */
export function rank(H, sheet = null) {
  return Object.entries(TASTE[H.kind])
    .filter(([id]) => !NEEDS[id] || NEEDS[id](H))
    .map(([id, taste]) => {
      const d = design(H, id),
        b = d.bounds,
        out = sheet ? Math.max(0, sheet.x0 - b.x0, sheet.y0 - b.y0, b.x1 - sheet.x1, b.y1 - sheet.y1) : 0,
        long = Math.max(0, d.minutes - 60) / 60;
      return { id, design: d, score: taste - out * 0.012 - long * 0.06 - (d.loose || 0) * 0.1 };
    })
    .sort((a, b) => b.score - a.score);
}

/** Long threads would catch on things: a stitch over 9 mm becomes two or three, laid like bricks. */
function short(stitches) {
  return stitches.flatMap((s, i) => {
    const l = s.k ? 0 : dist(s.a, s.b);
    if (l <= 9) return [s];
    const n = Math.ceil(l / 8.4),
      at = [0, ...Array.from({ length: n - 1 }, (_, k) => (k + 1 + (i % 2 ? 0.16 : -0.16)) / n), 1].map((t) => mix(s.a, s.b, t));
    return at.slice(1).map((p, k) => ({ a: p, b: at[k] }));
  });
}

/** Builds a picture around the hole: the stitches in sewing order, the patch, thread and time. */
export function design(H, id, { fabric = false, name, flip = false, colours } = {}) {
  let d;
  if (flip) {
    const x = 2 * H.c[0],
      m = (p) => [x - p[0], p[1]];
    d = M[id](read(H.holes.map((h) => h.map(m).reverse())), { name });
    for (const g of d.groups) {
      g.stitches = g.stitches.map((s) => ({ ...s, a: m(s.a), b: m(s.b), ...(s.c ? { c: m(s.c) } : {}) }));
      if (g.poly) g.poly = g.poly.map(m);
    }
  } else d = M[id](H, { name });
  const paint_ = colours && colours.length === d.colours.length ? colours : d.colours,
    big = d.groups.filter((g) => g.poly && area(g.poly) > 110),
    top = [];
  if (fabric && big.length)
    d.groups = d.groups.map((g) => {
      if (!big.includes(g)) return g;
      top.push({ polys: [g.poly], colour: g.thread, cloth: g.cloth || 'plain' });
      return { ...g, tech: 'hook', stitches: blanket(g.poly, 2.6, 3), patch: top.length - 1, w: 0.85 };
    });
  // A patch behind keeps the needle in sound cloth everywhere. It is tacked on first; the picture hides that ring.
  const covered = !fabric || !top.some((t) => H.holes.every((h) => h.every((p) => inside(p, t.polys[0])))),
    patch = covered ? { colour: d.patch.colour, polys: H.field.contour(PATCH).map((p) => smooth(resample(hull(p), 90, true), 3)) } : null; // a simple shape is easier to cut
  const hides = d.body && d.groups.some((g) => g.poly && g.tech === 'fill') && !fabric,
    groups = [...(patch && hides ? [G('tack', d.groups[0].thread, 'run', ring(H, 1.9, 4, 3.5), { w: 0.7 })] : []), ...d.groups]
      .map((g) => ({ ...g, stitches: short(g.stitches) }))
      .filter((g) => g.stitches.length);
  const threads = paint_.map((colour, i) => ({
    colour,
    mm: groups.filter((g) => g.thread === i).reduce((s, g) => s + thread(g.stitches) * (g.w || 1) ** 2, 0),
    stitches: groups.filter((g) => g.thread === i).reduce((s, g) => s + g.stitches.length, 0),
  }));
  const points = groups.flatMap((g) => g.stitches.flatMap((s) => (s.c ? [s.a, s.b, s.c] : [s.a, s.b]))),
    count = groups.reduce((s, g) => s + g.stitches.length, 0);
  return {
    id,
    colours: paint_,
    plain: d.colours,
    groups,
    patch,
    top,
    canFabric: big.length > 0,
    fabric,
    flip,
    bounds: box(points),
    count,
    threads,
    minutes: minutes(groups.flatMap((g) => g.stitches)) + 6 + 1.5 * threads.filter((t) => t.mm).length + (top.length + (patch ? 1 : 0)) * 4,
  };
}
