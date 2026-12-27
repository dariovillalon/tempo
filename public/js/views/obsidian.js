// obsidian.js — el vault de Obsidian dentro de Tempo: notas, últimos cambios, grafo y tablero.
// En la Mac lee el vault en vivo; en la nube, la copia de notas personales que sube la Mac.
// Rutas: obsidian/notas · obsidian/nota/<ruta> · obsidian/recientes · obsidian/grafo · obsidian/tablero

import { api } from '../api.js';
import { router } from '../router.js';
import { state } from '../state.js';
import { toast } from '../components/toast.js';
import { escapeHtml, sanitizeUrl, debounce, relTime, todayKey, addDays, dayName, pad } from '../utils.js';
import { renderNote, renderDiagrams } from '../obsidian/markdown.js';
import { mountGraph } from '../obsidian/graph.js';

const TABS = [['notas', 'Notas'], ['recientes', 'Últimos cambios'], ['grafo', 'Grafo'], ['tablero', 'Tablero']];
const OPEN_KEY = 'tempo.obsidian.carpetas';
const INDEX_TTL_MS = 60_000;
const LOCAL_URL = 'http://localhost:7777/'; // puerto por defecto del server local
const AREA_COLORS = ['--blue', '--green', '--violet', '--orange', '--teal', '--pink', '--red', '--accent'];

// Se conserva entre visitas a la vista (y entre notas), no entre recargas
let index = null, indexAt = 0;
let lastNote = '', treeScroll = 0, query = '';
let recentArea = '', recentMax = 40, graphArea = '', graphOrphans = false, boardClient = '', boardAllDone = false;

const noteHref = (path) => '#obsidian/nota/' + path.split('/').map(encodeURIComponent).join('/');
const assetUrl = (path) => '/api/obsidian/asset?path=' + encodeURIComponent(path);
const isNarrow = () => window.matchMedia('(max-width: 820px)').matches;

