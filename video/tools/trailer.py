"""VYRA — "Enter the Next Reality" · vertical cinema trailer (1080x1920, 24 fps).

Real footage (Mixkit free license, see README) cut like a theatrical teaser:
  I   THE SIGNAL   1.85:1 letterbox, cold open on a visor hit by a laser, VO
  II  PUT IT ON    the VYRA bust in a white void, push into the visor, light tunnel,
                   the bars open with the speed... silence... DROP
  III THE FIGHT    full frame, impact-synced cuts, speed ramps, optical-flow slow-mo
  IV  THE RACE     tach, night drive, red car chase, light tunnel
  V   CLIMAX       micro-cut burst, knockout in slow motion, tinnitus
  VI  TITLE        VYRA, then the end card (the website hero, alive)
  VII THE PITCH    "Need a website that hits like this?" -> Christopher Praise -> the real
                   website, recorded frame by frame, in a browser and a phone (showcase.py)

The video opens on ident.py: a 4.25 s "ta... DUM" logo for Christopher Praise, rendered on its
own (build/ident_v.mp4) and put in front of the teaser by master.sh. Times here start after it.

usage:
  python3 trailer.py ident                    -> build/ident_v.mp4 (the opening logo, picture only)
  python3 trailer.py stills 0.5,7.8,13.0      -> build/stills/t_<T>.jpg
  python3 trailer.py video [t0] [t1]          -> build/trailer_v.mp4 (picture only)
  python3 trailer.py cues                     -> build/cues.json (for score.py)
env: VYRA_CLIPS = folder with the Mixkit files (<id>.mp4), default build/clips
"""
import json
import math
import os
import subprocess
import sys

import cv2
import numpy as np

from cine import (Clip, Ramp, Look, Finisher, place, to_f, to_u8, chroma, flare, leak, motion_blur, zoom_blur,
                  text_layer, comp, screen, clamp, inv, smooth, ease_in, ease_out, ease_io, HERE)
import showcase as SC
import ident as ID

W, H, FPS = 1080, 1920, 24
DUR = SC.DUR
BAND = 584                      # 1.85:1 "flat" letterbox inside the vertical frame
BUILD = os.path.normpath(os.path.join(HERE, '..', 'build'))
CLIPS = os.environ.get('VYRA_CLIPS', os.path.join(BUILD, 'clips'))
BUST = os.path.join(HERE, 'assets', 'visor-bust.jpg')
INK = (20, 18, 24)
ORANGE = (255, 90, 31)

# ---------------------------------------------------------------- looks
NIGHT = Look(contrast=1.16, lift=0.02, sat=0.95, teal=0.07, warm=0.06)
NEON = Look(contrast=1.12, lift=0.03, sat=1.05, teal=0.05, warm=0.04)
FIGHT = Look(contrast=1.2, lift=0.018, sat=0.88, teal=0.08, warm=0.08, temp=0.02)
WARM = Look(contrast=1.12, lift=0.03, sat=0.9, teal=0.05, warm=0.08, temp=0.04)
CAR = Look(exposure=0.86, contrast=1.22, lift=0.02, sat=0.95, teal=0.09, warm=0.1, temp=0.03, gamma=1.12)
KO = Look(exposure=0.74, contrast=1.28, lift=0.02, sat=0.3, teal=0.12, warm=0.04, temp=-0.04, gamma=1.1)
WHITE = Look(contrast=1.04, lift=0.0, sat=1.02, teal=0.0, warm=0.0)
SMOKE = Look(exposure=0.55, contrast=1.3, lift=0.0, sat=0.0, teal=0.1, warm=0.05)


class Still:
    def __init__(self, path):
        self.img = cv2.imread(path)
        self.h, self.w = self.img.shape[:2]
        self.fps, self.n = FPS, 10 ** 6

    def at(self, t, mode=None, shutter=1):
        return self.img


_clips = {}


def clip(cid):
    if cid not in _clips:
        _clips[cid] = Still(BUST) if cid == 'bust' else Clip(os.path.join(CLIPS, f'{cid}.mp4'))
    return _clips[cid]


