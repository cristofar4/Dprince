/* VYRA — vertical trailer compositor (1080 × 1920).
   Pure function of time: window.frame(T) paints the frame at T seconds.
   Reuses the website's own renderers (Neon Fist, the camera dive, the WebGL
   ribbon) so the film and the site are literally the same world.          */

import { createGame, createDive, gameState, loadImage } from '../assets/js/scenes.js';
import { initRibbon } from '../assets/js/ribbon.js';

const W = 1080, H = 1920, DUR = 46;
const out = document.getElementById('out');
const ctx = out.getContext('2d');

/* ------------------------------------------------------------------ helpers */
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, v) => clamp((v - a) / (b - a));
const E = {
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inCubic: t => t * t * t,
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutQuart: t => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  outBack: (t, s = 1.7) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  spring: t => (t >= 1 ? 1 : 1 - Math.exp(-5.5 * t) * Math.cos(10 * t)),
  smooth: t => t * t * (3 - 2 * t),
};
const hash = (n, s = 0) => { const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const vnoise = (x, s = 0) => { const i = Math.floor(x), f = x - i; return lerp(hash(i, s), hash(i + 1, s), E.smooth(f)); };
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ORANGE = '#ff5a1f', ORANGE2 = '#ff8a3d';

function glow(c, x, y, r, col) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}
function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function cover(c, img, x, y, w, h, fx = 0.5, fy = 0.5) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  c.drawImage(img, (img.width - sw) * fx, (img.height - sh) * fy, sw, sh, x, y, w, h);
}
const font = (w, s, f = '"Inter Tight"') => `${w} ${s}px ${f}`;
// draw a full-frame layer into a rect, centre-cropped to the rect's aspect
function drawCrop(c, src, x, y, w, h) {
  let sw = src.width, sh = src.width * h / w;
  if (sh > src.height) { sh = src.height; sw = src.height * w / h; }
  c.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, x, y, w, h);
}

/* ------------------------------------------------------------------ assets */
const FONTS = [
  ['Inter Tight', 'inter-tight-latin-wght-normal.woff2', { weight: '100 900' }],
  ['Inter', 'inter-latin-wght-normal.woff2', { weight: '100 900' }],
  ['Anton', 'anton-latin-400-normal.woff2', { weight: '400' }],
  ['Chakra Petch', 'chakra-petch-latin-500-normal.woff2', { weight: '500' }],
  ['Chakra Petch', 'chakra-petch-latin-600-normal.woff2', { weight: '600' }],
  ['Chakra Petch', 'chakra-petch-latin-700-normal.woff2', { weight: '700' }],
  ['JetBrains Mono', 'jetbrains-mono-latin-wght-normal.woff2', { weight: '100 900' }],
];
await Promise.all(FONTS.map(async ([fam, file, d]) => { const f = new FontFace(fam, `url(../assets/fonts/${file})`, d); await f.load(); document.fonts.add(f); }));

const IMG = {
  hero: 'hero-hold', player: 'player-vr', stage: 'stage-alley', p1: 'fighter-onyx', p2: 'fighter-kade',
  f1: 'p-1', f2: 'w-team', f3: 'p-4', f4: 'vr-quest3', f5: 'w-studio', f6: 'p-2', f7: 'w-waves',
};
const SHOTS = ['m_hero', 'm_imm0.3', 'm_imm0.55', 'm_imm0.97', 'm_work0.3', 'm_contact', 'd_hero', 'd_imm0.97', 'd_work0.05'];
const img = {};
await Promise.all([
  ...Object.entries(IMG).map(async ([k, f]) => { img[k] = await loadImage(`../assets/img/${f}.webp`); }),
  ...SHOTS.map(async s => { img[s] = await loadImage(`build/shots/${s}.jpg`); }),
]);
const cues = await fetch('build/cues.json').then(r => r.json());
const RAMP = cues.ramp, HITS = cues.hits;
const CUE = Object.fromEntries(cues.vo.map(c => [c.id, c]));

const game = createGame({ stage: img.stage, p1: img.p1, p2: img.p2 });
const dive = createDive({ player: img.player }, game);

/* ------------------------------------------------------------------ time maps */
const gTime = T => { let s = RAMP[0]; for (const r of RAMP) if (T >= r[0]) s = r; return s[1] + (T - s[0]) * s[2]; };
const diveP = T => { const k = inv(11.0, 18.7, T); return 0.88 * (0.35 * k + 0.65 * k * k); };

/* ------------------------------------------------------------------ hero scene (woman holding the headset) */
const FIG = { w: 2100 };
FIG.h = FIG.w * img.hero.height / img.hero.width;
FIG.x = 540 - 0.52 * FIG.w;
FIG.y = 380;
const LENSES = [[0.4208, 0.7570, 0.0521, -1], [0.6063, 0.7593, 0.05, 1]];
const LM = { x: FIG.x + 0.5136 * FIG.w, y: FIG.y + 0.7582 * FIG.h };   // between the lenses

const heroGlow = (() => {
  const s = 0.25, c = mk(Math.round(img.hero.width * s) + 80, Math.round(img.hero.height * s) + 80), x = c.getContext('2d');
  x.filter = 'blur(18px)'; x.drawImage(img.hero, 40, 40, img.hero.width * s, img.hero.height * s);
  x.filter = 'none'; x.globalCompositeOperation = 'source-in'; x.fillStyle = '#ff6a26'; x.fillRect(0, 0, c.width, c.height);
  return { c, pad: 40 / s };
})();

const rib1 = initRibbon(document.getElementById('rib1'), document.getElementById('fig1'), img.hero);
rib1.state.center = [0.52, 0.30]; rib1.state.radius = 0.205;
const fig1 = document.getElementById('fig1'), ribC1 = document.getElementById('rib1');

const lensSmall = mk(480, 420), lensBig = mk(940, 840);
const DUST = (() => { const r = mulberry(11); return Array.from({ length: 80 }, () => [r(), r(), r(), r()]); })();

function heroBg(c, T, s) {
  c.fillStyle = '#0a0810'; c.fillRect(0, 0, W, H);
  const k = 1 + (s - 1) * 0.25;
  c.save(); c.translate(540, 900); c.scale(k, k); c.translate(-540, -900);
  glow(c, 540, 720, 980, 'rgba(255,92,28,0.40)');
  glow(c, 160, 1560, 820, 'rgba(84,60,255,0.30)');
  glow(c, 980, 260, 620, 'rgba(255,160,70,0.16)');
  // studio light rays
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const a = -0.5 + i * 0.22 + 0.03 * Math.sin(T * 0.4 + i);
    const g = c.createLinearGradient(540, -200, 540 + Math.sin(a) * 1900, 1700);
    g.addColorStop(0, 'rgba(255,170,110,0.10)'); g.addColorStop(1, 'rgba(255,170,110,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(500, -200); c.lineTo(580, -200);
    c.lineTo(540 + Math.sin(a) * 1900 + 160, 1900); c.lineTo(540 + Math.sin(a) * 1900 - 160, 1900); c.fill();
  }
  c.restore();
  // fine grid (the site's blueprint lines)
  c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = 1;
  for (let x = 60; x < W; x += 120) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  for (let y = 0; y < H; y += 120) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  c.restore();
}

