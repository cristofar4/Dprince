/* VYRA — the world inside the headset: real fight footage (a graded 12 s loop,
   see video/tools/reel.py) drawn through the dive's lenses, with a live game HUD.
   The HUD's damage events are the actual punches in the loop. */

export const REEL_LEN = 12;
// (t, target, damage) — keep in sync with REEL_HITS in video/tools/reel.py
const HITS = [[0.47, 2, 16], [1.85, 2, 8], [2.05, 2, 8], [3.2, 1, 10], [4.6, 2, 10], [5.35, 1, 14], [6.35, 2, 14], [7.3, 2, 10], [8.4, 2, 100]];
const KO_T = 8.4, WIN_T = 10.4;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const inv = (a, b, x) => clamp((x - a) / (b - a));
const easeOut = x => 1 - Math.pow(1 - x, 3);

export function reelState(t) {
  t = ((t % REEL_LEN) + REEL_LEN) % REEL_LEN;
  let hp1 = 100, hp2 = 100, chip1 = 100, chip2 = 100;
  for (const [th, who, d] of HITS) {
    if (t < th) break;
    const lag = inv(th + 0.25, th + 0.7, t);            // trailing "chip" damage
    if (who === 1) { chip1 = hp1 - d * lag; hp1 = Math.max(0, hp1 - d); } else { chip2 = hp2 - d * lag; hp2 = Math.max(0, hp2 - d); }
  }
  chip1 = Math.max(hp1, chip1); chip2 = Math.max(hp2, chip2);
  const phase = t >= WIN_T ? 'WIN' : t >= KO_T ? 'K.O.' : 'LIVE';
  return { t, hp1, hp2, chip1, chip2, phase, clock: Math.max(0, 47 - Math.floor(t * 2.4)) };
}

export function createReel() {
  const portrait = () => innerWidth / innerHeight < 1;
  const kind = portrait() ? 'port' : 'land';
  const video = document.createElement('video');
  video.muted = true; video.loop = true; video.playsInline = true; video.preload = 'auto';
  video.setAttribute('playsinline', ''); video.setAttribute('aria-hidden', 'true');
  for (const [ext, type] of [['webm', 'video/webm; codecs="vp9"'], ['mp4', 'video/mp4']]) {
    const s = document.createElement('source'); s.src = `assets/video/reel-${kind}.${ext}`; s.type = type; video.appendChild(s);
  }
  const poster = new Image(); poster.src = `assets/video/reel-${kind}.jpg`;
  let wanted = false;

  function play(on) {
    if (on === wanted) return;
    wanted = on;
    if (on) video.play().catch(() => {}); else video.pause();
  }

  function now() { return video.readyState >= 2 ? video.currentTime : 0; }

  function frame(ctx, W, H) {
    const src = video.readyState >= 2 ? video : (poster.complete && poster.naturalWidth ? poster : null);
    if (!src) { ctx.fillStyle = '#06050a'; ctx.fillRect(0, 0, W, H); return; }
    const sw = src.videoWidth || src.naturalWidth, sh = src.videoHeight || src.naturalHeight;
    const s = Math.max(W / sw, H / sh);
    ctx.drawImage(src, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
  }

  function bar(ctx, x, y, w, h, frac, chip, flip, c0, c1) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    const sk = h * 0.6;
    const path = (fw) => { ctx.beginPath(); ctx.moveTo(sk, 0); ctx.lineTo(fw, 0); ctx.lineTo(fw - sk, h); ctx.lineTo(0, h); ctx.closePath(); };
    path(w); ctx.fillStyle = 'rgba(8,7,12,.55)'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.stroke();
    if (chip > frac) { path(Math.max(sk, w * chip)); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill(); }
    if (frac > 0) {
      path(Math.max(sk, w * frac));
      const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.restore();
  }

  function hud(ctx, W, H, S, hudTop) {
    const u = Math.min(W, H * 1.2) / 1000;
    const pad = 28 * u, y = hudTop + 18 * u, bw = Math.min(W * 0.36, 420 * u), bh = 16 * u;
    ctx.save();
    bar(ctx, pad, y, bw, bh, S.hp1 / 100, S.chip1 / 100, false, '#ffb02e', '#ff4d12');
    bar(ctx, W - pad - bw, y, bw, bh, S.hp2 / 100, S.chip2 / 100, true, '#7fd4ff', '#3f5bff');
    ctx.font = `600 ${13 * u}px "Chakra Petch", sans-serif`; ctx.textBaseline = 'top';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left'; ctx.fillText('ONYX', pad + 4 * u, y + bh + 8 * u);
    ctx.textAlign = 'right'; ctx.fillText('KADE', W - pad - 4 * u, y + bh + 8 * u);
    // clock
    ctx.textAlign = 'center';
    ctx.font = `400 ${30 * u}px "Anton", Impact, sans-serif`;
    ctx.fillText(String(S.clock).padStart(2, '0'), W / 2, y - 6 * u);
    ctx.font = `600 ${10 * u}px "Chakra Petch", sans-serif`; ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.fillText('ROUND 1', W / 2, y + 30 * u);
    // live tag
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const blink = (performance.now() / 600) % 2 < 1.2;
    ctx.fillStyle = blink ? '#ff3b2f' : 'rgba(255,59,47,.35)';
    ctx.beginPath(); ctx.arc(pad + 5 * u, H - pad - 4 * u, 4.5 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = `600 ${11 * u}px "Chakra Petch", sans-serif`;
    ctx.fillText('LIVE · IN-HEADSET · 4K / 120 HZ', pad + 16 * u, H - pad);
    // K.O. / winner
    if (S.phase !== 'LIVE') {
      const k = S.phase === 'K.O.' ? inv(KO_T + 0.05, KO_T + 0.45, S.t) : inv(WIN_T, WIN_T + 0.4, S.t);
      const out = S.phase === 'K.O.' ? inv(WIN_T - 0.25, WIN_T, S.t) : inv(REEL_LEN - 0.3, REEL_LEN, S.t);
      const sc = 1 + 1.4 * (1 - easeOut(k));
      ctx.save();
      ctx.globalAlpha = k * (1 - out);
      ctx.translate(W / 2, H * 0.5); ctx.scale(sc, sc);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const big = S.phase === 'K.O.';
      ctx.font = `400 ${(big ? 170 : 74) * u}px "Anton", Impact, sans-serif`;
      const g = ctx.createLinearGradient(0, -80 * u, 0, 80 * u);
      g.addColorStop(0, '#fff6d6'); g.addColorStop(0.5, '#ffb02e'); g.addColorStop(1, '#ff4d12');
      ctx.shadowColor = 'rgba(255,100,20,.9)'; ctx.shadowBlur = 34 * u;
      ctx.fillStyle = g; ctx.fillText(big ? 'K.O.' : 'ONYX WINS', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // the dive calls draw(ctx, W, H, t, opts) inside each lens; t is ignored: the footage runs in real time
  function draw(ctx, W, H, _t, opts = {}) {
    frame(ctx, W, H);
    const S = reelState(now());
    if (!opts.noHUD) hud(ctx, W, H, S, opts.hudTop || 0);
    return S;
  }

  return { draw, play, video, state: () => reelState(now()) };
}
