/* Hole Story - guide.js
 * Leads the needle: one stitch after the other, a paper pattern in real size, and tracing from the screen.
 */

import { add, sub, mul, mix, dist, box, unit, left, smooth, clamp } from './geometry.js';
import { drawStitches, drawWork, onTop, strand, visible as threadOf, rgb } from './thread.js';
import { run } from './stitches.js';
import { PARTS, TECH } from './content.js';
import { canvas } from './denim.js';
import { S, t, h, put, go, size, picture, scene, ground, frame, remember, colourName, saveCard } from './app.js';

const $ = (id) => document.getElementById(id),
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A small spool of thread in one colour. */
export function spool(colour, px = 46) {
  const c = canvas(px * 2, px * 2),
    g = c.getContext('2d'),
    k = (px * 2) / 12;
  g.scale(k, k);
  g.fillStyle = '#C9A877';
  for (const y of [0.9, 9.6]) {
    g.beginPath();
    g.roundRect ? g.roundRect(1.6, y, 8.8, 1.5, 0.5) : g.rect(1.6, y, 8.8, 1.5);
    g.fill();
  }
  g.fillStyle = '#A98857';
  g.fillRect(1.6, 2.1, 8.8, 0.3);
  g.fillRect(1.6, 10.8, 8.8, 0.3);
  for (let i = 0; i < 8; i++)
    strand(
      g,
      [
        [2.5, 2.95 + i * 0.87],
        [9.5, 2.75 + i * 0.87],
      ],
      colour,
      0.98,
      k,
      i + 4,
      false,
    );
  return c;
}

/** Threads to buy: one line for each colour name. */
function shopping(d) {
  const m = new Map();
  for (const q of d.threads)
    if (q.stitches) {
      const n = colourName(q.colour),
        e = m.get(n);
      if (e) e.mm += q.mm;
      else m.set(n, { name: n, colour: q.colour, mm: q.mm });
    }
  return [...m.values()].sort((a, b) => b.mm - a.mm);
}

/** The parts of the work in order: things to do before sewing, then one part for every group of stitches. */
function plan(d) {
  const list = [{ kind: 'ready' }];
  if (d.patch) list.push({ kind: 'patch' });
  if (d.top.length) list.push({ kind: 'top' });
  list.push({ kind: 'copy' });
  d.groups.forEach((g, i) => list.push({ kind: 'sew', g, i, from: d.groups.slice(0, i).reduce((s, q) => s + q.stitches.length, 0) }));
  list.push({ kind: 'done' });
  return list;
}

let G = null,
  awake = null;
/** While the guide is open, keyboards and screen readers must not wander into the page behind it. */
const behindIt = (off) => {
  for (const e of document.querySelectorAll('body > header, body > main, body > footer')) e.inert = off;
};
export function startGuide(d) {
  const over = $('over'),
    steps = plan(d);
  G = { d, steps, part: 0, k: 0, play: false, cam: null, anim: 0, made: -1 };
  if (S.at && S.at.count === d.count) {
    G.part = Math.min(S.at.part, steps.length - 1);
    G.k = S.at.k;
  }
  over.className = 'over sewing';
  over.hidden = false;
  document.body.style.overflow = 'hidden';
  behindIt(true);
  over.replaceChildren(
    h('div', { class: 'field-of-view', id: 'fov' }, h('canvas', { id: 'cloth' }), h('canvas', { id: 'mini' })),
    h('section', { class: 'label guide', id: 'guide' }),
  );
  $('fov').addEventListener('click', () => {
    if (steps[G.part].kind === 'sew') next();
  });
  wake();
  prepareCloth();
  show();
}
function stop(to = 'picture') {
  if (!G) return;
  clearTimeout(G.timer);
  G = null;
  $('over').hidden = true;
  $('over').replaceChildren();
  document.body.style.overflow = '';
  behindIt(false);
  awake?.release?.().catch?.(() => {});
  awake = null;
  if (to === history.state?.from) history.back();
  else if (to) go(to);
}
addEventListener('popstate', () => {
  if (G && location.hash !== '#sew') stop(null);
});
/** The screen must not go dark while both hands hold a needle. */
async function wake() {
  try {
    awake = await navigator.wakeLock?.request('screen');
  } catch {
    awake = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (G && !document.hidden) wake();
});
let wait = 0;
addEventListener('resize', () => {
  if (!G) return;
  clearTimeout(wait);
  wait = setTimeout(() => {
    if (G) show();
  }, 120);
});
addEventListener('keydown', (e) => {
  if (!G || e.target.closest?.('input')) return;
  if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest?.('button'))) {
    e.preventDefault();
    next();
  }
  if (e.key === 'ArrowLeft') prev();
  if (e.key === 'Escape') stop();
});