// "Projects/Casa/x.md" → "Casa": el área es el proyecto, o la primera carpeta
const areaOf = (path) => {
  const parts = path.split('/');
  if (parts.length === 1) return 'General';
  return parts[0] === 'Projects' && parts.length > 2 ? parts[1] : parts[0];
};
const folderOf = (path) => path.replace(/^Projects\//, '').split('/').slice(0, -1).join(' / ');
const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ago = (ts) => (Date.now() - ts < 60_000 ? 'recién' : `hace ${relTime(ts)}`);
const shortDate = (key) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(key || ''); return m ? `${m[3]}/${m[2]}` : ''; };
const areas = () => {
  const count = new Map();
  for (const n of index.notes) count.set(n.area, (count.get(n.area) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};

const loadIndex = async (fresh = false) => {
  if (index && !fresh && Date.now() - indexAt < INDEX_TTL_MS) return index;
  const data = await api.getObsidian(fresh);
  data.notes.forEach((n, i) => { n.id = i; n.area = areaOf(n.path); n.in = 0; });
  for (const n of data.notes) for (const t of n.links) data.notes[t].in++;
  index = data; indexAt = Date.now();
  return index;
};
export const resetObsidianCache = () => { index = null; };

const chips = (items, current, attr) => items.map(([value, label, count]) =>
  `<button class="ob-chip ${value === current ? 'on' : ''}" ${attr}="${escapeHtml(value)}">${escapeHtml(label)}${count === undefined ? '' : ` <span>${count}</span>`}</button>`).join('');

const sourceLine = () => {
  if (index.source === 'mac') return `<span class="ob-src">Vault en vivo · ${index.notes.length} notas</span>`;
  const late = Date.now() - index.checkedAt > 24 * 3600_000;
  return `<span class="ob-src ${late ? 'is-late' : ''}" title="${index.withheld ? `${index.withheld} quedaron solo en la Mac` : ''}">${
    late ? 'La Mac no sincroniza' : 'Copia de tu Mac ·'} ${ago(index.checkedAt)} · ${index.notes.length} notas</span>`;
};

const emptySource = () => `
  <div class="ob-empty">
    <h3>${index.cloud ? 'Todavía no hay notas en la nube' : 'No hay un vault conectado'}</h3>
    <p>${index.cloud
      ? 'La Mac sube una copia de tus notas personales cada 15 minutos. Cuando llegue la primera, aparece acá.'
      : 'Conectá la carpeta de tu vault para leerlo desde Tempo.'}</p>
    ${index.cloud ? '' : '<button class="btn btn-primary" data-go="settings">Ir a Ajustes</button>'}
  </div>`;

export const renderObsidian = async (root, arg = '') => {
  const [first, ...rest] = arg.split('/');
  const isNote = first === 'nota' && rest.length > 0;
  const tab = isNote ? 'notas' : (TABS.some(([id]) => id === first) ? first : 'notas');
  let alive = true, dispose = null;
  window._viewCleanup = () => {
    alive = false;
    // En el celular la lista ocupa la pantalla y el que se desplaza es el contenedor
    const tree = root.querySelector('.ob-tree');
    if (tree && !isNarrow()) treeScroll = tree.scrollTop;
    else if (tree && !isNote) treeScroll = root.scrollTop;
    dispose?.();
  };

  root.innerHTML = `
    <div class="ob ob-${tab}">
      <div class="ob-head">
        <div class="fit-tabs ob-tabs" role="tablist">
          ${TABS.map(([id, label]) => `<button class="fit-tab ${id === tab ? 'active' : ''}" role="tab" aria-selected="${id === tab}" data-tab="${id}">${label}</button>`).join('')}
        </div>
        <div class="ob-status"></div>
      </div>
      <div class="ob-body"><div class="ob-loading">Leyendo notas…</div></div>
    </div>`;
  root.querySelector('.ob-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) router.go(b.dataset.tab === 'notas' && lastNote && !isNarrow() ? `obsidian/nota/${lastNote}` : `obsidian/${b.dataset.tab}`);
  });

  const body = root.querySelector('.ob-body'), status = root.querySelector('.ob-status');
  try { await loadIndex(); }
  catch (e) {
    if (alive) body.innerHTML = `<div class="ob-empty"><h3>No pude leer las notas</h3><p>${escapeHtml(e.message)}</p></div>`;
    return;
  }
  if (!alive) return;
  if (!index.source) {
    body.innerHTML = emptySource();
    body.querySelector('[data-go]')?.addEventListener('click', () => router.go('settings'));
    return;
  }
  status.innerHTML = `${sourceLine()}<button class="btn btn-ghost btn-sm" data-refresh>Actualizar</button>`;
  status.querySelector('[data-refresh]').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await loadIndex(true); if (alive) router.refresh(); }
    catch (err) { toast('No pude actualizar: ' + err.message, 'error'); e.target.disabled = false; }
  });

  const paint = { notas: paintNotes, recientes: paintRecent, grafo: paintGraph, tablero: paintBoard }[tab];
  dispose = paint(body, { path: isNote ? rest.join('/') : '', alive: () => alive }) || null;
};

// ============================================================
// Notas: árbol + búsqueda + lector
// ============================================================

const readOpen = () => { try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]')); } catch { return new Set(); } };
const saveOpen = (set) => { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...set])); } catch { /* storage bloqueado: se pierde al recargar */ } };

const buildTree = () => {
  const top = { dirs: new Map(), files: [], count: 0 };
  for (const n of index.notes) {
    const parts = n.path.split('/');
    parts.pop();
    if (parts[0] === 'Projects' && parts.length > 1) parts.shift(); // un nivel menos para llegar a todo
    let node = top, path = '';
    node.count++;
    for (const p of parts) {
      path += (path ? '/' : '') + p;
      if (!node.dirs.has(p)) node.dirs.set(p, { path, dirs: new Map(), files: [], count: 0 });
      node = node.dirs.get(p);
      node.count++;
    }
    node.files.push(n);
  }
  return top;
};

