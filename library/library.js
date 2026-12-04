// The Gamedev Grimoire · Library
// Lee el Grimoire de Notion a través del Cloudflare Worker (solo lectura) y lo convierte en un buscador.
(() => {
  const CFG = window.GRIMOIRE_CONFIG || {};
  const $ = s => document.querySelector(s);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Solo enlaces http(s) (y data:image para imágenes): bloquea javascript: y similares
  const safeUrl = u => (/^https?:\/\//i.test(String(u || '').trim()) ? esc(u) : '#');
  const safeSrc = u => (/^(https?:\/\/|data:image\/)/i.test(String(u || '').trim()) ? esc(u) : '');
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem('grimoire.' + k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('grimoire.' + k, JSON.stringify(v)); } catch { /* lleno */ } },
  };

  const GLYPH = { Book: '📕', Talk: '🎤', 'YT Video': '📺', 'YT channel': '📡', Compilation: '📚', Article: '📰', Web: '🌐', Notes: '📝', Sheet: '📊', Podcast: '🎧', Tool: '🔧', Engine: '⚙️', Course: '🎓', Database: '🗃️', ArtBook: '🎨' };
  const VERB = { Book: 'read', ArtBook: 'read', Article: 'read', Talk: 'watched', 'YT Video': 'watched', 'YT channel': 'watched', Podcast: 'listened to', Course: 'done' };
  const PAGE = 40;

  // ---------- Estado ----------
  let items = [];
  let byId = new Map();
  const f = { q: '', topic: '', type: '', register: '', by: '', mine: false };
  // Lo que el goblin ha escrito o comentado (goblin-notes.json, generado con "npm run grimoire")
  let goblin = { written: [], annotated: {} };
  const BY = { written: '✍ written by the goblin', notes: "✎ with the goblin's notes" };
  let sort = store.get('sort', 'az');
  let limit = PAGE;
  const open = new Set();
  const details = new Map();
  let mine = store.get('mine', {});   // { id: 'want' | 'read' } — marcas del VISITANTE, solo en su navegador

  // ---------- Puente (iframe del Worker; Neocities bloquea fetch externos) ----------
  const bridge = (() => {
    if (!CFG.bridgeUrl) return null;
    const origin = new URL(CFG.bridgeUrl).origin;
    const waiting = new Map();
    let seq = 0;
    const frame = document.createElement('iframe');
    frame.src = CFG.bridgeUrl;
    frame.hidden = true;
    frame.title = 'Grimoire bridge';
    let isReady = false;
    let ready = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('the bridge is not answering')), 15000);
      window.addEventListener('message', e => {
        if (e.origin !== origin || !e.data) return;
        if (e.data.type === 'tablon-bridge-ready') { clearTimeout(t); isReady = true; resolve(); ready = Promise.resolve(); return; }
        const w = waiting.get(e.data.id);
        if (w) { waiting.delete(e.data.id); w(e.data); }
      });
    });
    ready.catch(() => {});
    document.body.append(frame);
    return async path => {
      await (isReady ? null : ready);
      const res = await new Promise((resolve, reject) => {
        const id = ++seq;
        const t = setTimeout(() => { waiting.delete(id); reject(new Error('the grimoire took too long to answer')); }, 30000);
        waiting.set(id, data => { clearTimeout(t); resolve(data); });
        frame.contentWindow.postMessage({ type: 'tablon-request', id, method: 'GET', path }, origin);
      });
      if (res.status < 200 || res.status >= 300) throw new Error((res.data && res.data.message) || 'error ' + res.status);
      return res.data;
    };
  })();

  // ---------- Carga ----------
  async function loadGoblinNotes() {
    try {
      const r = await fetch('goblin-notes.json', { cache: 'no-cache' });
      if (r.ok) goblin = await r.json();
    } catch { /* sin notas: no pasa nada */ }
  }

  async function load() {
    await loadGoblinNotes();
    const cached = store.get('cache', null);
    if (cached && cached.items) setItems(cached.items);
    if (!bridge) return setStatus('The grimoire bridge is not configured.');
    try {
      const data = await bridge('/grimoire');
      setItems(data.items);
      store.set('cache', data);
      setStatus('');
    } catch (e) {
      setStatus(items.length ? 'Showing a saved copy (the grimoire is not answering right now).' : 'The grimoire is not answering: ' + e.message);
    }
  }

  function setItems(list) {
    const written = new Set(goblin.written || []);
    const ann = goblin.annotated || {};
    const arr = v => (Array.isArray(v) ? v : v ? [String(v)] : []);   // por si cambia el formato del Worker o la caché es vieja
    items = (Array.isArray(list) ? list : []).map(i => Object.assign(i, {
      topics: arr(i.topics), register: arr(i.register), engines: arr(i.engines),
    })).map(i => Object.assign(i, {
      written: written.has(i.id),
      annotated: i.id in ann && !written.has(i.id) && (i.status === 'Finished' || i.status === 'In progress'),
      excerpt: ann[i.id] || '',
      _hay: norm([i.name, i.type, i.topics.join(' '), i.register.join(' '), i.engines.join(' '), i.note].join(' ')),
    }));
    byId = new Map(items.map(i => [i.id, i]));
    $('#total-count').textContent = items.length;
    renderAll();
    if (pendingOpen && byId.has(pendingOpen)) { openReader(pendingOpen); }
    pendingOpen = null;
  }

  // ---------- Filtros ----------
  function filtered() {
    const words = norm(f.q).split(/\s+/).filter(Boolean);
    let list = items.filter(i =>
      (!f.topic || f.topic.split('|').some(t => i.topics.includes(t))) &&
      (!f.type || i.type === f.type) &&
      (!f.register || i.register.includes(f.register)) &&
      (!f.by || (f.by === 'written' ? i.written : i.annotated)) &&
      (!f.mine || mine[i.id]) &&
      words.every(w => i._hay.includes(w)));
    const rank = s => ({ 'Finished': 0, 'In progress': 1, 'Not started (priority)': 2, 'Not started': 3 }[s] ?? 4);
    if (sort === 'az') list.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'new') list.sort((a, b) => (b.added || '').localeCompare(a.added || ''));
    if (sort === 'notes') list.sort((a, b) => (b.written - a.written) || (b.annotated - a.annotated) || a.name.localeCompare(b.name));
    if (sort === 'goblin') list.sort((a, b) => rank(a.status) - rank(b.status) || (b.finished || '').localeCompare(a.finished || ''));
    // las recomendaciones siempre arriba
    list.sort((a, b) => (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0));
    return list;
  }

  function counts(key) {
    const m = new Map();
    for (const i of items) for (const v of [].concat(i[key] || [])) if (v) m.set(v, (m.get(v) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  // ---------- Render ----------
  function renderAll() {
    renderShelves();
    renderResults();
    renderSide();
    writeHash();
  }

  function shelf(el, key, filterKey, glyph) {
    const rows = counts(key);
    el.innerHTML = `<li><button class="shelf-btn${!f[filterKey] ? ' on' : ''}" data-k="${filterKey}" data-v="">all</button></li>` +
      rows.map(([v, n]) => `<li><button class="shelf-btn${f[filterKey] === v ? ' on' : ''}" data-k="${filterKey}" data-v="${esc(v)}">${glyph ? (GLYPH[v] || '📜') + ' ' : ''}${esc(v)} <span class="n">${n}</span></button></li>`).join('');
  }

  function renderShelves() {
    shelf($('#shelf-topics'), 'topics', 'topic');
    shelf($('#shelf-types'), 'type', 'type', true);
    shelf($('#shelf-register'), 'register', 'register');
    // Versión móvil: los estantes como desplegables encima de los resultados
    const fill = (sel, key, filterKey, label) => {
      const rows = counts(key);
      const cur = f[filterKey];
      sel.innerHTML = `<option value="">${label}</option>` +
        (cur && !rows.some(([v]) => v === cur) ? `<option value="${esc(cur)}">${esc(cur.split('|').join(' or '))}</option>` : '') +
        rows.map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (${n})</option>`).join('');
      sel.value = cur;
    };
    fill($('#m-topic'), 'topics', 'topic', 'every shelf');
    fill($('#m-type'), 'type', 'type', 'every kind');
    fill($('#m-register'), 'register', 'register', 'every flavour');
    const nW = items.filter(i => i.written).length, nA = items.filter(i => i.annotated).length;
    $('#m-by').innerHTML = `<option value="">every author</option><option value="written">✍ written by the goblin (${nW})</option><option value="notes">✎ with goblin's notes (${nA})</option>`;
    $('#m-by').value = f.by;
    $('#shelf-by').innerHTML = `<li><button class="shelf-btn${f.by === 'written' ? ' on' : ''}" data-k="by" data-v="written">✍ written by me <span class="n">${nW}</span></button></li>` +
      `<li><button class="shelf-btn${f.by === 'notes' ? ' on' : ''}" data-k="by" data-v="notes">✎ with my notes <span class="n">${nA}</span></button></li>`;
  }

  function goblinMark(i) {
    const verb = VERB[i.type] || 'been through';
    switch (i.status) {
      case 'Finished': return `<span class="gob done" title="Arturo's own progress">✓ the goblin has ${verb} this</span>`;
      case 'In progress': return `<span class="gob doing" title="Arturo's own progress">📖 the goblin is on it</span>`;
      case 'Not started (priority)': return `<span class="gob pile" title="Arturo's own progress">⏳ next on the goblin's pile</span>`;
      case 'Not started': return `<span class="gob pile" title="Arturo's own progress">📚 on the goblin's pile</span>`;
      default: return '';
    }
  }

  function cardHTML(i, opened) {
    const m = mine[i.id];
    return `<li class="card${opened ? ' open' : ''}${i.recommended ? ' rec' : ''}" data-id="${i.id}">
      <button class="card-head" aria-expanded="${opened}">
        <span class="glyph">${esc(i.icon || GLYPH[i.type] || '📜')}</span>
        <span class="card-main">
          <span class="card-name">${i.recommended ? '<span class="star" title="Recommended by the goblin">★</span> ' : ''}${esc(i.name)}</span>
          <span class="card-meta">${i.written ? '<span class="by by-written">✍ by the goblin</span> ' : i.annotated ? '<span class="by by-notes">✎ goblin\'s notes</span> ' : ''}${esc(i.type || 'scroll')}${i.topics.length ? ' · ' + i.topics.map(esc).join(', ') : ''}${i.engines.length ? ' · ' + i.engines.map(esc).join(', ') : ''}</span>
        </span>
        ${m ? `<span class="my-mark" title="Your mark">${m === 'read' ? '✓' : '☆'}</span>` : ''}
      </button>
    </li>`;
  }

  // ---------- Pintar el contenido de Notion (fiel a la página) ----------
  const COLORS = /^(gray|brown|orange|yellow|green|blue|purple|pink|red)(_background)?$/;
  // Enlaces escritos como texto (sin enlace en Notion): también clicables
  const URL_RE = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]}'])/g;
  function linkify(text) {
    return text.split(URL_RE).map((part, n) => n % 2
      ? `<a href="${esc(part)}" target="_blank" rel="noopener">${esc(part)}</a>`
      : esc(part)).join('');
  }
  function rt(arr) {
    return (arr || []).map(s => {
      let h = (s.h ? esc(s.x) : linkify(s.x)).replace(/\n/g, '<br>');
      if (s.code) h = `<code>${h}</code>`;
      if (s.b) h = `<b>${h}</b>`;
      if (s.i) h = `<i>${h}</i>`;
      if (s.s) h = `<s>${h}</s>`;
      if (s.u) h = `<u>${h}</u>`;
      if (s.k && COLORS.test(s.k)) h = `<span class="nc-${s.k}">${h}</span>`;
      if (s.h && /^https?:\/\//i.test(s.h)) h = `<a href="${esc(s.h)}" target="_blank" rel="noopener">${h}</a>`;
      return h;
    }).join('');
  }
  const ytId = u => { const m = String(u).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/); return m && m[1]; };
  function blocksHTML(blocks) {
    let out = '';
    for (let k = 0; k < blocks.length; k++) {
      const b = blocks[k];
      // listas: agrupar elementos seguidos del mismo tipo
      if (b.t === 'bulleted_list_item' || b.t === 'numbered_list_item' || b.t === 'to_do') {
        const tag = b.t === 'numbered_list_item' ? 'ol' : 'ul';
        let items = '';
        while (k < blocks.length && blocks[k].t === b.t) {
          const x = blocks[k];
          const box = x.t === 'to_do' ? `<span class="todo-box${x.on ? ' on' : ''}">${x.on ? '✓' : ''}</span>` : '';
          items += `<li${x.t === 'to_do' && x.on ? ' class="done"' : ''}>${box}${rt(x.r)}${x.c ? blocksHTML(x.c) : ''}</li>`;
          k++;
        }
        k--;
        out += `<${tag} class="${b.t === 'to_do' ? 'todo' : ''}">${items}</${tag}>`;
        continue;
      }
      out += blockHTML(b);
    }
    return out;
  }
  function blockHTML(b) {
    const kids = b.c ? blocksHTML(b.c) : '';
    const cap = b.cap && b.cap.length ? `<figcaption>${rt(b.cap)}</figcaption>` : '';
    switch (b.t) {
      case 'paragraph': return b.r.length || kids ? `<p>${rt(b.r)}</p>${kids ? `<div class="indent">${kids}</div>` : ''}` : '<p class="gap"></p>';
      case 'heading_1': case 'heading_2': case 'heading_3': {
        const tag = { heading_1: 'h3', heading_2: 'h4', heading_3: 'h5' }[b.t];
        return b.toggle ? `<details class="tgl"><summary><${tag}>${rt(b.r)}</${tag}></summary>${kids}</details>` : `<${tag}>${rt(b.r)}</${tag}>`;
      }
      case 'toggle': return `<details class="tgl"><summary>${rt(b.r)}</summary>${kids}</details>`;
      case 'quote': return `<blockquote>${rt(b.r)}${kids}</blockquote>`;
      case 'callout': return `<div class="callout"><span class="callout-icon">${esc(b.icon || '💡')}</span><div>${rt(b.r)}${kids}</div></div>`;
      case 'code': return `<pre><code>${b.r.map(s => esc(s.x)).join('')}</code></pre>`;
      case 'equation': return `<pre class="eq"><code>${esc(b.x)}</code></pre>`;
      case 'divider': return '<div class="flourish">❦</div>';
      case 'image': return `<figure><img src="${safeSrc(b.u)}" alt="" loading="lazy">${cap}</figure>`;
      case 'video': case 'embed': {
        const id = ytId(b.u);
        if (id) return `<figure class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="video" loading="lazy" allowfullscreen></iframe>${cap}</figure>`;
        return `<a class="bookmark" href="${safeUrl(b.u)}" target="_blank" rel="noopener"><span>➶ ${esc(prettyUrl(b.u))}</span>${b.cap && b.cap.length ? `<small>${rt(b.cap)}</small>` : ''}</a>`;
      }
      case 'bookmark': return `<a class="bookmark" href="${safeUrl(b.u)}" target="_blank" rel="noopener"><span>➶ ${esc(prettyUrl(b.u))}</span><small>${b.cap && b.cap.length ? rt(b.cap) : esc(b.u)}</small></a>`;
      case 'file': return `<p><a href="${safeUrl(b.u)}" target="_blank" rel="noopener">📎 ${esc(b.name || 'file')}</a></p>`;
      case 'page': return `<p class="subpage">📄 ${esc(b.x)}</p>`;
      case 'table': {
        const rows = (b.c || []).filter(r => r.t === 'table_row');
        return `<div class="table-wrap"><table>${rows.map((r, n) => `<tr>${r.cells.map(c => n === 0 && b.head ? `<th>${rt(c)}</th>` : `<td>${rt(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
      }
      case 'column_list': return `<div class="cols">${(b.c || []).map(col => `<div>${col.c ? blocksHTML(col.c) : ''}</div>`).join('')}</div>`;
      case 'column': case 'group': return kids;
      default: return '';
    }
  }

  // Formato antiguo del Worker (enlaces + párrafos), por si aún no está actualizado
  function legacyHTML(d) {
    return (d.text || []).map(t => `<p>${esc(t)}</p>`).join('') +
      ((d.links || []).length ? `<ul>${d.links.map(l => `<li><a href="${safeUrl(l.url)}" target="_blank" rel="noopener">➶ ${esc(l.label || prettyUrl(l.url))}</a></li>`).join('')}</ul>` : '');
  }

  // ---------- El pergamino desenrollado ----------
  let readerId = null, readerDrawn = false;
  function openReader(id, drawn = false) {
    const i = byId.get(id);
    if (!i) return;
    readerId = id;
    readerDrawn = drawn;
    renderReader();
    const r = $('#reader');
    r.hidden = false;
    r.classList.remove('rolled');
    void r.offsetWidth;            // reinicia la animación de desenrollar
    r.classList.add('unroll');
    document.body.classList.add('reading');
    $('#reader-sheet').scrollTop = 0;
    if (!details.has(id)) fetchDetail(id);
    writeHash();
  }
  function closeReader() {
    const r = $('#reader');
    r.classList.remove('unroll');
    r.hidden = true;
    document.body.classList.remove('reading');
    readerId = null;
    writeHash();
  }
  function renderReader() {
    const i = byId.get(readerId);
    if (!i) return;
    const d = details.get(i.id);
    const m = mine[i.id];
    const verb = VERB[i.type] || 'been through';
    const kicker = readerDrawn ? '✦ the scroll you drew ✦' : i.written ? '✍ written by the goblin' : i.annotated ? "✎ with the goblin's notes" : `${GLYPH[i.type] || '📜'} ${esc(i.type || 'scroll')}`;
    let content;
    if (!d) content = '<p class="loading">unrolling the scroll…</p>';
    else if (d.error) content = `<p class="loading">couldn't unroll this one (${esc(d.error)}).</p>`;
    else if (d.blocks) content = d.blocks.length ? blocksHTML(d.blocks) : '<p class="loading">This scroll has no words inside, only its name on the shelf.</p>';
    else content = legacyHTML(d);
    const notion = CFG.notionPublicBase ? `<a href="${esc(CFG.notionPublicBase + i.id)}" target="_blank" rel="noopener">view in Notion ↗</a>` : '';
    $('#reader-body').innerHTML = `
      <div class="r-kicker">${kicker}</div>
      <h2 class="r-title">${i.recommended ? '<span class="star" title="Recommended by the goblin">★</span> ' : ''}${esc(i.name)}</h2>
      <div class="r-meta">${esc(i.type || 'scroll')}${i.topics.length ? ' · ' + i.topics.map(esc).join(', ') : ''}${i.engines.length ? ' · ' + i.engines.map(esc).join(', ') : ''}</div>
      <div class="r-tags">${goblinMark(i)} ${i.register.map(r => `<span class="tag">${esc(r)}</span>`).join('')}</div>
      ${i.note ? `<p class="note">“${esc(i.note)}” <span class="who">— the goblin</span></p>` : ''}
      <div class="flourish">❦</div>
      <div class="notion">${content}</div>
      ${d && d.truncated ? `<p class="loading">This scroll goes on… ${notion ? 'continue reading in Notion.' : ''}</p>` : ''}
      <div class="flourish">❦</div>
      <div class="r-actions" data-id="${i.id}">
        <button class="mark${m === 'want' ? ' on' : ''}" data-mark="want">☆ want to ${VERB[i.type] === 'watched' ? 'watch' : VERB[i.type] === 'listened to' ? 'listen' : 'read'}</button>
        <button class="mark${m === 'read' ? ' on' : ''}" data-mark="read">✓ I've ${verb} it</button>
        ${notion}
        ${readerDrawn ? '<button class="link" id="draw-again">draw another</button>' : ''}
      </div>`;
  }

  const HOSTS = { 'youtube.com': 'watch on YouTube', 'youtu.be': 'watch on YouTube', 'gdcvault.com': 'watch on the GDC Vault', 'amazon.com': 'find it on Amazon', 'amazon.es': 'find it on Amazon', 'goodreads.com': 'see it on Goodreads', 'docs.google.com': 'open the document', 'github.com': 'open on GitHub', 'itch.io': 'open on itch.io', 'store.steampowered.com': 'open on Steam', 'open.spotify.com': 'listen on Spotify' };
  function prettyUrl(u) {
    try { const x = new URL(u); const h = x.hostname.replace(/^www\./, ''); const known = HOSTS[h] || (h.endsWith('.itch.io') && HOSTS['itch.io']); if (known) return known; return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.slice(0, 40) + (x.pathname.length > 40 ? '…' : '') : ''); } catch { return u; }
  }

  function renderResults() {
    const list = filtered();
    $('#results').innerHTML = list.slice(0, limit).map(i => cardHTML(i, open.has(i.id))).join('');
    $('#more').hidden = list.length <= limit;
    $('#more').textContent = `unroll more scrolls… (${list.length - limit} left)`;
    const chips = [];
    if (f.q) chips.push(['q', `“${f.q}”`]);
    if (f.topic) chips.push(['topic', f.topic.split('|').join(' or ')]);
    if (f.type) chips.push(['type', f.type]);
    if (f.register) chips.push(['register', f.register]);
    if (f.by) chips.push(['by', BY[f.by]]);
    if (f.mine) chips.push(['mine', 'your shelf']);
    $('#active-filters').innerHTML = `<b>${list.length}</b> scroll${list.length === 1 ? '' : 's'}` +
      chips.map(([k, v]) => ` <button class="chip" data-clear="${k}" title="remove filter">${esc(v)} ✕</button>`).join('');
    if (items.length && !list.length) $('#results').innerHTML = `<li class="empty">No scroll matches that… try another word, or <button class="link" data-clear="all">clear the filters</button>.</li>`;
    for (const id of open) if (!details.has(id)) fetchDetail(id);
    renderSpotlight();
  }

  // "From the Goblin's Desk": 1 escrito + 2 comentados al azar, solo cuando no hay filtros
  let spotIds = null;
  function renderSpotlight() {
    const box = $('#spotlight');
    const idle = !f.q && !f.topic && !f.type && !f.register && !f.by && !f.mine;
    const W = items.filter(i => i.written), A = items.filter(i => i.annotated && i.excerpt);
    if (!idle || !(W.length + A.length)) { box.hidden = true; return; }
    const pick = (arr, n) => {   // Fisher–Yates: barajado sin sesgo
      const a = [...arr];
      for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; }
      return a.slice(0, n);
    };
    if (!spotIds || !spotIds.every(id => byId.has(id))) spotIds = [...pick(W, 1), ...pick(A, 3 - Math.min(1, W.length))].map(i => i.id);
    box.hidden = false;
    box.innerHTML = `<div class="spot-head"><span>From the Goblin's Desk</span><button class="link" id="spot-shuffle">shuffle</button></div>
      <p class="spot-sub">Things I wrote myself, and scrolls I left notes in.</p>
      <div class="spot-grid">${spotIds.map(id => byId.get(id)).map(i => `
        <button class="spot" data-show="${esc(i.id)}">
          <span class="by ${i.written ? 'by-written' : 'by-notes'}">${i.written ? '✍ by the goblin' : "✎ goblin's notes"}</span>
          <span class="spot-name">${esc(i.icon || GLYPH[i.type] || '📜')} ${esc(i.name)}</span>
          <span class="spot-ex">${i.excerpt ? '“' + esc(i.excerpt) + '”' : esc(i.topics.join(', '))}</span>
        </button>`).join('')}</div>
      <p class="spot-more"><button class="link" data-k="by" data-v="written">all ${W.length} written by me</button> · <button class="link" data-k="by" data-v="notes">all ${items.filter(i => i.annotated).length} with my notes</button></p>`;
  }

  function renderSide() {
    // selects del sorteo
    const fill = (sel, rows, first) => {
      const cur = sel.value;
      sel.innerHTML = `<option value="">${first}</option>` + rows.map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (${n})</option>`).join('');
      sel.value = cur;
    };
    fill($('#draw-topic'), counts('topics'), 'any topic');
    fill($('#draw-type'), counts('type'), 'anything');

    // picks: recomendados, o lo último que ha terminado el goblin
    let picks = items.filter(i => i.recommended);
    if (picks.length) $('#picks-title').textContent = "Goblin's Picks";
    else {
      $('#picks-title').textContent = 'Lately Finished';
      picks = items.filter(i => i.status === 'Finished').sort((a, b) => (b.finished || b.added || '').localeCompare(a.finished || a.added || ''));
    }
    $('#picks').innerHTML = picks.slice(0, 6).map(pickHTML).join('') || '<li class="soft">nothing yet</li>';
    $('#fresh').innerHTML = [...items].sort((a, b) => (b.added || '').localeCompare(a.added || '')).slice(0, 6).map(pickHTML).join('');

    const want = Object.values(mine).filter(v => v === 'want').length;
    const read = Object.values(mine).filter(v => v === 'read').length;
    $('#mine').innerHTML = `<p>☆ <b>${want}</b> to check out<br>✓ <b>${read}</b> done</p>` +
      (want + read ? `<button class="link" id="show-mine">${f.mine ? 'show everything' : 'show my shelf'}</button>` : '') +
      `<p class="soft">Your marks live only in this browser.</p>`;
  }

  const pickHTML = i => `<li><button class="pick" data-show="${esc(i.id)}">${esc(i.icon || GLYPH[i.type] || '📜')} ${esc(i.name)}</button></li>`;

  function showDrawn(i, again) { openReader(i.id, again); }

  async function fetchDetail(id) {
    details.set(id, null);
    try {
      if (!bridge) throw new Error('the grimoire bridge is not configured');
      details.set(id, await bridge('/grimoire/item/' + id));
    } catch (e) {
      details.set(id, { error: e.message, links: [], text: [] });
    }
    if (readerId === id) renderReader();
  }

  function refreshCard(id) {
    const i = byId.get(id);
    if (!i) return;
    document.querySelectorAll(`.card[data-id="${id}"]`).forEach(card => {
      card.outerHTML = cardHTML(i, open.has(id));
    });
  }

  // ---------- URL (#topic=Narrative&type=Book&q=...&open=id) ----------
  let pendingOpen = null;
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    f.q = p.get('q') || '';
    f.topic = p.get('topic') || '';
    f.type = p.get('type') || '';
    f.register = p.get('register') || '';
    f.by = p.get('by') || '';
    $('#q').value = f.q;
    pendingOpen = p.get('open') || null;
  }
  function writeHash() {
    const p = new URLSearchParams();
    for (const k of ['q', 'topic', 'type', 'register', 'by']) if (f[k]) p.set(k, f[k]);
    if (readerId) p.set('open', readerId);
    const h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }

  function setStatus(t) { $('#status').textContent = t; $('#status').hidden = !t; }

  // ---------- Eventos ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.id === 'spot-shuffle') { spotIds = null; return renderSpotlight(); }
    if (t.classList.contains('shelf-btn') || (t.dataset.k && t.closest('.spotlight'))) {
      const k = t.dataset.k, v = t.dataset.v;
      f[k] = f[k] === v ? '' : v;
      limit = PAGE;
      return renderAll();
    }
    if (t.dataset.clear) {
      if (t.dataset.clear === 'all') { f.q = f.topic = f.type = f.register = f.by = ''; f.mine = false; $('#q').value = ''; }
      else if (t.dataset.clear === 'mine') f.mine = false;
      else { f[t.dataset.clear] = ''; if (t.dataset.clear === 'q') $('#q').value = ''; }
      limit = PAGE;
      return renderAll();
    }
    if (t.classList.contains('card-head')) return openReader(t.closest('.card').dataset.id);
    if (t.id === 'reader-close') return closeReader();
    if (t.dataset.mark) {
      const id = t.closest('[data-id]').dataset.id;
      mine[id] = mine[id] === t.dataset.mark ? undefined : t.dataset.mark;
      if (!mine[id]) delete mine[id];
      store.set('mine', mine);
      refreshCard(id);
      if (readerId === id) renderReader();
      return renderSide();
    }
    if (t.dataset.show) return showDrawn(byId.get(t.dataset.show), false);
    if (t.hasAttribute('data-close-drawn')) { $('#drawn').hidden = true; return; }
    if (t.id === 'draw' || t.id === 'draw-again') return draw();
    if (t.id === 'show-mine') { f.mine = !f.mine; limit = PAGE; return renderAll(); }
    if (t.id === 'more') { limit += PAGE; return renderResults(); }
  });

  function draw() {
    const topic = $('#draw-topic').value, type = $('#draw-type').value;
    const pool = items.filter(i => (!topic || i.topics.includes(topic)) && (!type || i.type === type));
    if (!pool.length) {
      $('#drawn').hidden = false;
      $('#drawn').innerHTML = `<div class="drawn-head"><span>No scroll of that kind on that shelf.</span><button class="link" data-close-drawn>✕</button></div>`;
      return;
    }
    showDrawn(pool[Math.floor(Math.random() * pool.length)], true);
  }

  [['#m-topic', 'topic'], ['#m-type', 'type'], ['#m-register', 'register'], ['#m-by', 'by']].forEach(([sel, k]) => {
    $(sel).addEventListener('change', () => { f[k] = $(sel).value; limit = PAGE; renderAll(); });
  });
  // Azar entre lo que se está viendo ahora mismo
  $('#m-random').addEventListener('click', () => {
    const pool = filtered();
    if (pool.length) showDrawn(pool[Math.floor(Math.random() * pool.length)], true);
  });
  if (window.matchMedia('(min-width: 861px)').matches) $('#howto').open = true;

  let typing;
  $('#q').addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => { f.q = $('#q').value.trim(); limit = PAGE; renderAll(); }, 180);
  });
  $('#seek').addEventListener('submit', e => { e.preventDefault(); f.q = $('#q').value.trim(); limit = PAGE; renderAll(); });
  $('#sort').value = sort;
  $('#sort').addEventListener('change', () => { sort = $('#sort').value; store.set('sort', sort); renderResults(); });
  window.addEventListener('hashchange', () => {
    readHash();
    renderAll();
    if (pendingOpen && pendingOpen !== readerId && byId.has(pendingOpen)) openReader(pendingOpen);
    else if (!pendingOpen && readerId) closeReader();
    pendingOpen = null;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && readerId) closeReader(); });
  $('#reader').addEventListener('click', e => { if (e.target.classList.contains('reader-backdrop')) closeReader(); });

  if (CFG.background) document.body.style.backgroundImage = `url("${CFG.background}")`;
  if (CFG.homeUrl) $('#home-link').href = CFG.homeUrl;
  readHash();
  load();
})();
