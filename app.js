/* Hole Story - app.js
 * The three steps: find the hole, choose a picture, sew it (guide.js).
 */

import { add, sub, mul, mix, dist, box, inside, area, centre, unit, left, smooth, resample, perimeter, clamp } from './geometry.js';
import { open, find, touch, longest, toLab, WORK } from './vision.js';
import { read, rank, design, OPEN, LINES } from './motifs.js';
import { run } from './stitches.js';
import { drawStitches, drawWork, rgb } from './thread.js';
import { sew, paint } from './letters.js';
import { Denim, canvas, ripped } from './denim.js';
import { UI, PICTURES, RACK } from './content.js';
import { startGuide, printPattern, spool } from './guide.js';

const $ = (id) => document.getElementById(id),
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props))
    if (v !== undefined && v !== null && v !== false) {
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
  e.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}
/** Replaces what is in an element, leaving out what is missing. */
export const put = (e, ...kids) => e.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
const store = {
  get: (k) => {
    try {
      return JSON.parse(localStorage.getItem('hole-story-' + k));
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      if (v === null) localStorage.removeItem('hole-story-' + k);
      else localStorage.setItem('hole-story-' + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};

/** Everything the app knows right now. Lengths of holes are pixels of the photo until the size is known. */
export const S = {
  lang: store.get('lang') || ((navigator.language || 'en').startsWith('vi') ? 'vi' : 'en'),
  inch: store.get('inch') ?? /-(US|LR|MM)$/.test(navigator.language || ''),
  view: 'home',
  photo: null,
  holes: [],
  cm: 3,
  tool: 'tap',
  pick: null,
  opts: {},
  at: null,
};
export const t = () => UI[S.lang];
export const picture = (id) => PICTURES[S.lang][id];
/** A length in millimetres as people write it. */
export function size(mm, digits = 1) {
  return S.inch ? `${(mm / 25.4).toFixed(digits)}″` : `${(mm / 10).toFixed(digits).replace('.', S.lang === 'vi' ? ',' : '.')} cm`;
}

/* ---------- Embroidered things ---------- */

const FONT = '800 $px Podkova';
let headline = '',
  sewing = 0;
/** Embroiders the headline: two lines, the second one is what the hole wants to be. */
function embroider(one, two) {
  const cv = $('sewn'),
    W = cv.parentElement.clientWidth,
    dpr = Math.min(2, devicePixelRatio || 1),
    key = one + '|' + two + W;
  if (!W || key === headline) return;
  headline = key;
  $('headline').textContent = `${one} ${two}.`;
  // The size is the same for one hole, many holes and tears, so that the text below never jumps.
  const a = sew(one, { font: FONT }, canvas),
    widest = Math.max(...[t().one, t().many, t().tear].map((l) => sew(l, { font: FONT }, canvas).width)),
    em = Math.min(W / widest, W < 420 ? 40 : 66),
    b = sew(two + '.', { font: FONT }, canvas),
    big = Math.min(em * 1.42, W / b.width),
    H = Math.ceil(em * 1.32 + em * 1.42 * 1.3 + 4);
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.height = H + 'px';
  const g = cv.getContext('2d'),
    mine = ++sewing;
  g.scale(dpr, dpr);
  paint(g, a, 0, em * 0.98, em, '#F7F3E8', dpr);
  const n = b.stitches.length,
    y = em * (1.32 + 1.42 * 0.92);
  if (calm) return paint(g, b, 0, y, big, '#F7F3E8', dpr);
  let t0 = 0,
    k = 0;
  const step = (now) => {
    if (mine !== sewing) return;
    t0 ||= now;
    const to = Math.min(n, Math.round((n * (now - t0)) / 1300));
    if (to > k) {
      paint(g, b, 0, y, big, '#F7F3E8', dpr, to, k);
      k = to;
    }
    if (k < n) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** A row of real stitches as a border picture for CSS. */
function seams() {
  const make = (colour, name) => {
    const N = 90,
      cv = canvas(N, N),
      g = cv.getContext('2d'),
      k = 5.2;
    g.scale(k, k);
    const e = 1.75,
      a = 18 / k,
      z = N / k - e,
      s = [];
    for (let i = 0; i < 3; i++) {
      const p = a + (i * 18) / k + 0.55,
        q = p + 18 / k - 1.1;
      s.push({ a: [p, e], b: [q, e] }, { a: [p, z], b: [q, z] }, { a: [e, p], b: [e, q] }, { a: [z, p], b: [z, q] });
    }
    drawStitches(g, [{ thread: 0, stitches: s, w: 0.8 }], [colour], k);
    return cv.toBlob((b) => document.documentElement.style.setProperty(name, `url(${URL.createObjectURL(b)})`));
  };
  make('#D3451C', '--seam-light');
  make('#3E6FB0', '--seam-dark');
}

/** Cuts the edge of a swatch like pinking shears do. */
function pink(el, tooth = 7) {
  const w = el.clientWidth,
    H = el.clientHeight;
  if (!w || !H) return;
  const nx = Math.round(w / tooth / 2),
    ny = Math.round(H / tooth / 2),
    dx = w / nx,
    dy = H / ny,
    d = tooth * 0.62,
    p = [];
  for (let i = 0; i < nx; i++) p.push([i * dx, d], [(i + 0.5) * dx, 0]);
  for (let i = 0; i < ny; i++) p.push([w - d, i * dy], [w, (i + 0.5) * dy]);
  for (let i = nx; i > 0; i--) p.push([i * dx, H - d], [(i - 0.5) * dx, H]);
  for (let i = ny; i > 0; i--) p.push([d, i * dy], [0, (i - 0.5) * dy]);
  el.style.clipPath = `polygon(${p.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join()})`;
}

/* ---------- Home: the page that can be torn ---------- */

let denim,
  shows = 0;
const line1 = (H) => (H.kind === 'many' ? t().many : H.kind === 'tear' || H.kind === 'corner' ? t().tear : t().one);

function told(item, H) {
  S.told = [item, H];
  embroider(line1(H), picture(item.id)[0]);
  $('facts').textContent = t().mendFacts(item.design.count, t().aboutLong(item.design.minutes));
  $('mended').hidden = false;
}

/** The free part of the denim, in millimetres. */
function free() {
  const a = $('denim').getBoundingClientRect(),
    p = $('play').getBoundingClientRect(),
    wide = innerWidth > 960,
    s = document.querySelector('.say').getBoundingClientRect();
  return wide
    ? { x0: (s.right - a.left + 10) / denim.mm, y0: 60 / denim.mm, x1: (a.width - 16) / denim.mm, y1: (p.bottom - a.top - 96) / denim.mm }
    : { x0: 2, y0: (s.bottom - a.top + 6) / denim.mm, x1: a.width / denim.mm - 2, y1: (p.bottom - a.top - 100) / denim.mm };
}

function firstTear() {
  const f = free(),
    c = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2 + 2],
    k = clamp(Math.min((f.x1 - f.x0) / 62, (f.y1 - f.y0) / 46), 0.5, 1.35),
    n = 64,
    hole = Array.from({ length: n }, (_, i) => {
      const u = (i * 2 * Math.PI) / n,
        q = 1 + 0.07 * Math.cos(2 * u + 1) + 0.06 * Math.cos(3 * u) + 0.035 * Math.cos(5 * u + 2) + 0.02 * Math.cos(9 * u);
      return add(c, [13.5 * k * q * Math.cos(u), 9.8 * k * q * Math.sin(u)]);
    });
  const order = ['whale', 'monster', 'moon', 'pond'],
    again = async (i) => {
      const w = denim.last,
        mine = ++shows;
      await new Promise((r) => setTimeout(r, 4200));
      if (mine !== shows || S.view !== 'home' || document.hidden || i >= order.length) return;
      const at = w.list.findIndex((l) => l.id === order[i]);
      if (at < 0) return;
      w.at = at;
      await denim.mend(w, 2.2);
      if (mine === shows) again(i + 1);
    };
  // Put the whole picture, not only the hole, into the middle of the free place.
  const b = design(read([hole]), order[0]).bounds,
    move = [clamp(c[0] - (b.x0 + b.x1) / 2, -30, 30), clamp(c[1] - (b.y0 + b.y1) / 2, -30, 30)];
  denim.tear([hole.map((p) => add(p, move))], { seconds: calm ? 0 : 2.6, want: order[0], wait: 900 }).then(() => {
    if (!calm) again(1);
  });
}

function ripping() {
  const cv = $('denim');
  let path = null,
    taps = [],
    timer = 0;
  const at = (e) => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / denim.mm, (e.clientY - r.top) / denim.mm];
  };
  const finish = () => {
    const polys = taps;
    taps = [];
    if (polys.length) denim.tear(polys, { seconds: calm ? 0 : 2.4 });
  };
  const keep = (p) => {
    const s = document.querySelector('.say').getBoundingClientRect(),
      r = cv.getBoundingClientRect(),
      y = $('play').getBoundingClientRect(),
      X = p[0] * denim.mm + r.left,
      Y = p[1] * denim.mm + r.top;
    return (
      !(X > y.left && Y > y.top - 30) &&
      !(p[0] * denim.mm + r.left < s.right + 8 && p[1] * denim.mm + r.top > s.top - 30 && p[1] * denim.mm + r.top < s.bottom + 8)
    );
  };
  cv.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const p = at(e);
    if (!keep(p)) return;
    shows++;
    clearTimeout(timer);
    path = [p];
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!path) return;
    const p = at(e),
      q = path[path.length - 1];
    if (dist(p, q) < 1.2 || !keep(p)) return;
    const long = path.reduce((s, z, i) => (i ? s + dist(z, path[i - 1]) : 0), 0);
    if (long > 78) return;
    path.push(p);
    denim.live([...taps, ripped(path, denim.seed + taps.length)]);
  });
  const up = () => {
    if (!path) return;
    const poly = ripped(path, denim.seed + taps.length);
    path = null;
    if (taps.some((q) => dist(centre(q), centre(poly)) < 7)) taps = taps.filter((q) => dist(centre(q), centre(poly)) >= 7);
    taps.push(poly);
    denim.live(taps);
    clearTimeout(timer);
    timer = setTimeout(finish, box(poly).w + box(poly).h > 18 && taps.length === 1 ? 420 : 950);
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', () => {
    if (!path) return;
    path = null;
    if (taps.length) timer = setTimeout(finish, 500);
    else denim.paint();
  });
  $('another').addEventListener('click', () => {
    shows++;
    denim.another();
  });
}

