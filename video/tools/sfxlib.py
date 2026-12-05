"""sfxlib: synthesized trailer sound design (no samples) — booms, braams, risers,
whooshes, punches, heartbeat, drums, pads, bells. Shared by score.py.
Set VYRA_DUR (seconds) before import to size the timeline buffers."""
import os

import numpy as np
from scipy import signal

SR = 48000
DUR = float(os.environ.get('VYRA_DUR', 38.0))
N = int(SR * DUR)
rng = np.random.default_rng(7)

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
