"""Use a supplied intro clip in place of the built-in ident (ident.py).

  python3 ident_clip.py <clip.mp4> <end_seconds> [scale]

Takes the clip up to end_seconds and reframes it for the vertical video: scaled up (default
2.5x), centre-cropped to 1080 wide, and set on black with its top and bottom edges faded, so
anything in the clip's corners (a platform watermark, for one) falls outside the frame.
Resampled to 24 fps.

Writes
  ../build/ext_ident_v.mp4   the picture
  ../build/mix_ext.wav       the clip's sound (level-matched to the built-in ident), then the
                             trailer's mix from the end of the built-in ident on
Master with:
  IDENT_V=../build/ext_ident_v.mp4 MIX=../build/mix_ext.wav OUT=<out.mp4> ./master.sh
"""
import json
import os
import subprocess
import sys

import cv2
import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.normpath(os.path.join(HERE, '..', 'build'))
W, H, FPS, SR = 1080, 1920, 24, 48000


def main():
    clip, end = sys.argv[1], float(sys.argv[2])
    s = float(sys.argv[3]) if len(sys.argv) > 3 else 2.5
    cap = cv2.VideoCapture(clip)
    src_fps = cap.get(cv2.CAP_PROP_FPS)
    frames = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(f)
    n = int(round(end * FPS))
    sh, sw = frames[0].shape[:2]
    bh = int(round(sh * s))
    y0 = (H - bh) // 2
    # soft top and bottom edges on the band
    ramp = np.ones(bh, np.float32)
    e = int(bh * 0.16)
    ramp[:e] = np.linspace(0, 1, e) ** 1.5
    ramp[-e:] = np.linspace(1, 0, e) ** 1.5
    out = os.path.join(BUILD, 'ext_ident_v.mp4')
    ff = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS),
                           '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', out],
                          stdin=subprocess.PIPE)
    for i in range(n):
        t = i / FPS
        f = frames[min(len(frames) - 1, int(round(t * src_fps)))]
        big = cv2.resize(f, (int(round(sw * s)), bh), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
        x0 = (big.shape[1] - W) // 2
        band = big[:, x0:x0 + W]
        soft = cv2.GaussianBlur(band, (0, 0), 2.0)
        band = np.clip(band + 0.6 * (band - soft), 0, 255)          # recover a little edge after the upscale
        img = np.zeros((H, W, 3), np.float32)
        img[y0:y0 + bh] = band * ramp[:, None, None]
        k = min(1.0, (n - i) / 3)                                      # last frames ease to black
        ff.stdin.write((img * k).astype(np.uint8).tobytes())
    ff.stdin.close()
    ff.wait()

    # sound: the clip's audio to end, level-matched, then the mix after the built-in ident
    a = subprocess.run(['ffmpeg', '-v', 'error', '-i', clip, '-t', f'{end}', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                       capture_output=True, check=True).stdout
    x = np.frombuffer(a, np.float32).reshape(-1, 2).copy()
    x = np.pad(x, ((0, max(0, n * SR // FPS - len(x))), (0, 0)))[:n * SR // FPS]
    fo = int(0.12 * SR)
    x[-fo:] *= np.linspace(1, 0, fo)[:, None]
    sr, mix = wavfile.read(os.path.join(BUILD, 'mix.wav'))
    mix = mix.astype(np.float32) / 32768
    ident = json.load(open(os.path.join(BUILD, 'cues.json')))['ident']
    i0 = int(round(ident['dur'] * SR))

    def loudest(y, win=int(0.5 * SR)):
        p = np.convolve((y ** 2).mean(1), np.ones(win) / win, 'valid')
        return np.sqrt(p.max())
    x *= loudest(mix[:i0]) / (loudest(x) + 1e-9)                       # same punch as the built-in ident
    full = np.concatenate([x, mix[i0:]])
    full = full / max(1.0, np.abs(full).max() / 0.89)
    wavfile.write(os.path.join(BUILD, 'mix_ext.wav'), SR, (full * 32767).astype(np.int16))
    print(f'ident clip -> {out} ({n} frames, {n / FPS:.2f}s) + mix_ext.wav ({len(full) / SR:.2f}s)')


if __name__ == '__main__':
    main()