/* ---------- Photo ---------- */

async function openPhoto(file, name = null) {
  toast(t().reading, 0);
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try {
      bmp = await new Promise((ok, no) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = no;
        i.src = URL.createObjectURL(file);
      });
    } catch {
      toast(t().badPhoto);
      if (S.view === 'home') alert(t().badPhoto);
      return;
    }
  }
  const W = bmp.width || bmp.naturalWidth,
    H = bmp.height || bmp.naturalHeight,
    k = Math.min(1, 1600 / Math.max(W, H)),
    cv = canvas(W * k, H * k),
    g = cv.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, cv.width, cv.height);
  Object.assign(S, { photo: cv, sample: name, holes: [], pick: null, opts: {}, tool: 'tap', at: null, H: null, cm: 3 });
  look();
  go('hole');
  await new Promise((r) => setTimeout(r, 30));
  S.holes = find(S.img).map((f) => f.poly.map((p) => mul(p, 1 / S.k)));
  if (S.holes.length) S.cm = name ? (13.333 * dist(...longest(S.holes))) / S.photo.width : guess();
  toast('');
  show();
}
/** A smaller copy of the photo for the eyes of the program. */
function look() {
  const { photo: p } = S;
  S.k = Math.min(1, WORK / Math.max(p.width, p.height));
  const c = canvas(p.width * S.k, p.height * S.k),
    g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(p, 0, 0, c.width, c.height);
  S.img = open(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}
/** A part of the photo in good resolution, for small holes. */
function closeUp(x, y, side, size) {
  const c = canvas(size, size),
    g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#888';
  g.fillRect(0, 0, size, size);
  g.drawImage(S.photo, x, y, side, side, 0, 0, size, size);
  return g.getImageData(0, 0, size, size).data;
}
/** Most photos of a hole show about 12 cm of cloth: a first guess until somebody measures. */
function guess() {
  const d = (dist(...longest(S.holes)) / S.photo.width) * 12;
  return clamp(Math.round(d * 2) / 2, 0.5, 12);
}
/** The scale of the photo stays the same when holes are added or taken away. */
function keepScale(mm) {
  if (S.holes.length)
    S.cm = mm ? (mm * dist(...longest(S.holes))) / 10 : S.sample ? (13.333 * dist(...longest(S.holes))) / S.photo.width : guess();
  S.H = null;
  S.at = null;
}
const mmPerPx = () => (S.cm * 10) / Math.max(1, dist(...longest(S.holes)));

/* ---------- Drawing on the photo ---------- */

const CARD = 11; // the cotton card that the photo lies on is this much wider (CSS pixels)
/** Fits the canvas to its place on the page. ratio = width / height; below = room for what comes under it on a wide screen.
 *  whole: the canvas gets narrower rather than cutting something off. */
function fit(ratio, below, whole = false) {
  const cv = $('view'),
    room = $('stage').clientWidth - 2 * CARD,
    most = Math.max(230, innerWidth > 960 ? innerHeight - below : innerHeight * 0.52),
    H = Math.min(room / ratio, most),
    W = whole ? Math.min(room, H * ratio) : room,
    dpr = Math.min(2, devicePixelRatio || 1);
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  pink(cv.parentElement);
  return { W, H, dpr, g: cv.getContext('2d') };
}

let view = null,
  drawing = null;
function drawHole() {
  const { photo: p, holes } = S,
    { W, H, dpr, g } = fit(p.width / p.height, 170, true),
    k = Math.max(W / p.width, H / p.height),
    ox = (W - p.width * k) / 2,
    oy = (H - p.height * k) / 2;
  view = { k, ox, oy };
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(p, ox, oy, p.width * k, p.height * k);
  // The outline is basted on with running stitches.
  const s = 3.1,
    at = (q) => [(q[0] * k + ox) / s, (q[1] * k + oy) / s];
  g.save();
  g.scale(s, s);
  drawStitches(
    g,
    holes.map((q) => ({ thread: 0, stitches: run(smooth(q.map(at), 2), 3.4, 1.9, true) })),
    ['#F2B134'],
    s * dpr,
  );
  if (drawing) drawStitches(g, [{ thread: 0, stitches: run(drawing.map(at), 3.4, 1.9) }], ['#E4572E'], s * dpr);
  g.restore();
  if (holes.length && !drawing)
    measure(
      g,
      longest(holes).map((q) => [q[0] * k + ox, q[1] * k + oy]),
      size(S.cm * 10),
      holes.flat().map((q) => [q[0] * k + ox, q[1] * k + oy]),
      W,
      H,
    );
}

/** The line that has to be measured, like in a sewing pattern: beside the hole, on the side with more room. */
function measure(g, [a, b], text, all, wide, high) {
  const d = unit(sub(b, a)),
    n = left(d),
    reach = (m) =>
      Math.max(
        ...all.map((q) => {
          const v = sub(q, a);
          return v[0] * m[0] + v[1] * m[1];
        }),
      ),
    room = (m) => {
      let o = 0;
      const ok = (p) => p[0] > 8 && p[1] > 8 && p[0] < wide - 8 && p[1] < high - 8;
      while (o < 2000 && ok(add(a, mul(m, o))) && ok(add(b, mul(m, o))) && ok(add(mix(a, b, 0.5), mul(m, o + 32)))) o += 2;
      return o;
    };
  const sides = [n, mul(n, -1)]
      .map((m) => ({ m, free: room(m) - reach(m) }))
      .sort((p, q) => (q.free > 20) - (p.free > 20) || (q.free > 20 ? q.m[1] - p.m[1] : q.free - p.free)),
    m = sides[0].m,
    o = mul(m, Math.max(0, Math.min(reach(m) + 20, room(m)))),
    p = add(a, o),
    q = add(b, o),
    c = mix(p, q, 0.5);
  g.save();
  g.lineCap = 'round';
  g.lineWidth = 1.4;
  g.strokeStyle = 'rgba(255,255,255,.8)';
  g.setLineDash([3, 5]);
  g.beginPath();
  for (const [u, v] of [
    [a, p],
    [b, q],
  ]) {
    g.moveTo(...u);
    g.lineTo(...v);
  }
  g.stroke();
  g.setLineDash([]);
  for (const [w, c_] of [
    [5, 'rgba(15,20,40,.75)'],
    [2.2, '#FFFFFF'],
  ]) {
    g.lineWidth = w;
    g.strokeStyle = c_;
    g.beginPath();
    for (const [u, v] of [
      [p, q],
      [sub(p, mul(m, 7)), add(p, mul(m, 7))],
      [sub(q, mul(m, 7)), add(q, mul(m, 7))],
    ]) {
      g.moveTo(...u);
      g.lineTo(...v);
    }
    g.stroke();
  }
  g.font = '800 17px Podkova, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const l = add(c, mul(m, 19)),
    w = g.measureText(text).width + 16;
  g.fillStyle = '#1b2a4a';
  g.fillRect(l[0] - w / 2, l[1] - 13, w, 26);
  g.fillStyle = '#fff';
  g.fillText(text, ...l);
  g.restore();
}

/** Prepares the hole in millimetres and all pictures for it. */
function prepare() {
  const k = mmPerPx(),
    key = JSON.stringify([S.holes.length, k, S.holes[0]?.[0]]);
  if (S.H && S.key === key) return;
  S.key = key;
  S.mm = k;
  S.H = read(S.holes.map((q) => q.map((p) => mul(p, k))));
  S.sheet = { x0: 0, y0: 0, x1: S.photo.width * k, y1: S.photo.height * k };
  S.list = rank(S.H, S.sheet);
  S.cloth = clothColour();
  S.pick = S.list.some((l) => l.id === S.pick) ? S.pick : S.list[0].id;
  S.thumbs = null;
}
/** The colour of the cloth around the hole. */
function clothColour() {
  const g = S.photo.getContext('2d', { willReadFrequently: true }),
    c = [0, 0, 0];
  let n = 0;
  for (const poly of S.H.field.contour(8))
    for (const p of resample(poly, 60, true)) {
      const x = Math.round(p[0] / S.mm),
        y = Math.round(p[1] / S.mm);
      if (x < 1 || y < 1 || x >= S.photo.width - 1 || y >= S.photo.height - 1) continue;
      const d = g.getImageData(x - 1, y - 1, 2, 2).data;
      for (let i = 0; i < 16; i += 4) {
        c[0] += d[i];
        c[1] += d[i + 1];
        c[2] += d[i + 2];
        n++;
      }
    }
  return n ? c.map((v) => v / n) : [120, 120, 120];
}
const lab = (c) => toLab(Uint8ClampedArray.from([...c, 255]), 1),
  far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Threads that would disappear on this cloth are swapped for the closest colour that can be seen. */
export function visible(d) {
  const cloth = lab(S.cloth),
    used = d.colours.map((c) => lab(rgb(c)));
  return d.colours.map((c, i) => {
    if (!OPEN[d.id].includes(i) || far(used[i], cloth) > (LINES.includes(d.id) ? 40 : 22)) return c;
    if (LINES.includes(d.id)) return cloth[0] > 58 ? '#26324F' : '#F7F3E8';
    const best = RACK.map(([x]) => [x, lab(rgb(x))])
      .filter(
        ([x, l]) =>
          far(l, cloth) > 28 && used.every((u, j) => j === i || !d.threads[j].stitches || far(u, l) > 12) && !d.colours.includes(x),
      )
      .sort((p, q) => far(p[1], used[i]) - far(q[1], used[i]))[0];
    return best ? best[0] : c;
  });
}
/** The chosen picture with the wishes of the person (colours, name, mirror, fabric). */
export function current(id = S.pick) {
  const o = S.opts[id] || {},
    plain = design(S.H, id, { ...o, colours: undefined });
  return design(S.H, id, { ...o, colours: o.colours || visible(plain) });
}

/** One direction of the ground: the photo itself, then its empty margins (a at the start, b at the end), folded over again and again. */
function folds(from, to, size, a, b) {
  const list = [{ at: 0, len: size, src: 0, turned: false }],
    enough = 6;
  if (Math.max(a, b) < enough) return list;
  // The margin on the other side helps out where the hole is too close to the edge.
  let [len, src, turned] = a > enough ? [a, 0, true] : [b, size - b, false];
  for (let p = 0; p > from; p -= len, turned = !turned) list.push({ at: p - len, len, src, turned });
  [len, src, turned] = b > enough ? [b, size - b, true] : [a, 0, false];
  for (let p = size; p < to; p += len, turned = !turned) list.push({ at: p, len, src, turned });
  return list;
}
/** Lays the photo under the picture. Where the view is larger than the photo, the cloth goes on as its mirror image, without the holes. */
export function ground(g, r, photo = S.photo) {
  const { x1: w, y1: h } = S.sheet,
    q = box(S.H.all),
    k = photo.width / w;
  g.imageSmoothingQuality = 'high';
  for (const x of folds(r.x0, r.x1, w, q.x0 - 4, w - q.x1 - 4))
    for (const y of folds(r.y0, r.y1, h, q.y0 - 4, h - q.y1 - 4)) {
      g.save();
      g.translate(x.at + (x.turned ? x.len : 0), y.at + (y.turned ? y.len : 0));
      g.scale(x.turned ? -1 : 1, y.turned ? -1 : 1);
      g.drawImage(photo, x.src * k, y.src * k, x.len * k, y.len * k, 0, 0, x.len, y.len);
      g.restore();
    }
}
/** Draws a part of the photo with a picture on it. r = the part in millimetres. */
export function scene(g, d, r, W, H, dpr, { upto = Infinity, bare = false, from = 0, onto = false } = {}) {
  const px = W / (r.x1 - r.x0);
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.scale(px, px);
  g.translate(-r.x0, -r.y0);
  if (!onto) {
    g.fillStyle = `rgb(${S.cloth.map(Math.round)})`;
    g.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    ground(g, r);
  }
  if (!bare) drawWork(g, d, S.H.holes, canvas, px * dpr, { from, to: upto });
  g.restore();
}
/** The part of the cloth to look at: the whole picture with some room around it, inside the photo if possible. */
export function frame(d, ratio, room = 1.16) {
  const b = d.bounds,
    q = box(S.H.all),
    x0 = Math.min(b.x0, q.x0),
    x1 = Math.max(b.x1, q.x1),
    y0 = Math.min(b.y0, q.y0),
    y1 = Math.max(b.y1, q.y1);
  let w = Math.max((x1 - x0) * room, (y1 - y0) * room * ratio, 34),
    H = w / ratio,
    X = (x0 + x1 - w) / 2,
    Y = (y0 + y1 - H) / 2;
  const s = S.sheet,
    near = (v, size, most, from, to) => clamp(size <= most ? clamp(v, 0, most - size) : (most - size) / 2, to + 1 - size, from - 1);
  X = near(X, w, s.x1, x0, x1);
  Y = near(Y, H, s.y1, y0, y1);
  return { x0: X, y0: Y, x1: X + w, y1: Y + H };
}

let playing = 0;
function drawPicture(animate = false) {
  const d = (S.d = current()),
    ratio = innerWidth > 960 ? 1.32 : 1.18,
    { W, H, dpr, g } = fit(ratio, 345),
    r = frame(d, W / H),
    mine = ++playing;
  if (S.bare) return scene(g, d, r, W, H, dpr, { bare: true });
  if (!animate || calm) return scene(g, d, r, W, H, dpr);
  scene(g, d, r, W, H, dpr, { upto: 0 });
  let t0 = 0,
    n = 0;
  const go_ = (now) => {
    if (mine !== playing) return;
    t0 ||= now;
    const to = Math.min(d.count, Math.round((d.count * (now - t0)) / 1100));
    if (to > n) {
      scene(g, d, r, W, H, dpr, { from: n, upto: to, onto: true });
      n = to;
    }
    if (n < d.count) requestAnimationFrame(go_);
  };
  requestAnimationFrame(go_);
}

/* ---------- The panels ---------- */

function stepper() {
  const u = S.inch ? 2.54 : 1,
    input = h('input', {
      type: 'text',
      inputmode: 'decimal',
      'aria-label': t().long,
      value: (S.cm / u).toFixed(1).replace('.', S.lang === 'vi' ? ',' : '.'),
    }),
    set = (cm) => {
      S.cm = clamp(cm, 0.3, 40);
      S.H = null;
      input.value = (S.cm / u).toFixed(1).replace('.', S.lang === 'vi' ? ',' : '.');
      facts();
      drawHole();
    };
  input.addEventListener('change', () => {
    const v = parseFloat(input.value.replace(',', '.'));
    if (v > 0) set(v * u);
    else set(S.cm);
  });
  input.addEventListener('focus', () => input.select());
  return h(
    'div',
    { class: 'size' },
    h('b', {}, t().long),
    h('button', { type: 'button', class: 'step', 'aria-label': t().less, onclick: () => set(S.cm - 0.1 * u) }, '−'),
    input,
    h('button', { type: 'button', class: 'step', 'aria-label': t().more, onclick: () => set(S.cm + 0.1 * u) }, '+'),
    h(
      'div',
      { class: 'choice' },
      [false, true].map((i) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(S.inch === i),
            onclick: () => {
              S.inch = i;
              store.set('inch', i);
              show();
            },
          },
          i ? t().inch : t().cm,
        ),
      ),
    ),
  );
}
function facts() {
  const e = $('kind');
  if (!e || !S.holes.length) return;
  const H = read(S.holes.map((q) => q.map((p) => mul(p, mmPerPx())))),
    k = t().kinds[H.kind];
  const s = H.kind === 'many' ? t().sizeMany(k, S.holes.length) : t().sizeOne(k, size(H.axis.length), size(H.axis.width));
  e.textContent = s[0].toUpperCase() + s.slice(1);
}

