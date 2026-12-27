// markdown.js — pasa una nota de Obsidian a DOM: frontmatter afuera, [[links]], ![[embeds]],
// callouts, ==resaltado== y diagramas Mermaid. El HTML crudo de la nota nunca se ejecuta.

import { escapeHtml, sanitizeUrl } from '../utils.js';

const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.min.js';
const MERMAID_SRI = 'sha384-EOXBFmc3gx5mb+vn0vPvvGqACToJD24hhacX5Yx+8NUUQrHIle/Qi5Bg9o3zKwW2';
const IMG_RE = /\.(png|jpe?g|gif|webp)$/i;
const SAFE_TAGS = 'br|hr|sub|sup|kbd|mark|u|b|i|strong|em|details|summary';

export const splitFrontmatter = (text) => {
  const m = text.match(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/);
  return m ? text.slice(m[0].length) : text;
};

// HTML embebido: se escapa todo y se devuelven solo unas pocas etiquetas sin atributos.
const safeHtml = (raw) => escapeHtml(raw.replace(/<!--[\s\S]*?-->/g, ''))
  .replace(new RegExp(`&lt;(/?(?:${SAFE_TAGS}))\\s*/?&gt;`, 'gi'), '<$1>');

let parser = null;
const getParser = () => {
  if (parser) return parser;
  parser = new window.marked.Marked({
    gfm: true,
    renderer: { html: (token) => safeHtml(token.text ?? token.raw ?? '') },
    extensions: [
      {
        name: 'wikilink', level: 'inline',
        start: (src) => { const i = src.search(/!?\[\[/); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const m = /^(!?)\[\[([^\]\n]+)\]\]/.exec(src);
          if (!m) return undefined;
          const [ref, ...alias] = m[2].replace(/\\\|/g, '|').split('|');
          const [target, ...heading] = ref.split('#');
          return { type: 'wikilink', raw: m[0], embed: !!m[1], target: target.trim(), heading: heading.join('#').trim(), alias: alias.join('|').trim() };
        },
        renderer: (t) => `<a data-wiki="${escapeHtml(t.target)}" data-heading="${escapeHtml(t.heading)}"${t.embed ? ' data-embed="1"' : ''}>${
          escapeHtml(t.alias && !/^\d+(x\d+)?$/.test(t.alias) ? t.alias : (t.target.split('/').pop() || t.heading))}</a>`,
      },
      {
        name: 'highlight', level: 'inline',
        start: (src) => { const i = src.indexOf('=='); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const m = /^==(?=\S)([^=\n]+?)==/.exec(src);
          return m ? { type: 'highlight', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined;
        },
        renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; },
      },
    ],
  });
  return parser;
};

export const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');

const asset = (a, target, path, assetUrl) => {
  const url = assetUrl(path);
  if (IMG_RE.test(path)) {
    const link = document.createElement('a');
    link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.className = 'ob-img';
    const img = document.createElement('img');
    img.src = url; img.alt = target; img.loading = 'lazy';
    link.append(img);
    a.replaceWith(link);
  } else {
    a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.className = 'ob-file';
  }
};

const callouts = (root) => {
  for (const q of root.querySelectorAll('blockquote')) {
    const p = q.firstElementChild;
    const m = p?.tagName === 'P' && p.innerHTML.match(/^\s*\[!([\w-]+)\][+-]?[ \t]*([^\n]*)\n?/);
    if (!m) continue;
    q.className = `ob-callout is-${m[1].toLowerCase()}`;
    const title = document.createElement('div');
    title.className = 'ob-callout-t';
    title.innerHTML = m[2].trim() || escapeHtml(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase());
    p.innerHTML = p.innerHTML.slice(m[0].length);
    if (!p.innerHTML.trim()) p.remove();
    q.prepend(title);
  }
};

// Devuelve { fragment, headings }. `linkMap`: destino escrito → ruta en el vault (o null).
export const renderNote = (content, { linkMap = {}, noteHref, assetUrl }) => {
  const tpl = document.createElement('template'); // inerte: no carga imágenes ni corre nada
  tpl.innerHTML = getParser().parse(splitFrontmatter(content));
  const root = tpl.content;

  for (const a of root.querySelectorAll('a[data-wiki]')) {
    const { wiki, heading } = a.dataset;
    const path = wiki ? linkMap[wiki] : '';
    if (!wiki && heading) { a.dataset.jump = slug(heading); a.href = '#'; continue; }
    if (!path) { a.classList.add('is-missing'); a.title = 'Esa nota no está acá'; continue; }
    if (/\.(md|markdown)$/i.test(path)) { a.href = noteHref(path); if (heading) a.dataset.then = slug(heading); }
    else asset(a, wiki, path, assetUrl);
  }
  for (const a of root.querySelectorAll('a[href]:not([data-wiki]):not(.ob-img)')) {
    const href = a.getAttribute('href');
    const web = sanitizeUrl(href) || (/^(mailto|obsidian):/i.test(href) ? href : null);
    if (web) { a.href = web; a.target = '_blank'; a.rel = 'noopener noreferrer'; continue; }
    if (href.startsWith('#')) { let h = href.slice(1); try { h = decodeURIComponent(h); } catch { /* queda como vino */ } a.dataset.jump = slug(h); continue; }
    let target = href.split('#')[0];
    try { target = decodeURIComponent(target); } catch { /* queda como vino */ }
    const path = linkMap[target];
    if (!path) { a.removeAttribute('href'); a.classList.add('is-missing'); continue; }
    if (/\.(md|markdown)$/i.test(path)) a.href = noteHref(path); else asset(a, target, path, assetUrl);
  }
  for (const img of root.querySelectorAll('img:not(.ob-img img)')) {
    let src = img.getAttribute('src') || '';
    if (/^https:\/\//i.test(src)) { img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; continue; }
    try { src = decodeURIComponent(src); } catch { /* queda como vino */ }
    if (linkMap[src]) { img.src = assetUrl(linkMap[src]); img.loading = 'lazy'; }
    else img.replaceWith(document.createTextNode(`[imagen: ${img.alt || src}]`));
  }
  callouts(root);
  for (const t of root.querySelectorAll('table')) {
    const wrap = document.createElement('div');
    wrap.className = 'ob-table';
    t.replaceWith(wrap);
    wrap.append(t);
  }
  const headings = [], used = new Map();
  for (const h of root.querySelectorAll('h1,h2,h3,h4')) {
    const base = slug(h.textContent) || 'seccion';
    const n = used.get(base) || 0;
    used.set(base, n + 1);
    h.dataset.anchor = n ? `${base}-${n}` : base;
    headings.push({ level: Number(h.tagName[1]), text: h.textContent, anchor: h.dataset.anchor });
  }
  return { fragment: root, headings };
};

// ----- Mermaid: pesa 3 MB, así que se baja recién cuando una nota tiene un diagrama -----
let mermaidLoading = null;
const loadMermaid = () => (mermaidLoading ??= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = MERMAID_URL; s.integrity = MERMAID_SRI; s.crossOrigin = 'anonymous';
  s.onload = () => resolve(window.mermaid);
  s.onerror = () => { mermaidLoading = null; s.remove(); reject(new Error('no pude bajar Mermaid')); };
  document.head.append(s);
}));

let diagramSeq = 0;
export const renderDiagrams = async (root) => {
  const blocks = [...root.querySelectorAll('pre > code.language-mermaid')];
  if (!blocks.length) return;
  let mermaid;
  try { mermaid = await loadMermaid(); }
  catch (e) { console.warn('[obsidian] mermaid', e); return; } // queda el código del diagrama a la vista
  const light = document.documentElement.dataset.theme === 'light';
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: light ? 'default' : 'dark' });
  for (const code of blocks) {
    if (!code.isConnected) return; // ya se abrió otra nota
    try {
      const { svg } = await mermaid.render(`ob-diagram-${++diagramSeq}`, code.textContent);
      const box = document.createElement('div');
      box.className = 'ob-diagram';
      box.innerHTML = svg;
      code.parentElement.replaceWith(box);
    } catch (e) {
      console.warn('[obsidian] diagrama inválido', e);
      code.parentElement.title = 'Este diagrama tiene un error de sintaxis';
    }
  }
};
