"""cine.py: a small, deterministic finishing engine for real footage.

Everything the edit needs that a browser canvas can't do well:
  * frame-accurate clip access (OpenCV decode) with speed ramps,
    optical-flow slow motion and shutter-accumulated fast motion
  * cover-fit camera moves (push-ins, drift, roll, shake) in one resample
  * a filmic grade (S-curve, teal/orange split-tone, saturation)
  * letterbox viewports that can open to full frame
  * anamorphic flares, light leaks, chromatic aberration, grain, vignette
  * typography rendered once with PIL, animated per frame

All images are float32 BGR in 0..1 at output resolution unless noted.
"""
from collections import OrderedDict
import math
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, 'fonts')


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def inv(a, b, x):
    return clamp((x - a) / (b - a)) if b != a else float(x >= b)


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def ease_out(x, p=3):
    return 1 - (1 - clamp(x)) ** p


def ease_in(x, p=3):
    return clamp(x) ** p


def ease_io(x, p=3):
    x = clamp(x)
    return 0.5 * (2 * x) ** p if x < 0.5 else 1 - 0.5 * (2 - 2 * x) ** p


# ---------------------------------------------------------------- footage
class Clip:
    """Random access to a video file's frames with a small forward cache."""

    def __init__(self, path, cache=16):
        self.path = path
        self.cap = cv2.VideoCapture(path)
        if not self.cap.isOpened():
            raise IOError(path)
        self.fps = self.cap.get(cv2.CAP_PROP_FPS)
        self.n = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
        self.w = int(self.cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        self.h = int(self.cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        self.pos = 0
        self.cache = OrderedDict()
        self.size = cache
        self.flows = OrderedDict()
        self.dis = None

    @property
    def dur(self):
        return self.n / self.fps

    def get(self, i):
        i = int(min(max(i, 0), self.n - 1))
        if i in self.cache:
            self.cache.move_to_end(i)
            return self.cache[i]
        if i < self.pos or i > self.pos + 40:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, i)
            self.pos = i
        f = None
        while self.pos <= i:
            ok, f = self.cap.read()
            if not ok:
                f = self.cache[next(reversed(self.cache))] if self.cache else np.zeros((self.h, self.w, 3), np.uint8)
            self.cache[self.pos] = f
            self.pos += 1
            while len(self.cache) > self.size:
                self.cache.popitem(last=False)
        return f

    def _flow(self, i):
        if i in self.flows:
            return self.flows[i]
        if self.dis is None:
            self.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        k = 0.5
        a = cv2.cvtColor(cv2.resize(self.get(i), None, fx=k, fy=k, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        b = cv2.cvtColor(cv2.resize(self.get(i + 1), None, fx=k, fy=k, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        f = self.dis.calc(a, b, None)
        f = cv2.resize(f, (self.w, self.h), interpolation=cv2.INTER_LINEAR) / k
        self.flows[i] = f
        while len(self.flows) > 4:
            self.flows.popitem(last=False)
        return f

    def at(self, t, mode='flow', shutter=1):
        """Frame at source time t (seconds). mode: 'nearest' | 'blend' | 'flow'.
        shutter > 1 averages that many consecutive source frames (fast-motion blur)."""
        x = t * self.fps
        if shutter > 1:
            i0 = int(round(x))
            acc = np.zeros((self.h, self.w, 3), np.float32)
            for j in range(shutter):
                acc += self.get(i0 - shutter // 2 + j)
            return (acc / shutter).astype(np.uint8)
        i = int(math.floor(x))
        f = x - i
        if mode == 'nearest' or f < 0.04 or f > 0.96:
            return self.get(int(round(x)))
        a, b = self.get(i), self.get(i + 1)
        if mode == 'blend':
            return cv2.addWeighted(a, 1 - f, b, f, 0)
        F = self._flow(i)
        h, w = F.shape[:2]
        gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        wa = cv2.remap(a, gx - f * F[..., 0], gy - f * F[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        wb = cv2.remap(b, gx + (1 - f) * F[..., 0], gy + (1 - f) * F[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        return cv2.addWeighted(wa, 1 - f, wb, f, 0)


class Ramp:
    """Speed ramp. keys: [(t_rel, speed), ...] with linear speed between keys.
    src(t) integrates speed from 0 so ramps never jump."""

    def __init__(self, keys, step=1 / 240):
        self.keys = keys if isinstance(keys, (list, tuple)) else [(0, keys)]
        self.step = step
        end = self.keys[-1][0] + 30
        self.ts = np.arange(0, end, step)
        sp = np.interp(self.ts, [k[0] for k in self.keys], [k[1] for k in self.keys])
        self.cum = np.concatenate([[0], np.cumsum(sp[:-1]) * step])
        self.sp = sp

    def src(self, t):
        return float(np.interp(t, self.ts, self.cum))

    def speed(self, t):
        return float(np.interp(t, self.ts, self.sp))


def place(img, vw, vh, zoom=1.0, focus=(0.5, 0.5), rot=0.0, off=(0.0, 0.0), interp=cv2.INTER_LINEAR):
    """Cover-fit img into a vw x vh viewport with a camera transform, in one warp.
    focus: source point (normalized) that lands at the viewport centre (clamped to keep coverage)."""
    sh, sw = img.shape[:2]
    s = max(vw / sw, vh / sh) * zoom
    # keep the frame covered (account for rotation by a small safety margin)
    margin = 1 + abs(rot) * 1.2
    hw, hh = vw / 2 / s * margin, vh / 2 / s * margin
    fx = min(max(focus[0] * sw, hw), sw - hw) if sw > 2 * hw else sw / 2
    fy = min(max(focus[1] * sh, hh), sh - hh) if sh > 2 * hh else sh / 2
    c, si = math.cos(rot) * s, math.sin(rot) * s
    tx = vw / 2 + off[0] - (c * fx - si * fy)
    ty = vh / 2 + off[1] - (si * fx + c * fy)
    M = np.float32([[c, -si, tx], [si, c, ty]])
    return cv2.warpAffine(img, M, (vw, vh), flags=interp, borderMode=cv2.BORDER_REFLECT)


def to_f(img):
    return img.astype(np.float32) * (1 / 255.0)


def to_u8(img):
    return np.clip(img * 255.0 + 0.5, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- grade
def _curve_lut(lift=0.02, contrast=1.12, gamma=1.0, roll=0.92):
    x = np.linspace(0, 1, 256, dtype=np.float32)
    y = x ** gamma
    y = 0.5 + (y - 0.5) * contrast
    y = y + 0.5 * (contrast - 1) * (y - 0.5) * (1 - np.abs(2 * y - 1))  # extra S in mids
    y = np.clip(y, 0, None)
    y = np.where(y > roll, roll + (1 - roll) * np.tanh((y - roll) / (1 - roll)), y)  # highlight roll-off
    y = lift + (1 - lift) * y
    return np.clip(y, 0, 1)


class Look:
    def __init__(self, exposure=1.0, contrast=1.12, lift=0.025, sat=0.92, teal=0.06, warm=0.07, temp=0.0, tint=0.0, gamma=1.0):
        self.exposure, self.sat, self.teal, self.warm, self.temp, self.tint = exposure, sat, teal, warm, temp, tint
        self.lut = _curve_lut(lift, contrast, gamma)

    def __call__(self, f):
        """f: float32 BGR 0..1 -> graded float32."""
        if self.exposure != 1.0:
            f = f * self.exposure
        if self.temp or self.tint:
            f = f * np.float32([1 - self.temp, 1 + self.tint, 1 + self.temp])  # BGR: warm = less blue, more red
        u = np.clip(f, 0, 1)
        idx = (u * 255).astype(np.uint8)
        f = self.lut[idx]
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)[..., None]
        if self.sat != 1.0:
            f = g + (f - g) * self.sat
        if self.teal or self.warm:
            sh = (1 - g) ** 2
            hi = g ** 2
            f = f + sh * np.float32([self.teal * 1.0, self.teal * 0.35, -self.teal * 0.55]) + hi * np.float32([-self.warm * 0.7, self.warm * 0.12, self.warm])
        return np.clip(f, 0, 1)


# ---------------------------------------------------------------- finishing layers
class Finisher:
    def __init__(self, W, H, seed=3):
        self.W, self.H = W, H
        rng = np.random.default_rng(seed)
        self.grain = []
        for _ in range(6):
            g = rng.normal(0, 1, (H // 2, W // 2)).astype(np.float32)
            g = cv2.GaussianBlur(g, (0, 0), 0.65)
            g = cv2.resize(g, (W, H), interpolation=cv2.INTER_LINEAR)
            self.grain.append(g / g.std())
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        r = np.sqrt(((xx - W / 2) / (W * 0.62)) ** 2 + ((yy - H / 2) / (H * 0.62)) ** 2)
        self.vig = (1 - 0.55 * smooth_arr(np.clip((r - 0.55) / 0.75, 0, 1)))[..., None].astype(np.float32)
        self.xx, self.yy = xx, yy

    def grain_vig(self, f, frame, amount=0.035, vig=1.0):
        g = self.grain[frame % len(self.grain)]
        lum = cv2.cvtColor(np.clip(f, 0, 1), cv2.COLOR_BGR2GRAY)
        w = (0.35 + 0.65 * 4 * lum * (1 - lum))[..., None]
        f = f + g[..., None] * amount * w
        if vig:
            f = f * (1 - (1 - self.vig) * vig)
        return f


def smooth_arr(x):
    return x * x * (3 - 2 * x)


def screen(a, b):
    return 1 - (1 - a) * (1 - b)


def chroma(f, px):
    """lateral chromatic aberration: push red out, blue in (radial would be nicer; horizontal reads fine)."""
    if px < 0.3:
        return f
    H, W = f.shape[:2]
    out = f.copy()
    for c, k in ((2, 1), (0, -1)):
        s = 1 + k * px / (W / 2)
        M = np.float32([[s, 0, (1 - s) * W / 2], [0, s, (1 - s) * H / 2]])
        out[..., c] = cv2.warpAffine(f[..., c], M, (W, H), borderMode=cv2.BORDER_REFLECT)
    return out


def flare(W, H, x, y, strength=1.0, color=(1.0, 0.75, 0.45), length=1.0, thick=1.0):
    """anamorphic streak + core bloom, computed at quarter res and upscaled. returns float32 BGR."""
    w, h = W // 4, H // 4
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = (xx - x / 4) / w, (yy - y / 4) / h
    streak = np.exp(-(dy * h / (2.2 * thick)) ** 2) * np.exp(-np.abs(dx) / (0.35 * length))
    halo = np.exp(-(dx ** 2 + (dy * H / W) ** 2) / 0.004)
    core = np.exp(-(dx ** 2 + (dy * H / W) ** 2) / 0.0004)
    m = (streak * 0.85 + halo * 0.35 + core * 0.9) * strength
    m = cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR)
    col = np.float32(color[::-1])
    out = m[..., None] * col
    # the white-hot centre
    out += (cv2.resize(core * strength, (W, H))[..., None] * 0.6)
    return out


def leak(W, H, t, strength=1.0, hue='warm', seed=0):
    """soft drifting light leak (film burn) at low res. returns float32 BGR."""
    w, h = 54, 96
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xx /= w
    yy /= h
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w, 3), np.float32)
    cols = {'warm': [(1.0, 0.45, 0.12), (1.0, 0.75, 0.35), (0.95, 0.2, 0.08)],
            'cool': [(0.3, 0.55, 1.0), (0.6, 0.85, 1.0), (0.2, 0.3, 0.9)]}[hue]
    for i in range(3):
        cx = rng.uniform(-0.1, 1.1) + 0.25 * math.sin(t * (0.7 + i * 0.3) + i)
        cy = rng.uniform(0.0, 1.0) + 0.2 * math.cos(t * (0.5 + i * 0.4) + i * 2)
        r = rng.uniform(0.25, 0.5)
        m = np.exp(-(((xx - cx) / r) ** 2 + ((yy - cy) / (r * 0.8)) ** 2))
        acc += m[..., None] * np.float32(cols[i][::-1])
    acc = cv2.resize(acc, (W, H), interpolation=cv2.INTER_CUBIC)
    return np.clip(acc * strength, 0, 1)


def motion_blur(f, dx, dy):
    """directional blur along (dx, dy) pixels."""
    L = int(round(math.hypot(dx, dy)))
    if L < 2:
        return f
    k = np.zeros((L, L), np.float32)
    c = (L - 1) / 2
    ang = math.atan2(dy, dx)
    for i in range(L):
        t = i - c
        x, y = int(round(c + t * math.cos(ang))), int(round(c + t * math.sin(ang)))
        k[y, x] = 1
    k /= k.sum()
    return cv2.filter2D(f, -1, k, borderType=cv2.BORDER_REFLECT)


def zoom_blur(f, cx, cy, amount, n=6):
    """radial blur toward (cx, cy): average of scaled copies."""
    if amount < 0.004:
        return f
    H, W = f.shape[:2]
    acc = np.zeros_like(f)
    for i in range(n):
        s = 1 + amount * i / (n - 1)
        M = np.float32([[s, 0, (1 - s) * cx], [0, s, (1 - s) * cy]])
        acc += cv2.warpAffine(f, M, (W, H), borderMode=cv2.BORDER_REFLECT)
    return acc / n


# ---------------------------------------------------------------- type
_font_cache = {}


def font(name, size):
    key = (name, int(size))
    if key not in _font_cache:
        path = name if os.path.isabs(name) else os.path.join(FONTS, name)
        _font_cache[key] = ImageFont.truetype(path, int(size))
    return _font_cache[key]


_text_cache = OrderedDict()


def text_layer(text, fname, size, tracking=0.0, fill=(255, 255, 255), glow=0.0, glow_color=(255, 170, 110), blur=0.0):
    """RGBA float32 (premultiplied) layer of a single line of text. tracking in em."""
    key = (text, fname, round(size, 1), round(tracking, 3), fill, round(glow, 2), glow_color, round(blur, 1))
    if key in _text_cache:
        return _text_cache[key]
    f = font(fname, size)
    sp = tracking * size
    widths = [f.getlength(ch) for ch in text]
    tw = sum(widths) + sp * (len(text) - 1)
    asc, desc = f.getmetrics()
    pad = int(size * 0.6 + glow * 3 + blur * 3)
    Wd, Hd = int(tw + pad * 2), int(asc + desc + pad * 2)
    im = Image.new('L', (Wd, Hd), 0)
    d = ImageDraw.Draw(im)
    x = pad
    for ch, w in zip(text, widths):
        d.text((x, pad), ch, font=f, fill=255)
        x += w + sp
    if blur > 0:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(im).astype(np.float32) / 255.0
    col = np.float32(fill[::-1]) / 255.0
    rgb = a[..., None] * col
    if glow > 0:
        g = cv2.GaussianBlur(a, (0, 0), glow)
        gc = np.float32(glow_color[::-1]) / 255.0
        rgb = rgb + g[..., None] * gc * 0.9 * (1 - a[..., None])
        a = np.clip(a + g * 0.9, 0, 1)
    layer = np.dstack([rgb, a]).astype(np.float32)
    _text_cache[key] = layer
    while len(_text_cache) > 400:
        _text_cache.popitem(last=False)
    return layer


def comp(dst, layer, cx, cy, opacity=1.0, scale=1.0, mode='over'):
    """composite a premultiplied RGBA layer centred at (cx, cy)."""
    if opacity <= 0.002:
        return dst
    if scale != 1.0:
        layer = cv2.resize(layer, None, fx=scale, fy=scale, interpolation=cv2.INTER_LINEAR if scale > 1 else cv2.INTER_AREA)
    h, w = layer.shape[:2]
    H, W = dst.shape[:2]
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    sx0, sy0 = max(0, -x0), max(0, -y0)
    dx0, dy0 = max(0, x0), max(0, y0)
    dx1, dy1 = min(W, x0 + w), min(H, y0 + h)
    if dx1 <= dx0 or dy1 <= dy0:
        return dst
    L = layer[sy0:sy0 + (dy1 - dy0), sx0:sx0 + (dx1 - dx0)]
    rgb, a = L[..., :3] * opacity, L[..., 3:4] * opacity
    region = dst[dy0:dy1, dx0:dx1]
    if mode == 'add':
        dst[dy0:dy1, dx0:dx1] = region + rgb
    else:
        dst[dy0:dy1, dx0:dx1] = region * (1 - a) + rgb
    return dst


def rgba_image(path, max_w=None):
    """load an image (with alpha) as premultiplied float32 BGRA."""
    im = Image.open(path).convert('RGBA')
    if max_w and im.width > max_w:
        im = im.resize((max_w, round(max_w * im.height / im.width)), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255.0
    rgb = a[..., :3][..., ::-1] * a[..., 3:4]
    return np.dstack([rgb, a[..., 3:4]]).astype(np.float32)