function holePanel() {
  const n = S.holes.length,
    tool = (id, name) =>
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': String(S.tool === id),
          onclick: () => {
            S.tool = id;
            show();
          },
        },
        name,
      );
  put(
    $('panel'),
    h('h2', {}, t().holeTitle(n)),
    h('p', {}, S.tool === 'draw' ? t().holeDraw : n ? t().holeSome : t().holeNone),
    h('div', { class: 'choice', role: 'group' }, tool('tap', t().tapTool), tool('draw', t().drawTool)),
    n ? h('p', { id: 'kind' }) : null,
    n ? stepper() : null,
    n ? h('p', { class: 'small' }, t().longHelp) : null,
    h(
      'div',
      { class: 'acts' },
      n
        ? h(
            'button',
            {
              class: 'button',
              type: 'button',
              onclick: () => {
                toast('');
                go('picture');
              },
            },
            t().find,
          )
        : null,
      h('div', { class: 'pair' }, h('button', { class: 'link', type: 'button', onclick: () => $('file').click() }, t().newPhoto)),
    ),
    S.sample ? null : h('p', { class: 'small' }, t().tip),
  );
  facts();
}

function thumbs() {
  const strip = $('strip');
  if (S.thumbs === S.lang + S.key && strip.children.length) {
    for (const b of strip.children) b.setAttribute('aria-pressed', String(b.dataset.id === S.pick));
    return;
  }
  S.thumbs = S.lang + S.key;
  strip.replaceChildren(
    ...S.list.map(({ id, design: d }) => {
      const cv = canvas(296, 224);
      return h(
        'button',
        {
          class: 'pic',
          type: 'button',
          'data-id': id,
          'aria-pressed': String(id === S.pick),
          onclick: () => {
            S.pick = id;
            S.bare = false;
            S.swap = null;
            S.at = null;
            picturePanel();
            thumbs();
            drawPicture(true);
            if (innerWidth <= 960) $('stage').scrollIntoView({ block: 'nearest' });
          },
        },
        h('span', { class: 'cut' }, cv),
        h('b', {}, picture(id)[1]),
        h('span', {}, t().about(d.minutes)),
      );
    }),
  );
  const key = S.thumbs,
    jobs = [...strip.children];
  const work = () => {
    if (S.thumbs !== key || !jobs.length) return;
    const b = jobs.shift(),
      cv = b.querySelector('canvas'),
      d = current(b.dataset.id);
    scene(cv.getContext('2d'), d, frame(d, 296 / 224, 1.08), 148, 112, 2);
    pink(cv, 5);
    setTimeout(work, 0);
  };
  work();
}

