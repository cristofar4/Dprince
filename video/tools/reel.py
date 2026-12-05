"""The in-headset reel for the website's immersion section: a 12 s seamless loop of
real fight footage (Mixkit free license), graded to match the trailer.

The site draws it through the VR lenses and puts a live game HUD on top; the HUD
reads REEL_HITS below (mirrored in assets/js/reel.js) so health bars drop on the
actual punches.

usage: python3 reel.py            -> assets/video/reel-{land,port}.{mp4,webm} + posters
       python3 reel.py capture    -> build/site/cap/reel-{land,port}.webm (all-intra, high quality,
                                     served to the page by capture_site.mjs for frame-exact seeking)
"""
import os
import subprocess
import sys

import cv2
import numpy as np

from cine import Clip, Ramp, Look, Finisher, place, to_f, to_u8, inv, ease_io, HERE

FPS, LEN = 24, 12.0
CLIPS = os.environ.get('VYRA_CLIPS', os.path.join(HERE, '..', 'build', 'clips'))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', 'video'))
FIGHT = Look(contrast=1.2, lift=0.02, sat=0.9, teal=0.08, warm=0.08, temp=0.02)
KO = Look(exposure=0.78, contrast=1.26, lift=0.02, sat=0.35, teal=0.12, warm=0.04, temp=-0.04, gamma=1.08)

# (clip, t0, t1, src, speed, zoom0, zoom1, focus_land, focus_port, look)
CUT = [
    ('40974', 0.00, 1.60, 4.95, 1.0, 1.05, 1.12, (0.5, 0.38), (0.5, 0.42), FIGHT),
    ('40970', 1.60, 2.60, 0.60, 1.0, 1.06, 1.1, (0.5, 0.3), (0.5, 0.36), FIGHT),
    ('40966', 2.60, 4.20, 0.00, 1.6, 1.02, 1.08, (0.55, 0.45), (0.56, 0.45), FIGHT),
    ('40276', 4.20, 5.20, 1.50, 1.8, 1.04, 1.08, (0.5, 0.28), (0.5, 0.33), FIGHT),
    ('40974', 5.20, 6.80, 6.00, 1.0, 1.06, 1.14, (0.5, 0.4), (0.5, 0.42), FIGHT),
    ('40966', 6.80, 8.40, 5.60, 1.6, 1.02, 1.08, (0.55, 0.45), (0.56, 0.45), FIGHT),
    ('40992', 8.40, 10.40, 1.00, 1.0, 1.04, 1.12, (0.45, 0.5), (0.42, 0.48), KO),
    ('40974', 10.40, 12.00, 12.0, 1.0, 1.08, 1.16, (0.5, 0.3), (0.5, 0.36), FIGHT),
]
# HUD: (t, target, damage) — keep in sync with assets/js/reel.js
REEL_HITS = [(0.47, 2, 16), (1.85, 2, 8), (2.05, 2, 8), (3.2, 1, 10), (4.6, 2, 10), (5.35, 1, 14), (6.35, 2, 14), (7.3, 2, 10), (8.4, 2, 100)]

_clips = {}


def clip(cid):
    if cid not in _clips:
        _clips[cid] = Clip(os.path.join(CLIPS, f'{cid}.mp4'))
    return _clips[cid]


def render(kind, W, H):
    fin = Finisher(W, H, seed=9)
    frames = []
    n = int(LEN * FPS)
    for idx in range(n):
        t = idx / FPS
        c = next(c for c in CUT if c[1] <= t < c[2])
        cid, t0, t1, src, sp, z0, z1, fl, fp, look = c
        u = inv(t0, t1, t)
        cl = clip(cid)
        img = cl.at(src + (t - t0) * sp, 'nearest', int(round(sp)) if sp >= 1.5 else 1)
        f = place(img, W, H, z0 + (z1 - z0) * ease_io(u), fl if kind == 'land' else fp, interp=cv2.INTER_AREA)
        f = look(to_f(f))
        # hit flash, matching the HUD
        for th, _, dmg in REEL_HITS:
            d = t - th
            if 0 <= d < 0.12:
                f = f + (0.35 if dmg >= 100 else 0.16) * (1 - d / 0.12)
        frames.append(to_u8(fin.grain_vig(f, idx, 0.006, vig=0.8)))
    return frames


def encode(frames, W, H, base):
    raw = b''.join(fr.tobytes() for fr in frames)
    common = ['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an']
    subprocess.run(common + ['-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', base + '.mp4'], input=raw, check=True)
    subprocess.run(common + ['-c:v', 'libvpx-vp9', '-crf', '39', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', base + '.webm'], input=raw, check=True)
    cv2.imwrite(base + '.jpg', frames[int(0.6 * FPS)], [cv2.IMWRITE_JPEG_QUALITY, 80])


def encode_capture(frames, W, H, path):
    raw = b''.join(fr.tobytes() for fr in frames)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an',
                    '-c:v', 'libvpx-vp9', '-crf', '16', '-b:v', '0', '-g', '1', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4',
                    '-pix_fmt', 'yuv420p', path], input=raw, check=True)


def main():
    args = sys.argv[1:]
    capture = bool(args) and args[0] == 'capture'
    if capture:
        args = args[1:]
    out = os.path.normpath(os.path.join(HERE, '..', 'build', 'site', 'cap')) if capture else OUT
    os.makedirs(out, exist_ok=True)
    for kind in args or ['land', 'port']:
        W, H = (1280, 720) if kind == 'land' else (720, 1280)
        frames = render(kind, W, H)
        if capture:
            encode_capture(frames, W, H, os.path.join(out, f'reel-{kind}.webm'))
        else:
            encode(frames, W, H, os.path.join(out, f'reel-{kind}'))
        print(kind, 'ok')


if __name__ == '__main__':
    main()
