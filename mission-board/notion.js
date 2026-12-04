// Cliente de Notion que corre en el navegador.
// La API de Notion no admite CORS, así que las peticiones salen por un "transporte":
//   - local: el servidor Node (/notion-proxy) — usado en localhost
//   - puente: un iframe servido por el Cloudflare Worker (necesario en Neocities, que bloquea fetch externos)
const NotionClient = (() => {
  const VERSION = '2022-06-28';
  let transport = null;   // async (method, path, body, token) => { status, data, retryAfter }
  let token = '';

  // ---------- Concurrencia limitada + reintentos ----------
  let active = 0;
  const queue = [];
  function limit(fn) {
    return new Promise((resolve, reject) => {
      const run = async () => {
        active++;
        try { resolve(await fn()); } catch (e) { reject(e); }
        finally { active--; if (queue.length) queue.shift()(); }
      };
      active < 3 ? run() : queue.push(run);
    });
  }

  async function call(method, path, body, attempt = 0) {
    if (!transport) throw new Error('Notion is not set up');
    const res = await limit(() => transport(method, '/v1' + path, body, token));
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise(r => setTimeout(r, (res.retryAfter || 0) * 1000 || 400 * 2 ** attempt));
      return call(method, path, body, attempt + 1);
    }
    if (res.status < 200 || res.status >= 300) {
      const msg = res.status === 401 ? 'the Notion key is not valid'
        : res.status === 404 ? "can't find the page: did you connect it to your integration?"
        : (res.data && res.data.message) || 'Notion ' + res.status;
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return res.data;
  }

  // ---------- Transportes ----------
  const localTransport = async (method, path, body, tok) => {
    const res = await fetch('/notion-proxy' + path, {
      method,
      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json().catch(() => ({})), retryAfter: Number(res.headers.get('retry-after') || 0) };
  };

  function bridgeTransport(bridgeUrl) {
    const origin = new URL(bridgeUrl).origin;
    const waiting = new Map();
    let seq = 0;
    const frame = document.createElement('iframe');
    frame.src = bridgeUrl;
    frame.hidden = true;
    frame.title = 'Puente con Notion';
    let isReady = false;
    let ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the Notion bridge is not answering (check the Worker URL)')), 15000);
      window.addEventListener('message', e => {
        if (e.origin !== origin || !e.data) return;
        if (e.data.type === 'tablon-bridge-ready') {
          clearTimeout(timer); isReady = true; resolve();
          ready = Promise.resolve();   // si llega tarde (tras el timeout), las siguientes peticiones ya funcionan
          return;
        }
        const w = waiting.get(e.data.id);
        if (w) { waiting.delete(e.data.id); w(e.data); }
      });
    });
    ready.catch(() => {});   // evita "unhandled rejection"; el error se muestra en la petición que lo espera
    document.body.append(frame);
    return async (method, path, body, tok) => {
      await (isReady ? null : ready);
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Notion took too long to answer')); }, 30000);
        waiting.set(id, data => { clearTimeout(timer); resolve(data); });
        frame.contentWindow.postMessage({ type: 'tablon-request', id, method, path, body, token: tok, version: VERSION }, origin);
      });
    };
  }

  // ---------- Árbol ----------
  async function listChildren(id) {
    const out = [];
    let cursor;
    do {
      const data = await call('GET', `/blocks/${id}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
      out.push(...data.results);
      cursor = data.has_more ? data.next_cursor : null;
    } while (cursor);
    return out;
  }

  const plain = rt => (rt || []).map(r => r.plain_text).join('');
  const cleanRich = rt => (rt || []).map(r => ({
    type: 'text',
    text: { content: r.type === 'text' ? r.text.content : r.plain_text, link: r.type === 'text' ? r.text.link : null },
    annotations: r.annotations,
  }));
  const richFromText = text => (text ? [{ type: 'text', text: { content: text } }] : []);
  const TEXT_TYPES = ['paragraph', 'bulleted_list_item', 'numbered_list_item', 'quote', 'callout'];
  const MAX_DEPTH = 8;

  // Cada nodo lleva `parent` = id real del bloque contenedor en Notion (para insertar "después de").
  async function buildTree(containerId, depth = 0) {
    if (depth > MAX_DEPTH) return [];
    const blocks = await listChildren(containerId);
    return (await Promise.all(blocks.map(b => convert(b, containerId, depth)))).flat();
  }

  async function convert(b, parent, depth) {
    const kids = () => (b.has_children ? buildTree(b.id, depth + 1) : Promise.resolve([]));
    const t = b.type;
    if (t === 'to_do') {
      return [{ kind: 'todo', id: b.id, parent, text: plain(b.to_do.rich_text), checked: !!b.to_do.checked, children: await kids() }];
    }
    if (t === 'heading_1' || t === 'heading_2' || t === 'heading_3' || t === 'toggle') {
      const level = t === 'toggle' ? 4 : Number(t.slice(-1));
      const toggle = t === 'toggle' || !!b[t].is_toggleable;
      return [{ kind: 'section', id: b.id, parent, level, toggle, text: plain(b[t].rich_text), children: await kids() }];
    }
    if (t === 'synced_block') {
      const source = b.synced_block.synced_from ? b.synced_block.synced_from.block_id : b.id;
      try {
        return await buildTree(source, depth + 1);
      } catch (e) {
        return [{ kind: 'note', id: b.id, parent, warn: true, text: 'Synced block without access: share the original page with your integration.', children: [] }];
      }
    }
    if (t === 'column_list' || t === 'column') return kids();
    if (TEXT_TYPES.includes(t)) {
      const text = plain(b[t].rich_text);
      const children = await kids();
      if (!text.trim() && !children.length) return [];
      return [{ kind: 'note', id: b.id, parent, text, children }];
    }
    if (t === 'child_page') return [{ kind: 'note', id: b.id, parent, link: true, text: b.child_page.title, children: [] }];
    return [];
  }

  async function tree(rootId) {
    const root = await call('GET', `/blocks/${rootId}`);
    let container = root.id;
    let title = '';
    if (root.type === 'child_page') title = root.child_page.title;
    else if (root.type === 'synced_block' && root.synced_block.synced_from) container = root.synced_block.synced_from.block_id;
    else if (root[root.type] && root[root.type].rich_text) title = plain(root[root.type].rich_text);
    return { title, container, items: await buildTree(container) };
  }

  // Según la versión, Notion devuelve solo el bloque creado o la lista de hijos.
  function pickCreated(res, after) {
    const list = res.results || [];
    if (list.length <= 1) return list[0] && list[0].id;
    if (!after) return list[list.length - 1].id;
    const i = list.findIndex(r => r.id.replace(/-/g, '') === after.replace(/-/g, ''));
    if (i >= 0 && list[i + 1]) return list[i + 1].id;
    return list.reduce((a, r) => (r.created_time > a.created_time ? r : a)).id;
  }

  // ¿Se puede copiar el subárbol entero? Si hay imágenes, código, etc. no movemos nada (si no, se perderían).
  async function copyable(b) {
    if (b.type !== 'to_do' && !TEXT_TYPES.includes(b.type)) return false;
    if (!b.has_children) return true;
    for (const child of await listChildren(b.id)) if (!(await copyable(child))) return false;
    return true;
  }

  // Notion no permite mover bloques: copiamos el subárbol al nuevo padre y archivamos el original.
  async function copyBlock(blockId, newParent, after) {
    const b = await call('GET', `/blocks/${blockId}`);
    const t = b.type;
    if (t !== 'to_do' && !TEXT_TYPES.includes(t)) return null;
    const payload = { rich_text: cleanRich(b[t].rich_text) };
    if (t === 'to_do') payload.checked = b.to_do.checked;
    const body = { children: [{ object: 'block', type: t, [t]: payload }] };
    if (after) body.after = after;
    const newId = pickCreated(await call('PATCH', `/blocks/${newParent}/children`, body), after);
    if (b.has_children) for (const child of await listChildren(blockId)) await copyBlock(child.id, newId);
    return newId;
  }

  return {
    configure({ mode, bridgeUrl, token: tok }) {
      if (tok !== undefined) token = tok;
      if (mode === 'local') transport = localTransport;
      else if (mode === 'bridge' && bridgeUrl) transport = bridgeTransport(bridgeUrl);
      else if (typeof mode === 'function') transport = mode;   // tests
    },
    setToken(tok) { token = tok || ''; },
    get ready() { return !!transport; },
    tree,
    toggle: (id, checked) => call('PATCH', `/blocks/${id}`, { to_do: { checked: !!checked } }),
    text: (id, text) => call('PATCH', `/blocks/${id}`, { to_do: { rich_text: richFromText(text) } }),
    async add(parent, after, text) {
      const body = { children: [{ object: 'block', type: 'to_do', to_do: { rich_text: richFromText(text || ''), checked: false } }] };
      if (after) body.after = after;
      return { id: pickCreated(await call('PATCH', `/blocks/${parent}/children`, body), after) };
    },
    remove: id => call('DELETE', `/blocks/${id}`),
    async move(id, parent, after) {
      if (!(await copyable(await call('GET', `/blocks/${id}`)))) throw new Error('only quests and text can be moved (this one holds images, code or other blocks)');
      const newId = await copyBlock(id, parent, after);
      if (!newId) throw new Error('only quests and text can be moved');
      await call('DELETE', `/blocks/${id}`);
      return { id: newId };
    },
  };
})();

if (typeof module !== 'undefined') module.exports = NotionClient;