function picturePanel() {
  $('bare').textContent = S.bare ? t().after : t().before;
  $('bare').setAttribute('aria-pressed', String(Boolean(S.bare)));
  const d = (S.d = current()),
    o = (S.opts[S.pick] ||= {}),
    [, name, story] = picture(S.pick),
    set = (v, again = true) => {
      Object.assign(o, v);
      S.at = null;
      const f = document.activeElement?.id;
      drawPicture();
      if (again) picturePanel();
      if (f) $(f)?.focus();
      S.thumbs = null;
    },
    used = d.colours.map((c, i) => [c, i]).filter(([, i]) => d.threads[i].stitches);
  const b = d.patch && box(d.patch.polys.flat()),
    spools = h(
      'div',
      { class: 'spools' },
      used.map(([c, i]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'spool',
            'aria-label': colourName(c),
            'aria-expanded': String(S.swap === i),
            onclick: () => {
              S.swap = S.swap === i ? null : i;
              picturePanel();
            },
          },
          spool(c),
        ),
      ),
    );
  const rack =
    S.swap !== null && S.swap !== undefined
      ? h(
          'div',
          { class: 'rack', role: 'group', 'aria-label': t().swap },
          RACK.map(([c]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'spool',
                'aria-label': colourName(c),
                onclick: () => {
                  const all = [...d.colours];
                  all[S.swap] = c;
                  S.swap = null;
                  set({ colours: all });
                },
              },
              spool(c),
            ),
          ),
        )
      : null;
  put(
    $('panel'),
    h('h2', {}, name),
    h('p', {}, story),
    S.pick === 'name'
      ? h(
          'div',
          { class: 'field' },
          h('label', { for: 'who' }, t().whose),
          h('input', {
            id: 'who',
            type: 'text',
            maxlength: 24,
            value: o.name || '',
            placeholder: t().nameHint,
            autocomplete: 'off',
            oninput: (e) => {
              set({ name: e.target.value }, false);
            },
          }),
        )
      : null,
    h(
      'dl',
      { class: 'facts' },
      h('dt', {}, t().time),
      h('dd', {}, t().about(d.minutes)),
      h('dt', {}, t().stitches),
      h('dd', {}, String(d.count)),
    ),
    h('div', {}, h('p', {}, t().colours), spools, rack),
    h(
      'div',
      { class: 'row' },
      d.canFabric
        ? h(
            'div',
            { class: 'choice', role: 'group' },
            [false, true].map((f) =>
              h(
                'button',
                { type: 'button', 'aria-pressed': String(Boolean(o.fabric) === f), onclick: () => set({ fabric: f, colours: o.colours }) },
                f ? t().withFabric : t().threadOnly,
              ),
            ),
          )
        : null,
      h(
        'div',
        { class: 'choice' },
        h('button', { type: 'button', 'aria-pressed': String(Boolean(o.flip)), onclick: () => set({ flip: !o.flip }) }, t().mirror),
      ),
    ),
    h(
      'div',
      { class: 'acts' },
      h('button', { class: 'button', type: 'button', onclick: () => go('sew') }, t().sew),
      h(
        'div',
        { class: 'pair' },
        h('button', { class: 'link', type: 'button', onclick: () => printPattern(current()) }, t().print),
        h('button', { class: 'link', type: 'button', onclick: saveCard }, t().save),
      ),
    ),
    b ? h('p', { class: 'small' }, t().patchNeed(size(b.w), size(b.h)) + '.') : null,
  );
}
export const colourName = (c) => {
  const l = lab(rgb(c)),
    r = RACK.map((q) => [far(l, lab(rgb(q[0]))), q]).sort((a, b) => a[0] - b[0])[0][1];
  return r[S.lang === 'vi' ? 2 : 1];
};

