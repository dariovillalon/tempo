// vault.mjs — lectura del vault de Obsidian, compartida por server.js (vault vivo en la
// Mac o copia en la nube) y por obsidian-nube.mjs (el script que sube esa copia).
// Solo lee: acá no se escribe nada en el vault.

import fs from 'node:fs/promises';
import path from 'node:path';

export const NOTE_EXTS = new Set(['.md', '.markdown']);
// Sin SVG: servido desde este origen podría ejecutar scripts.
export const ASSET_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
};
const SKIP_DIRS = new Set(['node_modules', 'repos', 'venv', '__pycache__']);
const MAX_NOTE_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 12;

const ext = (p) => path.extname(p).toLowerCase();
const toPosix = (p) => p.split(path.sep).join('/');

// Sin tildes ni mayúsculas, para que "pagina" encuentre "Página".
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Notas y adjuntos del vault. Saltea ocultos, symlinks y repos de código anidados
// (tienen miles de README que no son notas).
export async function listVault(root) {
  const notes = [], assets = [];
  async function walk(dir, depth) {
    if (depth > MAX_DEPTH) return;
    const items = await fs.readdir(dir, { withFileTypes: true });
    if (depth > 0 && items.some(i => i.name === '.git')) return;
    for (const it of items) {
      if (it.name.startsWith('.')) continue;
      const full = path.join(dir, it.name);
      if (it.isDirectory()) {
        if (!SKIP_DIRS.has(it.name.toLowerCase())) {
          // Una subcarpeta ilegible no tiene que tirar abajo todo el listado
          try { await walk(full, depth + 1); } catch (e) { console.warn('[vault] carpeta ilegible:', e.code || e.message); }
        }
        continue;
      }
      if (!it.isFile()) continue;
      const bucket = NOTE_EXTS.has(ext(it.name)) ? notes : (ASSET_MIME[ext(it.name)] ? assets : null);
      if (!bucket) continue;
      let st;
      try { st = await fs.stat(full); } catch { continue; } // borrada entre el listado y el stat
      bucket.push({ path: toPosix(path.relative(root, full)), full, mtime: Math.round(st.mtimeMs), size: st.size });
    }
  }
  await walk(root, 0);
  return { notes, assets };
}

