/* ==========================================================================
   VYRA — shared cinematic scenes
   Deterministic renderers: every frame is a pure function of time/progress,
   so the website (real-time) and the trailer renderer (frame-by-frame) draw
   exactly the same pictures.
   ========================================================================== */

export const GAME_LEN = 14;          // seconds in one fight loop
export const STAGE_W = 1600;         // virtual stage
export const STAGE_H = 900;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, v) => clamp((v - a) / (b - a));
const easeOutExpo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInCubic = t => t * t * t;
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = t => { const c1 = 2.2, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// smooth deterministic noise for camera shake
function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = n => { const s = Math.sin((n + seed * 57.13) * 127.1) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
function silhouette(img, color, blur = 0, pad = 0) {
  const w = img.width + pad * 2, h = img.height + pad * 2;
  const c = makeCanvas(w, h), x = c.getContext('2d');
  if (blur) x.filter = `blur(${blur}px)`;
  x.drawImage(img, pad, pad);
  x.filter = 'none';
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color; x.fillRect(0, 0, w, h);
  return c;
}
function crop(img, fx, fy, fw, fh, size) {
  const c = makeCanvas(size, size), x = c.getContext('2d');
  x.drawImage(img, fx * img.width, fy * img.height, fw * img.width, fh * img.height, 0, 0, size, size);
  return c;
}

/* ------------------------------------------------------------------ */
/*  Fight choreography (P1 = ONYX, left • P2 = KADE, right)            */
/* ------------------------------------------------------------------ */
const MOVES = [
  // t: start, side: attacker, hit: impact time, dmg, kind
  { t: 2.00, side: 2, hit: 2.13, dmg: 8, kind: 'jab' },
  { t: 2.62, side: 1, hit: 2.73, dmg: 6, kind: 'jab' },
  { t: 2.86, side: 1, hit: 2.97, dmg: 6, kind: 'jab' },
  { t: 3.10, side: 1, hit: 3.27, dmg: 12, kind: 'heavy' },
  { t: 4.25, side: 2, hit: 4.42, dmg: 14, kind: 'heavy' },
  { t: 5.15, side: 2, hit: 5.27, dmg: 7, kind: 'jab' },
  { t: 6.00, side: 1, hit: 6.95, dmg: 30, kind: 'super' },
  { t: 8.35, side: 2, hit: 8.52, dmg: 10, kind: 'heavy' },
  { t: 9.15, side: 1, hit: 9.26, dmg: 6, kind: 'jab' },
  { t: 9.40, side: 1, hit: 9.51, dmg: 6, kind: 'jab' },
  { t: 9.70, side: 1, hit: 9.92, dmg: 40, kind: 'ko' },
];
const KO_T = 9.92;
const HIT_FX = { jab: { kb: 38, shake: 7, spark: 16, flash: 0.0 }, heavy: { kb: 90, shake: 16, spark: 26, flash: 0.18 },
  super: { kb: 260, shake: 30, spark: 44, flash: 0.42 }, ko: { kb: 420, shake: 36, spark: 54, flash: 0.6 } };

export function gameState(t) {
  t = ((t % GAME_LEN) + GAME_LEN) % GAME_LEN;
  let hp1 = 100, hp2 = 100;
  for (const m of MOVES) if (t >= m.hit) { if (m.side === 1) hp2 -= m.dmg; else hp1 -= m.dmg; }
  hp1 = Math.max(0, hp1); hp2 = Math.max(0, hp2);
  const timer = Math.max(0, 99 - Math.floor(Math.max(0, t - 1.6)));
  let phase = t < 1.0 ? 'ROUND 1' : t < 1.7 ? 'FIGHT' : t < KO_T ? 'LIVE' : 'K.O.';
  return { t, hp1, hp2, timer, phase, winner: t >= KO_T ? 'ONYX' : null };
}

// lagging "chip" damage bar value
function chipHP(t, side) {
  let hp = 100;
  for (const m of MOVES) {
    if (m.side === side) continue;
    const k = inv(m.hit + 0.45, m.hit + 0.9, t);
    hp -= m.dmg * k;
  }
  return Math.max(0, hp);
}

/* ------------------------------------------------------------------ */
/*  Game                                                               */
/* ------------------------------------------------------------------ */
export function createGame(imgs) {
  const { stage, p1, p2 } = imgs;
  // pre-blurred stage for depth of field
  const sb = makeCanvas(stage.width, stage.height), sbx = sb.getContext('2d');
  sbx.filter = 'blur(5px) saturate(1.25) brightness(0.62)';
  sbx.drawImage(stage, 0, 0); sbx.filter = 'none';

  const F = [null,
    { img: p1, flip: false, ax: 0.47, fist: [0.93, 0.29], face: [0.33, 0.0, 0.4, 0.28], H: 690, dir: 1,
      white: silhouette(p1, '#ffffff'), aura: silhouette(p1, '#ff6a1a', 18, 40), rim: silhouette(p1, '#ff7a2e'),
      cyan: silhouette(p1, '#38e8ff'), name: 'ONYX' },
    { img: p2, flip: true, ax: 0.30, fist: [0.955, 0.33], face: [0.14, 0.0, 0.3, 0.42], H: 600, dir: -1,
      white: silhouette(p2, '#ffffff'), aura: silhouette(p2, '#38e8ff', 18, 40), rim: silhouette(p2, '#5ad8ff'),
      cyan: silhouette(p2, '#ff4fd8'), name: 'KADE' },
  ];
  F[1].portrait = crop(p1, ...F[1].face, 160);
  F[2].portrait = crop(p2, ...F[2].face, 160);

  // fighter pose at time t
  function pose(side, t) {
    const f = F[side];
    const baseX = side === 1 ? 400 : 1290;
    // walk-in during round intro
    const walk = easeOutCubic(inv(0.0, 1.1, t));
    let x = baseX + (side === 1 ? -260 : 260) * (1 - walk);
    let y = 0, rot = 0, sx = 1, sy = 1, flash = 0, trail = 0, aura = 0, down = 0, alpha = 1;
    // idle bob (boxer bounce)
    const bob = Math.sin(t * Math.PI * 2 * 1.7 + side * 1.3);
    y += bob * 7; sy *= 1 + bob * 0.006; rot += Math.sin(t * 2.1 + side) * 0.012;

    for (const m of MOVES) {
      const dt = t - m.t;
      if (m.side === side) {
        // attacker lunge
        if (m.kind === 'super') {
          const charge = inv(m.t, m.hit - 0.15, t);
          if (t >= m.t && t < m.hit + 0.6) {
            aura = Math.max(aura, t < m.hit ? 0.35 + 0.65 * charge : 1 - inv(m.hit, m.hit + 0.6, t));
            x += f.dir * (-30 * easeOutCubic(inv(m.t, m.t + 0.5, t)));       // wind-up
            y += -10 * Math.sin(Math.PI * inv(m.t, m.hit, t));
            const dash = easeOutExpo(inv(m.hit - 0.14, m.hit, t)) * (1 - easeInOutCubic(inv(m.hit + 0.35, m.hit + 0.9, t)));
            x += f.dir * 560 * dash;
            trail = Math.max(trail, dash * (1 - inv(m.hit + 0.1, m.hit + 0.5, t)));
            rot += f.dir * 0.08 * dash; sx *= 1 + 0.08 * dash;
          }
        } else {
          const reach = side === 1 ? (m.kind === 'jab' ? 400 : m.kind === 'heavy' ? 470 : 540) : (m.kind === 'jab' ? 150 : 230);
          const go = m.hit - m.t;
          const out = easeOutExpo(inv(m.t, m.t + go, t));
          const back = easeInOutCubic(inv(m.hit + 0.08, m.hit + (m.kind === 'ko' ? 1.4 : 0.36), t));
          const l = out * (1 - back);
          x += f.dir * reach * l;
          rot += f.dir * (m.kind === 'jab' ? 0.04 : 0.09) * l;
          sx *= 1 + 0.06 * l; sy *= 1 - 0.02 * l;
          trail = Math.max(trail, inv(m.t, m.hit, t) * (1 - inv(m.hit, m.hit + 0.22, t)) * (m.kind === 'jab' ? 0.6 : 1));
          if (m.kind === 'ko') aura = Math.max(aura, inv(m.t, m.hit, t) * (1 - inv(m.hit + 0.2, m.hit + 1.2, t)));
        }
      } else if (t >= m.hit) {
        // defender reaction
        const fx = HIT_FX[m.kind];
        const k = t - m.hit;
        if (m.kind === 'ko') {
          const fall = easeOutCubic(inv(0, 1.6, k));
          x += -f.dir * (fx.kb * fall);
          rot += -f.dir * 1.15 * easeInCubic(inv(0.15, 1.5, k));
          y += 260 * easeInCubic(inv(0.25, 1.6, k));
          down = inv(0.4, 1.6, k);
          alpha = 1 - 0.35 * inv(1.6, 2.6, k);
        } else {
          const kb = Math.exp(-k * (m.kind === 'super' ? 2.4 : 7)) * Math.sin(Math.min(k * 12, Math.PI / 2));
          const ret = 1 - inv(0.0, m.kind === 'super' ? 1.3 : 0.5, k);
          x += -f.dir * fx.kb * kb * (m.kind === 'super' ? 1 : ret + 0.2);
          rot += -f.dir * (m.kind === 'jab' ? 0.05 : 0.14) * Math.exp(-k * 6);
          if (m.kind === 'super') { y += 40 * Math.sin(Math.PI * inv(0, 0.9, k)); rot += -f.dir * 0.2 * Math.sin(Math.PI * inv(0, 1.1, k)); }
        }
        flash = Math.max(flash, 0.6 * (1 - inv(0, 0.07, k)));
      }
    }
    return { x, y, rot, sx, sy, flash, trail, aura, down, alpha };
  }

  function fistPoint(side, t) {
    const f = F[side], p = pose(side, t);
    const w = f.H * f.img.width / f.img.height;
    let lx = (f.fist[0] - f.ax) * w, ly = -(1 - f.fist[1]) * f.H;
    if (f.flip) lx = -lx;
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    return [p.x + (lx * c - ly * s) * p.sx, 860 + p.y + (lx * s + ly * c) * p.sy];
  }

  function drawFighter(ctx, side, t, P) {
    const f = F[side];
    const w = f.H * f.img.width / f.img.height;
    const groundY = 860;
    const place = (img, pad = 0, scaleExtra = 1) => {
      ctx.save();
      ctx.translate(P.x, groundY + P.y);
      ctx.rotate(P.rot);
      ctx.scale((f.flip ? -1 : 1) * P.sx * scaleExtra, P.sy * scaleExtra);
      const k = f.H / f.img.height;
      ctx.drawImage(img, -f.ax * w - pad * k, -f.H - pad * k, w + pad * 2 * k, f.H + pad * 2 * k);
      ctx.restore();
    };
    // after-images
    if (P.trail > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i <= 4; i++) {
        const back = pose(side, t - i * 0.028);
        ctx.globalAlpha = P.trail * 0.32 * (1 - i / 5);
        const Q = { ...back };
        drawPlaced(ctx, f, w, Q, f.cyan);
      }
      ctx.restore();
    }
    // aura (super / finisher)
    if (P.aura > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flick = 0.75 + 0.25 * Math.sin(t * 40) * Math.sin(t * 23);
      ctx.globalAlpha = P.aura * flick;
      place(f.aura, 40, 1.03 + 0.02 * Math.sin(t * 30));
      ctx.globalAlpha = P.aura * 0.6;
      place(f.aura, 40, 1.08);
      ctx.restore();
    }
    // body
    ctx.save();
    ctx.globalAlpha = P.alpha;
    place(f.img);
    // neon rim light from the stage
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16 * P.alpha;
    ctx.save(); ctx.translate(side === 1 ? -6 : 6, -4); place(f.rim); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    if (P.flash > 0) { ctx.globalAlpha = P.flash; place(f.white); }
    ctx.restore();
  }
  function drawPlaced(ctx, f, w, P, img) {
    ctx.save();
    ctx.translate(P.x, 860 + P.y);
    ctx.rotate(P.rot);
    ctx.scale((f.flip ? -1 : 1) * P.sx, P.sy);
    ctx.drawImage(img, -f.ax * w, -f.H, w, f.H);
    ctx.restore();
  }

  function drawSparks(ctx, t) {
    for (let mi = 0; mi < MOVES.length; mi++) {
      const m = MOVES[mi];
      const k = t - m.hit;
      if (k < 0 || k > 0.9) continue;
      const fx = HIT_FX[m.kind];
      const [hx, hy] = fistPoint(m.side, m.hit);
      const r = mulberry(mi * 977 + 13);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // impact star
      if (k < 0.12) {
        const a = 1 - k / 0.12;
        const R = (m.kind === 'jab' ? 70 : m.kind === 'heavy' ? 120 : 210) * (0.6 + 0.4 * easeOutExpo(k / 0.12));
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.beginPath();
        const spikes = 10;
        for (let i = 0; i < spikes * 2; i++) {
          const ang = (i / (spikes * 2)) * Math.PI * 2 + mi;
          const rr = i % 2 ? R * 0.22 : R * (0.7 + 0.3 * r());
          ctx.lineTo(hx + Math.cos(ang) * rr, hy + Math.sin(ang) * rr);
        }
        ctx.closePath(); ctx.fill();
        const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, R * 1.6);
        g.addColorStop(0, `rgba(255,200,120,${a})`); g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hx, hy, R * 1.6, 0, Math.PI * 2); ctx.fill();
      }
      // shock ring
      if (m.kind !== 'jab' && k < 0.5) {
        const p = easeOutCubic(k / 0.5);
        ctx.strokeStyle = m.side === 1 ? `rgba(255,140,60,${1 - p})` : `rgba(90,220,255,${1 - p})`;
        ctx.lineWidth = 14 * (1 - p) + 1;
        ctx.beginPath(); ctx.ellipse(hx, hy, 40 + p * (m.kind === 'heavy' ? 180 : 420), 20 + p * (m.kind === 'heavy' ? 90 : 210), 0, 0, Math.PI * 2); ctx.stroke();
      }
      // sparks
      for (let i = 0; i < fx.spark; i++) {
        const ang = (r() - 0.5) * Math.PI * 1.6 + (m.side === 1 ? 0 : Math.PI);
        const sp = 400 + r() * 1100;
        const life = 0.25 + r() * 0.45;
        if (k > life) { r(); continue; }
        const q = k / life;
        const d = sp * k * (1 - q * 0.5);
        const x = hx + Math.cos(ang) * d, y = hy + Math.sin(ang) * d + 420 * k * k;
        const len = 18 + 40 * (1 - q);
        ctx.strokeStyle = r() > 0.5 ? `rgba(255,220,160,${1 - q})` : `rgba(255,120,40,${1 - q})`;
        ctx.lineWidth = 3 * (1 - q) + 0.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(ang) * len, y - Math.sin(ang) * len); ctx.stroke();
      }
      ctx.restore();
      // damage number
      if (k < 0.8) {
        const q = k / 0.8;
        ctx.save();
        ctx.globalAlpha = 1 - easeInCubic(q);
        ctx.font = `700 ${m.kind === 'jab' ? 34 : 50}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = m.side === 1 ? '#ffd166' : '#7fe6ff';
        ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 6;
        const ty = hy - 60 - 90 * easeOutCubic(q);
        ctx.strokeText(`-${m.dmg}`, hx + (m.side === 1 ? 40 : -40), ty);
        ctx.fillText(`-${m.dmg}`, hx + (m.side === 1 ? 40 : -40), ty);
        ctx.restore();
      }
    }
  }

  function camera(t) {
    let shake = 0, zoom = 1, cx = 800, cy = 470, roll = 0, flash = 0, slow = 0;
    for (const m of MOVES) {
      const k = t - m.hit;
      if (k >= 0 && k < 1.2) {
        const fx = HIT_FX[m.kind];
        shake += fx.shake * Math.exp(-k * 9);
        flash = Math.max(flash, fx.flash * (1 - inv(0, 0.14, k)));
      }
      if (m.kind === 'super') {
        const charge = inv(m.t, m.hit, t) * (1 - inv(m.hit + 0.3, m.hit + 1.2, t));
        zoom *= 1 + 0.16 * easeInOutCubic(charge);
        const [fxp] = fistPoint(1, Math.min(t, m.hit));
        cx = lerp(cx, (fxp + 800) / 2, easeInOutCubic(charge));
        slow = Math.max(slow, charge);
      }
      if (m.kind === 'ko') {
        const z = easeInOutCubic(inv(m.t, m.hit, t)) * (1 - easeInOutCubic(inv(m.hit + 1.6, m.hit + 3.0, t)));
        zoom *= 1 + 0.28 * z;
        cx = lerp(cx, 1000, z); cy = lerp(cy, 500, z);
        roll += -0.05 * z;
        slow = Math.max(slow, z);
      }
    }
    if (shake > 0) { cx += noise1(t * 38, 1) * shake; cy += noise1(t * 41, 2) * shake; roll += noise1(t * 30, 3) * shake * 0.0007; }
    // idle drift
    cx += Math.sin(t * 0.35) * 14; cy += Math.cos(t * 0.27) * 6;
    return { cx, cy, zoom, roll, flash, slow };
  }

  function drawRain(ctx, t, alpha, tall = false) {
    const r = mulberry(91);
    const span = tall ? 1900 : 1100, top = tall ? -900 : -100;
    ctx.save();
    ctx.strokeStyle = `rgba(180,220,255,${0.14 * alpha})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < (tall ? 240 : 140); i++) {
      const x0 = r() * 1900 - 150, sp = 1300 + r() * 900, off = r();
      const y = ((((off * span + t * sp) % span) + span) % span) + top;
      const x = x0 + y * 0.18;
      ctx.moveTo(x, y); ctx.lineTo(x + 6, y + 34);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawStage(ctx, cam, t) {
    // stage photo, parallax by camera
    const sw = 1900, sh = sw * stage.height / stage.width;
    const px = (cam.cx - 800) * 0.35, py = (cam.cy - 470) * 0.2;
    ctx.drawImage(sb, 800 - sw / 2 - px, 450 - sh / 2 - 40 - py, sw, sh);
    // colour grade
    const g = ctx.createLinearGradient(0, 0, 0, 900);
    g.addColorStop(0, 'rgba(20,6,40,0.15)'); g.addColorStop(0.55, 'rgba(10,4,24,0.25)'); g.addColorStop(1, 'rgba(6,2,14,0.92)');
    ctx.fillStyle = g; ctx.fillRect(-1400, -1800, 4400, 4600);
    // floor light pools
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    let rg = ctx.createRadialGradient(470, 900, 10, 470, 900, 520);
    rg.addColorStop(0, 'rgba(255,90,30,0.30)'); rg.addColorStop(1, 'rgba(255,90,30,0)');
    ctx.fillStyle = rg; ctx.fillRect(-200, 400, 1400, 700);
    rg = ctx.createRadialGradient(1150, 900, 10, 1150, 900, 520);
    rg.addColorStop(0, 'rgba(40,190,255,0.26)'); rg.addColorStop(1, 'rgba(40,190,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(400, 400, 1400, 700);
    ctx.restore();
  }

  function drawFloorFog(ctx, t) {
    const g = ctx.createLinearGradient(0, 640, 0, 900);
    g.addColorStop(0, 'rgba(8,3,18,0)'); g.addColorStop(0.55, 'rgba(8,3,18,0.55)'); g.addColorStop(1, 'rgba(6,2,12,0.97)');
    ctx.fillStyle = g; ctx.fillRect(-1400, 600, 4400, 2400);
    // drifting haze
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = ((t * (30 + i * 12) + i * 600) % 2200) - 300;
      const rg = ctx.createRadialGradient(x, 820, 0, x, 820, 420);
      rg.addColorStop(0, 'rgba(140,90,255,0.07)'); rg.addColorStop(1, 'rgba(140,90,255,0)');
      ctx.fillStyle = rg; ctx.fillRect(x - 420, 400, 840, 840);
    }
    ctx.restore();
  }

  /* ---------------- HUD (screen space) ---------------- */
  function bar(ctx, x, y, w, h, frac, chip, flipDir, colA, colB) {
    const sk = h * 0.6;
    const path = () => {
      ctx.beginPath();
      if (!flipDir) { ctx.moveTo(x + sk, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - sk, y + h); ctx.lineTo(x, y + h); }
      else { ctx.moveTo(x, y); ctx.lineTo(x + w - sk, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + sk, y + h); }
      ctx.closePath();
    };
    ctx.save();
    path(); ctx.fillStyle = 'rgba(10,10,16,0.78)'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, h * 0.09); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    path(); ctx.clip();
    const fill = (f, style) => {
      const fw = w * f;
      ctx.fillStyle = style;
      if (!flipDir) ctx.fillRect(x + w - fw, y, fw, h); else ctx.fillRect(x, y, fw, h);
    };
    fill(chip, '#e0243a');
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, colA); g.addColorStop(1, colB);
    fill(frac, g);
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x, y, w, h * 0.32);
    ctx.restore();
  }

  function drawHUD(ctx, W, H, t, S, hudTop = 0) {
    const u = Math.min(W / 1600, H / 900) * (W / H < 1 ? 1.55 : 1);
    const m = 34 * u, top = 30 * u + hudTop;
    const bw = Math.min(W * 0.36, 560 * u), bh = 30 * u;
    const intro = easeOutExpo(inv(0.1, 0.8, t));
    ctx.save();
    ctx.globalAlpha = intro;
    ctx.translate(0, -60 * u * (1 - intro));
    // portraits
    const pr = 44 * u;
    const drawPortrait = (img, cx, cy, ring) => {
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, pr, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill(); ctx.clip();
      ctx.drawImage(img, cx - pr, cy - pr, pr * 2, pr * 2);
      ctx.restore();
      ctx.lineWidth = 3 * u; ctx.strokeStyle = ring; ctx.beginPath(); ctx.arc(cx, cy, pr, 0, Math.PI * 2); ctx.stroke();
    };
    const lx = m + pr * 2 + 14 * u, rx = W - m - pr * 2 - 14 * u - bw;
    bar(ctx, lx, top + 8 * u, bw, bh, S.hp1 / 100, chipHP(t, 1) / 100, false, '#ffe066', '#ff8a1f');
    bar(ctx, rx, top + 8 * u, bw, bh, S.hp2 / 100, chipHP(t, 2) / 100, true, '#ffe066', '#ff8a1f');
    drawPortrait(F[1].portrait, m + pr, top + pr - 4 * u, '#ff7a2e');
    drawPortrait(F[2].portrait, W - m - pr, top + pr - 4 * u, '#5ad8ff');
    ctx.font = `700 ${22 * u}px "Chakra Petch", sans-serif`;
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
    ctx.textAlign = 'left'; ctx.fillText('ONYX', lx + 6 * u, top + bh + 16 * u);
    ctx.textAlign = 'right'; ctx.fillText('KADE', rx + bw - 6 * u, top + bh + 16 * u);
    // round pips
    ctx.fillStyle = '#ffb02e';
    ctx.beginPath(); ctx.arc(lx + bw - 14 * u, top + bh + 28 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.arc(rx + 14 * u, top + bh + 28 * u, 6 * u, 0, Math.PI * 2); ctx.stroke();
    // timer
    ctx.textAlign = 'center';
    ctx.font = `700 ${46 * u}px "Chakra Petch", sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(255,120,40,.8)'; ctx.shadowBlur = 16 * u;
    ctx.fillText(String(S.timer).padStart(2, '0'), W / 2, top - 2 * u);
    ctx.shadowBlur = 0;
    // super meters
    const mw = bw * 0.55, mh = 10 * u, my = H - 44 * u;
    const meter = (x, f, flip, col) => {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x, my, mw, mh);
      ctx.fillStyle = col; ctx.fillRect(flip ? x + mw * (1 - f) : x, my, mw * f, mh);
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.5 * u; ctx.strokeRect(x, my, mw, mh);
    };
    const m1 = t < 6 ? clamp(0.25 + t * 0.13) : clamp(0.1 + (t - 7) * 0.1);
    const m2 = clamp(0.2 + t * 0.06);
    meter(m, m1, false, m1 >= 1 ? (Math.sin(t * 20) > 0 ? '#fff' : '#ff7a2e') : '#ff7a2e');
    meter(W - m - mw, m2, true, '#5ad8ff');
    ctx.font = `600 ${15 * u}px "Chakra Petch", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.textAlign = 'left'; ctx.fillText('SUPER', m, my - 20 * u);
    ctx.textAlign = 'right'; ctx.fillText('SUPER', W - m, my - 20 * u);
    ctx.restore();
  }

  function bigText(ctx, W, H, text, k, opts = {}) {
    // k: 0..1 lifetime
    if (k <= 0 || k >= 1) return;
    const u = Math.min(W / 1600, H / 900) * (W / H < 1 ? 1.5 : 1);
    const inK = easeOutBack(clamp(k / 0.18));
    const outK = inv(0.78, 1, k);
    const s = (opts.from || 2.4) - ((opts.from || 2.4) - 1) * inK + outK * 0.25;
    ctx.save();
    ctx.translate(W / 2, H * (opts.y || 0.46));
    ctx.rotate(opts.rot || 0);
    ctx.scale(s, s);
    ctx.globalAlpha = (1 - outK) * clamp(k / 0.06);
    ctx.font = `${opts.weight || 400} ${(opts.size || 150) * u}px ${opts.font || '"Anton", Impact, sans-serif'}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16 * u; ctx.strokeStyle = 'rgba(0,0,0,.85)';
    ctx.strokeText(text, 0, 0);
    const g = ctx.createLinearGradient(0, -80 * u, 0, 80 * u);
    (opts.grad || ['#fff6d6', '#ffb02e', '#ff4d12']).forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
    ctx.fillStyle = g;
    ctx.shadowColor = opts.glow || 'rgba(255,100,20,.9)'; ctx.shadowBlur = 30 * u;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // opts: fit, zoom, follow, yOffset, noHUD, hudTop,
  //       raw (allow t < 0: pre-fight idle), noText (no combo/announcer type), noFade
  function draw(ctx, W, H, tIn, opts = {}) {
    const t = opts.raw ? Math.min(tIn, GAME_LEN - 0.001) : ((tIn % GAME_LEN) + GAME_LEN) % GAME_LEN;
    const S = gameState(Math.max(0, t));
    const cam = camera(t);
    const fit = opts.fit || 'cover';
    // stage -> screen transform
    let sc = fit === 'contain' ? Math.min(W / STAGE_W, H / STAGE_H) : Math.max(W / STAGE_W, H / STAGE_H);
    if (opts.zoom) sc *= opts.zoom;
    sc *= cam.zoom;
    let focusX = cam.cx;
    if (opts.follow) {
      // portrait framing: follow the action between fighters
      const a = pose(1, t).x, b = pose(2, t).x;
      focusX = lerp(cam.cx, (a + b) / 2, opts.follow);
    }
    if (opts.focusX != null) focusX = lerp(focusX, opts.focusX, opts.focusMix ?? 1);
    ctx.save();
    ctx.fillStyle = '#07040f'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    ctx.rotate(cam.roll);
    ctx.scale(sc, sc);
    ctx.translate(-focusX, -cam.cy - (opts.yOffset || 0));
    drawStage(ctx, cam, t);
    drawRain(ctx, t, 1, !!opts.raw);
    // super darkening
    if (cam.slow > 0) { ctx.fillStyle = `rgba(4,2,10,${0.45 * cam.slow})`; ctx.fillRect(-1600, -1800, 4800, 4600); }
    const P1 = pose(1, t), P2 = pose(2, t);
    // attacker drawn on top
    let lastAttacker = 2;
    for (const mv of MOVES) if (t >= mv.t) lastAttacker = mv.side;
    const order = lastAttacker === 1 ? [2, 1] : [1, 2];
    for (const s of order) drawFighter(ctx, s, t, s === 1 ? P1 : P2);
    drawSparks(ctx, t);
    drawFloorFog(ctx, t);
    if (opts.reflect) {
      // wet asphalt: the whole scene mirrored under the floor line
      ctx.save();
      ctx.beginPath(); ctx.rect(-2000, 900, 6000, 3000); ctx.clip();
      ctx.translate(0, 1800); ctx.scale(1, -1);
      drawStage(ctx, cam, t);
      for (const s of order) drawFighter(ctx, s, t, s === 1 ? P1 : P2);
      drawFloorFog(ctx, t);
      ctx.restore();
      const rg = ctx.createLinearGradient(0, 900, 0, 1500);
      rg.addColorStop(0, `rgba(6,2,12,${1 - 0.5 * opts.reflect})`); rg.addColorStop(1, 'rgba(6,2,12,1)');
      ctx.fillStyle = rg; ctx.fillRect(-2000, 900, 6000, 3000);
      // ripples
      const rr = mulberry(Math.floor(t * 12) + 5);
      ctx.strokeStyle = 'rgba(180,220,255,0.10)'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 26; i++) { ctx.beginPath(); ctx.ellipse(rr() * 1900 - 150, 905 + rr() * 380, 10 + rr() * 26, 2 + rr() * 4, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    ctx.restore();

    // speed lines during super / KO
    if (cam.slow > 0.05) {
      const r = mulberry(Math.floor(t * 24));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,190,120,${0.22 * cam.slow})`; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 60; i++) {
        const a = r() * Math.PI * 2, r0 = Math.hypot(W, H) * (0.28 + r() * 0.2), r1 = r0 + 120 + r() * 300;
        ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
        ctx.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1);
      }
      ctx.stroke(); ctx.restore();
    }
    // screen flash
    if (cam.flash > 0 && !opts.noFlash) { ctx.fillStyle = `rgba(255,244,230,${cam.flash})`; ctx.fillRect(0, 0, W, H); }

    if (!opts.noHUD) drawHUD(ctx, W, H, t, S, opts.hudTop || 0);

    if (opts.noText) return S;
    // combo counter
    const combos = [{ t: 2.97, n: 2 }, { t: 3.27, n: 3 }, { t: 9.51, n: 2 }, { t: 9.92, n: 3 }];
    for (const c of combos) {
      const k = t - c.t;
      if (k >= 0 && k < 1.1 && !combos.some(o => o !== c && o.t > c.t && t >= o.t)) {
        const u = Math.min(W / 1600, H / 900) * (W / H < 1 ? 1.5 : 1);
        ctx.save();
        const a = 1 - inv(0.8, 1.1, k);
        ctx.globalAlpha = a;
        const pop = 1 + 0.4 * (1 - easeOutBack(clamp(k / 0.2)));
        ctx.translate(60 * u, H * 0.36); ctx.scale(pop, pop);
        ctx.font = `700 ${78 * u}px "Anton", sans-serif`;
        ctx.fillStyle = '#ffd166'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 8 * u; ctx.textAlign = 'left';
        ctx.strokeText(`${c.n}`, 0, 0); ctx.fillText(`${c.n}`, 0, 0);
        ctx.font = `700 ${30 * u}px "Chakra Petch", sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.strokeText('HIT COMBO', 52 * u * (c.n > 9 ? 2 : 1), -8 * u); ctx.fillText('HIT COMBO', 52 * u, -8 * u);
        ctx.restore();
      }
    }
    // announcer texts
    bigText(ctx, W, H, 'ROUND 1', inv(0.15, 1.15, t), { size: 120, from: 2.6 });
    bigText(ctx, W, H, 'FIGHT!', inv(1.15, 1.95, t), { size: 190, from: 3.4, rot: -0.04 });
    bigText(ctx, W, H, 'SUPER', inv(6.2, 7.2, t), { size: 110, y: 0.3, from: 1.8, grad: ['#ffffff', '#7fe6ff', '#2a7bff'], glow: 'rgba(60,180,255,.9)' });
    bigText(ctx, W, H, 'K.O.', inv(10.1, 12.6, t), { size: 260, from: 4, rot: -0.05 });
    bigText(ctx, W, H, 'ONYX WINS', inv(11.4, 13.2, t), { size: 82, y: 0.72, from: 1.6, grad: ['#ffffff', '#ffe0b8'] });

    // KO slow-mo desaturate / end fade
    const fade = opts.noFade ? 0 : inv(13.2, GAME_LEN, t) + (1 - inv(0, 0.35, t));
    if (fade > 0) { ctx.fillStyle = `rgba(0,0,0,${clamp(fade)})`; ctx.fillRect(0, 0, W, H); }
    return S;
  }

  return { draw, state: gameState, len: GAME_LEN };
}

/* ------------------------------------------------------------------ */
/*  Camera dive — the player puts on the headset and we fly inside     */
/* ------------------------------------------------------------------ */
export function createDive(imgs, game) {
  const { player } = imgs;
  const rimO = silhouette(player, '#ff6a1a');
  const rimB = silhouette(player, '#4b5bff');
  const glow = silhouette(player, '#ff5a1f', 30, 60);
  const HEADSET = [0.235, 0.185];     // visor centre in the cutout (fractions)
  const dust = (() => { const r = mulberry(7); return Array.from({ length: 70 }, () => [r(), r(), r(), r()]); })();

  // camera curve: zoom & roll as functions of progress p (0..1)
  function cam(p) {
    const a = inv(0.0, 0.16, p), b = inv(0.12, 0.70, p);
    const zoom = lerp(1, 1.12, easeOutCubic(a)) * Math.pow(30, easeInCubic(b) * 0.92 + easeInOutCubic(b) * 0.08);
    // the "speed turn": a camera roll that accelerates as we fall in
    const roll = -0.10 * easeInOutCubic(a) - 1.25 * easeInCubic(b) + 0.05 * Math.sin(p * 9);
    const focus = easeInOutCubic(inv(0.08, 0.5, p));
    const orbit = Math.sin(easeInOutCubic(inv(0, 0.7, p)) * Math.PI) * 1;  // fake orbit amount
    const speed = b > 0 && b < 1 ? Math.pow(b, 2) * 3 : 0;
    return { zoom, roll, focus, orbit, speed };
  }

  function drawScene(ctx, W, H, p, t, C) {
    const portrait = W / H < 1;
    const ph = H * (portrait ? 0.78 : 1.02);
    const pw = ph * player.width / player.height;
    const px = W * (portrait ? 0.56 : 0.52) - pw * 0.45;  // image left
    const py = H - ph + H * (portrait ? 0.02 : 0.06);
    const hx = px + HEADSET[0] * pw, hy = py + HEADSET[1] * ph;
    const fx = lerp(W / 2, hx, C.focus), fy = lerp(H / 2, hy, C.focus);

    // background: studio with neon haze, moves opposite (parallax orbit)
    ctx.save();
    ctx.fillStyle = '#07060c'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2); ctx.rotate(C.roll * 0.6); ctx.scale(1 + (C.zoom - 1) * 0.08, 1 + (C.zoom - 1) * 0.08); ctx.translate(-W / 2 + C.orbit * W * 0.06, -H / 2);
    let g = ctx.createRadialGradient(W * 0.3, H * 0.35, 0, W * 0.3, H * 0.35, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(90,60,255,0.55)'); g.addColorStop(1, 'rgba(90,60,255,0)');
    ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
    g = ctx.createRadialGradient(W * 0.82, H * 0.7, 0, W * 0.82, H * 0.7, Math.max(W, H) * 0.6);
    g.addColorStop(0, 'rgba(255,90,30,0.42)'); g.addColorStop(1, 'rgba(255,90,30,0)');
    ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
    // giant outline type behind the player
    const u = Math.min(W, H * 1.6) / 1600;
    ctx.font = `400 ${portrait ? 300 * u * 1.6 : 330 * u}px "Anton", Impact, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.strokeText('PLAYER', W / 2, H * (portrait ? 0.3 : 0.36));
    ctx.strokeText('ONE', W / 2, H * (portrait ? 0.5 : 0.7));
    // floor grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 40, H * 0.78); ctx.lineTo(W / 2 + i * 260, H * 1.2); ctx.stroke(); }
    for (let j = 0; j < 8; j++) { const y = H * 0.78 + Math.pow(j / 8, 2) * H * 0.42; ctx.beginPath(); ctx.moveTo(-W, y); ctx.lineTo(W * 2, y); ctx.stroke(); }
    ctx.restore();

    // player with camera transform
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(C.roll);
    ctx.scale(C.zoom, C.zoom);
    ctx.translate(-fx - C.orbit * W * 0.018, -fy);
    // glow behind
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.35 + 0.1 * Math.sin(t * 2);
    const k = ph / player.height;
    ctx.drawImage(glow, px - 60 * k, py - 60 * k, pw + 120 * k, ph + 120 * k);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // zoom blur copies
    const blurN = C.speed > 0.05 ? 5 : 0;
    for (let i = blurN; i >= 1; i--) {
      const s = 1 - i * 0.018 * Math.min(C.speed, 2.2);
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.translate(hx, hy); ctx.scale(s, s); ctx.translate(-hx, -hy);
      ctx.drawImage(player, px, py, pw, ph);
      ctx.restore();
    }
    ctx.drawImage(player, px, py, pw, ph);
    // rim lights
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22; ctx.drawImage(rimO, px + 5, py - 2, pw, ph);
    ctx.globalAlpha = 0.18; ctx.drawImage(rimB, px - 6, py, pw, ph);
    // visor glints & boot-up lights on the headset
    const boot = inv(0.05, 0.35, p);
    if (boot > 0) {
      const r = ph * 0.03;
      for (let i = 0; i < 3; i++) {
        const blink = 0.5 + 0.5 * Math.sin(t * 6 + i * 2);
        ctx.globalAlpha = boot * (0.5 + 0.5 * blink);
        const gg = ctx.createRadialGradient(hx - r * 1.4 + i * r * 1.1, hy - r * 0.8, 0, hx - r * 1.4 + i * r * 1.1, hy - r * 0.8, r * 1.2);
        gg.addColorStop(0, 'rgba(255,160,80,1)'); gg.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(hx - r * 1.4 + i * r * 1.1, hy - r * 0.8, r * 1.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();

    // dust motes (depth)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [a, b, c, d] of dust) {
      const z = 0.3 + c * 1.4;
      let x = ((a * W + t * 12 * z) % W), y = ((b * H - t * 8 * z) % H + H) % H;
      x = W / 2 + (x - W / 2) * (1 + (C.zoom - 1) * 0.04 * z);
      y = H / 2 + (y - H / 2) * (1 + (C.zoom - 1) * 0.04 * z);
      ctx.fillStyle = `rgba(255,200,160,${0.25 * d})`;
      ctx.beginPath(); ctx.arc(x, y, 1 + z * 1.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // speed lines toward the headset
    if (C.speed > 0.08) {
      const r = mulberry(Math.floor(t * 30) + 3);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const n = Math.floor(40 + 120 * Math.min(1, C.speed / 2));
      const D = Math.hypot(W, H);
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const r0 = D * (0.12 + r() * 0.35), r1 = r0 + D * (0.08 + r() * 0.3) * Math.min(1.4, C.speed);
        ctx.strokeStyle = r() > 0.75 ? `rgba(255,140,60,${0.5 * Math.min(1, C.speed)})` : `rgba(255,255,255,${0.35 * Math.min(1, C.speed)})`;
        ctx.lineWidth = 1 + r() * 2.2;
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
        ctx.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // VR lens frame: two lens circles that open into the world
  function drawLenses(ctx, W, H, p, gameT, opts) {
    const open = inv(0.62, 0.86, p);
    const D = Math.hypot(W, H);
    const portrait = W / H < 1;
    const sep = (portrait ? W * 0.26 : W * 0.2) * (1 - easeInOutCubic(inv(0.7, 0.86, p)));
    const r0 = Math.min(W, H) * (portrait ? 0.24 : 0.2);
    const R = lerp(r0 * 0.15, D * 0.75, easeInCubic(open) * 0.9 + easeOutExpo(open) * 0.1);
    const cy = H / 2;
    // black visor interior
    ctx.fillStyle = `rgba(3,3,6,${clamp(inv(0.56, 0.64, p))})`;
    ctx.fillRect(0, 0, W, H);
    if (open <= 0) return;
    // stereo views
    for (const s of [-1, 1]) {
      const cx = W / 2 + s * sep;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
      ctx.save();
      ctx.translate(s * sep * 0.15, 0);
      game.draw(ctx, W, H, gameT, opts);
      ctx.restore();
      // lens vignette
      const vg = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${0.85 * (1 - inv(0.8, 0.92, p))})`);
      ctx.fillStyle = vg; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();
      // chromatic rim
      const rimA = 1 - inv(0.82, 0.92, p);
      if (rimA > 0) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = Math.max(2, R * 0.025);
        ctx.strokeStyle = `rgba(255,80,40,${0.7 * rimA})`; ctx.beginPath(); ctx.arc(cx - 2, cy, R, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(60,160,255,${0.7 * rimA})`; ctx.beginPath(); ctx.arc(cx + 2, cy, R * 0.995, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }
    // white-out flash at break-through
    const fl = Math.sin(Math.PI * inv(0.8, 0.9, p));
    if (fl > 0) { ctx.fillStyle = `rgba(255,248,240,${fl * 0.85})`; ctx.fillRect(0, 0, W, H); }
  }

  function draw(ctx, W, H, p, t, gameT, opts = {}) {
    const C = cam(p);
    if (p < 0.66) drawScene(ctx, W, H, p, t, C);
    if (p > 0.5) drawLenses(ctx, W, H, p, gameT, opts.game || {});
    if (p >= 0.9) {
      // inside: subtle VR frame (barrel vignette)
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.62);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
    return C;
  }
  return { draw, cam };
}

export function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