/** Before and after in one picture, to show around. */
export async function saveCard() {
  const d = current(),
    W = 780,
    H = 780,
    r = frame(d, 1, 1.12),
    cv = canvas(1640, 1000),
    g = cv.getContext('2d'),
    one = canvas(W, H),
    two = canvas(W, H);
  scene(one.getContext('2d'), d, r, W, H, 1, { bare: true });
  scene(two.getContext('2d'), d, r, W, H, 1);
  const p = g.createPattern(denim.tile, 'repeat');
  g.fillStyle = p;
  g.fillRect(0, 0, cv.width, cv.height);
  g.shadowColor = 'rgba(8,12,30,.6)';
  g.shadowBlur = 16;
  g.shadowOffsetY = 6;
  for (const x of [16, 824]) {
    g.fillStyle = '#F7F3E8';
    g.beginPath();
    const n = 40,
      s = 800 / n,
      d = 9;
    for (let i = 0; i < n; i++) (g.lineTo(x + i * s, 16 + d), g.lineTo(x + (i + 0.5) * s, 16));
    for (let i = 0; i < n; i++) (g.lineTo(x + 800 - d, 16 + i * s), g.lineTo(x + 800, 16 + (i + 0.5) * s));
    for (let i = n; i > 0; i--) (g.lineTo(x + i * s, 816 - d), g.lineTo(x + (i - 0.5) * s, 816));
    for (let i = n; i > 0; i--) (g.lineTo(x + d, 16 + i * s), g.lineTo(x, 16 + (i - 0.5) * s));
    g.fill();
  }
  g.shadowColor = 'transparent';
  g.drawImage(one, 38, 38, 756, 756);
  g.drawImage(two, 846, 38, 756, 756);
  const w = sew(line1(S.H) + ' ' + picture(S.pick)[0] + '.', { font: FONT }, canvas),
    s = Math.min(1560 / w.width, 84);
  paint(g, w, 40, 924, s, '#F7F3E8', 1);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92)),
    file = new File([blob], `hole-story-${S.pick}.jpg`, { type: 'image/jpeg' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  toast(t().saved);
  return true;
}

/* ---------- Moving through the steps ---------- */

let timer = 0;
export function toast(text, ms = 3200) {
  const e = $('toast');
  e.textContent = text;
  e.classList.toggle('on', Boolean(text));
  clearTimeout(timer);
  if (text && ms) timer = setTimeout(() => e.classList.remove('on'), ms);
}

export function go(to, push = true) {
  if (to === 'picture' && !S.holes.length) to = 'hole';
  if (to !== 'home' && !S.photo) to = 'home';
  const from = S.view;
  S.view = to;
  if (push && location.hash.slice(1) !== (to === 'home' ? '' : to))
    history.pushState({ to, from }, '', to === 'home' ? location.pathname : '#' + to);
  show(true);
  if (to !== 'sew') scrollTo({ top: 0, behavior: 'instant' });
}

export function show(fresh = false) {
  const v = S.view;
  $('home').hidden = v !== 'home';
  $('work').hidden = v === 'home';
  $('strip').hidden = v !== 'picture';
  $('bare').hidden = v !== 'picture';
  $('lang').textContent = t().lang;
  document.documentElement.lang = S.lang;
  if (v === 'home') return home();
  $('steps').replaceChildren(
    ...['hole', 'picture', 'sew'].map((s, i) =>
      h(
        'li',
        {},
        h(
          'button',
          { type: 'button', 'aria-current': s === v ? 'step' : null, disabled: s !== 'hole' && !S.holes.length, onclick: () => go(s) },
          t().steps[i],
        ),
      ),
    ),
  );
  if (v === 'hole') {
    holePanel();
    drawHole();
  } else {
    prepare();
    if (v === 'picture') {
      S.bare = false;
      picturePanel();
      drawPicture(fresh);
      thumbs();
    } else startGuide(current());
  }
}

function home() {
  const u = t(),
    touch = matchMedia('(pointer: coarse)').matches;
  $('lead').textContent = u.lead;
  $('photo').textContent = touch ? u.photo : u.photoOpen;
  $('resume').textContent = u.resume;
  $('resume').hidden = !store.get('work');
  $('hint').textContent = touch ? u.rip : u.ripTap;
  $('another').textContent = u.another;
  $('borrow').textContent = u.borrow;
  $('why-title').textContent = u.whyTitle;
  $('why').textContent = u.why;
  $('privacy').textContent = u.privacy;
  $('source').textContent = u.source;
  $('why-facts').replaceChildren(
    ...u.whyFacts.map(([s, name, href]) => h('p', {}, s + ' (', h('a', { href, target: '_blank', rel: 'noopener' }, name), ')')),
  );
  $('swatches').replaceChildren(
    ...Object.entries(u.samples).map(([id, [a, b]]) =>
      h(
        'button',
        { class: 'swatch', type: 'button', onclick: async () => openPhoto(await (await fetch(id + '.jpg')).blob(), id) },
        h(
          'span',
          { class: 'card' },
          h('img', { src: id + '.jpg', alt: '', width: 1440, height: 1008, onload: (e) => pink(e.target.parentElement, 6) }),
        ),
        h('span', {}, h('b', {}, a), ', ' + b),
      ),
    ),
  );
  for (const i of $('swatches').querySelectorAll('img')) if (i.complete) pink(i.parentElement, 6);
  if (!denim.works.length) {
    denim.size();
    firstTear();
  } else if (S.told) told(...S.told);
}

/** Remembers the work, so that it can go on tomorrow. The photo is kept small. */
export function remember(at) {
  if (at === null) return store.set('work', null);
  const k = Math.min(1, 1100 / Math.max(S.photo.width, S.photo.height)),
    c =
      S.small?.of === S.photo
        ? S.small.url
        : (() => {
            const q = canvas(S.photo.width * k, S.photo.height * k);
            q.getContext('2d').drawImage(S.photo, 0, 0, q.width, q.height);
            const url = q.toDataURL('image/jpeg', 0.8);
            S.small = { of: S.photo, url };
            return url;
          })();
  store.set('work', {
    photo: c,
    k,
    sample: S.sample,
    holes: S.holes.map((p) => p.map((q) => q.map((v) => Math.round(v * k * 10) / 10))),
    cm: S.cm,
    pick: S.pick,
    opts: { [S.pick]: S.opts[S.pick] || {} },
    at,
  });
}
async function resume() {
  const w = store.get('work');
  if (!w) return;
  const i = new Image();
  i.src = w.photo;
  await i.decode();
  const c = canvas(i.width, i.height);
  c.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0);
  Object.assign(S, { photo: c, sample: w.sample, holes: w.holes, cm: w.cm, pick: w.pick, opts: w.opts, at: w.at, H: null, tool: 'tap' });
  look();
  go('sew');
}