function drawLensGame(c, x0, y0, fw, fh, T, gT) {
  const r0 = LENSES[0][2] * fw;
  const big = r0 * 2 > 420;
  const L = big ? lensBig : lensSmall, lc = L.getContext('2d');
  game.draw(lc, L.width, L.height, gT, { fit: 'cover', zoom: 1.5, noHUD: true });
  const sq = L.height, sh = (L.width - sq) / 2;
  for (const [fx, fy, fr, side] of LENSES) {
    const cx = x0 + fx * fw, cy = y0 + fy * fh, r = fr * fw;
    c.save();
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
    c.filter = `blur(${Math.max(0.6, r / 90).toFixed(2)}px) saturate(1.25)`;
    c.drawImage(L, sh + side * sh * 0.6, 0, sq, sq, cx - r, cy - r, r * 2, r * 2);
    c.filter = 'none';
    const v = c.createRadialGradient(cx, cy, r * 0.5, cx, cy, r);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.62)');
    c.fillStyle = v; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    const gl = c.createRadialGradient(cx - r * 0.36, cy - r * 0.42, 0, cx - r * 0.36, cy - r * 0.42, r * 0.55);
    gl.addColorStop(0, 'rgba(255,255,255,0.42)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gl; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    c.restore();
  }
}

/* cam: layer point (fx,fy) lands on screen (sx,sy) at scale s */
function heroScene(c, cam, T, o = {}) {
  heroBg(c, T, cam.s);
  const tr = (x, y) => [(x - cam.fx) * cam.s + cam.sx, (y - cam.fy) * cam.s + cam.sy];
  const [x0, y0] = tr(FIG.x, FIG.y), fw = FIG.w * cam.s, fh = FIG.h * cam.s;
  // rim glow
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.55 + 0.1 * Math.sin(T * 2.2);
  const gp = heroGlow.pad * fw / img.hero.width;
  c.drawImage(heroGlow.c, x0 - gp, y0 - gp, fw + gp * 2, fh + gp * 2);
  c.restore();
  c.drawImage(img.hero, x0, y0, fw, fh);
  drawLensGame(c, x0, y0, fw, fh, T, T * 1.0 + 3.2);
  // dust motes in front
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const [a, b, z, d] of DUST) {
    const zz = 0.4 + z * 1.6;
    let x = ((a * 1300 + T * 14 * zz) % 1300) - 110, y = (((b * 2100 - T * 22 * zz) % 2100) + 2100) % 2100 - 90;
    [x, y] = [(x - cam.fx) * (1 + (cam.s - 1) * zz * 0.6) + cam.sx, (y - cam.fy) * (1 + (cam.s - 1) * zz * 0.6) + cam.sy];
    c.fillStyle = `rgba(255,205,170,${0.22 * d})`; c.beginPath(); c.arc(x, y, 0.8 + zz * 1.4, 0, Math.PI * 2); c.fill();
  }
  c.restore();
  // ground the cut-out
  const yb = y0 + fh;
  const g = c.createLinearGradient(0, yb - 260 * cam.s, 0, yb);
  g.addColorStop(0, 'rgba(10,8,16,0)'); g.addColorStop(1, 'rgba(10,8,16,1)');
  c.fillStyle = g; c.fillRect(0, yb - 260 * cam.s, W, 260 * cam.s + 2);
  c.fillStyle = '#0a0810'; c.fillRect(0, yb, W, H);
  // ribbon (WebGL) wraps behind her head
  if ((o.ribbon ?? 1) > 0) {
    Object.assign(fig1.style, { left: x0 + 'px', top: y0 + 'px', width: fw + 'px', height: fh + 'px' });
    rib1.state.alpha = o.ribbon ?? 1;
    rib1.state.reveal = o.reveal ?? 1;
    rib1.state.mx = 0.25 * Math.sin(T * 0.45); rib1.state.my = 0.15 * Math.sin(T * 0.31);
    rib1.render(T * 1.15 + 2);
    c.drawImage(ribC1, 0, 0);
  }
}

/* ------------------------------------------------------------------ feed (generic brands you scroll past) */
const CARD = { x: 60, y: 210, w: 960, h: 1500, r: 46, pitch: 1540 };
const ADS = [
  ['f1', 'NEW SEASON.\nNEW YOU.', 'Shop the collection'], ['f2', 'UP TO 50% OFF', 'Limited time only'],
  ['f3', 'THE BEST JUST\nGOT BETTER', 'Learn more'], ['f4', 'DOWNLOAD\nTHE APP', 'Get started'],
  ['f5', 'FREE SHIPPING*', '*Terms apply'], ['f6', 'YOU DESERVE\nTHIS', 'Shop now'], ['f7', 'BIGGER. FASTER.\nMORE.', 'Learn more'],
];
const adCards = ADS.map(([k, head, cta]) => {
  const c = mk(CARD.w, CARD.h), x = c.getContext('2d');
  rrect(x, 0, 0, CARD.w, CARD.h, CARD.r); x.clip();
  x.fillStyle = '#18181b'; x.fillRect(0, 0, CARD.w, CARD.h);
  x.filter = 'grayscale(0.92) brightness(0.72) contrast(0.9)';
  cover(x, img[k], 0, 0, CARD.w, 1050, 0.5, 0.35);
  x.filter = 'none';
  x.fillStyle = 'rgba(255,255,255,0.55)'; x.font = font(500, 26, '"Inter"'); x.fillText('Sponsored', 48, 1110);
  x.fillStyle = '#e8e8ea'; x.font = font(800, 76, '"Inter"');
  head.split('\n').forEach((l, i) => x.fillText(l, 48, 1200 + i * 84));
  rrect(x, 48, 1360, 330, 84, 42); x.fillStyle = '#3a3a3f'; x.fill();
  x.fillStyle = '#cfcfd4'; x.font = font(600, 30, '"Inter"'); x.fillText(cta, 82, 1412);
  x.fillStyle = 'rgba(255,255,255,0.4)'; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(860 + i * 22, 1110 - 9, 5, 0, 7); x.fill(); }
  return c;
});
const feedL = mk(W, H), feedX = feedL.getContext('2d');
const heroL = mk(W, H), heroX = heroL.getContext('2d');
const closeL = mk(W, H), closeX = closeL.getContext('2d');
const FEED_N = ADS.length + 1;  // index of the card we stop on
const FEED_D = FEED_N * CARD.pitch;

function feedScroll(T) {
  const k = inv(4.75, 6.2, T);
  let s = FEED_D * E.inOutCubic(k);
  if (T > 6.2) s = FEED_D - 70 * Math.sin((T - 6.2) * 20) * Math.exp(-(T - 6.2) * 9);
  return s;
}
function closeZoom(T) {
  if (T < 6.55) return 1.6;
  if (T < 7.85) return lerp(1.6, 1.78, E.inOutCubic(inv(6.55, 7.85, T)));
  return lerp(1.78, 3.5, E.inExpo(inv(7.85, 8.3, T)));
}
function drawClose(T) {
  heroScene(closeX, { s: closeZoom(T), fx: LM.x, fy: LM.y, sx: 540, sy: 960 }, T, { ribbon: 1 });
}