/** The cloth is drawn once in good resolution; stitches that are done are added to it. */
function prepareCloth() {
  const { d } = G,
    r = frame(d, 1, 1.5),
    res = clamp(1500 / (r.x1 - r.x0), 8, 18),
    n = Math.round((r.x1 - r.x0) * res);
  G.r = r;
  G.res = res;
  G.base = canvas(n, n);
  scene(G.base.getContext('2d'), d, r, n, n, 1, { bare: true });
  G.layer = canvas(n, n);
  G.made = -1;
  G.photo = canvas(S.photo.width, S.photo.height);
  G.photo.getContext('2d').drawImage(S.photo, 0, 0);
}
/** Moves the middle of the view so that it does not look past the edge of the photo.
 *  half: half the size of the view; at: the place that must stay in view, not more than `most` from the middle. */
function onCloth(c, half, at, most) {
  const { r } = G,
    { sheet: s } = S,
    low = [Math.min(s.x0, r.x0), Math.min(s.y0, r.y0)],
    high = [Math.max(s.x1, r.x1), Math.max(s.y1, r.y1)];
  return c.map((v, i) => {
    const a = low[i] + half[i],
      b = high[i] - half[i];
    return clamp(a < b ? clamp(v, a, b) : (a + b) / 2, at[i] - most[i], at[i] + most[i]);
  });
}
/** Draws the first n stitches, and the patch once it is pinned on. */
function made(n, patch) {
  const { d, r, res, layer } = G,
    g = layer.getContext('2d'),
    at = () => g.setTransform(res, 0, 0, res, -r.x0 * res, -r.y0 * res);
  if (G.made < 0 || n < G.made || G.key !== patch) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(G.base, 0, 0);
    at();
    drawWork(g, d, S.H.holes, canvas, res, { to: n, patch });
    G.key = patch;
  } else if (n > G.made) {
    at();
    drawWork(g, d, S.H.holes, canvas, res, { from: G.made, to: n, patch: false });
  }
  G.made = n;
}

const now = () => G.steps[G.part];
function next() {
  if (!G) return;
  const p = now();
  if (p.kind === 'sew' && G.k < p.g.stitches.length - 1) {
    G.k++;
    return moved();
  }
  if (G.part < G.steps.length - 1) {
    G.part++;
    G.k = 0;
    if (now().kind !== 'sew' || G.play) {
      if (now().kind !== 'sew') G.play = false;
    }
    show();
  }
}
function prev() {
  if (!G) return;
  G.play = false;
  if (now().kind === 'sew' && G.k > 0) {
    G.k--;
    return moved();
  }
  if (G.part > 0) {
    G.part--;
    G.k = now().kind === 'sew' ? now().g.stitches.length - 1 : 0;
    show();
  }
}
function moved() {
  const p = now(),
    e = $('count');
  if (e) e.textContent = t().stitch(G.k + 1, p.g.stitches.length);
  const s = $('say');
  if (s) s.textContent = say(p.g.stitches[G.k]);
  bar();
  picture_();
  keep();
}
const say = (s) => (s.k === 'loop' ? t().goLoop : s.k === 'knot' ? t().goKnot : s.k === 'hook' ? t().goHook : t().go);
function keep() {
  S.at = { part: G.part, k: G.k, count: G.d.count };
  clearTimeout(G.save);
  G.save = setTimeout(() => remember(S.at), 500);
}