/* ---------- Start ---------- */

function onStage() {
  let drew = 0;
  const cv = $('view'),
    at = (e) => {
      const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left - view.ox) / view.k, (e.clientY - r.top - view.oy) / view.k];
    };
  cv.addEventListener('pointerdown', (e) => {
    if (S.view !== 'hole' || S.tool !== 'draw') return;
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    drawing = [at(e)];
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = at(e);
    if (dist(p, drawing[drawing.length - 1]) * view.k > 3) {
      drawing.push(p);
      drawHole();
    }
  });
  cv.addEventListener('pointerup', () => {
    if (!drawing) return;
    const p = drawing,
      mm = S.holes.length ? mmPerPx() : 0;
    drawing = null;
    drew = performance.now();
    if (p.length > 7 && area(p) * view.k ** 2 > 60) {
      const poly = smooth(resample(p, clamp(Math.round((perimeter(p) * view.k) / 5), 24, 200), true), 2);
      S.holes = S.holes.filter((q) => !q.some((z) => inside(z, poly)) && !poly.some((z) => inside(z, q)));
      S.holes.push(poly);
      keepScale(mm);
      S.tool = 'tap';
    }
    show();
  });
  cv.addEventListener('click', (e) => {
    if (S.view !== 'hole' || S.tool !== 'tap' || performance.now() - drew < 400) return;
    const p = at(e),
      old = S.holes.find((q) => inside(p, q)),
      mm = S.holes.length ? mmPerPx() : 0;
    if (old) S.holes = S.holes.filter((q) => q !== old);
    else {
      const f = touch(S.img, S.k, ...p, closeUp);
      if (!f) return toast(t().noTap);
      const { poly } = f;
      S.holes = S.holes.filter((q) => !inside(centre(q), poly));
      S.holes.push(poly);
    }
    keepScale(mm);
    show();
  });
}