const treeHtml = (node, open, current) => {
  const cmp = (a, b) => a.localeCompare(b, 'es', { numeric: true });
  const dirs = [...node.dirs].sort((a, b) => cmp(a[0], b[0])).map(([name, d]) => `
    <details class="ob-dir" data-dir="${escapeHtml(d.path)}" ${open.has(d.path) ? 'open' : ''}>
      <summary><span class="ob-dir-n">${escapeHtml(name)}</span><span class="ob-count">${d.count}</span></summary>
      <div class="ob-kids">${treeHtml(d, open, current)}</div>
    </details>`);
  const files = node.files.slice().sort((a, b) => cmp(a.name, b.name)).map(n =>
    `<a class="ob-file-row ${n.path === current ? 'on' : ''}" href="${noteHref(n.path)}">${escapeHtml(n.name)}</a>`);
  return dirs.join('') + files.join('');
};

const markTerms = (text, q) => {
  const terms = q.trim().split(/\s+/).filter(t => t.length > 1).map(t => escapeHtml(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const safe = escapeHtml(text);
  return terms.length ? safe.replace(new RegExp(`(${terms.join('|')})`, 'gi'), '<mark>$1</mark>') : safe;
};

const paintNotes = (body, { path, alive }) => {
  const current = index.notes.find(n => n.path === path) || null;
  const open = readOpen();
  if (index.notes.length <= 40) for (const n of index.notes) folderKeys(n.path).forEach(k => open.add(k));
  if (current) { folderKeys(current.path).forEach(k => open.add(k)); lastNote = current.path; }

  body.innerHTML = `
    <div class="ob-notes ${path ? 'has-note' : ''}">
      <aside class="ob-side">
        <input type="search" class="input ob-search" placeholder="Buscar en las notas" aria-label="Buscar en las notas" value="${escapeHtml(query)}">
        <div class="ob-hits" hidden></div>
        <nav class="ob-tree" aria-label="Carpetas del vault">${treeHtml(buildTree(), open, path)}</nav>
      </aside>
      <article class="ob-reader">${path ? '<div class="ob-loading">Abriendo nota…</div>' : paintLanding()}</article>
    </div>`;

  const tree = body.querySelector('.ob-tree'), hits = body.querySelector('.ob-hits'), search = body.querySelector('.ob-search');
  if (!isNarrow()) tree.scrollTop = treeScroll;
  else if (!path) body.closest('.view-content').scrollTop = treeScroll;
  const row = tree.querySelector('.ob-file-row.on');
  if (row && !isNarrow()) {
    const r = row.getBoundingClientRect(), t = tree.getBoundingClientRect();
    if (r.top < t.top || r.bottom > t.bottom) tree.scrollTop += r.top - t.top - t.height / 3;
  }
  // toggle no burbujea: se escucha en captura
  tree.addEventListener('toggle', (e) => {
    const set = readOpen(), key = e.target.dataset?.dir;
    if (!key) return;
    if (e.target.open) set.add(key); else set.delete(key);
    saveOpen(set);
  }, true);

  let seq = 0;
  const runSearch = async () => {
    const q = query.trim(), mine = ++seq;
    if (q.length < 2) { hits.hidden = true; tree.hidden = false; return; }
    let found;
    try { found = (await api.searchObsidian(q)).hits; }
    catch (e) { found = null; toast('La búsqueda falló: ' + e.message, 'error'); }
    if (!alive() || mine !== seq || !found) return;
    hits.innerHTML = found.length ? found.map(h => `
      <a class="ob-hit" href="${noteHref(h.path)}">
        <strong>${markTerms(h.name, q)}</strong><small>${escapeHtml(folderOf(h.path))}</small>
        <span>${markTerms(h.snippet, q)}</span>
      </a>`).join('') : `<div class="ob-none">Ninguna nota tiene "${escapeHtml(q)}".</div>`;
    hits.hidden = false; tree.hidden = true;
  };
  const lazySearch = debounce(runSearch, 200);
  search.addEventListener('input', () => { query = search.value; lazySearch(); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { search.value = query = ''; runSearch(); }
    if (e.key === 'Enter') hits.querySelector('.ob-hit')?.click();
  });
  if (query) runSearch();

  if (path) openNote(body.querySelector('.ob-reader'), path, alive);
};

const folderKeys = (path) => {
  const parts = path.split('/').slice(0, -1);
  if (parts[0] === 'Projects' && parts.length > 1) parts.shift();
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
};

const paintLanding = () => `
  <div class="ob-landing">
    <h3>Lo último que cambió</h3>
    ${index.notes.slice().sort((a, b) => b.mtime - a.mtime).slice(0, 8).map(rowHtml).join('')}
  </div>`;

const rowHtml = (n) => `
  <a class="ob-row" href="${noteHref(n.path)}">
    <span class="ob-row-t"><strong>${escapeHtml(n.name)}</strong><small>${escapeHtml(folderOf(n.path) || 'General')}</small></span>
    ${n.excerpt ? `<span class="ob-row-x">${escapeHtml(n.excerpt)}</span>` : ''}
    <time>${relTime(n.mtime)}</time>
  </a>`;

const openNote = async (pane, path, alive) => {
  let note;
  try { note = await api.getObsidianNote(path); }
  catch (e) {
    if (alive()) pane.innerHTML = `<div class="ob-empty"><h3>${e.status === 404 ? 'Esa nota no está acá' : 'No pude abrir la nota'}</h3><p>${escapeHtml(e.status === 404 ? 'La movieron, la borraron o quedó solo en la Mac.' : e.message)}</p><a class="btn btn-secondary" href="#obsidian/notas">Ver las notas</a></div>`;
    return;
  }
  if (!alive()) return;
  const live = index.source === 'mac';
  const byPath = new Map(index.notes.map(n => [n.path, n]));
  const { fragment, headings } = renderNote(note.content, { linkMap: note.linkMap, noteHref, assetUrl });
  // Muchas notas repiten el nombre como primer título: con uno alcanza
  const h1 = fragment.querySelector('h1');
  const repeats = h1 && h1 === fragment.firstElementChild;
  const title = repeats ? h1.textContent : note.name;
  if (repeats) { h1.remove(); headings.shift(); }
  const outline = headings.filter(h => h.level <= 3);
  const min = Math.min(...outline.map(h => h.level));
  const outlineHtml = outline.map(h => `<a href="#" data-jump="${escapeHtml(h.anchor)}" style="padding-left:${(h.level - min) * 12}px">${escapeHtml(h.text)}</a>`).join('');
  const back = note.backlinks.map(p => byPath.get(p)).filter(Boolean);

  pane.innerHTML = `
    <div class="ob-note">
      <a class="ob-back" href="#obsidian/notas">‹ Notas</a>
      <header>
        <div class="ob-path">${escapeHtml(folderOf(path) || 'General')}</div>
        <h1>${escapeHtml(title)}</h1>
        <div class="ob-meta">
          <span>Editada ${ago(note.mtime)}</span>
          ${note.tags.slice(0, 6).map(t => `<span class="ob-tag">${escapeHtml(t)}</span>`).join('')}
          ${live ? `<span class="ob-actions">
            <a class="btn btn-ghost btn-sm" href="obsidian://open?vault=${encodeURIComponent(index.name)}&file=${encodeURIComponent(path)}">Abrir en Obsidian</a>
            <button class="btn btn-ghost btn-sm" data-edit>Editar</button></span>` : ''}
        </div>
      </header>
      ${outline.length > 2 ? `<details class="ob-outline-m"><summary>En esta nota</summary><nav>${outlineHtml}</nav></details>` : ''}
      <div class="note-content"></div>
      ${back.length ? `<section class="ob-backlinks"><h3>La enlazan ${back.length}</h3>${back.map(n =>
        `<a href="${noteHref(n.path)}">${escapeHtml(n.name)}<small>${escapeHtml(folderOf(n.path))}</small></a>`).join('')}</section>` : ''}
    </div>
    ${outline.length > 2 ? `<nav class="ob-outline" aria-label="En esta nota"><h3>En esta nota</h3>${outlineHtml}</nav>` : ''}`;
  const content = pane.querySelector('.note-content');
  content.append(fragment);
  if (!content.textContent.trim() && !content.querySelector('img')) content.innerHTML = '<p class="muted">Esta nota está vacía.</p>';

  pane.addEventListener('click', (e) => {
    const j = e.target.closest('[data-jump]');
    if (!j) return;
    e.preventDefault(); // el hash es la ruta de la app: no puede llevar el ancla
    [...content.querySelectorAll('[data-anchor]')].find(h => h.dataset.anchor === j.dataset.jump)?.scrollIntoView({ block: 'start' });
  });
  pane.querySelector('[data-edit]')?.addEventListener('click', () => editNote(pane, note, alive));
  renderDiagrams(content);
};

const editNote = (pane, note, alive) => {
  pane.innerHTML = `
    <div class="ob-edit">
      <div class="ob-edit-h"><strong>${escapeHtml(note.name)}</strong>
        <span><button class="btn btn-ghost btn-sm" data-cancel>Cancelar</button> <button class="btn btn-primary btn-sm" data-save>Guardar en el vault</button></span></div>
      <textarea class="textarea mono" spellcheck="false" aria-label="Contenido de la nota"></textarea>
    </div>`;
  const ta = pane.querySelector('textarea'), save = pane.querySelector('[data-save]');
  ta.value = note.content;
  ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0;
  pane.querySelector('[data-cancel]').addEventListener('click', () => {
    if (ta.value !== note.content && !confirm('¿Descartar los cambios?')) return;
    openNote(pane, note.path, alive);
  });
  const submit = async () => {
    save.disabled = true;
    try {
      await api.saveVaultFile(note.path, ta.value, note.mtime);
      await loadIndex(true);
      toast('Nota guardada', 'success');
      if (alive()) openNote(pane, note.path, alive);
    } catch (e) {
      toast(e.status === 409 ? 'La nota cambió en Obsidian mientras la editabas. Copiá tu texto y volvé a abrirla.' : 'No pude guardar: ' + e.message, 'error', { duration: 8000 });
      save.disabled = false;
    }
  };
  save.addEventListener('click', submit);
  ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); submit(); } });
};

