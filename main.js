(() => {
  'use strict';

  document.documentElement.classList.add('js');

  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.querySelector('.hero');
  const footer = document.querySelector('.site-footer');
  const heroTitle = document.querySelector('.hero__title');
  const heroAside = document.querySelector('.hero__aside');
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

  // The hero icon splits into six soft snakes. Each one has its own eased route
  // down the page and settles into one smooth stroke of the lowercase wordmark.
  const POST_SNAKES = [
    { kind: 'fStem', cell: 'f', pathIndex: 0, from: 0, to: 0.22, delay: 0.0, side: 'right', slot: 0.1, coilFreq: 4.3, coilPhase: 0.05, yFreq: 1.1, yPhase: 0.05, yAmp: 0.13 },
    { kind: 'l', cell: 'l', pathIndex: 0, from: 0.22, to: 0.4, delay: 0.014, side: 'right', slot: 0.3, coilFreq: 4.7, coilPhase: 0.42, yFreq: 1.02, yPhase: 0.42, yAmp: 0.16 },
    { kind: 'fBar', cell: 'f', pathIndex: 0, from: 1, to: 0.4, delay: 0.028, side: 'left', slot: 0, coilFreq: 4.9, coilPhase: 0.6, yFreq: 1.22, yPhase: 0.9, yAmp: 0.14 },
    { kind: 'e', cell: 'e', pathIndex: 1, from: 0, to: 1, delay: 0.042, side: 'right', slot: 0.5, coilFreq: 4.1, coilPhase: 0.24, yFreq: 1.14, yPhase: 0.25, yAmp: 0.15 },
    { kind: 'x1', cell: 'x', pathIndex: 2, from: 0, to: 0.5, delay: 0.056, side: 'right', slot: 0.7, coilFreq: 5.1, coilPhase: 0.78, yFreq: 1.28, yPhase: 0.72, yAmp: 0.12 },
    { kind: 'x2', cell: 'x', pathIndex: 2, from: 0.5, to: 1, delay: 0.07, side: 'right', slot: 0.9, coilFreq: 4.5, coilPhase: 0.95, yFreq: 1.36, yPhase: 0.58, yAmp: 0.11 }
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
      [[0.5, 0.365], [0.5467, 0.365], [0.5933, 0.365], [0.64, 0.365]],
      [[0.64, 0.365], [0.86, 0.365], [0.86, 0.655], [0.64, 0.655]],
      [[0.64, 0.655], [0.46, 0.655], [0.28, 0.655], [0.10, 0.655]]
    ],
    x1: [[[0.08, 0.4], [0.28, 0.56], [0.62, 0.82], [0.92, 0.93]]],
    x2: [[[0.92, 0.4], [0.9, 0.52], [0.45, 0.82], [0.08, 0.93]]]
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
    laneCx: 0,
    laneAmp: 16,
    exitX: 0,
    exitSway: 0,
    heroBottom: 900,
    travelStroke: 12,
    wordStroke: 24,
    word: { x: 0, y: 0, w: 0, h: 0 }
  };

  const snakeX = new Float32Array(SNAKE_SAMPLES);
  const snakeY = new Float32Array(SNAKE_SAMPLES);
  const postX = new Float32Array(POST_SAMPLES);
  const postY = new Float32Array(POST_SAMPLES);
  const scratchPoint = { x: 0, y: 0 };
  const postSnakes = POST_SNAKES.map((def) => ({ ...def, route: null, target: null }));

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

    buildPostRoutes();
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

  function smoothPolyline(points, count) {
    const result = [];
    const n = points.length;
    for (let i = 0; i < count; i += 1) {
      const f = (i / (count - 1)) * (n - 1);
      const idx = Math.min(n - 2, Math.floor(f));
      const t = f - idx;
      const p0 = points[Math.max(0, idx - 1)];
      const p1 = points[idx];
      const p2 = points[idx + 1];
      const p3 = points[Math.min(n - 1, idx + 2)];
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      result.push({ x, y });
    }
    return result;
  }

  function cubicHermite(a0, a1, m0, m1, t) {
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * a1 + (t3 - t2) * m1;
  }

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
    const segs = WORD_BEZIERS[kind];
    const total = segs.length;
    const pts = [];
    for (let i = 0; i < count; i++) {
      let u = (i / (count - 1)) * total;
      let idx = Math.min(total - 1, Math.floor(u));
      let t = u - idx;
      if (i === count - 1) { idx = total - 1; t = 1; }
      const s = segs[idx];
      const omt = 1 - t;
      const x = omt * omt * omt * s[0][0] + 3 * omt * omt * t * s[1][0] + 3 * omt * t * t * s[2][0] + t * t * t * s[3][0];
      const y = omt * omt * omt * s[0][1] + 3 * omt * omt * t * s[1][1] + 3 * omt * t * t * s[2][1] + t * t * t * s[3][1];
      pts.push({ x: cellX + x * cellW, y: word.y + y * word.h });
    }
    return pts;
  }

  function freeIntervals(y, obstacles, w) {
    let spans = [[0, w]];
    for (let oi = 0; oi < obstacles.length; oi++) {
      const o = obstacles[oi];
      const cr = o.cr || 0;
      if (y < o.t - cr || y > o.b + cr) continue;
      let shrink = 0;
      if (y < o.t) {
        const d = clamp((o.t - y) / cr, 0, 1);
        shrink = cr * (1 - Math.sqrt(Math.max(0, 1 - d * d)));
      } else if (y > o.b) {
        const d = clamp((y - o.b) / cr, 0, 1);
        shrink = cr * (1 - Math.sqrt(Math.max(0, 1 - d * d)));
      }
      shrink = Math.min(shrink, (o.r - o.l) * 0.44);
      const ol = o.l + shrink, or = o.r - shrink;
      const next = [];
      for (let si = 0; si < spans.length; si++) {
        const a = spans[si][0], b = spans[si][1];
        if (or <= a || ol >= b) { next.push([a, b]); continue; }
        if (ol > a) next.push([a, Math.min(b, ol)]);
        if (or < b) next.push([Math.max(a, or), b]);
      }
      spans = next;
      if (!spans.length) break;
    }
    return spans.filter((s) => s[1] - s[0] > 0.5);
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

  function bestJoinHandles(E, t1x, t1y, S, t2x, t2y, w) {
    const L = Math.max(1, Math.hypot(S.x - E.x, S.y - E.y));
    const chX = (S.x - E.x) / L, chY = (S.y - E.y) / L;
    const minY = Math.min(E.y, S.y) - Math.max(46, L * 0.4);
    const maxY = Math.max(E.y, S.y) + Math.max(28, L * 0.16);
    let best = { r: -1, h1: L * 0.5, h2: L * 0.28 };
    for (let f1 = 0.15; f1 <= 3.0; f1 += 0.08) {
      for (let f2 = 0.15; f2 <= 3.0; f2 += 0.08) {
        const c1 = { x: E.x + t1x * f1 * L, y: E.y + t1y * f1 * L };
        const c2 = { x: S.x - t2x * f2 * L, y: S.y - t2y * f2 * L };
        let inside = true;
        for (let i = 1; i < 18 && inside; i += 1) {
          const t = i / 18, u = 1 - t;
          const x = u * u * u * E.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * S.x;
          const y = u * u * u * E.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * S.y;
          const along = (x - E.x) * chX + (y - E.y) * chY;
          const lateral = (x - E.x) * -chY + (y - E.y) * chX;
          if (x < -14 || x > w + 14 || y < minY || y > maxY || along < -0.95 * L || along > 1.6 * L || Math.abs(lateral) > 0.9 * L) inside = false;
        }
        if (!inside) continue;
        const r = joinRadius(E, c1, c2, S);
        if (r > best.r) best = { r, h1: f1 * L, h2: f2 * L };
      }
    }
    return best;
  }

  function approachHitsObstacle(S, c1, c2, P, obstacles) {
    for (let i = 1; i < 22; i++) {
      const t = i / 22, u = 1 - t;
      const x = u * u * u * S.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * P.x;
      const y = u * u * u * S.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * P.y;
      for (let oi = 0; oi < obstacles.length; oi++) {
        const o = obstacles[oi];
        if (x > o.l && x < o.r && y > o.t && y < o.b) return true;
      }
    }
    return false;
  }

  function bestApproachHandles(S, t1x, t1y, P, t2x, t2y, obstacles, w, docHeight) {
    const L = Math.max(1, Math.hypot(P.x - S.x, P.y - S.y));
    const chX = (P.x - S.x) / L, chY = (P.y - S.y) / L;
    const minX = Math.min(S.x, P.x) - w * 0.55;
    const maxX = Math.max(S.x, P.x) + w * 0.55;
    const minY = Math.min(S.y, P.y) - L * 0.25;
    const maxY = Math.min(docHeight - 6, Math.max(S.y, P.y) + L * 0.3);
    let best = null;
    for (let f1 = 0.08; f1 <= 1.8; f1 += 0.06) {
      for (let f2 = 0.08; f2 <= 1.8; f2 += 0.06) {
        const c1 = { x: S.x + t1x * f1 * L, y: S.y + t1y * f1 * L };
        const c2 = { x: P.x - t2x * f2 * L, y: P.y - t2y * f2 * L };
        let inside = true;
        for (let i = 1; i < 16 && inside; i++) {
          const t = i / 16, u = 1 - t;
          const x = u * u * u * S.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * P.x;
          const y = u * u * u * S.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * P.y;
          const along = (x - S.x) * chX + (y - S.y) * chY;
          const lateral = (x - S.x) * -chY + (y - S.y) * chX;
          if (x < minX || x > maxX || y < minY || y > maxY || along < -0.1 * L || along > 1.15 * L || Math.abs(lateral) > 0.62 * L) inside = false;
        }
        if (!inside) continue;
        if (approachHitsObstacle(S, c1, c2, P, obstacles)) continue;
        const r = Math.min(joinRadius(S, c1, c2, P), joinRadius(P, c2, c1, S));
        if (!best || r > best.r) best = { r, h1: f1 * L, h2: f2 * L };
      }
    }
    if (!best) {
      best = { r: 0, h1: clamp(L * 0.34, 30, 200), h2: clamp(L * 0.34, 30, 200) };
    }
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
    const travelStroke = compact ? clamp(w * 0.0185, 5.5, 8) : clamp(w * 0.0078, 8, 11.5);
    view.travelStroke = travelStroke;
    const sideClear = travelStroke * 0.5 + 6;
    const vertClear = sideClear + 18;
    const leftSpan = Math.max(6, textLeft - sideClear);
    const rightEdge = Math.min(w - 6, textRight + sideClear);
    const rightSpan = Math.max(6, w - rightEdge);
    const leftLaneCx = leftSpan * 0.5;
    const rightLaneCx = (rightEdge + w) * 0.5;
    view.leftLaneCx = leftLaneCx;
    view.rightLaneCx = rightLaneCx;

    const obstacles = [];
    const obstacleSelector = '.site-header, .chapter__index, .chapter__title, .chapter__copy > p, .statement__quote, .site-footer .brand--footer, .site-footer__meta';
    document.querySelectorAll(obstacleSelector).forEach((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      let frags = [];
      if (el.classList.contains('chapter__index')) {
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
      frags.forEach((r) => {
        obstacles.push({
          l: r.left - sideClear,
          r: r.right + sideClear,
          t: r.top + sy - vertClear,
          b: r.bottom + sy + vertClear
        });
      });
    });

    // Footer wordmark geometry: about half of the word sits past the right edge.
    const wordH = Math.min(h * (compact ? 0.36 : 0.52), w / WORD_ASPECT);
    const wordW = wordH * WORD_ASPECT;
    const word = { x: w - wordW * 0.5, y: maxScroll + h - (compact ? 26 : Math.max(30, h * 0.045)) - wordH, w: wordW, h: wordH };
    view.word = word;
    const wordStroke = Math.max(7, wordH * 0.068);
    view.wordStroke = wordStroke;

    const big = { x: view.bigCx, y: view.bigCy, s: view.bigSize / ICON_VIEW };
    const iconNodes = 20;
    const targetCount = 36;

    postSnakes.forEach((snake) => {
      const cell = WORD_CELLS[snake.cell];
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
      const target = sampleWordShape(snake.kind, targetCount, cellX, cellW, word);
      const firstLocalY = WORD_BEZIERS[snake.kind][0][0][1];
      const startFinalY = word.y + firstLocalY * word.h;
      const desiredStartY = h * (compact ? 0.88 : 0.86);
      const qLS = clamp((startFinalY - desiredStartY) / maxScroll, 0.83, 0.95);
      const qIE = clamp(0.045 + snake.delay * 0.3, 0.045, 0.075);
      const targetQhStart = qIE + (1 - qIE) * qLS;
      let startVx = target[1].x - target[0].x, startVy = target[1].y - target[0].y;
      const startVl = Math.max(1e-4, Math.hypot(startVx, startVy));
      startVx /= startVl; startVy /= startVl;

      const bandY = (q) => q * maxScroll + h * (0.61 + snake.yAmp * Math.sin(TAU * (snake.yFreq * q + snake.yPhase)));

      // 1. Travel lane: one fixed, text-free corridor slot per snake with its own wave.
      const minGap = h * (compact ? 0.24 : 0.28);
      let qStart = 0.012 + snake.delay * 0.3;
      for (let iter = 0; iter < 40; iter++) {
        if (bandY(qStart) - E.y >= minGap || qStart > 0.24) break;
        qStart += 0.005;
      }
      const qApp = Math.max(qStart + 0.2, qLS - 0.03);
      const edgeMin = travelStroke * 0.5 + 3;
      let xSlot, waveAmp;
      if (snake.side === 'left') {
        xSlot = leftLaneCx;
        waveAmp = Math.min(leftSpan * 0.34, compact ? 7 : 21, xSlot - edgeMin, w - edgeMin - xSlot);
      } else {
        xSlot = rightLaneCx + (snake.slot - 0.5) * rightSpan * 0.12;
        const innerRoom = xSlot - (rightEdge + edgeMin);
        const outerRoom = w - edgeMin - xSlot;
        waveAmp = Math.max(0, Math.min(rightSpan * 0.36, compact ? 13 : 32, innerRoom, outerRoom));
      }
      const travelX = (q) => {
        const enterWave = smoothstep(qStart, qStart + 0.055, q);
        const settleWave = 1 - smoothstep(qApp - 0.075, qApp, q);
        const wave = Math.sin(TAU * (snake.coilFreq * (q - qStart) + snake.coilPhase));
        return clamp(xSlot + waveAmp * wave * enterWave * settleWave, edgeMin, w - edgeMin);
      };
      const S0 = { x: xSlot, y: bandY(qStart) };
      const SLast = { x: xSlot, y: bandY(qApp) };

      // 2. Sweep out of the icon along its own tangent, then ease down into the lane.
      let itx = E.x - Eprev.x, ity = E.y - Eprev.y;
      const il = Math.max(1e-4, Math.hypot(itx, ity));
      itx /= il; ity /= il;
      const jt = bestJoinHandles(E, itx, ity, S0, 0, 1, w);
      const jc1 = { x: E.x + itx * jt.h1, y: E.y + ity * jt.h1 };
      const jc2 = { x: S0.x - 0, y: S0.y - jt.h2 };

      // 3. Curve from the end of the lane into the start of the letter stroke.
      const p0 = target[0];
      const ap = bestApproachHandles(SLast, 0, 1, p0, startVx, startVy, obstacles, w, docHeight);
      const ac1 = { x: SLast.x, y: SLast.y + ap.h1 };
      const ac2 = { x: p0.x - startVx * ap.h2, y: p0.y - startVy * ap.h2 };

      // 4. Dense route: one exact, C1-continuous curve per stage, sampled in qh.
      const qS0h = qIE + (1 - qIE) * qStart;
      const qAppH = qIE + (1 - qIE) * qApp;
      const routeX = new Float32Array(ROUTE_RES + 1), routeY = new Float32Array(ROUTE_RES + 1);
      for (let r = 0; r <= ROUTE_RES; r++) {
        const qh = r / ROUTE_RES;
        let x, y;
        if (qh <= qIE) {
          const p = iconPoint(qh / qIE);
          x = p.x; y = p.y;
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
          const p = evalWordShape(snake.kind, u, cellX, cellW, word);
          x = p.x; y = p.y;
        }
        routeX[r] = x; routeY[r] = y;
      }
      const routeCum = new Float32Array(ROUTE_RES + 1);
      for (let r = 1; r <= ROUTE_RES; r++) {
        routeCum[r] = routeCum[r - 1] + Math.hypot(routeX[r] - routeX[r - 1], routeY[r] - routeY[r - 1]);
      }
      snake.qIE = qIE;
      snake.qLS = qLS;
      snake.qhLS = targetQhStart;
      snake.qApp = qApp;
      snake.routeX = routeX;
      snake.routeY = routeY;
      snake.routeCum = routeCum;
      snake.target = target;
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
    ctx.save();
    for (let i = 0; i < postSnakes.length; i += 1) {
      const snake = postSnakes[i];
      if (!snake.routeX) continue;
      const range = postBodyRange(snake, q);
      if (range.headQh - range.tailQh < 0.0006) continue;

      const lit = smoothstep(snake.qLS - 0.12, snake.qLS - 0.01, q);
      const settle = smoothstep(snake.qLS - 0.09, snake.qLS + 0.01, q);
      const r = Math.round(lerp(TRAVEL_RGB[0], ACCENT_RGB[0], lit));
      const g = Math.round(lerp(TRAVEL_RGB[1], ACCENT_RGB[1], lit));
      const b = Math.round(lerp(TRAVEL_RGB[2], ACCENT_RGB[2], lit));
      const shimmer = 1 + 0.012 * Math.sin(q * 30 + i * 1.9) * (1 - settle);
      ctx.globalAlpha = lerp(0.95, 1, lit);
      ctx.lineWidth = lerp(view.travelStroke, view.wordStroke, settle) * shimmer;
      ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.shadowColor = `rgba(245, 234, 219, ${(0.03 + 0.2 * lit).toFixed(3)})`;
      ctx.shadowBlur = Math.max(5, view.bigSize * 0.05) * (0.28 + 0.72 * lit);

      const s0 = postCumAt(snake, range.tailQh), s1 = postCumAt(snake, range.headQh);
      for (let j = 0; j < POST_SAMPLES; j += 1) {
        postRouteArc(snake, lerp(s0, s1, j / (POST_SAMPLES - 1)), scratchPoint);
        postX[j] = scratchPoint.x;
        postY[j] = scratchPoint.y - sy;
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
