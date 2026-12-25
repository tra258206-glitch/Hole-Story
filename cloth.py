"""Hole Story - cloth.py: makes the four sample photos.
Every thread and every pixel is computed, so no photo of somebody else is needed. The outlines of the holes are
written next to the picture; they show how well vision.js finds them.

  pip install numpy scipy opencv-python-headless
  python3 cloth.py jeans|tee|jumper|shirt out.jpg"""
import sys, numpy as np, cv2
from scipy.ndimage import gaussian_filter, distance_transform_edt as edt
rng = np.random.default_rng(7)


def noise(h, w, scale, seed=None, sy=None):
    """Smooth random field, about -1..1."""
    r = np.random.default_rng(seed) if seed is not None else rng
    n = gaussian_filter(r.standard_normal((int(h) + 8, int(w) + 8)).astype(np.float32), (sy or scale, scale), mode='wrap')[4:4 + int(h), 4:4 + int(w)]
    return n / (n.std() * 2.2 + 1e-9)


def blob(cx, cy, rx, ry, rough, seed, n=360, turn=0):
    """An uneven round-ish outline."""
    r = np.random.default_rng(seed); t = np.linspace(0, 2 * np.pi, n, endpoint=False); k = np.ones(n)
    for f in range(2, 14): k += rough * r.normal() / f ** .9 * np.cos(f * t + r.uniform(0, 7))
    x, y = rx * k * np.cos(t), ry * k * np.sin(t); c, s = np.cos(turn), np.sin(turn)
    return np.stack([cx + x * c - y * s, cy + x * s + y * c], 1)