// Frontmatter YAML simple: escalares, [a, b] y listas con guiones.
export function parseFrontmatter(text) {
  const m = text.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  const unquote = (v) => v.replace(/^(["'])([\s\S]*)\1$/, '$2');
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && key) { meta[key] = [].concat(meta[key] || [], unquote(item[1].trim())); continue; }
    const kv = line.match(/^([\p{L}\w-]+)\s*:\s*(.*)$/u);
    if (!kv) continue;
    key = kv[1];
    const v = kv[2].trim();
    meta[key] = /^\[(?!\[).*\]$/.test(v)
      ? v.slice(1, -1).split(',').map(x => unquote(x.trim())).filter(Boolean)
      : unquote(v);
  }
  return { meta, body: text.slice(m[0].length) };
}

const stripCode = (s) => s.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, '').replace(/`[^`\n]*`/g, '');

// Destinos de [[wikilinks]] y de [links](relativos.md), tal como están escritos.
export function extractTargets(body) {
  const clean = stripCode(body);
  const out = new Set();
  for (const m of clean.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const t = m[1].split('|')[0].split('#')[0].replace(/\\$/, '').trim();
    if (t) out.add(t);
  }
  for (const m of clean.matchAll(/\]\(<?([^)<>\n]+?)>?(?:\s+"[^"]*")?\)/g)) {
    const href = m[1].split('#')[0].trim();
    if (!href || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) continue;
    let t; try { t = decodeURIComponent(href); } catch { t = href; }
    out.add(t);
  }
  return [...out];
}

const excerptOf = (body) => {
  for (const block of stripCode(body).split(/\n\s*\n/)) {
    const t = block.trim();
    if (!t || /^(#|\||---|!\[|<)/.test(t)) continue;
    return t
      .replace(/^>\s*(\[![^\]]*\][+-]?\s*)?/gm, '').replace(/^\s*[-*]\s+(\[.\]\s+)?/gm, '')
      .replace(/!?\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]{1,3}/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);
  }
  return '';
};

const TICKET_FIELDS = ['status', 'cliente', 'siguiente', 'espera_a', 'vence', 'trabajado'];

export function parseNote(rel, content) {
  const { meta, body } = parseFrontmatter(content);
  const file = path.posix.basename(rel).replace(/\.(md|markdown)$/i, '');
  const parent = path.posix.basename(path.posix.dirname(rel));
  // Nombres genéricos (un CLAUDE.md por carpeta): sin la carpeta son indistinguibles
  const generic = /^(_index|index|readme|claude|log|map)$/i.test(file) && parent && parent !== '.';
  const note = {
    path: rel,
    name: generic ? `${file} · ${parent}` : file,
    tags: [].concat(meta.tags || []).map(String).filter(Boolean),
    targets: extractTargets(body),
    excerpt: excerptOf(body),
  };
  // Solo las fichas de una carpeta Tickets/: una plantilla o una nota suelta con ese type no va al tablero
  if (meta.type === 'ticket' && /(^|\/)Tickets\/[^/]+$/.test(rel)) {
    note.ticket = { title: String(meta.title || file) };
    for (const k of TICKET_FIELDS) note.ticket[k] = meta[k] ? String(meta[k]) : '';
  }
  return note;
}

// Resuelve links como Obsidian: ruta exacta, relativa a la nota, final de ruta o nombre.
// Con nombres repetidos gana la carpeta de la nota y después la ruta más corta.
export function makeResolver(paths) {
  const exact = new Map(), byBase = new Map();
  const norm = (p) => p.normalize('NFC').toLowerCase().replace(/\.(md|markdown)$/, '');
  for (const p of paths) {
    const k = norm(p);
    exact.set(k, p);
    const b = path.posix.basename(k);
    if (!byBase.has(b)) byBase.set(b, []);
    byBase.get(b).push(p);
  }
  return (target, fromPath = '') => {
    const t = norm(target.replace(/^\/+/, ''));
    if (exact.has(t)) return exact.get(t);
    const dir = path.posix.dirname(fromPath);
    const rel = norm(path.posix.normalize(path.posix.join(dir, target)));
    if (exact.has(rel)) return exact.get(rel);
    const tail = t.replace(/^(\.\.?\/)+/, '');
    const cands = (byBase.get(path.posix.basename(tail)) || [])
      .filter(p => norm(p) === tail || norm(p).endsWith('/' + tail));
    if (!cands.length) return null;
    return cands.slice().sort((a, b) =>
      (path.posix.dirname(b) === dir) - (path.posix.dirname(a) === dir) || a.length - b.length || a.localeCompare(b))[0];
  };
}

// Vista única de un conjunto de notas, venga del disco o de la copia en la nube.
// `entries`: [{ path, mtime, size, note, text() }] · `assets`: [{ path, mtime, size }]
export function buildVaultView(entries, assets) {
  const resolve = makeResolver([...entries.map(e => e.path), ...assets.map(a => a.path)]);
  const byPath = new Map(entries.map(e => [e.path, e]));
  const links = new Map(), back = new Map();
  for (const e of entries) {
    const out = new Set();
    for (const t of e.note.targets) {
      const p = resolve(t, e.path);
      if (p && p !== e.path && byPath.has(p)) out.add(p);
    }
    links.set(e.path, [...out]);
    for (const p of out) { if (!back.has(p)) back.set(p, []); back.get(p).push(e.path); }
  }
  return {
    index: () => {
      const pos = new Map(entries.map((e, i) => [e.path, i]));
      return entries.map(e => ({
        path: e.path, name: e.note.name, mtime: e.mtime, size: e.size, excerpt: e.note.excerpt,
        ...(e.note.ticket ? { ticket: e.note.ticket } : {}),
        links: links.get(e.path).map(p => pos.get(p)), // posiciones, no rutas: el índice pesa la mitad
      }));
    },
    assets: () => assets.map(({ path: p, mtime, size }) => ({ path: p, mtime, size })),
    hasAsset: (p) => assets.find(a => a.path === p) || null,
    note: async (p) => {
      const e = byPath.get(p);
      if (!e) return null;
      return {
        path: p, name: e.note.name, mtime: e.mtime, size: e.size, tags: e.note.tags, content: await e.text(),
        linkMap: Object.fromEntries(e.note.targets.map(t => [t, resolve(t, p)])),
        backlinks: back.get(p) || [],
      };
    },
    search: async (q, max = 40) => {
      const terms = fold(q).split(/\s+/).filter(Boolean);
      if (!terms.length) return [];
      const hits = [];
      for (const e of entries) {
        const name = fold(e.note.name);
        e.folded ??= fold(e.path + '\n' + await e.text());
        if (!terms.every(t => e.folded.includes(t) || name.includes(t))) continue;
        hits.push({ e, score: terms.filter(t => name.includes(t)).length });
      }
      hits.sort((a, b) => b.score - a.score || b.e.mtime - a.e.mtime);
      return Promise.all(hits.slice(0, max).map(async ({ e }) => {
        // El fragmento sale del cuerpo: el frontmatter no dice nada al leerlo
        const { body } = parseFrontmatter(await e.text());
        const folded = fold(body);
        const at = terms.map(t => folded.indexOf(t)).filter(i => i >= 0);
        let snippet = e.note.excerpt;
        if (at.length) {
          const from = Math.max(0, Math.min(...at) - 50), to = Math.min(body.length, from + 180);
          snippet = (from ? '…' : '') + body.slice(from, to).replace(/\s+/g, ' ').trim() + (to < body.length ? '…' : '');
        }
        return { path: e.path, name: e.note.name, mtime: e.mtime, snippet };
      }));
    },
  };
}

// Lector del vault en disco. Relee solo lo que cambió (mtime o tamaño).
export function createLiveVault(root) {
  const cache = new Map();
  let last = null, lastAt = 0, inflight = null;
  async function load() {
    const { notes, assets } = await listVault(root);
    const seen = new Set();
    const entries = [];
    for (const n of notes) {
      seen.add(n.path);
      let e = cache.get(n.path);
      if (!e || e.mtime !== n.mtime || e.size !== n.size) {
        let content;
        try { content = n.size > MAX_NOTE_BYTES ? '' : await fs.readFile(n.full, 'utf-8'); } catch { continue; }
        e = {
          path: n.path, mtime: n.mtime, size: n.size, note: parseNote(n.path, content),
          text: async () => (n.size > MAX_NOTE_BYTES ? `_(nota de ${Math.round(n.size / 1048576)} MB: abrila en Obsidian)_` : content),
        };
        cache.set(n.path, e);
      }
      entries.push(e);
    }
    for (const k of cache.keys()) if (!seen.has(k)) cache.delete(k);
    return buildVaultView(entries, assets);
  }
  return {
    root,
    view: async ({ fresh = false } = {}) => {
      if (!fresh && last && Date.now() - lastAt < 3000) return last;
      inflight ??= load().then(v => { last = v; lastAt = Date.now(); return v; }).finally(() => { inflight = null; });
      return inflight;
    },
  };
}

export function snapshotView(snapshot) {
  const entries = (snapshot.notes || []).map(n => ({
    path: n.path, mtime: n.mtime, size: n.size, note: parseNote(n.path, n.content), text: async () => n.content,
  }));
  return buildVaultView(entries, snapshot.assets || []);
}

// ---- Qué puede salir de la Mac ----

const SECRET_RES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,})/,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\./,
  /\b[a-z][a-z0-9+]*:\/\/[^\s/:@]+:[^\s@]+@/i,
  /(?:password|passwd|contrase[nñ]a|clave|pin|token|secret|api[_ -]?key)[`*"' ]*[:=][`*"' ]*[^\s`*"']{4,}/i,
];

