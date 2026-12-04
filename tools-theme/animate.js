/* =====================================================================
   ANIMATE :: shared parameter animation + GIF / video export for the image tools
   Animator.attach({
     panel,              // the tool's settings panel (sliders inside it become animatable)
     box,                // empty element where the Animate UI is built
     run,                // synchronous render of the current settings into canvas()
     canvas,             // () => output canvas
     extras,             // extra animatable values [{ key, label, min, max, step, get, set }]
     exclude,            // slider ids that make no sense to animate
     sizes,              // export size options [{ label, scale, smooth }]
     name,               // file name stem
     onFrame, onReset    // optional hooks: (frameIndex) per frame, () when the animation ends
     onStart,            // optional hook: () when a preview / export starts
     prepass             // optional: run every frame once before capturing (lets the tool measure all frames first)
   })
   returns { stop, setTracks([{ key, from, to }], { dur, fps, ease, loop }) }
   ===================================================================== */
window.Animator = (() => {
  'use strict';
  const EASE = {
    smooth: u => u * u * (3 - 2 * u),
    linear: u => u,
    sine: u => 0.5 - 0.5 * Math.cos(Math.PI * u),
    in: u => u * u,
    out: u => 1 - (1 - u) * (1 - u),
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function attach(cfg) {
    const box = cfg.box, q = s => box.querySelector(s);
    const sizes = cfg.sizes || [{ label: '100%', scale: 1, smooth: true }];
    box.innerHTML = `
      <div class="anim-tracks"></div>
      <div class="row"><button type="button" data-a="add">+ track</button></div>
      <div class="hint">pick a setting, move its slider and press <b>grab</b> to store the start or end value</div>
      <div class="f"><span class="k">Duration (s)</span><input type="range" id="anDur" min="0.5" max="10" step="0.1" value="2" data-min="0.1" data-max="60"></div>
      <div class="f"><span class="k">FPS</span><input type="range" id="anFps" min="2" max="30" step="1" value="12" data-min="1" data-max="50"></div>
      <div class="f"><span class="k">Easing</span><select id="anEase">
        <option value="smooth">Smooth</option><option value="linear">Linear</option><option value="sine">Sine</option><option value="in">Ease in</option><option value="out">Ease out</option></select></div>
      <div class="f"><span class="k">Loop</span><select id="anLoop">
        <option value="ping">Ping-pong (A → B → A)</option><option value="once">Restart (A → B, A → B…)</option></select></div>
      <div class="f"><span class="k">Export size</span><select id="anSize">${sizes.map((s, i) => `<option value="${i}">${s.label}</option>`).join('')}</select></div>
      <div class="f"><span class="k">Video repeats</span><input type="range" id="anRep" min="1" max="10" step="1" value="3" data-max="60"></div>
      <div class="row"><button type="button" data-a="play">▶ preview</button><button type="button" data-a="gif">export gif</button><button type="button" data-a="video">export video</button></div>
      <div class="anim-prog" hidden><div></div></div>
      <div class="hint anim-info"></div>`;
    ToolUI.addNumberBoxes(box);
    const info = (msg, err) => { const e = q('.anim-info'); e.textContent = msg; e.style.color = err ? '#ff6a6a' : ''; };
    const prog = v => { const p = q('.anim-prog'); p.hidden = v == null; if (v != null) p.firstElementChild.style.width = (v * 100).toFixed(1) + '%'; };

    // ---------------------------------------------------- what can be animated
    function catalogue() {
      const list = [];
      cfg.panel.querySelectorAll('input[type=range][id]').forEach(r => {
        if (box.contains(r) || (cfg.exclude || []).includes(r.id)) return;
        const label = r.closest('.f')?.querySelector('.k')?.textContent?.trim();
        if (!label) return;
        list.push({ key: r.id, label, step: +r.step || 1, get: () => ToolUI.numVal(r.id), set: v => ToolUI.setVal(r.id, +v.toFixed(4)) });
      });
      for (const x of cfg.extras || []) list.push(x);
      return list;
    }
    const find = key => catalogue().find(c => c.key === key);

    // ---------------------------------------------------- tracks
    const tracks = [];
    function addTrack() {
      const cat = catalogue(), used = new Set(tracks.map(t => t.key));
      const p = cat.find(c => !used.has(c.key)) || cat[0];
      const v = p.get();
      tracks.push({ key: p.key, from: v, to: p.max != null ? p.max : v });
      renderTracks();
    }
    function renderTracks() {
      const host = q('.anim-tracks'); host.innerHTML = '';
      const cat = catalogue();
      tracks.forEach((t, i) => {
        const wrap = document.createElement('div'); wrap.className = 'anim-track';
        const r1 = document.createElement('div'); r1.className = 'f';
        const sel = document.createElement('select');
        cat.forEach(c => sel.add(new Option(c.label, c.key)));
        sel.value = t.key;
        const del = document.createElement('button'); del.type = 'button'; del.textContent = '×'; del.title = 'Remove track';
        r1.append(sel, del);
        const r2 = document.createElement('div'); r2.className = 'f anim-ends';
        const mk = (end) => {
          const n = document.createElement('input'); n.type = 'number'; n.className = 'num'; n.step = 'any'; n.value = +(+t[end]).toFixed(4);
          n.setAttribute('aria-label', end === 'from' ? 'Start value' : 'End value');
          n.addEventListener('input', () => { const v = parseFloat(n.value); if (!isNaN(v)) t[end] = v; });
          const g = document.createElement('button'); g.type = 'button'; g.textContent = 'grab'; g.title = 'Use the current value';
          g.addEventListener('click', () => { const p = find(t.key); if (p) { t[end] = p.get(); n.value = +t[end].toFixed(4); } });
          return [n, g];
        };
        const [nf, gf] = mk('from'), [nt, gt] = mk('to');
        const a = document.createElement('span'); a.textContent = '→'; a.className = 'anim-arrow';
        r2.append(nf, gf, a, nt, gt);
        sel.addEventListener('change', () => {
          t.key = sel.value; const p = find(t.key); const v = p.get();
          t.from = v; t.to = p.max != null ? p.max : v; renderTracks();
        });
        del.addEventListener('click', () => { tracks.splice(i, 1); renderTracks(); });
        wrap.append(r1, r2); host.append(wrap);
      });
    }

    // ---------------------------------------------------- timing
    const num = id => ToolUI.numVal(id);
    const frameCount = () => Math.max(2, Math.round(num('anDur') * num('anFps')));
    function position(i, n) {
      let x;
      if (q('#anLoop').value === 'ping') { x = (i / n) * 2; if (x > 1) x = 2 - x; }
      else x = i / n;   // the end value would equal the next loop's start, so it is left out (seamless cycles)
      return (EASE[q('#anEase').value] || EASE.linear)(Math.min(1, Math.max(0, x)));
    }
    let saved = null;
    function snapshot() { saved = tracks.map(t => { const p = find(t.key); return p ? [p, p.get()] : null; }).filter(Boolean); }
    function restore() {
      if (saved) for (const [p, v] of saved) p.set(v);
      saved = null;
      if (cfg.onReset) cfg.onReset();
      cfg.run();
    }
    function apply(i, n) {
      const x = position(i, n);
      for (const t of tracks) { const p = find(t.key); if (p) p.set(t.from + (t.to - t.from) * x); }
      if (cfg.onFrame) cfg.onFrame(i);
    }
    const needTracks = () => { if (!tracks.length) { info('add at least one track first', true); return false; } return true; };

    // ---------------------------------------------------- preview
    let playing = false, busy = false, cancel = false;
    function stopPreview() {
      if (!playing) return;
      playing = false; q('[data-a=play]').textContent = '▶ preview'; restore();
    }
    function play() {
      if (playing) { stopPreview(); return; }
      if (busy || !needTracks()) return;
      snapshot(); if (cfg.onStart) cfg.onStart();
      playing = true; q('[data-a=play]').textContent = '■ stop';
      const n = frameCount(), fps = num('anFps'), t0 = performance.now();
      let last = -1, slow = 0;
      const tick = now => {
        if (!playing) return;
        const i = Math.floor((now - t0) / 1000 * fps) % n;
        if (i !== last) {
          const s = performance.now(); apply(i, n); cfg.run(); last = i;
          slow = performance.now() - s > 1000 / fps ? slow + 1 : 0;
          info(slow > 3 ? 'preview is slower than real time: the export keeps the exact timing' : `frame ${i + 1} / ${n}`);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    // ---------------------------------------------------- render every frame
    async function renderFrames() {
      const n = frameCount(), opt = sizes[+q('#anSize').value] || sizes[0];
      snapshot(); if (cfg.onStart) cfg.onStart();
      if (cfg.prepass) for (let i = 0; i < n; i++) {
        if (cancel) break;
        apply(i, n); cfg.run(); info(`measuring frame ${i + 1} / ${n}`);
        if (i % 4 === 3) await sleep(0);
      }
      apply(0, n); cfg.run();
      const src0 = cfg.canvas();
      const W = Math.max(1, Math.round(src0.width * opt.scale)), H = Math.max(1, Math.round(src0.height * opt.scale));
      if (W * H * n * 4 > 600e6) { restore(); throw new Error(`too much data (${W}×${H} × ${n} frames). lower the export size, the duration or the fps`); }
      const ec = document.createElement('canvas'); ec.width = W; ec.height = H;
      const x = ec.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingEnabled = !!opt.smooth; x.imageSmoothingQuality = 'high';
      const frames = [];
      for (let i = 0; i < n; i++) {
        if (cancel) break;
        apply(i, n); cfg.run();
        const src = cfg.canvas();
        x.clearRect(0, 0, W, H);
        // if the output size changes during the animation (e.g. tile size), fit it inside the first frame's box
        const k = Math.min(W / src.width, H / src.height), dw = src.width * k, dh = src.height * k;
        x.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
        frames.push(x.getImageData(0, 0, W, H));
        prog((i + 1) / n * 0.5); info(`rendering frame ${i + 1} / ${n}`);
        await sleep(0);
      }
      restore();
      if (cancel) throw new Error('cancelled');
      return { frames, W, H, fps: num('anFps') };
    }

    async function exportWith(kind) {
      if (busy) { cancel = true; return; }
      if (!needTracks()) return;
      stopPreview(); busy = true; cancel = false;
      const btn = q(`[data-a=${kind}]`), label = btn.textContent;
      btn.textContent = 'cancel';
      try {
        const r = await renderFrames();
        const blob = kind === 'gif' ? await encodeGIF(r, p => { prog(0.5 + p * 0.5); info('encoding gif…'); }, () => cancel)
                                    : await recordVideo(r, num('anRep'), p => { prog(0.5 + p * 0.5); info('recording video (keep this tab visible)…'); }, () => cancel);
        if (cancel) throw new Error('cancelled');
        const ext = kind === 'gif' ? 'gif' : (blob.type.includes('mp4') ? 'mp4' : 'webm');
        ToolUI.download(blob, `${cfg.name || 'animation'}.${ext}`);
        info(`${ext} · ${r.W}×${r.H} · ${r.frames.length} frames · ${(blob.size / 1048576).toFixed(2)} MB`);
      } catch (e) {
        info(e.message === 'cancelled' ? 'export cancelled' : 'error: ' + e.message, e.message !== 'cancelled');
      } finally {
        busy = false; cancel = false; btn.textContent = label; prog(null);
      }
    }

    box.addEventListener('click', e => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'add') addTrack();
      else if (a === 'play') play();
      else if (a === 'gif' || a === 'video') exportWith(a);
    });
    if (!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream)) {
      q('[data-a=video]').disabled = true; q('[data-a=video]').title = 'This browser cannot record video';
    }
    // tools can load a ready-made animation: tracks plus timing
    function setTracks(list, opt = {}) {
      stopPreview();
      tracks.length = 0;
      for (const t of list) if (find(t.key)) tracks.push({ key: t.key, from: +t.from, to: +t.to });
      if (opt.dur != null) ToolUI.setVal('anDur', opt.dur);
      if (opt.fps != null) ToolUI.setVal('anFps', opt.fps);
      if (opt.ease) q('#anEase').value = opt.ease;
      if (opt.loop) q('#anLoop').value = opt.loop;
      renderTracks();
    }
    return { stop: stopPreview, setTracks };
  }

  // ===================================================== GIF encoder (GIF89a, global palette, LZW)
  class Bytes {
    constructor(n = 1 << 20) { this.b = new Uint8Array(n); this.n = 0; }
    grow(k) { if (this.n + k > this.b.length) { const nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); nb.set(this.b.subarray(0, this.n)); this.b = nb; } }
    byte(v) { this.grow(1); this.b[this.n++] = v; }
    u16(v) { this.byte(v & 255); this.byte((v >> 8) & 255); }
    str(s) { for (const c of s) this.byte(c.charCodeAt(0)); }
    arr(a) { this.grow(a.length); this.b.set(a, this.n); this.n += a.length; }
    blob(type) { return new Blob([this.b.subarray(0, this.n)], { type }); }
  }

  function medianCut(px, n) {
    let boxes = [px];
    while (boxes.length < n) {
      let bi = -1, br = 0, bc = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } if (hi - lo > br) { br = hi - lo; bi = i; bc = c; } }
      });
      if (bi < 0) break;
      const b = boxes[bi].sort((p, q) => p[bc] - q[bc]), mid = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    return boxes.map(b => { const s = [0, 0, 0]; for (const p of b) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s.map(v => Math.round(v / b.length)); });
  }

  function lzw(ix, minCode, w) {
    const clear = 1 << minCode, eoi = clear + 1;
    let codeSize = minCode + 1, next = eoi + 1, cur = 0, nbits = 0, bl = 0;
    const dict = new Map(), block = new Uint8Array(255);
    const put = b => { block[bl++] = b; if (bl === 255) { w.byte(255); w.arr(block); bl = 0; } };
    const out = code => { cur |= code << nbits; nbits += codeSize; while (nbits >= 8) { put(cur & 255); cur >>>= 8; nbits -= 8; } };
    out(clear);
    let prefix = ix[0];
    for (let i = 1; i < ix.length; i++) {
      const k = ix[i], key = prefix * 256 + k, v = dict.get(key);
      if (v !== undefined) { prefix = v; continue; }
      out(prefix);
      if (next === 4096) { out(clear); dict.clear(); codeSize = minCode + 1; next = eoi + 1; }
      else { if (next >= (1 << codeSize)) codeSize++; dict.set(key, next++); }
      prefix = k;
    }
    out(prefix); out(eoi);
    if (nbits > 0) put(cur & 255);
    if (bl > 0) { w.byte(bl); w.arr(block.subarray(0, bl)); }
    w.byte(0);
  }

  async function encodeGIF({ frames, W, H, fps }, onProgress, cancelled) {
    // palette: exact when the animation uses <= 255 colours (always true for dithered output), else median cut
    let transparent = false, exact = true;
    const map = new Map();
    scan: for (const f of frames) {
      const d = f.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) { transparent = true; continue; }
        const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
        if (!map.has(k)) { if (map.size >= 255) { exact = false; break scan; } map.set(k, map.size); }
      }
    }
    if (!exact) for (const f of frames) { const d = f.data; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) { transparent = true; break; } }
    let pal, index;
    if (exact) {
      pal = [...map.keys()].map(k => [(k >> 16) & 255, (k >> 8) & 255, k & 255]);
      index = (r, g, b) => map.get((r << 16) | (g << 8) | b);
    } else {
      const sample = [], step = Math.max(1, Math.floor(frames.length * W * H / 80000));
      let c = 0;
      for (const f of frames) { const d = f.data; for (let i = 0; i < d.length; i += 4) { if (c++ % step) continue; if (d[i + 3] >= 128) sample.push([d[i], d[i + 1], d[i + 2]]); } }
      pal = medianCut(sample.length ? sample : [[0, 0, 0]], 255);
      const cache = new Int16Array(1 << 15).fill(-1);
      index = (r, g, b) => {
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        let k = cache[key]; if (k >= 0) return k;
        let bd = Infinity; k = 0;
        for (let i = 0; i < pal.length; i++) { const p = pal[i], dd = 2 * (r - p[0]) ** 2 + 4 * (g - p[1]) ** 2 + 3 * (b - p[2]) ** 2; if (dd < bd) { bd = dd; k = i; } }
        cache[key] = k; return k;
      };
    }
    const tIndex = transparent ? pal.length : -1;
    if (transparent) pal.push([0, 0, 0]);
    let bits = 1; while ((1 << bits) < pal.length) bits++;
    const size = 1 << bits;

    const w = new Bytes();
    w.str('GIF89a'); w.u16(W); w.u16(H);
    w.byte(0x80 | ((bits - 1) << 4) | (bits - 1)); w.byte(0); w.byte(0);
    for (let i = 0; i < size; i++) { const p = pal[i] || [0, 0, 0]; w.byte(p[0]); w.byte(p[1]); w.byte(p[2]); }
    w.byte(0x21); w.byte(0xFF); w.byte(11); w.str('NETSCAPE2.0'); w.byte(3); w.byte(1); w.u16(0); w.byte(0);   // loop forever

    const delay = Math.max(2, Math.round(100 / fps));
    const ix = new Uint8Array(W * H);
    for (let fi = 0; fi < frames.length; fi++) {
      if (cancelled()) break;
      const d = frames[fi].data;
      for (let i = 0, p = 0; p < ix.length; i += 4, p++) ix[p] = d[i + 3] < 128 ? tIndex : index(d[i], d[i + 1], d[i + 2]);
      w.byte(0x21); w.byte(0xF9); w.byte(4);
      w.byte(transparent ? (2 << 2) | 1 : (1 << 2)); w.u16(delay); w.byte(transparent ? tIndex : 0); w.byte(0);
      w.byte(0x2C); w.u16(0); w.u16(0); w.u16(W); w.u16(H); w.byte(0);
      const minCode = Math.max(2, bits);
      w.byte(minCode); lzw(ix, minCode, w);
      onProgress((fi + 1) / frames.length);
      await sleep(0);
    }
    w.byte(0x3B);
    return w.blob('image/gif');
  }

  // ===================================================== video (MediaRecorder: MP4 where supported, else WebM)
  async function recordVideo({ frames, W, H, fps }, repeats, onProgress, cancelled) {
    const mime = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) throw new Error('this browser cannot record video');
    const VW = W + (W & 1), VH = H + (H & 1);   // H.264 wants even sizes
    const vc = document.createElement('canvas'); vc.width = VW; vc.height = VH;
    const x = vc.getContext('2d');
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
    const tx = tmp.getContext('2d');
    const show = f => { tx.putImageData(f, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, VW, VH); x.drawImage(tmp, 0, 0); };
    show(frames[0]);
    const stream = vc.captureStream(fps), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 16e6 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise(r => { rec.onstop = r; });
    rec.start();
    const total = frames.length * Math.max(1, Math.round(repeats)), t0 = performance.now(), dt = 1000 / fps;
    for (let k = 0; k < total; k++) {
      if (cancelled()) break;
      show(frames[k % frames.length]);
      onProgress((k + 1) / total);
      const wait = t0 + (k + 1) * dt - performance.now();
      await sleep(Math.max(0, wait));
    }
    rec.stop(); await done;
    stream.getTracks().forEach(t => t.stop());
    return new Blob(chunks, { type: mime.split(';')[0] });
  }

  return { attach, encodeGIF };
})();
