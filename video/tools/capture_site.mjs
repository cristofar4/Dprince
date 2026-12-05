// Record the VYRA website frame by frame for the trailer's showcase.
//
// The page runs on a virtual clock: requestAnimationFrame, timers, performance.now and
// Date.now are replaced, CSS animations are paused and scrubbed, and the in-headset
// <video> is seeked to the exact frame. Each frame advances the clock by 1/fps and takes
// a screenshot, so motion is perfectly even however slow the browser is.
// No server: every request to http://vyra.local/ is answered straight from the repo.
//
// usage: node capture_site.mjs [shot ...]          (default: all shots)
//   -> video/build/site/<shot>/00000.jpg ...
// needs: python3 reel.py capture   (all-intra reel copies, for frame-exact seeking)
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(ROOT, 'video', 'build', 'site');
const CAP = path.join(OUT, 'cap');
const ORIGIN = 'http://vyra.local';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon',
};

async function routeRepo(context) {
  await context.route(`${ORIGIN}/**`, async route => {
    const req = route.request();
    let p = decodeURIComponent(new URL(req.url()).pathname);
    if (p.endsWith('/')) p += 'index.html';
    let file = path.join(ROOT, p);
    const m = p.match(/^\/assets\/video\/(reel-(land|port))\.(webm|mp4)$/);
    if (m) {
      // serve the all-intra capture copy for both sources so the page always takes it
      if (m[3] === 'mp4') return route.fulfill({ status: 404, body: '' });
      const cap = path.join(CAP, `${m[1]}.webm`);
      if (fs.existsSync(cap)) file = cap;
    }
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    const body = fs.readFileSync(file);
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers()['range'];
    if (range) {
      const [a, b] = range.replace('bytes=', '').split('-');
      const start = +a || 0, end = b ? Math.min(+b, body.length - 1) : body.length - 1;
      return route.fulfill({ status: 206, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${body.length}` }, body: body.subarray(start, end + 1) });
    }
    return route.fulfill({ status: 200, headers: { 'content-type': type, 'accept-ranges': 'bytes' }, body });
  });
}

// ------------------------------------------------------------------ the virtual clock
function virtualClock() {
  const realTimeout = window.setTimeout.bind(window);
  const epoch = Date.now();
  let now = 0, rafId = 0, tid = 1e6;
  let rafs = new Map();
  const timers = new Map();
  const birth = new WeakMap();
  const videos = new Set();
  performance.now = () => now;
  Date.now = () => epoch + now;
  window.requestAnimationFrame = cb => { const id = ++rafId; rafs.set(id, cb); return id; };
  window.cancelAnimationFrame = id => { rafs.delete(id); };
  window.setTimeout = (cb, ms = 0, ...a) => { const id = ++tid; timers.set(id, { at: now + Math.max(0, +ms || 0), cb, a, every: 0 }); return id; };
  window.clearTimeout = id => { timers.delete(id); };
  window.setInterval = (cb, ms = 0, ...a) => { const id = ++tid; const e = Math.max(1, +ms || 0); timers.set(id, { at: now + e, cb, a, every: e }); return id; };
  window.clearInterval = id => { timers.delete(id); };
  const P = HTMLMediaElement.prototype, realPause = P.pause;
  P.play = function () { if (!this.__vplay) { this.__vplay = true; this.__vstart = now - (this.currentTime || 0) * 1000; } videos.add(this); return Promise.resolve(); };
  P.pause = function () { this.__vplay = false; return realPause.call(this); };

  function runTimers(end) {
    for (;;) {
      let next = null;
      for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
      if (!next) return;
      const [id, t] = next;
      now = Math.max(now, t.at);
      if (t.every) t.at += t.every; else timers.delete(id);
      try { typeof t.cb === 'function' ? t.cb(...t.a) : (0, eval)(t.cb); } catch (e) { console.error(e); }
    }
  }
  window.__vt = {
    realTimeout,
    now: () => now,
    // advance the clock: timers, then one animation frame, then scrub CSS animations
    step(ms) {
      const end = now + ms;
      runTimers(end);
      now = end;
      const list = [...rafs.values()];
      rafs = new Map();
      for (const cb of list) { try { cb(now); } catch (e) { console.error(e); } }
      for (const a of document.getAnimations()) {
        if (!birth.has(a)) birth.set(a, now);
        if (a.playState !== 'paused') a.pause();
        a.currentTime = Math.max(0, now - birth.get(a));
      }
    },
    // seek every playing video to where it should be at time `at`
    async seekVideos(at) {
      const jobs = [];
      for (const v of videos) {
        if (!v.__vplay || !(v.duration > 0)) continue;
        let ct = (at - v.__vstart) / 1000;
        ct = v.loop ? ((ct % v.duration) + v.duration) % v.duration : Math.min(ct, v.duration - 0.01);
        ct = Math.round(ct * 24) / 24 + 0.5 / 24;   // the middle of a source frame
        if (Math.abs(v.currentTime - ct) < 1e-3) continue;
        jobs.push(new Promise(res => {
          const done = () => { v.removeEventListener('seeked', done); res(); };
          v.addEventListener('seeked', done);
          realTimeout(done, 4000);
          v.currentTime = ct;
        }));
      }
      await Promise.all(jobs);
    },
    // shift a playing video's start so it is at `sec` right now
    cue(sel, sec) { for (const v of videos) if (!sel || v.matches(sel)) v.__vstart = now - sec * 1000; },
  };
}

// ------------------------------------------------------------------ recorder
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// piecewise-eased path through keys [[t, v], ...]
function path1(keys, t, fn = ease) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
    if (t <= t1) return v0 + (v1 - v0) * fn((t - t0) / (t1 - t0));
  }
  return keys[keys.length - 1][1];
}

async function open(browser, mobile) {
  const ctx = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await routeRepo(ctx);
  await ctx.addInitScript(virtualClock);
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

// advance without recording (small steps so GSAP/Lenis integrate smoothly)
async function idle(page, sec, dt = 1000 / 30) {
  await page.evaluate(async ([sec, dt]) => {
    const n = Math.round(sec * 1000 / dt);
    for (let i = 0; i < n; i++) {
      window.__vt.step(dt);
      if (i % 6 === 5) await new Promise(r => window.__vt.realTimeout(r, 0));
    }
  }, [sec, dt]);
}

async function record(page, name, { dur, fps = 24, each }) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const n = Math.round(dur * fps), dt = 1000 / fps;
  const st = Date.now();
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    if (each) await each(t, i);
    await page.evaluate(async dt => { await window.__vt.seekVideos(window.__vt.now() + dt); window.__vt.step(dt); }, dt);
    await page.screenshot({ path: path.join(dir, String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
  }
  console.log(`${name}: ${n} frames @${fps} in ${((Date.now() - st) / 1000).toFixed(1)}s`);
}

const scrollTo = (page, y) => page.evaluate(y => {
  const l = window.vyra && window.vyra.lenis;
  if (l) l.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
}, y);
const geo = page => page.evaluate(() => {
  const top = s => { const e = document.querySelector(s); return e.getBoundingClientRect().top + window.scrollY; };
  const imm = document.querySelector('.immersion');
  return {
    vh: innerHeight, max: document.documentElement.scrollHeight - innerHeight,
    services: top('.services'), imm: top('.immersion'), immLen: imm.offsetHeight - innerHeight,
    work: top('.work'), studio: top('.studio'), voices: top('.voices'), contact: top('.contact'),
  };
});
const center = (page, sel) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);

// ------------------------------------------------------------------ shots
const SHOTS = {
  // the lens loader counts up, the stereo iris opens, the hero assembles; the cursor drifts in
  async intro(browser) {
    const { ctx, page } = await open(browser, false);
    const chip = await center(page, '.chip-1');
    const pathXY = [[0, [1500, 700]], [3.4, [1500, 700]], [4.6, [980, 560]], [5.6, [chip[0] - 30, chip[1] + 4]], [6.5, [chip[0] - 10, chip[1]]]];
    await record(page, 'intro', {
      dur: 6.5, each: async t => {
        if (t < 3.4) return;
        await page.mouse.move(path1(pathXY.map(([k, v]) => [k, v[0]]), t), path1(pathXY.map(([k, v]) => [k, v[1]]), t));
      },
    });
    await ctx.close();
  },
  // the island nav: the blob glides across the links, then the panel menu opens
  async nav(browser) {
    const { ctx, page } = await open(browser, false);
    await idle(page, 6);
    const links = await page.evaluate(() => [...document.querySelectorAll('.island-links a')].map(a => { const r = a.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    const burger = await center(page, '.island-full .island-burger');
    await page.mouse.move(links[0][0], links[0][1] + 60);
    await idle(page, 0.5);
    const keys = [[0, links[0]], [0.35, links[0]], [0.85, links[2]], [1.3, links[4]], [1.75, burger]];
    let clicked = false, hovered = false;
    await record(page, 'nav', {
      dur: 4.6, each: async t => {
        if (t <= 1.8) {
          await page.mouse.move(path1(keys.map(([k, v]) => [k, v[0]]), t), path1(keys.map(([k, v]) => [k, v[1]]), t));
        }
        if (t >= 1.85 && !clicked) { clicked = true; await page.mouse.down(); await page.mouse.up(); }
        if (t >= 3.0 && !hovered) {
          hovered = true;
          const items = await page.evaluate(() => [...document.querySelectorAll('.island-panel a')].map(a => { const r = a.getBoundingClientRect(); return [r.x + Math.min(r.width / 2, 140), r.y + r.height / 2, r.width]; }).filter(r => r[2] > 0));
          if (items[2]) await page.mouse.move(items[2][0], items[2][1], { steps: 4 });
        }
      },
    });
    await ctx.close();
  },
  // scroll the immersion section: put the headset on and dive through the lenses
  async dive(browser) {
    const { ctx, page } = await open(browser, false);
    await idle(page, 6);
    const g = await geo(page);
    await page.mouse.move(1500, 880);
    await scrollTo(page, g.imm - g.vh * 0.25);
    await idle(page, 0.6);
    const P = [[0, -0.25], [0.5, 0.02], [1.9, 0.5], [2.9, 0.78], [3.6, 0.9], [4.2, 0.93]];
    await record(page, 'dive', {
      dur: 4.2, fps: 48, each: async t => {
        const p = path1(P, t, x => x);
        await scrollTo(page, p < 0 ? g.imm + p * g.vh : g.imm + p * g.immLen);
      },
    });
    await ctx.close();
  },
  // the services cards, a slow push down the stack
  async services(browser) {
    const { ctx, page } = await open(browser, false);
    await idle(page, 6);
    const g = await geo(page);
    await page.mouse.move(1500, 880);
    await scrollTo(page, g.services - 120);
    await idle(page, 0.8);
    await record(page, 'services', { dur: 1.6, fps: 48, each: async t => { await scrollTo(page, path1([[0, g.services - 120], [1.6, g.services + 70]], t)); } });
    await ctx.close();
  },
  // work (horizontal) -> studio -> voices -> contact, fast, for motion blur
  async tour(browser) {
    const { ctx, page } = await open(browser, false);
    await idle(page, 6);
    const g = await geo(page);
    await page.mouse.move(1500, 880);
    const K = [[0, g.work + (g.studio - g.work) * 0.05], [0.55, g.work + (g.studio - g.work) * 0.3], [1.1, g.work + (g.studio - g.work) * 0.62],
      [1.7, g.studio + 20], [2.15, g.voices - g.vh * 0.1], [2.75, g.contact], [3.1, g.contact + 10]];
    await scrollTo(page, K[0][1]);
    await idle(page, 0.8);
    await record(page, 'tour', { dur: 3.1, fps: 48, each: async t => { await scrollTo(page, path1(K, t)); } });
    await ctx.close();
  },
  // a clean, live hero for the closing card (no cursor)
  async heroloop(browser) {
    const { ctx, page } = await open(browser, false);
    await idle(page, 6.5);
    await record(page, 'heroloop', { dur: 3.0 });
    await ctx.close();
  },
  // inside the game on a phone: the K.O.
  async inside(browser) {
    const { ctx, page } = await open(browser, true);
    await idle(page, 6);
    const g = await geo(page);
    await scrollTo(page, g.imm + g.immLen * 0.915);
    await idle(page, 1.0);
    await page.evaluate(() => window.__vt.cue('', 6.6));
    await record(page, 'inside', { dur: 3.6 });
    await ctx.close();
  },
  // the mobile site: hero, scroll, island menu
  async mobile(browser) {
    const { ctx, page } = await open(browser, true);
    await idle(page, 6);
    const g = await geo(page);
    const K = [[0, 0], [0.9, 0], [2.0, g.services - 30], [2.6, g.services + 60]];
    let tapped = false;
    await record(page, 'mobile', {
      dur: 4.4, each: async t => {
        if (t <= 2.6) await scrollTo(page, path1(K, t));
        if (t >= 2.75 && !tapped) {
          tapped = true;
          const b = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-open-panel]')].find(e => e.offsetParent); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
          await page.touchscreen.tap(b[0], b[1]);
        }
      },
    });
    await ctx.close();
  },
};

const want = process.argv.slice(2);
const browser = await chromium.launch();
for (const name of want.length ? want : Object.keys(SHOTS)) {
  if (!SHOTS[name]) { console.error('unknown shot', name); continue; }
  await SHOTS[name](browser);
}
await browser.close();