def release(keep):
    for k in list(_clips):
        if k not in keep:
            c = _clips.pop(k)
            if hasattr(c, 'cap'):
                c.cap.release()


def fr(x):  # snap to the frame grid
    return round(x * FPS) / FPS


# ---------------------------------------------------------------- the cut
class Shot:
    def __init__(self, cid, t0, t1, src, ramp=1.0, z=(1.0, 1.06), f=(0.5, 0.5), f1=None, rot=(0.0, 0.0), look=NIGHT,
                 interp='flow', ease=ease_io, band=True, zb=None, pre=None):
        self.cid, self.t0, self.t1, self.src = cid, fr(t0), fr(t1), src
        self.ramp = Ramp(ramp)
        self.z, self.f, self.f1, self.rot, self.look, self.interp, self.ease = z, f, f1 or f, rot, look, interp, ease
        self.band, self.zb, self.pre = band, zb, pre

    def render(self, t, vw, vh, punch=1.0, off=(0, 0)):
        u = inv(self.t0, self.t1, t)
        rt = t - self.t0
        sp = self.ramp.speed(rt)
        c = clip(self.cid)
        shutter = int(round(sp)) if sp >= 1.7 and self.interp != 'nearest' else 1
        mode = 'nearest' if 0.95 <= sp < 1.7 else self.interp
        img = c.at(self.src + self.ramp.src(rt), mode, shutter)
        if self.pre:
            img = self.pre(img, t, u)
        e = self.ease(u)
        z = (self.z(u) if callable(self.z) else self.z[0] + (self.z[1] - self.z[0]) * e) * punch
        fx = self.f[0] + (self.f1[0] - self.f[0]) * e
        fy = self.f[1] + (self.f1[1] - self.f[1]) * e
        rot = self.rot[0] + (self.rot[1] - self.rot[0]) * e
        out = place(img, vw, vh, z, (fx, fy), rot, off, cv2.INTER_CUBIC if z * max(vw / c.w, vh / c.h) > 1.3 else cv2.INTER_LINEAR)
        out = self.look(to_f(out))
        if self.zb:
            a = self.zb(u)
            if a > 0.004:
                out = zoom_blur(out, vw / 2, vh / 2, a, 7)
        return out


def bust_glow(img, t, u):
    """the visor heats up as we push in."""
    k = ease_in(inv(9.05, 9.85, t), 2)
    if k <= 0:
        return img
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h // 4, 0:w // 4].astype(np.float32)
    cx, cy = 0.33 * w / 4, 0.29 * h / 4
    g = np.exp(-(((xx - cx) / (0.17 * w / 4)) ** 2 + ((yy - cy) / (0.06 * h / 4)) ** 2))
    g = cv2.resize(g, (w, h))[..., None] * k
    f = img.astype(np.float32) / 255
    f = screen(f, g * np.float32([0.25, 0.55, 1.0]) * 0.9)
    return to_u8(f)


def bust_late(img, t, u):
    """end card: a soft glint passes over the visor."""
    k = math.exp(-((t - 35.1) / 0.18) ** 2)
    if k < 0.01:
        return img
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h // 4, 0:w // 4].astype(np.float32)
    cx, cy = 0.33 * w / 4, 0.29 * h / 4
    g = np.exp(-(((xx - cx) / (0.15 * w / 4)) ** 2 + ((yy - cy) / (0.05 * h / 4)) ** 2))
    g = cv2.resize(g, (w, h))[..., None] * k
    return to_u8(screen(img.astype(np.float32) / 255, g * np.float32([0.3, 0.6, 1.0]) * 0.7))


