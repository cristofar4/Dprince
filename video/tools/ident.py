"""The opening ident: a "ta... DUM" logo for Christopher Praise, before the VYRA teaser.

  0.40  "ta"   a slit of light, and ribbons of light start falling into place
  0.80  "DUM"  the last ribbon lands: the CP monogram locks, blooms, and its ring draws on
  1.45         CHRISTOPHER PRAISE
  2.55-3.85    the camera dives into the C's stroke and the letters open up into a wall of ribbons
  4.25         cut to the teaser's cold open

The mark is woven from vertical ribbons (one colour each, rounded like satin, with light running
along them). Everything is drawn procedurally in screen space, so the dive stays crisp at 60x.
The sound (score.py, section 0) is an original two-hit logo sting.
"""
import math

import cv2
import numpy as np

from cine import text_layer, screen, flare, motion_blur, zoom_blur, inv, clamp, ease_in, ease_out, ease_io
from showcase import tight, tight_x, reveal

W, H, FPS = 1080, 1920, 24
DUR = 4.25
TA, DUM, NAME_T, DIVE0, DIVE1 = 0.40, 0.80, 1.45, 2.55, 3.85
CX, CY = W / 2, 820
SW = 8                                   # ribbon width, in glyph pixels
BG = np.float32([7, 6, 8]) / 255

