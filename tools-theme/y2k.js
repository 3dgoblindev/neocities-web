/* =====================================================================
   Y2K :: header effect for ASCII Mosaic (<canvas id="fx">)
   code rain + scrolling chrome-blue grid floor + spinning wireframe icosahedron
   ===================================================================== */
(() => {
  'use strict';
  const cv = document.getElementById('fx'); if (!cv) return;
  const ctx = cv.getContext('2d');
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GLYPHS = ' .:-=+*#%@01ｱｲｳｴｵｶｷｸ/\\<>[]{}';
  let W = 0, H = 0, cols = [];

  // icosahedron
  const p = (1 + Math.sqrt(5)) / 2;
  const V = [[0, 1, p], [0, 1, -p], [0, -1, p], [0, -1, -p], [1, p, 0], [1, -p, 0], [-1, p, 0], [-1, -p, 0], [p, 0, 1], [p, 0, -1], [-p, 0, 1], [-p, 0, -1]];
  const E = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
    const d = (V[i][0] - V[j][0]) ** 2 + (V[i][1] - V[j][1]) ** 2 + (V[i][2] - V[j][2]) ** 2;
    if (Math.abs(d - 4) < 0.01) E.push([i, j]);
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.ceil(W / 14);
    cols = Array.from({ length: n }, (_, i) => ({ x: i * 14 + 3, y: Math.random() * H, v: 30 + Math.random() * 70, seed: Math.random() * 1000 }));
  }

  function frame(t) {
    const s = t / 1000;
    // background
    let g = ctx.createRadialGradient(W * .74, H * 1.05, 10, W * .74, H * .9, Math.max(W, H) * .8);
    g.addColorStop(0, '#1747b8'); g.addColorStop(.35, '#071a4d'); g.addColorStop(1, '#01020a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // code rain (left two thirds, fading out to the right)
    ctx.font = '12px "Share Tech Mono", monospace'; ctx.textBaseline = 'top';
    for (const c of cols) {
      const head = (c.y + s * c.v) % (H + 120) - 60;
      const fade = Math.max(0, 1 - c.x / (W * .7));
      if (fade <= 0) continue;
      for (let k = 0; k < 9; k++) {
        const y = head - k * 13; if (y < -13 || y > H) continue;
        const ch = GLYPHS[(Math.floor(c.seed + k * 7 + s * 6) % GLYPHS.length + GLYPHS.length) % GLYPHS.length];
        ctx.fillStyle = k === 0 ? `rgba(220,255,160,${.75 * fade})` : `rgba(120,230,60,${(.42 - k * .045) * fade})`;
        ctx.fillText(ch, c.x, y);
      }
    }

    // grid floor
    const hz = H * .64, vx = W * .74;
    g = ctx.createLinearGradient(0, hz, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,10,40,.6)');
    ctx.fillStyle = g; ctx.fillRect(0, hz, W, H - hz);
    ctx.lineWidth = 1;
    const off = (s * .8) % 1;
    for (let i = 0; i < 14; i++) {
      const z = i + 1 - off, y = hz + (H - hz) * (1.4 / z) - (H - hz) * .1;
      if (y < hz || y > H) continue;
      ctx.strokeStyle = `rgba(80,160,255,${Math.min(.65, (y - hz) / (H - hz) + .08)})`;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(80,160,255,.35)';
    for (let i = -24; i <= 24; i++) { ctx.beginPath(); ctx.moveTo(vx + i * 6, hz); ctx.lineTo(vx + i * W * .07, H); ctx.stroke(); }
    // horizon light streak
    g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(160,220,255,0)'); g.addColorStop(.74, 'rgba(220,245,255,.9)'); g.addColorStop(1, 'rgba(160,220,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, hz - 1, W, 2);

    // wireframe icosahedron
    const cx = W * .74, cy = H * .42, R = H * .62, a = s * .5, b = s * .31;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const P = V.map(([x, y, z]) => {
      let X = x * ca - z * sa, Z = x * sa + z * ca;
      let Y = y * cb - Z * sb; Z = y * sb + Z * cb;
      const k = 4 / (6 + Z);
      return [cx + X * R * k * .55, cy + Y * R * k * .55, Z];
    });
    ctx.save();
    ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 10;
    for (const [i, j] of E) {
      const depth = (P[i][2] + P[j][2]) / 2;
      ctx.strokeStyle = `rgba(150,240,255,${depth < 0 ? .95 : .35})`;
      ctx.lineWidth = depth < 0 ? 1.4 : 1;
      ctx.beginPath(); ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[j][0], P[j][1]); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    for (const q of P) { ctx.beginPath(); ctx.arc(q[0], q[1], q[2] < 0 ? 1.8 : 1, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // lens flare
    g = ctx.createRadialGradient(cx - R * .55, cy - R * .5, 0, cx - R * .55, cy - R * .5, R * .6);
    g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(.15, 'rgba(140,200,255,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  let lastT = 0;
  function loop(t) {
    if (!document.hidden && t - lastT > 33) { frame(t); lastT = t; }
    requestAnimationFrame(loop);
  }
  resize();
  window.addEventListener('resize', () => { resize(); frame(performance.now()); });
  if (document.fonts) document.fonts.ready.then(() => frame(performance.now()));
  if (still) frame(4000); else requestAnimationFrame(loop);
})();
