/* =====================================================================
   TOOL UI :: shared helpers for 3DGoblinDev image tools
   - typable number box next to every slider (can go past the slider range: data-min / data-max)
   - collapsible <fieldset class="sect">
   - drag & drop / paste images
   ===================================================================== */
window.ToolUI = (() => {
  'use strict';
  const $ = id => document.getElementById(id);

  // ---------------------------------------------------------- sliders + number boxes
  function numVal(id) {
    const n = $(id + 'N'), r = $(id);
    let v = parseFloat(n ? n.value : r.value);
    if (isNaN(v)) v = +r.value;
    if (n) { if (n.min !== '') v = Math.max(+n.min, v); if (n.max !== '') v = Math.min(+n.max, v); }
    return v;
  }
  function addNumberBoxes(root = document) {
    root.querySelectorAll('input[type=range][id]:not([data-nonum])').forEach(r => {
      if ($(r.id + 'N')) return;
      const n = document.createElement('input');
      n.type = 'number'; n.className = 'num'; n.id = r.id + 'N'; n.step = 'any';
      n.min = r.dataset.min ?? r.min; n.max = r.dataset.max ?? r.max; n.value = r.value;
      n.setAttribute('aria-label', r.closest('.f')?.querySelector('.k')?.textContent || r.id);
      r.after(n);
      r.addEventListener('input', () => { n.value = r.value; });
      n.addEventListener('input', () => { if (n.value !== '' && !isNaN(+n.value)) r.value = n.value; });
      n.addEventListener('change', () => { n.value = numVal(r.id); });
      n.addEventListener('keydown', e => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const st = (+r.step || 1) * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
        n.value = +(numVal(r.id) + st).toFixed(4); n.value = numVal(r.id); r.value = n.value;
        n.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  }
  function setVal(id, v) { $(id).value = v; const n = $(id + 'N'); if (n) n.value = v; }

  // ---------------------------------------------------------- panels
  function collapsibles() {
    document.querySelectorAll('fieldset.sect > legend').forEach(l =>
      l.addEventListener('click', () => l.parentElement.classList.toggle('closed')));
  }

  // ---------------------------------------------------------- images in
  function loadImage(file) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); res(img); };   // ya decodificada: liberamos la memoria del blob
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('could not read that image')); };
      img.src = url;
    });
  }
  // Images copied from a web page come to the clipboard as a flat bitmap (no alpha, often a thumbnail),
  // but the clipboard also carries a bit of HTML with the original <img src>. We try to fetch that original
  // first (keeps transparency and full size); only if the site refuses (CORS) we fall back to the bitmap.
  async function fetchImageFile(url) {
    if (!/^(https?:|data:image\/)/i.test(url)) throw new Error('unsupported url');
    const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!r.ok) throw new Error('http ' + r.status);
    const blob = await r.blob();
    if (!blob.type.startsWith('image/')) throw new Error('not an image');
    let name = 'pasted.png';
    try { name = decodeURIComponent(new URL(url).pathname.split('/').pop()) || name; } catch (e) {}
    if (!/\.[a-z0-9]{3,4}$/i.test(name)) name += '.' + (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    return new File([blob], name, { type: blob.type });
  }
  const imgSrcs = html => [...(html || '').matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)].map(m => m[1].replace(/&amp;/g, '&'));
  async function preferOriginals(urls, files, onFile, onFlat) {
    const got = [];
    for (const u of urls) { try { got.push(await fetchImageFile(u)); } catch (e) { /* CORS or offline: use the bitmap */ } }
    if (got.length) { got.forEach(onFile); return; }
    files.forEach(onFile);
    if (files.length && onFlat) onFlat();
  }

  function watchImages(onFile, opts = {}) {
    let depth = 0; const drop = $('drop');
    window.addEventListener('dragenter', e => { e.preventDefault(); depth++; if (drop) drop.style.display = 'flex'; });
    window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; if (drop) drop.style.display = 'none'; } });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => {
      e.preventDefault(); depth = 0; if (drop) drop.style.display = 'none';
      const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
      if (files.length) { files.forEach(onFile); return; }
      // an image dragged straight from another browser tab arrives as a link, not a file
      const urls = imgSrcs(e.dataTransfer.getData('text/html'));
      const uri = (e.dataTransfer.getData('text/uri-list') || '').split('\n').find(l => l && !l.startsWith('#'));
      if (!urls.length && uri) urls.push(uri.trim());
      if (urls.length) preferOriginals(urls, [], onFile, null);
    });
    window.addEventListener('paste', e => {
      // ignore pastes into text fields (e.g. the character set box)
      if (e.target.closest && e.target.closest('input, textarea')) return;
      const cd = e.clipboardData; if (!cd) return;
      // read everything now: clipboard data is gone once this handler returns
      const files = [...cd.items].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
      const urls = imgSrcs(cd.getData('text/html'));
      if (!files.length && !urls.length) return;
      e.preventDefault();
      preferOriginals(urls, files, onFile, opts.onFlatPaste);
    });
  }
  // the site's frog as demo image; a file:// page can't read other files' pixels, so test for a tainted canvas
  function demoImage(src, fallback, cb) {
    const img = new Image();
    img.onload = () => {
      try {
        const t = document.createElement('canvas'); t.width = t.height = 1;
        const c = t.getContext('2d'); c.drawImage(img, 0, 0, 1, 1); c.getImageData(0, 0, 1, 1);
        cb(img);
      } catch (e) { cb(fallback()); }
    };
    img.onerror = () => cb(fallback());
    img.src = src;
  }

  // ---------------------------------------------------------- out
  function status(msg, err) {
    const s = $('status'); if (!s) return;
    s.querySelector('.msg').textContent = msg;
    s.classList.toggle('err', !!err);
  }
  function download(blob, name) {
    if (!blob) { status('could not create the file (image too big for the browser?)', true); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // copy a canvas to the clipboard as PNG. getCanvas() runs right away (inside the click / key press),
  // the PNG is encoded while the clipboard waits for it
  async function copyImage(getCanvas) {
    if (!navigator.clipboard || !navigator.clipboard.write || !window.ClipboardItem) { status("this browser can't copy images: use save png", true); return; }
    let c;
    try { c = getCanvas(); } catch (e) { status('nothing to copy yet', true); return; }
    if (!c || !c.width) { status('nothing to copy yet', true); return; }
    try {
      const blob = new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('image too big for the clipboard')), 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      status(`copied ${c.width}×${c.height}px png to the clipboard`);
    } catch (e) { status('could not copy: ' + e.message, true); }
  }
  // Ctrl/Cmd+C copies the result, unless you are typing or have text selected
  function copyShortcut(fn) {
    document.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'c' || e.shiftKey || e.altKey) return;
      if (e.target.closest('input, textarea, select, [contenteditable]')) return;
      const sel = window.getSelection(); if (sel && String(sel).trim()) return;
      e.preventDefault(); fn();
    });
  }

  collapsibles();
  addNumberBoxes();

  return { numVal, setVal, addNumberBoxes, loadImage, watchImages, demoImage, status, download, copyImage, copyShortcut };
})();
