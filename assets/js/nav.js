/* VYRA — the Live Island navbar.
   One black capsule that morphs between three states:
   full   → links with a liquid, stretchy highlight
   live   → a "live activity": current section, page progress, and live game
            telemetry while you're inside Neon Fist
   panel  → a full menu with image previews and a local clock               */

export function initIsland({ gsap, lenis, getSection }) {
  const nav = document.getElementById('nav');
  const island = document.getElementById('island');
  const shell = island.querySelector('.island-shell');
  const views = {
    full: island.querySelector('[data-view="full"]'),
    live: island.querySelector('[data-view="live"]'),
    panel: island.querySelector('[data-view="panel"]'),
  };
  const links = [...island.querySelectorAll('.island-links a')];
  const blob = island.querySelector('.island-blob');
  const liveLabel = document.getElementById('liveLabel');
  const liveIndex = document.getElementById('liveIndex');
  const liveExtra = document.getElementById('liveExtra');
  const liveMeter = document.getElementById('liveMeter');
  const brandRing = nav.querySelector('.brand');
  const panelImg = document.getElementById('panelImg');
  const mqMobile = matchMedia('(max-width: 900px)');

  let state = null, hoverHold = false, wantLive = false, current = 'top';

  const sizeOf = name => {
    if (name === 'panel') {
      const w = Math.min(780, window.innerWidth - 24);
      views.panel.style.width = w + 'px';
      return { w, h: views.panel.offsetHeight, r: 28 };
    }
    const v = views[name];
    return { w: Math.ceil(v.scrollWidth) + 2, h: 56, r: 28 };
  };

  function setState(next, instant = false) {
    if (next === state) return;
    const prev = state;
    state = next;
    island.dataset.state = next;
    const { w, h, r } = sizeOf(next);
    const d = instant ? 0 : 1;
    gsap.to(island, { width: w, height: h, borderRadius: r, duration: 0.85 * d, ease: next === 'panel' ? 'expo.out' : 'elastic.out(1, 0.78)' });
    for (const [k, v] of Object.entries(views)) {
      const on = k === next;
      v.setAttribute('aria-hidden', on ? 'false' : 'true');
      gsap.killTweensOf(v);
      if (on) gsap.fromTo(v, { opacity: 0, filter: 'blur(8px)', scale: 0.94, y: k === 'panel' ? -6 : 0 },
        { opacity: 1, filter: 'blur(0px)', scale: 1, y: 0, duration: 0.55 * d, delay: prev ? 0.12 * d : 0, ease: 'expo.out', transformOrigin: '50% 0%' });
      else gsap.to(v, { opacity: 0, filter: 'blur(6px)', scale: 0.96, duration: 0.25 * d, ease: 'power2.out' });
    }
    gsap.to(shell, { '--scan': next === 'live' ? 1 : 0, duration: 0.6 });
    if (next === 'panel') {
      gsap.fromTo(views.panel.querySelectorAll('.panel-links a'), { yPercent: 110 }, { yPercent: 0, stagger: 0.045, duration: 0.8, ease: 'expo.out', delay: 0.15 });
    }
  }

  // live border sweep
  gsap.to(shell, { '--ang': '360deg', duration: 3.6, repeat: -1, ease: 'none' });

  /* ---- liquid highlight: leading edge fast, trailing edge lags ---- */
  const edge = { l: 0, r: 0 };
  const applyBlob = () => gsap.set(blob, { x: edge.l, width: Math.max(10, edge.r - edge.l) });
  function moveBlob(a, show = true) {
    if (!a) return;
    const L = a.offsetLeft, R = L + a.offsetWidth;
    const goingRight = L > edge.l;
    gsap.to(edge, { l: L, duration: goingRight ? 0.62 : 0.34, ease: 'expo.out', onUpdate: applyBlob });
    gsap.to(edge, { r: R, duration: goingRight ? 0.34 : 0.62, ease: 'expo.out', onUpdate: applyBlob });
    gsap.to(blob, { opacity: show ? 1 : 0, duration: 0.3 });
  }
  links.forEach(a => a.addEventListener('mouseenter', () => moveBlob(a)));
  views.full.querySelector('.island-links').addEventListener('mouseleave', () => moveBlob(links.find(l => l.dataset.target === current) || links[0]));

  /* ---- hover expands the live island back to full (desktop) ---- */
  island.addEventListener('mouseenter', () => { if (state === 'live' && !mqMobile.matches) { hoverHold = true; setState('full'); } });
  island.addEventListener('mouseleave', () => { if (hoverHold) { hoverHold = false; if (wantLive && state === 'full') setState('live'); } });

  /* ---- panel ---- */
  const open = () => { setState('panel'); document.addEventListener('keydown', esc); };
  const close = () => { document.removeEventListener('keydown', esc); setState(wantLive || mqMobile.matches ? 'live' : 'full'); };
  const esc = e => { if (e.key === 'Escape') close(); };
  island.querySelectorAll('[data-open-panel]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); open(); }));
  island.querySelectorAll('[data-close-panel]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); close(); }));
  document.addEventListener('click', e => { if (state === 'panel' && !island.contains(e.target)) close(); });
  island.querySelectorAll('.panel-links a').forEach(a => {
    a.addEventListener('mouseenter', () => {
      if (panelImg.getAttribute('src') === a.dataset.img) return;
      gsap.to(panelImg, { opacity: 0, scale: 1.06, duration: 0.18, onComplete: () => { panelImg.src = a.dataset.img; gsap.to(panelImg, { opacity: 1, scale: 1, duration: 0.6, ease: 'expo.out' }); } });
    });
  });
  island.querySelectorAll('a[data-target]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const id = a.dataset.target;
    if (state === 'panel') close();
    const el = document.getElementById(id);
    if (lenis) lenis.scrollTo(id === 'top' ? 0 : el, { duration: 1.6, easing: t => 1 - Math.pow(1 - t, 4) });
    else el.scrollIntoView({ behavior: 'smooth' });
  }));

  /* ---- clock ---- */
  const clockEl = document.getElementById('panelClock');
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });
  const tickClock = () => { clockEl.textContent = 'Lagos ' + fmt.format(new Date()); };
  tickClock(); setInterval(tickClock, 15000);

  /* ---- per-frame update from main ---- */
  const ORDER = ['top', 'services', 'immersion', 'work', 'studio', 'contact'];
  const NAMES = { top: 'Home', services: 'Services', immersion: 'Immersion', work: 'Work', studio: 'Studio', contact: 'Contact' };
  let lastExtra = '';
  function update({ scrollY, progress, heroH, extra, dark }) {
    nav.classList.toggle('is-scrolled', scrollY > 40);
    nav.classList.toggle('on-dark', !!dark);
    brandRing.style.setProperty('--p', (progress * 100).toFixed(2));
    liveMeter.style.transform = `scaleX(${progress})`;
    wantLive = mqMobile.matches || scrollY > heroH * 0.55;
    if (state !== 'panel' && !hoverHold) setState(wantLive ? 'live' : 'full');
    const sec = getSection();
    if (sec && sec !== current) {
      current = sec;
      liveLabel.textContent = NAMES[sec] || sec;
      liveIndex.textContent = String(ORDER.indexOf(sec) + 1).padStart(2, '0');
      links.forEach(l => l.classList.toggle('is-active', l.dataset.target === sec));
      if (state === 'full') moveBlob(links.find(l => l.dataset.target === sec), false);
      if (state === 'live') gsap.to(island, { width: sizeOf('live').w, duration: 0.7, ease: 'elastic.out(1, 0.8)' });
    }
    const ex = extra || '';
    if (ex !== lastExtra) {
      const grow = !!ex !== !!lastExtra;
      lastExtra = ex;
      liveExtra.textContent = ex;
      if (state === 'live' && grow) gsap.to(island, { width: sizeOf('live').w, duration: 0.7, ease: 'elastic.out(1, 0.8)' });
      else if (state === 'live') gsap.set(island, { width: sizeOf('live').w });
    }
  }

  setState(mqMobile.matches ? 'live' : 'full', true);
  requestAnimationFrame(() => moveBlob(links[0], false));
  window.addEventListener('resize', () => { const s = state; state = null; setState(s, true); });
  return { update, intro: () => gsap.from(island, { y: -80, opacity: 0, duration: 1.1, ease: 'expo.out' }) };
}