# the glyph: alpha only, tight, with a margin so remap samples zero outside it
_g = tight_x(tight(text_layer('CP', 'Cinzel-700.ttf', 400, tracking=0.02)))[..., 3]
A = np.pad(_g, 6).astype(np.float32)
GH, GW = A.shape
RING = 0.5 * math.hypot(GW, GH) + 26
# the dive target: the middle of the C's left stroke
_row = A[GH // 2] > 0.5
_x0 = int(np.argmax(_row))
_x1 = _x0 + int(np.argmax(~_row[_x0:]))
FOCUS = ((_x0 + _x1) / 2, GH / 2)

# ribbons: colour, brightness, the light that runs along them, and how each one falls in
_rng = np.random.default_rng(11)
NS = GW // SW + 2
_PAL = np.float32([  # RGB, the VYRA fire palette with a few cool accents
    (255, 90, 31), (255, 61, 31), (255, 122, 46), (255, 154, 60), (255, 196, 107), (200, 24, 30),
    (140, 14, 22), (255, 106, 40), (214, 36, 110), (61, 123, 255)])
_P = np.float32([.2, .14, .16, .12, .07, .1, .06, .07, .05, .03])
COL = _PAL[_rng.choice(len(_PAL), NS, p=_P / _P.sum())][:, ::-1] / 255        # BGR
BRI = _rng.uniform(0.7, 1.12, NS).astype(np.float32)
LAM = _rng.uniform(55, 150, NS).astype(np.float32)
PHI = _rng.uniform(0, 1, NS).astype(np.float32)
SPD = _rng.uniform(0.25, 0.9, NS).astype(np.float32) * _rng.choice([-1, 1], NS)
DLY = (_rng.uniform(0, 1, NS) ** 0.8 * (DUM - TA - 0.2)).astype(np.float32)
DIR = _rng.choice([-1.0, 1.0], NS).astype(np.float32)
FALL = _rng.uniform(700, 1200, NS).astype(np.float32)


def _drop(t):
    """per-ribbon vertical offset (glyph px) and how fast it is still moving."""
    e = np.clip((t - TA - DLY) / 0.2, 0, 1)
    k = 1 - (1 - e) ** 3
    return DIR * FALL * (1 - k), (e > 0) & (e < 1), e > 0


def camera(t):
    """zoom S about the focus point, and where the focus sits on screen."""
    d = inv(DIVE0, DIVE1, t)
    S = math.exp(math.log(60.0) * ease_in(d, 2.4))
    fx0, fy0 = CX - GW / 2 + FOCUS[0], CY - GH / 2 + FOCUS[1]
    m = ease_io(inv(DIVE0, DIVE0 + 0.9, t), 2)
    return S, fx0 + (W / 2 - fx0) * m, fy0 + (H * 0.47 - fy0) * m


def ribbons(t, ox=0.0, oy=0.0):
    """the woven mark in screen space -> (premultiplied BGR, alpha)."""
    S, px, py = camera(t)
    xs = np.arange(W, dtype=np.float32) - ox
    ys = np.arange(H, dtype=np.float32) - oy
    xw = FOCUS[0] + (xs - px) / S
    yw = FOCUS[1] + (ys - py) / S
    idx = np.clip(np.floor(xw / SW).astype(np.int32), 0, NS - 1)
    u = (xw / SW) % 1.0
    shade = 0.42 + 0.58 * np.sin(np.pi * u) + 0.28 * np.exp(-((u - 0.34) / 0.12) ** 2)    # rounded, with a sheen
    dy, moving, started = _drop(t)
    mx = np.broadcast_to(xw[None, :], (H, W))
    alpha = np.zeros((H, W), np.float32)
    n = 4 if moving.any() else 1
    for j in range(n):                                    # shutter: average the fall over half a frame
        dyj, _, _ = _drop(t - j * 0.5 / FPS / max(1, n - 1)) if n > 1 else (dy, None, None)
        my = (yw[:, None] - dyj[idx][None, :]).astype(np.float32)
        alpha += cv2.remap(A, np.ascontiguousarray(mx), my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    alpha /= n
    alpha *= started[idx][None, :]
    yy = yw[:, None] - dy[idx][None, :]
    run = 1.0 + 2.2 * ease_in(inv(DIVE0, DIVE1, t), 2)   # light rushes along the ribbons during the dive
    mod = 0.74 + 0.26 * np.sin(2 * np.pi * (yy / LAM[idx][None, :] + PHI[idx][None, :] + SPD[idx][None, :] * t * run))
    hot = 1.0 + 1.6 * moving[idx].astype(np.float32)        # falling ribbons burn hotter
    col = COL[idx] * (BRI[idx] * shade * hot)[:, None]   # (W, 3)
    rgb = col[None, :, :] * (mod * alpha)[..., None]
    return rgb.astype(np.float32), alpha, S


def render(t):
    f = np.empty((H, W, 3), np.float32)
    f[:] = BG
    if t >= DIVE1 + 0.28:
        f[:] = 0
        return f
    d = t - DUM
    sx = sy = 0.0
    if d >= 0:
        sx = math.sin(d * 66) * 12 * math.exp(-d / 0.09)
        sy = math.cos(d * 51) * 9 * math.exp(-d / 0.09)
    out = inv(DIVE0, DIVE0 + 0.3, t)                     # ring + name leave as the dive begins
    # bloom behind the mark
    if d >= 0:
        sw_, sh_ = W // 8, H // 8
        yy, xx = np.mgrid[0:sh_, 0:sw_].astype(np.float32)
        g = np.exp(-(((xx - CX / 8) ** 2 + (yy - CY / 8) ** 2) / (330 / 8) ** 2))[..., None]
        bloom = (0.2 + 0.65 * math.exp(-d / 0.25)) * g * np.float32([40, 100, 255]) / 255 * (1 - out)
        f += cv2.resize(bloom, (W, H), interpolation=cv2.INTER_CUBIC)
    # "ta": a slit of light where the C will stand
    if TA <= t < DUM + 0.12:
        k = inv(TA, DUM, t)
        a = (0.55 + 0.45 * ease_in(k, 2)) * (1 - inv(DUM, DUM + 0.12, t))
        fx = CX - GW / 2 + FOCUS[0]
        f[:] = screen(f, np.clip(flare(W, H, fx, CY, a * 0.7, color=(1.0, 0.62, 0.32), length=0.35 + 0.4 * k, thick=0.8), 0, 1))
    if t >= TA:
        rgb, al, S = ribbons(t, sx, sy)
        # glow: the ribbons light the air around them
        small = cv2.resize(rgb, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
        gl = cv2.GaussianBlur(small, (0, 0), 6 + 4 * (1 - out))
        gk = 0.55 + (0.8 * math.exp(-d / 0.3) if d >= 0 else 0.0)
        f[:] = f * (1 - al[..., None]) + rgb
        f[:] = screen(np.clip(f, 0, 1), np.clip(cv2.resize(gl, (W, H), interpolation=cv2.INTER_LINEAR) * gk, 0, 1))
        # a light sweep across the mark after the hit
        sw = inv(DUM + 0.15, DUM + 1.0, t)
        if 0 < sw < 1 and S < 1.5:
            xx = np.arange(W, dtype=np.float32)[None, :] + np.arange(H, dtype=np.float32)[:, None] * 0.35
            x0 = CX - GW / 2 - 300 + sw * (GW + 900)
            band = np.exp(-((xx - x0) / 60) ** 2)
            f += (band * al * 0.55)[..., None]
    # ring draws on at the hit, then is left behind by the dive
    rk = ease_io(inv(DUM, DUM + 0.7, t), 3)
    if rk > 0 and out < 1:
        S, px, py = camera(t)
        rcx = px + (GW / 2 - FOCUS[0]) * S + sx
        rcy = py + (GH / 2 - FOCUS[1]) * S + sy
        ring = np.zeros((H, W), np.float32)
        cv2.ellipse(ring, (int(rcx), int(rcy)), (int(RING * S), int(RING * S)), -90, 0, 360 * rk, 1.0,
                    max(2, int(3 * S)), cv2.LINE_AA)
        f += ring[..., None] * np.float32([60, 120, 255]) / 255 * 0.9 * (1 - out)
    # the name
    if t >= NAME_T and out < 1:
        ny = CY + RING + 112
        reveal(f, text_layer('CHRISTOPHER  PRAISE', 'Cinzel-600.ttf', 46, tracking=0.24, fill=(246, 240, 232)), W / 2, ny,
               inv(NAME_T, NAME_T + 0.55, t), out=out)
        rl = int(240 * ease_out(inv(NAME_T + 0.2, NAME_T + 0.8, t), 3) * (1 - out))
        if rl > 2:
            y = int(ny - 56)
            f[y:y + 2, int(W / 2 - rl / 2):int(W / 2 + rl / 2)] += np.float32([31, 90, 255]) / 255 * 0.9
    # the hit itself: anamorphic streak and a white kiss
    if d >= 0:
        st = math.exp(-(d / 0.22) ** 2) * 1.2 + 0.2 * math.exp(-(d / 1.2) ** 2) * (1 - out)
        if st > 0.01:
            f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, CX, CY, st, color=(1.0, 0.68, 0.4), length=1.8, thick=1.2), 0, 1))
        if d < 0.08:
            w = 0.07 * (1 - d / 0.08)
            f[:] = f * (1 - w) + w * np.float32([0.78, 0.9, 1.0])
    # the dive: speed, then the ribbons burn out to black
    dv = inv(DIVE0, DIVE1, t)
    if dv > 0:
        f[:] = zoom_blur(np.clip(f, 0, 1), W / 2, H * 0.47, 0.1 * math.sin(math.pi * min(1, dv * 1.6)), 6)
        f[:] = motion_blur(f, 0, 90 * ease_in(dv, 2))
        burn = inv(DIVE1 - 0.4, DIVE1 - 0.05, t)          # one last surge of light down the ribbons
        if burn > 0:
            f[:] = np.clip(f * (1 + 0.45 * math.sin(math.pi * burn)), 0, 1)
    fade = inv(DIVE1 - 0.12, DIVE1 + 0.24, t)
    if fade > 0:
        f *= (1 - ease_out(fade, 2))
    if t < 2 / FPS:
        f *= t * FPS / 2
    return np.clip(f, 0, 1)


def cues():
    return {'dur': DUR, 'ta': TA, 'dum': DUM, 'name': NAME_T, 'dive': [DIVE0, DIVE1]}