function segFeed(T) {
  // hero frame shrinks into the first card, the feed whips past, stops on ours
  const s = feedScroll(T);
  const v = (feedScroll(T) - feedScroll(T - 1 / 120)) * 120;
  const blur = Math.abs(v) / 60 * 0.65;
  const n = clamp(Math.round(blur / 7), 1, 18);
  const shrink = E.outExpo(inv(4.6, 4.95, T));
  const needHero = s < CARD.pitch + 400;
  const needClose = s > FEED_D - CARD.pitch - 400;
  if (needHero) heroScene(heroX, { s: 1.09, fx: 540, fy: 900, sx: 540, sy: 900 }, T, { ribbon: 1 });
  if (needClose) drawClose(T);
  feedX.fillStyle = '#060509'; feedX.fillRect(0, 0, W, H);
  feedX.save(); feedX.globalCompositeOperation = 'lighter';
  for (let j = 0; j < n; j++) {
    const off = n > 1 ? blur * (j / (n - 1) - 0.5) : 0;
    feedX.globalAlpha = 1 / n;
    for (let i = 0; i <= FEED_N; i++) {
      let x = CARD.x, y = CARD.y + i * CARD.pitch - s - off, w = CARD.w, h = CARD.h, r = CARD.r;
      if (i === 0) { x = lerp(0, CARD.x, shrink); y = lerp(0, CARD.y, shrink) - s - off; w = lerp(W, CARD.w, shrink); h = lerp(H, CARD.h, shrink); r = lerp(0, CARD.r, shrink); }
      if (y > H || y + h < 0) continue;
      feedX.save(); rrect(feedX, x, y, w, h, r); feedX.clip();
      if (i === 0) drawCrop(feedX, heroL, x, y, w, h);
      else if (i === FEED_N) drawCrop(feedX, closeL, x, y, w, h);
      else feedX.drawImage(adCards[i - 1], x, y, w, h);
      feedX.restore();
    }
  }
  feedX.restore();
  ctx.drawImage(feedL, 0, 0);
}

