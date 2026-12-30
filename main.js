(() => {
  'use strict';

  document.documentElement.classList.add('js');

  const hero = document.querySelector('.hero');
  const sticky = hero && hero.querySelector('.hero__sticky');
  const canvas = document.getElementById('ribbon-canvas');
  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Scroll reveals for the sections below the hero. */
  const revealItems = Array.from(document.querySelectorAll('.reveal'));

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

  if (!hero || !sticky || !canvas) return;

  const ctx = canvas.getContext('2d');
  const pathEls = Array.from(document.querySelectorAll('#flex-path-1, #flex-path-2, #flex-path-3'));
  if (!ctx || pathEls.length !== 3) {
    canvas.style.display = 'none';
    return;
  }

  const ICON_VIEW = 24;
  const ICON_STROKE = 1.4;
  const CTRL = 8;
  const SUB = 3;
  const LINE_COUNT = (CTRL - 1) * SUB + 1;
  const TAU = Math.PI * 2;

  const iconPaths = pathEls.map((el) => new Path2D(el.getAttribute('d')));
  const iconLengths = pathEls.map((el) => el.getTotalLength());

  const ctrlX = new Float32Array(CTRL);
  const ctrlY = new Float32Array(CTRL);
  const lineX = new Float32Array(LINE_COUNT);
  const lineY = new Float32Array(LINE_COUNT);

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, value) => {
    const t = clamp((value - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function mulberry32(seed) {
    let a = seed;
    return function random() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function allocateRibbons(total, lengths) {
    const sum = lengths.reduce((acc, value) => acc + value, 0);
    const counts = lengths.map((value) => Math.max(2, Math.floor((total * value) / sum)));
    let diff = total - counts.reduce((acc, value) => acc + value, 0);

    while (diff > 0) {
      let best = 0;
      let bestScore = -1;
      for (let i = 0; i < counts.length; i += 1) {
        const score = lengths[i] / (counts[i] + 1);
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      }
      counts[best] += 1;
      diff -= 1;
    }

    while (diff < 0) {
      let best = -1;
      for (let i = 0; i < counts.length; i += 1) {
        if (counts[i] > 2 && (best === -1 || counts[i] > counts[best])) best = i;
      }
      counts[best] -= 1;
      diff += 1;
    }

    return counts;
  }

  function buildScene(w, h) {
    const count = w < 700 ? 56 : 84;
    const compact = h < 560;
    const iconSize = Math.max(150, Math.min(w * 0.58, h * (compact ? 0.36 : 0.4), 450));
    const cx = w * 0.5;
    const cy = h * (compact ? 0.31 : 0.36);
    const iconScale = iconSize / ICON_VIEW;
    const strokePx = ICON_STROKE * iconScale;
    const counts = allocateRibbons(count, iconLengths);
    const random = mulberry32(0x5f1e2026);
    const diag = Math.hypot(w, h);
    const ribbons = [];

    for (let pathIndex = 0; pathIndex < pathEls.length; pathIndex += 1) {
      const segments = counts[pathIndex];
      const pathLength = iconLengths[pathIndex];

      for (let k = 0; k < segments; k += 1) {
        const targetX = new Float32Array(CTRL);
        const targetY = new Float32Array(CTRL);
        const start = (k / segments) * pathLength;
        const end = ((k + 1) / segments) * pathLength;

        for (let j = 0; j < CTRL; j += 1) {
          const point = pathEls[pathIndex].getPointAtLength(lerp(start, end, j / (CTRL - 1)));
          targetX[j] = cx + (point.x - 12) * iconScale;
          targetY[j] = cy + (point.y - 12) * iconScale;
        }

        const length = diag * (0.26 + random() * 0.42);
        const swirlAngle = random() * TAU;
        const swirlRadius = length * (0.04 + random() * 0.15);

        ribbons.push({
          tx: targetX,
          ty: targetY,
          sx: (-0.08 + random() * 1.16) * w,
          sy: (-0.06 + random() * 1.12) * h,
          length,
          direction: random() * TAU,
          bend: (random() * 2 - 1) * (0.18 + random() * 0.24),
          wave: diag * (0.018 + random() * 0.038),
          waveCycles: 0.45 + random() * 1.1,
          phase: random() * TAU,
          rotSway: 0.12 + random() * 0.22,
          rotPhase: random() * TAU,
          driftSpeed: 0.09 + random() * 0.13,
          driftPhase: random() * TAU,
          driftPhase2: random() * TAU,
          sway: 5 + random() * 15,
          delay: random() * 0.26,
          swirlX: Math.cos(swirlAngle) * swirlRadius,
          swirlY: Math.sin(swirlAngle) * swirlRadius,
          startWidth: 2.2 + random() * 7.4,
          targetWidth: strokePx * (0.72 + random() * 0.34),
          alphaStart: 0.07 + random() * 0.14,
          alphaEnd: 0.28 + random() * 0.28
        });
      }
    }

    return { w, h, cx, cy, iconSize, iconScale, strokePx, ribbons };
  }

  let scene = buildScene(1, 1);
  let cssWidth = 1;
  let cssHeight = 1;
  let dpr = 1;
  let targetProgress = 0;
  let currentProgress = 0;
  let time = 0;
  let lastFrame = performance.now();
  let rafId = null;
  let active = true;
  let resizeId = null;

  function readProgress() {
    const distance = hero.offsetHeight - window.innerHeight;
    if (distance <= 0) return 1;
    const rect = hero.getBoundingClientRect();
    return clamp(-rect.top / distance, 0, 1);
  }

  function updateHeadline(progress) {
    const narrow = cssWidth < 760;
    const shift = (1 - progress) * (narrow ? 3 : 18);
    const scale = 1 + (1 - progress) * (narrow ? 0.006 : 0.028);
    hero.style.setProperty('--hero-shift', `${shift.toFixed(2)}px`);
    hero.style.setProperty('--hero-scale', scale.toFixed(4));
  }

  function writeSmoothLine() {
    let out = 0;

    for (let i = 0; i < CTRL - 1; i += 1) {
      const i0 = Math.max(0, i - 1);
      const i1 = i;
      const i2 = i + 1;
      const i3 = Math.min(CTRL - 1, i + 2);
      const p0x = ctrlX[i0];
      const p0y = ctrlY[i0];
      const p1x = ctrlX[i1];
      const p1y = ctrlY[i1];
      const p2x = ctrlX[i2];
      const p2y = ctrlY[i2];
      const p3x = ctrlX[i3];
      const p3y = ctrlY[i3];

      for (let k = 0; k < SUB; k += 1) {
        const t = k / SUB;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1x +
            (-p0x + p2x) * t +
            (2 * p0x - 5 * p1x + 4 * p2x - p3x) * t2 +
            (-p0x + 3 * p1x - 3 * p2x + p3x) * t3);
        const y =
          0.5 *
          (2 * p1y +
            (-p0y + p2y) * t +
            (2 * p0y - 5 * p1y + 4 * p2y - p3y) * t2 +
            (-p0y + 3 * p1y - 3 * p2y + p3y) * t3);
        lineX[out] = x;
        lineY[out] = y;
        out += 1;
      }
    }

    lineX[out] = ctrlX[CTRL - 1];
    lineY[out] = ctrlY[CTRL - 1];
  }

  function drawRibbon(ribbon, progress, now) {
    const delaySpan = ribbon.delay * 0.26;
    const q = clamp((progress - delaySpan) / (1 - delaySpan), 0, 1);
    const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
    const swirl = Math.sin(Math.PI * e);
    const rot =
      ribbon.direction +
      Math.sin(now * ribbon.driftSpeed + ribbon.rotPhase) * ribbon.rotSway;
    const rotCos = Math.cos(rot);
    const rotSin = Math.sin(rot);
    const driftX = Math.sin(now * ribbon.driftSpeed + ribbon.driftPhase) * ribbon.sway;
    const driftY = Math.cos(now * ribbon.driftSpeed * 0.83 + ribbon.driftPhase2) * ribbon.sway * 0.8;
    const waveTime = now * ribbon.driftSpeed * 2.2 + ribbon.phase;

    for (let j = 0; j < CTRL; j += 1) {
      const s = j / (CTRL - 1) - 0.5;
      const along = s * ribbon.length;
      const arc = ribbon.bend * ribbon.length * (1 - 4 * s * s);
      const across = arc + Math.sin((s + 0.5) * TAU * ribbon.waveCycles + waveTime) * ribbon.wave;
      const startX = ribbon.sx + along * rotCos - across * rotSin + driftX;
      const startY = ribbon.sy + along * rotSin + across * rotCos + driftY;

      ctrlX[j] = lerp(startX, ribbon.tx[j], e) + ribbon.swirlX * swirl;
      ctrlY[j] = lerp(startY, ribbon.ty[j], e) + ribbon.swirlY * swirl;
    }

    writeSmoothLine();

    const width = lerp(ribbon.startWidth, ribbon.targetWidth, e);
    const minWidth = lerp(0.04, 1, e);
    const alpha = lerp(ribbon.alphaStart, ribbon.alphaEnd, e);
    const halfBase = width * 0.5;

    ctx.beginPath();

    for (let pass = 0; pass < 2; pass += 1) {
      for (let n = 0; n < LINE_COUNT; n += 1) {
        const i = pass === 0 ? n : LINE_COUNT - 1 - n;
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(LINE_COUNT - 1, i + 1);
        const dx = lineX[i1] - lineX[i0];
        const dy = lineY[i1] - lineY[i0];
        const length = Math.hypot(dx, dy) || 1;
        const nx = (-dy / length) * (pass === 0 ? 1 : -1);
        const ny = (dx / length) * (pass === 0 ? 1 : -1);
        const u = i / (LINE_COUNT - 1);
        const taper = n === 0 || n === LINE_COUNT - 1 ? 0 : Math.pow(Math.sin(Math.PI * u), 0.7);
        const half = halfBase * (minWidth + (1 - minWidth) * taper);
        const x = lineX[i] + nx * half;
        const y = lineY[i] + ny * half;

        if (pass === 0 && n === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }

    ctx.closePath();
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.fill();
  }

  function drawIcon(progress) {
    const reveal = smoothstep(0.62, 1, progress);
    if (reveal <= 0.002) return;

    ctx.save();
    ctx.translate(scene.cx, scene.cy);
    ctx.scale(scene.iconScale, scene.iconScale);
    ctx.translate(-12, -12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.055 * reveal).toFixed(3)})`;
    ctx.lineWidth = ICON_STROKE * 1.7;
    for (const path of iconPaths) ctx.stroke(path);

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.97 * reveal).toFixed(3)})`;
    ctx.lineWidth = ICON_STROKE;
    for (const path of iconPaths) ctx.stroke(path);

    ctx.restore();
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    ctx.globalCompositeOperation = 'lighter';

    const progress = reduceQuery.matches ? 1 : currentProgress;
    const now = reduceQuery.matches ? 0 : time;

    for (let i = 0; i < scene.ribbons.length; i += 1) {
      drawRibbon(scene.ribbons[i], progress, now);
    }

    drawIcon(progress);
    ctx.globalCompositeOperation = 'source-over';
  }

  function resizeCanvas() {
    const rect = sticky.getBoundingClientRect();
    cssWidth = Math.max(1, Math.round(rect.width));
    cssHeight = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);

    scene = buildScene(cssWidth, cssHeight);

    if (reduceQuery.matches) {
      targetProgress = 1;
      currentProgress = 1;
      updateHeadline(1);
      render();
    } else {
      targetProgress = readProgress();
      currentProgress = targetProgress;
      updateHeadline(currentProgress);
      render();
      requestTick();
    }
  }

  function scheduleResize() {
    if (resizeId !== null) return;
    resizeId = requestAnimationFrame(() => {
      resizeId = null;
      resizeCanvas();
    });
  }

  function tick(now) {
    rafId = null;
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    if (reduceQuery.matches) {
      targetProgress = 1;
      currentProgress = 1;
      updateHeadline(1);
      render();
      return;
    }

    targetProgress = readProgress();
    const smoothing = 1 - Math.exp(-dt * 7);
    currentProgress += (targetProgress - currentProgress) * smoothing;

    if (Math.abs(targetProgress - currentProgress) < 0.0006) {
      currentProgress = targetProgress;
    }

    time += dt;
    updateHeadline(currentProgress);
    render();

    const settled = currentProgress === 1 && targetProgress === 1;
    if (active && !document.hidden && !settled) requestTick();
  }

  function requestTick() {
    if (rafId !== null || document.hidden) return;
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('scroll', () => {
    if (reduceQuery.matches || !active) return;
    if (rafId === null) {
      lastFrame = performance.now();
      requestTick();
    }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && active && !reduceQuery.matches) {
      lastFrame = performance.now();
      requestTick();
    }
  });

  const onReduceChange = (event) => {
    if (event.matches) {
      showAllReveals();
      targetProgress = 1;
      currentProgress = 1;
      updateHeadline(1);
      render();
    } else {
      lastFrame = performance.now();
      targetProgress = readProgress();
      currentProgress = targetProgress;
      updateHeadline(currentProgress);
      render();
      requestTick();
    }
  };

  if (typeof reduceQuery.addEventListener === 'function') {
    reduceQuery.addEventListener('change', onReduceChange);
  } else if (typeof reduceQuery.addListener === 'function') {
    reduceQuery.addListener(onReduceChange);
  }

  if ('IntersectionObserver' in window) {
    const heroObserver = new IntersectionObserver(
      (entries) => {
        active = entries[0].isIntersecting;
        if (active && !reduceQuery.matches) {
          lastFrame = performance.now();
          targetProgress = readProgress();
          requestTick();
        }
      },
      { threshold: 0 }
    );
    heroObserver.observe(hero);
  }

  if ('ResizeObserver' in window) {
    const resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(sticky);
  }
  window.addEventListener('resize', scheduleResize, { passive: true });
  window.addEventListener('orientationchange', scheduleResize, { passive: true });

  resizeCanvas();
})();