function show() {
  const p = now(),
    { d } = G,
    u = t(),
    guide = $('guide'),
    parts = G.steps.filter((q) => q.kind === 'sew'),
    btn = (text, f, main = false, id) => h('button', { type: 'button', class: 'button' + (main ? '' : ' quiet'), onclick: f, id }, text),
    close = h('button', { class: 'link', type: 'button', onclick: () => stop() }, u.close);
  const keys = (label = u.nextPart) => h('div', { class: 'keys' }, btn(u.prev, prev), h('span'), btn(label, next, true, 'next')),
    head = (title) => h('div', { class: 'head' }, h('h2', {}, title), close),
    had = document.activeElement?.id;
  if (p.kind === 'ready') {
    const b = d.patch && box(d.patch.polys.flat());
    put(
      guide,
      head(u.readyTitle),
      h('p', {}, u.ready),
      h(
        'ul',
        {},
        shopping(d).map((q) => h('li', {}, spool(q.colour, 34), h('span', {}, `${q.name}, ${S.inch ? u.yards(q.mm) : u.metres(q.mm)}`))),
        h('li', {}, icon('needle'), u.needle),
        h('li', {}, icon('scissors'), u.scissors),
        b ? h('li', {}, icon('patch', d.patch.colour), u.patchNeed(size(b.w), size(b.h))) : null,
        d.top.length ? h('li', {}, icon('patch', d.colours[d.top[0].colour]), u.topNeed(d.top.length)) : null,
      ),
      keys(),
    );
  } else if (p.kind === 'patch') put(guide, head(u.patchTitle), h('p', {}, u.patch), keys());
  else if (p.kind === 'top')
    put(
      guide,
      head(u.topTitle),
      h('p', {}, u.top),
      btn(u.print, () => printPattern(d)),
      keys(),
    );
  else if (p.kind === 'copy')
    put(
      guide,
      head(u.copyTitle),
      h('p', {}, u.copyPrint),
      btn(u.print, () => printPattern(d)),
      h('p', {}, u.copyTrace),
      btn(u.trace, () => trace(d)),
      h('p', {}, u.copyEye),
      keys(),
    );
  else if (p.kind === 'done') {
    put(
      guide,
      head(u.doneTitle),
      h('p', {}, d.patch ? u.done + ' ' + u.trim : u.done),
      btn(u.save, async (e) => {
        const b = e.currentTarget;
        if (await saveCard()) b.textContent = t().saved;
      }),
      h(
        'div',
        { class: 'keys' },
        btn(u.prev, prev),
        h('span'),
        btn(
          u.again,
          () => {
            remember(null);
            S.at = null;
            stop('home');
          },
          true,
          'next',
        ),
      ),
    );
  } else {
    const n = parts.indexOf(p) + 1,
      tech = TECH[S.lang][p.g.tech];
    put(
      guide,
      h('div', { class: 'head' }, h('span', {}, u.part(n, parts.length)), close),
      h(
        'div',
        { class: 'chip' },
        spool(d.colours[p.g.thread], 34),
        h('div', {}, h('h2', {}, PARTS[S.lang][p.g.name] || p.g.name), h('span', {}, `${tech[0]}, ${colourName(d.colours[p.g.thread])}`)),
      ),
      h('p', { class: 'small' }, tech[1]),
      h('canvas', { class: 'bar', id: 'bar' }),
      h(
        'div',
        { class: 'head' },
        h('b', { id: 'count' }, u.stitch(G.k + 1, p.g.stitches.length)),
        h(
          'button',
          {
            class: 'link',
            type: 'button',
            onclick: () => {
              G.play = false;
              G.k = p.g.stitches.length - 1;
              next();
            },
          },
          u.skip,
        ),
      ),
      h('p', { id: 'say' }, say(p.g.stitches[G.k])),
      h(
        'div',
        { class: 'keys' },
        btn(u.prev, prev),
        btn(
          G.play ? u.pause : u.play,
          () => {
            G.play = !G.play;
            $('play-key').textContent = G.play ? t().pause : t().play;
            if (G.play) next();
          },
          false,
          'play-key',
        ),
        btn(
          u.next,
          () => {
            G.play = false;
            const e = $('play-key');
            if (e) e.textContent = t().play;
            next();
          },
          true,
          'next',
        ),
      ),
    );
    bar();
  }
  if (had && $(had)) $(had).focus({ preventScroll: true });
  picture_();
  keep();
  if (p.kind === 'done') celebrate();
}

