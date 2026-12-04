// El Tablón del Pueblo — lógica de la app.
// Pergaminos locales (localStorage) o enlazados a Notion vía el servidor local.

const $ = sel => document.querySelector(sel);
const LS = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('tablon.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => {
    try { localStorage.setItem('tablon.' + k, JSON.stringify(v, (key, val) => (key.startsWith('_') ? undefined : val))); }
    catch (e) { console.warn('Mission Board: could not save', k, e); }   // cuota llena o almacenamiento bloqueado
  },
};

const uid = () => 'l' + Math.random().toString(36).slice(2, 10);
const todo = (text, checked = false, children = []) => ({ kind: 'todo', id: uid(), text, checked, children });

// ---------- Estado ----------
let scrolls = LS.get('scrolls', null) || [{
  id: uid(), name: "Today's Quests", type: 'local', items: [
    todo("Forge the blacksmith's sword", false, [todo('Mine some iron ore'), todo('Stoke the forge', true)]),
    todo('Deliver the letter to the tower wizard'),
    todo('Chase off the boar scaring the chickens', true),
  ],
}];
let activeId = LS.get('active', scrolls[0].id);
let collapsed = new Set(LS.get('collapsed', []));
let hideDone = LS.get('hideDone', false);
let notionEnabled = false;
let pending = 0;          // operaciones de Notion en vuelo (bloquean el refresco)
let lastRefresh = 0;
let view = LS.get('view', 'scroll');  // 'scroll' = un pergamino | 'overview' = vista de pájaro

// Lo que se muestra: cada pergamino, o —si está "separado por desplegables"— un pergamino por desplegable.
let viewList = [];
const sourceOf = s => s._source || s;
const current = () => viewList.find(s => s.id === activeId) || viewList[0] || scrolls[0];
const hasToggles = s => (s.items || []).some(n => n.kind === 'section' && n.toggle);

function rebuildViews() {
  viewList = [];
  for (const s of scrolls) {
    if (s.type !== 'notion' || !s.split || !hasToggles(s)) { viewList.push(s); continue; }
    let label = '';
    const loose = [];
    for (const n of s.items) {
      if (n.kind === 'section' && n.toggle) {
        // Un enlace/nota justo encima (p. ej. "Produ Ludus") da contexto al nombre.
        const name = [label, n.text.trim().replace(/:$/, '')].filter(Boolean).join(' · ') || 'Untitled';
        n.children = n.children || [];
        viewList.push({ id: s.id + '::' + n.id, name, type: 'notion', notionId: s.notionId, anchor: n.id, container: n.id, items: n.children, _source: s });
        label = '';
      } else if (n.kind === 'note' && !(n.children && n.children.length) && !n.warn) {
        label = n.text.trim();
      } else {
        loose.push(n);
        label = '';
      }
    }
    if (loose.some(n => n.kind !== 'note')) {
      viewList.push({ id: s.id + '::otras', name: s.name + ' · other', type: 'notion', notionId: s.notionId, container: s.container, items: loose, _source: s });
    }
  }
}

function setSplit(src, on) {
  src.split = on;
  rebuildViews();
  const first = viewList.find(v => sourceOf(v) === src);
  activeId = first ? first.id : src.id;
  save();
  renderTabs();
  view === 'overview' ? renderOverview() : render();
  Sound.indent();
}
const isNotion = () => current().type === 'notion';

function save() {
  LS.set('scrolls', scrolls.map(s => (s.type === 'notion' ? { ...s, items: undefined } : s)));
  LS.set('active', activeId);
  for (const x of scrolls) if (x.type === 'notion' && x.items) LS.set('cache.' + x.id, x.items);
  LS.set('view', view);
}

// ---------- Árbol ----------
function locate(node, list = current().items, parent = null) {
  for (let i = 0; i < list.length; i++) {
    if (list[i] === node) return { list, index: i, parent };
    const r = locate(node, list[i].children || [], list[i]);
    if (r) return r;
  }
  return null;
}
function walk(list, fn) { for (const n of list) { fn(n); walk(n.children || [], fn); } }
function stats(s = current()) {
  let total = 0, done = 0;
  walk(s.items || [], n => { if (n.kind === 'todo') { total++; if (n.checked) done++; } });
  return { total, done };
}

