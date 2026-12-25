/* Hole Story - test.js. Run with: node --test
 * The sewing rules are checked for every picture on hundreds of random holes. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { TAU, random, dist, box, area, inside, Field, perimeter, length, resample } from './geometry.js';
import { read, rank, design, hug, bits, ALL, OPEN, COVER } from './motifs.js';
import { fill, LONGEST } from './stitches.js';
import { open, find, tap, longest } from './vision.js';
import { PICTURES, PARTS, TECH, UI, RACK } from './content.js';

/** A random hole: a blob, a long tear, or several small holes. */
function holes(seed) {
  const r = random(seed),
    blob = (c, a, b, rough, t) => {
      const k = Array.from({ length: 12 }, (_, f) => [(rough * (r() - 0.5) * 2) / (f + 2) ** 0.9, r() * TAU]),
        n = Math.max(24, Math.round(TAU * a));
      return Array.from({ length: n }, (_, i) => {
        const u = (i * TAU) / n;
        let q = 1;
        k.forEach(([m, p], f) => {
          q += m * Math.cos((f + 2) * u + p);
        });
        const x = a * q * Math.cos(u),
          y = b * q * Math.sin(u);
        return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)];
      });
    };
  if (seed % 4 < 2) {
    const a = 2.5 + r() * 20;
    return [blob([50, 50], a, a * (0.45 + r() * 0.55), r() * 0.5, r() * 3)];
  }
  if (seed % 4 === 2) {
    const L = 16 + r() * 60,
      w = 2.5 + r() * 6,
      bend = (r() - 0.5) * 2.6,
      t = r() * 3.14,
      mid = [],
      out = [];
    let p = [0, 0];
    for (let i = 0; i <= 40; i++) {
      const a = t + bend * (i / 40 - 0.5);
      mid.push([p, a]);
      p = [p[0] + (Math.cos(a) * L) / 40, p[1] + (Math.sin(a) * L) / 40];
    }
    for (const s of [1, -1]) {
      const l = mid.map(([q, a], i) => {
        const h = (w / 2) * Math.sin((Math.PI * i) / 40) ** 0.7 * (1 + (r() - 0.5) * 0.3);
        return [q[0] - Math.sin(a) * h * s, q[1] + Math.cos(a) * h * s];
      });
      out.push(...(s > 0 ? l : l.reverse()));
    }
    return [out];
  }
  const list = [],
    m = 2 + Math.floor(r() * 8);
  for (let i = 0; i < 300 && list.length < m; i++) {
    const c = [r() * 80, r() * 60],
      a = 1.2 + r() * 4;
    if (list.every((q) => dist(c, q.c) > 14 + a)) list.push({ c, p: blob(c, a, a * (0.6 + r() * 0.4), 0.25, r() * 3) });
  }
  return list.map((q) => q.p);
}
const toLine = (p, a, b) => {
  const l = dist(a, b) || 1e-9,
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l));
  return Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]);
};

test('the distance map agrees with measuring by hand', () => {
  const poly = holes(5)[0],
    f = new Field([poly], 20, 0.5),
    r = random(1);
  for (let i = 0; i < 400; i++) {
    const p = [20 + r() * 60, 20 + r() * 60],
      d = Math.min(...poly.map((a, k) => toLine(p, a, poly[(k + 1) % poly.length]))) * (inside(p, poly) ? -1 : 1);
    if (Math.abs(d) < 25) assert.ok(Math.abs(f.at(p) - d) < 0.55, `${f.at(p)} ${d}`);
  }
  for (const loop of f.contour(6)) for (const p of loop) assert.ok(Math.abs(f.at(p) - 6) < 0.3);
});

test('filled areas stay inside their outline and no stitch is too long', () => {
  for (let s = 0; s < 40; s++) {
    const poly = holes(s * 4)[0],
      big = resample(poly, 90, true);
    for (const q of fill(big, { angle: s })) {
      assert.ok(dist(q.a, q.b) <= LONGEST + 1);
      for (const p of [q.a, q.b]) assert.ok(inside(p, big) || Math.min(...big.map((a, k) => toLine(p, a, big[(k + 1) % 90]))) < 0.4);
    }
  }
});