// ============================================================
// Últimos cambios
// ============================================================

const paintRecent = (body) => {
  const all = index.notes.slice().sort((a, b) => b.mtime - a.mtime);
  const list = areas();
  if (recentArea && !list.some(([a]) => a === recentArea)) recentArea = '';
  const shown = all.filter(n => !recentArea || n.area === recentArea);
  const today = todayKey(), yesterday = todayKey(addDays(new Date(), -1));
  let day = '', html = '';
  for (const n of shown.slice(0, recentMax)) {
    const d = new Date(n.mtime), key = todayKey(d);
    if (key !== day) {
      day = key;
      html += `<h3 class="ob-day">${key === today ? 'Hoy' : key === yesterday ? 'Ayer' : `${dayName(d)} ${shortDate(key)}${key.slice(0, 4) === today.slice(0, 4) ? '' : '/' + key.slice(0, 4)}`}</h3>`;
    }
    html += rowHtml(n).replace(/<time>.*<\/time>/, `<time>${hhmm(n.mtime)}</time>`);
  }
  body.innerHTML = `
    ${list.length > 1 ? `<div class="ob-chips">${chips([['', 'Todo', all.length], ...list.map(([a, c]) => [a, a, c])], recentArea, 'data-area')}</div>` : ''}
    <div class="ob-recent">${html}</div>
    ${shown.length > recentMax ? '<button class="btn btn-secondary ob-more" data-more>Ver más</button>' : ''}`;
  body.onclick = (e) => {
    const c = e.target.closest('[data-area]');
    if (c) { recentArea = c.dataset.area; recentMax = 40; paintRecent(body); }
    if (e.target.closest('[data-more]')) { recentMax += 60; paintRecent(body); }
  };
};

