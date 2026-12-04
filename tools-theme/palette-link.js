/* =====================================================================
   PALETTE LINK :: shares palettes between the 3DGoblinDev tools
   - "Choosing colors" publishes its current palette on every change (live)
   - the dither / ascii tools can follow it live (storage event: works across tabs)
   - saved palettes ("My Palettes" in Choosing colors) are readable here too
   - monochrome ramps of a few base colours, shared by the tools
   ===================================================================== */
window.PaletteLink = (() => {
  'use strict';
  const LIVE = 'goblin.palette.live', SAVED = 'ccinmp.saved.v1';
  const norm = list => (list || []).map(h => '#' + String(h).replace('#', '').toLowerCase()).filter(h => /^#[0-9a-f]{6}$/.test(h));

  function publish(hexes) { try { localStorage.setItem(LIVE, JSON.stringify({ c: norm(hexes), t: Date.now() })); } catch (e) { /* storage blocked */ } }
  function live() { try { const v = JSON.parse(localStorage.getItem(LIVE)); return v ? norm(v.c) : null; } catch (e) { return null; } }
  function saved() {
    try { return (JSON.parse(localStorage.getItem(SAVED)) || []).map(p => ({ name: String(p.name || 'untitled'), c: norm(p.colors) })).filter(p => p.c.length >= 2); }
    catch (e) { return []; }
  }
  // fn(colors) when Choosing colors changes its palette (in another tab); fnSaved() when My Palettes changes
  function watch(fn, fnSaved) {
    window.addEventListener('storage', e => {
      if (e.key === LIVE) { const c = live(); if (c && c.length) fn(c); }
      else if (e.key === SAVED && fnSaved) fnSaved();
    });
  }
  // "#pal=ff0000-00ff00-..." in the page URL (sent by Choosing colors)
  function fromHash() { const m = location.hash.match(/pal=([0-9a-f-]+)/i); return m ? norm(m[1].split('-')) : null; }
  const colorsURL = hexes => '../colors/#' + norm(hexes).map(h => h.slice(1)).join('-');

  // monochrome ramps: deep shade → base → light tint, all of one hue
  const hexToRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const toHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function mono(base, n = 5) {
    const c = hexToRgb(base), K = [0, 0, 0], W = [255, 255, 255];
    const steps = n === 5 ? [-0.82, -0.45, 0, 0.45, 0.85] : Array.from({ length: n }, (_, i) => -0.85 + 1.7 * i / (n - 1));
    return steps.map(s => toHex(s < 0 ? mix(c, K, -s) : mix(c, W, s)));
  }
  const MONO_BASES = { Red: '#d81e2c', Orange: '#f07316', Yellow: '#f5c518', Green: '#28a745', Blue: '#2563eb', Purple: '#8b3fd9' };
  const MONO = {};
  for (const k in MONO_BASES) MONO['Mono ' + k.toLowerCase()] = mono(MONO_BASES[k]);

  return { publish, live, saved, watch, fromHash, colorsURL, mono, MONO };
})();