test('a body always covers the hole with room to spare', () => {
  for (let s = 0; s < 160; s++) {
    const H = read(holes(s));
    if (H.kind === 'many' || H.kind === 'tear' || H.kind === 'corner') continue;
    const b = hug(H, H.c, () => 1);
    for (const p of H.main) {
      const t = Math.atan2(p[1] - b.c[1], p[0] - b.c[0]);
      assert.ok(b.r((t + TAU) % TAU) >= dist(p, b.c) + COVER - 0.1, `hole ${s}`);
    }
  }
});

test('every picture obeys the sewing rules on 300 random holes', () => {
  const seen = new Set();
  for (let s = 0; s < 300; s++) {
    const H = read(holes(s)),
      list = rank(H);
    assert.ok(list.length >= 3, `hole ${s} (${H.kind}) has only ${list.length} pictures`);
    for (const { id } of list)
      for (const fabric of [false, true]) {
        const d = design(H, id, { fabric, flip: s % 7 === 0, name: 'Lan' });
        if (fabric && !d.canFabric) continue;
        seen.add(id);
        const where = `${id} on hole ${s}${fabric ? ' with fabric' : ''}`;
        assert.ok(d.count > 20 && d.count < 1500, `${where}: ${d.count} stitches`);
        assert.ok(d.minutes > 5 && Number.isFinite(d.minutes));
        for (const g of d.groups)
          for (const q of g.stitches) {
            const l = q.k === 'hook' ? Math.max(dist(q.a, q.c), dist(q.c, q.b)) : dist(q.a, q.b);
            assert.ok(Number.isFinite(l), `${where}: broken stitch in ${g.name}`);
            assert.ok(l <= 12, `${where}: ${g.name} has a stitch of ${l.toFixed(1)} mm`);
          }
        // The needle must always find cloth: a patch lies behind the hole, or a shape lies on top of it.
        const ground = [...(d.patch ? d.patch.polys : []), ...d.top.flatMap((q) => q.polys)];
        for (const h of H.holes)
          for (const p of h)
            assert.ok(
              ground.some((g) => inside(p, g)),
              `${where}: no cloth behind the edge`,
            );
        // Every place on the edge of the hole must be covered or held by a stitch nearby, or lie under a shape that is sewn on.
        const segs = d.groups.filter((g) => g.name !== 'tack').flatMap((g) => g.stitches.map((q) => [q.a, q.b]));
        let loose = 0,
          all = 0;
        for (const h of H.holes)
          for (let i = 0; i < h.length; i += 2) {
            const p = h[i];
            all++;
            if (!d.top.some((q) => q.polys.some((g) => inside(p, g))) && !segs.some(([a, b]) => toLine(p, a, b) < 2.7)) loose++;
          }
        assert.equal(loose, 0, `${where}: ${loose} of ${all} places on the edge are loose`);
      }
  }
  assert.deepEqual(
    [...ALL].filter((id) => !seen.has(id)),
    [],
  );
});

test('the same hole always gives the same picture', () => {
  const a = design(read(holes(9)), 'monster'),
    b = design(read(holes(9)), 'monster');
  assert.deepEqual(a.groups, b.groups);
});

test('names become patterns, with or without accents', () => {
  assert.deepEqual(bits('Lan'), [0, 1, 0]);
  assert.deepEqual(bits('Nguyễn'), bits('nguyen'));
  assert.deepEqual(bits('Đức'), [0, 1, 0]);
  assert.ok(bits('').length > 0);
});