// ---------- API Notion ----------
// Adaptador hacia NotionClient (notion.js), que corre en el navegador.
async function api(path, body) {
  if (!NotionClient.ready) throw new Error('the Notion bridge is not set up on this site');
  if (path.startsWith('tree?root=')) return NotionClient.tree(decodeURIComponent(path.slice(10)));
  switch (path) {
    case 'toggle': return NotionClient.toggle(body.id, body.checked);
    case 'text': return NotionClient.text(body.id, body.text);
    case 'add': return NotionClient.add(body.parent, body.after, body.text);
    case 'delete': return NotionClient.remove(body.id);
    case 'move': return NotionClient.move(body.id, body.parent, body.after);
  }
  throw new Error('unknown operation: ' + path);
}

// La llave de Notion de cada visitante se guarda solo en su navegador.
let notionMode = null;      // 'local' | 'bridge' | null
let envToken = false;       // el servidor local tiene NOTION_TOKEN en .env
const savedToken = () => LS.get('notionToken', '');
function refreshNotionEnabled() { notionEnabled = !!notionMode && (!!savedToken() || envToken); }

// Ejecuta una operación contra Notion sin bloquear la UI.
function sync(label, fn) {
  pending++;
  return fn()
    .catch(e => { setStatus(`Could not ${label}: ${e.message}`, true); setTimeout(() => refresh(true), 1500); })
    .finally(() => { pending--; });
}

async function refresh(force = false, s = current()) {
  s = sourceOf(s);
  if (s.type !== 'notion') return;
  const editing = document.activeElement && document.activeElement.classList.contains('text');
  if (!force && (pending > 0 || editing)) return;
  if (pending > 0) return setTimeout(() => refresh(force, s), 800);
  setStatus('Sending the messenger ravens…');
  try {
    const data = await api('tree?root=' + encodeURIComponent(s.notionId));
    if (pending > 0 || !scrolls.includes(s)) return;
    s.items = data.items;
    s.container = data.container;
    if (data.title && !s.customName) s.name = data.title;
    rebuildViews();
    const mine = sourceOf(current()) === s;
    if (mine) lastRefresh = Date.now();
    save();
    if (view === 'overview') renderOverview();
    else if (mine) render();
    renderTabs();
    setStatus('');
  } catch (e) {
    setStatus('Notion is not answering: ' + e.message, true);
  }
}

// ---------- Render ----------
const CHECK_SVG = `<svg viewBox="0 0 24 24"><path class="box" d="M3.2 3.6 Q12 2.6 20.6 3.3 Q21.3 12 20.7 20.5 Q12 21.4 3.4 20.8 Q2.7 12 3.2 3.6Z"/><path class="mark" d="M5.5 12.5 L10 17.5 L22 2.5"/></svg>`;

function render(focusNode = null) {
  const s = current();
  const ul = $('#tasks');
  ul.innerHTML = '';
  ul.classList.toggle('hide-done', hideDone);
  buildList(s.items || [], ul);

  const title = $('#scroll-title');
  title.textContent = s.name;
  title.contentEditable = s.type === 'local' || s.customName ? 'plaintext-only' : 'false';

  const meta = $('#scroll-meta');
  meta.innerHTML = '';
  if (s.type === 'notion') {
    const src = sourceOf(s);
    meta.append(span('🪶 Synced with Notion'), btn('refresh', () => refresh(true)),
      btn('open in Notion', () => window.open('https://www.notion.so/' + s.notionId.replace(/-/g, '') + (s.anchor ? '#' + s.anchor.replace(/-/g, '') : ''), '_blank')));
    if (src.split || hasToggles(src)) {
      meta.append(btn(src.split ? 'merge into one scroll' : 'split by toggles', () => setSplit(src, !src.split)));
    }
  } else {
    meta.append(span('Local scroll'));
  }
  meta.append(btn('tear off the board', removeScroll));
  $('#btn-add').hidden = s.type === 'notion' && !s.container;
  updateProgress();

  if (focusNode) focusText(focusNode);
}

