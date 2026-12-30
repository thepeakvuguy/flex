(() => {
  'use strict';

  document.documentElement.classList.add('js');

  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.querySelector('.hero');
  const firstChapter = document.querySelector('.chapter');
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
    document.documentElement.classList.add('stage-off');
    return;
  }

  /* ---------- Constants ---------- */

  const ICON_VIEW = 24;
  const ICON_CENTER = 12;
  const RIBBON_WIDTH_UNITS = 0.95;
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

  const POST_SAMPLES = 60;
  const POST_ROWS = 96;
  const POST_FRAMES = 160;
  const ROUTE_RES = 960;
  const WORD_ASPECT = 3.1;
  const TRAVEL_RGB = [84, 76, 64];
  const ACCENT_RGB = [245, 234, 219];
  const TAU = Math.PI * 2;
  const WORD_CELLS = {
    f: [0.0, 0.23],
    l: [0.27, 0.075],
    e: [0.38, 0.23],
    x: [0.69, 0.23]
  };

  // The hero icon splits into six soft snakes: two keep the left lane, two keep
  // the middle lane, two keep the right lane. Each has one short route and
  // settles into its own stroke of the lowercase wordmark.
  const POST_SNAKES = [
    { kind: 'fBar', pathIndex: 2, from: 0.5, to: 1, delay: 0.0, lane: 'leftA', coilFreq: 2.7, coilPhase: 0.06, yFreq: 1.08, yPhase: 0.1, yAmp: 0.032 },
    { kind: 'l', pathIndex: 1, from: 0, to: 1, delay: 0.014, lane: 'leftB', coilFreq: 2.7, coilPhase: 0.22, yFreq: 1.02, yPhase: 0.4, yAmp: 0.03 },
    { kind: 'e', pathIndex: 0, from: 0.22, to: 0.4, delay: 0.028, lane: 'midL', coilFreq: 3.2, coilPhase: 0.32, yFreq: 1.22, yPhase: 0.85, yAmp: 0.031 },
    { kind: 'fStem', pathIndex: 2, from: 0, to: 0.5, delay: 0.042, lane: 'midR', coilFreq: 3.2, coilPhase: 0.16, yFreq: 1.14, yPhase: 0.3, yAmp: 0.029 },
    { kind: 'x1', pathIndex: 0, from: 1, to: 0.4, delay: 0.056, lane: 'rightA', coilFreq: 2.9, coilPhase: 0.5, yFreq: 1.18, yPhase: 0.65, yAmp: 0.03 },
    { kind: 'x2', pathIndex: 0, from: 0, to: 0.22, delay: 0.07, lane: 'rightB', coilFreq: 3.1, coilPhase: 0.74, yFreq: 1.1, yPhase: 0.52, yAmp: 0.032 }
  ];

  // Every stroke is a chain of cubic Beziers with matched tangents. Lowercase
  // e and x sit on the x-height, so the finished footer word reads "flex".
  const WORD_BEZIERS = {
    fStem: [
      [[1.0, 0.075], [0.8, 0.065], [0.6, 0.0], [0.46, 0.0]],
      [[0.46, 0.0], [0.34, 0.0], [0.16, 0.04], [0.16, 0.18]],
      [[0.16, 0.18], [0.16, 0.42], [0.16, 0.68], [0.16, 0.92]]
    ],
    fBar: [[[0.02, 0.438], [0.34, 0.442], [0.66, 0.446], [1.0, 0.45]]],
    l: [[[0.5, 0.04], [0.5, 0.33], [0.5, 0.64], [0.5, 0.92]]],
    e: [
      [[0.94, 0.655], [0.94, 0.815], [0.743, 0.945], [0.5, 0.945]],
      [[0.5, 0.945], [0.257, 0.945], [0.06, 0.815], [0.06, 0.655]],
      [[0.06, 0.655], [0.06, 0.495], [0.257, 0.365], [0.5, 0.365]],
      [[0.5, 0.365], [0.5333, 0.365], [0.5667, 0.365], [0.60, 0.365]],
      [[0.60, 0.365], [0.90, 0.365], [0.90, 0.70], [0.60, 0.70]],
      [[0.60, 0.70], [0.4333, 0.70], [0.2667, 0.70], [0.10, 0.70]]
    ],
    x1: [[[0.08, 0.4], [0.28, 0.56], [0.62, 0.82], [0.92, 0.93]]],
    x2: [[[0.92, 0.4], [0.78, 0.55], [0.48, 0.78], [0.08, 0.93]]]
  };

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
    maxScroll: 1,
    compact: false,
    travelStroke: 12,
    wordStroke: 24,
    word: { x: 0, y: 0, w: 0, h: 0 }
  };

  const snakeX = new Float32Array(SNAKE_SAMPLES);
  const snakeY = new Float32Array(SNAKE_SAMPLES);
  const postX = new Float32Array(POST_SAMPLES);
  const postY = new Float32Array(POST_SAMPLES);
  const scratchPoint = { x: 0, y: 0 };
  const postSnakes = POST_SNAKES.map((def) => ({ ...def, target: null }));

  let introTarget = 0;
  let introProgress = 0;
  let released = false;
  let snap = null;
  let autoPlay = null;
  let flowTarget = 0;
  let flowProgress = 0;
  let flowVel = 0;

  let reduced = reduceQuery.matches;
  let rafId = null;
  let resizeRaf = null;
  let lastFrame = performance.now();
  let postLayoutKey = '';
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

    view.compact = w < 760;

    const bufferWidth = Math.max(1, Math.round(w * dpr));
    const bufferHeight = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      canvas.width = bufferWidth;
      canvas.height = bufferHeight;
    }

    ribbons.forEach((ribbon) => {
      ribbon.route = buildSnakeRoute(ribbon);
    });

    const sy = window.scrollY || window.pageYOffset || 0;
    const docHeight = Math.max(window.innerHeight, document.documentElement.scrollHeight || window.innerHeight);
    const keyParts = [Math.round(w), Math.round(h), Math.round(sy), Math.round(docHeight)];
    document.querySelectorAll('.site-header, .chapter__index, .chapter__title, .chapter__copy > p, .statement__quote, .site-footer .brand--footer, .site-footer__meta, .site-footer__wordmark').forEach((el) => {
      const r = el.getBoundingClientRect();
      keyParts.push(Math.round(r.left), Math.round(r.top + sy), Math.round(r.right), Math.round(r.bottom + sy));
    });
    const nextKey = keyParts.join(',');
    if (nextKey !== postLayoutKey && (!document.fonts || document.fonts.status !== 'loading')) {
      postLayoutKey = nextKey;
      buildPostRoutes();
    }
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

  /* ---------- Post-hero routes: hero icon -> empty lane -> footer word ---------- */

  function evalWordShape(kind, u, cellX, cellW, word) {
    const segs = WORD_BEZIERS[kind];
    const total = segs.length;
    const at = clamp(u, 0, 1) * total;
    let idx = Math.min(total - 1, Math.floor(at));
    let t = at - idx;
    if (u >= 1) { idx = total - 1; t = 1; }
    const s = segs[idx];
    const omt = 1 - t;
    const x = omt * omt * omt * s[0][0] + 3 * omt * omt * t * s[1][0] + 3 * omt * t * t * s[2][0] + t * t * t * s[3][0];
    const y = omt * omt * omt * s[0][1] + 3 * omt * omt * t * s[1][1] + 3 * omt * t * t * s[2][1] + t * t * t * s[3][1];
    return { x: cellX + x * cellW, y: word.y + y * word.h };
  }

  function sampleWordShape(kind, count, cellX, cellW, word) {
    const pts = [];
    for (let i = 0; i < count; i++) {
      pts.push(evalWordShape(kind, i / (count - 1), cellX, cellW, word));
    }
    return pts;
  }

  function joinRadius(p0, c1, c2, p1) {
    let minR = Infinity;
    for (let i = 1; i < 120; i += 1) {
      const t = i / 120, u = 1 - t;
      const bx = 3 * (u * u * (c1.x - p0.x) + 2 * u * t * (c2.x - c1.x) + t * t * (p1.x - c2.x));
      const by = 3 * (u * u * (c1.y - p0.y) + 2 * u * t * (c2.y - c1.y) + t * t * (p1.y - c2.y));
      const ax = 6 * (u * (c2.x - 2 * c1.x + p0.x) + t * (p1.x - 2 * c2.x + c1.x));
      const ay = 6 * (u * (c2.y - 2 * c1.y + p0.y) + t * (p1.y - 2 * c2.y + c1.y));
      const speed = Math.hypot(bx, by);
      if (speed < 1e-4) return 0;
      const k = Math.abs(bx * ay - by * ax) / (speed * speed * speed);
      const r = 1 / Math.max(1e-6, k);
      if (r < minR) minR = r;
    }
    return minR;
  }

  function bestJoinHandles(E, t1x, t1y, S, t2x, t2y, w, edgeMin, docHeight) {
    const L = Math.max(1, Math.hypot(S.x - E.x, S.y - E.y));
    const lat = Math.max(18, Math.min(64, L * 0.12));
    const minX = Math.max(edgeMin - 1, Math.min(E.x, S.x) - lat);
    const maxX = Math.min(w - edgeMin + 1, Math.max(E.x, S.x) + lat);
    const minY = Math.min(E.y, S.y) - Math.max(40, L * 0.18);
    const maxY = Math.min(docHeight - 8, Math.max(E.y, S.y) + Math.max(24, L * 0.12));
    let best = null;
    for (let f1 = 0.06; f1 <= 1.2; f1 += 0.06) {
      for (let f2 = 0.06; f2 <= 1.2; f2 += 0.06) {
        const c1 = { x: E.x + t1x * f1 * L, y: E.y + t1y * f1 * L };
        const c2 = { x: S.x - t2x * f2 * L, y: S.y - t2y * f2 * L };
        let inside = true;
        for (let i = 1; i < 56 && inside; i += 1) {
          const t = i / 20, u = 1 - t;
          const x = u * u * u * E.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * S.x;
          const y = u * u * u * E.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * S.y;
          if (x < minX || x > maxX || y < minY || y > maxY) inside = false;
        }
        if (!inside) continue;
        const r = Math.min(joinRadius(E, c1, c2, S), joinRadius(S, c2, c1, E));
        const score = r - 0.032 * (f1 + f2) * L;
        if (!best || score > best.score) best = { score, r, h1: f1 * L, h2: f2 * L };
      }
    }
    if (!best) best = { score: 0, r: 0, h1: L * 0.4, h2: L * 0.4 };
    return best;
  }

  function approachHitsObstacle(S, c1, c2, P, obstacles, edgeMin, maxX, docHeight, strokeHalf) {
    for (let i = 1; i < 64; i++) {
      const t = i / 64, u = 1 - t;
      const x = u * u * u * S.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * P.x;
      const y = u * u * u * S.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * P.y;
      if (x < edgeMin || x > maxX || y > docHeight - strokeHalf - 1) return true;
      for (let oi = 0; oi < obstacles.length; oi++) {
        const o = obstacles[oi];
        if (x > o.l - 1.5 && x < o.r + 1.5 && y > o.t - 1.5 && y < o.b + 1.5) return true;
      }
    }
    return false;
  }

  function bestApproachHandles(S, t1x, t1y, P, t2x, t2y, obstacles, docHeight, edgeMin, maxX, strokeHalf) {
    const L = Math.max(1, Math.hypot(P.x - S.x, P.y - S.y));
    const minY = Math.min(S.y, P.y) - L * 0.25;
    let best = null;
    for (let f1 = 0.05; f1 <= 2.2; f1 += 0.06) {
      for (let f2 = 0.05; f2 <= 1.8; f2 += 0.06) {
        const c1 = { x: S.x + t1x * f1 * L, y: S.y + t1y * f1 * L };
        const c2 = { x: P.x - t2x * f2 * L, y: P.y - t2y * f2 * L };
        if (c1.x < edgeMin - 30 || c1.x > maxX + 30 || c2.x < edgeMin - 30 || c2.x > maxX + 30) continue;
        if (c1.y > docHeight + 40 || c2.y > docHeight + 40 || c1.y < minY || c2.y < minY) continue;
        if (approachHitsObstacle(S, c1, c2, P, obstacles, edgeMin, maxX, docHeight, strokeHalf)) continue;
        const r = Math.min(joinRadius(S, c1, c2, P), joinRadius(P, c2, c1, S));
        const score = r - 0.012 * (f1 + f2) * L;
        if (!best || score > best.score) best = { score, r, h1: f1 * L, h2: f2 * L };
      }
    }
    if (!best) best = { score: 0, r: 0, h1: clamp(L * 0.35, 24, 180), h2: clamp(L * 0.2, 20, 120) };
    return best;
  }

  function buildPostRoutes() {
    const w = view.w, h = view.h;
    const sy = window.scrollY || window.pageYOffset || 0;
    const docHeight = Math.max(window.innerHeight, document.documentElement.scrollHeight || window.innerHeight);
    const maxScroll = Math.max(1, docHeight - h);
    view.maxScroll = maxScroll;
    view.compact = w < 760;
    const compact = view.compact;
    const firstChapterStyle = firstChapter ? window.getComputedStyle(firstChapter) : null;
    const textLeft = firstChapterStyle ? parseFloat(firstChapterStyle.paddingLeft) || w * 0.05 : w * 0.05;
    const padRight = firstChapterStyle ? parseFloat(firstChapterStyle.paddingRight) || w * 0.08 : w * 0.08;
    const textRight = w - padRight;
    const travelStroke = compact ? clamp(w * 0.016, 5.2, 6.2) : clamp(w * 0.0066, 7.5, 10);
    view.travelStroke = travelStroke;
    const sideClear = travelStroke * 0.5 + 6;
    const vertClear = sideClear + (compact ? 15 : 18);
    const edgeMin = travelStroke * 0.5 + 3;
    const maxX = w - edgeMin;
    const leftEdge = Math.max(edgeMin, textLeft - sideClear);
    const rightEdge = Math.max(edgeMin, Math.min(maxX, textRight + sideClear));
    const leftSpan = Math.max(6, leftEdge - edgeMin);
    const rightSpan = Math.max(6, maxX - rightEdge);
    const laneSlots = {
      leftA: edgeMin + leftSpan * (compact ? 0.10 : 0.24),
      leftB: edgeMin + leftSpan * (compact ? 0.42 : 0.56),
      rightA: rightEdge + rightSpan * 0.45,
      rightB: rightEdge + rightSpan * (compact ? 0.78 : 0.78)
    };

    const obstacles = [];
    const obstacleSelector = '.site-header, .chapter__index, .chapter__title, .chapter__copy > p, .statement__quote, .site-footer .brand--footer, .site-footer__meta';
    function revealShift(el) {
      let shift = 0;
      let node = el;
      while (node && node !== document.documentElement) {
        if (node.classList && node.classList.contains('reveal') && !node.classList.contains('is-visible')) {
          const tr = window.getComputedStyle(node).transform;
          if (tr && tr !== 'none') {
            const m3 = tr.match(/matrix3d\(([^)]+)\)/);
            const m2 = tr.match(/matrix\(([^)]+)\)/);
            const parts = m3 ? m3[1].split(',') : m2 ? m2[1].split(',') : null;
            if (parts) {
              const f = parseFloat(m3 ? parts[13] : parts[5]);
              if (Number.isFinite(f)) shift += f;
            }
          }
        }
        node = node.parentElement;
      }
      return shift;
    }
    document.querySelectorAll(obstacleSelector).forEach((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const isInk = el.classList.contains('chapter__index') || el.classList.contains('chapter__title') || el.classList.contains('statement__quote');
      let frags = [];
      if (isInk) {
        try {
          const range = document.createRange();
          range.selectNodeContents(el);
          frags = Array.prototype.slice.call(range.getClientRects()).filter((r) => r.width >= 2 && r.height >= 2);
        } catch (err) { frags = []; }
      }
      if (!frags.length) {
        const r = el.getBoundingClientRect();
        if (r.width >= 2 && r.height >= 2) frags.push(r);
      }
      const shift = revealShift(el);
      const isFooterRow = el.matches('.site-footer .brand--footer, .site-footer__meta');
      const padX = isFooterRow ? travelStroke * 0.5 + 5 : sideClear;
      const padY = isFooterRow ? travelStroke * 0.5 + 4 : vertClear;
      frags.forEach((r) => {
        obstacles.push({
          l: r.left - padX,
          r: r.right + padX,
          t: r.top + sy - shift - padY,
          b: r.bottom + sy - shift + padY
        });
      });
    });

    // Footer wordmark: measured from the DOM placeholder so the full word fits
    // inside the viewport. Shift by 4.9% so the ink itself is centered in the box.
    const wordEl = document.querySelector('.site-footer__wordmark');
    let word = null;
    if (wordEl) {
      const wr = wordEl.getBoundingClientRect();
      if (wr.width > 4 && wr.height > 4) {
        word = { x: wr.left + sy + wr.width * 0.049, y: wr.top + sy, w: wr.width, h: wr.height };
      }
    }
    if (!word) {
      const wordW = Math.min(w - 2 * Math.max(20, w * 0.05), compact ? w * 0.88 : 640);
      const wordH = wordW / WORD_ASPECT;
      word = { x: (w - wordW) * 0.5 + wordW * 0.049, y: docHeight - 28 - wordH, w: wordW, h: wordH };
    }
    view.word = word;
    const wordStroke = Math.max(compact ? 5.4 : 8.5, word.h * 0.068);
    view.wordStroke = wordStroke;

    const cellOf = { fStem: 'f', fBar: 'f', l: 'l', e: 'e', x1: 'x', x2: 'x' };
    const midOff = compact ? 10 : 18;
    const minMidW = 2.2 * travelStroke + 60;
    const cx = w * 0.5;
    const openL = compact ? w * 0.37 : cx - midOff;
    const openR = compact ? w * 0.63 : cx + midOff;

    function freeIntervalsAt(y) {
      const spans = [];
      for (let i = 0; i < obstacles.length; i += 1) {
        const o = obstacles[i];
        if (y > o.t && y < o.b && o.r > edgeMin && o.l < maxX) {
          spans.push([Math.max(edgeMin, o.l), Math.min(maxX, o.r)]);
        }
      }
      spans.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const s of spans) {
        if (s[1] <= s[0]) continue;
        const last = merged[merged.length - 1];
        if (last && s[0] <= last[1] + 0.01) { if (s[1] > last[1]) last[1] = s[1]; }
        else merged.push(s);
      }
      const free = [];
      let cur = edgeMin;
      for (const s of merged) {
        if (s[0] > cur + 0.5) free.push([cur, s[0]]);
        cur = Math.max(cur, s[1]);
      }
      if (cur < maxX - 0.5) free.push([cur, maxX]);
      return free;
    }

    function classifyRow(y) {
      const ints = freeIntervalsAt(y);
      let centerInt = null;
      for (const iv of ints) {
        if (cx >= iv[0] - 0.01 && cx <= iv[1] + 0.01) { centerInt = iv; break; }
      }
      let type = 'blocked', gap = null;
      if (centerInt) {
        const wd = centerInt[1] - centerInt[0];
        const fitPad = compact ? 20 : 14;
        const laneFit = openL >= centerInt[0] + fitPad && openR <= centerInt[1] - fitPad;
        if (wd >= w * 0.5 && laneFit) type = 'open';
        else if (wd >= minMidW && laneFit) { type = 'gap'; gap = centerInt; }
      } else {
        let best = null;
        for (const iv of ints) {
          const wd = iv[1] - iv[0];
          const mid = (iv[0] + iv[1]) * 0.5;
          if (iv[0] > edgeMin + 1 && iv[1] < maxX - 1 && wd >= minMidW && wd <= w * 0.46 && mid > w * 0.2 && mid < w * 0.8) {
            const dist = Math.abs(mid - cx);
            if (!best || dist < best.dist) best = { iv, dist };
          }
        }
        if (best) { type = 'gap'; gap = best.iv; }
      }
      let leftR = null, rightL = null;
      if (type === 'blocked') {
        for (const iv of ints) {
          if (iv[1] <= cx + 0.01) leftR = iv[1];
          else if (iv[0] >= cx - 0.01) { rightL = iv[0]; break; }
        }
      }
      return { type, gap, leftR, rightL, centerInt, ints };
    }

    const big = { x: view.bigCx, y: view.bigCy, s: view.bigSize / ICON_VIEW };
    const iconNodes = 20;
    const targetCount = 36;

    postSnakes.forEach((snake) => {
      // On phones the right-hand lanes sit close together, so swap the two
      // right-side landings to keep their joins from weaving.
      const routeKind = compact && snake.lane === 'midR' ? 'x1' : compact && snake.lane === 'rightA' ? 'fStem' : snake.kind;
      const cell = WORD_CELLS[cellOf[routeKind]];
      const pathEl = pathEls[snake.pathIndex];
      const pathLen = iconLengths[snake.pathIndex];
      const iconFrom = snake.from * pathLen;
      const iconTo = snake.to * pathLen;
      const iconPoint = (t) => {
        const ip = pathEl.getPointAtLength(lerp(iconFrom, iconTo, clamp(t, 0, 1)));
        return { x: big.x + (ip.x - ICON_CENTER) * big.s, y: big.y + (ip.y - ICON_CENTER) * big.s };
      };
      const E = iconPoint(1), Eprev = iconPoint(1 - 1 / iconNodes);
      const cellX = word.x + cell[0] * word.w;
      const cellW = cell[1] * word.w;
      const target = sampleWordShape(routeKind, targetCount, cellX, cellW, word);
      const firstLocalY = WORD_BEZIERS[routeKind][0][0][1];
      const startFinalY = word.y + firstLocalY * word.h;
      const qLS = clamp((startFinalY - h * 0.86) / maxScroll, 0.83, 0.95);
      const qIE = clamp(0.045 + snake.delay * 0.3, 0.045, 0.075);
      const targetQhStart = qIE + (1 - qIE) * qLS;
      let startVx = target[1].x - target[0].x, startVy = target[1].y - target[0].y;
      const startVl = Math.max(1e-4, Math.hypot(startVx, startVy));
      startVx /= startVl; startVy /= startVl;
      const bandY = (q) => q * maxScroll + h * (0.61 + snake.yAmp * Math.sin(TAU * (snake.yFreq * q + snake.yPhase)));
      const minGap = h * (compact ? 0.21 : 0.26);
      let qStart = 0.012 + snake.delay * 0.22;
      for (let iter = 0; iter < 60; iter++) {
        if (bandY(qStart) - E.y >= minGap || qStart > 0.26) break;
        qStart += 0.004;
      }
      const qApp = Math.max(qStart + 0.25, qLS - (compact ? 0.042 : 0.036));

      // 1. Plan the travel lane in 96 precomputed rows from the measured gaps.
      const rows = [];
      for (let i = 0; i <= POST_ROWS; i += 1) {
        const q = lerp(qStart, qApp, i / POST_ROWS);
        rows.push({ q, y: bandY(q), info: classifyRow(bandY(q)) });
      }
      const slot = snake.lane;
      const guide = new Float32Array(rows.length);
      const ampRow = new Float32Array(rows.length);
      const isMid = slot === 'midL' || slot === 'midR';
      let baseAmp;
      if (isMid) {
        const isLeftMid = slot === 'midL';
        baseAmp = compact ? (isLeftMid ? 3.4 : 3.8) : 9.5;
        const runs = [];
        let ri = 0;
        while (ri < rows.length) {
          if (rows[ri].info.type !== 'blocked') { ri += 1; continue; }
          let rj = ri;
          while (rj + 1 < rows.length && rows[rj + 1].info.type === 'blocked') rj += 1;
          const last = runs[runs.length - 1];
          if (last && rows[ri].y - rows[last[1]].y <= (compact ? 78 : 72) && ri - last[1] <= 6) last[1] = rj;
          else runs.push([ri, rj]);
          ri = rj + 1;
        }
        const runOf = new Int16Array(rows.length).fill(-1);
        runs.forEach((run, id) => {
          for (let k = run[0]; k <= run[1]; k += 1) runOf[k] = id;
          let minLeftR = maxX, maxRightL = edgeMin;
          for (let k = run[0]; k <= run[1]; k += 1) {
            const inf = rows[k].info;
            if (inf.type === 'blocked') {
              if (inf.leftR !== null) minLeftR = Math.min(minLeftR, inf.leftR);
              if (inf.rightL !== null) maxRightL = Math.max(maxRightL, inf.rightL);
            }
          }
          run.minLeftR = minLeftR;
          run.maxRightL = maxRightL;
          run.fallbackL = minLeftR < maxX - 1
            ? clamp(laneSlots.leftB + (compact ? 0.5 : 0.85) * (minLeftR - laneSlots.leftB), edgeMin, maxX)
            : laneSlots.leftB;
          run.fallbackR = maxRightL > edgeMin + 1
            ? clamp(laneSlots.rightA - 0.85 * (laneSlots.rightA - maxRightL), edgeMin, maxX)
            : laneSlots.rightA;
        });
        const targets = new Float32Array(rows.length);
        const low = new Float32Array(rows.length);
        const high = new Float32Array(rows.length);
        const pinned = new Uint8Array(rows.length);
        for (let i = 0; i < rows.length; i += 1) {
          const inf = rows[i].info;
          const runId = runOf[i];
          if (runId >= 0) {
            const run = runs[runId];
            const x = isLeftMid ? run.fallbackL : run.fallbackR;
            targets[i] = low[i] = high[i] = x;
            pinned[i] = 1;
            if (isLeftMid) {
              const roomEdge = run.minLeftR - x - 3;
              const roomNeighbor = x - laneSlots.leftB - travelStroke * 1.05 - (compact ? 2.8 : 6.5);
              ampRow[i] = clamp(Math.min(roomEdge, roomNeighbor) * 0.8, 0, baseAmp);
            } else {
              const roomEdge = x - run.maxRightL - 3;
              const roomNeighbor = laneSlots.rightA - x - travelStroke * 1.05 - (compact ? 4.2 : 8.5);
              ampRow[i] = clamp(Math.min(roomEdge, roomNeighbor) * 0.8, 0, baseAmp);
            }
          } else if (inf.type === 'gap' && inf.gap) {
            const iv = inf.gap;
            const inset = Math.min((iv[1] - iv[0]) * 0.22, travelStroke * 1.5 + 6);
            const useL = iv[0] + inset, useR = iv[1] - inset;
            const minSpace = Math.min(useR - useL, 2 * travelStroke + 14);
            let gl = clamp(openL, useL, useR);
            let gr = clamp(openR, useL, useR);
            if (gr - gl < minSpace) {
              const m = clamp((iv[0] + iv[1]) * 0.5, useL + minSpace * 0.5, useR - minSpace * 0.5);
              gl = m - minSpace * 0.5; gr = m + minSpace * 0.5;
            }
            const x = isLeftMid ? gl : gr;
            targets[i] = low[i] = high[i] = x;
            pinned[i] = 1;
            ampRow[i] = clamp(((gr - gl) * 0.5 - travelStroke * 0.55 - 2) * 0.8, 0, baseAmp);
          } else {
            targets[i] = isLeftMid ? openL : openR;
            const iv = inf.centerInt || [edgeMin, maxX];
            low[i] = iv[0];
            high[i] = iv[1];
            ampRow[i] = baseAmp;
          }
        }
        // Open rows ease from one fixed slot through the centre and back again.
        // Quintic easing keeps the bends round even when a band is short.
        const xg = new Float32Array(targets.length);
        const ease5 = (v) => { const c = clamp(v, 0, 1); return c * c * c * (c * (c * 6 - 15) + 10); };
        xg.set(targets);
        let oi = 0;
        while (oi < targets.length) {
          if (pinned[oi]) { oi += 1; continue; }
          const a = oi;
          while (oi < targets.length && !pinned[oi]) oi += 1;
          const b = oi - 1;
          const openVal = targets[a];
          const leftVal = a > 0 ? targets[a - 1] : openVal;
          const rightVal = b < targets.length - 1 ? targets[b + 1] : openVal;
          const len = b - a + 1;
          const leftMoving = Math.abs(leftVal - openVal) > 0.5;
          const rightMoving = Math.abs(rightVal - openVal) > 0.5;
          for (let k = a; k <= b; k += 1) {
            let v = openVal;
            if (leftMoving && !rightMoving) {
              v = lerp(leftVal, openVal, ease5((k - a + 1) / len));
            } else if (!leftMoving && rightMoving) {
              v = lerp(openVal, rightVal, ease5((k - a + 1) / len));
            } else if (leftMoving && rightMoving) {
              const leftLen = Math.max(1, Math.ceil(len / 2));
              const rightLen = Math.max(1, len - leftLen);
              if (k - a < leftLen) {
                const u = leftLen <= 1 ? 0.5 : (k - a) / leftLen;
                v = lerp(leftVal, openVal, ease5(u));
              } else {
                const p = rightLen <= 1 ? 0.5 : (k - (a + leftLen) + 1) / rightLen;
                v = lerp(openVal, rightVal, ease5(p));
              }
            }
            xg[k] = clamp(v, low[k], high[k]);
          }
        }
        guide.set(xg);
        // Taper the coil wave smoothly on both sides of each fixed/open boundary.
        const taperAcross = (boundary) => {
          for (let d = 0; d <= 2; d += 1) {
            const factor = d === 0 ? 0.2 : d === 1 ? 0.55 : 0.85;
            const l = boundary - d, r = boundary + 1 + d;
            if (l >= 0) ampRow[l] *= factor;
            if (r < rows.length) ampRow[r] *= factor;
          }
        };
        let fi = 0;
        while (fi < rows.length) {
          if (pinned[fi]) { fi += 1; continue; }
          const fa = fi;
          while (fi < rows.length && !pinned[fi]) fi += 1;
          const fb = fi - 1;
          if (fa > 0) taperAcross(fa - 1);
          if (fb < rows.length - 1) taperAcross(fb);
        }
      } else {
        const s = laneSlots[slot];
        guide.fill(s);
        baseAmp = compact ? (slot === 'leftA' || slot === 'leftB' ? 2.4 : 4.0) : (slot === 'leftA' || slot === 'leftB' ? 7.5 : 10.5);
      }
      const waveWindow = (q) => smoothstep(qStart, qStart + 0.055, q) * (1 - smoothstep(qApp - 0.07, qApp, q));
      const fx = new Float32Array(rows.length);
      for (let i = 0; i < rows.length; i += 1) {
        const q = rows[i].q;
        const amp = isMid ? ampRow[i] : baseAmp;
        fx[i] = guide[i] + amp * Math.sin(TAU * (snake.coilFreq * q + snake.coilPhase)) * waveWindow(q);
      }
      const rowSpan = qApp - qStart;
      function travelX(q) {
        const t = clamp((q - qStart) / rowSpan, 0, 1) * POST_ROWS;
        const i = Math.min(POST_ROWS - 1, Math.floor(t));
        const f = t - i;
        const p0 = fx[Math.max(0, i - 1)], p1 = fx[i], p2 = fx[i + 1], p3 = fx[Math.min(POST_ROWS, i + 2)];
        return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
      }
      const S0 = { x: travelX(qStart), y: bandY(qStart) };
      const SLast = { x: travelX(qApp), y: bandY(qApp) };
      const eps = 0.002;
      let t0x = S0.x - travelX(qStart - eps), t0y = S0.y - bandY(qStart - eps);
      let t0l = Math.max(1e-4, Math.hypot(t0x, t0y)); t0x /= t0l; t0y /= t0l;
      let t1x = travelX(qApp) - travelX(qApp - eps), t1y = SLast.y - bandY(qApp - eps);
      let t1l = Math.max(1e-4, Math.hypot(t1x, t1y)); t1x /= t1l; t1y /= t1l;

      // 2. Short join: leave the icon on its own tangent, ease into the lane.
      let itx = E.x - Eprev.x, ity = E.y - Eprev.y;
      const il = Math.max(1e-4, Math.hypot(itx, ity));
      itx /= il; ity /= il;
      const jt = bestJoinHandles(E, itx, ity, S0, t0x, t0y, w, edgeMin, docHeight);
      const jc1 = { x: E.x + itx * jt.h1, y: E.y + ity * jt.h1 };
      const jc2 = { x: S0.x - t0x * jt.h2, y: S0.y - t0y * jt.h2 };

      // 3. Encounter-free approach into the first point of the letter stroke.
      const p0 = target[0];
      const ap = bestApproachHandles(SLast, t1x, t1y, p0, startVx, startVy, obstacles, docHeight, edgeMin, maxX, wordStroke * 0.5);
      const ac1 = { x: SLast.x + t1x * ap.h1, y: SLast.y + t1y * ap.h1 };
      const ac2 = { x: p0.x - startVx * ap.h2, y: p0.y - startVy * ap.h2 };

      // 4. One dense C1 route, sampled once here. It is never evaluated per frame.
      const qS0h = qIE + (1 - qIE) * qStart;
      const qAppH = qIE + (1 - qIE) * qApp;
      const routeX = new Float32Array(ROUTE_RES + 1), routeY = new Float32Array(ROUTE_RES + 1);
      for (let r = 0; r <= ROUTE_RES; r += 1) {
        const qh = r / ROUTE_RES;
        let x, y;
        if (qh <= qIE) {
          const p = iconPoint(qh / qIE); x = p.x; y = p.y;
        } else if (qh <= qS0h) {
          const t = (qh - qIE) / Math.max(1e-6, qS0h - qIE), u = 1 - t;
          x = u * u * u * E.x + 3 * u * u * t * jc1.x + 3 * u * t * t * jc2.x + t * t * t * S0.x;
          y = u * u * u * E.y + 3 * u * u * t * jc1.y + 3 * u * t * t * jc2.y + t * t * t * S0.y;
        } else if (qh <= qAppH) {
          const q = clamp((qh - qIE) / (1 - qIE), qStart, qApp);
          x = travelX(q); y = bandY(q);
        } else if (qh <= targetQhStart) {
          const t = (qh - qAppH) / Math.max(1e-6, targetQhStart - qAppH), u = 1 - t;
          x = u * u * u * SLast.x + 3 * u * u * t * ac1.x + 3 * u * t * t * ac2.x + t * t * t * p0.x;
          y = u * u * u * SLast.y + 3 * u * u * t * ac1.y + 3 * u * t * t * ac2.y + t * t * t * p0.y;
        } else {
          const u = clamp((qh - targetQhStart) / Math.max(1e-6, 1 - targetQhStart), 0, 1);
          const p = evalWordShape(routeKind, u, cellX, cellW, word);
          x = p.x; y = p.y;
        }
        routeX[r] = x; routeY[r] = y;
      }
      const routeCum = new Float32Array(ROUTE_RES + 1);
      for (let r = 1; r <= ROUTE_RES; r += 1) {
        routeCum[r] = routeCum[r - 1] + Math.hypot(routeX[r] - routeX[r - 1], routeY[r] - routeY[r - 1]);
      }
      snake.qIE = qIE;
      snake.qLS = qLS;
      snake.qhLS = targetQhStart;
      snake.qApp = qApp;
      snake.qStart = qStart;
      snake.routeX = routeX;
      snake.routeY = routeY;
      snake.routeCum = routeCum;
      snake.target = target;
    });
    precomputePostFrames();
  }

  function precomputePostFrames() {
    postSnakes.forEach((snake, index) => {
      const total = (POST_FRAMES + 1) * POST_SAMPLES;
      const px = new Float32Array(total), py = new Float32Array(total);
      const alpha = new Float32Array(POST_FRAMES + 1), width = new Float32Array(POST_FRAMES + 1);
      const rr = new Float32Array(POST_FRAMES + 1), gg = new Float32Array(POST_FRAMES + 1), bb = new Float32Array(POST_FRAMES + 1);
      const shadowA = new Float32Array(POST_FRAMES + 1), shadowB = new Float32Array(POST_FRAMES + 1);
      for (let f = 0; f <= POST_FRAMES; f += 1) {
        const u = f / POST_FRAMES;
        const range = postBodyRange(snake, u);
        const lit = smoothstep(snake.qLS - 0.12, snake.qLS - 0.01, u);
        const settle = smoothstep(snake.qLS - 0.09, snake.qLS + 0.01, u);
        const shimmer = 1 + 0.012 * Math.sin(u * 30 + index * 1.9) * (1 - settle);
        alpha[f] = range.headQh - range.tailQh < 0.0006 ? 0 : lerp(0.95, 1, lit);
        width[f] = lerp(view.travelStroke, view.wordStroke, settle) * shimmer;
        rr[f] = lerp(TRAVEL_RGB[0], ACCENT_RGB[0], lit);
        gg[f] = lerp(TRAVEL_RGB[1], ACCENT_RGB[1], lit);
        bb[f] = lerp(TRAVEL_RGB[2], ACCENT_RGB[2], lit);
        shadowA[f] = 0.03 + 0.2 * lit;
        shadowB[f] = Math.max(5, view.bigSize * 0.05) * (0.28 + 0.72 * lit);
        if (alpha[f] <= 0) continue;
        const s0 = postCumAt(snake, range.tailQh), s1 = postCumAt(snake, range.headQh);
        const off = f * POST_SAMPLES;
        for (let j = 0; j < POST_SAMPLES; j += 1) {
          postRouteArc(snake, lerp(s0, s1, j / (POST_SAMPLES - 1)), scratchPoint);
          px[off + j] = scratchPoint.x;
          py[off + j] = scratchPoint.y;
        }
      }
      snake.frames = { x: px, y: py, alpha, width, rr, gg, bb, shadowA, shadowB };
    });
  }

  function postBodyRange(snake, q) {
    const u = clamp(q, 0, 1);
    const headQh = snake.qIE + (1 - snake.qIE) * u;
    const tailQh = snake.qhLS * Math.pow(u, 1.35);
    return { headQh: Math.max(headQh, tailQh), tailQh };
  }

  function postCumAt(snake, qh) {
    const p = clamp(qh, 0, 1) * ROUTE_RES;
    const i = Math.min(ROUTE_RES - 1, Math.floor(p));
    return lerp(snake.routeCum[i], snake.routeCum[i + 1], p - i);
  }

  function postRouteArc(snake, s, out) {
    const cum = snake.routeCum;
    if (s <= 0) { out.x = snake.routeX[0]; out.y = snake.routeY[0]; return out; }
    if (s >= cum[ROUTE_RES]) { out.x = snake.routeX[ROUTE_RES]; out.y = snake.routeY[ROUTE_RES]; return out; }
    let lo = 0, hi = ROUTE_RES;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid; else hi = mid;
    }
    const span = Math.max(1e-5, cum[hi] - cum[lo]);
    const f = (s - cum[lo]) / span;
    out.x = lerp(snake.routeX[lo], snake.routeX[hi], f);
    out.y = lerp(snake.routeY[lo], snake.routeY[hi], f);
    return out;
  }

  function lockScroll(lock) {
    document.documentElement.classList.toggle('intro-lock', Boolean(lock) && !reduced);
  }

  /* ---------- Drawing ---------- */

  function currentIcon(now) {
    let bounce = 0;
    if (snap && introTarget >= 1) {
      const t = Math.max(0, (now - snap.start) / 1000);
      bounce = 0.05 * Math.exp(-t * 7.5) * Math.sin(t * 27);
    }

    return { cx: view.bigCx, cy: view.bigCy, size: view.bigSize * (1 + bounce), bounce };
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

  function strokeSmoothPath(xs, ys, count) {
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let j = 0; j < count - 1; j += 1) {
      const i0 = Math.max(0, j - 1);
      const i1 = j;
      const i2 = j + 1;
      const i3 = Math.min(count - 1, j + 2);
      const x1 = xs[i1];
      const y1 = ys[i1];
      const x2 = xs[i2];
      const y2 = ys[i2];
      const cp1x = x1 + (x2 - xs[i0]) / 6;
      const cp1y = y1 + (y2 - ys[i0]) / 6;
      const cp2x = x2 - (xs[i3] - x1) / 6;
      const cp2y = y2 - (ys[i3] - y1) / 6;
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x2, y2);
    }
    ctx.stroke();
  }

  function drawWordExact(alpha, sy) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = view.wordStroke;
    ctx.strokeStyle = RIBBON_COLOR;
    ctx.shadowColor = 'rgba(245, 234, 219, 0.22)';
    ctx.shadowBlur = Math.max(6, view.bigSize * 0.05);
    for (let i = 0; i < postSnakes.length; i += 1) {
      const target = postSnakes[i].target;
      if (!target) continue;
      const count = target.length;
      const xs = postX;
      const ys = postY;
      for (let j = 0; j < count; j += 1) {
        xs[j] = target[j].x;
        ys[j] = target[j].y - sy;
      }
      strokeSmoothPath(xs, ys, count);
    }
    ctx.restore();
  }

  function drawPostSnakes(q, sy) {
    // Per frame: blend two frames that were built once in precomputePostFrames().
    const u = clamp(q, 0, 1);
    const fp = u * POST_FRAMES;
    const f0 = Math.min(POST_FRAMES - 1, Math.floor(fp));
    const t = fp - f0;
    const f1 = f0 + 1;
    const o0 = f0 * POST_SAMPLES;
    const o1 = f1 * POST_SAMPLES;
    ctx.save();
    for (let i = 0; i < postSnakes.length; i += 1) {
      const sn = postSnakes[i];
      const fr = sn.frames;
      if (!fr) continue;
      const a = lerp(fr.alpha[f0], fr.alpha[f1], t);
      if (a <= 0.001) continue;
      ctx.globalAlpha = a;
      ctx.lineWidth = lerp(fr.width[f0], fr.width[f1], t);
      const r = Math.round(lerp(fr.rr[f0], fr.rr[f1], t));
      const g = Math.round(lerp(fr.gg[f0], fr.gg[f1], t));
      const b = Math.round(lerp(fr.bb[f0], fr.bb[f1], t));
      ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
      const sa = lerp(fr.shadowA[f0], fr.shadowA[f1], t);
      ctx.shadowColor = `rgba(245, 234, 219, ${sa.toFixed(3)})`;
      ctx.shadowBlur = lerp(fr.shadowB[f0], fr.shadowB[f1], t);
      for (let j = 0; j < POST_SAMPLES; j += 1) {
        postX[j] = lerp(fr.x[o0 + j], fr.x[o1 + j], t);
        postY[j] = lerp(fr.y[o0 + j], fr.y[o1 + j], t) - sy;
      }
      strokeSmoothPath(postX, postY, POST_SAMPLES);
    }
    ctx.restore();
  }

  function roundedRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCornerMark(alpha) {
    const a = clamp(alpha, 0, 1);
    if (a <= 0.002) return;
    const compact = view.compact;
    const size = compact ? 34 : 40;
    const pad = compact ? 7 : 8;
    const box = size + pad * 2;
    const gap = compact ? 12 : 24;
    const top = compact ? 14 : 22;
    const cx = view.w - gap - box * 0.5;
    const cy = top + box * 0.5;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = 'rgba(8, 8, 9, 0.93)';
    roundedRectPath(cx - box * 0.5, cy - box * 0.5, box, box, box * 0.29);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(245, 234, 219, 0.2)';
    roundedRectPath(cx - box * 0.5 + 0.5, cy - box * 0.5 + 0.5, box - 1, box - 1, box * 0.29 - 0.5);
    ctx.stroke();
    const iconSize = size * 0.62;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(iconSize / ICON_VIEW, iconSize / ICON_VIEW);
    ctx.translate(-ICON_VIEW * 0.5, -ICON_VIEW * 0.5);
    ctx.lineWidth = 1.75;
    ctx.strokeStyle = RIBBON_COLOR;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = RIBBON_GLOW;
    ctx.shadowBlur = 8;
    iconPaths.forEach((path) => ctx.stroke(path));
    ctx.restore();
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

    const sy = window.scrollY || window.pageYOffset || 0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = RIBBON_GLOW;
    ctx.shadowBlur = Math.max(7, view.bigSize * 0.05);

    if (reduced) {
      const iconY = view.bigCy - sy;
      if (iconY + view.bigSize * 0.7 > -40 && iconY - view.bigSize * 0.7 < view.h + 40) {
        drawExactIcon({ cx: view.bigCx, cy: iconY, size: view.bigSize });
      }
      const word = view.word;
      if (word.w > 0 && word.y - sy < view.h + 30 && word.y + word.h - sy > -30) {
        drawWordExact(1, sy);
      }
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = 1;
      drawCornerMark(smoothstep(14, 130, sy));
      return;
    }

    if (!released) {
      const p = introProgress;
      if (p <= 0.0005) {
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
        return;
      }
      const icon = currentIcon(now);
      if (p >= SNAP_THRESHOLD) drawExactIcon(icon);
      else drawRibbons(p);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      return;
    }

    ctx.globalAlpha = 1;
    if (flowProgress <= 0.0005) {
      drawExactIcon({ cx: view.bigCx, cy: view.bigCy - sy, size: view.bigSize });
    } else {
      drawPostSnakes(flowProgress, sy);
    }

    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.shadowOffsetY = 0;
    ctx.globalAlpha = 1;
    drawCornerMark(smoothstep(0.003, 0.045, flowProgress));
  }

  /* ---------- DOM state ---------- */

  function updateDom(now) {
    const p = reduced ? 1 : introProgress;
    const copy = reduced ? 1 : smoothstep(0.72, 0.985, p);
    const cue = reduced ? 0 : 1 - smoothstep(0.01, 0.14, p);
    const eyebrow = reduced ? 1 : 1 - smoothstep(0.02, 0.2, p);

    const scrollFade = reduced ? 1 : released ? 1 - smoothstep(0.006, 0.055, flowProgress) : 1;

    hero.style.setProperty('--copy-opacity', copy.toFixed(3));
    hero.style.setProperty('--copy-shift', `${((1 - copy) * 30).toFixed(2)}px`);
    hero.style.setProperty('--cue-opacity', cue.toFixed(3));
    hero.style.setProperty('--eyebrow-opacity', eyebrow.toFixed(3));
    hero.style.setProperty('--scroll-fade', scrollFade.toFixed(3));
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
    flowTarget = 0;
    flowProgress = 0;
    flowVel = 0;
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

      if (snap && introTarget >= 1 && now - snap.start >= SNAP_MS) {
        introProgress = 1;
        introTarget = 1;
        snap = null;
        released = true;
        lockScroll(false);
        const scrollY = window.scrollY || window.pageYOffset || 0;
        flowTarget = clamp(scrollY / view.maxScroll, 0, 1);
        flowProgress = flowTarget;
        flowVel = 0;
        wake();
      }

    } else {
      const scrollY = window.scrollY || window.pageYOffset || 0;
      flowTarget = clamp(scrollY / view.maxScroll, 0, 1);
      const accel = (flowTarget - flowProgress) * 28 - flowVel * 10.4;
      flowVel += accel * dt;
      flowProgress += flowVel * dt;
      if (flowProgress < 0) { flowProgress = 0; flowVel = 0; }
      else if (flowProgress > 1) { flowProgress = 1; flowVel = 0; }
      if (Math.abs(flowTarget - flowProgress) < 0.00035 && Math.abs(flowVel) < 0.0015) {
        flowProgress = flowTarget;
        flowVel = 0;
      }
    }

    updateDom(now);
    draw(now);

    const introMoving =
      !released &&
      (Math.abs(introTarget - introProgress) > 0.0004 ||
        Boolean(snap) ||
        Boolean(autoPlay) ||
        introTarget >= 1);
    const flowMoving = released && (Math.abs(flowTarget - flowProgress) > 0.00035 || Math.abs(flowVel) > 0.0015);

    if (introMoving || flowMoving) requestTick();
  }

  function requestTick() {
    if (rafId !== null || document.hidden) return;
    rafId = requestAnimationFrame(tick);
  }

  /* ---------- Size + lifecycle ---------- */

  function resizeCanvas() {
    updateView();

    const scrollY = window.scrollY || window.pageYOffset || 0;
    flowTarget = clamp(scrollY / view.maxScroll, 0, 1);
    flowVel = 0;
    if (reduced || released) flowProgress = flowTarget;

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
      flowTarget = clamp((window.scrollY || 0) / view.maxScroll, 0, 1);
      flowProgress = flowTarget;
      flowVel = 0;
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
    flowTarget = clamp((window.scrollY || 0) / view.maxScroll, 0, 1);
    flowProgress = flowTarget;
    flowVel = 0;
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
    flowTarget = clamp((window.scrollY || window.pageYOffset || 0) / view.maxScroll, 0, 1);
    flowProgress = flowTarget;
    flowVel = 0;
  } else {
    released = false;
    introTarget = 0;
    introProgress = 0;
    flowTarget = 0;
    flowProgress = 0;
    flowVel = 0;
    lockScroll(true);
  }

  updateDom(performance.now());
  draw(performance.now());

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      updateView();
      flowTarget = clamp((window.scrollY || window.pageYOffset || 0) / view.maxScroll, 0, 1);
      flowVel = 0;
      if (reduced || released) flowProgress = flowTarget;
      draw(performance.now());
    });
  }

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
        draw(performance.now());
        return;
      }
      if (!released) {
        if ((window.scrollY || window.pageYOffset || 0) !== 0) window.scrollTo(0, 0);
        return;
      }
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