test('all words exist in both languages', () => {
  assert.deepEqual(Object.keys(UI.en), Object.keys(UI.vi));
  assert.deepEqual(Object.keys(PARTS.en), Object.keys(PARTS.vi));
  assert.deepEqual(Object.keys(TECH.en), Object.keys(TECH.vi));
  assert.deepEqual(ALL.slice().sort(), Object.keys(PICTURES.en).sort());
  assert.deepEqual(Object.keys(PICTURES.en), Object.keys(PICTURES.vi));
  assert.deepEqual(ALL.slice().sort(), Object.keys(OPEN).sort());
  for (let s = 0; s < 40; s++)
    for (const { design: d } of rank(read(holes(s))))
      for (const g of d.groups) {
        assert.ok(PARTS.en[g.name], `no name for the part ${g.name}`);
        assert.ok(TECH.en[g.tech], `no name for the stitch ${g.tech}`);
      }
  assert.equal(new Set(RACK.map((r) => r[1])).size, RACK.length);
  assert.equal(new Set(RACK.map((r) => r[2])).size, RACK.length);
});

/** A made photo: cloth with stripes, folds and noise, and a hole with something of another colour behind it. */
function photo(polys, { cloth, stripe, back, seed = 1, w = 640, h = 480 }) {
  const r = random(seed),
    px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const hole = polys.some((p) => inside([x + 0.5, y + 0.5], p)),
        c = hole ? back : stripe && x % 90 < 14 ? stripe : cloth,
        light = 1.06 - (0.16 * x) / w - (0.08 * y) / h + 0.04 * Math.sin((x + y) / 60),
        o = (y * w + x) * 4;
      for (let i = 0; i < 3; i++) px[o + i] = c[i] * light + (r() - 0.5) * 26 + (hole ? 0 : (((x + y) % 5) - 2) * 4);
      px[o + 3] = 255;
    }
  return open(px, w, h);
}
const overlap = (a, b) => {
  const e = box([...a, ...b]);
  let u = 0,
    n = 0;
  for (let y = e.y0; y < e.y1; y += 2)
    for (let x = e.x0; x < e.x1; x += 2) {
      const p = inside([x, y], a),
        q = inside([x, y], b);
      if (p || q) u++;
      if (p && q) n++;
    }
  return n / u;
};

test('the hole is found in a photo, by itself and with a tap', () => {
  const place = (seed, k) =>
    holes(seed).map((p) => {
      const b = box(p);
      return p.map(([x, y]) => [320 + (x - (b.x0 + b.x1) / 2) * k, 240 + (y - (b.y0 + b.y1) / 2) * k]);
    });
  let n = 0;
  for (const [seed, k] of [
    [0, 9],
    [1, 8],
    [4, 7],
    [5, 7],
    [2, 5],
    [6, 5],
    [10, 4],
  ])
    for (const look of [
      { cloth: [52, 78, 124], back: [236, 238, 240] },
      { cloth: [40, 42, 50], back: [220, 60, 50] },
      { cloth: [226, 214, 190], stripe: [170, 70, 50], back: [52, 60, 84] },
    ]) {
      const truth = place(seed, k),
        img = photo(truth, { ...look, seed }),
        got = find(img);
      assert.equal(got.length, 1, `photo ${seed}: ${got.length} holes`);
      const good = seed % 4 === 2 ? 0.7 : 0.8;
      assert.ok(overlap(got[0].poly, truth[0]) > good, `photo ${seed}: overlap ${overlap(got[0].poly, truth[0]).toFixed(2)}`);
      const f = new Field(truth, 20, 1);
      let deep = truth[0][0];
      for (let y = 0; y < 480; y += 3) for (let x = 0; x < 640; x += 3) if (f.at([x, y]) < f.at(deep)) deep = [x, y];
      const t = tap(img, ...deep);
      assert.ok(t && overlap(t.poly, truth[0]) > good, `tap on photo ${seed}`);
      n++;
    }
  assert.equal(n, 21);
});

test('the longest line is really the longest', () => {
  const p = holes(8),
    [a, b] = longest(p);
  for (const q of p[0]) for (const r of p[0]) assert.ok(dist(q, r) <= dist(a, b) + 1e-6);
  assert.ok(a[0] <= b[0]);
  assert.ok(length([a, b]) < perimeter(p[0]));
  assert.ok(area(p[0]) > 0);
});
