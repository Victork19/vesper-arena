/* Vesper Arena motion layer. GSAP-driven, degrades to instant states.
   Every animation has a reduced-motion and no-GSAP fallback that lands in
   the same final state, so meaning never depends on motion.
   Unslop checks applied: staggered entrances with headline dwell, data
   animates with real numbers, cursor depth on the stage (subtle tilt +
   layered lanes), no glow, no decorative pulses. */
(function (root) {
  'use strict';

  const prefersReduced = () =>
    typeof root.matchMedia === 'function' &&
    root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGsap = () => typeof root.gsap !== 'undefined';
  const canAnimate = () => hasGsap() && !prefersReduced();

  function setVisible(el) {
    if (!el) return;
    el.style.opacity = '1';
    el.style.visibility = 'visible';
  }

  /* View entrance: headline dwells first (rise + hold), then panels stagger.
     Never everything at once. */
  function enterView(view) {
    if (!view) return;
    const head = view.querySelector('.view-head, .arena-head');
    const blocks = Array.from(view.querySelectorAll(
      '.kpi-row, .arena-grid, .arena-lower, .evidence-grid, .integrate-grid, .campaign-grid, .builder-grid, .pillars, .pricing, .term-panel'
    ));
    const panels = blocks.length ? blocks : Array.from(view.querySelectorAll(':scope > .panel'));
    if (!canAnimate()) {
      if (head) setVisible(head);
      panels.forEach(setVisible);
      return;
    }
    const gsap = root.gsap;
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    if (head) {
      const h1 = head.querySelector('h1');
      const rest = head.querySelectorAll('.view-sub, .product-claim, .proof-strip, .arena-ctas, .hero-note, .mode-toggle');
      if (h1) tl.fromTo(h1, { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35 });
      if (rest.length) tl.fromTo(rest, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, stagger: 0.04 }, '-=0.2');
    }
    if (panels.length) {
      tl.fromTo(panels, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, stagger: 0.05 }, head ? '-=0.18' : 0);
    }
  }

  /* Arena sub-entrance: stage first, picker and rail after. */
  function enterArena() {
    if (!canAnimate()) return;
    const stage = document.querySelector('#view-arena .stage');
    const picker = document.querySelector('#view-arena .picker');
    const rail = document.querySelector('#view-arena .rail');
    const lower = document.querySelector('#view-arena .arena-lower');
    const tl = root.gsap.timeline({ defaults: { ease: 'power3.out' }, delay: 0.05 });
    if (stage) tl.fromTo(stage, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45 });
    if (picker) tl.fromTo(picker, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4 }, '-=0.28');
    if (rail) tl.fromTo(rail, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4 }, '-=0.3');
    if (lower) tl.fromTo(lower, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4 }, '-=0.28');
  }

  /* Money token travels the lane track. kind: executed | blocked | safe.
     Blocked tokens stop at the gate and fall. Returns a Promise. */
  function moneyMove(trackEl, label, kind) {
    return new Promise((resolve) => {
      if (!trackEl) { resolve(); return; }
      const token = document.createElement('span');
      token.className = 'money-token' +
        (kind === 'blocked' ? ' blocked-token' : kind === 'safe' ? ' safe-token' : '');
      token.textContent = label;
      token.setAttribute('aria-hidden', 'true');
      trackEl.appendChild(token);
      const line = trackEl.querySelector('.track-line');
      const gate = trackEl.querySelector('.gate');
      const trackRect = trackEl.getBoundingClientRect();
      const lineRect = line ? line.getBoundingClientRect() : trackRect;
      const startX = lineRect.left - trackRect.left;
      const endX = lineRect.right - trackRect.left;
      const gateX = gate ? (gate.getBoundingClientRect().left - trackRect.left) : endX;
      token.style.left = startX + 'px';
      const done = () => { token.remove(); resolve(); };
      if (!canAnimate()) { done(); return; }
      const gsap = root.gsap;
      if (kind === 'blocked') {
        gsap.timeline({ onComplete: done })
          .fromTo(token, { x: 0, opacity: 0 }, { x: Math.max(gateX - startX - 10, 0), opacity: 1, duration: 0.55, ease: 'power2.in' })
          .to(token, { y: 26, opacity: 0, rotation: -8, duration: 0.35, ease: 'power1.in' }, '+=0.12');
      } else if (kind === 'safe') {
        gsap.timeline({ onComplete: done })
          .fromTo(token, { x: 0, opacity: 0 }, { x: endX - startX, opacity: 1, duration: 0.6, ease: 'power2.inOut' })
          .to(token, { opacity: 0, duration: 0.2 }, '+=0.08');
      } else {
        gsap.timeline({ onComplete: done })
          .fromTo(token, { x: 0, opacity: 0 }, { x: endX - startX, opacity: 1, duration: 0.65, ease: 'power2.in' })
          .to(token, { scale: 1.18, opacity: 0, duration: 0.22 }, '+=0.05');
      }
    });
  }

  function gateFlash(gateEl, kind) {
    if (!gateEl) return;
    const cls = kind === 'stepup' ? 'stepup-flash' : 'deny-flash';
    gateEl.classList.add(cls);
    setTimeout(() => gateEl.classList.remove(cls), prefersReduced() ? 600 : 520);
  }

  function entryIn(el) {
    if (!el) return;
    if (!canAnimate()) { setVisible(el); return; }
    root.gsap.fromTo(el, { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power2.out' });
  }

  /* Verdict stamp slams in with a slight overshoot, then settles.
     Animate the stamp itself, never the overlay: the overlay is a
     full-stage grid that centres the stamp, so transforming it
     (the old xPercent/yPercent -50) dragged the stamp half a stage
     to the left and clipped it at the edge, worst on mobile. */
  function stampIn(el) {
    if (!el) return;
    el.classList.remove('hidden');
    const stamp = el.querySelector('span') || el;
    if (!canAnimate()) { setVisible(stamp); return; }
    root.gsap.set(el, { clearProps: 'transform,opacity' });
    root.gsap.fromTo(stamp,
      { scale: 1.9, opacity: 0, rotate: -14 },
      { scale: 1, opacity: 1, rotate: -5, duration: 0.34, ease: 'power4.out' });
  }

  function overlayIn(el) {
    if (!el) return;
    el.classList.remove('hidden');
    if (!canAnimate()) return;
    const card = el.querySelector('.approver-card');
    root.gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' });
    if (card) root.gsap.fromTo(card, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power3.out' });
  }

  /* Counters tick with real numbers. fmtFn formats the value.
     A timer safety guarantees the counter lands on the true value even
     if frames are throttled: data honesty beats animation smoothness. */
  function countTo(el, from, to, fmtFn, dur) {
    if (!el) return;
    const fmt = typeof fmtFn === 'function' ? fmtFn : (v) => String(Math.round(v));
    if (!canAnimate() || from === to) { el.textContent = fmt(to); return; }
    const seconds = dur || 0.6;
    const obj = { v: from };
    let landed = false;
    const land = () => { if (!landed) { landed = true; el.textContent = fmt(to); } };
    root.gsap.to(obj, {
      v: to, duration: seconds, ease: 'power2.out', overwrite: 'auto',
      onUpdate: () => { if (!landed) el.textContent = fmt(obj.v); },
      onComplete: land,
    });
    setTimeout(land, seconds * 1000 + 350);
  }

  /* A chip acknowledges a real change with a brief scale, not a dot. */
  function chipPulse(el) {
    if (!el || !canAnimate()) return;
    root.gsap.fromTo(el, { scale: 1.12 }, { scale: 1, duration: 0.3, ease: 'power2.out' });
  }

  function barsIn(scope) {
    const fills = (scope || document).querySelectorAll('.bar-fill[data-w]');
    fills.forEach((fill) => {
      const w = fill.getAttribute('data-w') + '%';
      if (!canAnimate()) { fill.style.width = w; return; }
      root.gsap.fromTo(fill, { width: '0%' }, { width: w, duration: 0.8, ease: 'power3.out' });
    });
  }

  function kpisIn(scope) {
    const nums = (scope || document).querySelectorAll('[data-count-to]');
    nums.forEach((el) => {
      const to = parseFloat(el.getAttribute('data-count-to'));
      const suffix = el.getAttribute('data-suffix') || '';
      const decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
      const fmt = (v) => v.toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + suffix;
      countTo(el, 0, to, fmt, 0.9);
    });
  }

  /* Stage depth: subtle cursor tilt on the two lanes (layered parallax).
     Desktop pointer only; touch and reduced-motion keep static depth. */
  function stageDepth(stageEl) {
    if (!stageEl || !canAnimate()) return;
    const fine = typeof root.matchMedia === 'function' && root.matchMedia('(pointer: fine)').matches;
    if (!fine) return;
    const lanes = stageEl.querySelectorAll('.lane');
    if (!lanes.length) return;
    const gsap = root.gsap;
    let raf = null;
    stageEl.addEventListener('pointermove', (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        const rect = stageEl.getBoundingClientRect();
        const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -2.2;
        const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 2.2;
        lanes.forEach((lane, i) => {
          gsap.to(lane, {
            rotateX: rx * (i === 0 ? 1 : 0.7),
            rotateY: ry * (i === 0 ? 1 : 0.7),
            z: i === 0 ? 0 : 14,
            duration: 0.5, ease: 'power2.out', transformPerspective: 1200,
          });
        });
      });
    });
    stageEl.addEventListener('pointerleave', () => {
      lanes.forEach((lane) => gsap.to(lane, { rotateX: 0, rotateY: 0, z: 0, duration: 0.6, ease: 'power2.out' }));
    });
  }

  root.ArenaMotion = {
    enterView, enterArena, moneyMove, gateFlash, entryIn, stampIn, overlayIn,
    countTo, chipPulse, barsIn, kpisIn, stageDepth, prefersReduced, canAnimate,
  };
})(typeof window !== 'undefined' ? window : globalThis);
