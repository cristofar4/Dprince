/* ==========================================================================
   VYRA — the camera dive
   A deterministic renderer: every frame is a pure function of scroll progress.
   The player puts the headset on and the camera falls through the lenses into
   the in-headset footage (assets/js/reel.js).
   ========================================================================== */

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, v) => clamp((v - a) / (b - a));
const easeOutExpo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInCubic = t => t * t * t;
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

/* ------------------------------------------------------------------ */
/*  Camera dive — the player puts on the headset and we fly inside     */
/* ------------------------------------------------------------------ */
export function createDive(imgs, reel) {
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
      reel.draw(ctx, W, H, gameT, opts);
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
