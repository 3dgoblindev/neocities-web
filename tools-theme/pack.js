/* =====================================================================
   PACK :: several source images per tool + bulk download as .zip
   Pack.attach({
     tray,          // element where the thumbnail tray is built
     use,           // (img) => make it the tool's current source (may schedule a render)
     clear,         // () => no source left
     run,           // synchronous render of the current source with the current settings
     exportBlob,    // async () => PNG Blob of the current result (respecting the tool's export size)
     extras,        // optional async (stem) => [{ name, blob }] extra files per image (e.g. .txt)
     suffix,        // file name suffix, e.g. '_dither'
     zipName,       // name of the zip file
   }) -> { addFile(file), addImage(img, name), count() }
   ===================================================================== */
window.Pack = (() => {
  'use strict';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function attach(cfg) {
    const tray = cfg.tray, items = [];
    let cur = -1, busy = false, cancel = false, pasted = 0;
    tray.innerHTML = `
      <div class="tray-list" role="listbox" aria-label="Images in the pack"></div>
      <button type="button" class="tray-add" data-a="add" title="Add images (or paste with Ctrl+V)">+</button>
      <span class="tray-info"></span>
      <span class="tray-gap"></span>
      <button type="button" data-a="clear">clear all</button>
      <button type="button" data-a="zip">download all (.zip)</button>
      <input type="file" accept="image/*" multiple hidden>`;
    const list = tray.querySelector('.tray-list'), input = tray.querySelector('input[type=file]');
    const info = tray.querySelector('.tray-info'), zipBtn = tray.querySelector('[data-a=zip]');

    const stem = n => (n || 'image').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'image';
    function thumbOf(img) {
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = 112 / Math.max(w, h);
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      try { return c.toDataURL('image/png'); } catch (e) { return ''; }
    }

    function render() {
      list.innerHTML = '';
      items.forEach((it, i) => {
        const b = document.createElement('div');
        b.className = 'tray-item' + (i === cur ? ' on' : '');
        b.setAttribute('role', 'option'); b.setAttribute('aria-selected', i === cur); b.tabIndex = 0;
        b.title = it.name;
        b.innerHTML = `<img alt="" src="${it.thumb}"><button type="button" class="tray-x" title="Remove from the pack" aria-label="Remove ${it.name}">×</button>`;
        b.addEventListener('click', e => { if (e.target.closest('.tray-x')) remove(i); else select(i); });
        b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); } if (e.key === 'Delete') remove(i); });
        list.append(b);
      });
      info.textContent = items.length ? `${cur + 1} / ${items.length}` : 'no images yet: add, drop or paste some';
      zipBtn.disabled = !items.length;
      tray.querySelector('[data-a=clear]').disabled = !items.length;
    }
    function select(i) {
      if (busy || i < 0 || i >= items.length) return;
      cur = i; cfg.use(items[i].img); render();
      list.children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function remove(i) {
      if (busy) return;
      items.splice(i, 1);
      if (!items.length) { cur = -1; cfg.clear(); render(); return; }
      if (i < cur) cur--;
      else if (i === cur) { cur = Math.min(cur, items.length - 1); cfg.use(items[cur].img); }
      render();
    }
    function addImage(img, name) {
      items.push({ img, name: name || 'image', thumb: thumbOf(img) });
      select(items.length - 1);
    }
    async function addFile(file) {
      try {
        const img = await ToolUI.loadImage(file);
        const name = file.name && file.name !== 'image.png' ? file.name : `pasted-${++pasted}.png`;
        addImage(img, name);
      } catch (e) { ToolUI.status('could not read ' + (file.name || 'that image'), true); }
    }

    // ---------------------------------------------------- bulk download
    async function downloadAll() {
      if (busy) { cancel = true; return; }
      if (!items.length) return;
      busy = true; cancel = false;
      const label = zipBtn.textContent; zipBtn.textContent = 'cancel'; zipBtn.disabled = false;
      const back = cur, files = [], used = new Set();
      const unique = n => { let k = n, j = 2; while (used.has(k)) k = n.replace(/(\.[a-z]+)$/, `_${j++}$1`); used.add(k); return k; };
      try {
        for (let i = 0; i < items.length; i++) {
          if (cancel) throw new Error('cancelled');
          info.textContent = `processing ${i + 1} / ${items.length}…`;
          cur = i; cfg.use(items[i].img); cfg.run();
          const s = stem(items[i].name) + (cfg.suffix || '');
          const png = await cfg.exportBlob();
          if (!png) throw new Error('nothing to export for ' + items[i].name);
          files.push({ name: unique(s + '.png'), data: new Uint8Array(await png.arrayBuffer()) });
          if (cfg.extras) for (const x of await cfg.extras(s)) files.push({ name: unique(x.name), data: new Uint8Array(await x.blob.arrayBuffer()) });
          await sleep(0);
        }
        const zip = makeZip(files);
        ToolUI.download(zip, (cfg.zipName || 'pack') + '.zip');
        ToolUI.status(`zip ready · ${items.length} images · ${(zip.size / 1048576).toFixed(2)} MB`);
      } catch (e) {
        ToolUI.status(e.message === 'cancelled' ? 'bulk download cancelled' : 'error: ' + e.message, e.message !== 'cancelled');
      } finally {
        busy = false; zipBtn.textContent = label;
        cur = Math.min(back, items.length - 1);
        if (cur >= 0) cfg.use(items[cur].img);
        render();
      }
    }

    tray.addEventListener('click', e => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'add') input.click();
      else if (a === 'clear') { if (!busy) { items.length = 0; cur = -1; cfg.clear(); render(); } }
      else if (a === 'zip') downloadAll();
    });
    input.addEventListener('change', async () => { for (const f of input.files) await addFile(f); input.value = ''; });
    render();
    return { addFile, addImage, count: () => items.length };
  }

  // ===================================================== minimal ZIP writer (stored, no compression: PNGs are compressed already)
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = d => { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + size;
    }
    const cdSize = central.reduce((s, p) => s + (p.byteLength ?? p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  return { attach, makeZip };
})();