def mask_of(polys, h, w):
    m = np.zeros((h, w), np.uint8)
    for p in polys: cv2.fillPoly(m, [np.round(p * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return m.astype(np.float32) / 255


def strand(img, pts, width, colour, shade=.35, twist=0, shadow=None):
    """One loose thread, with a soft shadow, darker sides and a light top."""
    p = np.round(np.asarray(pts) * 16).astype(np.int32).reshape(-1, 1, 2); c = np.asarray(colour, float)
    if shadow is not None:
        q = p + np.array([[int(width * 8), int(width * 11)]]); cv2.polylines(shadow, [q], False, 1.0, max(1, int(round(width * 1.2))), cv2.LINE_AA, 4)
    for k, f in ((1.0, 1 - shade), (.72, 1 - shade * .4), (.36, 1.06)) if img is not None else ():
        cv2.polylines(img, [p], False, tuple(float(v) for v in np.clip(c * f, 0, 255)), max(1, int(round(width * k))), cv2.LINE_AA, 4)


def curve(a, b, sag, wob, n=40, seed=0):
    r = np.random.default_rng(seed); t = np.linspace(0, 1, n); a, b = np.asarray(a, float), np.asarray(b, float); p = a + (b - a) * t[:, None]; d = b - a; nrm = np.array([-d[1], d[0]]) / (np.hypot(*d) + 1e-9)
    w = sag * 4 * t * (1 - t); 
    for f in (2, 3, 5): w += wob * r.normal() / f * np.sin(np.pi * f * t)
    return p + nrm * w[:, None]


def grade(img, seed, warm=0):
    """Camera: uneven light, a little vignette, grain."""
    h, w = img.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(np.float32); light = 1.06 - .16 * (x / w) - .10 * (y / h) + .03 * noise(h // 8, w // 8, 14, seed).repeat(8, 0).repeat(8, 1)[:h, :w] if h % 8 == 0 and w % 8 == 0 else 1.05 - .15 * (x / w) - .1 * (y / h)
    img = img * light[..., None]; img += np.random.default_rng(seed).normal(0, 2.0, img.shape).astype(np.float32); return np.clip(img, 0, 255)


def jeans(W, H, S, hole, seed=3, fade=.35):
    """3/1 twill: blue warp threads down, white weft threads across."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); x += 1.6 * noise(H, W, 60, seed) * S / 12; y += 1.6 * noise(H, W, 60, seed + 1) * S / 12
    pw, pf = .40 * S, .56 * S; i, j = np.floor(x / pw).astype(int), np.floor(y / pf).astype(int); u, v = (x / pw - i) * 2 - 1, (y / pf - j) * 2 - 1; k = (i + j) % 4; warp = k != 0
    nw, nf = i.max() - i.min() + 1, j.max() - j.min() + 1; r = np.random.default_rng(seed); vw = r.normal(0, 1, nw)[i - i.min()]; vf = r.normal(0, 1, nf)[j - j.min()]
    along = ((k - 1) * 2 + v + 1) / 3 - 1                                  # -1..1 along the float of a warp thread
    m = mask_of(hole, H, W); d = edt(m < .5) / S; inside = edt(m > .5) / S
    wear = np.clip(fade + .32 * noise(H, W, 90, seed + 2) + .16 * noise(H, W, 5, seed + 3, 26) + .55 * np.exp(-d / 3.2), 0, 1.25)
    slub = noise(H, W, 1.2, seed + 4, 22); crown = np.exp(-(u * 1.15) ** 2 - (along * .95) ** 2)
    deep = np.array([92, 58, 34], np.float32); pale = np.array([206, 176, 146], np.float32); white = np.array([214, 224, 230], np.float32)        # BGR
    blue = deep + (pale - deep) * np.clip(wear * (.25 + .85 * crown) + .08 * slub + .05 * vw, 0, 1)[..., None]
    fib = .5 + .5 * np.sin((x / pw * 2.2 + y / S * 9) * np.pi); body = .58 + .42 * np.sqrt(np.clip(1 - u * u, 0, 1)); blue = blue * (body * (.94 + .1 * fib))[..., None] * (1 - .22 * np.clip(np.abs(along) - .72, 0, 1) * 3)[..., None]
    wt = white * (.52 + .34 * np.sqrt(np.clip(1 - v * v, 0, 1)) + .05 * vf + .05 * slub)[..., None] * (1 - .3 * np.abs(u) ** 3)[..., None]
    return np.where(warp[..., None], blue, wt), m, d, inside


def paper(H, W, seed, colour=(236, 240, 242)):
    return np.ones((H, W, 3), np.float32) * np.array(colour, np.float32) * (1 + .008 * noise(H, W, 2, seed))[..., None]


def under(img, back, m, S, lift=1.1):
    """What is seen through the hole lies a little lower: the edge of the cloth throws a shadow on it."""
    solid = gaussian_filter(np.roll(1 - m, (int(.9 * S * lift), int(.7 * S * lift)), (0, 1)), .55 * S * lift); back = back * (1 - .52 * solid)[..., None]; a = gaussian_filter(m, .5)[..., None]; return img * (1 - a) + back * a


def fray(img, hole, S, seed, colours, n, length, width, m):
    """Loose ends around the edge, some of them reaching into the hole."""
    r = np.random.default_rng(seed); sh = np.zeros(img.shape[:2], np.float32); todo = []
    for p in hole:
        c = p.mean(0); q = np.roll(p, -1, 0) - p; seg = np.hypot(*q.T); per = seg.sum() / S; cum = np.cumsum(seg) / seg.sum()
        for _ in range(int(n * per)):
            t = r.uniform(); i = int(np.searchsorted(cum, t)); a = p[i % len(p)]; d = q[i % len(p)]; nrm = np.array([d[1], -d[0]]) / (np.hypot(*d) + 1e-9)
            if np.dot(c - a, nrm) < 0: nrm = -nrm
            ang = r.normal(0, .5); nrm = np.array([nrm[0] * np.cos(ang) - nrm[1] * np.sin(ang), nrm[0] * np.sin(ang) + nrm[1] * np.cos(ang)]); L = r.gamma(2.2, length / 2.2) * S; todo.append((curve(a - nrm * S * .5, a + nrm * L, r.normal(0, .22) * L, r.normal(0, .16) * L, 24, r.integers(1 << 30)), width * S * r.uniform(.6, 1.1), colours[r.integers(len(colours))]))
    for pts, w, c in todo: strand(None, pts, w, c, shadow=sh)
    img *= (1 - .33 * gaussian_filter(sh, .22 * S))[..., None]
    for pts, w, c in todo: strand(img, pts, w, np.array(c) * r.uniform(.9, 1.05))
    return img


def bridges(img, hole, S, seed, m, colour, every, width, keep=.8, sag=.5):
    """The white threads of the weft that are still there, across the hole."""
    r = np.random.default_rng(seed); H, W = m.shape; ys = np.arange(0, H, every * S); sh = np.zeros((H, W), np.float32); todo = []
    for y0 in ys:
        y0 = y0 + r.normal(0, .16) * S; yi = int(np.clip(y0, 0, H - 1)); row = m[yi] > .5; e = np.flatnonzero(np.diff(np.concatenate([[0], row.astype(int), [0]])))
        for a, b in zip(e[::2], e[1::2]):
            if b - a < 1.2 * S or r.uniform() > keep: continue
            s = r.normal(.15, .5) * sag * S * min(1, (b - a) / S / 14); w = width * S * r.uniform(.75, 1.15)
            if r.uniform() < .2: L = r.uniform(.2, .6) * (b - a); todo.append((curve((a - .6 * S, y0), (a + L, y0 + r.normal(1.2, 1.2) * S), r.normal(0, .8) * S, .5 * S, 30, r.integers(1 << 30)), w)); todo.append((curve((b + .6 * S, y0), (b - (b - a - L) * r.uniform(.5, .95), y0 + r.normal(1, 1.2) * S), r.normal(0, .8) * S, .5 * S, 30, r.integers(1 << 30)), w))
            else: todo.append((curve((a - .8 * S, y0), (b + .8 * S, y0), s, .22 * S, 50, r.integers(1 << 30)), w))
    for p, w in todo: strand(None, p, w, colour, shadow=sh)
    img *= (1 - .30 * np.clip(gaussian_filter(sh, .3 * S), 0, 1) * m)[..., None]
    for p, w in todo: strand(img, p, w, np.array(colour) * r.uniform(.9, 1.04))
    return img



def tee(W, H, S, hole, seed=11, colour=(58, 50, 47)):
    """Jersey: small columns of V shapes."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); x += 2.2 * noise(H, W, 70, seed); y += 2.2 * noise(H, W, 70, seed + 1)
    pw, pc = .72 * S, .56 * S; i = np.floor(x / pw).astype(int); u = (x / pw - i) * 2 - 1; r = np.random.default_rng(seed); a = np.abs(u); v = (y / pc + a * .95) % 1
    j = np.floor(y / pc + a * .95).astype(int); jit = r.normal(0, 1, (i.max() - i.min() + 2, j.max() - j.min() + 2))[i - i.min(), j - j.min()]
    body = np.sqrt(np.clip(1 - ((v - .5) * 2) ** 2, 0, 1)); groove = 1 - np.exp(-((a - 1) / .16) ** 2) * .55 - np.exp(-(a / .12) ** 2) * .45
    k = (.46 + .66 * body) * groove * (1 + .05 * jit) * (1 + .05 * noise(H, W, 40, seed + 2) + .04 * noise(H, W, 1.2, seed + 3)); m = mask_of(hole, H, W); d = edt(m < .5) / S
    curl = 1 + .30 * np.exp(-((d - .75) / .5) ** 2) - .35 * np.exp(-(d / .28) ** 2) - .12 * np.exp(-((d - 1.9) / .7) ** 2)              # the edge of a knit rolls up
    fold = 1 + .10 * np.sin((x * .8 + y * .5) / S / 9 + 2 * noise(H, W, 120, seed + 5)); c = np.array(colour, np.float32) * (1 + .06 * noise(H, W, 1.0, seed + 8))[..., None]
    return c * (k * curl * fold * 1.42)[..., None], m


def jumper(W, H, S, hole, seed=5, colour=(74, 104, 52)):
    """Chunky knit: every V is two short pieces of yarn, drawn one by one."""
    r = np.random.default_rng(seed); img = np.ones((H, W, 3), np.float32) * np.array(colour, np.float32) * .28; sw, sh = 4.6 * S, 3.5 * S; c = np.array(colour, float); m = mask_of(hole, H, W); warp = noise(H, W, 130, seed) * 5
    def leg(x, y, side):
        yi, xi = int(np.clip(y, 0, H - 1)), int(np.clip(x, 0, W - 1)); y += warp[yi, xi]; p0 = np.array([x + side * .05 * sw, y + .62 * sh]); p1 = np.array([x + side * .47 * sw, y - .66 * sh]); mid = (p0 + p1) / 2 + np.array([side * .10 * sw, .10 * sh])
        t = np.linspace(0, 1, 14)[:, None]; pts = (1 - t) ** 2 * p0 + 2 * t * (1 - t) * mid + t * t * p1; w = 1.92 * S * r.uniform(.95, 1.05); sh_ = pts + np.array([.10 * S, .22 * S]); cv2.polylines(img, [np.round(sh_ * 16).astype(np.int32)], False, tuple(c * .30), int(w * 1.10), cv2.LINE_AA, 4)
        lit = 1.05 if side < 0 else .93
        for f, k, o in ((1, .62, 0), (.84, .82, -.03), (.62, .98, -.07), (.36, 1.10, -.12)): cv2.polylines(img, [np.round((pts + np.array([o * w * .6, o * w])) * 16).astype(np.int32)], False, tuple(np.clip(c * k * lit, 0, 255)), max(1, int(w * f)), cv2.LINE_AA, 4)
        d = p1 - p0; L = np.hypot(*d); d /= L; nrm = np.array([-d[1], d[0]])
        for q in np.arange(-.05, 1.05, .085):                                                                 # the twist of the yarn, in three plies
            z = p0 * (1 - q) ** 2 + 2 * q * (1 - q) * mid + q * q * p1; a, b = z + nrm * w * .43 - d * w * .30, z - nrm * w * .43 + d * w * .30; cv2.line(img, tuple(np.round(a * 16).astype(int)), tuple(np.round(b * 16).astype(int)), tuple(c * (.66 if int(q * 100) % 3 else .60)), 1, cv2.LINE_AA, 4)
        for _ in range(9):                                                                                   # fluff
            z = pts[r.integers(len(pts))] + nrm * w * r.uniform(-.62, .62); a = r.uniform(0, 6.3); e = z + np.array([np.cos(a), np.sin(a)]) * r.uniform(.5, 1.4) * S; cv2.line(img, tuple(np.round(z * 16).astype(int)), tuple(np.round(e * 16).astype(int)), tuple(np.clip(c * r.uniform(.9, 1.35), 0, 255)), 1, cv2.LINE_AA, 4)
    for row in range(int(H / sh) + 2, -2, -1):
        for col in range(-1, int(W / sw) + 2):
            for side in (-1, 1): leg((col + .5) * sw, (row + .5) * sh, side)
    n = noise(H, W, 1.3, seed + 3); return img * (1 + .10 * n + .05 * noise(H, W, 60, seed + 4))[..., None], m


def shirt(W, H, S, hole, seed=17):
    """Plain weave with a wide check."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); x += 3 * noise(H, W, 90, seed); y += 3 * noise(H, W, 90, seed + 1); p = .34 * S; i, j = np.floor(x / p).astype(int), np.floor(y / p).astype(int); u, v = (x / p - i) * 2 - 1, (y / p - j) * 2 - 1; r = np.random.default_rng(seed)
    base, rust, navy = np.array([214, 232, 240], np.float32), np.array([58, 92, 190], np.float32), np.array([118, 84, 58], np.float32); N = 100                       # threads in one repeat
    def colours(k):
        c = np.repeat(base[None], N, 0); c[10:17] = rust; c[19:21] = rust; c[60:63] = navy; c[66:69] = navy; return c[k % N]
    over = (i + j) % 2 == 0; warp, weft = colours(i), colours(j); jw = r.normal(0, .035, i.max() + 9)[i][..., None]; jf = r.normal(0, .035, j.max() + 9)[j][..., None]
    a = warp * (1 + jw) * (.74 + .32 * np.sqrt(np.clip(1 - u * u, 0, 1)) - .12 * np.abs(v) ** 3)[..., None]; b = weft * (1 + jf) * (.70 + .32 * np.sqrt(np.clip(1 - v * v, 0, 1)) - .12 * np.abs(u) ** 3)[..., None]
    m = mask_of(hole, H, W); d = edt(m < .5) / S; fold = 1 + .05 * np.sin((x - .6 * y) / S / 11 + 2 * noise(H, W, 130, seed + 3)) - .16 * np.exp(-(d / .5) ** 2) + .05 * np.exp(-((d - 1.6) / .9) ** 2)
    return np.where(over[..., None], a, b) * fold[..., None], m


def tear(pts, width, seed, rough=.16):
    """A long opening along a line, pointed at both ends."""
    from scipy.interpolate import CubicSpline
    r = np.random.default_rng(seed); p = np.array(pts, float); t = np.linspace(0, 1, len(p)); f = CubicSpline(t, p); q = np.linspace(0, 1, 90); c = f(q); d = f(q, 1); d /= np.hypot(*d.T)[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1); w = width / 2 * np.sin(np.pi * q ** .85) ** .62
    side = lambda s, z: c + n * (s * w * (1 + rough * np.random.default_rng(z).normal(0, 1, len(q)).cumsum() / 6 + rough * np.random.default_rng(z + 1).normal(0, .5, len(q))))[:, None]
    return np.concatenate([side(1, seed), side(-1, seed + 9)[::-1]])


if __name__ == '__main__':
    what, out = sys.argv[1], sys.argv[2]; S = 12.0; W, H = 1600, 1120
    if what == 'jeans':
        hole = [blob(800, 560, 15.5 * S, 11.5 * S, .11, 21, turn=-.12)]; img, m, d, ins = jeans(W, H, S, hole); img = under(img, paper(H, W, 5), m, S); img = bridges(img, hole, S, 4, m, (226, 233, 236), .62, .36, .86, .8); img = fray(img, hole, S, 8, [(228, 234, 238), (228, 234, 238), (150, 116, 84)], 1.5, 1.7, .22, m)
    if what == 'tee':
        hole = [blob(x, y, a * S, b * S, .09, s, turn=s) for x, y, a, b, s in ((440, 270, 2.6, 2.2, 1), (700, 385, 3.4, 2.7, 2), (890, 230, 2.0, 1.7, 3), (1110, 330, 3.0, 2.6, 4), (975, 540, 2.3, 2.0, 5), (1190, 650, 3.7, 3.0, 6), (610, 640, 2.1, 2.3, 7))]; img, m = tee(W, H, S, hole); img = under(img, paper(H, W, 6), m, S, .7); img = fray(img, hole, S, 3, [(64, 56, 52), (84, 74, 68)], .8, .8, .26, m)
    if what == 'jumper':
        hole = [blob(800, 560, 12.5 * S, 12 * S, .06, 33)]; img, m = jumper(W, H, S, hole); img = under(img, paper(H, W, 7), m, S, 2.0); r = np.random.default_rng(4); img = fray(img, hole, S, 12, [(70, 100, 50), (62, 90, 44)], .16, 3.2, 1.25, m); img = fray(img, hole, S, 13, [(84, 118, 64), (70, 100, 50)], 1.4, 1.5, .10, m)
    if what == 'shirt':
        hole = [tear([(430, 640), (610, 560), (800, 575), (990, 540), (1170, 430)], 6.4 * S, 5)]; img, m = shirt(W, H, S, hole); img = under(img, paper(H, W, 8, (62, 58, 66)), m, S, 1.0); img = fray(img, hole, S, 6, [(214, 230, 238), (200, 218, 228), (70, 104, 190)], 1.6, 1.4, .20, m)
    cv2.imwrite(out, grade(img.astype(np.float32), 9).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90]); print(out, W / S, 'x', H / S, 'mm')
    import json; json.dump({'s': S, 'w': W, 'h': H, 'holes': [np.round(p, 1).tolist() for p in hole]}, open(out.rsplit('.', 1)[0] + '.json', 'w'))
