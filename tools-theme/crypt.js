/* =====================================================================
   CRYPT :: shared UI helpers for 3DGoblinDev image tools
   - typable number box next to every slider (can go past the slider range: data-min / data-max)
   - collapsible <fieldset class="sect">
   - drag & drop / paste images
   - dithered synth-goth sky in the header (<canvas id="sky">)
   ===================================================================== */
window.Crypt = (() => {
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
  function watchImages(onFile) {
    let depth = 0; const drop = $('drop');
    window.addEventListener('dragenter', e => { e.preventDefault(); depth++; if (drop) drop.style.display = 'flex'; });
    window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; if (drop) drop.style.display = 'none'; } });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => {
      e.preventDefault(); depth = 0; if (drop) drop.style.display = 'none';
      const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
      if (f) onFile(f);
    });
    window.addEventListener('paste', e => {
      const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
      if (it) onFile(it.getAsFile());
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
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------------------------------------------------------- header sky
  const SKY_PAL = [[0, 0, 0], [12, 5, 20], [30, 10, 46], [62, 18, 84], [118, 22, 104], [190, 30, 128], [255, 46, 151], [255, 130, 120], [255, 210, 150], [234, 223, 198]];
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  function drawSky() {
    const cv = $('sky'); if (!cv) return;
    const PX = 3, W = Math.max(60, Math.round(cv.clientWidth / PX)), H = Math.max(30, Math.round(cv.clientHeight / PX));
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const hz = Math.round(H * 0.74);

    // night sky
    let g = x.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, '#020104'); g.addColorStop(.55, '#1c0a2c'); g.addColorStop(1, '#8a1a6a');
    x.fillStyle = g; x.fillRect(0, 0, W, hz);
    for (let yy = 0; yy < hz * .7; yy++) for (let xx = 0; xx < W; xx++) if (hash(xx, yy) > .992) { x.fillStyle = '#eadfc6'; x.fillRect(xx, yy, 1, 1); }

    // striped synth sun
    const sx = W * 0.79, r = H * 0.56;
    x.save(); x.beginPath(); x.rect(0, 0, W, hz); x.clip();
    g = x.createLinearGradient(0, hz - r, 0, hz);
    g.addColorStop(0, '#ffd696'); g.addColorStop(.55, '#ff4f8f'); g.addColorStop(1, '#9a1478');
    x.fillStyle = g; x.beginPath(); x.arc(sx, hz, r, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#5c1250';
    for (let i = 0; i < 6; i++) {
      const y0 = hz - r * 0.5 + i * r * 0.1, th = 1 + i * 0.6;
      x.fillRect(sx - r, y0, r * 2, th);
    }
    x.restore();

    // ground + perspective grid
    x.fillStyle = '#040107'; x.fillRect(0, hz, W, H - hz);
    x.strokeStyle = '#7a2fb0'; x.lineWidth = 1;
    for (let i = 1; i < 7; i++) { const y = hz + (H - hz) * Math.pow(i / 6, 1.8); x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
    for (let i = -14; i <= 14; i++) { x.beginPath(); x.moveTo(sx, hz); x.lineTo(sx + i * W * 0.09, H + 2); x.stroke(); }

    // cathedral silhouette
    const u = H, cx = Math.max(u * 0.8, sx - r - u * 0.85);
    x.fillStyle = '#000';
    const tri = (x0, x1, yb, yt) => { x.beginPath(); x.moveTo(x0, yb); x.lineTo((x0 + x1) / 2, yt); x.lineTo(x1, yb); x.fill(); };
    x.fillRect(cx - u * .34, hz - u * .28, u * .68, u * .28);                 // nave
    tri(cx - u * .36, cx + u * .36, hz - u * .27, hz - u * .48);              // gable
    x.fillRect(cx - u * .52, hz - u * .5, u * .17, u * .5);                   // left tower
    x.fillRect(cx + u * .35, hz - u * .5, u * .17, u * .5);                   // right tower
    tri(cx - u * .54, cx - u * .33, hz - u * .49, hz - u * .82);
    tri(cx + u * .33, cx + u * .54, hz - u * .49, hz - u * .82);
    tri(cx - u * .05, cx + u * .05, hz - u * .46, hz - u * .98);              // central spire
    x.fillRect(cx - u * .7, hz - u * .14, u * 1.4, u * .14);                  // aisles
    x.fillStyle = '#ff2e97';                                                  // rose window + lit arches
    x.beginPath(); x.arc(cx, hz - u * .22, u * .055, 0, Math.PI * 2); x.fill();
    for (const dx of [-.44, .44]) { x.fillRect(cx + u * dx - 1, hz - u * .36, 2, u * .08); }
    for (const dx of [-.22, -.12, .12, .22]) { x.fillRect(cx + u * dx, hz - u * .1, 1, u * .05); }
    // graveyard crosses
    x.fillStyle = '#000';
    for (const k of [-0.9, -1.15, -1.4]) {
      const gx = cx + u * k, gy = hz;
      x.fillRect(gx, gy - u * .12, 1.5, u * .12); x.fillRect(gx - u * .03, gy - u * .09, u * .06 + 1.5, 1.5);
    }

    // ordered dither down to the crypt palette
    const id = x.getImageData(0, 0, W, H), d = id.data;
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
      const o = (yy * W + xx) * 4, t = ((BAYER4[(yy & 3) * 4 + (xx & 3)] + .5) / 16 - .5) * 56;
      const r0 = d[o] + t, g0 = d[o + 1] + t, b0 = d[o + 2] + t;
      let best = 0, bd = Infinity;
      for (let i = 0; i < SKY_PAL.length; i++) {
        const p = SKY_PAL[i], dr = r0 - p[0], dg = g0 - p[1], db = b0 - p[2], dd = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (dd < bd) { bd = dd; best = i; }
      }
      d[o] = SKY_PAL[best][0]; d[o + 1] = SKY_PAL[best][1]; d[o + 2] = SKY_PAL[best][2];
    }
    x.putImageData(id, 0, 0);
  }
  let skyT = 0;
  window.addEventListener('resize', () => { clearTimeout(skyT); skyT = setTimeout(drawSky, 150); });

  collapsibles();
  addNumberBoxes();
  drawSky();
  if (document.fonts) document.fonts.ready.then(drawSky);

  return { numVal, setVal, addNumberBoxes, loadImage, watchImages, demoImage, status, download, drawSky };
})();
