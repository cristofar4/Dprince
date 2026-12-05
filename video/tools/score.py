"""VYRA trailer — sound design, score and voice-over mix.

Everything here is synthesized from scratch (no samples): sub booms, braams,
risers, whooshes, punch impacts locked to the fight choreography, heartbeat,
drums, bass ostinato and pads. Voice-over chunks are Kokoro TTS renders that
get pitched, EQ'd, compressed and placed on the timeline below.

usage: python3 score.py <vo_dir> <out_dir>
writes: <out_dir>/mix.wav (48 kHz stereo, pre-loudnorm) and cues.json
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
DUR = 46.0
N = int(SR * DUR)
rng = np.random.default_rng(7)

VO_DIR, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- timeline
# trailer time -> game time (speed ramps: slow-mo on the super and the K.O.)
GAME_T0 = 19.0
RAMP = [  # (trailer start, game start, rate)
    (19.00, 0.00, 1.0),
    (25.70, 6.70, 0.30),
    (27.20, 7.15, 1.0),
    (29.85, 9.80, 0.20),
    (31.10, 10.05, 1.0),
]
MOVES = [(2.13, 'jab'), (2.73, 'jab'), (2.97, 'jab'), (3.27, 'heavy'), (4.42, 'heavy'), (5.27, 'jab'),
         (6.95, 'super'), (8.52, 'heavy'), (9.26, 'jab'), (9.51, 'jab'), (9.92, 'ko')]


def game_to_trailer(g):
    for i, (T, G, r) in enumerate(RAMP):
        nxt = RAMP[i + 1][1] if i + 1 < len(RAMP) else 1e9
        if G <= g < nxt:
            return T + (g - G) / r
    return None


HITS = [(round(game_to_trailer(g), 3), k) for g, k in MOVES]

VO = [  # id, start, kind, caption
    ('n1a', 1.70, 'N', 'Most brands…'),
    ('n1b', 3.05, 'N', 'you scroll past.'),
    ('n2a', 6.30, 'N', 'Some…'),
    ('n2b', 7.03, 'N', 'you step inside.'),
    ('n3', 11.55, 'N', 'Put it on.'),
    ('a1', 19.22, 'A', 'ROUND ONE'),
    ('a2', 20.12, 'A', 'FIGHT!'),
    ('a3', 31.15, 'A', 'K.O.'),
    ('n4', 32.15, 'N', 'This is what we build.'),
    ('n5a', 34.45, 'N', 'VYRA.'),
    ('n5b', 35.35, 'N', 'A creative digital studio.'),
    ('n6a', 37.35, 'N', 'We build brands…'),
    ('n6b', 38.55, 'N', 'beyond reality.'),
    ('n7', 41.25, 'N', 'Step inside.'),
]

# ---------------------------------------------------------------- helpers
tt = np.arange(N) / SR


def buf(ch=2):
    return np.zeros((N, ch), np.float32) if ch == 2 else np.zeros(N, np.float32)


def place(dst, x, t0, gain=1.0, pan=0.0):
    """mix mono or stereo x into stereo dst at time t0 with equal-power pan."""
    i0 = int(round(t0 * SR))
    if i0 >= N:
        return
    if i0 < 0:
        x = x[-i0:]
        i0 = 0
    n = min(len(x), N - i0)
    x = x[:n]
    if x.ndim == 1:
        a = (pan + 1) * np.pi / 4
        dst[i0:i0 + n, 0] += x * np.cos(a) * gain
        dst[i0:i0 + n, 1] += x * np.sin(a) * gain
    else:
        dst[i0:i0 + n] += x * gain


def env_exp(n, tau):
    return np.exp(-np.arange(n) / (tau * SR)).astype(np.float32)


def adsr(n, a=0.005, r=0.05):
    e = np.ones(n, np.float32)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    e[:na] = np.linspace(0, 1, na)
    if nr < n:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


def sine_sweep(f0, f1, dur, curve=6.0):
    n = int(dur * SR)
    k = np.linspace(0, 1, n)
    f = f1 + (f0 - f1) * np.exp(-curve * k)
    return np.sin(2 * np.pi * np.cumsum(f) / SR).astype(np.float32)


def saw(freq, n, phase=0.0):
    f = np.broadcast_to(np.asarray(freq, np.float64), (n,))
    ph = (np.cumsum(f) / SR + phase) % 1.0
    return (2 * ph - 1).astype(np.float32)


def noise(n):
    return rng.standard_normal(n).astype(np.float32)


def filt(x, kind, f, order=2):
    f = np.atleast_1d(f)
    nyq = SR / 2
    wn = np.clip(f / nyq, 1e-4, 0.999)
    sos = signal.butter(order, float(wn[0]) if kind != 'band' else wn, btype={'lp': 'low', 'hp': 'high', 'band': 'band'}[kind], output='sos')
    return signal.sosfilt(sos, x, axis=0).astype(np.float32)


def sweep(x, kind, f_start, f_end, block=256, q=None, curve='exp'):
    """time-varying 2nd-order filter (block-wise, state carried)."""
    n = len(x)
    nb = (n + block - 1) // block
    k = np.linspace(0, 1, nb)
    fs = f_start * (f_end / f_start) ** k if curve == 'exp' else f_start + (f_end - f_start) * k
    out = np.zeros_like(x)
    zi = None
    for b in range(nb):
        f = fs[b]
        if kind == 'band':
            bw = f / (q or 2.0)
            lo, hi = max(20, f - bw / 2), min(SR / 2 * 0.98, f + bw / 2)
            sos = signal.butter(1, [lo / (SR / 2), hi / (SR / 2)], btype='band', output='sos')
        else:
            sos = signal.butter(2, min(f / (SR / 2), 0.98), btype='low' if kind == 'lp' else 'high', output='sos')
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        seg = x[b * block:(b + 1) * block]
        y, zi = signal.sosfilt(sos, seg, zi=zi)
        out[b * block:(b + 1) * block] = y
    return out.astype(np.float32)


def reverb_ir(rt60, pre=0.012, damp=6000, width=1.0, length=None):
    length = length or min(rt60 * 1.3, 6.0)
    n = int(length * SR)
    t = np.arange(n) / SR
    decay = np.exp(-6.91 * t / rt60)
    ir = np.stack([noise(n), noise(n)], 1) * decay[:, None]
    ir = filt(ir, 'lp', damp)
    ir[:, 1] = ir[:, 0] * (1 - width) + ir[:, 1] * width
    ir = np.concatenate([np.zeros((int(pre * SR), 2), np.float32), ir])
    ir /= np.sqrt((ir ** 2).sum(0).mean())
    return ir.astype(np.float32)


def convolve(x, ir):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    y = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
    return y.astype(np.float32)


def db(v):
    return 10 ** (v / 20)


IR_HALL = reverb_ir(3.2, pre=0.03, damp=5200)
IR_ROOM = reverb_ir(0.55, pre=0.008, damp=7000)
IR_HUGE = reverb_ir(5.5, pre=0.05, damp=3800)

# ---------------------------------------------------------------- instruments


def boom(strength=1.0):
    dur = 3.2
    n = int(dur * SR)
    body = sine_sweep(110, 31, dur, curve=9) * env_exp(n, 0.85)
    sub = sine_sweep(52, 28, dur, curve=3) * env_exp(n, 1.4) * 0.8
    click = filt(noise(int(0.02 * SR)), 'hp', 1500) * env_exp(int(0.02 * SR), 0.004) * 0.6
    x = body + sub
    x[:len(click)] += click
    x = np.tanh(x * 1.6 * strength) * 0.9
    return x


def braam(dur=3.0, root=36.71, bright=2600):
    n = int(dur * SR)
    notes = [root, root * 2, root * 3, root * 4 * 1.189, root * 6]  # D1 D2 A2 F3 A3
    gains = [0.9, 0.8, 0.55, 0.35, 0.25]
    x = np.zeros(n, np.float32)
    for f, g in zip(notes, gains):
        for d in (-0.11, -0.04, 0.0, 0.05, 0.12):
            vib = 1 + 0.002 * np.sin(2 * np.pi * (4.5 + rng.random()) * np.arange(n) / SR)
            x += saw(f * 2 ** (d / 12) * vib, n, rng.random()) * g / 5
    # brassy filter: open fast, close slowly
    k = np.arange(n) / SR
    cut = 180 + (bright - 180) * (1 - np.exp(-k / 0.06)) * np.exp(-k / 0.9) + 220
    y = np.zeros(n, np.float32)
    zi = np.zeros((1, 2))
    blk = 256
    for b in range(0, n, blk):
        sos = signal.butter(2, min(cut[b] / (SR / 2), 0.95), output='sos')
        if zi.shape[0] != sos.shape[0]:
            zi = np.zeros((sos.shape[0], 2))
        y[b:b + blk], zi = signal.sosfilt(sos, x[b:b + blk], zi=zi)
    amp = np.minimum(1, k / 0.025) * (0.35 + 0.65 * np.exp(-k / 0.7)) * np.minimum(1, (dur - k) / 0.6)
    y = np.tanh(y * amp * 3.2) * 0.75
    y += np.sin(2 * np.pi * root * k) * amp * 0.45
    return y.astype(np.float32)


def whoosh(dur=0.8, f0=400, f1=5000, peak=0.6, q=1.6):
    n = int(dur * SR)
    x = noise(n)
    x = sweep(x, 'band', f0, f1, q=q)
    k = np.linspace(0, 1, n)
    e = np.where(k < peak, (k / peak) ** 2.2, ((1 - k) / (1 - peak)) ** 1.4)
    return (x * e * 3.0).astype(np.float32)


def stereo_whoosh(dur=0.8, f0=400, f1=5000, peak=0.6, l2r=True):
    m = whoosh(dur, f0, f1, peak)
    n = len(m)
    p = np.linspace(-0.9, 0.9, n) if l2r else np.linspace(0.9, -0.9, n)
    a = (p + 1) * np.pi / 4
    return np.stack([m * np.cos(a), m * np.sin(a)], 1).astype(np.float32)


def riser(dur):
    n = int(dur * SR)
    k = np.linspace(0, 1, n)
    nz = filt(sweep(noise(n), 'hp', 300, 9000), 'lp', 11000) * (k ** 2.4) * 0.55
    tones = np.zeros(n, np.float32)
    for base in (146.8, 220.0, 293.7, 440.0):
        f = base * 2 ** (1.4 * k ** 1.6)
        tones += np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.18
    trem = 1 + 0.35 * np.sin(2 * np.pi * np.cumsum(4 + 22 * k ** 2) / SR)
    x = (nz + tones * trem * k ** 1.8)
    return np.tanh(x * 1.3).astype(np.float32)


def reverse_swell(dur=1.2, f=293.7):
    n = int(dur * SR)
    k = np.arange(n) / SR
    tone = sum(np.sin(2 * np.pi * f * m * k) / m for m in (1, 2, 3, 4.01))
    x = (tone * 0.3 + filt(noise(n), 'band', [400, 6000]) * 0.5) * env_exp(n, dur / 4)
    x = convolve(x, IR_HALL)[:, 0]
    return (x[::-1] * np.linspace(0, 1, n) ** 1.5).astype(np.float32)


def punch(kind):
    big = {'jab': 0.55, 'heavy': 0.85, 'super': 1.0, 'ko': 1.0}[kind]
    n = int(1.6 * SR)
    body = sine_sweep(150, 42, 1.6, curve=18) * env_exp(n, 0.09 + 0.12 * big)
    crack = filt(noise(n), 'hp', 2200) * env_exp(n, 0.012 + 0.01 * big)
    slap = filt(noise(n), 'band', [700, 3200]) * env_exp(n, 0.035 + 0.03 * big)
    x = body * 1.1 + crack * 0.7 + slap * 0.9
    if kind in ('super', 'ko'):
        k = np.arange(n) / SR
        ring = sum(np.sin(2 * np.pi * f * k + rng.random()) * a for f, a in ((523, .3), (1307, .22), (2210, .14), (3301, .08)))
        x += ring * env_exp(n, 0.5) * 0.5
        x += sine_sweep(90, 30, 1.6, curve=4) * env_exp(n, 0.7) * 0.9
    return np.tanh(x * (1.4 + big)).astype(np.float32) * (0.6 + 0.4 * big)


def heartbeat():
    n = int(0.6 * SR)
    k = np.arange(n) / SR
    def thump(off, a):
        m = np.zeros(n, np.float32)
        i = int(off * SR)
        seg = sine_sweep(70, 38, 0.6 - off, curve=10) * env_exp(n - i, 0.07) * a
        m[i:] = seg
        return m
    x = thump(0, 1.0) + thump(0.21, 0.7)
    return filt(np.tanh(x * 2), 'lp', 400)


def kick():
    n = int(0.5 * SR)
    x = sine_sweep(170, 46, 0.5, curve=22) * env_exp(n, 0.16)
    c = filt(noise(n), 'hp', 3000) * env_exp(n, 0.004) * 0.5
    return np.tanh((x + c) * 2.2).astype(np.float32) * 0.9


def snare():
    n = int(0.45 * SR)
    k = np.arange(n) / SR
    tone = np.sin(2 * np.pi * 190 * k) * env_exp(n, 0.05)
    nz = filt(noise(n), 'band', [1500, 9000]) * env_exp(n, 0.12)
    clap = np.zeros(n, np.float32)
    for o in (0.0, 0.011, 0.023):
        i = int(o * SR)
        clap[i:] += filt(noise(n - i), 'band', [900, 4000]) * env_exp(n - i, 0.02)
    return np.tanh((tone * 0.6 + nz * 0.8 + clap * 0.6) * 1.8).astype(np.float32) * 0.7


def hat(open_=False):
    n = int((0.25 if open_ else 0.06) * SR)
    return (filt(noise(n), 'hp', 7500) * env_exp(n, 0.07 if open_ else 0.012) * 0.5).astype(np.float32)


def tom(f=90):
    n = int(0.6 * SR)
    return np.tanh(sine_sweep(f * 1.6, f, 0.6, curve=12) * env_exp(n, 0.18) * 2).astype(np.float32) * 0.7


def bell(f, dur=2.2):
    n = int(dur * SR)
    k = np.arange(n) / SR
    mod = np.sin(2 * np.pi * f * 3.5 * k) * 2.2 * env_exp(n, 0.25)
    return (np.sin(2 * np.pi * f * k + mod) * env_exp(n, 0.7)).astype(np.float32) * 0.35


def pad_chord(freqs, dur, cut=1400, att=0.6):
    n = int(dur * SR)
    x = np.zeros(n, np.float32)
    for f in freqs:
        for d in (-0.08, 0.0, 0.07):
            x += saw(f * 2 ** (d / 12), n, rng.random()) / (3 * len(freqs))
    x = filt(x, 'lp', cut)
    k = np.arange(n) / SR
    e = np.minimum(1, k / att) * np.minimum(1, (dur - k) / 0.8)
    return (x * e).astype(np.float32)


def glitch(dur=0.18):
    n = int(dur * SR)
    x = np.sign(np.sin(2 * np.pi * np.cumsum(rng.choice([180, 360, 720, 1440], n // 400 + 1).repeat(400)[:n]) / SR))
    x *= (rng.random(n // 300 + 1).repeat(300)[:n] > 0.35)
    x = x.astype(np.float32) * 0.25 + filt(noise(n), 'hp', 4000) * 0.15
    return (x * adsr(n, 0.002, 0.03)).astype(np.float32)


def tape_stop(dur=0.45):
    n = int(dur * SR)
    k = np.linspace(0, 1, n)
    f = 330 * (1 - k) ** 2 + 25
    x = saw(f, n) * 0.5 + saw(f * 1.5, n) * 0.3
    x = filt(x, 'lp', 1800) * (1 - k) ** 0.6
    return np.tanh(x * 1.5).astype(np.float32)


def ui_tick(f=1800):
    n = int(0.05 * SR)
    k = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * k) * env_exp(n, 0.012) * 0.6 + filt(noise(n), 'hp', 6000) * env_exp(n, 0.002) * 0.3).astype(np.float32)


NOTE = lambda m: 440.0 * 2 ** ((m - 69) / 12)  # noqa: E731

# ---------------------------------------------------------------- buses
music, sfx, vo_bus, verb_send, huge_send = buf(), buf(), buf(), buf(), buf()

# --- A/B: cold open + hero (0 - 4.7)
place(sfx, boom(0.8), 0.25, 0.9)
place(huge_send, boom(0.8), 0.25, 0.25)
drone = pad_chord([NOTE(38), NOTE(45), NOTE(50), NOTE(57)], 8.3, cut=700, att=1.6)
air = sweep(noise(int(8.3 * SR)), 'band', 2000, 6000, q=3) * 0.05
place(music, drone + air * np.minimum(1, np.arange(len(air)) / SR / 2), 0.0, 0.8)
place(sfx, stereo_whoosh(1.0, 300, 3000, 0.7), 1.0, 0.4)           # iris opens
for i, f in enumerate([NOTE(74), NOTE(81), NOTE(86)]):              # glints on hero
    place(verb_send, bell(f), 1.4 + i * 0.42, 0.18, pan=(-0.4 + 0.4 * i))

# --- C: scroll feed (4.7 - 8.0)
place(sfx, stereo_whoosh(0.55, 600, 6000, 0.5, True), 4.62, 0.6)
for j in range(14):  # accelerating feed ticks
    tj = 4.85 + 1.32 * (1 - (1 - j / 14) ** 1.7)
    place(sfx, glitch(0.05), tj, 0.35, pan=rng.uniform(-0.5, 0.5))
    place(sfx, hat(), tj, 0.5)
place(sfx, tape_stop(0.5), 6.12, 0.75)
place(sfx, punch('heavy'), 6.2, 0.55)
place(verb_send, punch('heavy'), 6.2, 0.2)
place(music, reverse_swell(1.2, NOTE(62)), 7.1, 0.45)
place(sfx, stereo_whoosh(0.5, 300, 7000, 0.9, False), 7.85, 0.6)     # whip into lens

# --- D: logo sting (8.3 - 11.0)
STING = 8.3
br = braam(3.0)
place(music, br, STING, 0.75)
place(huge_send, br, STING, 0.25)
place(sfx, boom(1.0), STING, 0.8)
place(sfx, glitch(0.22), STING, 0.4)
for i, m in enumerate([74, 81, 86, 89, 93]):  # sparkle arpeggio as the mark assembles
    place(verb_send, bell(NOTE(m), 2.6), STING + 0.35 + i * 0.16, 0.22, pan=(-0.6 + 0.3 * i))
place(music, pad_chord([NOTE(50), NOTE(57), NOTE(62), NOTE(64)], 3.2, cut=2200, att=0.2), STING, 0.35)
place(sfx, stereo_whoosh(0.6, 300, 8000, 0.85), 10.45, 0.55)          # through the eye

# --- E: the dive (11.0 - 18.7)
DIVE_END = 18.70
ost = np.zeros(int((DIVE_END - 11.0) * SR), np.float32)
step = 0.125  # 16ths at 120 bpm
pat = [38, 38, 50, 38, 38, 45, 38, 50]
for i in range(int((DIVE_END - 11.0) / step)):
    m = pat[i % len(pat)]
    n = int(step * SR)
    note = saw(NOTE(m), n) * env_exp(n, 0.06)
    i0 = int(i * step * SR)
    ost[i0:i0 + n] += note[:len(ost) - i0]
k = np.linspace(0, 1, len(ost))
ost = sweep(ost, 'lp', 220, 3200) * (0.25 + 0.75 * k)
place(music, np.tanh(ost * 1.6) * 0.5, 11.0, 0.6)
place(music, riser(DIVE_END - 12.2), 12.2, 0.5)
hb_t = 11.2
while hb_t < DIVE_END - 0.3:  # heartbeat that speeds up
    place(sfx, heartbeat(), hb_t, 0.75)
    p = (hb_t - 11.2) / (DIVE_END - 11.2)
    hb_t += 0.95 - 0.6 * p ** 1.3
for j, tj in enumerate([13.1, 14.6, 15.8, 16.8, 17.6, 18.2]):  # speed-line whooshes
    place(sfx, stereo_whoosh(0.45, 500, 7000, 0.6, j % 2 == 0), tj, 0.35 + 0.05 * j)
place(sfx, whoosh(0.9, 200, 9000, 0.95), 17.85, 0.7)
# hard cut to silence at DIVE_END (handled after mix by gating), then...

# --- F: NEON FIST (19.0 - 34.0)
DROP = 19.0
br2 = braam(3.2, bright=3200)
place(music, br2, DROP, 0.7)
place(huge_send, br2, DROP, 0.22)
place(sfx, boom(1.0), DROP, 0.9)
slow_zones = [(25.70, 27.20), (29.85, 31.10)]


def in_slow(t):
    return any(a - 0.05 <= t < b for a, b in slow_zones)


beat = 0.5
bt = DROP + 1.0  # drums start on the FIGHT! downbeat-ish
bars = []
while bt < 31.1:
    i = int(round((bt - DROP) / beat))
    if not in_slow(bt) and not (24.9 <= bt < 25.7):
        place(music, kick(), bt, 0.85)
        if i % 2 == 1:
            place(music, snare(), bt, 0.55)
            place(verb_send, snare(), bt, 0.25)
        place(music, hat(), bt + 0.25, 0.4)
        place(music, hat(open_=(i % 4 == 3)), bt + 0.125, 0.18)
        place(music, hat(), bt + 0.375, 0.18)
    bt += beat
# bass ostinato through the fight (ducks out in slow-mo)
bass = np.zeros(N, np.float32)
prog = [38, 38, 41, 36]
t0 = DROP
while t0 < 33.8:
    if not in_slow(t0):
        bar = int((t0 - DROP) / 2.0) % 4
        m = prog[bar] + (12 if int((t0 - DROP) / 0.125) % 4 == 2 else 0)
        n = int(0.125 * SR)
        i0 = int(t0 * SR)
        nt = saw(NOTE(m), n) * env_exp(n, 0.07)
        bass[i0:i0 + n] += nt[:max(0, min(n, N - i0))]
    t0 += 0.125
bass = filt(bass, 'lp', 900)
place(music, np.tanh(bass * 2.2) * 0.45, 0.0, 0.8)
place(music, pad_chord([NOTE(50), NOTE(53), NOTE(57)], 6.0, cut=1600, att=1.0), 19.6, 0.25)
# hits
for th, kind in HITS:
    g = {'jab': 0.55, 'heavy': 0.8, 'super': 1.0, 'ko': 1.0}[kind]
    pan = rng.uniform(-0.25, 0.25)
    place(sfx, punch(kind), th, g, pan=pan)
    place(verb_send, punch(kind), th, 0.18 * g)
    place(sfx, whoosh(0.18, 900, 5000, 0.8), th - 0.16, 0.35 * g, pan=pan)
    if kind in ('super', 'ko'):
        place(sfx, boom(1.0), th, 0.9)
        place(huge_send, punch(kind), th, 0.6)
        place(music, braam(2.5 if kind == 'super' else 3.4, bright=3600), th, 0.55)
# super charge + slow-mo textures
place(sfx, riser(0.95), 24.75, 0.45)
place(music, reverse_swell(0.8, NOTE(62)), 25.73, 0.5)
place(music, pad_chord([NOTE(38), NOTE(45)], 1.6, cut=500, att=0.1), 25.7, 0.5)
place(music, reverse_swell(0.6, NOTE(57)), 29.86, 0.55)
place(music, pad_chord([NOTE(36), NOTE(43)], 3.0, cut=420, att=0.05), 29.85, 0.6)
# after the K.O.: drone + reverse cymbal into the showcase
place(music, pad_chord([NOTE(38), NOTE(45), NOTE(53)], 3.2, cut=900, att=0.6), 31.1, 0.4)
rc = filt(noise(int(1.4 * SR)), 'hp', 5000) * np.linspace(0, 1, int(1.4 * SR)) ** 3
place(sfx, rc, 32.62, 0.5)

# --- G: the studio (34.0 - 40.0)
place(sfx, punch('heavy'), 34.0, 0.6)
place(sfx, stereo_whoosh(0.7, 300, 6000, 0.3), 33.85, 0.45)
place(music, boom(0.7), 34.0, 0.6)
chords = [[50, 57, 62, 65], [46, 53, 58, 62], [41, 48, 53, 57], [48, 55, 60, 64]]  # Dm Bb F C
for i, ch in enumerate(chords):
    place(music, pad_chord([NOTE(m) for m in ch], 1.65, cut=2400, att=0.12), 34.0 + i * 1.5, 0.42)
pulse_t = 34.0
while pulse_t < 39.9:
    m = chords[int((pulse_t - 34.0) / 1.5) % 4][0] - 12
    n = int(0.25 * SR)
    place(music, filt(saw(NOTE(m), n), 'lp', 700) * env_exp(n, 0.09) * 0.55, pulse_t)
    if int((pulse_t - 34.0) / 0.25) % 2 == 0:
        place(music, kick() * 0.6, pulse_t)
    place(music, hat(), pulse_t + 0.125, 0.22)
    pulse_t += 0.25
for i, m in enumerate([86, 93, 89, 98, 93, 101]):
    place(verb_send, bell(NOTE(m), 1.6), 34.2 + i * 0.95, 0.12, pan=np.sin(i))
place(music, riser(1.6), 38.4, 0.45)

for tc, pn in ((34.55, -0.5), (35.25, 0.5), (36.15, -0.5), (37.05, 0.5)):   # feature chips pop
    place(sfx, ui_tick(1900), tc, 0.35, pan=pn)
    place(verb_send, ui_tick(1900), tc, 0.1)
for ts in (35.0, 35.9, 36.8, 37.7, 38.6):                                    # phone screen swipes
    place(sfx, whoosh(0.36, 900, 6500, 0.55), ts - 0.05, 0.28)
for tb in (9.95, 43.4):                                                      # the mark blinks
    place(sfx, ui_tick(1250), tb, 0.22)
    place(sfx, ui_tick(1650), tb + 0.09, 0.2)
for tch in (4.7, 11.0, 34.0):                                                # island morphs
    place(sfx, ui_tick(2400), tch + 0.05, 0.14, pan=0.1)

# --- H: end card (40.0 - 46.0)
br3 = braam(5.0, bright=2200)
place(music, br3, 40.0, 0.75)
place(huge_send, br3, 40.0, 0.3)
place(sfx, boom(1.0), 40.0, 0.95)
place(music, pad_chord([NOTE(50), NOTE(57), NOTE(62), NOTE(64), NOTE(69)], 5.8, cut=1800, att=0.3), 40.0, 0.4)
for i, m in enumerate([74, 81, 86, 88]):
    place(verb_send, bell(NOTE(m), 3.0), 40.3 + i * 0.2, 0.2, pan=(-0.5 + 0.33 * i))
place(sfx, stereo_whoosh(0.8, 5000, 300, 0.2, False), 45.0, 0.25)

# ---------------------------------------------------------------- voice-over


def load_vo(name, kind):
    src = os.path.join(VO_DIR, name + '.wav')
    tmp = os.path.join(OUT, f'_vo_{name}.wav')
    if kind == 'N':
        af = ('rubberband=pitch=0.93:formant=preserved,'
              'highpass=f=70,equalizer=f=140:t=q:w=1:g=3,equalizer=f=3200:t=q:w=1.2:g=2.5,'
              'equalizer=f=7500:t=q:w=2:g=-2,acompressor=threshold=-20dB:ratio=3.5:attack=6:release=120:makeup=4')
    else:
        af = ('rubberband=pitch=0.84:formant=shifted,'
              'highpass=f=90,equalizer=f=220:t=q:w=1:g=4,equalizer=f=2500:t=q:w=1:g=4,'
              'acompressor=threshold=-24dB:ratio=6:attack=3:release=80:makeup=7')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-af', af, '-ar', str(SR), '-ac', '1', tmp], check=True)
    sr, x = wavfile.read(tmp)
    x = x.astype(np.float32) / (32768 if x.dtype == np.int16 else 1)
    # trim silence
    e = np.convolve(np.abs(x), np.ones(480) / 480, 'same')
    idx = np.where(e > 0.01 * e.max())[0]
    a, b = max(0, idx[0] - 240), min(len(x), idx[-1] + 2400)
    x = x[a:b]
    x *= adsr(len(x), 0.004, 0.06)
    return x / (np.abs(x).max() + 1e-9) * 0.8


cues = []
for name, start, kind, cap in VO:
    x = load_vo(name, kind)
    d = len(x) / SR
    if kind == 'N':
        place(vo_bus, x, start, 1.0)
        place(verb_send, x, start, 0.10)
    else:
        sat = np.tanh(x * 2.2) * 0.8
        place(vo_bus, sat, start, 0.95)
        place(huge_send, sat, start, 0.45)
        for i, dl in enumerate((0.21, 0.42)):  # arena slap-back
            place(vo_bus, filt(sat, 'lp', 2500), start + dl, 0.28 / (i + 1), pan=(-0.5 if i == 0 else 0.5))
    cues.append({'id': name, 'start': start, 'dur': round(d, 3), 'kind': kind, 'text': cap})

# overlap check
for a, b in zip(cues, cues[1:]):
    if a['start'] + a['dur'] > b['start'] + 0.02:
        print(f"warning: VO overlap {a['id']} ends {a['start'] + a['dur']:.2f} > {b['id']} {b['start']}")

# ---------------------------------------------------------------- mix
verb = convolve(verb_send, IR_HALL)
huge = convolve(huge_send, IR_HUGE)
room = convolve(vo_bus, IR_ROOM) * 0.12

# sidechain: duck music under voice
vo_env = np.abs(vo_bus).max(1)
vo_env = signal.sosfilt(signal.butter(1, 6 / (SR / 2), output='sos'), vo_env)
vo_env = np.clip(vo_env / 0.12, 0, 1)
duck = (1 - 0.72 * vo_env)[:, None]
duck_fx = (1 - 0.45 * vo_env)[:, None]

mix = music * 0.55 * duck + sfx * 0.6 * duck_fx + verb * 0.35 * duck + huge * 0.35 * duck + vo_bus * 1.35 + room

# the trailer silence: hard cut just before the drop
s0, s1 = int(18.70 * SR), int(19.0 * SR)
fade = int(0.02 * SR)
mix[s0:s0 + fade] *= np.linspace(1, 0, fade)[:, None]
mix[s0 + fade:s1] *= 0.0
# fade out the very end
fe = int(1.2 * SR)
mix[-fe:] *= np.linspace(1, 0, fe)[:, None] ** 1.5

# report voice-to-bed ratio per line
bed = music * 0.55 * duck + sfx * 0.6 * duck_fx + verb * 0.35 * duck + huge * 0.35 * duck
for c in cues:
    a, b = int(c['start'] * SR), int((c['start'] + c['dur']) * SR)
    rv = np.sqrt((vo_bus[a:b] ** 2).mean()) * 1.35
    rb = np.sqrt((bed[a:b] ** 2).mean())
    print(f"  {c['id']:4s} voice/bed {20 * np.log10(rv / (rb + 1e-9)):+.1f} dB")

# gentle glue + soft clip (final loudness is set by ffmpeg loudnorm)
mix = mix / (np.abs(mix).max() + 1e-9) * 0.98
mix = np.tanh(mix * 1.25) / np.tanh(1.25)
wavfile.write(os.path.join(OUT, 'mix.wav'), SR, (mix * 0.95).astype(np.float32))

json.dump({'fps': 60, 'dur': DUR, 'game_t0': GAME_T0, 'ramp': RAMP, 'hits': HITS, 'vo': cues},
          open(os.path.join(OUT, 'cues.json'), 'w'), indent=1)
print('hits', HITS)
print('vo', [(c['id'], c['start'], c['dur']) for c in cues])
print('peak', float(np.abs(mix).max()))