function span(t) { const e = document.createElement('span'); e.textContent = t; return e; }
function btn(t, fn) { const e = document.createElement('button'); e.textContent = t; e.onclick = fn; return e; }

function buildList(list, ul, depth = 0) {
  for (const node of list) {
    const li = document.createElement('li');
    li._node = node;
    li.className = node.kind + (node.checked ? ' done' : '') + (node.level ? ' lvl' + node.level : '') +
      (node.warn ? ' warn' : '') + (node.link ? ' link' : '') + (node._busy ? ' busy' : '');
    const hasKids = node.children && node.children.length > 0;
    const closed = collapsed.has(node.id);

    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<button class="fold${hasKids ? ' has' : ''}${closed ? ' closed' : ''}" tabindex="-1" title="Fold">▼</button>`;
    if (node.kind === 'todo') {
      row.insertAdjacentHTML('beforeend', `<button class="check" title="Complete quest">${CHECK_SVG}</button>`);
    }
    const text = document.createElement('div');
    text.className = 'text';
    text.textContent = node.text;
    if (node.kind === 'todo') { text.contentEditable = 'plaintext-only'; text.spellcheck = false; }
    row.append(text);

    const tools = document.createElement('div');
    tools.className = 'row-tools';
    if (node.kind === 'todo' || node.kind === 'section') {
      tools.insertAdjacentHTML('beforeend', `<button data-act="sub" title="${node.kind === 'todo' ? 'Add subquest' : 'Add quest here'}">＋</button>`);
    }
    // En pantallas táctiles no hay tecla Tab: botones para meter/sacar de nivel
    if (node.kind === 'todo') {
      if (list.indexOf(node) > 0) tools.insertAdjacentHTML('beforeend', `<button data-act="in" class="touch-only" title="Make it a subquest of the one above">⇥</button>`);
      if (depth > 0) tools.insertAdjacentHTML('beforeend', `<button data-act="out" class="touch-only" title="Move it out a level">⇤</button>`);
      tools.insertAdjacentHTML('beforeend', `<button data-act="del" title="Burn quest">🔥</button>`);
    }
    row.append(tools);
    li.append(row);

    if (hasKids && !closed) {
      const sub = document.createElement('ul');
      sub.className = 'tasks';
      buildList(node.children, sub, depth + 1);
      li.append(sub);
    }
    ul.append(li);
  }
}

function liOf(node) {
  for (const li of document.querySelectorAll('#tasks li')) if (li._node === node) return li;
  return null;
}

function focusText(node, atStart = false) {
  const li = liOf(node);
  const el = li && li.querySelector(':scope > .row .text');
  if (!el) return;
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(atStart);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function updateProgress() {
  const { total, done } = stats();
  $('#progress-bar').style.width = total ? (done / total) * 100 + '%' : '0';
  updateLog();
}

// Barra lateral: resumen de misiones de este y de todos los pergaminos.
function updateLog() {
  const el = $('#quest-log');
  if (!el) return;
  const cur = stats();
  let all = 0, allDone = 0;
  for (const s of scrolls) { const st = stats(s); all += st.total; allDone += st.done; }
  const pct = cur.total ? Math.round((cur.done / cur.total) * 100) : 0;
  el.innerHTML = view === 'overview'
    ? `<p><b>${allDone}</b> of <b>${all}</b> quests done</p><p>across <b>${viewList.length}</b> scrolls</p>`
    : `<p class="log-name">${esc(current().name)}</p><p><b>${cur.done}</b> of <b>${cur.total}</b> done (${pct}%)</p><p class="log-all">all scrolls: ${allDone} / ${all}</p>`;
}

// Adornos y blinkies opcionales definidos en config.js
function renderDecor() {
  const cfg = window.TABLON_CONFIG || {};
  const item = b => (typeof b === 'string' ? { src: b } : b);
  const blinkies = (cfg.blinkies || []).map(item);
  if (blinkies.length) {
    $('#blinkies-box').hidden = false;
    $('#blinkies').innerHTML = blinkies.map(b => {
      const img = `<img src="${esc(b.src)}" alt="${esc(b.alt || '')}" loading="lazy">`;
      return b.href ? `<a href="${esc(b.href)}" target="_blank" rel="noopener">${img}</a>` : img;
    }).join('');
  }
  // Barra de navegación de la web (solo en la versión publicada)
  const nav = cfg.siteNav;
  if (nav && nav.links) {
    const bar = $('#sitebar');
    bar.innerHTML = (nav.back ? `<a class="back-home" href="${esc(nav.back.href)}">« ${esc(nav.back.label)}</a>` : '<span></span>') +
      '<span class="sitelinks">' + nav.links.map(l => l.current ? `<b>${esc(l.label)}</b>` :
        `<a href="${esc(l.href)}"${/^https?:/.test(l.href) ? ' target="_blank" rel="noopener"' : ''}>${esc(l.label)}</a>`).join(' · ') + '</span>';
    bar.hidden = false;
  }
  $('#decor').innerHTML = (cfg.decor || []).map(item)
    .map((d, i) => `<img class="deco deco-${i}" src="${esc(d.src)}" alt="" style="${esc(d.style || '')}">`).join('');
}

function renderTabs() {
  const nav = $('#tabs');
  nav.innerHTML = '';
  viewList.forEach((s, i) => {
    const b = document.createElement('button');
    b.className = 'tab' + (s.id === activeId && view === 'scroll' ? ' active' : '');
    b.style.setProperty('--tilt', ((i * 37) % 7 - 3) * 0.8 + 'deg');
    b.textContent = s.name;
    if (s.type === 'notion') b.insertAdjacentHTML('beforeend', '<span class="tag">🪶</span>');
    b.onclick = () => switchTo(s.id);
    nav.append(b);
  });
  const add = document.createElement('button');
  add.className = 'tab add';
  add.textContent = '+ pin a new scroll';
  add.title = 'Pin a new scroll';
  add.onclick = openDialog;
  nav.append(add);
}

let statusTimer;
function setStatus(msg, error = false) {
  const el = $('#status');
  el.textContent = msg;
  el.classList.toggle('error', error);
  clearTimeout(statusTimer);
  if (error) statusTimer = setTimeout(() => { el.textContent = ''; }, 8000);
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- Operaciones ----------
function toggle(node, s = current()) {
  node.checked = !node.checked;
  const li = view === 'scroll' ? liOf(node) : null;
  if (li) li.classList.toggle('done', node.checked);
  node.checked ? Sound.check() : Sound.uncheck();
  if (view === 'scroll') updateProgress();
  save();
  if (s.type === 'notion') sync('mark the quest', async () => { await node._ready; await api('toggle', { id: node.id, checked: node.checked }); });

  if (node.checked) {
    const { total, done } = stats(s);
    if (total > 0 && done === total) {
      setTimeout(() => { Sound.fanfare(); toast('⚔ Quest Complete! ⚔'); }, 350);
    }
  }
  if (view === 'overview') setTimeout(renderOverview, 450);
  else if (hideDone && node.checked) setTimeout(() => render(), 750);
}

function newTodo(parentId) {
  const n = todo('');
  if (isNotion()) n.parent = parentId;
  return n;
}

// Crea en Notion y guarda la promesa para que otras operaciones esperen al id real.
function createInNotion(n, parent, after) {
  n._ready = new Promise(resolve => {
    sync('create the quest', async () => {
      const res = await api('add', { parent, after, text: n.text });
      n.id = res.id;
      n.parent = parent;
      n._created = true;
    }).finally(resolve);
  });
}

async function addAfter(node) {
  const loc = locate(node);
  if (!loc) return;
  const n = newTodo(node.parent);
  loc.list.splice(loc.index + 1, 0, n);
  Sound.add();
  render(n);
  save();
  if (isNotion()) { await node._ready; createInNotion(n, node.parent, node.id); }
}

async function addChild(node) {
  const s = current();
  let n;
  if (node.kind === 'section' && !node.toggle && isNotion()) {
    // Encabezado normal de Notion: no tiene hijos, la misión va justo debajo.
    return addAfter(node);
  }
  n = newTodo(node.id);
  node.children = node.children || [];
  node.children.push(n);
  collapsed.delete(node.id);
  LS.set('collapsed', [...collapsed]);
  Sound.add();
  render(n);
  save();
  if (isNotion()) { await node._ready; createInNotion(n, node.id); }
}

function addRoot() {
  const s = current();
  const n = newTodo(s.container);
  s.items = s.items || [];
  s.items.push(n);
  Sound.add();
  render(n);
  save();
  if (isNotion()) createInNotion(n, s.container);
}

async function remove(node, focusPrev = false) {
  const loc = locate(node);
  if (!loc) return;
  const count = n => (n.children || []).reduce((a, c) => a + 1 + count(c), 0);
  const kids = count(node);
  if (kids && !confirm(`Burn this quest and its ${kids} subquest${kids > 1 ? 's' : ''}?` + (isNotion() ? ' They will go to the Notion trash.' : ' This cannot be undone.'))) return;
  const prev = loc.index > 0 ? lastVisible(loc.list[loc.index - 1]) : loc.parent;
  loc.list.splice(loc.index, 1);
  Sound.remove();
  render(focusPrev && prev && prev.kind === 'todo' ? prev : null);
  save();
  if (isNotion()) sync('delete the quest', async () => { await node._ready; await api('delete', { id: node.id }); });
}

function lastVisible(node) {
  while (node.children && node.children.length && !collapsed.has(node.id)) node = node.children[node.children.length - 1];
  return node;
}

async function move(node, newList, newIndex, notionParent, afterNode) {
  const loc = locate(node);
  loc.list.splice(loc.index, 1);
  newList.splice(newIndex, 0, node);
  Sound.indent();
  if (!isNotion()) { render(node); save(); return; }
  node._busy = true;
  render(node);
  await node._ready;
  if (afterNode) await afterNode._ready;
  await sync('move the quest', async () => {
    const res = await api('move', { id: node.id, parent: notionParent, after: afterNode ? afterNode.id : undefined });
    node.id = res.id;
    node.parent = notionParent;
  });
  node._busy = false;
  // Los hijos se recrearon con ids nuevos: releemos el árbol.
  const editing = document.activeElement;
  await refresh(true);
  if (editing && editing.classList.contains('text')) {
    const again = findById(node.id);
    if (again) focusText(again);
  }
}

function findById(id) {
  let found = null;
  walk(current().items || [], n => { if (!found && n.id === id) found = n; });
  return found;
}

function indent(node) {
  const loc = locate(node);
  if (!loc || loc.index === 0) return;
  const prev = loc.list[loc.index - 1];
  const canHold = prev.kind === 'todo' || (prev.kind === 'section' && (prev.toggle || !isNotion()));
  if (!canHold || prev._busy) return;
  prev.children = prev.children || [];
  const after = prev.children[prev.children.length - 1];
  collapsed.delete(prev.id);
  move(node, prev.children, prev.children.length, prev.id, after);
}

function outdent(node) {
  const loc = locate(node);
  if (!loc || !loc.parent) return;
  const parent = loc.parent;
  const outer = locate(parent);
  move(node, outer.list, outer.index + 1, parent.parent, parent);
}

// Edición de texto: guardado local inmediato; en Notion, con debounce.
function editText(node, text) {
  node.text = text;
  save();
  if (!isNotion()) return;
  clearTimeout(node._t);
  node._t = setTimeout(() => flushText(node), 700);
}
function flushText(node) {
  clearTimeout(node._t);
  if (!isNotion() || node._sent === node.text) return;
  node._sent = node.text;
  sync('save the text', async () => { await node._ready; await api('text', { id: node.id, text: node.text }); });
}

// ---------- Vista de pájaro: todos los pergaminos en el tablón ----------
function applyView() {
  $('#scroll').hidden = view !== 'scroll';
  $('#overview').hidden = view !== 'overview';
  $('#btn-overview').classList.toggle('on', view === 'overview');
  $('#btn-overview').textContent = view === 'overview' ? 'back to the scroll' : 'the map';
  $('#btn-overview').title = view === 'overview' ? 'Back to the scroll' : "Bird's-eye view of the board";
}

function setView(v) {
  view = v;
  applyView();
  save();
  renderTabs();
  if (v === 'overview') {
    for (const s of scrolls) if (s.type === 'notion' && !s.items) s.items = LS.get('cache.' + s.id, []);
    rebuildViews();
    renderOverview();
    scrolls.filter(s => s.type === 'notion').forEach(s => refresh(true, s));
  } else render();
  Sound.add();
}

// Aplana el árbol a filas con profundidad (solo misiones y secciones).
function flatRows(list, depth = 0, out = []) {
  for (const n of list) {
    if (n.kind === 'todo' || n.kind === 'section') out.push({ node: n, depth });
    if (n.children && n.children.length) flatRows(n.children, n.kind === 'section' ? depth : depth + 1, out);
  }
  return out;
}

const MINI_ROWS = 8;
function renderOverview() {
  const grid = $('#overview');
  grid.innerHTML = '';
  viewList.forEach((s, i) => {
    const { total, done } = stats(s);
    const card = document.createElement('div');
    card.className = 'mini' + (total > 0 && done === total ? ' complete' : '');
    card.style.setProperty('--tilt', ((i * 53) % 9 - 4) * 0.6 + 'deg');
    card._scroll = s;
    card.innerHTML = `<span class="nail"></span>
      <h3>${esc(s.name)}${s.type === 'notion' ? ' <span class="tag">🪶</span>' : ''}</h3>
      <div class="mini-meta">${total ? `${done} of ${total} quests` : 'No quests yet'}</div>
      <div class="progress"><div class="progress-bar" style="width:${total ? (done / total) * 100 : 0}%"></div></div>`;
    const ul = document.createElement('ul');
    ul.className = 'mini-tasks';
    let rows = flatRows(s.items || []);
    if (hideDone) rows = rows.filter(r => !r.node.checked);
    rows.slice(0, MINI_ROWS).forEach(({ node, depth }) => {
      const li = document.createElement('li');
      li._node = node;
      li.className = node.kind + (node.checked ? ' done' : '');
      li.style.paddingLeft = depth * 1.1 + 'rem';
      li.innerHTML = (node.kind === 'todo' ? `<button class="check" title="Complete quest">${CHECK_SVG}</button>` : '') +
        `<span class="text">${esc(node.text) || '<i>(untitled)</i>'}</span>`;
      ul.append(li);
    });
    card.append(ul);
    if (rows.length > MINI_ROWS) card.insertAdjacentHTML('beforeend', `<div class="more">…and ${rows.length - MINI_ROWS} more</div>`);
    if (total > 0 && done === total) card.insertAdjacentHTML('beforeend', '<div class="wax" title="Quest complete!">✔</div>');
    grid.append(card);
  });
  const add = document.createElement('button');
  add.className = 'mini add';
  add.innerHTML = '<span>＋</span>Pin a new scroll';
  add.onclick = openDialog;
  grid.append(add);
  updateLog();
}

function esc(t) { return String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- Pergaminos ----------
function switchTo(id, silent = false) {
  for (const x of scrolls) if (x.type === 'notion' && !x.items) x.items = LS.get('cache.' + x.id, []);
  rebuildViews();
  activeId = id;
  view = 'scroll';
  applyView();
  const s = current();
  save();
  renderTabs();
  render();
  if (!silent) Sound.add();
  if (s.type === 'notion') refresh(true);
}

function removeScroll() {
  const s = sourceOf(current());
  const what = s.type === 'notion' ? 'It is removed from the board (Notion is not touched).' : 'Its quests will be lost.';
  if (!confirm(`Tear "${s.name}" off the board? ${what}`)) return;
  scrolls = scrolls.filter(x => x !== s);
  localStorage.removeItem('tablon.cache.' + s.id);
  if (!scrolls.length) scrolls.push({ id: uid(), name: 'Blank scroll', type: 'local', items: [] });
  Sound.remove();
  switchTo(scrolls[0].id);
}

function parseNotionId(input) {
  const s = input.trim();
  const hash = s.split('#')[1];
  if (hash) {
    const h = hash.replace(/-/g, '').match(/^[0-9a-f]{32}/i);
    if (h) return h[0];
  }
  const path = s.split(/[?#]/)[0];
  const plainIds = path.match(/[0-9a-f]{32}(?![0-9a-f])/gi);
  if (plainIds) return plainIds[plainIds.length - 1];
  const uuids = path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi);
  if (uuids) return uuids[uuids.length - 1].replace(/-/g, '');
  return null;
}

function openDialog() {
  const dlg = $('#dlg-scroll');
  const form = $('#form-scroll');
  form.reset();
  dlg.classList.remove('notion');
  $('#notion-warning').textContent = notionMode ? '' :
    'This site has no Notion bridge set up (config.js). You can still use local scrolls.';
  const tok = savedToken();
  form.token.placeholder = tok ? '•••••••• saved in this browser' : (envToken ? 'Optional: the .env key is used' : 'ntn_…');
  $('#btn-forget').hidden = !tok;
  dlg.showModal();
}

function setupDialog() {
  const dlg = $('#dlg-scroll');
  const form = $('#form-scroll');
  form.addEventListener('change', () => dlg.classList.toggle('notion', form.type.value === 'notion'));
  $('#btn-forget').onclick = () => {
    if (!confirm('Forget the Notion key saved in this browser?')) return;
    LS.set('notionToken', '');
    NotionClient.setToken('');
    refreshNotionEnabled();
    form.token.placeholder = envToken ? 'Optional: the .env key is used' : 'ntn_…';
    $('#btn-forget').hidden = true;
  };
  dlg.addEventListener('close', () => {
    if (dlg.returnValue !== 'ok') return;
    const type = form.type.value;
    const name = form.name.value.trim();
    if (type === 'local') {
      const s = { id: uid(), name: name || 'New scroll', type: 'local', items: [] };
      scrolls.push(s);
      switchTo(s.id);
      addRoot();
    } else {
      const notionId = parseNotionId(form.notion.value);
      if (!notionId) { alert("I don't recognise that Notion link. Paste the page URL or a link to a block."); return; }
      const tok = form.token.value.trim();
      if (tok) { LS.set('notionToken', tok); NotionClient.setToken(tok); }
      refreshNotionEnabled();
      if (!notionMode) { alert('This site has no Notion bridge set up.'); return; }
      if (!notionEnabled) { alert('You need your Notion key (Internal Integration Secret). See "How do I get a key?".'); return; }
      const s = { id: uid(), name: name || 'Notion scroll', customName: !!name, type: 'notion', notionId, items: [], split: form.split.checked };
      scrolls.push(s);
      switchTo(s.id);
    }
  });
}

// ---------- Eventos ----------
function nodeFrom(el) {
  const li = el.closest('li');
  return li ? li._node : null;
}

function setupEvents() {
  const ul = $('#tasks');

  ul.addEventListener('click', e => {
    const node = nodeFrom(e.target);
    if (!node) return;
    if (e.target.closest('.check')) return toggle(node);
    if (e.target.closest('.fold')) {
      collapsed.has(node.id) ? collapsed.delete(node.id) : collapsed.add(node.id);
      LS.set('collapsed', [...collapsed]);
      return render();
    }
    const act = e.target.closest('[data-act]');
    if (act && act.dataset.act === 'sub') return addChild(node);
    if (act && act.dataset.act === 'del') return remove(node);
    if (act && act.dataset.act === 'in') return indent(node);
    if (act && act.dataset.act === 'out') return outdent(node);
    // Clic en el texto de una sección o nota: plegar
    if (e.target.classList.contains('text') && node.kind !== 'todo' && node.children?.length) {
      collapsed.has(node.id) ? collapsed.delete(node.id) : collapsed.add(node.id);
      LS.set('collapsed', [...collapsed]);
      render();
    }
  });

  ul.addEventListener('input', e => {
    if (!e.target.classList.contains('text')) return;
    const node = nodeFrom(e.target);
    if (node) editText(node, e.target.textContent);
  });

  ul.addEventListener('focusout', e => {
    if (!e.target.classList.contains('text')) return;
    const node = nodeFrom(e.target);
    if (node && node.kind === 'todo') flushText(node);
  });

  ul.addEventListener('keydown', e => {
    if (!e.target.classList.contains('text')) return;
    const node = nodeFrom(e.target);
    if (!node || node.kind !== 'todo') return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      flushText(node);
      if ((e.ctrlKey || e.metaKey)) return toggle(node);
      return addAfter(node);
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      flushText(node);
      return e.shiftKey ? outdent(node) : indent(node);
    }
    if (e.key === 'Backspace' && e.target.textContent === '' && !(node.children && node.children.length)) {
      e.preventDefault();
      return remove(node, true);
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const all = [...ul.querySelectorAll('.text[contenteditable="plaintext-only"]')].filter(x => x.offsetParent);
      const i = all.indexOf(e.target);
      const next = all[i + (e.key === 'ArrowUp' ? -1 : 1)];
      if (next) { e.preventDefault(); focusText(nodeFrom(next)); }
    }
    if (e.key === 'Escape') e.target.blur();
  });

  $('#btn-add').onclick = addRoot;

  const title = $('#scroll-title');
  title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  title.addEventListener('blur', () => {
    const s = current();
    const name = title.textContent.trim();
    if (title.isContentEditable && name && name !== s.name) { s.name = name; save(); renderTabs(); }
  });

  const mute = $('#btn-mute');
  const paintMute = () => { mute.textContent = Sound.muted ? 'sound: off' : 'sound: on'; mute.classList.toggle('on', !Sound.muted); };
  paintMute();
  mute.onclick = () => { Sound.toggleMute(); paintMute(); Sound.check(); };

  const hide = $('#btn-hide');
  const paintHide = () => { hide.classList.toggle('on', hideDone); hide.textContent = hideDone ? 'show done' : 'hide done'; hide.title = hideDone ? 'Show completed quests' : 'Hide completed quests'; };
  paintHide();
  hide.onclick = () => { hideDone = !hideDone; LS.set('hideDone', hideDone); paintHide(); view === 'overview' ? renderOverview() : render(); };

  $('#btn-overview').onclick = () => setView(view === 'overview' ? 'scroll' : 'overview');
  $('#overview').addEventListener('click', e => {
    const card = e.target.closest('.mini');
    if (!card || !card._scroll) return;
    const check = e.target.closest('.check');
    if (check) {
      const li = check.closest('li');
      li.classList.toggle('done', !li._node.checked);
      return toggle(li._node, card._scroll);
    }
    switchTo(card._scroll.id);
  });

  // Sincronización periódica con Notion
  setInterval(() => {
    if (document.hidden || Date.now() - lastRefresh < 19000) return;
    if (view === 'overview') { lastRefresh = Date.now(); scrolls.forEach(s => refresh(false, s)); } else refresh();
  }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('focus', () => { if (Date.now() - lastRefresh > 4000) refresh(); });
}

// ---------- Inicio ----------
(async function init() {
  setupEvents();
  setupDialog();
  let status = null;
  // El servidor local (/api/status) solo existe en desarrollo; en Neocities daría un 404 en cada carga.
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    try { const r = await fetch('/api/status'); if (r.ok) status = await r.json(); } catch { status = null; }
  }
  // Contador de visitas a la antigua (solo de este navegador).
  const visits = (LS.get('visits', 0) || 0) + 1;
  LS.set('visits', visits);
  $('#visit-counter').textContent = String(visits).padStart(6, '0');
  const home = window.TABLON_CONFIG && window.TABLON_CONFIG.homeUrl;
  if (home) { const l = $('#home-link'); l.href = home; l.hidden = false; }
  renderDecor();
  const bridgeUrl = window.TABLON_CONFIG && window.TABLON_CONFIG.bridgeUrl;
  if (status && status.local) {
    notionMode = 'local';
    envToken = !!status.envToken;
    NotionClient.configure({ mode: 'local', token: savedToken() });
  } else if (bridgeUrl) {
    notionMode = 'bridge';
    NotionClient.configure({ mode: 'bridge', bridgeUrl, token: savedToken() });
  }
  refreshNotionEnabled();
  for (const x of scrolls) if (x.type === 'notion' && !x.items) x.items = LS.get('cache.' + x.id, []);
  rebuildViews();
  if (LS.get('view', 'scroll') === 'overview') { activeId = current().id; view = 'scroll'; render(); setView('overview'); }
  else switchTo(current().id, true);
})();
