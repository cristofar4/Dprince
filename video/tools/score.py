"""VYRA trailer v2 — score, sound design and voice-over, locked to build/cues.json.

Everything is synthesized (sfxlib) except the voice, which is offline Kokoro TTS
pitched down, EQ'd and compressed. The edit's impacts, cuts, cards and the drop
come from trailer.py, so picture and sound can't drift apart.

usage: python3 score.py <vo_dir> <build_dir>     -> <build_dir>/mix.wav (48 kHz, pre-loudnorm)
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

VO_DIR, OUT = sys.argv[1], sys.argv[2]
C = json.load(open(os.path.join(OUT, 'cues.json')))
os.environ['VYRA_DUR'] = str(C['dur'])
from sfxlib import (SR, N, DUR, rng, buf, place, env_exp, adsr, sine_sweep, saw, noise, filt, sweep, convolve,  # noqa: E402
                    IR_HALL, IR_ROOM, IR_HUGE, boom, braam, whoosh, stereo_whoosh, riser, reverse_swell, punch,
                    heartbeat, kick, snare, hat, tom, bell, pad_chord, glitch, tape_stop, ui_tick, NOTE)

DROP, TITLE, END = C['drop'], C['title'], C['end']
music, sfx, vo_bus, verb_send, huge_send = buf(), buf(), buf(), buf(), buf()


def engine(dur, f0=48, f1=190, curve=1.6, grit=1.0):
    """a revving engine: firing-rate saw + sub-octave square + intake noise through a growl filter."""
    n = int(dur * SR)
    k = np.linspace(0, 1, n)
    f = f0 + (f1 - f0) * k ** curve + 6 * np.sin(2 * np.pi * 7 * k * dur) * k
    ph = np.cumsum(f) / SR
    x = saw(f, n) * 0.55 + np.sign(np.sin(np.pi * ph)) * 0.35 + np.sin(2 * np.pi * ph * 2) * 0.25
    x += filt(noise(n), 'band', [300, 2400]) * 0.22 * grit
    x = np.tanh(x * 3.2)
    x = sweep(x, 'lp', 700, 4200)
    return (x * adsr(n, 0.03, 0.18)).astype(np.float32)


def tinnitus(dur, f=3700):
    n = int(dur * SR)
    k = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * k) * np.minimum(1, k / 0.05) * np.exp(-k / (dur * 0.45)) * 0.22).astype(np.float32)


def thud(g=1.0):
    return filt(kick(), 'lp', 220) * g


def in_any(t, spans):
    return any(a <= t < b for a, b in spans)


# ================================================================ I. THE SIGNAL (0 - 7.25)
place(sfx, boom(0.75), 0.0, 0.85)                                    # frame one lands
place(huge_send, boom(0.75), 0.0, 0.25)
drone = pad_chord([NOTE(38), NOTE(45), NOTE(50), NOTE(53)], 7.0, cut=650, att=0.9)
air = filt(sweep(noise(int(7.0 * SR)), 'band', 1800, 5200, q=3), 'lp', 9000) * 0.05
place(music, drone + air * np.minimum(1, np.arange(len(air)) / SR / 1.5), 0.0, 0.8)
place(music, reverse_swell(0.75, NOTE(74)), 0.05, 0.45)              # into the laser flare
for i, m in enumerate([86, 93, 98]):
    place(verb_send, bell(NOTE(m), 2.4), 0.8 + i * 0.07, 0.16, pan=(-0.5 + 0.5 * i))
place(sfx, stereo_whoosh(0.9, 3000, 400, 0.5), 0.72, 0.35)
for tc in (2.75, 4.15):                                               # soft low cuts
    place(sfx, thud(0.6), tc, 0.6)
    place(verb_send, ui_tick(1400), tc, 0.06)
place(sfx, engine(0.85, 42, 150, 1.3), 5.22, 0.5)                    # the tach jumps
place(sfx, whoosh(0.25, 800, 6000, 0.8), 5.85, 0.45)
place(sfx, punch('heavy'), 6.05, 0.7)
place(verb_send, punch('heavy'), 6.05, 0.2)
place(sfx, boom(0.6), 6.95, 0.7)                                      # cut to black
place(huge_send, punch('heavy'), 6.95, 0.25)

# ================================================================ II. PUT IT ON (7.25 - 12.55)
place(music, pad_chord([NOTE(50), NOTE(57), NOTE(62), NOTE(66), NOTE(69)], 2.6, cut=2600, att=0.08), 7.25, 0.42)
for i, m in enumerate([81, 86, 90, 93, 98]):                          # white void shimmer
    place(verb_send, bell(NOTE(m), 2.8), 7.27 + i * 0.11, 0.2, pan=(-0.6 + 0.3 * i))
place(sfx, stereo_whoosh(0.6, 5000, 500, 0.3, False), 7.2, 0.25)
place(music, riser(0.75), 8.9, 0.35)                                  # the visor heats
place(music, reverse_swell(0.6, NOTE(62)), 9.05, 0.45)
place(sfx, whoosh(1.1, 200, 8000, 0.9), 9.6, 0.65)                    # zoom into the glasses
place(sfx, glitch(0.2), 10.82, 0.35)
place(sfx, stereo_whoosh(0.9, 300, 9000, 0.6), 10.8, 0.7)            # into the light tunnel
# ostinato + riser + accelerating heartbeat under "Step inside."
OST0, OST1 = 9.65, 12.35
ost = np.zeros(int((OST1 - OST0) * SR), np.float32)
pat = [38, 38, 50, 38, 45, 38, 50, 41]
step = 0.125
for i in range(int((OST1 - OST0) / step)):
    n = int(step * SR)
    note = saw(NOTE(pat[i % len(pat)]), n) * env_exp(n, 0.05)
    i0 = int(i * step * SR)
    ost[i0:i0 + n] += note[:len(ost) - i0]
k = np.linspace(0, 1, len(ost))
ost = sweep(ost, 'lp', 180, 3600) * (0.2 + 0.8 * k)
place(music, np.tanh(ost * 1.8) * 0.5, OST0, 0.6)
place(music, riser(OST1 - 10.2), 10.2, 0.55)
rumble = filt(sweep(noise(int(1.6 * SR)), 'lp', 200, 1800), 'hp', 40) * np.linspace(0.2, 1, int(1.6 * SR))
place(sfx, rumble, 10.75, 0.35)
hb = 9.7
while hb < OST1 - 0.25:
    place(sfx, heartbeat(), hb, 0.8)
    p = (hb - 9.7) / (OST1 - 9.7)
    hb += 0.82 - 0.5 * p ** 1.2
for j, tj in enumerate([11.2, 11.6, 11.9, 12.12]):
    place(sfx, stereo_whoosh(0.35, 600, 8000, 0.6, j % 2 == 0), tj, 0.3 + 0.06 * j)
rc = filt(noise(int(1.2 * SR)), 'hp', 4000) * np.linspace(0, 1, int(1.2 * SR)) ** 3   # reverse cymbal to the cut
place(sfx, rc, OST1 - 1.2, 0.5)

# ================================================================ III. THE FIGHT (12.55 - 18.30)
br = braam(3.4, bright=3400)
place(music, br, DROP, 0.8)
place(huge_send, br, DROP, 0.25)
place(sfx, boom(1.1), DROP, 1.0)
place(sfx, punch('ko'), DROP + 0.02, 0.9)
place(huge_send, punch('ko'), DROP + 0.02, 0.5)
SLOW = [tuple(s) for s in C['slowmo']]
place(music, pad_chord([NOTE(31), NOTE(38)], 1.2, cut=380, att=0.05), 12.6, 0.6)     # slow-mo underwater
place(sfx, sine_sweep(220, 60, 0.9, curve=2) * env_exp(int(0.9 * SR), 0.4) * 0.5, 12.62, 0.5)
place(music, reverse_swell(0.55, NOTE(57)), 13.0, 0.45)
FIGHT0, FIGHT1 = 13.5, 18.3
bt = FIGHT0
while bt < FIGHT1 - 0.05:
    i = int(round((bt - FIGHT0) / 0.25))
    if not in_any(bt, SLOW):
        if i % 2 == 0:
            place(music, kick(), bt, 0.85)
        if i % 4 == 2:
            place(music, snare(), bt, 0.6)
            place(verb_send, snare(), bt, 0.25)
        if i % 8 == 7:
            place(music, tom(85), bt, 0.55)
            place(music, tom(62), bt + 0.125, 0.6)
        place(music, hat(open_=(i % 8 == 6)), bt + 0.125, 0.25)
    bt += 0.25
bass = np.zeros(N, np.float32)
prog = [38, 38, 41, 36]
for span in ([13.5, 18.3], [19.15, 23.7]):
    t0 = span[0]
    while t0 < span[1] - 0.05:
        if not in_any(t0, SLOW):
            m = prog[int((t0 - span[0]) / 1.0) % 4] + (12 if int((t0 - span[0]) / 0.125) % 4 == 2 else 0)
            n = int(0.125 * SR)
            i0 = int(t0 * SR)
            nt = saw(NOTE(m), n) * env_exp(n, 0.06)
            bass[i0:i0 + n] += nt[:max(0, min(n, N - i0))]
        t0 += 0.125
place(music, np.tanh(filt(bass, 'lp', 1000) * 2.4) * 0.42, 0.0, 0.8)
place(music, pad_chord([NOTE(50), NOTE(53), NOTE(57)], 4.8, cut=1500, att=0.6), 13.5, 0.2)
place(music, tape_stop(0.4), 17.15, 0.35)                              # the slow exchange
place(sfx, stereo_whoosh(0.3, 400, 9000, 0.9), 18.1, 0.7)             # whip out of the glove

# impacts from the edit
for th, s in C['hits']:
    if th < 12.0 or th >= 26.5 or abs(th - DROP) < 0.05:
        continue
    kind = 'ko' if s >= 1.1 else 'super' if s >= 0.95 else 'heavy' if s >= 0.65 else 'jab'
    pan = float(rng.uniform(-0.3, 0.3))
    race = C['race'][0] <= th < C['race'][1]
    if race:
        place(sfx, whoosh(0.4, 300, 7000, 0.75), th - 0.3, 0.5 * s, pan=pan)
        place(sfx, thud(0.8), th, 0.7 * s)
        continue
    place(sfx, punch(kind), th, 0.55 + 0.35 * s, pan=pan)
    place(verb_send, punch(kind), th, 0.15 * s)
    place(sfx, whoosh(0.16, 900, 5200, 0.8), th - 0.14, 0.3 * s, pan=pan)
    if s >= 0.8:
        place(music, tom(70), th, 0.5 * s)

# ================================================================ cards
for a, b, text in C['cards']:
    place(sfx, boom(0.85), a, 0.85)
    place(huge_send, punch('super'), a, 0.35)
    place(music, braam(2.0, bright=2400), a, 0.5)
    place(music, pad_chord([NOTE(38), NOTE(45)], b - a + 0.6, cut=500, att=0.02), a, 0.35)

# ================================================================ IV. THE RACE (19.15 - 23.70)
R0, R1 = C['race']
place(sfx, engine(1.0, 55, 230, 1.2), R0 - 0.05, 0.75)               # tach to the redline
place(sfx, engine(1.2, 120, 260, 0.8, grit=1.4), 20.0, 0.55)
place(sfx, engine(1.6, 90, 210, 1.0), 21.2, 0.6)                      # the red car
place(sfx, stereo_whoosh(1.0, 200, 3000, 0.5, True), 21.6, 0.55)     # pass-by
place(sfx, stereo_whoosh(0.8, 300, 9000, 0.8, False), 22.6, 0.65)    # into the tunnel
bt = R0
while bt < R1 - 0.05:
    i = int(round((bt - R0) / 0.25))
    place(music, kick(), bt, 0.8 if i % 2 == 0 else 0.45)
    if i % 4 == 2:
        place(music, snare(), bt, 0.6)
        place(verb_send, snare(), bt, 0.22)
    place(music, hat(), bt + 0.125, 0.28)
    bt += 0.25
place(music, riser(R1 - 21.8), 21.8, 0.35)

# ================================================================ V. BURST + KNOCKOUT (24.45 - 28.80)
B0, B1, BN = C['burst']
place(music, riser(B1 - B0 + 0.2), B0 - 0.2, 0.6)
for i in range(BN):
    tb = B0 + i * (B1 - B0) / BN
    place(sfx, glitch(0.08), tb, 0.35, pan=float(rng.uniform(-0.6, 0.6)))
    place(music, tom(95 - i * 3), tb, 0.45 + 0.03 * i)
KO0, KO1 = C['ko']
place(sfx, punch('ko'), KO0, 1.0)
place(sfx, boom(1.1), KO0, 0.95)
place(huge_send, punch('ko'), KO0, 0.6)
place(music, braam(3.0, bright=2000), KO0, 0.6)
place(sfx, tinnitus(2.8), KO0 + 0.05, 0.6)
hb = KO0 + 0.5
while hb < KO1 - 0.3:
    place(sfx, filt(heartbeat(), 'lp', 180), hb, 0.9)
    hb += 1.05
place(music, pad_chord([NOTE(26), NOTE(33)], KO1 - KO0, cut=260, att=0.4), KO0, 0.55)

# ================================================================ VI. TITLE (29.20 - 33.40)
place(music, reverse_swell(0.6, NOTE(57)), TITLE - 0.6, 0.5)
br3 = braam(4.4, bright=2600)
place(music, br3, TITLE, 0.85)
place(huge_send, br3, TITLE, 0.3)
place(sfx, boom(1.15), TITLE, 1.0)
place(music, pad_chord([NOTE(38), NOTE(45), NOTE(50), NOTE(57), NOTE(64)], 4.4, cut=1900, att=0.5), TITLE, 0.45)
for i, m in enumerate([74, 81, 86, 88, 93]):
    place(verb_send, bell(NOTE(m), 3.0), TITLE + 0.9 + i * 0.16, 0.2, pan=(-0.6 + 0.3 * i))
place(sfx, stereo_whoosh(1.3, 4000, 300, 0.3), TITLE + 0.2, 0.35)     # the streak
place(sfx, whoosh(0.9, 500, 7000, 0.5), END - 0.8, 0.4)

# ================================================================ END CARD (33.40 - 38.00)
place(sfx, stereo_whoosh(0.6, 6000, 800, 0.4, False), END - 0.05, 0.35)
chords = [[50, 57, 62, 65], [46, 53, 58, 62], [41, 48, 53, 57], [48, 55, 60, 64]]
for i, ch in enumerate(chords):
    place(music, pad_chord([NOTE(m) for m in ch], 1.3, cut=2600, att=0.08), END + i * 1.15, 0.4)
pt = END
while pt < DUR - 0.6:
    i = int(round((pt - END) / 0.2875))
    m = chords[min(3, int((pt - END) / 1.15))][0] - 12
    n = int(0.25 * SR)
    place(music, filt(saw(NOTE(m), n), 'lp', 800) * env_exp(n, 0.08) * 0.5, pt)
    if i % 2 == 0:
        place(music, kick() * 0.55, pt)
    place(music, hat(), pt + 0.14, 0.2)
    pt += 0.2875
for tc, pn in ((END + 0.15, -0.3), (END + 0.35, 0.3), (END + 0.6, 0.0)):  # type + CTA land
    place(sfx, ui_tick(1800), tc, 0.3, pan=pn)
place(verb_send, bell(NOTE(93), 2.5), 36.7, 0.3)                       # visor glint
place(sfx, ui_tick(2600), 36.7, 0.25)
place(sfx, boom(0.6), 37.0, 0.5)

# ================================================================ voice-over
CAP = {'v1': 'N', 'v2': 'N', 'v3': 'N', 'n3': 'N', 'n7': 'N', 'v9': 'W', 'n5a': 'N', 'v8': 'N'}


def load_vo(name, kind):
    src = os.path.join(VO_DIR, name + '.wav')
    tmp = os.path.join(OUT, f'_vo_{name}.wav')
    af = ('rubberband=pitch=0.92:formant=preserved,'
          'highpass=f=70,equalizer=f=130:t=q:w=1:g=3.5,equalizer=f=3000:t=q:w=1.2:g=2.5,'
          'equalizer=f=7500:t=q:w=2:g=-2.5,acompressor=threshold=-20dB:ratio=3.5:attack=6:release=120:makeup=4')
    if kind == 'W':  # intimate, closer, darker
        af = af.replace('pitch=0.92', 'pitch=0.9').replace('g=3.5', 'g=5').replace('f=7500:t=q:w=2:g=-2.5', 'f=6000:t=q:w=2:g=-5')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-af', af, '-ar', str(SR), '-ac', '1', tmp], check=True)
    sr, x = wavfile.read(tmp)
    x = x.astype(np.float32) / (32768 if x.dtype == np.int16 else 1)
    e = np.convolve(np.abs(x), np.ones(480) / 480, 'same')
    idx = np.where(e > 0.01 * e.max())[0]
    x = x[max(0, idx[0] - 240):min(len(x), idx[-1] + 2400)]
    x *= adsr(len(x), 0.004, 0.06)
    return x / (np.abs(x).max() + 1e-9) * 0.8


lines = []
for name, start in C['vo']:
    x = load_vo(name, CAP[name])
    place(vo_bus, x, start, 1.0)
    place(verb_send, x, start, 0.14 if CAP[name] == 'W' else 0.1)
    lines.append((name, start, len(x) / SR))
for a, b in zip(lines, lines[1:]):
    if a[1] + a[2] > b[1] + 0.02:
        print(f'warning: VO overlap {a[0]} ends {a[1] + a[2]:.2f} > {b[0]} {b[1]}')
for nme, st, d in lines:
    print(f'  VO {nme:4s} {st:6.2f} -> {st + d:6.2f}')

# ================================================================ mix
verb = convolve(verb_send, IR_HALL)
huge = convolve(huge_send, IR_HUGE)
room = convolve(vo_bus, IR_ROOM) * 0.1
vo_env = np.abs(vo_bus).max(1)
vo_env = signal.sosfilt(signal.butter(1, 6 / (SR / 2), output='sos'), vo_env)
vo_env = np.clip(vo_env / 0.12, 0, 1)
duck = (1 - 0.7 * vo_env)[:, None]
duck_fx = (1 - 0.4 * vo_env)[:, None]
bed = music * 0.55 * duck + sfx * 0.62 * duck_fx + verb * 0.35 * duck + huge * 0.35 * duck

# the knockout: the world goes underwater (muffle the bed, keep VO dry and close)
k0, k1 = int((KO0 + 0.12) * SR), int(KO1 * SR)
mu = filt(bed[k0:k1], 'lp', 520)
xf = int(0.08 * SR)
w = np.ones(k1 - k0, np.float32)
w[:xf] = np.linspace(0, 1, xf)
w[-xf:] = np.linspace(1, 0, xf)
bed[k0:k1] = bed[k0:k1] * (1 - w[:, None]) + mu * w[:, None]
mix = bed + vo_bus * 1.35 + room
# hard silences before the drop and before the title (the trailer breath)
for a, b in ([12.35, DROP], [28.80, TITLE - 0.6]):
    s0, s1 = int(a * SR), int(b * SR)
    f = int(0.015 * SR)
    mix[s0:s0 + f] *= np.linspace(1, 0, f)[:, None]
    mix[s0 + f:s1] *= 0.0
fe = int(0.9 * SR)
mix[-fe:] *= np.linspace(1, 0, fe)[:, None] ** 2
mix = np.tanh(mix * 0.9) / 0.9
pk = np.abs(mix).max()
mix = mix / pk * 0.89
wavfile.write(os.path.join(OUT, 'mix.wav'), SR, (mix * 32767).astype(np.int16))
print('mix ->', os.path.join(OUT, 'mix.wav'), f'peak {pk:.2f}')