/** Progress as a row of stitches. */
function bar() {
  const cv = $('bar');
  if (!cv) return;
  const w = cv.clientWidth,
    dpr = Math.min(2, devicePixelRatio || 1),
    n = Math.floor(w / 15),
    done = ((G.k + 1) / now().g.stitches.length) * n,
    g = cv.getContext('2d');
  cv.width = w * dpr;
  cv.height = 16 * dpr;
  g.scale(dpr * 4, dpr * 4);
  const s = Array.from({ length: n }, (_, i) => ({ a: [(i * 15 + 3) / 4, 2], b: [(i * 15 + 13) / 4, 2] }));
  g.globalAlpha = 0.22;
  drawStitches(g, [{ thread: 0, stitches: s }], ['#1b2a4a'], 4, { shadow: false });
  g.globalAlpha = 1;
  drawStitches(
    g,
    [{ thread: 0, stitches: s.slice(0, Math.max(1, Math.round(done))) }],
    [rgb(G.d.colours[now().g.thread]).reduce((p, q) => p + q) > 640 ? '#3E6FB0' : G.d.colours[now().g.thread]],
    4 * dpr,
  );
}

function icon(kind, colour) {
  const c = canvas(68, 68),
    g = c.getContext('2d');
  g.scale(68 / 24, 68 / 24);
  g.lineCap = 'round';
  g.strokeStyle = '#1b2a4a';
  g.lineWidth = 1.7;
  if (kind === 'needle') {
    g.beginPath();
    g.moveTo(3, 21);
    g.lineTo(17, 7);
    g.stroke();
    g.lineWidth = 1.3;
    g.beginPath();
    g.ellipse(18.6, 5.4, 3, 1.3, -Math.PI / 4, 0, 7);
    g.stroke();
  }
  if (kind === 'scissors') {
    g.beginPath();
    g.arc(6, 18.5, 3, 0, 7);
    g.moveTo(21, 18.5);
    g.arc(18, 18.5, 3, 0, 7);
    g.moveTo(7.6, 16);
    g.lineTo(16.5, 3);
    g.moveTo(16.4, 16);
    g.lineTo(7.5, 3);
    g.stroke();
  }
  if (kind === 'patch') {
    g.fillStyle = colour;
    g.fillRect(3, 5, 18, 14);
    g.setLineDash([2, 2.4]);
    g.lineWidth = 1.2;
    if (rgb(colour).reduce((a, b) => a + b) < 300) g.strokeStyle = '#fff';
    g.strokeRect(5, 7, 14, 10);
  }
  return c;
}

/* ---------- The picture above the instructions ---------- */

function picture_() {
  const cv = $('cloth');
  if (!cv || !G) return;
  const p = now(),
    { d } = G,
    W = cv.clientWidth,
    H = cv.clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const sewn = p.kind === 'sew' ? p.from + G.k : p.kind === 'done' ? d.count : 0,
    order = G.steps.indexOf(p),
    past = (k) => {
      const i = G.steps.findIndex((q) => q.kind === k);
      return i >= 0 && order >= i;
    };
  made(sewn, past('patch'));
  // Where to look: all of it, or close to the needle.
  const b = d.patch && (p.kind === 'patch' || p.kind === 'ready') ? box(d.patch.polys.flat()) : d.bounds,
    whole = { c: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], z: Math.min(W / (b.x1 - b.x0 + 12), H / (b.y1 - b.y0 + 12)) };
  let to = whole;
  if (p.kind === 'sew') {
    const s = p.g.stitches[G.k],
      near = clamp(Math.min(W, H) / 40, whole.z, 16),
      needle = mix(s.a, s.b, 0.5),
      e = [W / near / 2, H / near / 2];
    to = { c: needle, z: near };
    if (
      G.cam &&
      Math.abs(G.cam.z - near) < 0.01 &&
      Math.abs(G.cam.c[0] - needle[0]) < e[0] * 0.45 &&
      Math.abs(G.cam.c[1] - needle[1]) < e[1] * 0.4
    )
      to.c = mix(G.cam.c, needle, 0.12);
    to.c = onCloth(to.c, e, needle, mul(e, 0.5));
  } else {
    const e = [W / whole.z / 2, H / whole.z / 2];
    to.c = onCloth(whole.c, e, whole.c, [e[0] - (b.x1 - b.x0) / 2 - 2, e[1] - (b.y1 - b.y0) / 2 - 2]);
  }
  mini(p);
  const from = G.cam || to,
    t0 = performance.now(),
    my = ++G.anim,
    long = calm ? 0 : p.kind === 'sew' ? (G.play ? 420 : 620) : 500;
  const step = (time) => {
    if (!G || my !== G.anim) return;
    const u = long ? clamp((time - t0) / long, 0, 1) : 1,
      e = 1 - (1 - Math.min(1, u * 1.8)) ** 3;
    G.cam = { c: mix(from.c, to.c, e), z: from.z + (to.z - from.z) * e };
    paintCloth(cv, W, H, dpr, p, u);
    if (u < 1) requestAnimationFrame(step);
    else if (G.play && p.kind === 'sew') {
      clearTimeout(G.timer);
      G.timer = setTimeout(() => {
        if (G?.play && my === G.anim) next();
      }, 260);
    }
  };
  if (long) requestAnimationFrame(step);
  else step(t0);
}

