/* VYRA — site orchestrator */
import { createGame, createDive, loadImage, gameState } from './scenes.js';
import { initIsland } from './nav.js';
import { initRibbon } from './ribbon.js';

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inv = (a, b, v) => clamp((v - a) / (b - a));

/* ------------------------------------------------------------------ */
/* letter-roll text                                                    */
/* ------------------------------------------------------------------ */
$$('.roll').forEach(el => {
  const t = el.dataset.text || el.textContent;
  el.setAttribute('aria-label', t);
  el.innerHTML = [...t].map((c, i) => {
    const ch = c === ' ' ? ' ' : c;
    return `<span class="ch" aria-hidden="true" style="--i:${i}" data-c="${ch}">${ch}</span>`;
  }).join('');
});

/* ------------------------------------------------------------------ */
/* smooth scroll                                                       */
/* ------------------------------------------------------------------ */
let lenis = null;
if (!reduce && Lenis) {
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 1, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  lenis.stop();
}
window.vyra = { get lenis() { return lenis; } };
$$('a[href^="#"]:not([data-target])').forEach(a => a.addEventListener('click', e => {
  const id = a.getAttribute('href').slice(1);
  const el = id ? document.getElementById(id) : null;
  if (!el) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(id === 'top' ? 0 : el, { duration: 1.6, easing: t => 1 - Math.pow(1 - t, 4) });
  else el.scrollIntoView({ behavior: 'smooth' });
}));

/* ------------------------------------------------------------------ */
/* assets + preloader                                                  */
/* ------------------------------------------------------------------ */
const loaderNum = $('#loaderNum'), loaderStatus = $('#loaderStatus'), loader = $('#loader');
const STATUS = ['Calibrating lenses', 'Tracking space', 'Loading world', 'Syncing fighters', 'Ready, Player One'];
const files = { hero: 'hero-hold', stage: 'stage-alley', p1: 'fighter-onyx', p2: 'fighter-kade', player: 'player-vr' };
let loaded = 0;
const total = Object.keys(files).length + 1;
const prog = { v: 0 };
const bump = () => { loaded++; gsap.to(prog, { v: loaded / total, duration: 0.6, ease: 'power2.out' }); };
const fontsReady = Promise.all(['800 40px "Inter Tight"', '400 40px "Anton"', '700 40px "Chakra Petch"', '600 40px "Chakra Petch"'].map(f => document.fonts.load(f))).then(bump);
const imgs = {};
const imgLoads = Object.entries(files).map(([k, f]) => loadImage(`assets/img/${f}.webp`).then(i => { imgs[k] = i; bump(); }));

const counter = { v: 0 };
gsap.ticker.add(() => {
  counter.v += (Math.min(prog.v, counter.t ?? 1) - counter.v) * 0.12;
  const n = Math.round(counter.v * 100);
  loaderNum.textContent = String(n).padStart(3, '0');
  loaderStatus.textContent = STATUS[Math.min(STATUS.length - 1, Math.floor(counter.v * STATUS.length))];
  $$('.loader-lens i').forEach(i => i.style.setProperty('--s', (0.35 + counter.v * 0.65).toFixed(3)));
});

const minTime = new Promise(r => setTimeout(r, reduce ? 200 : 1500));
Promise.all([...imgLoads, fontsReady, minTime]).then(start).catch(err => { console.error(err); start(); });

