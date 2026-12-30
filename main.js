(() => {
  'use strict';

  document.documentElement.classList.add('js');

  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.querySelector('.hero');
  const canvas = document.getElementById('ribbon-canvas');
  const introCue = document.getElementById('intro-cue');
  const pathEls = Array.from(document.querySelectorAll('#flex-path-1, #flex-path-2, #flex-path-3'));
  const revealItems = Array.from(document.querySelectorAll('.reveal'));

  /* ---------- Section reveals ---------- */

  function showAllReveals() {
    revealItems.forEach((item) => item.classList.add('is-visible'));
  }

  if (reduceQuery.matches || !('IntersectionObserver' in window)) {
    showAllReveals();
  } else if (revealItems.length) {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -7% 0px' }
    );
    revealItems.forEach((item) => revealObserver.observe(item));
  }

  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  const supported = Boolean(
    hero &&
      canvas &&
      ctx &&
      introCue &&
      pathEls.length === 3 &&
      typeof Path2D !== 'undefined'
  );

  if (!supported) {
    document.documentElement.classList.remove('intro-lock');
    if (hero) {
      hero.style.setProperty('--copy-opacity', '1');
      hero.style.setProperty('--copy-shift', '0px');
      hero.style.setProperty('--cue-opacity', '0');
      hero.style.setProperty('--eyebrow-opacity', '1');
    }
    if (introCue) introCue.tabIndex = -1;
    if (canvas) canvas.style.display = 'none';
    return;
  }

  /* ---------- Constants ---------- */

  const ICON_VIEW = 24;
  const RIBBON_WIDTH_UNITS = 1.35;
  const RIBBON_COLOR = '#f5eadb';
  const RIBBON_GLOW = 'rgba(245, 234, 219, 0.24)';
  const TARGET_SAMPLES = 72;
  const ENTRY_SAMPLES = 72;
  const SNAKE_SAMPLES = 28;
  const SNAP_MS = 720;
  const SNAP_THRESHOLD = 0.985;
  const WHEEL_SENSITIVITY = 0.00072;
  const TOUCH_SENSITIVITY = 0.00155;

  const RIBBON_DEFS = [
    {
      pathIndex: 0,
      from: 0,
      to: 0.5,
      startDelay: 0.0,
      enterX: 0.27,
      curveX: -0.24
    },
    {
      pathIndex: 0,
      from: 0.5,
      to: 1,
      startDelay: 0.13,
      enterX: 0.55,
      curveX: 0.22
    },
    {
      pathIndex: 1,
      from: 0,
      to: 1,
      startDelay: 0.26,
      enterX: 0.39,
      curveX: -0.17
    },
    {
      pathIndex: 2,
      from: 0,
      to: 1,
      startDelay: 0.39,
      enterX: 0.72,
      curveX: 0.19
    }
  ];

  /* ---------- Helpers ---------- */

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  function smoothstep(a, b, value) {
    const t = clamp((value - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  /* ---------- Icon targets in 24-unit viewBox space ---------- */

  const iconPaths = pathEls.map((el) => new Path2D(el.getAttribute('d')));
  const iconLengths = pathEls.map((el) => el.getTotalLength());

  const ribbons = RIBBON_DEFS.map((def) => {
    const pathLength = iconLengths[def.pathIndex];
    const start = def.from * pathLength;
    const end = def.to * pathLength;
    const targetX = new Float32Array(TARGET_SAMPLES);
    const targetY = new Float32Array(TARGET_SAMPLES);

    for (let j = 0; j < TARGET_SAMPLES; j += 1) {
      const point = pathEls[def.pathIndex].getPointAtLength(lerp(start, end, j / (TARGET_SAMPLES - 1)));
      targetX[j] = point.x;
      targetY[j] = point.y;
    }

    return { ...def, targetX, targetY, route: null };
  });

  /* ---------- Canvas view + scene ---------- */

  const view = {
    w: 1,
    h: 1,
    dpr: 1,
    bigCx: 0.5,
    bigCy: 0.35,
    bigSize: 200,
    cornerCx: 0,
    cornerCy: 0,
    cornerSize: 40
  };

  const snakeX = new Float32Array(SNAKE_SAMPLES);
  const snakeY = new Float32Array(SNAKE_SAMPLES);
  const scratchPoint = { x: 0, y: 0 };

  let introTarget = 0;
  let introProgress = 0;
  let released = false;
  let snap = null;
  let autoPlay = null;
  let cornerTarget = 0;
  let cornerProgress = 0;

  let reduced = reduceQuery.matches;
  let rafId = null;
  let resizeRaf = null;
  let lastFrame = performance.now();
  let touchLastY = null;
  let touchMode = null;

  function updateView() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    view.w = w;
    view.h = h;
    view.dpr = dpr;
    view.bigCx = w * 0.5;
    view.bigCy = h * (h < 560 ? 0.33 : 0.35);
    view.bigSize = Math.max(140, Math.min(w * 0.56, h * 0.46, 460));

    const compact = w < 760;
    view.cornerSize = compact ? 34 : 40;
    const margin = compact ? 16 : 26;
    const top = compact ? 15 : 22;
    view.cornerCx = w - margin - view.cornerSize * 0.5;
    view.cornerCy = top + view.cornerSize * 0.5;

    const bufferWidth = Math.max(1, Math.round(w * dpr));
    const bufferHeight = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      canvas.width = bufferWidth;
      canvas.height = bufferHeight;
    }

    ribbons.forEach((ribbon) => {
      ribbon.route = buildSnakeRoute(ribbon);
    });
  }

  /* ---------- Snake routes: from above the top edge into the icon, then along its path ---------- */

  function buildSnakeRoute(ribbon) {
    const scale = view.bigSize / ICON_VIEW;
    const cx = view.bigCx;
    const cy = view.bigCy;

    const targetX = new Float32Array(TARGET_SAMPLES);
    const targetY = new Float32Array(TARGET_SAMPLES);
    for (let j = 0; j < TARGET_SAMPLES; j += 1) {
      targetX[j] = cx + (ribbon.targetX[j] - 12) * scale;
      targetY[j] = cy + (ribbon.targetY[j] - 12) * scale;
    }

    const tx0 = targetX[0];
    const ty0 = targetY[0];
    let tanX = targetX[1] - tx0;
    let tanY = targetY[1] - ty0;
    const tanLen = Math.hypot(tanX, tanY) || 1;
    tanX /= tanLen;
    tanY /= tanLen;

    const p0x = view.w * ribbon.enterX;
    const p0y = -Math.max(34, view.h * 0.04);
    const dx = tx0 - p0x;
    const dist = Math.hypot(dx, ty0 - p0y) || 1;

    const p1x = p0x + dx * 0.18 + ribbon.curveX * dist;
    const p1y = p0y + dist * 0.44;
    const p2x = tx0 - tanX * dist * 0.34;
    const p2y = ty0 - tanY * dist * 0.34;

    const px = [];
    const py = [];
    const cum = [0];
    let prevX = 0;
    let prevY = 0;
    let total = 0;

    for (let j = 0; j <= ENTRY_SAMPLES; j += 1) {
      const t = j / ENTRY_SAMPLES;
      const u = 1 - t;
      const x = u * u * u * p0x + 3 * u * u * t * p1x + 3 * u * t * t * p2x + t * t * t * tx0;
      const y = u * u * u * p0y + 3 * u * u * t * p1y + 3 * u * t * t * p2y + t * t * t * ty0;
      if (j > 0) total += Math.hypot(x - prevX, y - prevY);
      px.push(x);
      py.push(y);
      cum.push(total);
      prevX = x;
      prevY = y;
    }

    const entry = total;

    for (let j = 1; j < TARGET_SAMPLES; j += 1) {
      const x = targetX[j];
      const y = targetY[j];
      total += Math.hypot(x - prevX, y - prevY);
      px.push(x);
      py.push(y);
      cum.push(total);
      prevX = x;
      prevY = y;
    }

    return {
      x: Float32Array.from(px),
      y: Float32Array.from(py),
      cum: Float32Array.from(cum),
      count: px.length,
      length: total,
      entry,
      target: total - entry
    };
  }

  function routePoint(route, s, out) {
    const last = route.count - 1;
    if (s <= 0) {
      out.x = route.x[0];
      out.y = route.y[0];
      return;
    }
    if (s >= route.length) {
      out.x = route.x[last];
      out.y = route.y[last];
      return;
    }

    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (route.cum[mid] <= s) lo = mid;
      else hi = mid;
    }

    const span = route.cum[hi] - route.cum[lo] || 1;
    const f = (s - route.cum[lo]) / span;
    out.x = route.x[lo] + (route.x[hi] - route.x[lo]) * f;
    out.y = route.y[lo] + (route.y[hi] - route.y[lo]) * f;
  }

  function computeCornerTarget() {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    return smoothstep(0.13, 0.48, scrollY / Math.max(1, view.h));
  }

  function lockScroll(lock) {
    document.documentElement.classList.toggle('intro-lock', Boolean(lock) && !reduced);
  }

  /* ---------- Drawing ---------- */

  function currentIcon(now) {
    const corner = clamp(cornerProgress, 0, 1);
    const cx = lerp(view.bigCx, view.cornerCx, corner);
    const cy = lerp(view.bigCy, view.cornerCy, corner);
    const sizeBase = lerp(view.bigSize, view.cornerSize, corner);

    let bounce = 0;
    if (snap && introTarget >= 1) {
      const t = Math.max(0, (now - snap.start) / 1000);
      bounce = 0.05 * Math.exp(-t * 7.5) * Math.sin(t * 27);
    }

    return { cx, cy, size: sizeBase * (1 + bounce), bounce, corner };
  }

  function drawExactIcon(icon) {
    ctx.save();
    ctx.translate(icon.cx, icon.cy);
    ctx.scale(icon.size / ICON_VIEW, icon.size / ICON_VIEW);
    ctx.translate(-ICON_VIEW * 0.5, -ICON_VIEW * 0.5);
    ctx.lineWidth = RIBBON_WIDTH_UNITS;
    ctx.strokeStyle = RIBBON_COLOR;
    iconPaths.forEach((path) => ctx.stroke(path));
    ctx.restore();
  }

  function drawRibbons(p) {
    const scale = view.bigSize / ICON_VIEW;
    const strokeWidth = Math.max(2, RIBBON_WIDTH_UNITS * scale);

    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = RIBBON_COLOR;

    for (let index = 0; index < ribbons.length; index += 1) {
      const ribbon = ribbons[index];
      const route = ribbon.route;
      if (!route) continue;

      const raw = clamp((p - ribbon.startDelay) / (1 - ribbon.startDelay), 0, 1);
      if (raw <= 0.0005) continue;

      // The head runs along the route. The body is the same length as the
      // target path and follows behind the head, so it settles on the icon.
      const headS = raw * route.length;
      const tailS = Math.max(0, headS - route.target);
      if (headS - tailS < 1) continue;

      for (let j = 0; j < SNAKE_SAMPLES; j += 1) {
        const s = lerp(tailS, headS, j / (SNAKE_SAMPLES - 1));
        routePoint(route, s, scratchPoint);
        snakeX[j] = scratchPoint.x;
        snakeY[j] = scratchPoint.y;
      }

      ctx.beginPath();
      ctx.moveTo(snakeX[0], snakeY[0]);

      for (let j = 0; j < SNAKE_SAMPLES - 1; j += 1) {
        const i0 = Math.max(0, j - 1);
        const i1 = j;
        const i2 = j + 1;
        const i3 = Math.min(SNAKE_SAMPLES - 1, j + 2);
        const x1 = snakeX[i1];
        const y1 = snakeY[i1];
        const x2 = snakeX[i2];
        const y2 = snakeY[i2];
        const cp1x = x1 + (x2 - snakeX[i0]) / 6;
        const cp1y = y1 + (y2 - snakeY[i0]) / 6;
        const cp2x = x2 - (snakeX[i3] - x1) / 6;
        const cp2y = y2 - (snakeY[i3] - y1) / 6;
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x2, y2);
      }

      ctx.stroke();
    }
  }

  function draw(now) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);

    const p = reduced ? 1 : introProgress;
    if (p <= 0.0005) return;

    const icon = currentIcon(now);
    const exact = p >= SNAP_THRESHOLD;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = RIBBON_GLOW;
    ctx.shadowBlur = Math.max(7, icon.size * 0.05);

    if (exact) drawExactIcon(icon);
    else drawRibbons(p);

    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
  }

  /* ---------- DOM state ---------- */

  function updateDom(now) {
    const p = reduced ? 1 : introProgress;
    const copy = reduced ? 1 : smoothstep(0.72, 0.985, p);
    const cue = reduced ? 0 : 1 - smoothstep(0.01, 0.14, p);
    const eyebrow = reduced ? 1 : 1 - smoothstep(0.02, 0.2, p);

    hero.style.setProperty('--copy-opacity', copy.toFixed(3));
    hero.style.setProperty('--copy-shift', `${((1 - copy) * 30).toFixed(2)}px`);
    hero.style.setProperty('--cue-opacity', cue.toFixed(3));
    hero.style.setProperty('--eyebrow-opacity', eyebrow.toFixed(3));
    hero.style.setProperty('--intro', p.toFixed(3));

    const showCue = cue > 0.04 && !reduced;
    introCue.style.pointerEvents = showCue ? 'auto' : 'none';
    introCue.tabIndex = showCue ? 0 : -1;
  }

  /* ---------- Intro + scroll lock ---------- */

  function wake() {
    lastFrame = performance.now();
    requestTick();
  }

  function applyIntroInput(delta) {
    if (reduced || !delta) return;
    if (autoPlay) autoPlay = null;
    if (snap) {
      if (delta > 0) return;
      snap = null;
    }
    introTarget = clamp(introTarget + delta, 0, 1);
    wake();
  }

  function beginReverse() {
    if (reduced) return;
    released = false;
    snap = null;
    autoPlay = null;
    cornerTarget = 0;
    lockScroll(true);
    wake();
  }

  function normalizeWheel(event) {
    let dy = event.deltaY;
    if (event.deltaMode === 1) dy *= 16;
    else if (event.deltaMode === 2) dy *= window.innerHeight;
    return dy;
  }

  function onWheel(event) {
    if (reduced) return;
    const dy = normalizeWheel(event);

    if (!released) {
      event.preventDefault();
      applyIntroInput(dy * WHEEL_SENSITIVITY);
      return;
    }

    const scrollY = window.scrollY || window.pageYOffset || 0;
    if (scrollY <= 0.5 && dy < 0) {
      event.preventDefault();
      beginReverse();
      applyIntroInput(dy * WHEEL_SENSITIVITY);
    }
  }

  function onTouchStart(event) {
    if (reduced || event.touches.length !== 1) {
      touchLastY = null;
      touchMode = null;
      return;
    }
    touchLastY = event.touches[0].clientY;
    if (!released) touchMode = 'intro';
    else if ((window.scrollY || window.pageYOffset || 0) <= 0.5) touchMode = 'decide';
    else touchMode = 'native';
  }

  function onTouchMove(event) {
    if (reduced || touchLastY === null || event.touches.length !== 1) return;
    const y = event.touches[0].clientY;
    const dy = touchLastY - y;

    if (touchMode === 'native') {
      touchLastY = y;
      return;
    }

    if (touchMode === 'decide') {
      if (Math.abs(dy) < 2) return;
      if (dy < 0) {
        event.preventDefault();
        beginReverse();
        touchMode = 'intro';
      } else {
        touchMode = 'native';
        touchLastY = y;
        return;
      }
    }

    if (touchMode === 'intro') {
      event.preventDefault();
      touchLastY = y;
      applyIntroInput(dy * TOUCH_SENSITIVITY);
    }
  }

  function onTouchEnd() {
    touchLastY = null;
    touchMode = null;
  }

  const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', ' ', 'Spacebar']);
  const UP_KEYS = new Set(['ArrowUp', 'PageUp']);

  function onKeyDown(event) {
    if (reduced || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target && typeof target.closest === 'function' && target.closest('a, button, input, textarea, select, [contenteditable]')) {
      return;
    }

    const down = DOWN_KEYS.has(event.key);
    const up = UP_KEYS.has(event.key);
    if (!down && !up) return;

    const step = event.key === 'ArrowDown' || event.key === 'ArrowUp' ? 0.065 : 0.2;

    if (!released) {
      event.preventDefault();
      applyIntroInput(down ? step : -step);
      return;
    }

    if ((window.scrollY || window.pageYOffset || 0) <= 0.5 && up) {
      event.preventDefault();
      beginReverse();
      applyIntroInput(-step);
    }
  }

  /* ---------- Animation loop ---------- */

  function tick(now) {
    rafId = null;
    const dt = Math.min(Math.max((now - lastFrame) / 1000, 0), 0.05);
    lastFrame = now;

    if (reduced) {
      cornerProgress = computeCornerTarget();
      cornerTarget = cornerProgress;
      updateDom(now);
      draw(now);
      return;
    }

    if (autoPlay) {
      const t = clamp((now - autoPlay.start) / autoPlay.duration, 0, 1);
      introTarget = lerp(autoPlay.from, 1, easeInOutCubic(t));
      if (t >= 1) {
        introTarget = 1;
        autoPlay = null;
      }
    }

    if (!released && !snap && introTarget >= 1 && introProgress >= SNAP_THRESHOLD) {
      snap = { start: now };
    }

    if (!released) {
      const followRate = snap && introTarget >= 1 ? 18 : 9;
      introProgress += (introTarget - introProgress) * (1 - Math.exp(-dt * followRate));
      if (Math.abs(introTarget - introProgress) < 0.0004) introProgress = introTarget;

      if (cornerProgress > 0.0005) {
        cornerProgress += (0 - cornerProgress) * (1 - Math.exp(-dt * 14));
      } else {
        cornerProgress = 0;
      }

      if (snap && introTarget >= 1 && now - snap.start >= SNAP_MS) {
        introProgress = 1;
        introTarget = 1;
        snap = null;
        released = true;
        lockScroll(false);
        cornerTarget = computeCornerTarget();
        cornerProgress = cornerTarget;
      }
    } else {
      cornerTarget = computeCornerTarget();
      cornerProgress += (cornerTarget - cornerProgress) * (1 - Math.exp(-dt * 11));
      if (Math.abs(cornerTarget - cornerProgress) < 0.0005) cornerProgress = cornerTarget;
    }

    updateDom(now);
    draw(now);

    const introMoving =
      !released &&
      (Math.abs(introTarget - introProgress) > 0.0004 ||
        Boolean(snap) ||
        Boolean(autoPlay) ||
        introTarget >= 1);
    const cornerMoving = Math.abs(cornerTarget - cornerProgress) > 0.0004;

    if (introMoving || cornerMoving) requestTick();
  }

  function requestTick() {
    if (rafId !== null || document.hidden) return;
    rafId = requestAnimationFrame(tick);
  }

  /* ---------- Size + lifecycle ---------- */

  function resizeCanvas() {
    updateView();

    if (reduced) {
      cornerTarget = computeCornerTarget();
      cornerProgress = cornerTarget;
    } else if (released) {
      cornerTarget = computeCornerTarget();
    }

    updateDom(performance.now());
    draw(performance.now());
  }

  function onResize() {
    if (resizeRaf !== null) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = null;
      resizeCanvas();
      if (released && !reduced) wake();
    });
  }

  function onReduceChange(event) {
    reduced = event.matches;

    if (reduced) {
      showAllReveals();
      released = true;
      introTarget = 1;
      introProgress = 1;
      snap = null;
      autoPlay = null;
      lockScroll(false);
      touchLastY = null;
      touchMode = null;
      cornerTarget = computeCornerTarget();
      cornerProgress = cornerTarget;
      updateDom(performance.now());
      draw(performance.now());
      return;
    }

    released = true;
    introTarget = 1;
    introProgress = 1;
    snap = null;
    autoPlay = null;
    lockScroll(false);
    cornerTarget = computeCornerTarget();
    cornerProgress = cornerTarget;
    updateDom(performance.now());
    draw(performance.now());
    wake();
  }

  /* ---------- Init ---------- */

  updateView();

  if (reduced || (window.scrollY || window.pageYOffset || 0) > 1) {
    released = true;
    introTarget = 1;
    introProgress = 1;
    lockScroll(false);
    cornerTarget = computeCornerTarget();
    cornerProgress = cornerTarget;
  } else {
    released = false;
    introTarget = 0;
    introProgress = 0;
    cornerTarget = 0;
    cornerProgress = 0;
    lockScroll(true);
  }

  updateDom(performance.now());
  draw(performance.now());

  /* ---------- Events ---------- */

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  window.addEventListener('keydown', onKeyDown, { passive: false });

  window.addEventListener(
    'scroll',
    () => {
      if (reduced) {
        cornerTarget = computeCornerTarget();
        cornerProgress = cornerTarget;
        draw(performance.now());
        return;
      }
      if (!released) {
        if ((window.scrollY || window.pageYOffset || 0) !== 0) window.scrollTo(0, 0);
        return;
      }
      cornerTarget = computeCornerTarget();
      wake();
    },
    { passive: true }
  );

  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !reduced && released) wake();
  });

  if (typeof reduceQuery.addEventListener === 'function') {
    reduceQuery.addEventListener('change', onReduceChange);
  } else if (typeof reduceQuery.addListener === 'function') {
    reduceQuery.addListener(onReduceChange);
  }

  introCue.addEventListener('click', () => {
    if (reduced) return;
    if (released) {
      const idea = document.getElementById('idea');
      if (idea) idea.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (snap || autoPlay || introTarget >= 1) return;
    autoPlay = { start: performance.now(), duration: 2300, from: introTarget };
    wake();
  });
})();