function segClose(T) {
  // our card snaps full-frame; the lenses glow; whip-zoom into them
  drawClose(T);
  const e = E.outExpo(inv(6.2, 6.55, T));
  const s = feedScroll(T) - FEED_D;
  const x = lerp(CARD.x, 0, e), y = lerp(CARD.y, 0, e) - s, w = lerp(CARD.w, W, e), h = lerp(CARD.h, H, e);
  ctx.fillStyle = '#060509'; ctx.fillRect(0, 0, W, H);
  ctx.save(); rrect(ctx, x, y, w, h, lerp(CARD.r, 0, e)); ctx.clip();
  drawCrop(ctx, closeL, x, y, w, h);
  ctx.restore();
  // zoom blur on the whip
  const wz = inv(7.95, 8.3, T);
  if (wz > 0) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 1; i <= 4; i++) {
      const k = 1 + i * 0.05 * wz;
      ctx.globalAlpha = 0.16 * wz;
      ctx.drawImage(closeL, 540 - 540 * k, 960 - 960 * k, W * k, H * k);
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ the VYRA mark */
const MARK = new Path2D('M8 22c0-4 3-7 7-7h34c4 0 7 3 7 7v13c0 6-4 11-10 11h-6l-6-7-6 7h-6C12 46 8 41 8 35z');
const EYES = [[22, 30], [42, 30]], EYE_R = 5.5;
function drawMark(c, ax, ay, fxu, fyu, k, rot, o = {}) {
  c.save();
  c.translate(ax, ay); c.rotate(rot); c.scale(k, k); c.translate(-fxu, -fyu);
  if (o.split) {
    c.save(); c.globalCompositeOperation = 'lighter';
    c.translate(-o.split / k, 0); c.fillStyle = 'rgba(255,0,70,0.55)'; c.fill(MARK);
    c.translate(2 * o.split / k, 0); c.fillStyle = 'rgba(0,170,255,0.55)'; c.fill(MARK);
    c.restore();
  }
  const g = c.createLinearGradient(8, 15, 56, 46);
  g.addColorStop(0, '#ff8a3d'); g.addColorStop(1, '#ff3d0f');
  c.shadowColor = 'rgba(255,90,30,0.75)'; c.shadowBlur = o.glow ?? 60;
  c.fillStyle = g; c.fill(MARK);
  c.shadowBlur = 0;
  // top sheen
  const sh = c.createLinearGradient(0, 15, 0, 30);
  sh.addColorStop(0, 'rgba(255,255,255,0.28)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = sh; c.fill(MARK);
  const blink = o.blink ?? 1;
  c.fillStyle = '#fff';
  for (const [ex, ey] of EYES) { c.beginPath(); c.ellipse(ex, ey, EYE_R, EYE_R * blink, 0, 0, Math.PI * 2); c.fill(); }
  c.restore();
}
const markMask = (() => { const c = mk(512, 512), x = c.getContext('2d'); x.scale(8, 8); x.fill(MARK); return c; })();
const rib2 = initRibbon(document.getElementById('rib2'), document.getElementById('fig2'), markMask);
rib2.state.center = [0.5, 0.47]; rib2.state.radius = 1.0;
const fig2 = document.getElementById('fig2'), ribC2 = document.getElementById('rib2');
function markRibbon(c, ax, ay, k, T, alpha, reveal) {
  if (alpha <= 0.001) return;
  Object.assign(fig2.style, { left: ax - 32 * k + 'px', top: ay - 30 * k + 'px', width: 64 * k + 'px', height: 64 * k + 'px' });
  rib2.state.alpha = alpha; rib2.state.reveal = reveal;
  rib2.state.mx = 0.2 * Math.sin(T * 0.6); rib2.state.my = -0.4 + 0.1 * Math.sin(T * 0.4);
  rib2.render(T * 1.3);
  c.drawImage(ribC2, 0, 0);
}
function wordmark(c, x, y, size, T0, T, o = {}) {
  const k = E.outExpo(inv(T0, T0 + 0.8, T));
  if (k <= 0) return;
  c.save();
  c.font = font(800, size); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.letterSpacing = `${lerp(size * 0.45, size * 0.02, k)}px`;
  c.globalAlpha = (o.alpha ?? 1) * clamp(k * 1.6);
  const b = lerp(18, 0, k);
  if (b > 0.3) c.filter = `blur(${b.toFixed(1)}px)`;
  const g = c.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#ffd9c2');
  c.fillStyle = g; c.fillText('VYRA', x + size * 0.01, y);
  c.restore();
}
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&/<>';
function scramble(text, k, seed) {
  const n = text.length, done = Math.floor(n * k);
  let s = '';
  for (let i = 0; i < n; i++) s += i < done || text[i] === ' ' ? text[i] : GLYPHS[Math.floor((hash(i, seed) * 0.5 + 0.5) * GLYPHS.length)];
  return s;
}

function segSting(T) {
  ctx.fillStyle = '#07060b'; ctx.fillRect(0, 0, W, H);
  glow(ctx, 540, 860, 900, `rgba(255,80,25,${0.28 * E.outCubic(inv(8.3, 9.2, T))})`);
  const a = E.outExpo(inv(8.3, 9.05, T));
  let k = Math.exp(lerp(Math.log(68), Math.log(8.6), a));
  let ax = 540, ay = lerp(960, 820, a), fxu = 32, fyu = 30;
  const rot = lerp(-0.12, 0, a);
  // push through the right eye
  const pz = E.inCubic(inv(10.45, 11.0, T));
  if (pz > 0) { k = k * Math.exp(Math.log(420 / 8.6) * pz); fxu = lerp(32, 42, E.outCubic(inv(10.45, 10.8, T))); ay = lerp(820, 960, E.outCubic(inv(10.45, 10.8, T))); }
  // light streaks orbiting into the mark
  const ls = inv(8.35, 9.9, T);
  if (ls > 0 && ls < 1) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const rr = lerp(900 - i * 60, 260, E.outCubic(ls)), ry = rr * (0.28 + 0.05 * i);
      const head = i * 0.9 + ls * (5 + i * 0.4), span = 1.6;
      const fade = Math.sin(Math.PI * ls);
      ctx.save(); ctx.translate(540, 820); ctx.rotate(-0.35 + i * 0.42);
      for (let sgi = 0; sgi < 18; sgi++) {
        const t0 = head - span * (sgi / 18), t1 = head - span * ((sgi + 1) / 18);
        ctx.strokeStyle = `rgba(255,${150 + i * 12},${80 + i * 10},${(1 - sgi / 18) * 0.7 * fade})`;
        ctx.lineWidth = (10 - i) * (1 - sgi / 18) + 1;
        ctx.beginPath(); ctx.ellipse(0, 0, rr, ry, 0, t1, t0); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  // ribbon behind/around the mark
  const ra = inv(8.8, 9.3, T) * (1 - inv(10.45, 10.65, T));
  const split = 34 * (1 - inv(8.3, 8.5, T));
  const blinkK = T > 9.95 && T < 10.15 ? 1 - Math.sin(Math.PI * inv(9.95, 10.15, T)) * 0.92 : 1;
  drawMark(ctx, ax, ay, fxu, fyu, k, rot, { split, blink: blinkK, glow: 50 });
  // its far half is masked out where the mark is, so it reads as wrapping around it
  if (pz === 0) markRibbon(ctx, ax, ay, k, T, ra, E.outCubic(inv(8.8, 10.0, T)));
  // wordmark + line
  const wa = 1 - inv(10.45, 10.6, T);
  if (wa > 0) {
    wordmark(ctx, 540, 1105, 196, 8.85, T, { alpha: wa });
    const sk = inv(9.35, 9.95, T);
    if (sk > 0) {
      ctx.save(); ctx.globalAlpha = wa * clamp(sk * 3);
      ctx.font = font(500, 28, '"JetBrains Mono"'); ctx.letterSpacing = '12px'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(scramble('CREATIVE DIGITAL STUDIO', sk, Math.floor(T * 30)), 552, 1236);
      ctx.restore();
    }
  }
  // the eye whites the screen as we pass through
  if (pz > 0.75) { ctx.fillStyle = `rgba(255,255,255,${inv(0.75, 1, pz)})`; ctx.fillRect(0, 0, W, H); }
  // orange cut frame
  const cut = 1 - inv(8.3, 8.42, T);
  if (cut > 0) { ctx.fillStyle = `rgba(255,120,60,${0.5 * cut})`; ctx.fillRect(0, 0, W, H); }
}

/* ------------------------------------------------------------------ the dive */
const GAME_OPTS = { fit: 'contain', follow: 1, noHUD: true, noText: true, noFade: true, raw: true, reflect: 1 };
function segDive(T) {
  const p = diveP(T);
  dive.draw(ctx, W, H, p, T, gTime(T), { game: { ...GAME_OPTS, zoom: 1.6, yOffset: 70 } });
  const wf = 1 - inv(11.0, 11.4, T);
  if (wf > 0) { ctx.fillStyle = `rgba(255,255,255,${wf})`; ctx.fillRect(0, 0, W, H); }
}

/* ------------------------------------------------------------------ Neon Fist (vertical cut) */
const SHOTS_K = [ // T, zoom, yOffset
  [19.0, 1.38, 10], [20.1, 1.26, 10], [21.0, 1.32, 15], [24.8, 1.4, 15], [25.7, 1.85, -10], [26.53, 2.3, -40],
  [27.4, 1.36, 15], [29.85, 1.42, 15], [30.45, 2.05, -30], [31.3, 1.5, 10], [34.0, 1.32, 10],
];
function shot(T) {
  let i = 0; while (i < SHOTS_K.length - 2 && T >= SHOTS_K[i + 1][0]) i++;
  const [t0, z0, y0] = SHOTS_K[i], [t1, z1, y1] = SHOTS_K[i + 1];
  const k = E.inOutCubic(inv(t0, t1, T));
  let z = lerp(z0, z1, k);
  for (const [th, kind] of HITS) if (T >= th) z *= 1 + { jab: 0.035, heavy: 0.07, super: 0.14, ko: 0.18 }[kind] * Math.exp(-(T - th) * 11);
  // after the K.O. hold on the winner
  const fm = E.inOutCubic(inv(31.0, 32.2, T));
  return { z, y: lerp(y0, y1, k), ...(fm > 0 ? { focusX: 640, focusMix: fm } : {}) };
}
function bigText(text, k, o = {}) {
  if (k <= 0 || k >= 1) return;
  const size = o.size || 200, y = o.y ?? 900;
  const inK = clamp(k / 0.14), outK = inv(0.84, 1, k);
  const s = lerp(o.from || 2.4, 1, E.outBack(inK, 1.4)) * (1 + 0.04 * k);
  ctx.save();
  ctx.translate(540, y); ctx.rotate(o.rot || 0); ctx.scale(s, s);
  ctx.globalAlpha = (1 - outK) * clamp(inK * 4);
  ctx.font = `400 ${size}px "Anton", Impact, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (o.track) ctx.letterSpacing = o.track + 'px';
  ctx.lineWidth = size * 0.09; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(text, 0, 0);
  const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
  (o.grad || ['#fff6d6', '#ffb02e', '#ff4d12']).forEach((cc, i, a) => g.addColorStop(i / (a.length - 1), cc));
  ctx.fillStyle = g; ctx.shadowColor = o.glow || 'rgba(255,100,20,0.95)'; ctx.shadowBlur = size * 0.22;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
function hpBar(x, y, w, hp, chip, side, name, T) {
  const h = 30, sk = 16;
  ctx.save();
  const path = (ww) => { ctx.beginPath(); if (side < 0) { ctx.moveTo(x, y); ctx.lineTo(x + ww, y); ctx.lineTo(x + ww - sk, y + h); ctx.lineTo(x - sk, y + h); } else { ctx.moveTo(x + w - ww, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w + sk, y + h); ctx.lineTo(x + w - ww + sk, y + h); } ctx.closePath(); };
  path(w); ctx.fillStyle = 'rgba(10,8,16,0.75)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
  // bars fill from the outside in (centre = timer)
  const f = (v) => w * v / 100;
  const pathFrom = ww => { ctx.beginPath(); if (side < 0) { ctx.moveTo(x + w - ww, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - sk, y + h); ctx.lineTo(x + w - ww - sk, y + h); } else { ctx.moveTo(x, y); ctx.lineTo(x + ww, y); ctx.lineTo(x + ww + sk, y + h); ctx.lineTo(x + sk, y + h); } ctx.closePath(); };
  pathFrom(f(chip)); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
  pathFrom(f(hp));
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (side < 0) { g.addColorStop(0, '#ffd166'); g.addColorStop(1, '#ff6a1a'); } else { g.addColorStop(0, '#9ee8ff'); g.addColorStop(1, '#2a7bff'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.font = font(700, 34, '"Chakra Petch"'); ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
  ctx.textAlign = side < 0 ? 'left' : 'right';
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 8;
  ctx.fillText(name, side < 0 ? x : x + w, y + h + 10);
  ctx.restore();
}
function gameHUD(T, g) {
  const a = E.outExpo(inv(19.25, 19.8, T)) * (1 - inv(33.6, 34.0, T));
  if (a <= 0) return;
  const S = gameState(Math.max(0, g)), C = gameState(Math.max(0, g - 0.55));
  ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * -40);
  hpBar(70, 360, 380, S.hp1, C.hp1, -1, 'ONYX', T);
  hpBar(630, 360, 380, S.hp2, C.hp2, 1, 'KADE', T);
  ctx.font = '400 64px "Anton"'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(255,90,30,0.9)'; ctx.shadowBlur = 20;
  ctx.fillText(String(S.timer), 540, 378);
  ctx.restore();
}
const fx1 = mk(W, H), fx1c = fx1.getContext('2d');
function segGame(T) {
  const g = gTime(T), sh = shot(T);
  game.draw(ctx, W, H, g, { ...GAME_OPTS, zoom: sh.z, yOffset: sh.y, focusX: sh.focusX, focusMix: sh.focusMix });
  // slow-mo: cinematic contrast + teal/orange split
  const slow = Math.max(...[[25.7, 27.2], [29.85, 31.1]].map(([a, b]) => Math.min(inv(a - 0.15, a, T), 1 - inv(b - 0.1, b + 0.2, T))));
  if (slow > 0) {
    ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.5 * slow;
    const gg = ctx.createLinearGradient(0, 0, W, H); gg.addColorStop(0, '#1e6bff'); gg.addColorStop(1, '#ff6a1a');
    ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  // impact accents
  for (const [th, kind] of HITS) {
    const d = T - th;
    if (d < 0 || d > 0.4) continue;
    if (kind !== 'jab' && d < 0.22) {  // radial smear
      fx1c.clearRect(0, 0, W, H); fx1c.drawImage(out, 0, 0);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const amt = 1 - d / 0.22;
      for (let i = 1; i <= 3; i++) { const k = 1 + i * 0.025 * amt; ctx.globalAlpha = 0.14 * amt; ctx.drawImage(fx1, 540 - 540 * k, 960 - 960 * k, W * k, H * k); }
      ctx.restore();
    }
    if ((kind === 'super' || kind === 'ko') && d < 3.5 / 60) {   // anime impact frames (stark, then ink-red)
      game.draw(fx1c, W, H, g, { ...GAME_OPTS, zoom: sh.z, yOffset: sh.y, noFlash: true });
      ctx.save();
      ctx.filter = d < 1.5 / 60 ? 'grayscale(1) contrast(5) brightness(1.4) invert(1)' : 'grayscale(1) contrast(3) brightness(1.3) sepia(1) saturate(7) hue-rotate(-30deg)';
      ctx.drawImage(fx1, 0, 0);
      ctx.restore();
    }
  }
  gameHUD(T, g);
  // announcer type
  bigText('ROUND 1', inv(19.1, 20.1, T), { size: 170, y: 880, from: 2.6, track: 6 });
  bigText('FIGHT!', inv(20.12, 21.0, T), { size: 300, y: 900, from: 3.2, rot: -0.05 });
  bigText('SUPER', inv(24.95, 26.55, T), { size: 150, y: 640, from: 1.8, grad: ['#ffffff', '#7fe6ff', '#2a7bff'], glow: 'rgba(60,180,255,0.95)', track: 8 });
  bigText('K.O.', inv(31.12, 33.0, T), { size: 380, y: 860, from: 4, rot: -0.05 });
  bigText('ONYX WINS', inv(32.45, 33.95, T), { size: 120, y: 1170, from: 1.6, grad: ['#ffffff', '#ffe0b8'], track: 4 });
  for (const [t0, n] of [[22.27, 3], [30.45, 3]]) {
    const k = T - t0;
    if (k < 0 || k > 1.2) continue;
    ctx.save(); ctx.globalAlpha = 1 - inv(0.9, 1.2, k);
    const pop = 1 + 0.5 * (1 - E.outBack(clamp(k / 0.22)));
    ctx.translate(86, 700); ctx.scale(pop, pop);
    ctx.font = '400 120px "Anton"'; ctx.fillStyle = '#ffd166'; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 10;
    ctx.textBaseline = 'alphabetic'; ctx.strokeText(String(n), 0, 0); ctx.fillText(String(n), 0, 0);
    ctx.font = font(700, 40, '"Chakra Petch"'); ctx.fillStyle = '#fff'; ctx.lineWidth = 7;
    ctx.strokeText('HIT COMBO', 72, -14); ctx.fillText('HIT COMBO', 72, -14);
    ctx.restore();
  }
  const fl = 1 - inv(19.0, 19.12, T);
  if (fl > 0) { ctx.fillStyle = `rgba(255,246,236,${fl})`; ctx.fillRect(0, 0, W, H); }
}

/* ------------------------------------------------------------------ the studio (real site footage) */
function browserWin(shot, w) {
  const s = w / img[shot].width, h = Math.round(img[shot].height * s) + 44;
  const c = mk(w, h), x = c.getContext('2d');
  rrect(x, 0, 0, w, h, 22); x.clip();
  x.fillStyle = '#1b1a21'; x.fillRect(0, 0, w, 44);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((cc, i) => { x.fillStyle = cc; x.beginPath(); x.arc(24 + i * 20, 22, 6, 0, 7); x.fill(); });
  rrect(x, w / 2 - 130, 10, 260, 24, 12); x.fillStyle = 'rgba(255,255,255,0.08)'; x.fill();
  x.fillStyle = 'rgba(255,255,255,0.6)'; x.font = font(500, 14, '"Inter"'); x.textAlign = 'center'; x.fillText('vyra.studio', w / 2, 27);
  x.drawImage(img[shot], 0, 44, w, h - 44);
  const b = mk(w, h), bx = b.getContext('2d'); bx.filter = 'blur(5px) brightness(0.6)'; bx.drawImage(c, 0, 0);
  return { c, b };
}
const WINS = [
  { s: 'd_work0.05', x: 420, y: 150, w: 760, r: 0.07, d: 0.35 },
  { s: 'd_hero', x: -240, y: 1240, w: 820, r: -0.09, d: 0.45 },
  { s: 'd_imm0.97', x: 560, y: 470, w: 760, r: 0.08, d: 0.8 },
].map(o => ({ ...o, ...browserWin(o.s, o.w) }));
const PHONE = { sw: 480, sh: 1039, bz: 15 };
const SCREENS = [['m_hero', 34.0], ['m_imm0.3', 35.0], ['m_imm0.55', 35.9], ['m_imm0.97', 36.8], ['m_work0.3', 37.7], ['m_contact', 38.6]];
const CHIPS = [
  [34.55, 'Live Island navbar', 'morphs as you scroll', -1, 560],
  [35.25, 'Game inside the lens', 'real-time, in the hero', 1, 760],
  [36.15, 'Camera-dive scroll', 'speed-ramped, 60 fps', -1, 980],
  [37.05, 'Playable fight scene', 'original characters', 1, 1180],
];
const phoneL = mk(PHONE.sw, PHONE.sh), phoneX = phoneL.getContext('2d');
function phoneScreen(T) {
  let i = 0; while (i < SCREENS.length - 1 && T >= SCREENS[i + 1][1]) i++;
  const [cur, t0] = SCREENS[i];
  const k = E.inOutCubic(inv(t0, t0 + 0.36, T));
  phoneX.fillStyle = '#000'; phoneX.fillRect(0, 0, PHONE.sw, PHONE.sh);
  if (i > 0 && k < 1) {
    const prev = SCREENS[i - 1][0];
    const n = 5, v = Math.sin(Math.PI * k) * 120;
    phoneX.save(); phoneX.globalCompositeOperation = 'lighter';
    for (let j = 0; j < n; j++) {
      const o = v * (j / (n - 1) - 0.5); phoneX.globalAlpha = 1 / n;
      phoneX.drawImage(img[prev], 0, -k * PHONE.sh + o, PHONE.sw, PHONE.sh);
      phoneX.drawImage(img[cur], 0, (1 - k) * PHONE.sh + o, PHONE.sw, PHONE.sh);
    }
    phoneX.restore();
  } else phoneX.drawImage(img[cur], 0, 0, PHONE.sw, PHONE.sh);
}
function segStudio(T) {
  const lt = T - 34.0;
  ctx.fillStyle = '#09080d'; ctx.fillRect(0, 0, W, H);
  glow(ctx, 540, 860, 1000, 'rgba(255,90,30,0.30)');
  glow(ctx, 900, 1600, 700, 'rgba(70,80,255,0.22)');
  // floating desktop windows (depth of field)
  for (const o of WINS) {
    const e = E.outExpo(inv(34.0, 34.9, T));
    const y = o.y - lt * 40 * o.d + (1 - e) * 500 * o.d;
    ctx.save(); ctx.globalAlpha = e * 0.9; ctx.translate(o.x + o.w / 2, y + o.c.height / 2); ctx.rotate(o.r + 0.01 * Math.sin(T * 0.5 + o.d * 6));
    ctx.drawImage(o.d > 0.6 ? o.c : o.b, -o.w / 2, -o.c.height / 2); ctx.restore();
  }
  // the phone
  const ent = E.outExpo(inv(34.0, 34.8, T));
  const push = E.inCubic(inv(38.95, 40.0, T));
  const pr = lerp(-0.34, -0.05, ent) + 0.015 * Math.sin(T * 0.9) * (1 - push) + 0.05 * push;
  const s = Math.exp(Math.log(3.3) * push);
  const cx = 540, cy = 925 + (1 - ent) * 1500 + 10 * Math.sin(T * 1.1) * (1 - push);
  phoneScreen(T);
  const pw = PHONE.sw + PHONE.bz * 2, ph = PHONE.sh + PHONE.bz * 2;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(pr); ctx.scale(s, s);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 40;
  rrect(ctx, -pw / 2, -ph / 2, pw, ph, 80); ctx.fillStyle = '#121116'; ctx.fill(); ctx.restore();
  rrect(ctx, -pw / 2, -ph / 2, pw, ph, 80); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.stroke();
  ctx.save(); rrect(ctx, -PHONE.sw / 2, -PHONE.sh / 2, PHONE.sw, PHONE.sh, 64); ctx.clip();
  ctx.drawImage(phoneL, -PHONE.sw / 2, -PHONE.sh / 2);
  const gl = ctx.createLinearGradient(-PHONE.sw / 2, -PHONE.sh / 2, PHONE.sw / 2, PHONE.sh / 2);
  gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.45, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = gl; ctx.fillRect(-PHONE.sw / 2, -PHONE.sh / 2, PHONE.sw, PHONE.sh);
  ctx.restore();
  ctx.restore();
  // keep the caption zone legible
  const cz = ctx.createLinearGradient(0, 1380, 0, 1760);
  cz.addColorStop(0, 'rgba(9,8,13,0)'); cz.addColorStop(1, `rgba(9,8,13,${0.85 * (1 - push)})`);
  ctx.fillStyle = cz; ctx.fillRect(0, 1380, W, 540);
  // feature chips
  for (const [t0, title, sub, side, y] of CHIPS) {
    const k = E.outBack(clamp((T - t0) / 0.5), 1.6), fo = 1 - inv(38.7, 39.1, T);
    if (T < t0 || fo <= 0) continue;
    const w = 380, h = 112, x = side < 0 ? 70 : W - 70 - w - 60;
    ctx.save(); ctx.globalAlpha = clamp((T - t0) / 0.2) * fo;
    ctx.translate(x + w / 2, y + h / 2); ctx.scale(k, k); ctx.translate(-w / 2, -h / 2);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
    rrect(ctx, 0, 0, w, h, 30); ctx.fillStyle = 'rgba(22,20,28,0.86)'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.stroke();
    rrect(ctx, 18, 22, 68, 68, 20); const ig = ctx.createLinearGradient(18, 22, 86, 90); ig.addColorStop(0, ORANGE2); ig.addColorStop(1, ORANGE); ctx.fillStyle = ig; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(52, 56, 9, 0, 7); ctx.fill();
    ctx.font = font(650, 31); ctx.fillStyle = '#fff'; ctx.fillText(title, 104, 52);
    ctx.font = font(500, 19, '"JetBrains Mono"'); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillText(sub.toUpperCase(), 104, 84);
    ctx.restore();
  }
  // whip-in from the fight
  const wi = 1 - E.outCubic(inv(34.0, 34.25, T));
  if (wi > 0) { ctx.fillStyle = `rgba(255,248,240,${wi * 0.8})`; ctx.fillRect(0, 0, W, H); }
}

/* ------------------------------------------------------------------ end card */
function segEnd(T) {
  ctx.fillStyle = '#07060b'; ctx.fillRect(0, 0, W, H);
  const br = 1 + 0.05 * Math.sin(T * 1.6);
  glow(ctx, 540, 720, 920 * br, 'rgba(255,85,25,0.42)');
  glow(ctx, 540, 1700, 900, 'rgba(70,60,255,0.18)');
  const a = E.outBack(clamp((T - 40.0) / 0.7), 1.3);
  const k = 7.4 * lerp(0.55, 1, a), ay = 700 + 8 * Math.sin(T * 1.3);
  const blink = T > 43.4 && T < 43.58 ? 1 - Math.sin(Math.PI * inv(43.4, 43.58, T)) * 0.92 : 1;
  drawMark(ctx, 540, ay, 32, 30, k, 0, { blink, glow: 70 });
  markRibbon(ctx, 540, ay, k, T, inv(40.05, 40.4, T), E.outCubic(inv(40.05, 41.3, T)));
  wordmark(ctx, 540, 1010, 190, 40.25, T);
  const tg = E.outExpo(inv(40.7, 41.4, T));
  if (tg > 0) {
    ctx.save(); ctx.globalAlpha = tg; ctx.translate(0, (1 - tg) * 24);
    ctx.font = font(600, 46); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.fillText('We build brands beyond reality.', 540, 1130);
    ctx.restore();
  }
  const si = inv(41.25, 41.75, T);
  if (si > 0) {
    const words = ['Step', 'inside.'];
    ctx.save(); ctx.font = font(800, 128); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '-4px';
    const ws = words.map(w => ctx.measureText(w + ' ').width), total = ws.reduce((p, c) => p + c, 0) - ctx.measureText(' ').width;
    let x = 540 - total / 2;
    words.forEach((w, i) => {
      const kk = E.outExpo(clamp((T - 41.25 - i * 0.28) / 0.6));
      ctx.save(); ctx.globalAlpha = clamp(kk * 2); ctx.translate(0, (1 - kk) * 60);
      ctx.fillStyle = i === 1 ? ORANGE : '#fff';
      if (i === 1) { ctx.shadowColor = 'rgba(255,90,30,0.7)'; ctx.shadowBlur = 40; }
      ctx.fillText(w, x, 1275); ctx.restore(); x += ws[i];
    });
    ctx.restore();
  }
  const fo = inv(45.25, 45.95, T);
  if (fo > 0) { ctx.fillStyle = `rgba(0,0,0,${E.inOutCubic(fo)})`; ctx.fillRect(0, 0, W, H); }
  const fl = 1 - inv(40.0, 40.35, T);
  if (fl > 0) { ctx.fillStyle = `rgba(255,248,240,${fl})`; ctx.fillRect(0, 0, W, H); }
}

/* ------------------------------------------------------------------ cold open */
function segOpen(T) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  // anamorphic light line
  const lk = inv(0.25, 0.75, T), lo = 1 - inv(1.05, 1.7, T);
  if (lk > 0 && lo > 0) {
    const w = 1500 * E.outExpo(lk);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = lo;
    const g = ctx.createLinearGradient(540 - w / 2, 0, 540 + w / 2, 0);
    g.addColorStop(0, 'rgba(255,90,30,0)'); g.addColorStop(0.35, 'rgba(255,110,40,0.7)'); g.addColorStop(0.5, 'rgba(255,240,225,1)'); g.addColorStop(0.65, 'rgba(80,120,255,0.6)'); g.addColorStop(1, 'rgba(80,120,255,0)');
    ctx.fillStyle = g; ctx.fillRect(540 - w / 2, 958, w, 4);
    ctx.globalAlpha = lo * 0.5; ctx.fillRect(540 - w / 2, 948, w, 24);
    glow(ctx, 540, 960, 260 * E.outExpo(lk), `rgba(255,140,80,${0.6 * lo})`);
    ctx.restore();
  }
  // stereo iris: two VR lenses open into the shot
  const io = inv(1.2, 2.05, T);
  if (io > 0) {
    const e = E.inOutCubic(io);
    const R = lerp(16, 1250, Math.pow(e, 1.7)), sep = lerp(150, 0, E.outCubic(io));
    heroScene(heroX, heroCam(T), T, { ribbon: 1, reveal: E.outCubic(inv(1.6, 3.3, T)) });
    ctx.save(); ctx.beginPath(); ctx.arc(540 - sep, 960, R, 0, Math.PI * 2); ctx.moveTo(540 + sep + R, 960); ctx.arc(540 + sep, 960, R, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(heroL, 0, 0); ctx.restore();
    if (io < 1) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 4;
      for (const s of [-1, 1]) {
        ctx.strokeStyle = 'rgba(255,90,40,0.7)'; ctx.beginPath(); ctx.arc(540 + s * sep - 3, 960, R, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(60,150,255,0.6)'; ctx.beginPath(); ctx.arc(540 + s * sep + 3, 960, R, 0, 7); ctx.stroke();
      }
      ctx.restore();
    }
  }
}
const heroCam = T => ({ s: 1.0 + 0.09 * E.inOutCubic(inv(1.2, 4.75, T)), fx: 540, fy: 900, sx: 540, sy: 900 });
function segHero(T) {
  heroScene(ctx, heroCam(T), T, { ribbon: 1, reveal: E.outCubic(inv(1.6, 3.3, T)) });
}

/* ------------------------------------------------------------------ overlays: Live Island, captions, grade */
const CHAP = [
  [0.6, '01', 'Scroll', () => ''],
  [4.7, '01', 'Scroll', () => 'FEED ▾▾▾'],
  [8.3, '02', 'VYRA', () => 'PRESENTS'],
  [11.0, '03', 'Immersion', T => `DIVE ${Math.round(Math.min(1, diveP(T) / 0.88) * 100)}%`],
  [19.0, '04', 'Neon Fist', T => { const S = gameState(Math.max(0, gTime(T))); return `ONYX ${S.hp1} · KADE ${S.hp2}`; }],
  [31.1, '04', 'Neon Fist', () => 'K.O. · ONYX WINS'],
  [34.0, '05', 'Studio', () => 'LAGOS · LONDON'],
  [40.2, '06', 'vyra.studio', () => 'BOOK Q1 2027', true],
];
function islandLayout(ch, T) {
  const [, idx, label, ex, cta] = ch;
  const extra = ex(T);
  ctx.font = font(600, 32); const lw = ctx.measureText(label).width;
  ctx.font = font(600, 21, '"JetBrains Mono"'); ctx.letterSpacing = '1px'; const ew = extra ? ctx.measureText(extra).width : 0; ctx.letterSpacing = '0px';
  const w = 30 + 14 + 16 + 30 + 14 + lw + (extra ? 18 + ew : 0) + 22 + 70 + 18 + 58 + 12;
  return { idx, label, extra, w, lw, ew, cta: !!cta };
}
function drawIslandContent(L, x, y, h, alpha, T) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.textBaseline = 'middle';
  let cx = x + 30;
  const pulse = 0.6 + 0.4 * Math.sin(T * 6);
  ctx.fillStyle = L.cta ? '#fff' : ORANGE; ctx.shadowColor = ORANGE; ctx.shadowBlur = 14 * pulse;
  ctx.beginPath(); ctx.arc(cx + 7, y, 7, 0, 7); ctx.fill(); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  cx += 14 + 16;
  ctx.font = font(500, 20, '"JetBrains Mono"'); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillText(L.idx, cx, y + 1);
  cx += 30 + 14;
  ctx.font = font(600, 32); ctx.fillStyle = '#fff'; ctx.fillText(L.label, cx, y + 1);
  cx += L.lw;
  if (L.extra) {
    cx += 18; ctx.font = font(600, 21, '"JetBrains Mono"'); ctx.letterSpacing = '1px'; ctx.fillStyle = L.cta ? 'rgba(255,255,255,0.85)' : ORANGE2;
    ctx.fillText(L.extra, cx, y + 1); ctx.letterSpacing = '0px'; cx += L.ew;
  }
  cx += 22;
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(cx, y - 2, 70, 4);
  ctx.fillStyle = L.cta ? '#fff' : ORANGE; ctx.fillRect(cx, y - 2, 70 * (T / DUR), 4);
  cx += 70 + 18;
  ctx.fillStyle = L.cta ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.arc(cx + 29, y, 29, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (L.cta) { ctx.beginPath(); ctx.moveTo(cx + 18, y); ctx.lineTo(cx + 40, y); ctx.moveTo(cx + 31, y - 9); ctx.lineTo(cx + 40, y); ctx.lineTo(cx + 31, y + 9); ctx.stroke(); }
  else { ctx.beginPath(); ctx.moveTo(cx + 19, y - 6); ctx.lineTo(cx + 39, y - 6); ctx.moveTo(cx + 25, y + 6); ctx.lineTo(cx + 39, y + 6); ctx.stroke(); }
  ctx.restore();
}
function island(T) {
  let vis = E.outExpo(inv(0.55, 1.1, T));
  if (T >= 18.7 && T < 19.0) vis = 0;
  if (T >= 19.0 && T < 19.4) vis = E.outExpo(inv(19.0, 19.4, T));
  vis *= 1 - inv(45.3, 45.9, T);
  if (vis <= 0) return;
  let i = 0; while (i < CHAP.length - 1 && T >= CHAP[i + 1][0]) i++;
  const cur = islandLayout(CHAP[i], T);
  const prev = i > 0 ? islandLayout(CHAP[i - 1], CHAP[i][0] - 0.001) : cur;
  const tk = T - CHAP[i][0];
  const w = lerp(prev.w, cur.w, E.spring(clamp(tk / 0.95)));
  const h = 84;
  const cta = cur.cta ? E.outExpo(inv(40.2, 41.0, T)) : 0;
  const cy = lerp(250, 1440, cta), cx = 540;
  ctx.save();
  ctx.globalAlpha = vis;
  const isc = 1.22 * lerp(0.85, 1, vis);
  ctx.translate(cx, cy); ctx.scale(isc, isc); ctx.translate(-cx, -cy);
  const x = cx - w / 2, y = cy - h / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
  rrect(ctx, x, y, w, h, h / 2);
  if (cta > 0) { const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, `rgba(255,130,60,${cta})`); g.addColorStop(1, `rgba(255,61,15,${cta})`); ctx.fillStyle = 'rgba(12,11,16,0.92)'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.fillStyle = g; ctx.fill(); }
  else { ctx.fillStyle = 'rgba(12,11,16,0.92)'; ctx.fill(); }
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  // live border sweep
  const cg = ctx.createConicGradient(T * 1.75, cx, cy);
  cg.addColorStop(0, 'rgba(255,90,31,0)'); cg.addColorStop(0.12, 'rgba(255,120,50,0.95)'); cg.addColorStop(0.24, 'rgba(255,90,31,0)'); cg.addColorStop(1, 'rgba(255,90,31,0)');
  ctx.lineWidth = 2.5; ctx.strokeStyle = cta > 0.5 ? 'rgba(255,255,255,0.4)' : cg; rrect(ctx, x, y, w, h, h / 2); ctx.stroke();
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.stroke();
  ctx.save(); rrect(ctx, x, y, w, h, h / 2); ctx.clip();
  const fadeOut = 1 - inv(0, 0.22, tk), fadeIn = E.outCubic(inv(0.1, 0.5, tk));
  if (i > 0 && fadeOut > 0) drawIslandContent(prev, x, cy, h, fadeOut, T);
  drawIslandContent(cur, x, cy, h, i > 0 ? fadeIn : 1, T);
  ctx.restore();
  ctx.restore();
}

const CAPS = [
  [['n1a', 'Most brands…'], ['n1b', 'you *scroll* *past.*']],
  [['n2a', 'Some…'], ['n2b', 'you *step* *inside.*']],
  [['n3', '*Put* *it* *on.*']],
  [['n4', 'This is what we *build.*']],
  [['n5a', '*VYRA.*'], ['n5b', 'A creative digital studio.']],
  [['n6a', 'We build brands…'], ['n6b', '*beyond* *reality.*']],
];
function captions(T) {
  CAPS.forEach((grp, gi) => {
    const first = CUE[grp[0][0]], last = CUE[grp[grp.length - 1][0]];
    const nextStart = gi < CAPS.length - 1 ? CUE[CAPS[gi + 1][0][0]].start : 99;
    const cut = [8.3, 19.0, 34.0, 40.0].find(c => c > first.start) ?? 99;
    const tEnd = Math.min(last.start + last.dur + 0.55, nextStart - 0.3, cut - 0.16);
    const fadeLen = Math.min(0.25, cut - tEnd - 0.01);
    if (T < first.start - 0.05 || T > tEnd + fadeLen) return;
    const gout = inv(tEnd, tEnd + fadeLen, T);
    const baseY = grp.length > 1 ? 1500 : 1540;
    grp.forEach(([id, text], li) => {
      const cue = CUE[id];
      if (T < cue.start - 0.05) return;
      const words = text.split(' ');
      const totalChars = text.replace(/\*/g, '').length;
      ctx.save();
      ctx.font = font(750, 70); ctx.textBaseline = 'middle'; ctx.letterSpacing = '-1.5px';
      const widths = words.map(w => ctx.measureText(w.replace(/\*/g, '') + ' ').width);
      const total = widths.reduce((a, b) => a + b, 0) - ctx.measureText(' ').width;
      let x = 540 - total / 2, chars = 0;
      const y = baseY + li * 86;
      words.forEach((w, wi) => {
        const hl = w.includes('*'), word = w.replace(/\*/g, '');
        const t0 = cue.start + Math.max(0, cue.dur - 0.12) * (chars / totalChars) * 0.92 - 0.04;
        const k = E.outExpo(clamp((T - t0) / 0.32));
        chars += word.length + 1;
        if (k > 0) {
          ctx.save();
          ctx.globalAlpha = clamp(k * 1.8) * (1 - gout) * (li < grp.length - 1 && T > CUE[grp[li + 1][0]].start ? 0.6 : 1);
          ctx.translate(x, y + (1 - k) * 34);
          ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 4;
          ctx.fillStyle = hl ? ORANGE : '#fff';
          ctx.fillText(word, 0, 0);
          if (hl) { ctx.shadowColor = 'rgba(255,90,30,0.65)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 0; ctx.fillText(word, 0, 0); }
          ctx.restore();
        }
        x += widths[wi];
      });
      ctx.restore();
    });
  });
}

const GRAIN = Array.from({ length: 4 }, (_, n) => {
  const c = mk(256, 256), x = c.getContext('2d'), d = x.createImageData(256, 256), r = mulberry(100 + n);
  for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (r() - 0.5) * 190; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0); return ctx.createPattern(c, 'repeat');
});
function grade(T, f) {
  // vignette
  const v = ctx.createRadialGradient(540, 960, 560, 540, 960, 1240);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // film grain
  ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.085;
  const p = GRAIN[f % 4]; p.setTransform(new DOMMatrix().translate(Math.floor(hash(f, 3) * 128), Math.floor(hash(f, 9) * 128)));
  ctx.fillStyle = p; ctx.fillRect(0, 0, W, H); ctx.restore();
}
function shake(T) {
  let a = 0;
  for (const [t0, amp] of [[6.2, 26], [8.3, 30], [19.0, 22], [40.0, 18], [0.25, 6]]) if (T >= t0) a += amp * Math.exp(-(T - t0) * 7);
  return [vnoise(T * 38, 1) * a, vnoise(T * 38, 2) * a, vnoise(T * 20, 3) * a * 0.0012];
}

/* ------------------------------------------------------------------ master */
const fadeL = mk(W, H), fadeX = fadeL.getContext('2d');
function frame(T) {
  const f = Math.round(T * 60);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const [sx, sy, sr] = shake(T);
  ctx.translate(540 + sx, 960 + sy); ctx.rotate(sr); ctx.scale(1 + Math.abs(sr) * 2, 1 + Math.abs(sr) * 2); ctx.translate(-540, -960);
  if (T < 2.05) segOpen(T);
  else if (T < 4.6) segHero(T);
  else if (T < 6.2) segFeed(T);
  else if (T < 8.3) segClose(T);
  else if (T < 11.0) segSting(T);
  else if (T < 18.7) segDive(T);
  else if (T < 19.0) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
  else if (T < 33.75) segGame(T);
  else if (T < 34.0) {
    // whip: the fight flies up and out
    const k = E.inCubic(inv(33.75, 34.0, T));
    segGame(T);
    fadeX.drawImage(out, 0, 0);
    ctx.fillStyle = '#09080d'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 6; j++) { ctx.globalAlpha = 1 / 6; ctx.drawImage(fadeL, 0, -k * H * 1.1 - j * 60 * k); }
    ctx.restore();
  }
  else if (T < 40.0) segStudio(T);
  else segEnd(T);
  ctx.restore();
  ctx.save();
  grade(T, f);
  island(T);
  captions(T);
  ctx.restore();
}

window.frame = (T) => { frame(T); return true; };
window.grab = (q = 0.94) => out.toDataURL('image/jpeg', q);
window.ready = true;
