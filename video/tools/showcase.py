"""The pitch that follows the VYRA trailer: the website itself, and how to get one built.

  PIVOT     35.90  the end card freezes: tape stop, glitch, to black
  QUESTION  36.25  NEED A WEBSITE / THAT HITS / LIKE THIS?  (each line lands on the VO)
  ANSWER    38.55  WE CAN / BUILD IT / FOR YOU. on smoke, each line on the VO
  SHOWCASE  41.00  the real site, recorded frame by frame (capture_site.mjs), in a floating
                   browser and a phone, cut on a 120 BPM grid:
                   entrance . island nav . the dive (bursting out to a full-frame K.O. on a
                   phone) . every section . mobile
  FINAL     55.00  a stereo-lens iris opens onto the cream end card: LET'S BUILD YOURS., CTA, devices
  STING     58.20  hard cut to black; "ta" (a point of light) ... "DUM" (the </> mark slams in),
                   then NEED A WEBSITE? / CONTACT / the phone number, each group landing as it is read

Everything here is drawn by trailer.frame() for t >= PIVOT.
"""
import math
import os
from collections import OrderedDict

import cv2
import numpy as np

from cine import (Clip, Look, text_layer, comp, screen, flare, motion_blur, zoom_blur, place, to_f, inv, clamp,
                  ease_in, ease_out, ease_io, chroma, HERE)

W, H, FPS = 1080, 1920, 24
SITE = os.path.normpath(os.path.join(HERE, '..', 'build', 'site'))
CLIPS = os.environ.get('VYRA_CLIPS', os.path.normpath(os.path.join(HERE, '..', 'build', 'clips')))

PIVOT, Q_T0, NAME_T0, D2, FINAL_T0, DUR = 35.90, 36.25, 38.55, 41.00, 55.00, 66.6
STING_T0, TA, DUM, STING_VO = 58.20, 58.45, 58.85, 59.50
PHONE_ON = [2.09, 3.31, 4.57]     # the VO reads the number in three groups
PHONE = '0903 696 1268'
S2_T0, S3_T0, S3B_T0, S4_T0, TOUR_T0, S5_T0 = 44.0, 46.0, 48.5, 50.0, 50.6, 52.5
KO_T = 49.0                                    # the K.O. lands on the downbeat
Q_LINES = [('NEED A WEBSITE', 36.45, (246, 242, 236)), ('THAT HITS', 37.41, (255, 106, 40)), ('LIKE THIS?', 38.05, (246, 242, 236))]
NAME_ON = {'we': 38.70, 'build': 39.12, 'you': 39.42}   # word onsets of w2 "We can build it for you."
CTA_T = 56.60
LABELS = [  # (t0, t1, kicker, line 1, line 2)
    (41.30, 43.85, '01  ·  ENTRANCE', 'OPENS LIKE A', 'VR HEADSET'),
    (44.15, 45.85, '02  ·  NAVIGATION', 'A NAVBAR', 'NOBODY ELSE HAS'),
    (46.10, 47.45, '03  ·  IMMERSION', 'SCROLL INTO', 'THE GAME'),
    (50.15, 52.35, '04  ·  EVERY SECTION', 'DESIGNED', 'IN MOTION'),
    (52.70, 54.85, '05  ·  MOBILE', 'PIXEL PERFECT', 'ON EVERY PHONE'),
]
INK = (20, 18, 24)
ORANGE = (255, 90, 31)
CREAM = np.float32([238, 241, 243]) / 255      # BGR of the site's #f3f1ee
SMOKE = Look(exposure=0.55, contrast=1.3, lift=0.0, sat=0.0, teal=0.1, warm=0.05)


# ---------------------------------------------------------------- recorded site
class Seq:
    """a folder of captured frames (capture_site.mjs) addressed by capture time."""
    def __init__(self, name, fps):
        self.dir, self.fps = os.path.join(SITE, name), fps
        self.files = sorted(f for f in os.listdir(self.dir) if f.endswith('.jpg'))
        self.n = len(self.files)
        self.cache = OrderedDict()

    def get(self, i):
        i = int(clamp(i, 0, self.n - 1))
        if i not in self.cache:
            self.cache[i] = cv2.imread(os.path.join(self.dir, self.files[i])).astype(np.float32) / 255
            while len(self.cache) > 12:
                self.cache.popitem(last=False)
        self.cache.move_to_end(i)
        return self.cache[i]

    def at(self, ct, shutter=0.0):
        """frame at capture time ct; with a shutter (seconds of capture time), average across it."""
        x = ct * self.fps
        k = int(round(shutter * self.fps))
        if k >= 2:
            i0 = int(round(x - (k - 1) / 2))
            acc = self.get(i0).copy()
            for j in range(1, k):
                acc += self.get(i0 + j)
            return acc / k
        return self.get(int(round(x)))


_seqs = {}


def seq(name):
    if name not in _seqs:
        _seqs[name] = Seq(name, 48 if name in ('dive', 'services', 'tour') else 24)
    return _seqs[name]


def tmap(keys, t):
    """piecewise-linear edit time -> capture time; also returns the local speed."""
    for (a, ca), (b, cb) in zip(keys, keys[1:]):
        if t <= b or (b, cb) == keys[-1]:
            sp = (cb - ca) / (b - a)
            return ca + (min(t, b) - a) * sp, sp
    return keys[-1][1], 1.0


# ---------------------------------------------------------------- devices
_tpl = {}