SHOTS = [
    # ---- I. THE SIGNAL (letterbox) — cold open on the laser hitting the visor
    Shot('50458', 0.00, 2.75, 3.85, ramp=0.85, z=(1.12, 1.24), f=(0.5, 0.3), f1=(0.5, 0.34), look=NEON),
    Shot('51192', 2.75, 4.15, 1.35, ramp=0.9, z=(1.18, 1.26), f=(0.47, 0.3), look=Look(contrast=1.15, lift=0.03, sat=0.9, teal=0.07, warm=0.05)),
    Shot('40453', 4.15, 5.25, 10.55, ramp=0.9, z=(1.12, 1.22), f=(0.36, 0.42), look=WARM),
    Shot('64', 5.25, 6.05, 1.25, ramp=[(0, 1.2), (0.8, 2.0)], z=(1.5, 1.7), f=(0.41, 0.44), look=NIGHT, ease=ease_in),
    Shot('40966', 6.05, 6.95, 2.15, ramp=1.0, z=(1.12, 1.18), f=(0.5, 0.42), look=FIGHT),
    # ---- II. PUT IT ON — the bust in a white void, then into the visor
    Shot('bust', 7.25, 9.65, 0, z=lambda u: 1.0 + 0.55 * ease_in(u, 2.2), f=(0.4, 0.33), f1=(0.33, 0.3), look=WHITE, ease=ease_io, pre=bust_glow),
    Shot('50461', 9.65, 10.85, 2.45, ramp=0.8, z=lambda u: 1.05 * math.exp(1.25 * ease_in(u, 2.4)), f=(0.47, 0.115), look=NEON,
         zb=lambda u: 0.25 * ease_in(inv(0.45, 1, u), 2)),
    Shot('50990', 10.85, 12.35, 7.75, ramp=[(0, 1.6), (1.5, 2.6)], z=(1.25, 1.1), f=(0.5, 0.5), look=NIGHT, interp='blend',
         zb=lambda u: 0.22 * (1 - ease_out(u * 3, 2)) + 0.12 * ease_in(u, 3)),
    # ---- III. THE FIGHT (full frame) — the drop lands on the punch
    Shot('40974', 12.55, 14.35, 5.38, ramp=[(0, 1.0), (0.07, 0.22), (0.62, 0.22), (0.95, 1.0)], z=(1.06, 1.12), f=(0.5, 0.42), look=FIGHT, band=False),
    Shot('40970', 14.35, 15.25, 0.58, ramp=1.0, z=(1.08, 1.12), f=(0.5, 0.36), look=FIGHT, band=False),
    Shot('40276', 15.25, 16.30, 1.5, ramp=1.8, z=(1.04, 1.1), f=(0.5, 0.33), look=FIGHT, band=False),
    Shot('40966', 16.30, 17.45, 6.2, ramp=[(0, 1.8), (0.7, 1.8), (1.15, 0.45)], z=(1.02, 1.08), f=(0.56, 0.45), look=FIGHT, band=False),
    Shot('40974', 17.45, 18.30, 6.88, ramp=1.0, z=(1.08, 1.2), f=(0.5, 0.45), look=FIGHT, band=False, ease=ease_in),
    # ---- IV. THE RACE
    Shot('64', 19.15, 20.05, 2.0, ramp=[(0, 1.6), (0.9, 2.4)], z=(1.0, 1.1), f=(0.41, 0.45), look=NIGHT, band=False),
    Shot('42038', 20.05, 21.25, 1.7, ramp=1.8, z=(1.0, 1.08), f=(0.5, 0.5), look=NIGHT, band=False, interp='blend'),
    Shot('52427', 21.25, 22.75, 0.0, ramp=1.0, z=(1.3, 1.42), f=(0.13, 0.52), f1=(0.25, 0.5), look=CAR, band=False),
    Shot('50990', 22.75, 23.70, 8.05, ramp=2.4, z=(1.05, 1.25), f=(0.5, 0.5), look=NIGHT, band=False, interp='blend',
         zb=lambda u: 0.06 + 0.2 * ease_in(u, 2)),
    # ---- V. KNOCKOUT
    Shot('40992', 25.95, 28.80, 2.45, ramp=0.8, z=(1.06, 1.2), f=(0.42, 0.44), f1=(0.39, 0.5), look=KO, band=False),
    # ---- VI. END CARD (bust, full frame) — handled in end_card()
]

# micro-cut burst 24.45 - 25.95: (clip, src, focus, look)
BURST = [('40974', 5.42, (0.5, 0.42), FIGHT), ('50990', 8.3, (0.5, 0.5), NIGHT), ('50458', 4.45, (0.5, 0.3), NEON),
         ('40970', 0.95, (0.5, 0.36), FIGHT), ('52427', 0.4, (0.13, 0.5), CAR), ('40276', 2.2, (0.5, 0.33), FIGHT),
         ('50461', 2.6, (0.47, 0.2), NEON), ('40966', 7.4, (0.56, 0.45), FIGHT), ('40974', 6.15, (0.5, 0.4), FIGHT)]