/* ------------------------------------------------------------------ */
/* cursor + magnetic                                                   */
/* ------------------------------------------------------------------ */
const cursor = $('#cursor'), cursorLabel = $('#cursorLabel');
if (fine) {
  const ring = $('.cursor-ring'), dot = $('.cursor-dot');
  const rx = gsap.quickTo(ring, 'x', { duration: 0.45, ease: 'expo.out' }), ry = gsap.quickTo(ring, 'y', { duration: 0.45, ease: 'expo.out' });
  const dx = gsap.quickTo(dot, 'x', { duration: 0.08 }), dy = gsap.quickTo(dot, 'y', { duration: 0.08 });
  window.addEventListener('pointermove', e => { cursor.classList.add('is-on'); rx(e.clientX); ry(e.clientY); dx(e.clientX); dy(e.clientY); });
  window.addEventListener('pointerdown', () => cursor.classList.add('is-down'));
  window.addEventListener('pointerup', () => cursor.classList.remove('is-down'));
  document.addEventListener('pointerover', e => {
    const t = e.target.closest('[data-cursor]');
    if (t) { cursorLabel.textContent = t.dataset.cursor; cursor.classList.add('is-label'); }
  });
  document.addEventListener('pointerout', e => {
    const t = e.target.closest('[data-cursor]');
    if (t && !t.contains(e.relatedTarget)) cursor.classList.remove('is-label');
  });
  $$('.magnetic').forEach(el => {
    const xTo = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.5)' }), yTo = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.5)' });
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      xTo((mx - r.width / 2) * 0.28); yTo((my - r.height / 2) * 0.35);
      el.style.setProperty('--mx', mx + 'px'); el.style.setProperty('--my', my + 'px');
    });
    el.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
  });
}

/* ------------------------------------------------------------------ */
/* hero layout: place the subject so the headset lands centre-right    */
/* ------------------------------------------------------------------ */
const hero = $('.hero'), heroFigure = $('#heroFigure'), heroStage = $('#heroStage');
function layoutHero() {
  if (innerWidth <= 900) { heroFigure.style.removeProperty('--fig-w'); heroFigure.style.removeProperty('--fig-left'); return; }
  const W = innerWidth, H = hero.offsetHeight;
  const figW = Math.min(H * 0.76 * 16 / 9, W * 0.94);
  const centre = W * (W > 1600 ? 0.64 : 0.66);
  const left = centre - 0.525 * figW;
  heroFigure.style.setProperty('--fig-w', figW + 'px');
  heroFigure.style.setProperty('--fig-left', left + 'px');
}
layoutHero();