def rounded(h, w, r):
    key = ('mask', h, w, r)
    if key not in _tpl:
        m = np.zeros((h, w), np.uint8)
        cv2.rectangle(m, (r, 0), (w - r - 1, h - 1), 255, -1)
        cv2.rectangle(m, (0, r), (w - 1, h - r - 1), 255, -1)
        for x, y in ((r, r), (w - r - 1, r), (r, h - r - 1), (w - r - 1, h - r - 1)):
            cv2.circle(m, (x, y), r, 255, -1, cv2.LINE_AA)
        a = m.astype(np.float32) / 255
        rim = np.clip(a - cv2.erode(a, np.ones((3, 3), np.uint8), iterations=1), 0, 1)
        _tpl[key] = (a, rim)
    return _tpl[key]


CH = 46  # browser chrome height (capture px)


def chrome(w):
    key = ('chrome', w)
    if key not in _tpl:
        c = np.zeros((CH, w, 3), np.float32)
        c[:] = np.float32([24, 20, 19]) / 255
        c[-1:] = np.float32([46, 42, 42]) / 255
        for i, col in enumerate([(87, 95, 255), (46, 188, 254), (64, 200, 40)]):
            cv2.circle(c, (26 + i * 22, CH // 2), 7, (np.float32(col) / 255).tolist(), -1, cv2.LINE_AA)
        pw = 380
        pill = np.zeros((CH, w), np.uint8)
        cv2.rectangle(pill, (w // 2 - pw // 2 + 14, 9), (w // 2 + pw // 2 - 14, CH - 10), 255, -1)
        cv2.circle(pill, (w // 2 - pw // 2 + 14, CH // 2 - 0), 13, 255, -1, cv2.LINE_AA)
        cv2.circle(pill, (w // 2 + pw // 2 - 14, CH // 2 - 0), 13, 255, -1, cv2.LINE_AA)
        p = pill.astype(np.float32)[..., None] / 255
        c = c * (1 - p) + np.float32([44, 37, 38]) / 255 * p
        comp(c, text_layer('vyra.studio', 'Inter-Medium.otf', 19, fill=(196, 192, 204)), w / 2 + 8, CH / 2 - 1)
        # a small padlock
        lx, ly = w // 2 - 62, CH // 2
        cv2.rectangle(c, (lx - 6, ly - 2), (lx + 6, ly + 7), (0.72, 0.7, 0.68), -1, cv2.LINE_AA)
        cv2.ellipse(c, (lx, ly - 2), (4, 5), 0, 180, 360, (0.72, 0.7, 0.68), 2, cv2.LINE_AA)
        _tpl[key] = c
    return _tpl[key]


def browser(content):
    """premultiplied BGRA browser window around a desktop capture."""
    h, w = content.shape[:2]
    rgb = np.empty((h + CH, w, 3), np.float32)
    rgb[:CH] = chrome(w)
    rgb[CH:] = content
    a, rim = rounded(h + CH, w, 22)
    rgb = rgb + rim[..., None] * 0.22
    return np.dstack([rgb * a[..., None], a])


SB = 96  # phone status bar (capture px)


def phone(content):
    """premultiplied BGRA phone around a mobile capture (DPR 2)."""
    sh, sw = content.shape[:2]
    scr = np.empty((sh + SB, sw, 3), np.float32)
    top = content[:8].mean((0, 1))
    scr[:SB] = top
    scr[SB:] = content
    light = float(top @ np.float32([0.114, 0.587, 0.299])) > 0.5
    ink = (16, 16, 20) if light else (245, 245, 247)
    comp(scr, text_layer('9:41', 'Inter-SemiBold.otf', 31, fill=ink), 96, SB / 2 + 6)
    bc = (np.float32(ink[::-1]) / 255).tolist()
    cv2.rectangle(scr, (sw - 112, SB // 2 - 6), (sw - 66, SB // 2 + 16), bc, 2, cv2.LINE_AA)
    cv2.rectangle(scr, (sw - 108, SB // 2 - 2), (sw - 76, SB // 2 + 12), bc, -1)
    cv2.rectangle(scr, (sw - 64, SB // 2 + 1), (sw - 61, SB // 2 + 9), bc, -1)
    for i in range(4):
        cv2.rectangle(scr, (sw - 190 + i * 11, SB // 2 + 14 - i * 5 - 4), (sw - 183 + i * 11, SB // 2 + 14), bc, -1)
    cv2.rectangle(scr, (sw // 2 - 92, 24), (sw // 2 + 92, 24 + 58), (0, 0, 0), -1)
    cv2.circle(scr, (sw // 2 - 92, 24 + 29), 29, (0, 0, 0), -1, cv2.LINE_AA)
    cv2.circle(scr, (sw // 2 + 92, 24 + 29), 29, (0, 0, 0), -1, cv2.LINE_AA)
    B = 26
    ph, pw = sh + SB + 2 * B, sw + 2 * B
    a, rim = rounded(ph, pw, 118)
    sa, _ = rounded(sh + SB, sw, 94)
    rgb = np.empty((ph, pw, 3), np.float32)
    rgb[:] = np.float32([14, 12, 12]) / 255
    rgb[B:B + sh + SB, B:B + sw] = scr * sa[..., None] + rgb[B:B + sh + SB, B:B + sw] * (1 - sa[..., None])
    rgb = rgb + rim[..., None] * 0.45
    return np.dstack([rgb * a[..., None], a])


def rot(rx, ry, rz):
    rx, ry, rz = (math.radians(v) for v in (rx, ry, rz))
    Rx = np.array([[1, 0, 0], [0, math.cos(rx), -math.sin(rx)], [0, math.sin(rx), math.cos(rx)]])
    Ry = np.array([[math.cos(ry), 0, math.sin(ry)], [0, 1, 0], [-math.sin(ry), 0, math.cos(ry)]])
    Rz = np.array([[math.cos(rz), -math.sin(rz), 0], [math.sin(rz), math.cos(rz), 0], [0, 0, 1]])
    return Rz @ Rx @ Ry


def place3d(dst, layer, at, s, focus=None, rx=0.0, ry=0.0, rz=0.0, F=2600.0, shadow=0.55, shadow_col=(0, 0, 0),
            opacity=1.0, glare=0.0, glare_pos=0.5):
    """perspective-place a premultiplied BGRA layer: its `focus` point (layer px) lands on `at`."""
    lh, lw = layer.shape[:2]
    focus = focus or (lw / 2, lh / 2)
    pre = 1.0
    if s < 0.92:
        pre = s
        layer = cv2.resize(layer, (max(2, round(lw * s)), max(2, round(lh * s))), interpolation=cv2.INTER_AREA)
    k = s / pre
    fx, fy = focus[0] * pre, focus[1] * pre
    h2, w2 = layer.shape[:2]
    src = np.float32([[0, 0], [w2, 0], [w2, h2], [0, h2]])
    R = rot(rx, ry, rz)
    dstp = []
    for x, y in src:
        P = R @ np.array([(x - fx) * k, (y - fy) * k, 0.0])
        z = F + P[2]
        dstp.append([at[0] + F * P[0] / z, at[1] + F * P[1] / z])
    dstp = np.float32(dstp)
    pad = 150 if shadow > 0 else 4
    x0 = int(max(0, math.floor(dstp[:, 0].min()) - pad)); x1 = int(min(W, math.ceil(dstp[:, 0].max()) + pad))
    y0 = int(max(0, math.floor(dstp[:, 1].min()) - pad)); y1 = int(min(H, math.ceil(dstp[:, 1].max()) + pad + 60))
    if x1 <= x0 or y1 <= y0:
        return None
    M = cv2.getPerspectiveTransform(src, dstp - np.float32([x0, y0]))
    warped = cv2.warpPerspective(layer, M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    A = warped[..., 3:4] * opacity
    region = dst[y0:y1, x0:x1]
    if shadow > 0:
        sm = cv2.resize(A[..., 0], None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
        sm = np.roll(sm, int(14 * s), axis=0)
        sm = cv2.GaussianBlur(sm, (0, 0), 9 * max(0.5, s))
        sm = cv2.resize(sm, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR)[..., None]
        sc = np.float32(shadow_col[::-1]) / 255
        region[:] = region * (1 - sm * shadow) + sc * sm * shadow
    region[:] = region * (1 - A) + warped[..., :3] * opacity
    if glare > 0:
        hh, ww = region.shape[:2]
        xx = np.arange(ww, dtype=np.float32)[None, :] + np.arange(hh, dtype=np.float32)[:, None] * 0.55
        pos = (glare_pos * 1.6 - 0.3) * (ww + hh * 0.55)
        band = np.exp(-((xx - pos) / (ww * 0.12)) ** 2)[..., None]
        region[:] = region + band * A * glare
    return (x0, y0, x1, y1)


# ---------------------------------------------------------------- type
def tight(L):
    rows = np.where(L[..., 3].max(1) > 0.02)[0]
    if len(rows) == 0:
        return L
    r0, r1 = max(0, rows[0] - 6), min(L.shape[0], rows[-1] + 8)
    return L[r0:r1]


def tight_x(L):
    cols = np.where(L[..., 3].max(0) > 0.02)[0]
    return L[:, max(0, cols[0] - 4):cols[-1] + 5] if len(cols) else L


def reveal(f, L, cx, cy, k, out=0.0, scale=1.0):
    """line-mask reveal: the text rises into its own box, and leaves upward."""
    if k <= 0 or out >= 1:
        return
    L = tight(L)
    h = L.shape[0]
    e, o = ease_out(clamp(k), 4), ease_in(clamp(out), 3)
    sh = int(round((1 - e) * h - o * h))
    canvas = np.zeros_like(L)
    if sh >= 0:
        canvas[sh:] = L[:h - sh]
    else:
        canvas[:h + sh] = L[-sh:]
    comp(f, canvas, cx, cy, opacity=clamp(e * 1.4) * (1 - o), scale=scale)


def label(f, t, t0, t1, kick, l1, l2, y=300):
    k = inv(t0, t0 + 0.45, t)
    out = inv(t1 - 0.25, t1, t)
    if k <= 0 or out >= 1:
        return
    reveal(f, text_layer(kick, 'Inter-SemiBold.otf', 26, tracking=0.32, fill=(255, 122, 60)), W / 2, y, k, out)
    reveal(f, text_layer(l1, 'LeagueGothic.ttf', 138, tracking=0.03, fill=(246, 242, 236)), W / 2, y + 112, inv(t0 + 0.06, t0 + 0.5, t), out)
    reveal(f, text_layer(l2, 'LeagueGothic.ttf', 138, tracking=0.03, fill=(246, 242, 236)), W / 2, y + 236, inv(t0 + 0.12, t0 + 0.56, t), out)


def stage(t):
    """the dark showroom behind the devices: two slow brand glows."""
    sw, sh = W // 8, H // 8
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    def glow(cx, cy, r):
        return np.exp(-(((xx - cx / 8) ** 2 + (yy - cy / 8) ** 2) / (r / 8) ** 2))[..., None]
    g1 = glow(200 + 60 * math.sin(t * 0.4), 1560 + 40 * math.cos(t * 0.3), 760)
    g2 = glow(900 + 50 * math.cos(t * 0.35), 360 + 70 * math.sin(t * 0.27), 820)
    g3 = glow(540, 1100, 900)
    base = np.float32([17, 12, 14]) / 255
    f = base + g1 * np.float32([31, 90, 255]) / 255 * 0.34 + g2 * np.float32([255, 70, 110]) / 255 * 0.2 + g3 * 0.03
    return cv2.resize(f, (W, H), interpolation=cv2.INTER_CUBIC)


def footer(f, t):
    """persistent contact line + progress during the showcase."""
    k = ease_out(inv(D2 + 0.4, D2 + 1.0, t), 3) * (1 - inv(FINAL_T0 - 0.2, FINAL_T0, t))
    if k <= 0:
        return
    sh = np.zeros((220, W, 3), np.float32)
    g = np.linspace(0, 1, 220, dtype=np.float32)[:, None, None] ** 1.5
    f[H - 220:] = f[H - 220:] * (1 - 0.55 * g * k) + sh * 0.55 * g * k
    L = text_layer(f'NEED A WEBSITE?  ·  {PHONE}', 'Inter-SemiBold.otf', 24, tracking=0.34, fill=(214, 208, 218))
    comp(f, L, W / 2 + 14, 1786, opacity=k)
    cv2.circle(f, (int(W / 2 - L.shape[1] / 2 + 6), 1786), 6, (np.float32([31, 90, 255]) / 255 * k + f[1786, 0] * (1 - k)).tolist(), -1, cv2.LINE_AA)
    x0, x1, y = 170, W - 170, 1836
    f[y:y + 3, x0:x1] = f[y:y + 3, x0:x1] * (1 - 0.18 * k) + 0.18 * k
    p = inv(D2, FINAL_T0, t)
    xe = int(x0 + (x1 - x0) * p)
    if xe > x0:
        f[y:y + 3, x0:xe] = f[y:y + 3, x0:xe] * (1 - k) + np.float32([31, 90, 255]) / 255 * k


# ---------------------------------------------------------------- segments
def pivot(f, t, end_card):
    """the end card freezes: tape stop, glitch, to black."""
    end_card(f, PIVOT - 1 / FPS)
    u = inv(PIVOT, Q_T0, t)
    g = f @ np.float32([0.114, 0.587, 0.299])
    f[:] = f * (1 - u) + g[..., None] * u
    f[:] = place(f, W, H, 1.0 + 0.05 * ease_in(u, 2), (0.5, 0.45), rot=math.radians(-1.2 * u))
    rs = np.random.default_rng(int(t * FPS))
    for _ in range(int(3 + 10 * u)):
        y0 = int(rs.integers(0, H - 40))
        hh = int(rs.integers(8, 70))
        f[y0:y0 + hh] = np.roll(f[y0:y0 + hh], int(rs.integers(-90, 90) * u), axis=1)
    f[:] = chroma(f, 6 + 22 * u)
    f *= 1 - ease_in(u, 1.6)
    return f


def question(f, t):
    f[:] = np.float32([12, 10, 11]) / 255
    sx = sy = 0.0
    for _, on, _ in Q_LINES:
        d = t - on
        if 0 <= d < 0.3:
            e = math.exp(-d / 0.07)
            sx += math.sin(d * 80) * 14 * e
            sy += math.cos(d * 63) * 10 * e
    for i, (txt, on, col) in enumerate(Q_LINES):
        k = inv(on, on + 0.12, t)
        if k <= 0:
            continue
        L = text_layer(txt, 'LeagueGothic.ttf', 186, tracking=0.02, fill=col)
        comp(f, L, W / 2 + sx, 790 + i * 180 + sy, opacity=ease_out(inv(on, on + 0.05, t), 2), scale=1.0 + 0.24 * (1 - ease_out(k, 3)))
    # a thin orange rule under THAT HITS
    rl = int(380 * ease_out(inv(37.5, 37.85, t), 3))
    if rl > 2:
        y = 790 + 180 + 92
        f[y:y + 4, W // 2 - rl // 2:W // 2 + rl // 2] = np.float32([31, 90, 255]) / 255
    return f


_smoke = None


def name_card(f, t):
    global _smoke
    if _smoke is None:
        _smoke = Clip(os.path.join(CLIPS, '50950.mp4'))
    bg = place(_smoke.at(9.0 + (t - NAME_T0) * 0.7, 'blend'), W, H, 1.2, (0.5, 0.55))
    bg = SMOKE(to_f(bg)) * np.float32([0.55, 0.75, 1.0]) * 0.6 * inv(NAME_T0, NAME_T0 + 0.5, t)
    f[:] = bg
    out = ease_in(inv(D2 - 0.3, D2, t), 2)
    zs = 1.0 + 0.35 * out
    cy = 900
    k1 = inv(NAME_ON['we'], NAME_ON['we'] + 0.9, t)
    e1 = ease_out(k1, 3)
    L1 = text_layer('WE CAN', 'Cinzel-700.ttf', 92, tracking=0.26 - 0.18 * e1, glow=10, glow_color=(255, 150, 90),
                    blur=round(8 * (1 - e1)))
    comp(f, L1, W / 2, cy, opacity=e1, scale=(1.04 - 0.04 * e1) * zs)
    k2 = inv(NAME_ON['build'], NAME_ON['build'] + 0.5, t)
    e2 = ease_out(k2, 4)
    L2 = text_layer('BUILD IT', 'Cinzel-700.ttf', 138, tracking=0.14, fill=(255, 128, 58), glow=16, glow_color=(255, 110, 40))
    comp(f, L2, W / 2, cy + 150 * zs, opacity=e2, scale=(1.25 - 0.25 * e2) * zs)
    # light sweep across BUILD IT
    sw = inv(NAME_ON['build'] + 0.32, NAME_ON['build'] + 1.22, t)
    if 0 < sw < 1:
        Lc = text_layer('BUILD IT', 'Cinzel-700.ttf', 138, tracking=0.14)
        h, w = Lc.shape[:2]
        xx = np.arange(w, dtype=np.float32)[None, :] + np.arange(h, dtype=np.float32)[:, None] * 0.35
        band = np.exp(-((xx - (-0.2 * w + sw * 1.6 * w)) / (w * 0.07)) ** 2)[..., None]
        comp(f, np.dstack([Lc[..., :3] * band * 1.2, Lc[..., 3:4] * band]), W / 2, cy + 150 * zs, scale=zs, mode='add')
    rl = int(330 * ease_out(inv(NAME_ON['you'] - 0.05, NAME_ON['you'] + 0.5, t), 3) * zs)
    if rl > 2:
        y = int(cy + 268 * zs)
        f[y:y + 2, W // 2 - rl // 2:W // 2 + rl // 2] += 0.6
    k3 = inv(NAME_ON['you'], NAME_ON['you'] + 0.5, t)
    reveal(f, text_layer('FOR YOU.', 'Inter-SemiBold.otf', 40, tracking=0.36, fill=(240, 234, 226)), W / 2, cy + 338 * zs, k3,
           scale=zs)
    st = math.exp(-((t - (NAME_ON['we'] + 0.15)) / 0.3) ** 2) + 0.8 * math.exp(-((t - (NAME_ON['build'] + 0.05)) / 0.22) ** 2)
    if st > 0.01:
        f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, W * (0.35 + 0.3 * inv(NAME_T0, 40.2, t)), cy + 60, st * 0.85,
                                                   color=(1.0, 0.66, 0.36), length=1.5, thick=1.3), 0, 1))
    if out > 0:
        f[:] = zoom_blur(f, W / 2, cy + 80, 0.12 * out, 6) * (1 - out) + out * 1.0
    return f


# ---------------------------------------------------------------- showcase
def lerp_pose(a, b, e):
    return {k: a[k] + (b[k] - a[k]) * e for k in a}


def win_pose(t):
    """browser pose through S1-S4 (screen x, y, scale, rx, ry, rz)."""
    P1a = dict(x=540, y=1150, s=0.80, rx=11, ry=-18, rz=-1.5)
    P1 = dict(x=540, y=1150, s=0.70, rx=5, ry=-7, rz=0)
    P1b = dict(x=540, y=1150, s=0.71, rx=4, ry=-2, rz=0)
    P2 = dict(x=540, y=1105, s=1.06, rx=2, ry=4, rz=0)
    P3a = dict(x=540, y=1150, s=0.72, rx=4, ry=9, rz=0)
    P3b = dict(x=540, y=980, s=2.05, rx=0, ry=0, rz=0)
    P4a = dict(x=540, y=1150, s=0.70, rx=5, ry=12, rz=0.5)
    P4b = dict(x=540, y=1150, s=0.70, rx=5, ry=-10, rz=-0.5)
    if t < S2_T0 - 0.15:
        e = ease_out(inv(D2, D2 + 0.9, t), 3)
        p = lerp_pose(P1a, P1, e)
        return lerp_pose(p, P1b, ease_io(inv(D2 + 0.9, S2_T0, t), 2) * 0.6)
    if t < S3_T0:
        return lerp_pose(lerp_pose(P1, P1b, 0.6), P2, ease_io(inv(S2_T0 - 0.15, S2_T0 + 0.3, t), 3))
    if t < S3B_T0:
        e = ease_out(inv(S3_T0, S3_T0 + 0.35, t), 3)
        p = lerp_pose(P2, P3a, e)
        return lerp_pose(p, P3b, ease_in(inv(S3_T0 + 0.9, S3B_T0, t), 2.6))
    return lerp_pose(P4a, P4b, ease_io(inv(S4_T0, S5_T0, t), 2))


def win_focus(t, lw, lh):
    """which point of the window the camera holds: the island for the nav, the lenses for the dive."""
    if S2_T0 - 0.15 <= t < S3_T0:
        e = ease_io(inv(S2_T0 - 0.15, S2_T0 + 0.3, t), 3)
        return (lw / 2 + 6 * e, lh / 2 + (300 - lh / 2) * e)
    if S3_T0 <= t < S3B_T0:
        e = ease_in(inv(S3_T0 + 0.9, S3B_T0, t), 2)
        return (lw / 2, lh / 2 + (CH / 2 + 30) * e)
    return (lw / 2, lh / 2)


def desktop_content(t):
    if t < S2_T0:
        ct, sp = tmap([(D2, 0.15), (D2 + 0.9, 2.6), (S2_T0, 4.7)], t)
        return seq('intro').at(ct)
    if t < S3_T0:
        ct, sp = tmap([(S2_T0, 0.2), (S3_T0, 4.4)], t)
        return seq('nav').at(ct)
    if t < S3B_T0:
        ct, sp = tmap([(S3_T0, 0.0), (S3B_T0, 3.36)], t)
        return seq('dive').at(ct, shutter=sp / 24)
    if t < TOUR_T0:
        ct, sp = tmap([(S4_T0, 0.15), (TOUR_T0, 1.55)], t)
        return seq('services').at(ct, shutter=sp / 24)
    ct, sp = tmap([(TOUR_T0, 0.0), (S5_T0, 3.1)], t)
    return seq('tour').at(ct, shutter=sp / 24)


def scroll_whip(img, t, cuts, dur=0.09, px=110):
    """a vertical smear across in-window cuts, as if the page was flicked."""
    for c in cuts:
        d = abs(t - c)
        if d < dur:
            return motion_blur(img, 0, px * (1 - d / dur))
    return img


def showcase(f, t):
    f[:] = stage(t)
    if S3B_T0 <= t < S4_T0:
        inside(f, t)
    else:
        if t < S5_T0 + 0.25:
            content = scroll_whip(desktop_content(t), t, [S3_T0, TOUR_T0])
            win = browser(content)
            p = win_pose(t)
            lh, lw = win.shape[:2]
            op = 1.0
            if t >= S5_T0 - 0.15:  # the window falls away as the phone rises
                e = ease_in(inv(S5_T0 - 0.15, S5_T0 + 0.25, t), 2)
                p = lerp_pose(p, dict(x=540, y=1500, s=0.5, rx=30, ry=p['ry'], rz=0), e)
                op = 1 - e
            off = 0
            if S4_T0 <= t < S4_T0 + 0.22:  # whip in from the right
                off = 1100 * (1 - ease_out(inv(S4_T0, S4_T0 + 0.22, t), 3))
            if op > 0.01:
                place3d(f, win, (p['x'] + off, p['y']), p['s'], win_focus(t, lw, lh), p['rx'], p['ry'], p['rz'],
                        shadow=0.65, opacity=op, glare=0.06, glare_pos=inv(D2, S5_T0, t))
            if off > 1:
                f[:] = motion_blur(f, 120 * off / 1100, 0)
        if t >= S5_T0 - 0.15:
            mobile(f, t)
    footer(f, t)
    for t0, t1, kick, l1, l2 in LABELS:
        if t0 - 0.05 <= t < t1:
            label(f, t, t0, t1, kick, l1, l2)
    # the drop
    if D2 <= t < D2 + 0.22:
        w = 1 - inv(D2, D2 + 0.22, t)
        f[:] = f * (1 - w) + w
    return f


_phone_cache = {}


def mobile(f, t):
    ct, sp = tmap([(S5_T0, 0.5), (FINAL_T0, 4.4)], t)
    ph = phone(seq('mobile').at(ct))
    e = ease_out(inv(S5_T0 - 0.15, S5_T0 + 0.45, t), 3)
    u = ease_io(inv(S5_T0, FINAL_T0, t), 2)
    y = 1150 + 1200 * (1 - e)
    place3d(f, ph, (540, y), 0.62, None, 5, 16 - 24 * u, -2 + 3 * u, shadow=0.7, glare=0.07, glare_pos=u)


def inside(f, t):
    """the dive bursts out of the browser: the game, full frame, on the phone recording."""
    ct, sp = tmap([(S3B_T0, 1.3), (S4_T0, 2.8)], t)
    img = seq('inside').at(ct)
    d = t - KO_T
    pz = 1.0 + (0.06 * math.exp(-d / 0.16) if d >= 0 else 0)
    sx = sy = 0.0
    if 0 <= d < 0.5:
        e = math.exp(-d / 0.1)
        sx, sy = math.sin(d * 70) * 26 * e, math.cos(d * 55) * 20 * e
    z = (1.0 + 0.06 * inv(S3B_T0, S4_T0, t)) * pz
    f[:] = place(img, W, H, z, (0.5, 0.36), 0, (sx, sy))
    if 0 <= d < 0.12:
        f[:] = f * (1 - 0.5 * (1 - d / 0.12)) + 0.5 * (1 - d / 0.12)
    if d >= 0:
        f[:] = chroma(f, 10 * math.exp(-d / 0.09) + 0.01)
    w = 1 - ease_out(inv(S3B_T0, S3B_T0 + 0.3, t), 2)   # the site's white-out carries over
    if w > 0:
        f[:] = f * (1 - w) + w
    g = np.linspace(0, 1, 360, dtype=np.float32)[:, None, None] ** 1.6
    f[H - 360:] *= 1 - 0.75 * g
    k = inv(S3B_T0 + 0.35, S3B_T0 + 0.8, t) * (1 - inv(S4_T0 - 0.2, S4_T0, t))
    reveal(f, text_layer('REAL VIDEO  ·  LIVE HUD  ·  IN THE BROWSER', 'Inter-SemiBold.otf', 26, tracking=0.3, fill=(255, 122, 60)),
           W / 2, 1690, k)
    ww = inv(S4_T0 - 0.14, S4_T0, t)   # whip out to the left
    if ww > 0:
        f[:] = motion_blur(np.roll(f, int(-W * 0.9 * ease_in(ww, 2)), axis=1), 150 * ww, 0)


# ---------------------------------------------------------------- final card
def final_scene(f, t):
    f[:] = CREAM
    sw, sh = W // 8, H // 8
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    g = np.exp(-(((xx - 980 / 8) ** 2 + (yy - 300 / 8) ** 2) / (700 / 8) ** 2))[..., None]
    g2 = np.exp(-(((xx - 120 / 8) ** 2 + (yy - 1700 / 8) ** 2) / (800 / 8) ** 2))[..., None]
    tint = (g * np.float32([150, 190, 255]) / 255 * 0.22 + g2 * np.float32([120, 170, 255]) / 255 * 0.2) - (g + g2) * 0.2 * CREAM
    f += cv2.resize(tint, (W, H), interpolation=cv2.INTER_CUBIC)
    a0 = FINAL_T0
    # type
    reveal(f, text_layer('WEB DESIGN  ·  DEVELOPMENT  ·  MOTION', 'Inter-SemiBold.otf', 24, tracking=0.32, fill=(232, 84, 28)), W / 2, 236,
           inv(a0 + 0.35, a0 + 0.8, t))
    reveal(f, text_layer('LET’S BUILD', 'Cinzel-700.ttf', 92, tracking=0.08, fill=INK), W / 2, 352, inv(a0 + 0.45, a0 + 1.0, t))
    reveal(f, text_layer('YOURS.', 'Cinzel-700.ttf', 150, tracking=0.16, fill=(240, 84, 26)), W / 2, 486, inv(a0 + 0.58, a0 + 1.15, t))
    reveal(f, text_layer('Websites people don’t just see.', 'Inter-Medium.otf', 36, fill=(92, 88, 98)), W / 2, 616, inv(a0 + 0.85, a0 + 1.3, t))
    reveal(f, text_layer('They step inside.', 'Inter-Medium.otf', 36, fill=(92, 88, 98)), W / 2, 664, inv(a0 + 0.92, a0 + 1.37, t))
    # CTA pill
    k = ease_out(inv(a0 + 1.1, a0 + 1.7, t), 3)
    if k > 0:
        d = t - CTA_T
        bump = 1.0 + (0.07 * math.sin(min(1, d / 0.32) * math.pi) * math.exp(-max(d, 0) / 0.5) if d >= 0 else 0)
        pw, ph = 700, 104
        m = np.zeros((ph, pw), np.uint8)
        cv2.rectangle(m, (ph // 2, 0), (pw - ph // 2, ph - 1), 255, -1)
        cv2.circle(m, (ph // 2, ph // 2), ph // 2, 255, -1, cv2.LINE_AA)
        cv2.circle(m, (pw - ph // 2, ph // 2), ph // 2, 255, -1, cv2.LINE_AA)
        a = m.astype(np.float32)[..., None] / 255
        pill = np.dstack([a * np.float32([31, 90, 255]) / 255, a])
        L = text_layer(f'CALL OR TEXT  ·  {PHONE}', 'Inter-SemiBold.otf', 30, tracking=0.06)
        hh, ww = L.shape[:2]
        y0, x0 = ph // 2 - hh // 2, pw // 2 - ww // 2
        ys0, xs0 = max(0, -y0), max(0, -x0)
        sub = L[ys0:ys0 + min(hh, ph - max(0, y0)), xs0:xs0 + min(ww, pw - max(0, x0))]
        reg = pill[max(0, y0):max(0, y0) + sub.shape[0], max(0, x0):max(0, x0) + sub.shape[1]]
        reg[..., :3] = reg[..., :3] * (1 - sub[..., 3:4]) + sub[..., :3]
        sg = inv(CTA_T + 0.5, CTA_T + 1.3, t)   # a glint runs across the button
        if 0 < sg < 1:
            xx2 = np.arange(pw, dtype=np.float32)[None, :] + np.arange(ph, dtype=np.float32)[:, None] * 0.5
            band = np.exp(-((xx2 - (-0.2 * pw + sg * 1.5 * pw)) / (pw * 0.07)) ** 2)[..., None]
            pill[..., :3] += band * a * 0.45
        sh_ = cv2.GaussianBlur(np.pad(a[..., 0], 60), (0, 0), 16)[..., None]
        comp(f, np.dstack([np.zeros_like(sh_).repeat(3, 2), sh_ * 0.35]), W / 2, 790 + 16 + 22 * (1 - k), opacity=k)
        comp(f, pill, W / 2, 790 + 22 * (1 - k), opacity=k, scale=bump)
    # devices rise in
    e = ease_out(inv(a0 + 0.2, a0 + 1.3, t), 3)
    lap = browser(seq('heroloop').at(clamp((t - a0) * 0.58, 0, 2.95)))
    place3d(f, lap, (470, 1330 + 700 * (1 - e)), 0.63, None, 6, -15, 0, shadow=0.32, shadow_col=(90, 50, 30),
            glare=0.05, glare_pos=inv(a0, DUR, t))
    e2 = ease_out(inv(a0 + 0.4, a0 + 1.5, t), 3)
    ph_ = phone(seq('mobile').at(0.3))
    place3d(f, ph_, (850, 1450 + 800 * (1 - e2)), 0.41, None, 4, -12, 2.5, shadow=0.4, shadow_col=(90, 50, 30),
            glare=0.06, glare_pos=inv(a0, DUR, t))
    return f


def final(f, t):
    final_scene(f, t)
    u = inv(FINAL_T0, FINAL_T0 + 0.6, t)   # stereo-lens iris from the showcase
    if u < 1:
        prev = np.zeros_like(f)
        showcase(prev, FINAL_T0 - 1 / FPS + 0 * t)
        r = 1500 * ease_io(u, 3)
        m = np.zeros((H, W), np.float32)
        for cx in (W / 2 - 150, W / 2 + 150):
            cv2.circle(m, (int(cx), int(H * 0.5)), int(r), 1.0, -1, cv2.LINE_AA)
        m = m[..., None]
        f[:] = f * m + prev * (1 - m)
    return f


def pill(text, pw, ph, size, font='Inter-SemiBold.otf', tracking=0.06, col=(31, 90, 255)):
    m = np.zeros((ph, pw), np.uint8)
    cv2.rectangle(m, (ph // 2, 0), (pw - ph // 2, ph - 1), 255, -1)
    cv2.circle(m, (ph // 2, ph // 2), ph // 2, 255, -1, cv2.LINE_AA)
    cv2.circle(m, (pw - ph // 2, ph // 2), ph // 2, 255, -1, cv2.LINE_AA)
    a = m.astype(np.float32)[..., None] / 255
    out = np.dstack([a * np.float32(col) / 255, a])
    if not text:
        return out, a
    L = tight(text_layer(text, font, size, tracking=tracking))
    hh, ww = L.shape[:2]
    y0, x0 = ph // 2 - hh // 2 + 2, pw // 2 - ww // 2
    reg = out[y0:y0 + hh, x0:x0 + ww]
    reg[..., :3] = reg[..., :3] * (1 - L[..., 3:4]) + L[..., :3]
    return out, a


def sting(f, t):
    """the end sting: ta ... DUM. The CP monogram, then the contact."""
    f[:] = np.float32([7, 6, 8]) / 255
    cx, cy = W / 2, 690
    # "ta": a point of light that swells toward the hit
    k = inv(TA, DUM, t)
    if TA <= t < DUM + 0.1:
        a = (0.5 + 0.5 * ease_in(k, 2)) * (1 - inv(DUM, DUM + 0.1, t)) * math.exp(-max(0, t - TA) * 0.4)
        f[:] = screen(f, np.clip(flare(W, H, cx, cy, a * 0.8, color=(1.0, 0.6, 0.3), length=0.5 + 0.5 * k, thick=1.0), 0, 1))
    d = t - DUM
    if d >= 0:
        e = ease_out(inv(DUM, DUM + 0.45, t), 4)
        sx = math.sin(d * 66) * 12 * math.exp(-d / 0.09)
        sy = math.cos(d * 51) * 9 * math.exp(-d / 0.09)
        # bloom behind the mark
        sw_, sh_ = W // 8, H // 8
        yy, xx = np.mgrid[0:sh_, 0:sw_].astype(np.float32)
        g = np.exp(-(((xx - cx / 8) ** 2 + (yy - cy / 8) ** 2) / (300 / 8) ** 2))[..., None]
        bloom = (0.22 + 0.6 * math.exp(-d / 0.25)) * g * np.float32([40, 100, 255]) / 255
        f += cv2.resize(bloom, (W, H), interpolation=cv2.INTER_CUBIC)
        # ring draws on
        rk = ease_io(inv(DUM, DUM + 0.7, t), 3)
        if rk > 0:
            ring = np.zeros((H, W), np.float32)
            cv2.ellipse(ring, (int(cx + sx), int(cy + sy)), (232, 232), -90, 0, 360 * rk, 1.0, 3, cv2.LINE_AA)
            f += ring[..., None] * np.float32([60, 120, 255]) / 255 * 0.9
        M = text_layer('</>', 'Inter-SemiBold.otf', 210, tracking=0.0, fill=(255, 132, 62), glow=18, glow_color=(255, 100, 30))
        comp(f, M, cx + sx, cy + sy - 15, opacity=clamp(e * 1.6), scale=1.0 + 0.55 * (1 - e))
        st = math.exp(-(d / 0.22) ** 2) * 1.2 + 0.25 * math.exp(-(d / 1.2) ** 2)
        f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, cx, cy, st, color=(1.0, 0.68, 0.4), length=1.8, thick=1.2), 0, 1))
        if d < 0.08:
            f[:] = f * (1 - 0.35 * (1 - d / 0.08)) + 0.35 * (1 - d / 0.08)
    reveal(f, text_layer('NEED A WEBSITE?', 'LeagueGothic.ttf', 156, tracking=0.03, fill=(246, 242, 236)), W / 2, 1090,
           inv(STING_VO + 0.02, STING_VO + 0.4, t))
    reveal(f, text_layer('CONTACT', 'Inter-SemiBold.otf', 36, tracking=0.5, fill=(255, 122, 60)), W / 2 + 9, 1222,
           inv(STING_VO + 0.96, STING_VO + 1.4, t))
    k = ease_out(inv(STING_VO + 1.85, STING_VO + 2.3, t), 3)
    if k > 0:
        pw, ph = 760, 140
        pl, a = pill('', pw, ph, 10)
        groups = [tight_x(tight(text_layer(g, 'Inter-SemiBold.otf', 70, tracking=0.08))) for g in PHONE.split()]
        gap = 34
        tw = sum(g.shape[1] for g in groups) + gap * (len(groups) - 1)
        x = pw / 2 - tw / 2
        for g, on in zip(groups, PHONE_ON):
            ge = ease_out(inv(STING_VO + on, STING_VO + on + 0.22, t), 3)
            gh, gw = g.shape[:2]
            if ge > 0:
                y0 = int(ph / 2 - gh / 2 + 3 + 18 * (1 - ge))
                x0 = int(round(x))
                ys0 = max(0, -y0)
                reg = pl[y0 + ys0:min(ph, y0 + gh), x0:x0 + gw]
                L = g[ys0:ys0 + reg.shape[0]] * ge
                reg[..., :3] = reg[..., :3] * (1 - L[..., 3:4]) + L[..., :3]
            x += gw + gap
        sg = inv(STING_VO + 6.1, STING_VO + 6.9, t)
        if 0 < sg < 1:
            xx2 = np.arange(pw, dtype=np.float32)[None, :] + np.arange(ph, dtype=np.float32)[:, None] * 0.5
            band = np.exp(-((xx2 - (-0.2 * pw + sg * 1.5 * pw)) / 50) ** 2)[..., None]
            pl[..., :3] += band * a * 0.45
        gl = cv2.GaussianBlur(np.pad(a[..., 0], 70), (0, 0), 22)[..., None]
        comp(f, np.dstack([gl * np.float32([31, 90, 255]) / 255 * 0.8, gl * 0.8]), W / 2, 1390, opacity=k)
        comp(f, pl, W / 2, 1390 + 26 * (1 - k), opacity=k, scale=1.0 + 0.08 * (1 - k))
    e = inv(DUR - 0.45, DUR, t)
    if e > 0:
        f *= 1 - ease_in(e, 2)
    return f


def render(f, t, end_card):
    if t >= STING_T0:
        return sting(f, t)
    if t >= FINAL_T0:
        return final(f, t)
    if t >= D2:
        return showcase(f, t)
    if t >= NAME_T0:
        return name_card(f, t)
    if t >= Q_T0:
        return question(f, t)
    return pivot(f, t, end_card)


def cues():
    return {
        'pivot': PIVOT, 'q_lines': [[x, on] for x, on, _ in Q_LINES], 'name': NAME_T0, 'name_on': NAME_ON, 'drop2': D2,
        'sections': [D2, S2_T0, S3_T0, S3B_T0, S4_T0, TOUR_T0, S5_T0, FINAL_T0], 'ko2': KO_T, 'final': FINAL_T0, 'cta': CTA_T,
        'nav_click': S2_T0 + (1.85 - 0.2) / 2.1, 'mobile_tap': S5_T0 + (2.75 - 0.5) / 1.56,
        'sting': STING_T0, 'ta': TA, 'dum': DUM, 'sting_vo': STING_VO, 'phone_on': [STING_VO + x for x in PHONE_ON],
    }
