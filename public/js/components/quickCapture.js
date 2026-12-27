// quickCapture.js — Cmd+K command palette + search

import { openTodos, addTodo } from '../state.js';
import { api } from '../api.js';
import { toast } from './toast.js';
import { router } from '../router.js';
import { escapeHtml, debounce } from '../utils.js';

const COMMANDS = [
  { cmd: '/hoy',        label: 'Ir a Hoy',         route: 'today' },
  { cmd: '/pendientes', label: 'Ir a Pendientes',  route: 'todos' },
  { cmd: '/pomodoro',   label: 'Ir a Pomodoro',    route: 'pomodoro' },
  { cmd: '/obsidian',   label: 'Ir a Obsidian',    route: 'obsidian' },
  { cmd: '/fitness',    label: 'Ir a Fitness',     route: 'fitness' },
  { cmd: '/cuentas',    label: 'Ir a Cuentas',     route: 'bills' },
  { cmd: '/promos',     label: 'Ir a Promociones', route: 'promos' },
  { cmd: '/empleado',   label: 'Ir a Empleado',    route: 'payroll' },
  { cmd: '/vuelos',     label: 'Ir a Vuelos',      route: 'flights' },
  { cmd: '/btc',        label: 'Ir a BTC Alerts',  route: 'btcAlerts' },
  { cmd: '/ajustes',    label: 'Ir a Ajustes',     route: 'settings' },
];

let backdrop, input, hints, activeIdx = 0, currentList = [];
let searchHits = [];
let searchQuery = '';
let lastSearchErrToast = 0;

const close = () => {
  backdrop.classList.remove('open');
  input.value = '';
  activeIdx = 0;
};
export const isQuickCaptureOpen = () => !!backdrop?.classList.contains('open');
export const closeQuickCapture = () => { if (backdrop) close(); };

const buildList = (q) => {
  const ql = q.toLowerCase();
  if (!q) {
    return [
      { kind: 'hint', label: 'Escribí para agregar un pendiente o buscar en tus notas, o usá /comando.', cmd: '?', dim: true },
      ...COMMANDS.slice(0, 6),
    ];
  }
  if (q.startsWith('/')) {
    return COMMANDS.filter(c => c.cmd.startsWith(ql));
  }

  const list = [];
  list.push({ kind: 'create', label: `Agregar a Pendientes: ${q}`, cmd: '+' });
  list.push(...openTodos()
    .filter(t => t.text.toLowerCase().includes(ql))
    .slice(0, 5)
    .map(t => ({ kind: 'todo', label: t.text, cmd: t.catName || 'pendiente', route: 'todos' })));

  // Notas de Obsidian (vault en vivo o copia de la nube)
  if (searchQuery === ql) {
    for (const h of searchHits.slice(0, 8)) {
      list.push({ kind: 'open-note', label: `${h.name} — ${h.snippet}`, cmd: 'nota', path: h.path });
    }
  }

  // Commands
  list.push(...COMMANDS.filter(c => c.label.toLowerCase().includes(ql)).slice(0, 3));

  return list;
};

const render = () => {
  const q = input.value.trim();
  const list = buildList(q);
  currentList = list;
  if (activeIdx >= list.length) activeIdx = Math.max(0, list.length - 1);

  hints.innerHTML = list.map((item, i) => {
    return `
      <div class="qc-hint ${i === activeIdx ? 'active' : ''} ${item.dim ? 'muted' : ''}" data-i="${i}">
        <span class="cmd">${escapeHtml(item.cmd || '')}</span>
        <span class="label">${escapeHtml(item.label)}</span>
      </div>
    `;
  }).join('') || `<div class="qc-hint muted">Sin resultados.</div>`;

  hints.querySelectorAll('.qc-hint').forEach(node => {
    node.addEventListener('click', () => { activeIdx = Number(node.dataset.i); execute(); });
  });
};

// Busca en las notas cuando se deja de tipear.
const runVaultSearch = debounce(async () => {
  const q = (input?.value || '').trim().toLowerCase();
  if (q.startsWith('/') || q.length < 2) { searchHits = []; searchQuery = ''; return; }
  let hits = [];
  try { hits = (await api.searchObsidian(q)).hits || []; }
  catch (e) {
    // Corre por tecleo: un toast por error cada 10s alcanza
    if (Date.now() - lastSearchErrToast > 10_000) {
      lastSearchErrToast = Date.now();
      toast('La búsqueda en las notas falló: ' + e.message, 'error');
    }
  }
  if ((input?.value || '').trim().toLowerCase() !== q) return; // llegó tarde: ya se escribió otra cosa
  searchHits = hits; searchQuery = q;
  render();
}, 350);

const debouncedRender = debounce(() => { render(); runVaultSearch(); }, 80);

const execute = () => {
  const item = currentList[activeIdx];
  const q = input.value.trim();
  if (!item && !q) return close();

  if (item?.route) { router.go(item.route); return close(); }
  if (item?.kind === 'open-note') { router.go(`obsidian/nota/${item.path}`); return close(); }
  if (q && (item?.kind === 'create' || !item)) {
    addTodo(q);
    toast('Agregado a Pendientes', 'success', { actionLabel: 'Ver', onAction: () => router.go('todos') });
  }
  close();
};

export const initQuickCapture = () => {
  backdrop = document.getElementById('qc-backdrop');
  input = document.getElementById('qc-input');
  hints = document.getElementById('qc-hints');
  if (!backdrop || !input || !hints) return;

  input.addEventListener('input', debouncedRender);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return close();
    if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = Math.min(currentList.length - 1, activeIdx + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = Math.max(0, activeIdx - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); execute(); }
  });

  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

  const btn = document.getElementById('quick-capture-btn');
  if (btn) btn.addEventListener('click', () => openQuickCapture());

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'p')) {
      e.preventDefault();
      openQuickCapture();
    }
  });
};

export const openQuickCapture = () => {
  backdrop.classList.add('open');
  setTimeout(() => input.focus(), 50);
  render();
};