/* ------------------------------------------------------------------ */
/* start                                                               */
/* ------------------------------------------------------------------ */
function start() {
  counter.t = 1; prog.v = 1;
  const game = createGame({ stage: imgs.stage, p1: imgs.p1, p2: imgs.p2 });
  const dive = createDive({ player: imgs.player }, game);
  const island = initIsland({ gsap, lenis, getSection: () => currentSection });
  const ribbon = initRibbon($('#ribbonCanvas'), heroFigure, imgs.hero);

  /* ---------- section tracking ---------- */
  // measured live (pin spacers added later would make cached trigger positions stale)
  let currentSection = 'top';
  const secEls = $$('[data-section]').map(el => ({ el, id: el.id || 'studio' }));
  const trackSection = () => {
    const line = innerHeight * 0.45;
    for (const { el, id } of secEls) { const r = el.getBoundingClientRect(); if (r.top <= line && r.bottom > line) { currentSection = id; return; } }
  };
  const darkSecs = $$('.immersion, .work, .contact');

  /* ---------- exit loader: stereo iris opens through the lenses ---------- */
  const tl = gsap.timeline({ delay: 0.35 });
  const iris = { r: 0 };
  const lensOffset = () => ($('.loader-lens').getBoundingClientRect().width / 2) + Math.min(innerWidth * 0.04, 56) / 2;
  const setIris = () => {
    const o = lensOffset();
    const m = `radial-gradient(circle at calc(50% - ${o}px) 50%, transparent ${iris.r}px, #000 ${iris.r + 1.5}px), radial-gradient(circle at calc(50% + ${o}px) 50%, transparent ${iris.r}px, #000 ${iris.r + 1.5}px)`;
    loader.style.webkitMaskImage = m; loader.style.maskImage = m;
  };
  loader.style.webkitMaskComposite = 'source-in'; loader.style.maskComposite = 'intersect';
  tl.to('.loader-meta, .loader-count', { opacity: 0, y: 20, duration: 0.5, ease: 'power2.in' })
    .to('.loader-lens i', { '--s': 1.6, duration: 0.5, ease: 'power2.in' }, 0)
    .to(iris, { r: Math.hypot(innerWidth, innerHeight), duration: 1.35, ease: 'expo.inOut', onUpdate: setIris }, 0.35)
    .set(loader, { display: 'none' })
    .add(() => { document.body.classList.remove('is-loading'); lenis && lenis.start(); });

  // hero intro (overlaps the iris)
  const ht = gsap.timeline({ delay: 0.95 });
  ht.add(island.intro(), 0)
    .from('.brand, .nav-cta', { y: -40, opacity: 0, duration: 1, stagger: 0.08, ease: 'expo.out' }, 0)
    .from('.hero-title .line-in', { yPercent: 115, rotate: 3, duration: 1.3, stagger: 0.1, ease: 'expo.out' }, 0.05)
    .from('.hero-copy .reveal-up', { y: 30, opacity: 0, duration: 1, stagger: 0.08, ease: 'expo.out' }, 0.25)
    .from(heroFigure, { yPercent: 12, scale: 1.08, opacity: 0, duration: 1.6, ease: 'expo.out', transformOrigin: '55% 100%' }, 0)
    .from('.chip', { y: 30, opacity: 0, scale: 0.92, duration: 1, stagger: 0.1, ease: 'expo.out' }, 0.6)
    .from('.lens-tag, .latest, .scroll-hint', { y: 20, opacity: 0, duration: 0.9, stagger: 0.08, ease: 'expo.out' }, 0.8)
    .to('.lens, .lens-glare', { opacity: 1, duration: 0.08, repeat: 5, yoyo: true, ease: 'none' }, 0.9)
    .set('.lens, .lens-glare', { opacity: 1 })
    .to(ribbon ? ribbon.state : {}, { alpha: 1, duration: 0.6 }, 0.5)
    .to(ribbon ? ribbon.state : {}, { reveal: 1.02, duration: 2.2, ease: 'power3.inOut' }, 0.5)
    .add(countUp, 0.6);

  function countUp() {
    $$('.count').forEach(el => {
      const o = { v: 0 };
      gsap.to(o, { v: +el.dataset.to, duration: 2, ease: 'expo.out', onUpdate: () => { el.textContent = Math.round(o.v); } });
    });
  }

  /* ---------- hero: mouse parallax + scroll out ---------- */
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  window.addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; });
  if (!reduce) {
    gsap.to('.hero-copy', { yPercent: -18, opacity: 0, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 20%', scrub: true } });
    gsap.to(heroStage, { y: () => innerHeight * 0.12, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  }

  /* ---------- wires from chips to the subject ---------- */
  const wires = $('#heroWires');
  function drawWires() {
    if (innerWidth <= 900) return;
    const sr = heroStage.getBoundingClientRect(), fr = heroFigure.getBoundingClientRect();
    let html = '';
    $$('.chip, .lens-tag').forEach(c => {
      const [ax, ay] = c.dataset.anchor.split(',').map(Number);
      const cr = c.getBoundingClientRect();
      const tx = fr.left + fr.width * ax - sr.left, ty = fr.top + fr.height * ay - sr.top;
      if (c.classList.contains('lens-tag')) {
        c.style.left = (tx - cr.width / 2) + 'px'; c.style.top = (ty - cr.height / 2) + 'px';
        return;
      }
      const sx = cr.left - sr.left, sy = cr.top + cr.height / 2 - sr.top;
      const mx = (sx + tx) / 2;
      html += `<path d="M${sx},${sy} C${mx},${sy} ${mx},${ty} ${tx},${ty}"/><circle cx="${tx}" cy="${ty}" r="4.5"/>`;
    });
    wires.innerHTML = html;
  }

  /* ---------- lenses: the game plays inside the headset ---------- */
  const lensL = $('#lensL'), lensR = $('#lensR');
  const lctxL = lensL.getContext('2d'), lctxR = lensR.getContext('2d');
  const off = document.createElement('canvas'); const octx = off.getContext('2d');
  function sizeLenses() {
    const r = lensL.getBoundingClientRect();
    const s = Math.min(320, Math.max(64, Math.round(r.width * Math.min(devicePixelRatio, 2))));
    for (const c of [lensL, lensR]) { c.width = s; c.height = s; }
    off.width = Math.round(s * 1.6); off.height = Math.round(s * 1.6);
  }
  sizeLenses();
  let heroVisible = true;
  new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }).observe(hero);

  /* ---------- crossing bands ---------- */
  const words = ['Strategy', 'Design', 'Digital', 'Growth', 'Immersive', 'Brand Worlds', 'VR', 'Motion'];
  $$('.band-track').forEach((tr, i) => {
    const one = `<span>${words.map(w => `${w}<i>✦</i>`).join('')}</span>`;
    tr.innerHTML = one.repeat(4);
    tr.dataset.dir = i ? 1 : -1;
  });
  const bandX = [0, 0];
  let vel = 0;

  /* ---------- services accordion ---------- */
  const accs = $$('.acc');
  const openAcc = a => accs.forEach(x => x.classList.toggle('is-open', x === a));
  accs.forEach(a => { a.addEventListener('click', () => openAcc(a)); if (fine) a.addEventListener('mouseenter', () => openAcc(a)); });
  gsap.from('.services .sec-title, .services .sec-lead, .services .eyebrow', { y: 40, opacity: 0, duration: 1.1, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: '.services', start: 'top 75%' } });
  gsap.from(accs, { y: 80, opacity: 0, duration: 1.2, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: '.accordion', start: 'top 85%' } });

  /* ---------- immersion: put it on → dive → inside the game ---------- */
  const imm = $('#immersion'), immCanvas = $('#immCanvas'), ictx = immCanvas.getContext('2d');
  const immLayers = $$('.imm-layer, .imm-hud');
  const immPct = $('#immPct'), immBar = $('#immBar');
  let immP = 0, immActive = false, gameStart = null;
  const immST = ScrollTrigger.create({ trigger: imm, start: 'top top', end: 'bottom bottom', onUpdate: s => { immP = s.progress; }, onToggle: s => { immActive = s.isActive; } });
  let immVisible = false;
  new IntersectionObserver(([e]) => { immVisible = e.isIntersecting; }).observe(imm);
  function sizeImm() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    let w = innerWidth * dpr, h = innerHeight * dpr;
    const maxPx = 2.4e6;
    if (w * h > maxPx) { const k = Math.sqrt(maxPx / (w * h)); w *= k; h *= k; }
    immCanvas.width = Math.round(w); immCanvas.height = Math.round(h);
  }
  sizeImm();
  gsap.from('.imm-title .line-in', { yPercent: 110, duration: 1.2, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: imm, start: 'top 60%' } });

  /* ---------- work: horizontal gallery ---------- */
  const track = $('#workTrack'), workBar = $('#workBar'), workIdx = $('#workIdx');
  const cards = $$('.card', track);
  const dist = () => Math.max(0, track.scrollWidth - innerWidth);
  gsap.to(track, {
    x: () => -dist(), ease: 'none',
    scrollTrigger: {
      trigger: '.work', pin: '.work-pin', start: 'top top', end: () => '+=' + dist(), scrub: 1, invalidateOnRefresh: true,
      onUpdate: s => {
        workBar.style.transform = `scaleX(${s.progress})`;
        workIdx.textContent = String(Math.min(6, 1 + Math.floor(s.progress * 6.2))).padStart(2, '0');
      },
    },
  });
  cards.forEach(c => {
    const img = c.querySelector('img');
    if (!img) return;
    gsap.fromTo(img, { xPercent: 6 }, { xPercent: -6, ease: 'none', scrollTrigger: { trigger: '.work', start: 'top top', end: () => '+=' + dist(), scrub: true, invalidateOnRefresh: true } });
  });
  gsap.from('.work-head > *', { y: 40, opacity: 0, duration: 1, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: '.work', start: 'top 70%' } });

  /* ---------- manifesto: words light up as you read ---------- */
  const man = $('#manifesto');
  const walk = node => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) frag.appendChild(document.createTextNode(' '));
          else { const s = document.createElement('span'); s.className = 'w'; s.textContent = part; frag.appendChild(s); }
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName === 'EM') walk(n);
    });
  };
  walk(man);
  const mw = $$('.w', man);
  ScrollTrigger.create({ trigger: man, start: 'top 80%', end: 'bottom 45%', scrub: true, onUpdate: s => {
    const n = s.progress * mw.length;
    mw.forEach((w, i) => { w.style.opacity = (0.14 + 0.86 * clamp(n - i)).toFixed(3); });
  } });
  gsap.from('.pill-img', { scale: 0, duration: 1, ease: 'back.out(2)', stagger: 0.2, scrollTrigger: { trigger: man, start: 'top 70%' } });
  gsap.from('.studio-shot, .step', { y: 60, opacity: 0, duration: 1.1, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: '.studio-grid', start: 'top 85%' } });

  /* ---------- voices drift ---------- */
  const vrow = $('#voices');
  gsap.fromTo(vrow, { x: () => innerWidth * 0.1 }, { x: () => -(vrow.scrollWidth - innerWidth * 0.9), ease: 'none', scrollTrigger: { trigger: '.voices', start: 'top bottom', end: 'bottom top', scrub: 1, invalidateOnRefresh: true } });
  gsap.from('.voices .sec-head > *', { y: 40, opacity: 0, duration: 1, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: '.voices', start: 'top 75%' } });

  /* ---------- contact ---------- */
  gsap.from('.contact-title .line-in', { yPercent: 110, duration: 1.3, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: '.contact', start: 'top 70%' } });
  gsap.from('.orb', { scale: 0.4, rotate: -40, opacity: 0, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: '.contact', start: 'top 60%' } });
  gsap.from('.giant span', { yPercent: 100, duration: 1.4, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: '.giant', start: 'top 95%' } });
  const footClock = $('#footClock');
  const ffmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Africa/Lagos' });
  setInterval(() => { footClock.textContent = ffmt.format(new Date()) + ' WAT'; }, 1000);

  /* ---------- reel modal ---------- */
  const reel = $('#reel'), video = $('#reelVideo');
  $('#playReel').addEventListener('click', () => { reel.classList.add('is-open'); reel.setAttribute('aria-hidden', 'false'); lenis && lenis.stop(); video.play().catch(() => {}); });
  const closeReel = () => { reel.classList.remove('is-open'); reel.setAttribute('aria-hidden', 'true'); video.pause(); lenis && lenis.start(); };
  $('#reelClose').addEventListener('click', closeReel);
  reel.addEventListener('click', e => { if (e.target === reel) closeReel(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && reel.classList.contains('is-open')) closeReel(); });

  /* ---------- resize ---------- */
  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { layoutHero(); sizeLenses(); sizeImm(); ribbon && ribbon.resize(); drawWires(); ScrollTrigger.refresh(); }, 120);
  });
  drawWires();

  /* ================================================================ */
  /* frame loop                                                       */
  /* ================================================================ */
  const t0 = performance.now();
  let lastY = window.scrollY, frame = 0;
  gsap.ticker.add(() => {
    const now = performance.now(), t = (now - t0) / 1000;
    const y = lenis ? lenis.scroll : window.scrollY;
    vel += ((y - lastY) - vel) * 0.1; lastY = y;
    mouse.sx += (mouse.x - mouse.sx) * 0.06; mouse.sy += (mouse.y - mouse.sy) * 0.06;
    const heroH = hero.offsetHeight;

    // hero
    if (heroVisible) {
      if (fine && !reduce) {
        gsap.set(heroFigure, { x: mouse.sx * -12, rotateZ: mouse.sx * 0.4 });
        $$('.chip').forEach((c, i) => gsap.set(c, { x: mouse.sx * (14 + i * 6), y: mouse.sy * (10 + i * 4) }));
      }
      if (ribbon) {
        ribbon.state.mx = mouse.sx; ribbon.state.my = mouse.sy;
        ribbon.state.scroll = clamp(y / heroH);
        ribbon.render(t);
      }
      // lenses: render one game view, show it stereo in both lenses
      const gt = t * 1.0 + 3;
      octx.save();
      game.draw(octx, off.width, off.height, gt, { fit: 'cover', zoom: 1.5, noHUD: true });
      octx.restore();
      const s = lensL.width, o = (off.width - s) / 2;
      lctxL.drawImage(off, o - s * 0.04, o, s, s, 0, 0, s, s);
      lctxR.drawImage(off, o + s * 0.04, o, s, s, 0, 0, s, s);
      if (++frame % 6 === 0) drawWires();
    }

    // bands
    const bandSpeed = 0.6 + Math.min(12, Math.abs(vel)) * 0.35;
    $$('.band-track').forEach((tr, i) => {
      const dir = +tr.dataset.dir * (vel < -0.5 ? -1 : 1);
      bandX[i] += dir * bandSpeed;
      const w = tr.scrollWidth / 4;
      const x = ((bandX[i] % w) + w) % w;
      tr.style.transform = `translate3d(${-x}px,0,0)`;
    });

    // immersion
    let extra = '';
    if (immVisible) {
      const p = immP;
      if (p > 0.6 && gameStart === null) gameStart = t - 0.2;
      if (p < 0.52) gameStart = null;
      const gt = gameStart === null ? 0 : (t - gameStart);
      dive.draw(ictx, immCanvas.width, immCanvas.height, p, t, gt, { game: { fit: innerWidth / innerHeight < 1 ? 'contain' : 'cover', follow: innerWidth / innerHeight < 1 ? 0.6 : 0, hudTop: (innerWidth <= 900 ? 70 : 84) * immCanvas.height / innerHeight } });
      immLayers.forEach(l => {
        const [a, b] = l.dataset.range.split(',').map(Number);
        const k = Math.min(inv(a, a + (b - a) * 0.2, p), 1 - inv(b - (b - a) * 0.25, b, p));
        l.style.opacity = k.toFixed(3);
        l.style.transform = (l.classList.contains('imm-enter') ? 'translate(-50%,-50%) ' : '') + `translateY(${((1 - k) * 24).toFixed(1)}px)`;
      });
      immPct.textContent = Math.round(inv(0.36, 0.62, p) * 100);
      immBar.style.transform = `scaleX(${p})`;
      if (immActive && gameStart !== null && p > 0.82) {
        const S = gameState(gt);
        extra = S.phase === 'K.O.' ? 'K.O. · ONYX WINS' : S.phase === 'LIVE' ? `ONYX ${S.hp1} · KADE ${S.hp2}` : S.phase;
      } else if (immActive && p > 0.3) extra = `DIVE ${Math.round(inv(0.3, 0.82, p) * 100)}%`;
    }

    // nav
    trackSection();
    const docH = document.documentElement.scrollHeight - innerHeight;
    const mid = innerHeight * 0.06 + 30;
    const dark = darkSecs.some(s => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; });
    cursor.classList.toggle('is-dark', darkSecs.some(s => { const r = s.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2; }));
    island.update({ scrollY: y, progress: clamp(y / docH), heroH, extra, dark });
  });

  ScrollTrigger.refresh();
}