async function start() {
  await document.fonts.load('800 20px Podkova').catch(() => {});
  seams();
  denim = new Denim($('denim'), { scale: (w) => clamp(w / 165, 4.6, 8.4), onchange: told });
  denim.tile.toBlob((b) => {
    document.body.style.backgroundImage = `url(${URL.createObjectURL(b)})`;
  });
  $('sewn').parentElement.style.minHeight = '2em';
  $('photo').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) openPhoto(f);
  });
  $('home-link').addEventListener('click', () => go('home'));
  $('lang').addEventListener('click', () => {
    S.lang = S.lang === 'en' ? 'vi' : 'en';
    store.set('lang', S.lang);
    S.thumbs = null;
    headline = '';
    show();
  });
  $('resume').addEventListener('click', resume);
  addEventListener('popstate', () => {
    const to = location.hash.slice(1);
    go(['hole', 'picture', 'sew'].includes(to) ? to : 'home', false);
  });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    const f = [...e.dataTransfer.files].find((q) => q.type.startsWith('image/'));
    if (f) openPhoto(f);
  });
  addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((q) => q.type.startsWith('image/'));
    if (f) openPhoto(f);
  });
  $('bare').addEventListener('click', () => {
    S.bare = !S.bare;
    drawPicture(!S.bare);
    picturePanel();
  });
  ripping();
  onStage();
  let w = innerWidth,
    wait = 0;
  addEventListener('resize', () => {
    if (innerWidth === w && S.view === 'home') return;
    w = innerWidth;
    clearTimeout(wait);
    wait = setTimeout(() => {
      headline = '';
      if (S.view === 'home') {
        shows++;
        denim.size();
        firstTear();
        for (const i of $('swatches').querySelectorAll('.card')) pink(i, 6);
      } else {
        denim.works = [];
        if (S.view !== 'sew') show();
      }
    }, 180);
  });
  if (location.hash) history.replaceState(null, '', location.pathname);
  show();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
start();