BURST_T0, BURST_T1 = 24.45, 25.95

# impacts: (time, strength) — drive shake / punch-zoom / chroma / flash, and the score
HITS = [(0.80, 0.45), (12.55, 1.2), (14.30, 0.7), (14.62, 0.8), (14.98, 0.6), (15.55, 0.7), (15.98, 0.6),
        (16.78, 0.8), (17.40, 0.5), (18.15, 1.0), (19.15, 0.6), (21.25, 0.5), (22.75, 0.6), (25.95, 1.15)]
HITS += [(fr(BURST_T0 + i * (BURST_T1 - BURST_T0) / len(BURST)), 0.45 + 0.05 * i) for i in range(len(BURST))]
HITS.sort()

CARDS = [  # title cards on black: (text, t0, t1)
    ('ANY WORLD.', 18.30, 19.15),
    ('ANY SPEED.', 23.70, 24.45),
]
SUBS = [  # subtitles under the picture: (text, t0, t1)
    ('Every world you’ve ever known…', 0.55, 2.75),
    ('…has limits.', 2.85, 4.10),
    ('We build the ones that don’t.', 4.40, 6.40),
    ('Put it on.', 7.70, 9.05),
    ('Step inside.', 9.95, 11.30),
    ('Feel\u2026 everything.', 26.55, 28.55),
]
VO = [('v1', 0.55), ('v2', 2.85), ('v3', 4.40), ('n3', 7.70), ('n7', 9.95), ('v9', 26.55), ('n5a', 29.75), ('v8', 31.05),
      ('w1', SC.Q_LINES[0][1]), ('w2', SC.NAME_ON['we']), ('w3', SC.CTA_T), ('w4', SC.STING_VO)]
BLACK = [(6.95, 7.25), (12.35, 12.55), (28.80, 29.20)]
DROP = 12.55
TITLE_T0, END_T0 = 29.20, 33.40


def band_h(t):
    if t < 11.4:
        return BAND
    if t < 12.35:
        return int(BAND + (H * 0.42 - BAND) * ease_in(inv(11.4, 12.35, t), 3))
    return H


# ---------------------------------------------------------------- frame
FIN = Finisher(W, H)
SMOKE_CLIP = '50950'


def impact(t):
    """sum of decaying impact envelopes -> shake offset, punch zoom, chroma px, flash"""
    sx = sy = 0.0
    pz, ch, fl = 1.0, 0.0, 0.0
    for th, s in HITS:
        d = t - th
        if d < -0.01 or d > 0.6:
            continue
        d = max(d, 0)
        e = math.exp(-d / 0.11)
        sx += math.sin(d * 71 + th * 13) * 22 * s * e
        sy += math.cos(d * 59 + th * 7) * 16 * s * e
        pz += 0.045 * s * math.exp(-d / 0.16)
        ch += 9 * s * math.exp(-d / 0.09)
        fl += 0.38 * s * math.exp(-d / 0.05) if s >= 0.6 else 0.0
    return (sx, sy), pz, ch, min(fl, 1.0)


def shot_at(t):
    for s in SHOTS:
        if s.t0 <= t < s.t1:
            return s
    return None