// ============================================================
// Grafo
// ============================================================

const paintGraph = (body) => {
  const list = areas();
  if (graphArea && !list.some(([a]) => a === graphArea)) graphArea = '';
  const color = new Map(list.map(([a], i) => [a, AREA_COLORS[i % AREA_COLORS.length]]));
  body.innerHTML = `
    <div class="ob-graph-bar">
      <div class="ob-chips">${chips([['', 'Todo'], ...list.map(([a]) => [a, a])], graphArea, 'data-area')}</div>
      <label class="ob-toggle"><input type="checkbox" ${graphOrphans ? 'checked' : ''} data-orphans> Mostrar notas sueltas</label>
      <button class="btn btn-ghost btn-sm" data-fit>Centrar</button>
    </div>
    <div class="ob-graph"></div>
    <div class="ob-legend">
      <span><i style="background:var(--accent)"></i>links que salen</span><span><i style="background:var(--blue)"></i>links que llegan</span>
      <span class="ob-graph-count"></span>
    </div>`;
  for (const c of body.querySelectorAll('[data-area]')) if (c.dataset.area) c.style.setProperty('--dot', `var(${color.get(c.dataset.area)})`);

  let graph = null;
  const mount = () => {
    graph?.destroy();
    const inArea = index.notes.filter(n => !graphArea || n.area === graphArea);
    const ids = new Set(inArea.map(n => n.id));
    const raw = inArea.flatMap(n => n.links.filter(t => ids.has(t)).map(t => [n.id, t]));
    const out = new Map(), inn = new Map();
    for (const [a, b] of raw) { out.set(a, (out.get(a) || 0) + 1); inn.set(b, (inn.get(b) || 0) + 1); }
    const shown = inArea.filter(n => graphOrphans || out.has(n.id) || inn.has(n.id));
    const pos = new Map(shown.map((n, i) => [n.id, i]));
    const css = getComputedStyle(document.documentElement);
    const fill = new Map([...color].map(([a, v]) => [a, css.getPropertyValue(v).trim()]));
    body.querySelector('.ob-graph-count').textContent = `${shown.length} notas · ${raw.length} links${inArea.length > shown.length ? ` · ${inArea.length - shown.length} sueltas ocultas` : ''}`;
    const host = body.querySelector('.ob-graph');
    if (!shown.length) { host.innerHTML = '<div class="ob-none">Estas notas todavía no se enlazan entre sí.</div>'; graph = null; return; }
    graph = mountGraph(host, {
      nodes: shown.map(n => ({ path: n.path, label: n.name, group: n.area, out: out.get(n.id) || 0, in: inn.get(n.id) || 0 })),
      edges: raw.map(([a, b]) => [pos.get(a), pos.get(b)]),
      colorOf: (n) => fill.get(n.group),
      onOpen: (n) => router.go(`obsidian/nota/${n.path}`),
    });
  };
  body.querySelector('.ob-chips').addEventListener('click', (e) => {
    const c = e.target.closest('[data-area]');
    if (!c) return;
    graphArea = c.dataset.area;
    body.querySelectorAll('[data-area]').forEach(b => b.classList.toggle('on', b === c));
    mount();
  });
  body.querySelector('[data-orphans]').addEventListener('change', (e) => { graphOrphans = e.target.checked; mount(); });
  body.querySelector('[data-fit]').addEventListener('click', () => graph?.reset());
  mount();
  return () => graph?.destroy();
};