/** The whole picture, small: what is sewn, what is still to come and where the needle is. */
function mini(p) {
  const cv = $('mini');
  if (!cv) return;
  cv.hidden = p.kind !== 'sew';
  if (cv.hidden) return;
  const W = cv.clientWidth,
    H = cv.clientHeight,
    { d, r, layer } = G,
    b = d.bounds,
    z = Math.min(W / (b.x1 - b.x0 + 8), H / (b.y1 - b.y0 + 8)),
    g = cv.getContext('2d');
  if (cv.width !== W * 2) {
    cv.width = W * 2;
    cv.height = H * 2;
  }
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.fillStyle = `rgb(${S.cloth.map(Math.round)})`;
  g.fillRect(0, 0, W, H);
  g.translate(W / 2, H / 2);
  g.scale(z, z);
  g.translate(-(b.x0 + b.x1) / 2, -(b.y0 + b.y1) / 2);
  g.imageSmoothingQuality = 'high';
  g.drawImage(layer, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  ghost(g, d.groups.flatMap((q) => q.stitches).slice(p.from + G.k), z, 0.5);
  const s = p.g.stitches[G.k];
  g.fillStyle = '#D3451C';
  g.strokeStyle = '#fff';
  g.lineWidth = 1.6 / z;
  g.beginPath();
  g.arc(...mix(s.a, s.b, 0.5), 4 / z, 0, 7);
  g.fill();
  g.stroke();
}

function paintCloth(cv, W, H, dpr, p, u) {
  const g = cv.getContext('2d'),
    { c, z } = G.cam,
    { d, r, layer } = G;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = `rgb(${S.cloth.map(Math.round)})`;
  g.fillRect(0, 0, W, H);
  g.translate(W / 2, H / 2);
  g.scale(z, z);
  g.translate(-c[0], -c[1]);
  g.imageSmoothingQuality = 'high';
  const seen = { x0: c[0] - W / z / 2, y0: c[1] - H / z / 2, x1: c[0] + W / z / 2, y1: c[1] + H / z / 2 };
  if (seen.x0 < r.x0 || seen.y0 < r.y0 || seen.x1 > r.x1 || seen.y1 > r.y1) ground(g, seen, G.photo);
  g.drawImage(layer, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  const px = z * dpr;
  if (p.kind === 'patch' || p.kind === 'ready')
    for (const q of d.patch?.polys || [])
      drawStitches(g, [{ thread: 0, stitches: run(smooth(q, 3), 3.4, 2.2, true) }], ['#F7F3E8'], px, { width: 0.9 });
  if (p.kind === 'copy' || p.kind === 'top' || p.kind === 'patch')
    ghost(
      g,
      d.groups.flatMap((q) => q.stitches),
      z,
      0.75,
    );
  if (p.kind !== 'sew') return;
  const s = p.g.stitches[G.k],
    w = p.g.w || 1;
  if (p.g.patch !== undefined && !G.k) {
    const q = d.top[p.g.patch];
    onTop(g, q.polys, q.cloth, d.colours[q.colour], canvas, px);
  }
  ghost(g, p.g.stitches.slice(G.k + 1), z, 0.8);
  // The thread follows the needle.
  const move = clamp((u - 0.3) / 0.6, 0, 1),
    done = u >= 1,
    col = d.colours[p.g.thread];
  if (done || s.k) {
    if (move > 0) drawStitches(g, [{ thread: p.g.thread, stitches: [s], w }], d.colours, px);
  } else if (move > 0) strand(g, [s.a, mix(s.a, s.b, move)], rgb(col), w, px, G.k, true);
  const e = s.k === 'hook' ? unit(sub(s.b, s.c)) : dist(s.a, s.b) > 0.8 ? unit(sub(s.b, s.a)) : [0.8, 0.6],
    tip = s.k ? s.b : mix(s.a, s.b, move);
  if (!done) needle(g, tip, e, col, 26 / Math.max(1, z / 9));
  const off = 13 / z,
    short = dist(s.a, s.b) * z < 40 ? left(e) : [0, 0];
  mark(g, s.a, add(s.a, mul(add(mul(e, -1), mul(short, 0.8)), off)), 1, z);
  if (s.k !== 'knot') mark(g, s.b, add(s.b, mul(add(e, mul(short, 0.8)), off)), 2, z);
  if (s.k === 'hook') mark(g, s.c, add(s.c, mul(e, -off)), 3, z);
}
/** What is still to be sewn: thin lines, like a pattern printed on the cloth. */
function ghost(g, stitches, z, a) {
  for (const [w, c] of [
    [2.6, `rgba(20,28,56,${a * 0.5})`],
    [1.1, `rgba(255,255,255,${a})`],
  ]) {
    g.lineWidth = w / z;
    g.strokeStyle = c;
    g.lineCap = 'round';
    g.beginPath();
    for (const s of stitches)
      if (s.k === 'knot') {
        g.moveTo(s.a[0] + 0.8, s.a[1]);
        g.arc(...s.a, 0.8, 0, 7);
      } else
        for (const q of threadOf(s)) {
          g.moveTo(...q[0]);
          for (const v of q.slice(1)) g.lineTo(...v);
        }
    g.stroke();
  }
}
function mark(g, at, pos, n, z) {
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(...at, 3.4 / z, 0, 7);
  g.fill();
  g.fillStyle = '#D3451C';
  g.beginPath();
  g.arc(...at, 2.3 / z, 0, 7);
  g.fill();
  // The number is written in screen pixels: some browsers cannot draw letters smaller than one unit.
  const m = g.getTransform(),
    k = m.a / z,
    x = (m.a * pos[0] + m.e) / k,
    y = (m.d * pos[1] + m.f) / k;
  g.save();
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#1b2a4a';
  g.beginPath();
  g.arc(x, y, 11, 0, 7);
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = '#fff';
  g.stroke();
  g.fillStyle = '#fff';
  g.font = '800 15px Podkova, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(n, x, y + 0.6);
  g.restore();
}
function needle(g, tip, d, colour, l) {
  const m = left(d),
    w = l * 0.022,
    at = (x, y) => add(tip, add(mul(d, x * l), mul(m, y * w)));
  g.save();
  g.shadowColor = 'rgba(8,10,24,.5)';
  g.shadowBlur = 6;
  g.shadowOffsetX = 2;
  g.shadowOffsetY = 4;
  g.fillStyle = '#C9D0DA';
  g.beginPath();
  g.moveTo(...at(1, 0));
  g.lineTo(...at(0.82, 1));
  g.lineTo(...at(0.1, 1.25));
  g.lineTo(...at(0, 0.6));
  g.lineTo(...at(0, -0.6));
  g.lineTo(...at(0.1, -1.25));
  g.lineTo(...at(0.82, -1));
  g.closePath();
  g.fill();
  g.restore();
  g.lineWidth = w * 0.5;
  g.strokeStyle = '#fff';
  g.beginPath();
  g.moveTo(...at(0.12, 0.35));
  g.lineTo(...at(0.9, 0.2));
  g.stroke();
  g.lineWidth = w * 0.8;
  g.strokeStyle = colour;
  g.beginPath();
  g.moveTo(...at(0.03, 0));
  g.lineTo(...at(0.11, 0));
  g.stroke();
}
function celebrate() {
  G.cam = null;
  picture_();
}

/* ---------- Paper pattern in real size ---------- */

const path = (pts, close = true) => 'M' + pts.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L') + (close ? 'Z' : '');
export function lines(d, { colour = true, only = null } = {}) {
  const dark = (c) =>
    `rgb(${rgb(c)
      .map((v) => Math.round(v * (rgb(c).reduce((a, b) => a + b) > 420 ? 0.55 : 0.8)))
      .join()})`;
  return d.groups
    .filter((g) => g.name !== 'tack' && (!only || only(g)))
    .map(
      (g) =>
        `<path fill="none" stroke="${colour ? dark(d.colours[g.thread]) : '#000'}" stroke-width=".28" stroke-linecap="round" d="${g.stitches
          .map((s) =>
            s.k === 'knot'
              ? `M${(s.a[0] - 0.8).toFixed(2)} ${s.a[1].toFixed(2)}a.8 .8 0 1 0 1.6 0a.8 .8 0 1 0-1.6 0`
              : threadOf(s)
                  .map((q) => path(q, false))
                  .join(''),
          )
          .join('')}"/>`,
    )
    .join('');
}
function drawing(parts, b, pad = 3) {
  const w = b.x1 - b.x0 + 2 * pad,
    H = b.y1 - b.y0 + 2 * pad,
    e = document.createElement('div');
  e.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${H.toFixed(2)}mm" viewBox="${(b.x0 - pad).toFixed(2)} ${(b.y0 - pad).toFixed(2)} ${w.toFixed(2)} ${H.toFixed(2)}">${parts}</svg>`;
  return e.firstChild;
}

export function printPattern(d) {
  const u = t(),
    hole = S.H.holes.map((q) => `<path fill="none" stroke="#000" stroke-width=".3" stroke-dasharray="1 1" d="${path(q)}"/>`).join(''),
    rule =
      `<path stroke="#000" stroke-width=".4" d="M.5 2H50.5M.5 .5V3.5M50.5 .5V3.5"/>` +
      Array.from({ length: 9 }, (_, i) => `<path stroke="#000" stroke-width=".25" d="M${5.5 + i * 5} 1.2V2.8"/>`).join('');
  const all = box([...S.H.all, [d.bounds.x0, d.bounds.y0], [d.bounds.x1, d.bounds.y1]]),
    chip = (c) => drawing(`<rect width="8" height="4" fill="${c}" stroke="#000" stroke-width=".2"/>`, { x0: 0, y0: 0, x1: 8, y1: 4 }, 0.2);
  put(
    $('paper'),
    h('h1', {}, `Hole Story: ${picture(d.id)[1]}`),
    h('section', {}, drawing(rule, { x0: 0, y0: 0, x1: 51, y1: 4 }, 0), h('p', {}, u.printCheck)),
    h('section', {}, h('h2', {}, u.printTitle), drawing(hole + lines(d), all)),
    d.patch
      ? h(
          'section',
          {},
          h('h2', {}, u.printPatch),
          drawing(
            d.patch.polys.map((q) => `<path fill="none" stroke="#000" stroke-width=".4" d="${path(q)}"/>`).join('') + hole,
            box(d.patch.polys.flat()),
          ),
        )
      : null,
    ...d.top.map((q, i) =>
      h(
        'section',
        {},
        i ? null : h('h2', {}, u.printTop),
        drawing(`<path fill="none" stroke="#000" stroke-width=".4" d="${path(q.polys[0])}"/>`, box(q.polys[0])),
      ),
    ),
    h(
      'section',
      {},
      h('h2', {}, u.need),
      h(
        'table',
        {},
        shopping(d).map((q) =>
          h('tr', {}, h('td', {}, chip(q.colour)), h('td', {}, q.name), h('td', {}, S.inch ? u.yards(q.mm) : u.metres(q.mm))),
        ),
      ),
    ),
    h(
      'section',
      {},
      h('h2', {}, u.printSteps),
      h(
        'table',
        {},
        d.groups.map((g, i) =>
          h(
            'tr',
            {},
            h('td', {}, `${i + 1}.`),
            h('td', {}, chip(d.colours[g.thread])),
            h('td', {}, PARTS[S.lang][g.name] || g.name),
            h('td', {}, TECH[S.lang][g.tech][0]),
            h('td', {}, String(g.stitches.length)),
          ),
        ),
      ),
    ),
  );
  setTimeout(() => print(), 60);
}

/* ---------- Tracing from the screen ---------- */

const CARD = 53.98; // the short side of a bank card in millimetres (ISO/IEC 7810)
function trace(d) {
  const u = t(),
    over = h('div', { class: 'over trace' }),
    keep_ = parseFloat(localStorage.getItem('hole-story-scale')),
    touch = matchMedia('(pointer: coarse)').matches;
  let z = keep_ > 2 ? keep_ : touch ? 6.05 : 3.78,
    locked = false,
    taps = [];
  const all = box([...S.H.all, [d.bounds.x0, d.bounds.y0], [d.bounds.x1, d.bounds.y1]]),
    svg = drawing(
      S.H.holes.map((q) => `<path fill="none" stroke="#000" stroke-width=".25" stroke-dasharray="1 1" d="${path(q)}"/>`).join('') +
        lines(d, { colour: false }),
      all,
    ),
    sheet = h('div', { class: 'sheet' }, svg);
  let shift = [0, 0],
    from = null;
  const place = () => {
    const w = svg.viewBox.baseVal.width * z,
      H = svg.viewBox.baseVal.height * z;
    svg.setAttribute('width', w);
    svg.setAttribute('height', H);
    svg.style.position = 'absolute';
    svg.style.left = (innerWidth - w) / 2 + shift[0] + 'px';
    svg.style.top = Math.max(10, (innerHeight - H) / 2 - 40) + shift[1] + 'px';
  };
  const card = h('div', { class: 'bankcard' }),
    slide = h('input', {
      type: 'range',
      min: 3,
      max: 9,
      step: 0.01,
      'aria-label': u.traceTitle,
      oninput: () => {
        z = +slide.value;
        card.style.width = CARD * z + 'px';
        place();
      },
    }),
    quit = () => {
      over.remove();
    };
  const tools = h('div', { class: 'tools' }),
    first = () => {
      put(
        tools,
        h('b', {}, u.traceTitle),
        h('p', {}, u.traceHelp),
        card,
        slide,
        h(
          'div',
          { class: 'keys' },
          h(
            'button',
            {
              class: 'button',
              type: 'button',
              onclick: () => {
                try {
                  localStorage.setItem('hole-story-scale', z);
                } catch {
                  /* private window */
                }
                second();
              },
            },
            u.traceOk,
          ),
          ' ',
          h('button', { class: 'button quiet', type: 'button', onclick: quit }, u.close),
        ),
      );
    };
  const second = () =>
    put(
      tools,
      h('p', {}, u.traceShort),
      h(
        'div',
        { class: 'keys' },
        h(
          'button',
          {
            class: 'button',
            type: 'button',
            onclick: () => {
              locked = true;
              taps = [];
              put(tools, h('p', {}, u.locked));
              setTimeout(() => {
                if (locked) tools.hidden = true;
              }, 1800);
            },
          },
          u.lock,
        ),
        ' ',
        h('button', { class: 'button quiet', type: 'button', onclick: quit }, u.close),
      ),
    );
  sheet.addEventListener('pointerdown', (e) => {
    if (locked) {
      taps = [...taps.filter((q) => e.timeStamp - q < 1200), e.timeStamp];
      if (taps.length > 2) {
        locked = false;
        tools.hidden = false;
        second();
      }
      return;
    }
    from = [e.clientX - shift[0], e.clientY - shift[1]];
    sheet.setPointerCapture(e.pointerId);
  });
  sheet.addEventListener('pointermove', (e) => {
    if (from && !locked) {
      shift = [e.clientX - from[0], e.clientY - from[1]];
      place();
    }
  });
  sheet.addEventListener('pointerup', () => {
    from = null;
  });
  over.append(sheet, tools);
  document.body.append(over);
  slide.value = z;
  card.style.width = CARD * z + 'px';
  place();
  first();
}
