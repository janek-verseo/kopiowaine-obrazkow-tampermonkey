// ==UserScript==
// @name         🖼️ Image Picker Pro
// @namespace    http://tampermonkey.net/
// @version      1.0.0
// @description  Tryb wybierania zdjęć — CTRL+Y aktywuje, klikaj na zdjęcia, zbieraj linki, kopiuj/pobieraj masowo
// @author       Jan Zagórski
// @match        *://*/*
// @grant        GM_download
// @grant        GM_setClipboard
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ─── STATE ───────────────────────────────────────────────────────────────────
  let pickerActive = false;
  let collectedImages = []; // { src, thumb, filename }
  let panel = null;
  let overlay = null;
  let isDragging = false;
  let dragOffsetX = 0, dragOffsetY = 0;
  let highlightedEl = null;

  // ─── STYLES ──────────────────────────────────────────────────────────────────
  GM_addStyle(`
    /* ── Highlight overlay for hovered images ── */
    .imgpicker-hover-highlight {
      outline: 3px solid #FF0053 !important;
      outline-offset: 2px !important;
      cursor: crosshair !important;
      transition: outline 0.1s ease !important;
    }

    /* ── Floating panel ── */
    #imgpicker-panel {
      position: fixed;
      top: 60px;
      right: 20px;
      width: 380px;
      max-height: 80vh;
      background: #0f0f13;
      border: 1px solid #2a2a35;
      border-radius: 14px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,0,83,0.15);
      font-family: 'JetBrains Mono', 'Fira Code', monospace;
      font-size: 12px;
      color: #e0e0e0;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      user-select: none;
    }

    /* ── Header ── */
    #imgpicker-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px 10px;
      background: linear-gradient(135deg, #1a1a24 0%, #12121a 100%);
      border-bottom: 1px solid #222230;
      cursor: grab;
      gap: 8px;
      flex-shrink: 0;
    }
    #imgpicker-header:active { cursor: grabbing; }

    #imgpicker-title {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: #FF0053;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    #imgpicker-title::before {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #FF0053;
      box-shadow: 0 0 8px #FF0053;
      animation: imgpicker-pulse 1.5s ease-in-out infinite;
    }

    @keyframes imgpicker-pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.5; transform: scale(0.8); }
    }

    #imgpicker-count {
      font-size: 10px;
      color: #888;
      margin-left: auto;
    }
    #imgpicker-count span {
      color: #FF0053;
      font-weight: 700;
    }

    #imgpicker-close {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid #333;
      background: #1e1e28;
      color: #888;
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.15s;
      line-height: 1;
    }
    #imgpicker-close:hover { background: #FF0053; color: #fff; border-color: #FF0053; }

    /* ── Status bar ── */
    #imgpicker-status {
      padding: 6px 16px;
      font-size: 10px;
      color: #556;
      background: #0c0c12;
      border-bottom: 1px solid #1a1a24;
      flex-shrink: 0;
      letter-spacing: 0.05em;
    }
    #imgpicker-status.active { color: #4CAF50; }
    #imgpicker-status.inactive { color: #FF0053; }

    /* ── Image list ── */
    #imgpicker-list {
      flex: 1;
      overflow-y: auto;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-height: 40px;
    }
    #imgpicker-list::-webkit-scrollbar { width: 4px; }
    #imgpicker-list::-webkit-scrollbar-track { background: #0f0f13; }
    #imgpicker-list::-webkit-scrollbar-thumb { background: #2a2a40; border-radius: 2px; }

    #imgpicker-empty {
      padding: 20px;
      text-align: center;
      color: #333;
      font-size: 11px;
      line-height: 1.6;
    }
    #imgpicker-empty span {
      display: block;
      font-size: 28px;
      margin-bottom: 8px;
      opacity: 0.4;
    }

    /* ── Image row ── */
    .imgpicker-row {
      display: grid;
      grid-template-columns: 44px 1fr auto;
      align-items: center;
      gap: 8px;
      background: #141420;
      border: 1px solid #1e1e2e;
      border-radius: 8px;
      padding: 6px 8px;
      transition: border-color 0.15s;
      animation: imgpicker-rowIn 0.2s ease;
    }
    .imgpicker-row:hover { border-color: #2a2a50; }

    @keyframes imgpicker-rowIn {
      from { opacity: 0; transform: translateX(10px); }
      to   { opacity: 1; transform: translateX(0); }
    }

    .imgpicker-thumb {
      width: 44px;
      height: 44px;
      object-fit: cover;
      border-radius: 5px;
      background: #1e1e2e;
      border: 1px solid #2a2a3a;
      cursor: pointer;
      flex-shrink: 0;
    }
    .imgpicker-thumb:hover { opacity: 0.8; }

    .imgpicker-info {
      overflow: hidden;
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .imgpicker-link {
      font-size: 10px;
      color: #7090ff;
      text-decoration: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      display: block;
      cursor: pointer;
    }
    .imgpicker-link:hover { color: #FF0053; text-decoration: underline; }

    .imgpicker-filename {
      font-size: 9px;
      color: #444;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .imgpicker-actions {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .imgpicker-btn-sm {
      padding: 3px 7px;
      border-radius: 4px;
      border: 1px solid #2a2a3a;
      background: #1a1a28;
      color: #aaa;
      font-size: 9px;
      cursor: pointer;
      font-family: inherit;
      white-space: nowrap;
      transition: all 0.12s;
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .imgpicker-btn-sm:hover { background: #22223a; color: #fff; border-color: #444; }
    .imgpicker-btn-sm.copy:hover { border-color: #285EEE; color: #7090ff; }
    .imgpicker-btn-sm.dl:hover { border-color: #4CAF50; color: #4CAF50; }
    .imgpicker-btn-sm.del:hover { border-color: #FF0053; color: #FF0053; }

    /* ── Footer buttons ── */
    #imgpicker-footer {
      padding: 10px 12px;
      background: #0c0c12;
      border-top: 1px solid #1a1a24;
      display: flex;
      gap: 6px;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    .imgpicker-btn {
      flex: 1;
      padding: 7px 10px;
      border-radius: 7px;
      border: 1px solid #2a2a3a;
      background: #141420;
      color: #ccc;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      cursor: pointer;
      font-family: inherit;
      transition: all 0.15s;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      white-space: nowrap;
    }
    .imgpicker-btn:hover { background: #1e1e2e; color: #fff; }
    .imgpicker-btn.primary {
      background: linear-gradient(135deg, #FF0053 0%, #cc0040 100%);
      border-color: #FF0053;
      color: #fff;
    }
    .imgpicker-btn.primary:hover { background: linear-gradient(135deg, #ff2266 0%, #FF0053 100%); }
    .imgpicker-btn.success {
      border-color: #285EEE44;
      color: #7090ff;
    }
    .imgpicker-btn.success:hover { background: #1a2040; border-color: #285EEE; }
    .imgpicker-btn.danger {
      border-color: #44001a;
      color: #ff4466;
    }
    .imgpicker-btn.danger:hover { background: #200010; border-color: #FF0053; }

    /* ── Toast ── */
    #imgpicker-toast {
      position: fixed;
      bottom: 30px;
      left: 50%;
      transform: translateX(-50%) translateY(20px);
      background: #1a1a28;
      border: 1px solid #285EEE44;
      color: #7090ff;
      padding: 8px 18px;
      border-radius: 8px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      z-index: 2147483648;
      opacity: 0;
      pointer-events: none;
      transition: all 0.25s;
      box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    }
    #imgpicker-toast.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    /* ── Picker mode cursor ── */
    body.imgpicker-mode * {
      cursor: crosshair !important;
    }
  `);

  // ─── HELPERS ─────────────────────────────────────────────────────────────────

  function toast(msg, color = '#7090ff') {
    let el = document.getElementById('imgpicker-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'imgpicker-toast';
      document.body.appendChild(el);
    }
    el.style.color = color;
    el.style.borderColor = color + '44';
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function getFilename(src) {
    try {
      const url = new URL(src, location.href);
      const parts = url.pathname.split('/');
      const last = parts[parts.length - 1];
      return last ? decodeURIComponent(last) : 'image.jpg';
    } catch {
      return 'image.jpg';
    }
  }

  function resolveAbsolute(src) {
    try {
      return new URL(src, location.href).href;
    } catch {
      return src;
    }
  }

  function getBestSrc(el) {
    // Try to get the highest quality src
    const candidates = [];

    // srcset — pick largest
    if (el.srcset) {
      const parts = el.srcset.split(',').map(s => s.trim().split(/\s+/));
      parts.forEach(([url, descriptor]) => {
        if (url) {
          const w = descriptor ? parseInt(descriptor) : 0;
          candidates.push({ url, w });
        }
      });
      if (candidates.length) {
        candidates.sort((a, b) => b.w - a.w);
        return resolveAbsolute(candidates[0].url);
      }
    }

    // data-src (lazy loading)
    const dataSrc = el.getAttribute('data-src') || el.getAttribute('data-lazy-src')
      || el.getAttribute('data-original') || el.getAttribute('data-full-src');
    if (dataSrc) return resolveAbsolute(dataSrc);

    // Regular src
    if (el.src && !el.src.startsWith('data:')) return resolveAbsolute(el.src);

    // CSS background
    const bg = getComputedStyle(el).backgroundImage;
    if (bg && bg !== 'none') {
      const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
      if (m) return resolveAbsolute(m[1]);
    }

    return null;
  }

  function findImageEl(target) {
    // Walk up the DOM to find an img or element with background
    let el = target;
    for (let i = 0; i < 6 && el && el !== document.body; i++) {
      if (el.tagName === 'IMG') return el;

      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg !== 'none' && bg.includes('url(')) return el;

      // Check children for img tags
      const img = el.querySelector('img');
      if (img) return img;

      el = el.parentElement;
    }
    return null;
  }

  // ─── PANEL BUILD ─────────────────────────────────────────────────────────────

  function buildPanel() {
    if (panel) return;

    panel = document.createElement('div');
    panel.id = 'imgpicker-panel';
    panel.innerHTML = `
      <div id="imgpicker-header">
        <div id="imgpicker-title">Image Picker</div>
        <div id="imgpicker-count">Zebrane: <span>0</span></div>
        <div id="imgpicker-close" title="Zamknij (CTRL+Y)">✕</div>
      </div>
      <div id="imgpicker-status" class="active">● Tryb aktywny — klikaj na zdjęcia</div>
      <div id="imgpicker-list">
        <div id="imgpicker-empty">
          <span>🖼️</span>
          Kliknij na dowolne zdjęcie<br>aby dodać je do listy
        </div>
      </div>
      <div id="imgpicker-footer">
        <button class="imgpicker-btn success" id="imgpicker-copy-all">📋 Kopiuj linki</button>
        <button class="imgpicker-btn primary" id="imgpicker-dl-all">⬇ Pobierz wszystkie</button>
        <button class="imgpicker-btn danger" id="imgpicker-clear">🗑 Wyczyść</button>
      </div>
    `;
    document.body.appendChild(panel);

    // Close button
    panel.querySelector('#imgpicker-close').addEventListener('click', deactivate);

    // Footer buttons
    panel.querySelector('#imgpicker-copy-all').addEventListener('click', copyAllLinks);
    panel.querySelector('#imgpicker-dl-all').addEventListener('click', downloadAll);
    panel.querySelector('#imgpicker-clear').addEventListener('click', clearAll);

    // Drag to move
    const header = panel.querySelector('#imgpicker-header');
    header.addEventListener('mousedown', startDrag);
  }

  function updatePanel() {
    if (!panel) return;

    const list = panel.querySelector('#imgpicker-list');
    const countEl = panel.querySelector('#imgpicker-count span');
    countEl.textContent = collectedImages.length;

    list.innerHTML = '';

    if (collectedImages.length === 0) {
      list.innerHTML = `<div id="imgpicker-empty"><span>🖼️</span>Kliknij na dowolne zdjęcie<br>aby dodać je do listy</div>`;
      return;
    }

    collectedImages.forEach((img, idx) => {
      const row = document.createElement('div');
      row.className = 'imgpicker-row';
      row.innerHTML = `
        <img class="imgpicker-thumb" src="${img.src}" alt="" title="Otwórz w nowej karcie" loading="lazy">
        <div class="imgpicker-info">
          <a class="imgpicker-link" href="${img.src}" target="_blank" rel="noopener" title="${img.src}">${img.src}</a>
          <span class="imgpicker-filename">${img.filename}</span>
        </div>
        <div class="imgpicker-actions">
          <button class="imgpicker-btn-sm copy" data-idx="${idx}" title="Skopiuj link">📋</button>
          <button class="imgpicker-btn-sm dl" data-idx="${idx}" title="Pobierz">⬇</button>
          <button class="imgpicker-btn-sm del" data-idx="${idx}" title="Usuń">✕</button>
        </div>
      `;

      // Thumb click → open in new tab
      row.querySelector('.imgpicker-thumb').addEventListener('click', () => {
        window.open(img.src, '_blank');
      });

      // Copy single
      row.querySelector('.imgpicker-btn-sm.copy').addEventListener('click', (e) => {
        const i = parseInt(e.currentTarget.dataset.idx);
        GM_setClipboard(collectedImages[i].src);
        toast('✓ Link skopiowany', '#4CAF50');
      });

      // Download single
      row.querySelector('.imgpicker-btn-sm.dl').addEventListener('click', (e) => {
        const i = parseInt(e.currentTarget.dataset.idx);
        downloadSingle(collectedImages[i]);
      });

      // Delete single
      row.querySelector('.imgpicker-btn-sm.del').addEventListener('click', (e) => {
        const i = parseInt(e.currentTarget.dataset.idx);
        collectedImages.splice(i, 1);
        updatePanel();
      });

      list.appendChild(row);
    });
  }

  // ─── DRAG PANEL ──────────────────────────────────────────────────────────────

  function startDrag(e) {
    if (e.target.id === 'imgpicker-close') return;
    isDragging = true;
    const rect = panel.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    document.addEventListener('mousemove', onDrag);
    document.addEventListener('mouseup', stopDrag);
  }

  function onDrag(e) {
    if (!isDragging) return;
    const x = e.clientX - dragOffsetX;
    const y = e.clientY - dragOffsetY;
    const maxX = window.innerWidth - panel.offsetWidth;
    const maxY = window.innerHeight - panel.offsetHeight;
    panel.style.right = 'auto';
    panel.style.left = Math.max(0, Math.min(x, maxX)) + 'px';
    panel.style.top = Math.max(0, Math.min(y, maxY)) + 'px';
  }

  function stopDrag() {
    isDragging = false;
    document.removeEventListener('mousemove', onDrag);
    document.removeEventListener('mouseup', stopDrag);
  }

  // ─── IMAGE PICKING ────────────────────────────────────────────────────────────

  function handleImageClick(e) {
    if (!pickerActive) return;
    if (panel && panel.contains(e.target)) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const imgEl = findImageEl(e.target);
    if (!imgEl) {
      toast('⚠ Nie znaleziono zdjęcia', '#FF8C00');
      return;
    }

    const src = getBestSrc(imgEl);
    if (!src) {
      toast('⚠ Nie udało się pobrać URL', '#FF8C00');
      return;
    }

    // Deduplicate
    if (collectedImages.some(i => i.src === src)) {
      toast('⚠ To zdjęcie już jest na liście', '#FF8C00');
      return;
    }

    collectedImages.push({
      src,
      filename: getFilename(src)
    });

    updatePanel();
    toast(`✓ Dodano zdjęcie #${collectedImages.length}`, '#4CAF50');
  }

  function handleMouseOver(e) {
    if (!pickerActive) return;
    if (panel && panel.contains(e.target)) return;

    const imgEl = findImageEl(e.target);

    if (highlightedEl && highlightedEl !== imgEl) {
      highlightedEl.classList.remove('imgpicker-hover-highlight');
      highlightedEl = null;
    }

    if (imgEl) {
      imgEl.classList.add('imgpicker-hover-highlight');
      highlightedEl = imgEl;
    }
  }

  function handleMouseOut(e) {
    if (!pickerActive) return;
    const imgEl = findImageEl(e.target);
    if (imgEl) {
      imgEl.classList.remove('imgpicker-hover-highlight');
      if (highlightedEl === imgEl) highlightedEl = null;
    }
  }

  // ─── DOWNLOAD ────────────────────────────────────────────────────────────────

  function downloadSingle(img) {
    try {
      GM_download({
        url: img.src,
        name: img.filename,
        onerror: (err) => {
          // Fallback: open in new tab
          window.open(img.src, '_blank');
          toast('↗ Otwarto w nowej karcie (CORS)', '#FF8C00');
        }
      });
      toast(`⬇ Pobieranie: ${img.filename}`, '#4CAF50');
    } catch (e) {
      window.open(img.src, '_blank');
      toast('↗ Otwarto w nowej karcie', '#7090ff');
    }
  }

  function downloadAll() {
    if (collectedImages.length === 0) {
      toast('⚠ Brak zdjęć do pobrania', '#FF8C00');
      return;
    }

    let i = 0;
    const step = () => {
      if (i >= collectedImages.length) {
        toast(`✓ Pobieranie ${collectedImages.length} plików`, '#4CAF50');
        return;
      }
      downloadSingle(collectedImages[i]);
      i++;
      setTimeout(step, 300); // delay to avoid triggering browser download limit
    };
    step();
  }

  // ─── COPY ALL ────────────────────────────────────────────────────────────────

  function copyAllLinks() {
    if (collectedImages.length === 0) {
      toast('⚠ Brak linków do skopiowania', '#FF8C00');
      return;
    }
    const text = collectedImages.map(i => i.src).join('\n');
    GM_setClipboard(text);
    toast(`✓ Skopiowano ${collectedImages.length} linków`, '#4CAF50');
  }

  function clearAll() {
    collectedImages = [];
    updatePanel();
    toast('🗑 Lista wyczyszczona', '#FF8C00');
  }

  // ─── ACTIVATE / DEACTIVATE ───────────────────────────────────────────────────

  function activate() {
    if (pickerActive) return;
    pickerActive = true;

    buildPanel();
    updatePanel();
    panel.style.display = 'flex';

    document.body.classList.add('imgpicker-mode');
    document.addEventListener('click', handleImageClick, true);
    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);

    const status = panel.querySelector('#imgpicker-status');
    status.textContent = '● Tryb aktywny — klikaj na zdjęcia';
    status.className = 'active';
    status.style.color = '#4CAF50';

    toast('🖼 Image Picker aktywny (CTRL+Y wyłącza)', '#4CAF50');
  }

  function deactivate() {
    if (!pickerActive && !(panel && panel.style.display !== 'none')) return;
    pickerActive = false;

    document.body.classList.remove('imgpicker-mode');
    document.removeEventListener('click', handleImageClick, true);
    document.removeEventListener('mouseover', handleMouseOver, true);
    document.removeEventListener('mouseout', handleMouseOut, true);

    if (highlightedEl) {
      highlightedEl.classList.remove('imgpicker-hover-highlight');
      highlightedEl = null;
    }

    if (panel) {
      const status = panel.querySelector('#imgpicker-status');
      status.textContent = '○ Tryb nieaktywny — CTRL+Y aby włączyć';
      status.style.color = '#FF0053';
      panel.style.display = 'none';
    }

    toast('⏹ Image Picker wyłączony', '#FF0053');
  }

  function toggle() {
    if (pickerActive) {
      deactivate();
    } else {
      activate();
    }
  }

  // ─── KEYBOARD SHORTCUT ───────────────────────────────────────────────────────

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'y') {
      e.preventDefault();
      toggle();
    }
    // ESC also deactivates
    if (e.key === 'Escape' && pickerActive) {
      deactivate();
    }
  });

})();
