// 🃏 Draw a Game: varios mini mazos de juegos; eliges mazo, barajas y robas una carta.
// Los datos de cada carta (nombre, imagen, etiquetas, texto, enlace) se leen de las tarjetas del portfolio,
// así que si cambias una tarjeta, su carta cambia sola.
//
// CÓMO EDITAR LOS MAZOS (lista DECKS, abajo):
//   ids:   lista fija de tarjetas (los id="card-…" del portfolio). Para mazos "de gusto".
//   match: regla automática según las etiquetas de la tarjeta. Si añades un juego nuevo con esas
//          etiquetas, entra solo en el mazo.
//   extra: ids que se suman a los de la regla. skip: ids que se quitan.
//   color: color del dorso. icon: emoji del mazo. blurb: frase bajo los botones. short: nombre en móvil.
(() => {
  const has = (c, tag) => (c.dataset.tags || '').split(/\s+/).includes(tag);
  const genre = (c, ...names) => [...c.querySelectorAll('.card-meta .badge')].some(b => names.includes(b.textContent.trim()));

  const DECKS = [
    { id: 'picks', icon: '⭐', name: "Goblin's picks", short: 'Picks', color: '#16301a',
      blurb: "The ones I'd hand to a friend.",
      ids: ['card-mascmask', 'card-ludus', 'card-mycelium', 'card-echardemenos', 'card-finishinghat',
        'card-polterdates', 'card-frogdancer', 'card-lyinglittledevils', 'card-stella', 'card-wallssummer',
        'card-sisyphus', 'card-hamilball', 'card-glamrock', 'card-dumbgoblin', 'card-hoppity',
        'card-happyseal', 'card-mycelium-duels', 'card-toham', 'card-eccemors'] },
    { id: 'pnp', icon: '🖨️', name: 'Print & Play', short: 'PnP', color: '#4a3414',
      blurb: 'Print it, cut it, play it at the table.',
      match: c => has(c, 'pnp') || genre(c, 'TTRPG') },
    { id: 'tissues', icon: '😭', name: 'Bring tissues', short: 'Tissues', color: '#1c2b4a',
      blurb: 'Small, personal, a bit sad. Or a lot.',
      ids: ['card-finishinghat', 'card-echardemenos', 'card-grteful', 'card-paramama', 'card-gola',
        'card-toham', 'card-stella', 'card-sisyphus', 'card-bugssemester', 'card-blackout'] },
    { id: 'zines', icon: '📰', name: 'Zines', short: 'Zines', color: '#4a1d36',
      blurb: 'Folded paper, big feelings.',
      match: c => has(c, 'zine') },
    { id: 'puzzle', icon: '🧩', name: 'Puzzles & thinking', short: 'Puzzles', color: '#123a40',
      blurb: 'Bring your brain.',
      match: c => genre(c, 'Puzzle'),
      extra: ['card-ludus', 'card-mycelium-duels', 'card-onetentacles', 'card-newspapers'] },
    { id: 'jam', icon: '⏱️', name: 'Jam games', short: 'Jams', color: '#4a3a0e',
      blurb: 'Made in a weekend. Sometimes in a day.',
      match: c => has(c, 'jam') },
    { id: 'friends', icon: '👯', name: 'Play with friends', short: 'Friends', color: '#36184d',
      blurb: 'Grab someone. Or several someones.',
      match: c => genre(c, 'Multiplayer', 'Card Game', 'Board Game', 'TTRPG'),
      extra: ['card-letsmake'], skip: ['card-tfg'] },
    { id: 'weird', icon: '🌀', name: 'Weird & experimental', short: 'Weird', color: '#2a1046',
      blurb: 'Is it a game? Probably.',
      match: c => genre(c, 'Experimental') },
    { id: 'fossils', icon: '🦴', name: 'Goblin fossils', short: 'Fossils', color: '#3a3530',
      blurb: '2014–2016, where it all started. Be gentle.',
      ids: ['card-crazycar', 'card-destroyearth', 'card-godsandbox', 'card-callbaby', 'card-bottomfly',
        'card-bussurfer', 'card-platoswinged'] },
  ];
  const NEVER = ['card-fish'];   // el tech test no es un juego para recomendar
  const SKIP_BADGES = ['b-done', 'b-feat'];

  const table = document.getElementById('deckTable');
  const pile = document.getElementById('deckPile');
  const slot = document.getElementById('deckSlot');
  const tabs = document.getElementById('deckTabs');
  if (!table || !pile || !slot || !tabs) return;
  const countEl = document.getElementById('deckCount');
  const blurbEl = document.getElementById('deckBlurb');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- leer las tarjetas ----------
  function firstSentences(text, max = 190) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return end > 60 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…';
  }
  function readCard(card) {
    const name = card.querySelector('.card-name');
    const img = card.querySelector('.card-thumb-header, .card-thumb');
    let text = card.querySelector('.card-desc-inline');
    if (!text) {
      const about = [...card.querySelectorAll('.info-label')].find(l => l.textContent.trim() === 'About');
      text = about && about.nextElementSibling;
    }
    const link = card.querySelector('.card-link');
    return {
      id: card.id,
      name: name ? name.textContent.trim() : card.id,
      img: img ? img.getAttribute('src') : '',
      badges: [...card.querySelectorAll('.card-meta .badge')].filter(b => !SKIP_BADGES.some(c => b.classList.contains(c))),
      text: text ? firstSentences(text.textContent) : '',
      link: link ? link.href : '',
      linkText: link ? link.textContent.replace(/^→\s*/, '').trim() : '',
    };
  }

  // ---------- mazos ----------
  const allCards = [...document.querySelectorAll('.game-card')];
  function cardsOf(d) {
    let ids = d.ids ? d.ids.slice() : allCards.filter(c => d.match(c)).map(c => c.id);
    if (d.extra) ids.push(...d.extra);
    ids = [...new Set(ids)].filter(id => document.getElementById(id) && !NEVER.includes(id) && !(d.skip || []).includes(id));
    return ids;
  }
  const state = new Map();   // id de mazo -> { pool, left, last }
  DECKS.forEach(d => state.set(d.id, { pool: cardsOf(d), left: [], last: null }));
  let current = DECKS[0];

  function shuffle(st) {
    st.left = st.pool.slice();
    for (let i = st.left.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [st.left[i], st.left[j]] = [st.left[j], st.left[i]]; }
    if (st.left.length > 1 && st.left[st.left.length - 1] === st.last) st.left.unshift(st.left.pop());   // no repetir justo la última
  }
  function paintCount() {
    const st = state.get(current.id);
    countEl.textContent = st.left.length ? `${st.left.length} of ${st.pool.length} left` : 'empty: click to shuffle';
    pile.classList.toggle('low', st.left.length <= 3);
    pile.classList.toggle('empty', st.left.length === 0);
  }
  function wiggle() { pile.classList.add('shuffling'); setTimeout(() => pile.classList.remove('shuffling'), 500); }

  function selectDeck(d, focus = false) {
    current = d;
    const st = state.get(d.id);
    if (!st.left.length) shuffle(st);   // mazo nuevo o agotado: se rebaraja al elegirlo
    table.style.setProperty('--deck-color', d.color);
    pile.dataset.icon = d.icon;
    pile.setAttribute('aria-label', `Draw a random game from the ${d.name} deck`);
    blurbEl.textContent = `${d.icon} ${d.name}: ${d.blurb}`;
    tabs.querySelectorAll('button').forEach(b => {
      const on = b.dataset.deck === d.id;
      b.setAttribute('aria-pressed', on);
      if (on && focus) b.focus();
    });
    slot.replaceChildren(Object.assign(document.createElement('div'), {
      className: 'deck-placeholder', innerHTML: `<span>Click the deck<br>to draw from<br><b></b></span>`,
    }));
    slot.querySelector('b').textContent = d.name;
    paintCount();
    wiggle();
  }

  // ---------- carta ----------
  function render(c) {
    const art = document.createElement('article');
    art.className = 'drawn-card';
    art.innerHTML = `
      <div class="dc-inner">
        <div class="dc-face dc-back" aria-hidden="true"></div>
        <div class="dc-face dc-front">
          <div class="dc-kicker"></div>
          ${c.img ? '<img class="dc-art" alt="">' : ''}
          <h3 class="dc-name"></h3>
          <div class="dc-badges"></div>
          <p class="dc-text"></p>
          <div class="dc-actions">
            <a class="card-link dc-more" href="#${c.id}">Read more</a>
            ${c.link ? '<a class="card-link dc-play" target="_blank" rel="noopener"></a>' : ''}
          </div>
        </div>
      </div>`;
    art.querySelector('.dc-kicker').textContent = `${current.icon} ${current.name}`;
    art.querySelector('.dc-back').dataset.icon = current.icon;
    if (c.img) { const im = art.querySelector('.dc-art'); im.src = c.img; im.alt = c.name; }
    art.querySelector('.dc-name').textContent = c.name;
    c.badges.forEach(b => art.querySelector('.dc-badges').append(b.cloneNode(true)));
    art.querySelector('.dc-text').textContent = c.text;
    if (c.link) { const a = art.querySelector('.dc-play'); a.href = c.link; a.textContent = (c.linkText || 'Play') + ' →'; }
    art.querySelector('.dc-more').addEventListener('click', e => {
      e.preventDefault();
      const card = document.getElementById(c.id);
      if (!card) return;
      card.classList.add('open');
      history.replaceState(null, '', '#' + c.id);
      card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      // las imágenes perezosas que cargan por el camino desplazan la página: corregimos al llegar
      setTimeout(() => { if (Math.abs(card.getBoundingClientRect().top - 70) > 40) card.scrollIntoView({ block: 'start' }); }, 900);
    });
    return art;
  }

  function draw() {
    const st = state.get(current.id);
    if (!st.pool.length) return;
    if (!st.left.length) { shuffle(st); paintCount(); wiggle(); return; }
    const id = st.left.pop();
    st.last = id;
    paintCount();
    const card = document.getElementById(id);
    if (!card) return draw();
    const el = render(readCard(card));
    slot.replaceChildren(el);
    if (reduced) el.classList.add('revealed');
    else requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('revealed')));
  }

  // ---------- botones de mazo ----------
  DECKS.forEach(d => {
    const n = state.get(d.id).pool.length;
    if (!n) return;   // mazo vacío (p. ej. si se borran tarjetas): no se muestra
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'deck-tab';
    b.dataset.deck = d.id;
    b.style.setProperty('--deck-color', d.color);
    b.innerHTML = '<span class="dt-back" aria-hidden="true"></span><span class="dt-text"><span class="dt-name"></span><span class="dt-short"></span><span class="dt-n"></span></span>';
    b.querySelector('.dt-back').textContent = d.icon;
    b.querySelector('.dt-name').textContent = d.name;
    b.querySelector('.dt-short').textContent = d.short || d.name;   // nombre corto para móvil
    b.querySelector('.dt-n').textContent = `${n} card${n === 1 ? '' : 's'}`;
    b.title = d.blurb;
    b.addEventListener('click', () => selectDeck(d));
    tabs.append(b);
  });
  // flechas izquierda/derecha para moverse entre mazos con el teclado
  tabs.addEventListener('keydown', e => {
    const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown', back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!fwd && !back) return;
    const btns = [...tabs.querySelectorAll('button')];
    const i = btns.findIndex(b => b.dataset.deck === current.id);
    const next = btns[(i + (fwd ? 1 : -1) + btns.length) % btns.length];
    selectDeck(DECKS.find(d => d.id === next.dataset.deck), true);
    e.preventDefault();
  });

  pile.addEventListener('click', draw);
  document.getElementById('deckShuffle').addEventListener('click', () => {
    shuffle(state.get(current.id)); paintCount(); wiggle();
  });
  selectDeck(DECKS[0]);
})();