// ============================================================
// Tablero: las fichas con `type: ticket`, por estado (solo lectura)
// ============================================================

const COLUMNS = [['en-curso', 'En curso'], ['proximo', 'Próximo'], ['esperando', 'Esperando'], ['hecho', 'Hecho'], ['otro', 'Otros']];
const columnOf = (status) => {
  const s = status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/^(en-?\s?curso|wip)/.test(s)) return 'en-curso';
  if (/^proximo/.test(s)) return 'proximo';
  if (/^(en )?esper/.test(s)) return 'esperando';
  if (/^(hecho|cerrado)/.test(s)) return 'hecho';
  return 'otro';
};
const stripLinks = (s) => s.replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1');

const paintBoard = (body) => {
  const tickets = index.notes.filter(n => n.ticket).map(n => ({ ...n.ticket, path: n.path, col: columnOf(n.ticket.status) }));
  if (!tickets.length) {
    const cloud = index.source === 'nube';
    body.innerHTML = `<div class="ob-empty"><h3>${cloud ? 'El tablero queda en la Mac' : 'No hay fichas de tickets'}</h3>
      <p>${cloud ? 'Las fichas tienen datos de clientes, por eso no se suben a la nube. En la Mac, abrí Tempo con start.command y las ves con el vault completo.' : 'Acá aparecen las notas de una carpeta Tickets que tengan "type: ticket".'}</p>
      ${cloud && !isNarrow() ? `<a class="btn btn-primary" href="${LOCAL_URL}#obsidian/tablero">Abrir en esta Mac</a>` : ''}</div>`;
    return;
  }
  const count = new Map();
  for (const t of tickets) if (t.cliente) count.set(t.cliente, (count.get(t.cliente) || 0) + 1);
  // Clientes con una sola ficha y texto largo no hacen filtro: van juntos en "Otros"
  const main = [...count].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]);
  const isMain = new Set(main.map(([c]) => c));
  const others = tickets.filter(t => !isMain.has(t.cliente)).length;
  const week = todayKey(addDays(new Date(), -7)), today = todayKey();
  const pass = tickets.filter(t => !boardClient || (boardClient === '__otros' ? !isMain.has(t.cliente) : t.cliente === boardClient));
  const oldDone = pass.filter(t => t.col === 'hecho' && t.trabajado < week).length;

  const card = (t) => `
    <a class="ob-card" href="${noteHref(t.path)}">
      <strong>${escapeHtml(t.title)}</strong>
      ${t.siguiente && t.col !== 'hecho' ? `<span>${escapeHtml(stripLinks(t.siguiente))}</span>` : ''}
      ${t.espera_a && t.col !== 'hecho' ? `<em>Espera a ${escapeHtml(stripLinks(t.espera_a))}</em>` : ''}
      <small>
        ${t.vence && t.col !== 'hecho' ? `<b class="${t.vence.slice(0, 10) < today ? 'is-late' : ''}">vence ${shortDate(t.vence) || escapeHtml(t.vence)}</b>` : ''}
        ${t.trabajado ? `<span>tocado ${shortDate(t.trabajado) || escapeHtml(t.trabajado)}</span>` : ''}
      </small>
    </a>`;
  const cols = COLUMNS.map(([id, label]) => {
    const list = pass.filter(t => t.col === id && (id !== 'hecho' || boardAllDone || t.trabajado >= week))
      .sort((a, b) => id === 'hecho' ? b.trabajado.localeCompare(a.trabajado)
        : (a.vence || '9').localeCompare(b.vence || '9') || b.trabajado.localeCompare(a.trabajado));
    if (id === 'otro' && !list.length) return '';
    return `<section class="ob-col is-${id}"><h3>${label}<span>${list.length}</span></h3>${list.map(card).join('') || '<div class="ob-none">Nada acá.</div>'}
      ${id === 'hecho' && oldDone ? `<button class="btn btn-ghost btn-sm" data-done>${boardAllDone ? 'Solo la última semana' : `Ver ${oldDone} anteriores`}</button>` : ''}</section>`;
  });
  body.innerHTML = `
    ${main.length ? `<div class="ob-chips">${chips([['', 'Todos', tickets.length], ...main.map(([c, k]) => [c, c, k]), ...(others ? [['__otros', 'Otros', others]] : [])], boardClient, 'data-client')}</div>` : ''}
    <div class="ob-board">${cols.join('')}</div>`;
  body.onclick = (e) => {
    const c = e.target.closest('[data-client]');
    if (c) { boardClient = c.dataset.client; paintBoard(body); }
    if (e.target.closest('[data-done]')) { boardAllDone = !boardAllDone; paintBoard(body); }
  };
};
