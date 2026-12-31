(() => {
  'use strict';

  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = reduceQuery.matches;
  const html = document.documentElement;
  const TAU = Math.PI * 2;
  const GLYPH_STACK = 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';
  const ALPHABET = '.,:~-=+x*svO08#%MW@';
  const PALETTE = ['#4e6280', '#617896', '#7990ad', '#91a7c2', '#aac0d8', '#c4d6ea', '#deebf8', '#f3f8ff'];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const smoothstep = (a, b, value) => {
    const t = clamp((value - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const fract = (value) => value - Math.floor(value);
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function debounce(fn, wait) {
    let timer = 0;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn(...args), wait);
    };
  }

  /* ---------- Top bar ---------- */

  const topbar = $('#topbar');
  function updateTopbar() {
    if (!topbar) return;
    topbar.classList.toggle('is-scrolled', (window.scrollY || window.pageYOffset || 0) > 24);
  }
  updateTopbar();
  window.addEventListener('scroll', updateTopbar, { passive: true });

  /* ---------- Section reveals ---------- */

  const revealItems = $$('.reveal');
  if (!reduced && 'IntersectionObserver' in window && revealItems.length) {
    html.classList.add('motion-ready');
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    revealItems.forEach((item) => revealObserver.observe(item));
  }

  /* ---------- Shared ASCII rasterisation ---------- */

  function buildGlyphAtlas(cellW, cellH, dpr) {
    const swCss = cellW * 1.8;
    const shCss = cellH * 1.56;
    const swDev = Math.max(2, Math.ceil(swCss * dpr));
    const shDev = Math.max(2, Math.ceil(shCss * dpr));
    const atlas = document.createElement('canvas');
    atlas.width = swDev * ALPHABET.length;
    atlas.height = shDev * PALETTE.length;
    const brush = atlas.getContext('2d');
    if (brush) {
      brush.textAlign = 'center';
      brush.textBaseline = 'middle';
      brush.font = `700 ${Math.max(4, Math.round(cellH * 1.22 * dpr))}px ${GLYPH_STACK}`;
      for (let p = 0; p < PALETTE.length; p += 1) {
        brush.fillStyle = PALETTE[p];
        for (let a = 0; a < ALPHABET.length; a += 1) {
          brush.fillText(ALPHABET[a], (a + 0.5) * swDev, (p + 0.52) * shDev, swDev * 0.94);
        }
      }
    }
    return { atlas, swCss, shCss, swDev, shDev };
  }

  // Set a word in DM Sans on a 5x mask per grid cell and return its alpha data.
  function rasteriseWordMask(word, options) {
    const { cols, rows, W, H, fontSizeCss, family, weight, letterSpacing, box, boxFill } = options;
    const m = document.createElement('canvas');
    m.width = cols * 5;
    m.height = rows * 5;
    const g = m.getContext('2d', { willReadFrequently: true });
    if (!g) return null;

    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    try {
      g.letterSpacing = `${letterSpacing}px`;
    } catch (error) { /* older canvas engines ignore letter spacing */ }
    g.font = `${weight} 100px ${family}`;

    const metrics = g.measureText(word);
    const ascent = Math.max(1, metrics.actualBoundingBoxAscent || 75);
    const descent = Math.max(0, metrics.actualBoundingBoxDescent || 20);
    const bboxLeft = metrics.actualBoundingBoxLeft || 0;
    const bboxRight = metrics.actualBoundingBoxRight || metrics.width;
    const bboxW = Math.max(1, bboxLeft + bboxRight);
    const bboxH = Math.max(1, ascent + descent);

    let scaleX;
    let scaleY;
    if (box) {
      // Fit by height, then shrink if a long word would pass the side margins.
      // Scale X and Y separately so the word keeps its natural shape in CSS pixels.
      const naturalAspect = bboxW / bboxH;
      let hFrac = boxFill;
      if (hFrac * (H / W) * naturalAspect > 0.92) {
        hFrac = (0.92 * W) / (H * naturalAspect);
      }
      const wFrac = hFrac * (H / W) * naturalAspect;
      scaleX = (m.width * wFrac) / bboxW;
      scaleY = (m.height * hFrac) / bboxH;
    } else {
      const cssW = (bboxW / 100) * fontSizeCss;
      const cssH = (bboxH / 100) * fontSizeCss;
      const widthFrac = clamp(cssW / W, 0.7, 0.985);
      const heightFrac = clamp(cssH / H, 0.42, 0.96);
      scaleX = (m.width * widthFrac) / bboxW;
      scaleY = (m.height * heightFrac) / bboxH;
    }
    const tx = (m.width - bboxW * scaleX) / 2 + bboxLeft * scaleX;
    const ty = (m.height - bboxH * scaleY) / 2 + ascent * scaleY;

    g.setTransform(scaleX, 0, 0, scaleY, tx, ty);
    g.fillText(word, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);

    return {
      data: g.getImageData(0, 0, m.width, m.height).data,
      maskWidth: m.width,
      advance(text) {
        return tx + g.measureText(text).width * scaleX;
      }
    };
  }

  /* ---------- ASCII headline renderer ----------
     A word is set in DM Sans on a hidden mask, sampled into a character
     grid, then drawn from a pre-built glyph atlas. The HTML text stays in
     the page underneath, so nothing is lost when scripting is unavailable. */

  class AsciiHeadline {
    constructor(root, options = {}) {
      this.root = root;
      this.box = Boolean(options.box);
      this.canvas = $('canvas', root);
      this.ctx = this.canvas && typeof this.canvas.getContext === 'function' ? this.canvas.getContext('2d') : null;
      this.textEl = $(this.box ? '.ascii-word__fallback' : '.ascii-word__text', root);
      this.words = Array.isArray(options.words) ? options.words : null;
      this.interval = options.interval || 2800;
      this.introDuration = options.introDuration || 1000;
      this.wave = options.wave === undefined ? 1 : options.wave;
      this.boxFill = options.boxFill || 0.64;
      this.hoverRipple = Boolean(options.hoverRipple);
      this.onMeta = typeof options.onMeta === 'function' ? options.onMeta : null;
      this.reduced = Boolean(options.reduced);
      // Anchors the word in place; its glyphs still change over time.
      this.fixedWord = Boolean(options.fixedWord);

      this.wordIndex = 0;
      this.word = this.words ? this.words[0] : ((this.textEl && this.textEl.textContent.trim()) || 'flow');
      this.fallbackWord = options.placeholder || (this.box ? 'flow' : this.word);
      if (this.words && this.textEl) this.textEl.textContent = this.word;

      this.ready = false;
      this.visible = false;
      this.playing = false;
      this.activated = false;
      this.elapsed = 0;
      this.lastFrame = 0;
      this.raf = 0;
      this.lastSwitch = 0;
      this.focusX = 0.5;
      this.hoverTime = -1e9;
      this.cells = null;
      this.atlas = null;

      if (!this.canvas || !this.ctx || !this.textEl) return;

      if (this.hoverRipple && !this.reduced) {
        const stage = root.closest('.playground__stage') || root;
        stage.addEventListener('pointermove', (event) => {
          const rect = stage.getBoundingClientRect();
          this.focusX = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
          this.hoverTime = performance.now();
        }, { passive: true });
        stage.addEventListener('pointerleave', () => {
          this.hoverTime = -1e9;
        }, { passive: true });
      }

      if (this.reduced) {
        const paint = () => {
          if (this.refresh()) {
            this.root.classList.add('is-ascii');
            this.draw(0, true);
          }
        };
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(paint).catch(() => paint());
        } else {
          paint();
        }
        window.addEventListener('resize', debounce(paint, 160));
        return;
      }

      this.observe();

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          if (!this.visible && !this.activated) return;
          if (this.refresh() && this.playing) this.draw(performance.now());
        }).catch(() => {});
      }

      window.addEventListener('resize', debounce(() => {
        if (this.refresh() && this.playing) this.draw(performance.now());
      }, 160));
    }

    observe() {
      if (!('IntersectionObserver' in window)) {
        this.visible = true;
        this.start();
        return;
      }
      this.io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          this.visible = entry.isIntersecting;
          if (this.visible) {
            this.start();
          } else if (this.playing) {
            this.pause();
          }
        });
      }, { threshold: 0.01 });
      this.io.observe(this.root);
    }

    start() {
      if (this.reduced) return;
      if (!this.ready && !this.refresh()) return;
      if (!this.activated) {
        this.activated = true;
        this.elapsed = 0;
        this.lastSwitch = performance.now() + this.interval;
      }
      this.root.classList.add('is-ascii');
      if (!this.playing) {
        this.playing = true;
        this.lastFrame = 0;
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame((now) => this.loop(now));
      }
    }

    pause() {
      this.playing = false;
      cancelAnimationFrame(this.raf);
    }

    setWord(word) {
      const next = word && word.trim().length ? word.trim() : this.fallbackWord;
      this.word = next;
      if (this.words) {
        const found = this.words.indexOf(next);
        if (found >= 0) this.wordIndex = found;
      }
      if (this.textEl) this.textEl.textContent = next;

      if (this.reduced) {
        if (this.refresh()) {
          this.root.classList.add('is-ascii');
          this.draw(0, true);
        }
        return;
      }

      this.refresh();
      this.elapsed = 0;
      if (this.visible) this.start();
      if (this.playing) this.draw(performance.now());
    }

    loop(now) {
      if (!this.playing) return;
      this.raf = requestAnimationFrame((next) => this.loop(next));
      if (this.lastFrame && now - this.lastFrame < 31) return;
      const dt = this.lastFrame ? Math.min(0.06, (now - this.lastFrame) / 1000) : 0.016;
      this.lastFrame = now;
      this.elapsed += dt;

      if (!this.fixedWord && this.words && this.words.length > 1) {
        if (!this.lastSwitch) this.lastSwitch = now + this.interval;
        if (now >= this.lastSwitch) {
          this.lastSwitch = now + this.interval;
          const nextIndex = (this.wordIndex + 1) % this.words.length;
          const nextWord = this.words[nextIndex];
          this.wordIndex = nextIndex;
          this.word = nextWord;
          if (this.textEl) this.textEl.textContent = nextWord;
          this.refresh();
          this.elapsed = 0;
        }
      }

      this.draw(now);
    }

    refresh() {
      if (!this.canvas || !this.ctx || !this.textEl) return false;
      if (!this.word) this.word = this.textEl.textContent.trim() || this.fallbackWord;

      const rect = this.root.getBoundingClientRect();
      const W = rect.width;
      const H = rect.height;
      if (!(W > 2 && H > 2)) {
        this.ready = false;
        return false;
      }

      const cs = window.getComputedStyle(this.textEl);
      const fontSizeCss = parseFloat(cs.fontSize) || 64;
      const family = cs.fontFamily || 'sans-serif';
      const weight = cs.fontWeight || '500';
      const compact = W < 480;

      const divisor = this.box ? (compact ? 4.6 : 5.6) : (compact ? 5.4 : 5.6);
      const cols = Math.round(clamp(W / divisor, 24, 132));
      const rowsRatio = this.box ? 0.74 : 0.72;
      const minRows = this.box ? 8 : (compact ? 11 : 12);
      const rows = clamp(Math.round(cols * (H / W) * rowsRatio), minRows, 64);
      if (!Number.isFinite(cols) || !Number.isFinite(rows)) return false;

      let letterSpacing = 0;
      if (cs.letterSpacing && cs.letterSpacing !== 'normal') {
        const parsed = parseFloat(cs.letterSpacing);
        if (Number.isFinite(parsed)) letterSpacing = (parsed / fontSizeCss) * 100;
      }
      const mask = rasteriseWordMask(this.word, {
        cols, rows, W, H, fontSizeCss, family, weight, letterSpacing, box: this.box, boxFill: this.boxFill
      });
      if (!mask) return false;
      const { data, maskWidth } = mask;

      // Collect filled cells, left to right, with stable per-cell seeds.
      let seed = 20109;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const cells = new Array(cols);
      let count = 0;
      for (let x = 0; x < cols; x += 1) {
        const stack = [];
        for (let y = 0; y < rows; y += 1) {
          let alphaSum = 0;
          for (let j = 0; j < 5; j += 1) {
            for (let i = 0; i < 5; i += 1) {
              alphaSum += data[4 * ((5 * y + j) * maskWidth + 5 * x + i) + 3];
            }
          }
          const fill = alphaSum / 6375;
          if (fill < 0.18) continue;
          stack.push({
            y,
            fill: Math.min(1, fill),
            salt: rnd(),
            phase: rnd() * TAU,
            delay: rnd() * 0.12 + (x / cols) * 0.2
          });
          count += 1;
        }
        cells[x] = stack;
      }

      const cellW = W / cols;
      const cellH = H / rows;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pad = this.box ? 0 : 3;
      const totalCols = cols + pad * 2;
      const totalRows = rows + pad * 2;
      const padW = totalCols * cellW;
      const padH = totalRows * cellH;

      this.canvas.width = Math.max(2, Math.round(padW * dpr));
      this.canvas.height = Math.max(2, Math.round(padH * dpr));
      if (this.box) {
        this.canvas.style.left = '0';
        this.canvas.style.top = '0';
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
      } else {
        this.canvas.style.left = `${((-pad / cols) * 100).toFixed(4)}%`;
        this.canvas.style.top = `${((-pad / rows) * 100).toFixed(4)}%`;
        this.canvas.style.width = `${((totalCols / cols) * 100).toFixed(4)}%`;
        this.canvas.style.height = `${((totalRows / rows) * 100).toFixed(4)}%`;
      }
      this.ctx = this.canvas.getContext('2d');
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Build the glyph atlas: every character at every palette level.
      const { atlas, swCss, shCss, swDev, shDev } = buildGlyphAtlas(cellW, cellH, dpr);

      this.cols = cols;
      this.rows = rows;
      this.cellW = cellW;
      this.cellH = cellH;
      this.pad = pad;
      this.padW = padW;
      this.padH = padH;
      this.cells = cells;
      this.atlas = atlas;
      this.swCss = swCss;
      this.shCss = shCss;
      this.swDev = swDev;
      this.shDev = shDev;
      this.ready = true;

      if (this.onMeta) this.onMeta({ cols, rows, cells: count });
      return true;
    }

    draw(now, staticMode = false) {
      if (!this.ready || !this.atlas || !this.ctx) return;
      const ctx = this.ctx;
      const cols = this.cols;
      const rows = this.rows;
      const cellW = this.cellW;
      const cellH = this.cellH;
      const pad = this.pad;
      const isFrozen = this.reduced || staticMode;
      const t = isFrozen ? 0 : now / 1000;
      const e = (isFrozen || this.fixedWord) ? 1 : clamp(this.elapsed / (this.introDuration / 1000), 0, 1);
      const hover = (this.hoverRipple && !isFrozen && !this.fixedWord) ? clamp(1 - (now - this.hoverTime) / 900, 0, 1) : 0;

      ctx.clearRect(0, 0, this.padW, this.padH);

      for (let x = 0; x < cols; x += 1) {
        const group = this.cells[x];
        if (!group || !group.length) continue;
        const u = cols > 1 ? x / (cols - 1) : 0.5;
        const swell = Math.sin(u * 7.4 - t * 1.9) * 0.65 + Math.sin(u * 13.6 - t * 2.5) * 0.35;

        for (let j = 0; j < group.length; j += 1) {
          const c = group[j];
          let k = 1;
          let off = 0;
          if (!isFrozen) {
            const local = clamp(e * 1.42 - c.delay, 0, 1);
            k = local * local * (3 - 2 * local);
            if (k <= 0.001) continue;
            off = (1 - k) * cellH * rows * 0.52 * (0.35 + 0.65 * c.salt);
          }

          const waveY = (!this.fixedWord && this.wave) ? cellH * 0.62 * swell * (0.3 + 0.7 * c.fill) * (0.55 + 0.45 * Math.min(1, e * 1.5)) : 0;
          let hy = 0;
          if (hover > 0.001) {
            const dx = u - this.focusX;
            hy = hover * cellH * 1.15 * Math.exp(-dx * dx * 64) * Math.sin(u * 22 + t * 6) * (0.35 + 0.65 * c.fill);
          }

          const px = (pad + x + 0.5) * cellW;
          const py = (pad + c.y + 0.5) * cellH + waveY + off + hy;
          if (py < -cellH * 2 || py > this.padH + cellH * 2) continue;

          const shim = Math.sin(t * 1.5 + u * 9.5 - c.y * 0.18 + c.phase) * 0.16
            + Math.sin(t * 0.8 + u * 17 + c.phase * 0.7) * 0.08;
          const base = Math.pow(clamp(c.fill, 0, 1), 0.86) + shim;
          let ai = Math.floor(base * (ALPHABET.length - 1) + 0.3);
          if (ai < 0) ai = 0;
          else if (ai >= ALPHABET.length) ai = ALPHABET.length - 1;
          let ci = Math.floor(clamp(base, 0, 1) * (PALETTE.length - 1) + 0.15 + shim * 0.5);
          if (ci < 0) ci = 0;
          else if (ci >= PALETTE.length) ci = PALETTE.length - 1;

          ctx.globalAlpha = k * (0.84 + 0.16 * Math.min(1, c.fill * 1.2));
          ctx.drawImage(
            this.atlas,
            ai * this.swDev, ci * this.shDev, this.swDev, this.shDev,
            px - this.swCss / 2, py - this.shCss / 2, this.swCss, this.shCss
          );
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- Hero ASCII word sequence ----------
     The word is set in DM Sans on a hidden mask, sampled into a character
     grid, then cut into one glyph sprite per letter. Letters blur in one
     by one, hold, and fade away one by one over 0.3s each. */

  class AsciiFadeWord {
    constructor(root, options = {}) {
      this.root = root;
      this.canvas = $('canvas', root);
      this.ctx = this.canvas && typeof this.canvas.getContext === 'function' ? this.canvas.getContext('2d') : null;
      this.textEl = $('.ascii-word__fallback', root);
      this.words = Array.isArray(options.words) && options.words.length ? options.words : ['flow.'];
      this.boxFill = options.boxFill || 0.72;
      this.inStagger = options.inStagger === undefined ? 0.06 : options.inStagger;
      this.inDuration = options.inDuration === undefined ? 0.5 : options.inDuration;
      this.hold = options.hold === undefined ? 1.25 : options.hold;
      this.outStagger = options.outStagger === undefined ? 0.04 : options.outStagger;
      this.outDuration = options.outDuration === undefined ? 0.3 : options.outDuration;
      this.gap = options.gap === undefined ? 0.32 : options.gap;
      this.blurMax = options.blurMax === undefined ? 7 : options.blurMax;
      this.reduced = Boolean(options.reduced);

      this.wordIndex = 0;
      this.wordElapsed = 0;
      this.lastNow = 0;
      this.playing = false;
      this.raf = 0;
      this.ready = false;
      this.wordsData = [];
      this.W = 0;
      this.H = 0;
      this.cellW = 0;
      this.cellH = 0;

      if (!this.canvas || !this.ctx || !this.textEl) return;
      this.textEl.textContent = this.words[0];
      this.boot();
    }

    boot() {
      const start = () => {
        if (this.reduced) {
          const paint = () => {
            if (this.refresh()) {
              this.root.classList.add('is-ascii');
              this.draw(true);
            }
          };
          paint();
          window.addEventListener('resize', debounce(paint, 160));
          return;
        }

        this.observe();
        window.addEventListener('resize', debounce(() => {
          if (this.refresh() && this.playing) this.drawWord(this.wordElapsed, false);
        }, 160));
      };

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(start).catch(start);
      } else {
        start();
      }
    }

    observe() {
      if (!('IntersectionObserver' in window)) {
        this.start();
        return;
      }
      this.io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            this.start();
          } else {
            this.pause();
          }
        });
      }, { threshold: 0.01 });
      this.io.observe(this.root);
    }

    start() {
      if (this.reduced) return;
      if (!this.ready && !this.refresh()) return;
      this.root.classList.add('is-ascii');
      if (!this.playing) {
        this.playing = true;
        this.lastNow = 0;
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame((now) => this.loop(now));
      }
    }

    pause() {
      if (!this.playing) return;
      this.playing = false;
      cancelAnimationFrame(this.raf);
    }

    wordDuration(letterCount) {
      const enter = Math.max(0, letterCount - 1) * this.inStagger + this.inDuration;
      const leave = Math.max(0, letterCount - 1) * this.outStagger + this.outDuration;
      return enter + this.hold + leave + this.gap;
    }

    loop(now) {
      if (!this.playing) return;
      this.raf = requestAnimationFrame((next) => this.loop(next));
      if (this.lastNow && now - this.lastNow < 31) return;
      const dt = this.lastNow ? Math.min(0.06, (now - this.lastNow) / 1000) : 0.016;
      this.lastNow = now;

      const data = this.wordsData[this.wordIndex];
      if (!data) return;
      this.wordElapsed += dt;
      const duration = this.wordDuration(data.letters.length);
      if (this.wordElapsed >= duration) {
        this.wordElapsed -= duration;
        this.wordIndex = (this.wordIndex + 1) % this.wordsData.length;
        if (this.textEl) this.textEl.textContent = this.words[this.wordIndex];
      }
      this.drawWord(this.wordElapsed, false);
    }

    refresh() {
      if (!this.canvas || !this.ctx || !this.textEl) return false;
      const rect = this.root.getBoundingClientRect();
      const W = rect.width;
      const H = rect.height;
      if (!(W > 2 && H > 2)) {
        this.ready = false;
        return false;
      }

      const cs = window.getComputedStyle(this.textEl);
      const fontSizeCss = parseFloat(cs.fontSize) || 64;
      const family = cs.fontFamily || 'sans-serif';
      const weight = cs.fontWeight || '500';
      let letterSpacing = 0;
      if (cs.letterSpacing && cs.letterSpacing !== 'normal') {
        const parsed = parseFloat(cs.letterSpacing);
        if (Number.isFinite(parsed)) letterSpacing = (parsed / fontSizeCss) * 100;
      }

      const compact = W < 480;
      const divisor = compact ? 4.6 : 5.6;
      const cols = Math.round(clamp(W / divisor, 24, 132));
      const rows = clamp(Math.round(cols * (H / W) * 0.74), 8, 64);
      if (!Number.isFinite(cols) || !Number.isFinite(rows)) return false;

      const cellW = W / cols;
      const cellH = H / rows;
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      this.canvas.width = Math.max(2, Math.round(W * dpr));
      this.canvas.height = Math.max(2, Math.round(H * dpr));
      this.canvas.style.left = '0';
      this.canvas.style.top = '0';
      this.canvas.style.width = '100%';
      this.canvas.style.height = '100%';
      this.ctx = this.canvas.getContext('2d');
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Glyph atlas: every character at every palette level.
      const { atlas, swCss, shCss, swDev, shDev } = buildGlyphAtlas(cellW, cellH, dpr);

      const layout = { W, H, cols, rows, cellW, cellH, dpr, fontSizeCss, family, weight, letterSpacing, atlas, swCss, shCss, swDev, shDev };
      this.wordsData = this.words.map((word) => this.buildWordData(word, layout));
      if (!this.wordsData.some((item) => item && item.letters.length)) {
        this.ready = false;
        return false;
      }
      this.W = W;
      this.H = H;
      this.cellW = cellW;
      this.cellH = cellH;
      this.ready = true;
      if (this.textEl) this.textEl.textContent = this.words[this.wordIndex] || this.words[0];
      return true;
    }

    buildWordData(word, layout) {
      const { W, H, cols, rows, cellW, cellH, dpr, fontSizeCss, family, weight, letterSpacing, atlas, swCss, shCss, swDev, shDev } = layout;
      const mask = rasteriseWordMask(word, {
        cols, rows, W, H, fontSizeCss, family, weight, letterSpacing, box: true, boxFill: this.boxFill
      });
      if (!mask) return { letters: [] };
      const { data, maskWidth } = mask;

      // Cut the grid into letters at the advance width of each character.
      const chars = Array.from(word);
      const cuts = [];
      let prefix = '';
      for (let i = 0; i < chars.length; i += 1) {
        prefix += chars[i];
        cuts.push(mask.advance(prefix));
      }
      const letterCells = chars.map(() => []);
      let seed = 20109;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };

      for (let x = 0; x < cols; x += 1) {
        const center = (x + 0.5) * 5;
        let li = chars.length - 1;
        for (let k = 0; k < cuts.length; k += 1) {
          if (center <= cuts[k]) {
            li = k;
            break;
          }
        }
        if (chars[li] === ' ') continue;
        for (let y = 0; y < rows; y += 1) {
          let alphaSum = 0;
          for (let j = 0; j < 5; j += 1) {
            for (let i = 0; i < 5; i += 1) {
              alphaSum += data[4 * ((5 * y + j) * maskWidth + 5 * x + i) + 3];
            }
          }
          const fill = alphaSum / 6375;
          if (fill < 0.18) continue;
          letterCells[li].push({
            x,
            y,
            fill: Math.min(1, fill),
            salt: rnd(),
            phase: rnd() * TAU
          });
        }
      }

      // One sprite per letter, padded so the blur never clips.
      const pad = 24;
      const letters = [];
      for (let li = 0; li < chars.length; li += 1) {
        const cells = letterCells[li];
        if (!cells.length || chars[li] === ' ') continue;
        let minX = cols;
        let maxX = -1;
        let minY = rows;
        let maxY = -1;
        cells.forEach((cell) => {
          if (cell.x < minX) minX = cell.x;
          if (cell.x > maxX) maxX = cell.x;
          if (cell.y < minY) minY = cell.y;
          if (cell.y > maxY) maxY = cell.y;
        });
        const sw = (maxX - minX + 1) * cellW + pad * 2;
        const sh = (maxY - minY + 1) * cellH + pad * 2;
        const sprite = document.createElement('canvas');
        sprite.width = Math.max(2, Math.ceil(sw * dpr));
        sprite.height = Math.max(2, Math.ceil(sh * dpr));
        const sctx = sprite.getContext('2d');
        if (!sctx) continue;
        sctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        for (let k = 0; k < cells.length; k += 1) {
          const c = cells[k];
          const base = Math.pow(clamp(c.fill, 0, 1), 0.86);
          let ai = Math.floor(base * (ALPHABET.length - 1) + 0.3);
          if (ai < 0) ai = 0;
          else if (ai >= ALPHABET.length) ai = ALPHABET.length - 1;
          let ci = Math.floor(clamp(base, 0, 1) * (PALETTE.length - 1) + 0.15);
          if (ci < 0) ci = 0;
          else if (ci >= PALETTE.length) ci = PALETTE.length - 1;
          const px = (c.x - minX + 0.5) * cellW + pad;
          const py = (c.y - minY + 0.5) * cellH + pad;
          sctx.globalAlpha = 0.84 + 0.16 * Math.min(1, c.fill * 1.2);
          sctx.drawImage(
            atlas,
            ai * swDev, ci * shDev, swDev, shDev,
            px - swCss / 2, py - shCss / 2, swCss, shCss
          );
        }
        sctx.globalAlpha = 1;
        letters.push({
          canvas: sprite,
          x: minX * cellW - pad,
          y: minY * cellH - pad,
          w: sw,
          h: sh
        });
      }
      return { letters };
    }

    drawWord(time, staticMode = false) {
      if (!this.ready || !this.ctx) return;
      const data = this.wordsData[this.wordIndex];
      if (!data) return;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.W, this.H);
      const letters = data.letters;
      const count = letters.length;
      if (!count) return;

      const outBase = Math.max(0, count - 1) * this.inStagger + this.inDuration + this.hold;
      const blurPx = Math.min(this.blurMax, Math.max(4, this.cellH * 0.95));
      const hasFilter = 'filter' in ctx;

      for (let i = 0; i < count; i += 1) {
        const sprite = letters[i];
        let alpha = 1;
        let blur = 0;
        let lift = 0;

        if (!staticMode && !this.reduced) {
          const inT = clamp((time - i * this.inStagger) / this.inDuration, 0, 1);
          const inE = 1 - Math.pow(1 - inT, 3);
          const outT = clamp((time - (outBase + i * this.outStagger)) / this.outDuration, 0, 1);
          const outE = outT * outT * (3 - 2 * outT);
          alpha = inE * (1 - outE);
          if (alpha <= 0.002) continue;
          blur = (1 - alpha) * blurPx;
          lift = (1 - inE) * this.cellH * 1.6 - outE * this.cellH * 1.2;
        }

        if (hasFilter) {
          ctx.globalAlpha = alpha;
          ctx.filter = blur > 0.08 ? `blur(${blur.toFixed(2)}px)` : 'none';
          ctx.drawImage(sprite.canvas, sprite.x, sprite.y + lift, sprite.w, sprite.h);
        } else if (blur > 0.08) {
          // Stacked soft copies for engines without canvas filters.
          const r = blur * 0.8;
          const copies = [
            [0, 0, 0.52], [-r, 0, 0.08], [r, 0, 0.08], [0, -r, 0.08], [0, r, 0.08],
            [-r * 0.7, -r * 0.7, 0.06], [r * 0.7, -r * 0.7, 0.06],
            [-r * 0.7, r * 0.7, 0.06], [r * 0.7, r * 0.7, 0.06]
          ];
          for (let k = 0; k < copies.length; k += 1) {
            ctx.globalAlpha = Math.min(1, alpha * copies[k][2]);
            ctx.drawImage(sprite.canvas, sprite.x + copies[k][0], sprite.y + lift + copies[k][1], sprite.w, sprite.h);
          }
        } else {
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite.canvas, sprite.x, sprite.y + lift, sprite.w, sprite.h);
        }
      }

      ctx.globalAlpha = 1;
      if (hasFilter) ctx.filter = 'none';
    }

    draw(staticMode = false) {
      this.drawWord(staticMode || this.reduced ? 0 : this.wordElapsed, staticMode || this.reduced);
    }
  }

  /* ---------- Hero ASCII film ---------- */

  function initHeroFilm() {
    const canvas = $('#hero-ascii');
    const hero = $('#hero');
    if (!canvas || !hero) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const RAMP = ' .:-=+*#%@';
    const COLORS = [
      'rgba(74, 97, 128, 0.30)',
      'rgba(92, 117, 150, 0.44)',
      'rgba(113, 139, 173, 0.58)',
      'rgba(140, 164, 197, 0.72)',
      'rgba(181, 203, 229, 0.84)',
      'rgba(226, 238, 252, 0.93)'
    ];

    let W = 0;
    let H = 0;
    let cols = 0;
    let rows = 0;
    let cellW = 7.2;
    let cellH = 11.2;
    let colU = null;
    let colEnv = null;
    let playing = false;
    let raf = 0;
    let lastFrame = 0;

    function fit() {
      const rect = hero.getBoundingClientRect();
      W = Math.max(1, rect.width);
      H = Math.max(1, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      const compact = W < 760;
      cellW = compact ? 5.6 : 7.2;
      cellH = compact ? 9.0 : 11.2;
      cols = Math.ceil(W / cellW) + 1;
      rows = Math.ceil(H / cellH) + 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `500 ${Math.max(7, cellH * 0.94).toFixed(1)}px ${GLYPH_STACK}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      colU = new Float32Array(cols);
      colEnv = new Float32Array(cols);
      for (let c = 0; c < cols; c += 1) {
        const u = (c * cellW) / W;
        colU[c] = u;
        colEnv[c] = smoothstep(0, 0.16, u) * (1 - smoothstep(0.78, 0.99, u));
      }
    }

    function draw(now) {
      if (!colU) return;
      const t = reduced ? 0 : now / 1000;
      const compact = W < 760;
      const thickness = compact ? 17 : 28;
      ctx.clearRect(0, 0, W, H);

      for (let c = 0; c < cols; c += 1) {
        const env = colEnv[c];
        if (env <= 0.002) continue;
        const u = colU[c];
        const x = c * cellW + cellW * 0.12;
        const cyA = H * (0.28 + 0.46 * u + 0.15 * Math.sin(u * 5.6 + t * 0.38) + 0.045 * Math.sin(u * 11.5 - t * 0.3 + 1.3));
        const cyB = H * (0.74 - 0.30 * u + 0.13 * Math.sin(u * 4.9 - t * 0.34 + 2.0) + 0.038 * Math.sin(u * 10.4 + t * 0.25 + 0.5));

        for (let r = 0; r < rows; r += 1) {
          const y = r * cellH + cellH * 0.5;
          const ny = y / H;

          const dA = (y - cyA) / thickness;
          const ridgeA = Math.exp(-dA * dA);
          const edgeA = Math.exp(-Math.pow((Math.abs(dA) - 1.35) / 0.36, 2)) * 0.62;
          const haloA = Math.exp(-(dA * dA) / 9) * 0.22;
          const ribA = 0.55 + 0.45 * Math.sin(u * 44 + dA * 2.1 - t * 0.9);
          let v = (ridgeA + edgeA + haloA) * (0.48 + 0.52 * ribA);

          const dB = (y - cyB) / thickness;
          const ridgeB = Math.exp(-dB * dB);
          const edgeB = Math.exp(-Math.pow((Math.abs(dB) - 1.35) / 0.36, 2)) * 0.55;
          const haloB = Math.exp(-(dB * dB) / 9) * 0.18;
          const ribB = 0.55 + 0.45 * Math.sin(u * 39 + dB * 2.1 + t * 0.75 + 1.7);
          v = Math.max(v, (ridgeB + edgeB + haloB) * (0.45 + 0.55 * ribB) * 0.82);

          v *= env;
          v *= smoothstep(0.01, 0.1, ny) * (1 - smoothstep(0.68, 0.96, ny));

          // Quiet the centre so the headline stays easy to read.
          const dx = (u - 0.5) / 0.33;
          const dy = (ny - 0.46) / 0.27;
          v *= 1 - 0.52 * Math.exp(-(dx * dx + dy * dy));

          const hsh = Math.abs(Math.sin((c + 1) * 12.9898 + (r + 1) * 78.233 + 4.1) * 43758.5453) % 1;
          let dust = 0;
          if (hsh > 0.9945 && env > 0.15) {
            dust = 0.16 + 0.18 * (0.5 + 0.5 * Math.sin(t * 1.4 + hsh * 90));
          }
          const val = Math.max(v, dust);
          if (val < 0.13) continue;

          const tw = Math.sin(t * 1.5 + c * 0.47 + r * 0.39) * 0.07;
          const pix = clamp(Math.pow(val, 0.78), 0, 1);
          let idx = Math.floor(pix * (RAMP.length - 1) + 0.25 + tw * 2);
          if (idx < 1) idx = 1;
          else if (idx >= RAMP.length) idx = RAMP.length - 1;
          let ci = Math.floor(clamp(pix * 1.12 + tw, 0, 1) * (COLORS.length - 1));
          if (ci < 0) ci = 0;
          else if (ci >= COLORS.length) ci = COLORS.length - 1;

          ctx.fillStyle = COLORS[ci];
          ctx.fillText(RAMP[idx], x, y + Math.sin(t * 0.5 + c * 0.2) * 1.2);
        }
      }
    }

    function loop(now) {
      if (!playing) return;
      raf = requestAnimationFrame(loop);
      if (lastFrame && now - lastFrame < 31) return;
      lastFrame = now;
      draw(now);
    }

    function setPlaying(next) {
      if (reduced) return;
      if (next === playing) return;
      playing = next;
      if (next) {
        lastFrame = 0;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      } else {
        cancelAnimationFrame(raf);
      }
    }

    fit();
    if (reduced) {
      draw(0);
      window.addEventListener('resize', debounce(() => {
        fit();
        draw(0);
      }, 160));
      return;
    }

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        setPlaying(entries[0].isIntersecting);
      }, { threshold: 0.01 });
      io.observe(hero);
    } else {
      setPlaying(true);
    }

    window.addEventListener('resize', debounce(() => {
      fit();
      if (playing) draw(performance.now());
    }, 120));
  }

  /* ---------- Bend stage ---------- */

  function initBendStage() {
    const card = $('.bend-card');
    const canvas = $('#bend-canvas');
    if (!card || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const stateEl = $('#bend-state');
    const readoutEl = $('#bend-readout');
    const RAMP = ' .:-=+*#%@';
    const COLORS = [
      'rgba(74, 97, 128, 0.34)',
      'rgba(92, 117, 150, 0.48)',
      'rgba(113, 139, 173, 0.62)',
      'rgba(140, 164, 197, 0.76)',
      'rgba(181, 203, 229, 0.88)',
      'rgba(226, 238, 252, 0.96)'
    ];

    let W = 0;
    let H = 0;
    let fontPx = 10.2;
    let stepX = 6.5;
    let stepY = 9.5;
    let samples = 80;
    let plotLeft = 0;
    let plotRight = 0;
    let plotTop = 58;
    let plotH = 240;

    let value = 0;
    let vel = 0;
    let target = 0;
    let keyValue = 0;
    let dragging = false;
    let grabU = 0.5;
    let dragStartY = 0;
    let dragStartVal = 0;
    let playing = false;
    let raf = 0;
    let lastFrame = 0;
    let lastState = '';
    let lastReadout = '';

    function fit() {
      const rect = card.getBoundingClientRect();
      W = Math.max(1, rect.width);
      H = Math.max(1, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const small = W < 460;
      fontPx = small ? 8.2 : 10.2;
      stepX = fontPx * 0.64;
      stepY = fontPx * 0.94;
      plotTop = 58;
      const plotBottom = Math.max(plotTop + 100, H - 58);
      plotH = plotBottom - plotTop;
      plotLeft = W * 0.055;
      plotRight = W * 0.945;
      samples = Math.max(34, Math.floor((plotRight - plotLeft) / stepX));
      ctx.font = `500 ${fontPx.toFixed(1)}px ${GLYPH_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    function resolveState(curve, isDragging, velocity) {
      let name = 'Rest';
      if (isDragging) name = 'Bending';
      else if (curve > 0.02) name = 'Bending';
      else if (curve > 0.004 && Math.abs(velocity) > 0.01) name = 'Settling';
      if (curve < 0.006 && Math.abs(velocity) < 0.03 && !isDragging) name = 'Rest';
      return name;
    }

    function syncUI(stateName, curve, signedValue) {
      if (stateName !== lastState) {
        lastState = stateName;
        if (stateEl) {
          stateEl.textContent = stateName;
          stateEl.dataset.state = stateName.toLowerCase();
        }
      }
      const nextReadout = `Curve ${curve.toFixed(2)}`;
      if (nextReadout !== lastReadout) {
        lastReadout = nextReadout;
        if (readoutEl) readoutEl.textContent = nextReadout;
      }
      if (reduced) return;
      // Up is the higher slider value, so a ribbon bent upward reads as a positive number.
      canvas.setAttribute('aria-valuenow', clamp(-signedValue, -1, 1).toFixed(2));
      const direction = signedValue < 0 ? 'up' : 'down';
      canvas.setAttribute('aria-valuetext', stateName === 'Rest' ? 'Resting' : `${stateName} ${direction}, curve ${curve.toFixed(2)}`);
    }

    function draw(now) {
      if (!W || !H) return;
      const t = reduced ? 0 : now / 1000;
      ctx.clearRect(0, 0, W, H);

      // Sparse dust marks behind the ribbons.
      for (let i = 0; i < 34; i += 1) {
        const hx = fract(Math.sin(i * 3.1 + 1.7) * 43758.5453);
        const hy = fract(Math.sin(i * 7.7 + 2.3) * 24634.6345);
        if (hy < 0.1 || hy > 0.9) continue;
        const tw = reduced ? 0.55 : 0.45 + 0.25 * Math.sin(t * 1.1 + i * 1.9);
        ctx.fillStyle = `rgba(108, 132, 164, ${tw * 0.45})`;
        ctx.fillText(hx > 0.5 ? '.' : ':', (0.06 + hx * 0.88) * W, (0.12 + hy * 0.76) * H);
      }

      for (let s = 0; s < 3; s += 1) {
        const phase = s * 0.55 + 0.6;
        const strandGain = s === 1 ? 1 : 0.82;
        const bendGain = s === 1 ? 1 : 0.86;

        for (let i = 0; i < samples; i += 1) {
          const u = i / (samples - 1);
          const x = plotLeft + u * (plotRight - plotLeft);
          const g = Math.exp(-Math.pow((u - grabU) / 0.21, 2));
          const idle = reduced ? 0 : 0.012 * Math.sin(u * 5.2 + t * 0.55 + s * 0.8);
          const baseY = plotTop + plotH * (
            0.5 + (s - 1) * 0.14
            + 0.135 * Math.sin(u * TAU * 0.88 + phase)
            + 0.042 * Math.sin(u * TAU * 1.9 - s * 0.35 + 0.8)
          ) + plotH * idle;
          const y = baseY + value * plotH * 0.36 * g * bendGain;

          const dydu = plotH * (
            0.135 * TAU * 0.88 * Math.cos(u * TAU * 0.88 + phase)
            + 0.042 * TAU * 1.9 * Math.cos(u * TAU * 1.9 - s * 0.35 + 0.8)
          ) + value * plotH * 0.36 * (-2 * (u - grabU) / Math.pow(0.21, 2)) * g * bendGain;
          const slope = Math.abs(dydu) / (plotH * 0.9);
          const glow = clamp(Math.abs(value) * g * 0.8 + slope * 0.55, 0, 1);

          for (let o = -2; o <= 2; o += 1) {
            const dist = Math.abs(o);
            const rowGain = dist === 0 ? 1 : dist === 1 ? 0.72 : 0.34;
            const hsh = fract(Math.sin((i + 1) * 12.9898 + (o + 3) * 78.233 + (s + 1) * 37.719) * 43758.5453);
            if (hsh > 0.93 - glow * 0.2) continue;
            const tw = reduced ? 0 : Math.sin(t * 1.2 + i * 0.43 + s * 1.7 + o * 0.9) * 0.05;
            const intensity = rowGain * strandGain * (0.52 + 0.48 * glow) * (0.9 + tw + (hsh - 0.5) * 0.12);
            if (intensity < 0.12) continue;
            let ci = Math.floor(clamp(intensity, 0, 1) * (COLORS.length - 1) + glow * 1.1);
            if (ci < 0) ci = 0;
            else if (ci >= COLORS.length) ci = COLORS.length - 1;
            let ri = Math.floor(Math.pow(clamp(intensity, 0, 1), 0.8) * (RAMP.length - 1) + 0.25 + (hsh - 0.5) * 1.4);
            if (ri < 1) ri = 1;
            else if (ri >= RAMP.length) ri = RAMP.length - 1;
            ctx.fillStyle = COLORS[ci];
            ctx.fillText(RAMP[ri], x, y + o * stepY);
          }
        }
      }

      const curve = Math.abs(value);
      syncUI(resolveState(curve, dragging, vel), curve, value);
    }

    function loop(now) {
      if (!playing) return;
      raf = requestAnimationFrame(loop);
      if (lastFrame && now - lastFrame < 31) return;
      const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0.016;
      lastFrame = now;

      const stiffness = dragging ? 150 : 62;
      const damping = dragging ? 20 : 9.5;
      vel += (target - value) * stiffness * dt - vel * damping * dt;
      value += vel * dt;
      if (!dragging && Math.abs(target) < 0.001 && Math.abs(value) < 0.0015 && Math.abs(vel) < 0.01) {
        value = 0;
        vel = 0;
        target = 0;
      }
      draw(now);
    }

    function setPlaying(next) {
      if (next === playing) return;
      playing = next;
      if (next) {
        lastFrame = 0;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      } else {
        cancelAnimationFrame(raf);
      }
    }

    fit();
    if (reduced) {
      // The ribbon stays as a still picture, so the slider role and handle are removed.
      card.classList.add('is-static');
      canvas.removeAttribute('role');
      canvas.removeAttribute('tabindex');
      canvas.removeAttribute('aria-valuemin');
      canvas.removeAttribute('aria-valuemax');
      canvas.removeAttribute('aria-valuenow');
      canvas.removeAttribute('aria-valuetext');
      canvas.setAttribute('aria-hidden', 'true');
      const hintEl = $('.bend-card__hint', card);
      if (hintEl) hintEl.textContent = 'Reduced motion — still';
      draw(0);
      window.addEventListener('resize', debounce(() => {
        fit();
        draw(0);
      }, 160));
      return;
    }

    const handle = $('#bend-handle', card);

    function beginDrag(event, useCenter) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragging = true;
      keyValue = 0;
      grabU = useCenter ? 0.5 : clamp((event.clientX - canvas.getBoundingClientRect().left) / Math.max(1, W), 0.08, 0.92);
      dragStartY = event.clientY;
      dragStartVal = value;
      target = value;
      card.classList.add('is-bending');
      try {
        card.setPointerCapture(event.pointerId);
      } catch (error) { /* pointer capture is optional */ }
      if (event.cancelable) event.preventDefault();
    }

    // On touch screens a swipe on the card scrolls the page. Only the handle bends the ribbon.
    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') return;
      beginDrag(event, false);
    });

    if (handle) {
      handle.addEventListener('pointerdown', (event) => {
        beginDrag(event, true);
      });
    }

    card.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const dy = (event.clientY - dragStartY) / Math.max(1, H);
      target = clamp(dragStartVal + dy * 2.4, -0.85, 0.85);
      if (event.cancelable) event.preventDefault();
    });

    function endDrag(event) {
      if (!dragging) return;
      dragging = false;
      target = keyValue;
      card.classList.remove('is-bending');
      if (event && event.pointerId !== undefined) {
        try {
          card.releasePointerCapture(event.pointerId);
        } catch (error) { /* pointer capture is optional */ }
      }
    }
    card.addEventListener('pointerup', endDrag);
    card.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('keydown', (event) => {
      const step = 0.15;
      let next = null;
      if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next = clamp(keyValue - step, -0.85, 0.85);
      else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next = clamp(keyValue + step, -0.85, 0.85);
      else if (event.key === 'Home') next = 0.85;
      else if (event.key === 'End') next = -0.85;
      else if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') next = 0;
      if (next === null) return;
      event.preventDefault();
      keyValue = next;
      target = keyValue;
      grabU = 0.5;
      const curve = Math.abs(keyValue);
      syncUI(resolveState(curve, false, 0), curve, keyValue);
    });

    canvas.addEventListener('blur', () => {
      keyValue = 0;
      target = 0;
      grabU = 0.5;
      syncUI('Rest', 0, 0);
    });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        setPlaying(entries[0].isIntersecting);
      }, { threshold: 0.01 });
      io.observe(card);
    } else {
      setPlaying(true);
    }

    window.addEventListener('resize', debounce(() => {
      fit();
      if (playing) draw(performance.now());
    }, 140));
  }

  /* ---------- Instances ---------- */

  const heroRotatorRoot = $('#hero-rotator');
  if (heroRotatorRoot) {
    new AsciiFadeWord(heroRotatorRoot, {
      words: ['flow.', 'bend.', 'settle.', 'ease.'],
      reduced
    });
  }

  const smootherRoot = $('#smoother-word');
  if (smootherRoot) {
    new AsciiHeadline(smootherRoot, {
      introDuration: 1150,
      wave: 0.6,
      reduced
    });
  }

  const footerRoot = $('#footer-word');
  if (footerRoot) {
    // Keep the footer word fixed while its glyphs keep changing.
    new AsciiHeadline(footerRoot, {
      fixedWord: true,
      reduced
    });
  }

  /* ---------- Playground ---------- */

  const playgroundRoot = $('#playground-word');
  const playgroundForm = $('#ascii-form');
  const playgroundInput = $('#ascii-input');
  const playgroundLive = $('#playground-live');
  const playgroundMeta = $('#playground-meta');
  const chips = $$('.chip');

  let playground = null;

  function cleanWord(raw) {
    let value = String(raw == null ? '' : raw);
    try {
      value = value.replace(/[^\p{L}\p{N}\p{M}\s\p{P}]/gu, '');
    } catch (error) {
      // Older engines without Unicode property escapes fall back to printable ASCII.
      value = value.replace(/[^\x20-\x7E]/g, '');
    }
    value = value.replace(/\s+/g, ' ').trim();
    return Array.from(value).slice(0, 14).join('');
  }

  function currentWord() {
    return cleanWord(playgroundInput ? playgroundInput.value : '') || 'flow';
  }

  function syncChips(word) {
    chips.forEach((chip) => chip.classList.toggle('is-active', chip.dataset.word === word));
  }

  function announceWord(word) {
    if (playgroundLive) playgroundLive.textContent = `Showing the word ${word} as ASCII art.`;
  }

  if (playgroundRoot) {
    playground = new AsciiHeadline(playgroundRoot, {
      box: true,
      boxFill: 0.62,
      hoverRipple: true,
      introDuration: 850,
      wave: 0.62,
      reduced,
      placeholder: 'flow',
      onMeta: (meta) => {
        if (playgroundMeta) playgroundMeta.textContent = `[ ${meta.cols} × ${meta.rows} ]`;
      }
    });
  }

  if (playgroundForm && playgroundInput) {
    let inputTimer = 0;

    playgroundForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const word = currentWord();
      playgroundInput.value = word;
      syncChips(word);
      if (playground) playground.setWord(word);
      announceWord(word);
      playgroundInput.blur();
    });

    playgroundInput.addEventListener('input', () => {
      window.clearTimeout(inputTimer);
      inputTimer = window.setTimeout(() => {
        const word = currentWord();
        syncChips(word);
        if (playground) playground.setWord(word);
        announceWord(word);
      }, 140);
    });

    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const word = cleanWord(chip.dataset.word || '');
        if (!word) return;
        playgroundInput.value = word;
        syncChips(word);
        if (playground) playground.setWord(word);
        announceWord(word);
      });
    });
  }

  /* ---------- Start ---------- */

  initHeroFilm();
  initBendStage();
})();