const under = (p, base) => p === base || p.startsWith(base + '/');

// Lista permitida, no lista prohibida: una carpeta nueva no sube hasta que se la agregue.
//   include: carpetas o notas que pueden subir
//   exclude: excepciones dentro de include
//   trusted: dentro de include, las que suben aunque nombren a un cliente (nunca con claves)
//   terms:   nombres de clientes; se suman solas las carpetas de Projects/ que no están en include
export function makeUploadFilter({ include = [], exclude = [], trusted = [], terms = [] }) {
  const esc = (s) => fold(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const list = [...new Set(terms.map(t => String(t).trim()).filter(Boolean))];
  const termRe = list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'u') : null;
  const included = (p) => include.some(b => under(p, b)) && !exclude.some(b => under(p, b));
  const isTrusted = (p) => trusted.some(b => under(p, b));
  return {
    included,
    // Un adjunto no se puede revisar por texto: solo suben los de carpetas de confianza
    asset: (p) => included(p) && isTrusted(p),
    // null = puede subir; si no, el motivo por el que se queda
    withhold: (p, content) => {
      if (SECRET_RES.some(re => re.test(content))) return 'parece tener una clave';
      if (!isTrusted(p) && termRe?.test(fold(p + '\n' + content))) return 'nombra a un cliente';
      return null;
    },
  };
}