def title_card(f, t, text, t0, t1):
    u_in = ease_out(inv(t0, t0 + 0.32, t), 3)
    u_out = inv(t1 - 0.16, t1, t)
    track = 0.16 + 0.1 * inv(t0, t1, t)
    blur = 6 * (1 - u_in)
    L = text_layer(text, 'Cinzel-600.ttf', 84, tracking=track, glow=10, glow_color=(255, 150, 90), blur=round(blur * 2) / 2)
    comp(f, L, W / 2, H * 0.47, opacity=u_in * (1 - u_out), scale=1.0 + 0.04 * (1 - u_in))
    # thin rule under the card
    rl = int(220 * ease_out(inv(t0 + 0.1, t0 + 0.6, t), 3))
    if rl > 2:
        y = int(H * 0.47 + 78)
        f[y:y + 2, W // 2 - rl // 2:W // 2 + rl // 2] += 0.55 * (1 - u_out)
    return f


def subtitle(f, t, y):
    for text, t0, t1 in SUBS:
        if t0 <= t < t1:
            a = inv(t0, t0 + 0.18, t) * (1 - inv(t1 - 0.2, t1, t))
            sh = text_layer(text, 'Inter-Medium.otf', 40, tracking=0.01, fill=(0, 0, 0), blur=6)
            comp(f, sh, W / 2, y + 3, opacity=a * (0.7 if y < H * 0.7 else 1.0))
            if y >= H * 0.7:
                comp(f, sh, W / 2, y + 3, opacity=a * 0.8)
            L = text_layer(text, 'Inter-Medium.otf', 40, tracking=0.01, fill=(242, 240, 236))
            comp(f, L, W / 2, y, opacity=a * 0.95)
    return f


def title(f, t):
    """VI. VYRA — on smoke, with an anamorphic streak and a light sweep across the letters."""
    sm = clip(SMOKE_CLIP)
    bg = place(sm.at(4.0 + (t - TITLE_T0) * 0.6, 'blend'), W, H, 1.15, (0.5, 0.5))
    bg = SMOKE(to_f(bg)) * np.float32([1.0, 0.85, 0.75]) * 0.55 * inv(TITLE_T0, TITLE_T0 + 1.2, t)
    f[:] = bg
    k = inv(TITLE_T0 + 0.05, TITLE_T0 + 1.35, t)
    e = ease_out(k, 3)
    out = inv(END_T0 - 0.5, END_T0, t)
    track = 0.5 - 0.18 * e
    L = text_layer('VYRA', 'Cinzel-700.ttf', 180, tracking=track, glow=14, glow_color=(255, 140, 70), blur=round(10 * (1 - e)) / 1)
    cx, cy = W / 2, H * 0.455
    comp(f, L, cx, cy, opacity=e * (1 - out), scale=1.06 - 0.06 * e)
    # light sweep: a bright diagonal band masked by the letters
    sw = inv(TITLE_T0 + 0.9, TITLE_T0 + 2.2, t)
    if 0 < sw < 1:
        Lc = text_layer('VYRA', 'Cinzel-700.ttf', 180, tracking=track)
        h, w = Lc.shape[:2]
        xx = np.arange(w, dtype=np.float32)[None, :] + np.arange(h, dtype=np.float32)[:, None] * 0.35
        pos = -0.2 * w + sw * 1.6 * w
        band = np.exp(-((xx - pos) / (w * 0.06)) ** 2)[..., None]
        S = np.dstack([Lc[..., :3] * band * 1.3 * np.float32([0.85, 0.95, 1.0]), Lc[..., 3:4] * band])
        comp(f, S, cx, cy, opacity=1 - out, mode='add')
    # streak
    st = math.exp(-((t - (TITLE_T0 + 0.35)) / 0.35) ** 2) + 0.35 * math.exp(-((t - (TITLE_T0 + 1.6)) / 0.9) ** 2)
    if st > 0.01:
        f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, W * (0.3 + 0.4 * inv(TITLE_T0, TITLE_T0 + 2.5, t)), cy, st * 0.9,
                                                   color=(1.0, 0.7, 0.4), length=1.5, thick=1.4), 0, 1))
    # tagline + rule
    k2 = ease_out(inv(TITLE_T0 + 1.6, TITLE_T0 + 2.4, t), 3)
    rl = int(360 * ease_out(inv(TITLE_T0 + 1.3, TITLE_T0 + 2.2, t), 3))
    if rl > 2:
        y = int(cy + 150)
        f[y:y + 2, W // 2 - rl // 2:W // 2 + rl // 2] += 0.6 * (1 - out)
    T2 = text_layer('ENTER THE NEXT REALITY', 'Cinzel-400.ttf', 38, tracking=0.34, fill=(236, 230, 222))
    comp(f, T2, W / 2, cy + 215 + 14 * (1 - k2), opacity=k2 * 0.9 * (1 - out))
    T3 = text_layer('A CREATIVE DIGITAL STUDIO', 'Inter-Medium.otf', 24, tracking=0.42, fill=(255, 140, 80))
    comp(f, T3, W / 2, cy - 175, opacity=ease_out(inv(TITLE_T0 + 2.0, TITLE_T0 + 2.8, t), 3) * 0.85 * (1 - out))
    return f


def end_card(f, t):
    """the website hero, alive: bust in its white void, wordmark and CTA above."""
    c = clip('bust')
    bgc = np.float32([244, 244, 245]) / 255  # BGR of the figure's paper
    f[:] = bgc
    u = inv(END_T0, END_T0 + 4.6, t)
    fw = int(W * 1.3)
    img = bust_late(c.img, t, u)
    s = fw / c.w
    fh = int(c.h * s)
    z = 1.0 + 0.05 * ease_out(u, 2)
    fig = cv2.resize(img, (int(fw * z), int(fh * z)), interpolation=cv2.INTER_AREA)
    fig = to_f(fig)
    hgt, wid = fig.shape[:2]
    x0 = int(W / 2 - 0.415 * wid)
    y0 = H - hgt + 30
    # feather the top/left edges into the paper
    ramp_y = np.clip(np.arange(hgt, dtype=np.float32) / 80, 0, 1)[:, None, None]
    fig = fig * ramp_y + bgc * (1 - ramp_y)
    xs0, xs1 = max(0, -x0), min(wid, W - x0)
    rows = min(hgt, H - y0)
    f[y0:y0 + rows, x0 + xs0:x0 + xs1] = fig[:rows, xs0:xs1]
    # stagger in the type
    def ink(text, fname, size, y, t0, tracking, fill=INK, rise=24):
        k = ease_out(inv(END_T0 + t0, END_T0 + t0 + 0.7, t), 3)
        L = text_layer(text, fname, size, tracking=tracking, fill=fill)
        comp(f, L, W / 2, y + rise * (1 - k), opacity=k)
    ink('VYRA', 'Cinzel-700.ttf', 150, 330, 0.15, 0.3)
    ink('WE BUILD BRANDS BEYOND REALITY', 'Inter-SemiBold.otf', 28, 448, 0.35, 0.2, fill=(90, 86, 96))
    # CTA pill
    k = ease_out(inv(END_T0 + 0.6, END_T0 + 1.3, t), 3)
    if k > 0:
        pw, ph, py = 660, 96, int(570 + 20 * (1 - k))
        pill = np.zeros((ph, pw, 4), np.float32)
        m = np.zeros((ph, pw), np.uint8)
        cv2.rectangle(m, (ph // 2, 0), (pw - ph // 2, ph - 1), 255, -1)
        cv2.circle(m, (ph // 2, ph // 2), ph // 2, 255, -1, cv2.LINE_AA)
        cv2.circle(m, (pw - ph // 2, ph // 2), ph // 2, 255, -1, cv2.LINE_AA)
        a = m.astype(np.float32)[..., None] / 255
        pill[..., :3] = a * (np.float32(ORANGE[::-1]) / 255)
        pill[..., 3:] = a
        comp(f, pill, W / 2, py, opacity=k)
        L = text_layer('BOOK A DEMO  →  VYRA.STUDIO', 'Inter-SemiBold.otf', 28, tracking=0.06)
        comp(f, L, W / 2, py, opacity=k)
    return f


def frame(t, fidx):
    f = np.zeros((H, W, 3), np.float32)
    (sx, sy), pz, ch, fl = impact(t)
    in_black = any(a <= t < b for a, b in BLACK)
    vh = band_h(t)
    vy = (H - vh) // 2
    s = shot_at(t)
    if t >= SC.PIVOT:
        SC.render(f, t, end_card)
        grain, vig = (0.02, 0.7) if t >= SC.STING_T0 else (0.014, 0.0) if t >= SC.FINAL_T0 else (0.024, 0.55)
        return np.clip(FIN.grain_vig(np.clip(f, 0, 1), fidx, grain, vig=vig), 0, 1)
    if t >= END_T0:
        end_card(f, t)
        # bloom-to-white entrance
        w = 1 - inv(END_T0, END_T0 + 0.45, t)
        if w > 0:
            f[:] = f * (1 - w) + w
    elif t >= TITLE_T0:
        title(f, t)
    elif BURST_T0 <= t < BURST_T1:
        i = min(len(BURST) - 1, int((t - BURST_T0) / ((BURST_T1 - BURST_T0) / len(BURST))))
        cid, src, foc, look = BURST[i]
        cl = clip(cid)
        img = cl.at(src + (t - BURST_T0 - i * (BURST_T1 - BURST_T0) / len(BURST)), 'nearest')
        f[:] = look(to_f(place(img, W, H, 1.14 * pz, foc, 0, (sx, sy))))
    elif any(a <= t < b for _, a, b in CARDS):
        for text, a, b in CARDS:
            if a <= t < b:
                title_card(f, t, text, a, b)
    elif s is not None and not in_black:
        band = s.band
        if band:
            view = s.render(t, W, vh, pz, (sx * 0.4, sy * 0.4))
            f[vy:vy + vh] = view
        else:
            f[:] = s.render(t, W, H, pz, (sx, sy))
        # shot-specific light
        if s.cid == '50458':
            a = math.exp(-((t - 0.8) / 0.22) ** 2) + 0.3 * math.exp(-((t - 0.8) / 0.9) ** 2)
            fl_l = flare(W, H, W * 0.52, vy + vh * 0.33, a * 0.9, color=(0.55, 0.75, 1.0), length=1.6)
            f[:] = screen(np.clip(f, 0, 1), np.clip(fl_l, 0, 1))
        if s.cid == 'bust':
            lk = leak(W, H, t, 0.22 * (1 - inv(7.25, 8.4, t)) + 0.0, 'warm', seed=4)
            f[vy:vy + vh] = screen(np.clip(f[vy:vy + vh], 0, 1), lk[vy:vy + vh])
            a = ease_in(inv(9.0, 9.65, t), 2)
            if a > 0:
                f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, W * 0.5, vy + vh * 0.48, a * 1.1, color=(1.0, 0.55, 0.25), length=1.2, thick=1.6), 0, 1))
        if s.cid == '50461':
            a = ease_in(inv(10.5, 10.85, t), 2)
            if a > 0:
                f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, W / 2, vy + vh * 0.5, a * 2.2, color=(0.6, 0.8, 1.0), length=2.0, thick=3.0) + a ** 2 * 0.85, 0, 1))
        if s.cid == '50990' and t < 12.4:
            a = 1 - ease_out(inv(10.85, 11.1, t), 2)
            if a > 0:
                f[:] = screen(np.clip(f, 0, 1), np.clip(flare(W, H, W / 2, vy + vh * 0.5, a * 2.2, color=(0.6, 0.8, 1.0), length=2.0, thick=3.0) + a ** 2 * 0.85, 0, 1))
        if s.cid == '40974' and s.t0 == fr(17.45):
            # glove into lens: whip out on the last frames
            w = inv(18.13, 18.30, t)
            if w > 0:
                f[:] = motion_blur(np.roll(f, int(-W * 0.9 * ease_in(w, 2)), axis=1), 160 * w, 0)
        if s.cid == '40992':
            a = inv(28.3, 28.8, t)
            if a > 0:
                f[:] *= 1 - ease_in(a, 2)
    # the drop flash and impact flashes
    if DROP <= t < DROP + 0.2:
        w = 1 - inv(DROP, DROP + 0.2, t)
        f[:] = f * (1 - w) + w
    elif fl > 0 and TITLE_T0 > t > 12.0:
        f[:] = f * (1 - fl * 0.6) + fl * 0.6 * np.float32([0.92, 0.96, 1.0])
    if ch > 0.3 and TITLE_T0 > t:
        f = chroma(f, ch)
    # finish
    grain = 0.03 if t < END_T0 else 0.018
    f = FIN.grain_vig(f, fidx, grain, vig=0.0 if t >= END_T0 else 1.0)
    banded = s is not None and s.band and t < DROP and vh < H and not in_black and t < BURST_T0
    if banded:
        f[:vy] = 0
        f[vy + vh:] = 0
    # type sits on top of the finish: subtitles under the picture, the studio credit in the top bar
    if t < TITLE_T0:
        subtitle(f, t, (vy + vh + 74) if (banded and vh < H * 0.6) else H * 0.74)
    if t < 2.9:
        k = inv(0.25, 0.9, t) * (1 - inv(2.4, 2.85, t))
        comp(f, text_layer('A  VYRA  STUDIO  PRODUCTION', 'Cinzel-400.ttf', 28, tracking=0.36, fill=(220, 214, 206)), W / 2, (H - BAND) / 2 - 120, opacity=k * 0.75)
    # fade in from black at the very start (2 frames) and out at the very end
    if t < 2 / FPS:
        f *= t * FPS / 2
    return np.clip(f, 0, 1)


# ---------------------------------------------------------------- cues for the score
def cues():
    cuts = sorted(set([s.t0 for s in SHOTS] + [a for _, a, _ in CARDS] + [TITLE_T0, END_T0, BURST_T0]))
    return {
        'dur': DUR, 'fps': FPS, 'drop': DROP, 'title': TITLE_T0, 'end': END_T0,
        'band_open': [11.4, 12.35], 'black': BLACK, 'burst': [BURST_T0, BURST_T1, len(BURST)],
        'hits': HITS, 'cuts': cuts, 'cards': [[a, b, x] for x, a, b in CARDS], 'vo': VO,
        'slowmo': [[12.58, 13.5], [17.2, 17.45]], 'ko': [25.95, 28.8],
        'race': [19.15, 23.7], 'fight': [12.55, 18.3], 'subs': SUBS, 'pitch': SC.cues(), 'ident': ID.cues(),
    }


def needed(t):
    s = shot_at(t)
    keep = {'bust', SMOKE_CLIP} if t < SC.PIVOT + 1 else set()
    if s:
        keep.add(s.cid)
    nxt = shot_at(t + 0.5)
    if nxt:
        keep.add(nxt.cid)
    if BURST_T0 - 0.5 <= t < BURST_T1:
        keep |= {b[0] for b in BURST}
    return keep


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'video'
    os.makedirs(BUILD, exist_ok=True)
    if mode == 'cues':
        with open(os.path.join(BUILD, 'cues.json'), 'w') as fh:
            json.dump(cues(), fh, indent=1)
        print('cues ->', os.path.join(BUILD, 'cues.json'))
        return
    if mode == 'stills':
        out = os.path.join(BUILD, 'stills')
        os.makedirs(out, exist_ok=True)
        for T in [float(x) for x in sys.argv[2].split(',')]:
            idx = int(round(T * FPS))
            img = to_u8(frame(idx / FPS, idx))
            cv2.imwrite(os.path.join(out, f't_{T:05.2f}.jpg'), img, [cv2.IMWRITE_JPEG_QUALITY, 90])
            release(needed(T))
        print('stills ->', out)
        return
    if mode == 'ident':
        render, t0, t1, path = ID.render, 0.0, ID.DUR, os.path.join(BUILD, 'ident_v.mp4')
    else:
        t0 = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
        t1 = float(sys.argv[3]) if len(sys.argv) > 3 else DUR
        path = os.path.join(BUILD, 'trailer_v.mp4' if (t0, t1) == (0.0, DUR) else f'trailer_v_{t0:.2f}_{t1:.2f}.mp4')
    ff = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS),
                           '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', path],
                          stdin=subprocess.PIPE)
    i0, i1 = int(round(t0 * FPS)), int(round(t1 * FPS))
    import time
    st = time.time()
    for idx in range(i0, i1):
        t = idx / FPS
        if mode == 'ident':
            img = FIN.grain_vig(render(t), idx, 0.02, vig=0.6)
        else:
            img = frame(t, idx)
        ff.stdin.write(to_u8(np.clip(img, 0, 1)).tobytes())
        if idx % 24 == 0 and mode != 'ident':
            release(needed(t))
            print(f'{t:6.2f}s  {(time.time() - st) / max(1, idx - i0 + 1):.2f}s/frame', flush=True)
    ff.stdin.close()
    ff.wait()
    print('video ->', path)


if __name__ == '__main__':
    main()
