(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const GLYPH_STACK = 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';
  const ALPHABET = '.,:~-=+x*svO08#%MW@';
  const PALETTE = ['#4e6280', '#617896', '#7990ad', '#91a7c2', '#aac0d8', '#c4d6ea', '#deebf8', '#f3f8ff'];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const $ = (selector, root = document) => root.querySelector(selector);
  const smoothstep = (edge0, edge1, x) => {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function debounce(fn, wait) {
    let timer = 0;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn(...args), wait);
    };
  }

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
      maskWidth: m.width
    };
  }

  /* ASCII headline renderer.
     A word is set in DM Sans on a hidden mask, sampled into a character grid,
     then drawn from a pre-built glyph atlas. HTML text stays underneath. */
  class AsciiHeadline {
    constructor(root, options = {}) {
      this.root = root;
      this.box = Boolean(options.box);
      this.canvas = $('canvas', root);
      this.ctx = this.canvas && typeof this.canvas.getContext === 'function' ? this.canvas.getContext('2d') : null;
      this.textEl = $(this.box ? '.ascii-word__fallback' : '.ascii-word__text', root);
      this.introDuration = options.introDuration || 1000;
      this.wave = options.wave === undefined ? 1 : options.wave;
      this.boxFill = options.boxFill || 0.64;
      this.reduced = Boolean(options.reduced);
      // Anchors the word in place; its glyphs still change over time.
      this.fixedWord = Boolean(options.fixedWord);
      this.word = options.word || ((this.textEl && this.textEl.textContent.trim()) || (this.box ? 'lookup.' : 'flex'));

      this.ready = false;
      this.visible = false;
      this.playing = false;
      this.activated = false;
      this.elapsed = 0;
      this.lastFrame = 0;
      this.raf = 0;
      this.cells = null;
      this.atlas = null;

      if (!this.canvas || !this.ctx || !this.textEl) return;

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

    loop(now) {
      if (!this.playing) return;
      this.raf = requestAnimationFrame((next) => this.loop(next));
      if (this.lastFrame && now - this.lastFrame < 31) return;
      const dt = this.lastFrame ? Math.min(0.06, (now - this.lastFrame) / 1000) : 0.016;
      this.lastFrame = now;
      this.elapsed += dt;
      this.draw(now);
    }

    refresh() {
      if (!this.canvas || !this.ctx || !this.textEl) return false;
      if (!this.word) this.word = this.textEl.textContent.trim() || 'flex';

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
      this.filledCount = count;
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

          const waveY = (!this.fixedWord && this.wave)
            ? cellH * 0.62 * swell * (0.3 + 0.7 * c.fill) * (0.55 + 0.45 * Math.min(1, e * 1.5))
            : 0;

          const px = (pad + x + 0.5) * cellW;
          const py = (pad + c.y + 0.5) * cellH + waveY + off;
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

  /* Two flowing ASCII ribbons behind the hero content.
     The glyph density follows two soft waves, with a quiet centre so the
     headline, lookup form, and controls stay easy to read. */
  class AsciiRibbons {
    constructor(canvas, stage, options = {}) {
      this.canvas = canvas;
      this.stage = stage;
      this.ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      this.reduced = Boolean(options.reduced);
      this.playing = false;
      this.raf = 0;
      this.lastFrame = 0;
      this.W = 0;
      this.H = 0;
      this.cols = 0;
      this.rows = 0;
      this.cellW = 7.2;
      this.cellH = 11.2;
      this.colU = null;
      this.colEnv = null;
      this.RAMP = ' .:-=+*#%@';
      this.COLORS = [
        'rgba(74, 97, 128, 0.30)',
        'rgba(92, 117, 150, 0.44)',
        'rgba(113, 139, 173, 0.58)',
        'rgba(140, 164, 197, 0.72)',
        'rgba(181, 203, 229, 0.84)',
        'rgba(226, 238, 252, 0.93)'
      ];
      if (!canvas || !stage || !this.ctx) return;

      this.fit();
      if (this.reduced) {
        this.draw(0);
        window.addEventListener('resize', debounce(() => {
          this.fit();
          this.draw(0);
        }, 160));
        return;
      }

      if ('IntersectionObserver' in window) {
        this.io = new IntersectionObserver((entries) => {
          this.setPlaying(entries[0].isIntersecting);
        }, { threshold: 0.01 });
        this.io.observe(stage);
      } else {
        this.setPlaying(true);
      }

      window.addEventListener('resize', debounce(() => {
        this.fit();
        if (this.playing) this.draw(performance.now());
      }, 120));
    }

    fit() {
      const rect = this.stage.getBoundingClientRect();
      this.W = Math.max(1, rect.width);
      this.H = Math.max(1, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.W * dpr);
      this.canvas.height = Math.round(this.H * dpr);
      const compact = this.W < 760;
      this.cellW = compact ? 5.6 : 7.2;
      this.cellH = compact ? 9.0 : 11.2;
      this.cols = Math.ceil(this.W / this.cellW) + 1;
      this.rows = Math.ceil(this.H / this.cellH) + 1;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.font = `500 ${Math.max(7, this.cellH * 0.94).toFixed(1)}px ${GLYPH_STACK}`;
      this.ctx.textBaseline = 'middle';
      this.ctx.textAlign = 'left';
      this.colU = new Float32Array(this.cols);
      this.colEnv = new Float32Array(this.cols);
      for (let c = 0; c < this.cols; c += 1) {
        const u = (c * this.cellW) / this.W;
        this.colU[c] = u;
        this.colEnv[c] = smoothstep(0, 0.16, u) * (1 - smoothstep(0.78, 0.99, u));
      }
    }

    draw(now) {
      if (!this.colU) return;
      const ctx = this.ctx;
      const W = this.W;
      const H = this.H;
      const cols = this.cols;
      const rows = this.rows;
      const cellW = this.cellW;
      const cellH = this.cellH;
      const RAMP = this.RAMP;
      const COLORS = this.COLORS;
      const t = this.reduced ? 0 : now / 1000;
      const compact = W < 760;
      const thickness = compact ? 17 : 28;
      ctx.clearRect(0, 0, W, H);

      for (let c = 0; c < cols; c += 1) {
        const env = this.colEnv[c];
        if (env <= 0.002) continue;
        const u = this.colU[c];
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

          // Quiet the centre so the headline and lookup form stay easy to read.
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

    loop(now) {
      if (!this.playing) return;
      this.raf = requestAnimationFrame((next) => this.loop(next));
      if (this.lastFrame && now - this.lastFrame < 31) return;
      this.lastFrame = now;
      this.draw(now);
    }

    setPlaying(next) {
      if (this.reduced) return;
      if (next === this.playing) return;
      this.playing = next;
      if (next) {
        this.lastFrame = 0;
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame((now) => this.loop(now));
      } else {
        cancelAnimationFrame(this.raf);
      }
    }
  }

  window.FlexAscii = {
    AsciiHeadline,
    AsciiRibbons,
    reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches
  };
})();
