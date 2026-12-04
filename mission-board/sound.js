// Sonidos sintetizados con Web Audio (sin archivos externos).
const Sound = (() => {
  let ctx = null;
  let muted = localStorage.getItem('tablon.muted') === '1';

  const ac = () => {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };

  function noise(duration) {
    const c = ac();
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * duration), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    return src;
  }

  function env(gain, t, attack, peak, decay) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // Rasgueo de pluma: ruido filtrado con barrido.
  function scratch(t, dur = 0.11, vol = 0.35, from = 2500, to = 5200) {
    const c = ac();
    const n = noise(dur + 0.05);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    env(g, t, 0.008, vol, dur);
    n.connect(f).connect(g).connect(c.destination);
    n.start(t);
    n.stop(t + dur + 0.05);
  }

  // Campanita: parciales inarmónicos con caída exponencial.
  function bell(t, freq = 1318.5, vol = 0.18, decay = 0.9) {
    const c = ac();
    [[1, 1], [2.76, 0.35], [5.4, 0.12]].forEach(([ratio, amp]) => {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * ratio;
      const g = c.createGain();
      env(g, t, 0.004, vol * amp, decay / ratio ** 0.5);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + decay + 0.1);
    });
  }

  // Golpe de madera.
  function knock(t, freq = 180, vol = 0.5) {
    const c = ac();
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    const g = c.createGain();
    env(g, t, 0.003, vol, 0.12);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.2);
    const n = noise(0.05);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g2 = c.createGain();
    env(g2, t, 0.002, vol * 0.4, 0.04);
    n.connect(f).connect(g2).connect(c.destination);
    n.start(t);
  }

  function rustle(t, dur = 0.25, vol = 0.12) {
    const c = ac();
    const n = noise(dur);
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 5; i++) {
      const tt = t + (i * dur) / 5;
      g.gain.exponentialRampToValueAtTime(vol * (0.5 + Math.random() * 0.5), tt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.002, tt + dur / 5);
    }
    n.connect(f).connect(g).connect(c.destination);
    n.start(t);
  }

  const play = fn => { if (!muted) { try { fn(ac().currentTime + 0.01); } catch (e) { /* audio no disponible */ } } };

  return {
    get muted() { return muted; },
    toggleMute() { muted = !muted; localStorage.setItem('tablon.muted', muted ? '1' : '0'); return muted; },
    // ✔ El sonido estrella: pluma que tacha + campanita.
    check: () => play(t => {
      scratch(t, 0.07, 0.3, 2200, 3600);
      scratch(t + 0.07, 0.1, 0.35, 3000, 6000);
      bell(t + 0.1, 1318.5 * (0.97 + Math.random() * 0.06));
    }),
    uncheck: () => play(t => knock(t, 160, 0.45)),
    add: () => play(t => { rustle(t, 0.2, 0.1); knock(t + 0.02, 320, 0.15); }),
    remove: () => play(t => { rustle(t, 0.35, 0.2); scratch(t + 0.05, 0.2, 0.15, 800, 400); }),
    indent: () => play(t => knock(t, 420, 0.18)),
    // Fanfarria de gesta completada.
    fanfare: () => play(t => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const c = ac();
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        const g = c.createGain();
        const st = t + i * 0.12;
        env(g, st, 0.01, 0.2, i === notes.length - 1 ? 0.9 : 0.2);
        o.connect(g).connect(c.destination);
        o.start(st);
        o.stop(st + 1.1);
      });
      bell(t + 0.36, 2093, 0.12, 1.4);
    }),
  };
})();
