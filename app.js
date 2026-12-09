(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const state = {
    paper: 'ruled',
    ink: '#172f78',
    pageSize: 'a4',
    fontSize: 48,
    lineSpacing: 1.55,
    letterSpacing: 0,
    naturalVariation: true,
    pageCanvases: [],
    currentPage: 0,
    glyphs: {},
    atlas: null,
    tintCache: {},
    renderTimer: null
  };

  const A4 = { width: 1240, height: 1754, label: 'A4' };
  const LETTER = { width: 1275, height: 1650, label: 'US Letter' };
  const MARGIN_X = 112;
  const MARGIN_TOP = 108;
  const MARGIN_BOTTOM = 105;
  const GLYPH_BASE_SIZE = 48;

  function setStatus(message, isError = false) {
    const node = $('statusMessage');
    node.textContent = message;
    node.style.color = isError ? '#a24b43' : '';
  }

  async function loadGlyphs() {
    const profile = $('handwritingProfile').value;
    const data = profile === 'tashi' ? window.TASHI_HANDWRITING_DATA : window.KESHAV_HANDWRITING_DATA;
    const profileName = profile === 'tashi' ? "Tashi's" : "Keshav's";
    if (!data || !data.glyphs || !data.atlasDataUrl) {
      throw new Error(profileName + ' handwriting data is missing. Refresh the page and try again.');
    }
    const encodedAtlas = data.atlasDataUrl.split(',')[1] || '';
    if (!encodedAtlas || encodedAtlas.length % 4 !== 0) {
      throw new Error(profileName + ' handwriting atlas is incomplete. Refresh the page to reload it.');
    }
    const atlasImage = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load " + profileName + " handwriting atlas. The image data may be damaged."));
      img.src = data.atlasDataUrl;
    });
    const rawGlyphs = data.glyphs;
    state.glyphs = Object.fromEntries(Object.entries(rawGlyphs).map(([character, glyph]) => [
      character,
      Array.isArray(glyph)
        ? { x: glyph[0], y: glyph[1], w: glyph[2], h: glyph[3], baseline: glyph[4], group: ['upper', 'lower', 'digits'][glyph[5]] }
        : glyph
    ]));
    state.atlas = atlasImage;
  }

  function pageDimensions() {
    return state.pageSize === 'letter' ? LETTER : A4;
  }

  function glyphFor(character) {
    return state.glyphs[character] || state.glyphs[character.toLowerCase()] || null;
  }

  function glyphAdvance(character, scale) {
    if (character === ' ') return state.fontSize * 0.42;
    if (character === '\t') return state.fontSize * 1.55;
    const glyph = glyphFor(character);
    if (!glyph) return state.fontSize * (/[.,:;!'"`]/.test(character) ? 0.28 : 0.52);
    return Math.max(glyph.w * scale * 0.98, state.fontSize * 0.20) + state.letterSpacing;
  }

  function measureWord(word, scale) {
    let width = 0;
    for (const character of word) width += glyphAdvance(character, scale);
    return width;
  }

  function makePageCanvas() {
    const { width, height } = pageDimensions();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function drawPaper(canvas) {
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    ctx.fillStyle = '#fffefa';
    ctx.fillRect(0, 0, width, height);
    if (state.paper === 'ruled') {
      const lineHeight = state.fontSize * state.lineSpacing;
      const firstBaseline = MARGIN_TOP + state.fontSize * 0.9;
      ctx.strokeStyle = 'rgba(103, 145, 181, 0.23)';
      ctx.lineWidth = 1.2;
      for (let y = firstBaseline; y < height - 40; y += lineHeight) {
        ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(width - 48, y); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(190, 98, 89, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(MARGIN_X - 27, 42); ctx.lineTo(MARGIN_X - 27, height - 42); ctx.stroke();
    } else if (state.paper === 'grid') {
      const grid = 28;
      ctx.strokeStyle = 'rgba(103, 145, 181, 0.16)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
      for (let y = 0; y < height; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
    }
  }

  function seededJitter(seed) {
    // A tiny deterministic variation keeps the same text stable while re-rendering.
    let value = seed >>> 0;
    return () => {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }


  function tintedGlyph(glyph) {
    const key = `${state.ink}:${glyph.x}:${glyph.y}:${glyph.w}:${glyph.h}`;
    if (state.tintCache[key]) return state.tintCache[key];
    const canvas = document.createElement('canvas');
    canvas.width = glyph.w;
    canvas.height = glyph.h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(state.atlas, glyph.x, glyph.y, glyph.w, glyph.h, 0, 0, glyph.w, glyph.h);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = state.ink;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    state.tintCache[key] = canvas;
    return canvas;
  }

  // The original crop metadata placed several ordinary lowercase letters at
  // inconsistent heights. Align normal letters to the writing line, while
  // preserving the measured descenders for g, j, p, q, y and f.
  function baselineOffset(glyph, character) {
    const descenders = new Set(['f', 'g', 'j', 'p', 'q', 'y']);
    if (glyph.group === 'lower' && descenders.has(character)) return glyph.baseline;
    return glyph.h;
  }

  function drawCharacter(ctx, character, x, baselineY, scale, random) {
    if (character === ' ') return x + glyphAdvance(character, scale);
    if (character === '\t') return x + glyphAdvance(character, scale);
    const glyph = glyphFor(character);

    if (!glyph) {
      // Handwritten punctuation is not all represented in the uploaded sheets;
      // use a restrained italic fallback for unsupported marks only.
      ctx.save();
      ctx.fillStyle = state.ink;
      ctx.font = `italic ${Math.max(16, state.fontSize * 0.66)}px "Comic Sans MS", "Segoe Print", cursive`;
      ctx.textBaseline = 'alphabetic';
      const fallbackWidth = ctx.measureText(character).width;
      const yJitter = state.naturalVariation ? (random() - 0.5) * 2.2 : 0;
      ctx.fillText(character, x, baselineY + yJitter);
      ctx.restore();
      return x + Math.max(fallbackWidth * 0.92, state.fontSize * 0.2) + state.letterSpacing;
    }

    const jitterAngle = state.naturalVariation ? (random() - 0.5) * 0.045 : 0;
    const jitterScale = state.naturalVariation ? 0.94 + random() * 0.12 : 1;
    const yJitter = state.naturalVariation ? (random() - 0.5) * 3.0 : 0;
    const drawScale = scale * jitterScale;
    const destW = glyph.w * drawScale;
    const destH = glyph.h * drawScale;
    ctx.save();
    ctx.translate(x + destW / 2, baselineY + yJitter);
    ctx.rotate(jitterAngle);
    ctx.drawImage(
      tintedGlyph(glyph),
      0, 0, glyph.w, glyph.h,
      -destW / 2, -baselineOffset(glyph, character) * drawScale, destW, destH
    );
    ctx.restore();

    return x + Math.max(destW * 0.98, state.fontSize * 0.20) + state.letterSpacing;
  }

  function renderDocumentWithLines(text) {
    const dims = pageDimensions();
    const scale = state.fontSize / GLYPH_BASE_SIZE;
    const lineHeight = state.fontSize * state.lineSpacing;
    const usableWidth = dims.width - MARGIN_X * 2;
    const usableBottom = dims.height - MARGIN_BOTTOM;
    const pages = [];
    let canvas = makePageCanvas();
    let ctx = canvas.getContext('2d');
    drawPaper(canvas);
    let baseline = MARGIN_TOP + state.fontSize * 0.9;
    let x = MARGIN_X;
    const random = seededJitter(20261208);

    const pushPage = () => {
      pages.push(canvas);
      canvas = makePageCanvas();
      ctx = canvas.getContext('2d');
      drawPaper(canvas);
      baseline = MARGIN_TOP + state.fontSize * 0.9;
      x = MARGIN_X;
    };
    const newLine = () => {
      baseline += lineHeight;
      x = MARGIN_X;
      if (baseline > usableBottom) pushPage();
    };

    const paragraphs = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    for (let p = 0; p < paragraphs.length; p++) {
      const paragraph = paragraphs[p];
      if (!paragraph.trim()) {
        if (p < paragraphs.length - 1) newLine();
        continue;
      }
      const words = paragraph.trim().split(/\s+/);
      for (let w = 0; w < words.length; w++) {
        const word = words[w];
        const wordWidth = measureWord(word, scale);
        const spaceWidth = x === MARGIN_X ? 0 : glyphAdvance(' ', scale);
        if (x + spaceWidth + wordWidth > MARGIN_X + usableWidth && x > MARGIN_X) newLine();
        else x += spaceWidth;
        for (const char of word) x = drawCharacter(ctx, char, x, baseline, scale, random);
      }
      if (p < paragraphs.length - 1) newLine();
    }
    pages.push(canvas);
    return pages;
  }

  function render() {
    const text = $('sourceText').value;
    $('charCount').textContent = `${text.length} characters`;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    $('wordCount').textContent = `${words} words`;
    const stage = $('paperStage');
    const canvas = $('previewCanvas');
    if (!text.trim()) {
      state.pageCanvases = [];
      canvas.hidden = true;
      $('emptyState').hidden = false;
      $('pageCounter').textContent = 'Page 0 of 0';
      $('prevPage').disabled = true;
      $('nextPage').disabled = true;
      $('pageDetails').textContent = 'No text yet';
      return;
    }
    $('emptyState').hidden = true;
    canvas.hidden = false;
    state.pageCanvases = renderDocumentWithLines(text);
    state.currentPage = Math.min(state.currentPage, state.pageCanvases.length - 1);
    const current = state.pageCanvases[state.currentPage];
    canvas.width = current.width;
    canvas.height = current.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(current, 0, 0);
    $('pageCounter').textContent = `Page ${state.currentPage + 1} of ${state.pageCanvases.length}`;
    $('prevPage').disabled = state.currentPage === 0;
    $('nextPage').disabled = state.currentPage >= state.pageCanvases.length - 1;
    $('pageDetails').textContent = `${pageDimensions().label} · ${state.paper[0].toUpperCase()}${state.paper.slice(1)} paper`;
  }

  function scheduleRender() {
    clearTimeout(state.renderTimer);
    state.renderTimer = setTimeout(render, 80);
  }

  function downloadCurrentPage() {
    if (!state.pageCanvases.length) return setStatus('Add some text before exporting.', true);
    const canvas = state.pageCanvases[state.currentPage];
    const link = document.createElement('a');
    link.download = `keshav-handwriting-page-${state.currentPage + 1}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setStatus('PNG page downloaded.');
  }

  function printAllPages() {
    if (!state.pageCanvases.length) return setStatus('Add some text before exporting.', true);
    const printWindow = window.open('', '_blank');
    if (!printWindow) return setStatus('Your browser blocked the print window. Allow pop-ups and try again.', true);
    const images = state.pageCanvases.map((canvas) => `<img src="${canvas.toDataURL('image/png')}" alt="Handwritten page">`).join('');
    printWindow.document.open();
    printWindow.document.write(`<!doctype html><html><head><title>Keshav Handwriting</title><style>@page{size:${state.pageSize === 'a4' ? 'A4' : 'letter'};margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}img{display:block;width:100%;height:auto;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}@media screen{body{background:#ddd;padding:20px}img{max-width:850px;margin:0 auto 20px;box-shadow:0 2px 12px #0003}}</style></head><body>${images}<script>window.onload=()=>setTimeout(()=>window.print(),350)<\/script></body></html>`);
    printWindow.document.close();
    setStatus('Print view opened. Choose “Save as PDF” in the destination menu.');
  }

  function bindControls() {
    $('sourceText').addEventListener('input', scheduleRender);
    $('handwritingProfile').addEventListener('change', async () => {
      try {
        await loadGlyphs();
        state.tintCache = {};
        state.currentPage = 0;
        render();
        setStatus($('handwritingProfile').value === 'tashi'
          ? "Tashi's handwriting selected."
          : "Your handwriting selected.");
      } catch (error) {
        setStatus(error.message || 'Could not switch handwriting.', true);
      }
    });
    $('fontSize').addEventListener('input', (event) => {
      state.fontSize = Number(event.target.value);
      $('fontSizeValue').textContent = `${state.fontSize} px`;
      scheduleRender();
    });
    $('lineSpacing').addEventListener('input', (event) => {
      state.lineSpacing = Number(event.target.value);
      $('lineSpacingValue').textContent = `${state.lineSpacing.toFixed(2)}×`;
      scheduleRender();
    });
    $('letterSpacing').addEventListener('input', (event) => {
      state.letterSpacing = Number(event.target.value);
      $('letterSpacingValue').textContent = `${state.letterSpacing} px`;
      scheduleRender();
    });
    $('naturalVariation').addEventListener('change', (event) => {
      state.naturalVariation = event.target.checked;
      scheduleRender();
    });
    $('pageSize').addEventListener('change', (event) => {
      state.pageSize = event.target.value;
      scheduleRender();
    });
    document.querySelectorAll('[data-paper]').forEach((button) => {
      button.addEventListener('click', () => {
        state.paper = button.dataset.paper;
        document.querySelectorAll('[data-paper]').forEach((other) => {
          const active = other === button;
          other.classList.toggle('active', active);
          other.setAttribute('aria-pressed', String(active));
        });
        scheduleRender();
      });
    });
    document.querySelectorAll('[data-ink]').forEach((button) => {
      button.addEventListener('click', () => {
        state.ink = button.dataset.ink;
        document.querySelectorAll('[data-ink]').forEach((other) => other.classList.toggle('active', other === button));
        scheduleRender();
      });
    });
    $('prevPage').addEventListener('click', () => { state.currentPage = Math.max(0, state.currentPage - 1); render(); });
    $('nextPage').addEventListener('click', () => { state.currentPage = Math.min(state.pageCanvases.length - 1, state.currentPage + 1); render(); });
    $('downloadPng').addEventListener('click', downloadCurrentPage);
    $('downloadPdf').addEventListener('click', printAllPages);
  }

  async function init() {
    bindControls();
    try {
      await loadGlyphs();
      render();
    } catch (error) {
      setStatus(error.message || 'The handwriting samples could not be loaded.', true);
      console.error(error);
    }
  }

  init();
})();
