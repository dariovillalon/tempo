// today.js — Hoy: qué sigue, reuniones, pendientes y lo que vence

import { state, openTodos, addTodo, setTodoDone } from '../state.js';
import { api } from '../api.js';
import { todayKey, fmtDate, minsToHrs, escapeHtml, pad, pomodoroStreak } from '../utils.js';
import { router } from '../router.js';
import { toast } from '../components/toast.js';
import { openReviewModal } from '../components/reviewModal.js';
import { fitnessTodaySnapshot } from './fitness.js';
import { promosForDay } from './promos.js';
import { dueInfo } from './bills.js';

// Tips de "La psicología del dinero" (Morgan Housel), uno por capítulo. Rota por día.
const MONEY_TIPS = [
  { n: 1, text: 'Nadie está loco: cada uno decide con la plata según su historia. No te juzgues (ni juzgues) tan rápido.' },
  { n: 2, text: 'Suerte y riesgo: detrás de muchos éxitos y fracasos hay azar. No copies ciegamente ni te castigues por un mal resultado.' },
  { n: 3, text: 'Nunca es suficiente: si no sabés cuándo parar, ninguna cifra alcanza. Definí tu "suficiente".' },
  { n: 4, text: 'Interés compuesto: lo que importa no es el rendimiento espectacular, sino uno bueno sostenido por mucho tiempo.' },
  { n: 5, text: 'Hacerse rico vs. seguir siéndolo: ganar es una cosa, conservar es otra (humildad + frugalidad + algo de paranoia).' },
  { n: 6, text: 'Cara o cruz: podés equivocarte la mitad de las veces e ir muy bien. Unas pocas decisiones explican casi todo.' },
  { n: 7, text: 'Libertad: el mayor dividendo del dinero es controlar tu tiempo. Esa es la verdadera riqueza.' },
  { n: 8, text: 'La paradoja del auto: nadie te admira por tus cosas tanto como creés. Comprás status que casi nadie mira.' },
  { n: 9, text: 'Riqueza es lo que NO ves: son los autos no comprados y el dinero ahorrado. Lo que mostrás es gasto, no riqueza.' },
  { n: 10, text: 'Ahorrar: tu tasa de ahorro pesa más que tu ingreso o tu rendimiento. Podés ahorrar sin una razón puntual.' },
  { n: 11, text: 'Razonable > racional: elegí una estrategia que puedas sostener y con la que duermas, aunque no sea "óptima".' },
  { n: 12, text: 'Sorpresa: lo más importante suele ser lo que nadie vio venir. Esperá lo inesperado.' },
  { n: 13, text: 'Margen de error: dejá colchón. El margen de seguridad te deja aguantar para que el largo plazo juegue a favor.' },
  { n: 14, text: 'Vas a cambiar: tus metas de hoy no son las de mañana. Evitá los extremos y aceptá que vas a cambiar de idea.' },
  { n: 15, text: 'Nada es gratis: la volatilidad es el precio de los buenos rendimientos. Pagalo como entrada, no como multa.' },
  { n: 16, text: 'Cuidado con las señales: no copies a quien juega otro juego (otro horizonte y objetivos) distinto al tuyo.' },
  { n: 17, text: 'El pesimismo seduce: suena más inteligente, pero el optimismo paciente suele pagar mejor.' },
  { n: 18, text: 'Creés lo que te conviene: ojo con las historias que te contás sobre el dinero.' },
  { n: 19, text: 'Sé humilde en el éxito y compasivo en el fracaso. Jugá tu propio juego.' },
  { n: 20, text: 'Simplificá: ahorrá mucho, invertí en algo amplio y barato, y dejá pasar el tiempo.' },
];
const dayOfYear = () => { const d = new Date(); return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000); };
const dailyMoneyTip = () => MONEY_TIPS[dayOfYear() % MONEY_TIPS.length];
const ACTIVE_BREAKS = [
  'Parate, estirá cuello y hombros 1–2 min.',
  'Caminá 2 min y aprovechá para tomar agua.',
  'Regla 20-20-20: mirá algo lejano 20 seg y respirá hondo.',
  'Movilidad: 5 sentadillas + rotaciones de cadera y muñecas.',
  'Levantate, soltá la espalda y relajá la mandíbula.',
];
const activeBreakTip = () => ACTIVE_BREAKS[new Date().getHours() % ACTIVE_BREAKS.length];

// Tablero "Lo que sigue": próxima comida, estado nutrición/agua, pausa activa y recomendación.
const buildNextUp = () => {
  const snap = fitnessTodaySnapshot();
  const rows = [];
  if (snap.hasProfile && snap.nextMeal) {
    const hh = String(snap.nextMeal.hour).padStart(2, '0');
    rows.push(`<div class="nx-row"><span class="nx-ico">🍽️</span><div><b>Próxima comida:</b> ${escapeHtml(snap.nextMeal.label)} · ~${hh}:00 <span class="muted">(~${snap.nextMeal.kcal} kcal, ${snap.nextMeal.prot} g prot)</span></div></div>`);
  }
  let chips = '';
  if (snap.hasProfile) {
    const chip = (lbl, val, goal, unit, ok) => `<span class="nx-chip ${ok ? 'ok' : ''}">${lbl} ${val}/${goal}${unit}</span>`;
    chips = `<div class="nx-chips">
      ${chip('🔥', snap.calories, snap.calTarget, '', snap.calories >= snap.calTarget)}
      ${chip('🥩', snap.protein, snap.protTarget, 'g', snap.protein >= snap.protTarget * 0.95)}
      ${chip('💧', (snap.water / 1000).toFixed(1), (snap.waterGoal / 1000).toFixed(1), 'L', snap.water >= snap.waterGoal)}
    </div>`;
  }
  const alertsHtml = (snap.alerts || []).map(a => `<div class="fit-alert ${a.level}">${escapeHtml(a.text)}</div>`).join('');
  const rec = snap.recommendation ? `<div class="nx-row"><span class="nx-ico">💡</span><div><b>Recomendación:</b> ${escapeHtml(snap.recommendation.text)}</div></div>` : '';
  const breakRow = `<div class="nx-row"><span class="nx-ico">🤸</span><div><b>Pausa activa:</b> ${escapeHtml(activeBreakTip())}</div></div>`;
  const prompt = !snap.hasProfile ? '<div class="muted text-xs">Completá tu perfil en Fitness para ver comida, proteína y agua acá.</div>' : '';
  const inner = rows.join('') + chips + alertsHtml + breakRow + rec + prompt;
  return `<div class="card nextup-card"><div class="card-title">Lo que sigue</div>${inner || '<div class="muted text-xs">Nada pendiente ahora mismo. 👌</div>'}</div>`;
};

const buildMoneyTip = () => {
  const tip = dailyMoneyTip();
  return `<div class="card moneytip-card"><div class="nx-row"><span class="nx-ico">💰</span><div><b>Psicología del dinero · cap. ${tip.n}:</b> ${escapeHtml(tip.text)}</div></div></div>`;
};

// --- Card "Hoy también": promos que aplican hoy, cuentas por vencer y BTC.
// El bloque BTC se completa async después del render (nunca bloquea la vista):
// si el fetch falla queda oculto y solo se loguea un warn.
const DUE_SOON_DAYS = 5;

const buildHoyTambien = () => {
  const promosHoy = promosForDay(state.promos || [], new Date().getDay());
  const cuentas = dueInfo(state.bills || []).filter(i => i.days <= DUE_SOON_DAYS);

  const promoSec = promosHoy.length ? `
    <div class="nx-row"><span class="nx-ico">🎟️</span><div><b>Promos de hoy:</b>
      <div class="nx-chips" style="margin:6px 0 0">
        ${promosHoy.map(p => `<span class="nx-chip">${escapeHtml([p.name, p.benefit].filter(Boolean).join(' · ') || '(sin nombre)')}</span>`).join('')}
      </div>
    </div></div>` : '';

  const cuentasSec = cuentas.map(i => {
    const nm = `<b>${escapeHtml(i.name || '(sin nombre)')}</b>`;
    if (i.overdue) {
      const hace = -i.days;
      return `<div class="nx-row"><span class="nx-ico">⚠️</span><div>${nm} <span style="color:var(--red-text)">vencida ${hace === 1 ? 'ayer' : `hace ${hace} días`}</span></div></div>`;
    }
    const when = i.days === 0 ? 'vence hoy' : i.days === 1 ? 'vence mañana' : `vence en ${i.days} días`;
    return `<div class="nx-row"><span class="nx-ico">💡</span><div>${nm} ${when}</div></div>`;
  }).join('');

  // Fila BTC oculta hasta que el fetch async traiga precio (ver loadHoyBtc).
  const btcSec = `<div class="nx-row" id="hoy-btc-row" style="display:none"><span class="nx-ico">₿</span><div id="hoy-btc"></div></div>`;

  const hasContent = promosHoy.length > 0 || cuentas.length > 0;
  // Sin promos ni cuentas, la card entera queda oculta (nada de chrome muerto);
  // se muestra sola si después llega el precio de BTC.
  return `<div class="card" id="hoy-tambien" ${hasContent ? '' : 'style="display:none"'}>
    <div class="card-title">Hoy también</div>
    ${promoSec}${cuentasSec}${btcSec}
  </div>`;
};

const fmtBtcK = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n)));

let btcTodayCache = { text: '', fetchedAt: 0 };
const HOY_BTC_TTL_MS = 60 * 1000;

const loadHoyBtc = async (root) => {
  if (!btcTodayCache.text || (Date.now() - btcTodayCache.fetchedAt) > HOY_BTC_TTL_MS) {
    const [pRes, aRes] = await Promise.allSettled([api.getBtcPrice(), api.listBtcAlerts()]);
    const snap = (pRes.status === 'fulfilled' && pRes.value?.snapshot)
      || (aRes.status === 'fulfilled' && aRes.value?.snapshot) || null;
    const price = Number(snap?.price);
    if (!isFinite(price) || price <= 0) {
      const err = pRes.status === 'rejected' ? pRes.reason : (aRes.status === 'rejected' ? aRes.reason : '(sin snapshot)');
      console.warn('[hoy] precio BTC no disponible', err);
      return;
    }
    let text = fmtBtcK(price);
    const activas = aRes.status === 'fulfilled'
      ? (aRes.value?.alerts || []).filter(a => a && a.active && isFinite(Number(a.target)) && Number(a.target) > 0)
      : [];
    if (activas.length) {
      const near = activas.reduce((best, a) =>
        Math.abs(Number(a.target) - price) < Math.abs(Number(best.target) - price) ? a : best);
      const pct = ((Number(near.target) - price) / price) * 100;
      text += ` · alerta a ${fmtBtcK(Number(near.target))} (${pct >= 0 ? '+' : ''}${Math.round(pct)}%)`;
    }
    btcTodayCache = { text, fetchedAt: Date.now() };
  }
  // El usuario puede haber navegado mientras tanto: si los nodos ya no están, no pasa nada.
  const span = root.querySelector('#hoy-btc');
  if (!span || !btcTodayCache.text) return;
  span.textContent = btcTodayCache.text;
  const row = root.querySelector('#hoy-btc-row'); if (row) row.style.display = '';
  const card = root.querySelector('#hoy-tambien'); if (card) card.style.display = '';
};

// --- Reuniones de hoy: salen de los calendarios de Google conectados en Ajustes.
// Se cachean un minuto; la card queda oculta mientras no haya un calendario conectado.
const EMPTY_MEETINGS = { day: null, events: [], connected: false, fetchedAt: 0 };
let meetings = EMPTY_MEETINGS;
const MEETINGS_TTL_MS = 60 * 1000;
export const invalidateMeetingsCache = () => { meetings = EMPTY_MEETINGS; };
const loadTodayMeetings = async (root) => {
  const key = todayKey();
  if (meetings.day === key && (Date.now() - meetings.fetchedAt) < MEETINGS_TTL_MS) return;
  try {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setHours(23, 59, 59, 999);
    const res = await api.getCalendarEvents(start.toISOString(), end.toISOString());
    meetings = { day: key, events: res.connected ? (res.events || []) : [], connected: !!res.connected, fetchedAt: Date.now() };
  } catch (e) {
    console.warn('[hoy] no pude leer el calendario', e);
    meetings = { ...EMPTY_MEETINGS, day: key, fetchedAt: Date.now() };
  }
  const card = root.querySelector('#today-meetings');
  if (card) { card.style.display = meetings.connected ? '' : 'none'; card.innerHTML = renderMeetings(); }
};

const greeting = () => {
  const h = new Date().getHours();
  if (h < 6)  return 'Madrugada';
  if (h < 12) return 'Buen día';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

const TODOS_EN_HOY = 8;

const renderTodosCard = () => {
  const open = openTodos();
  const rows = open.slice(0, TODOS_EN_HOY).map(t => `
    <label class="hoy-todo">
      <input type="checkbox" data-hoy-done="${t.id}">
      <span class="hoy-todo-text">${escapeHtml(t.text || '(sin texto)')}</span>
      ${t.catName ? `<span class="muted text-xs">${escapeHtml(t.catName)}</span>` : ''}
    </label>`).join('');
  const rest = open.length - TODOS_EN_HOY;
  return `<div class="card">
    <div class="card-header">
      <div class="card-title">Pendientes</div>
      <button class="btn btn-sm btn-ghost" id="hoy-todos-all">${rest > 0 ? `Ver los ${open.length}` : 'Abrir'} →</button>
    </div>
    <input type="text" class="input" id="hoy-todo-new" value="${escapeHtml(draft)}" placeholder="Agregar pendiente… (Enter)" enterkeyhint="done">
    <div class="hoy-todos">${rows || '<div class="muted text-sm" style="padding:8px 0">Nada pendiente. 👌</div>'}</div>
  </div>`;
};

// Hoy se redibuja entera (al agregar uno, al volver a la pestaña): el campo conserva
// lo que estabas escribiendo y el foco.
let draft = '';
let draftFocusAt = 0;

export const renderToday = (root) => {
  const tk = todayKey();
  const pomosToday = state.pomodoroLog.filter(p =>
    todayKey(new Date(p.completedAt)) === tk && p.type !== 'break').length;
  const streak = pomodoroStreak(state.pomodoroLog);
  const open = state.todos.items.filter(i => !i.done).length;
  const doneToday = state.todos.items.filter(i => i.done && i.doneAt && todayKey(new Date(i.doneAt)) === tk).length;
  const kbd = (k) => `<kbd style="font-family:var(--font-mono);background:var(--surface-3);padding:2px 6px;border-radius:4px">${k}</kbd>`;

  root.innerHTML = `
    <div class="today-grid">
      <div class="col gap-14">
        <div>
          <div class="row" style="justify-content:space-between;align-items:flex-start;margin-bottom:6px;flex-wrap:wrap">
            <h1 class="today-greeting" style="margin:0">${greeting()}, <span class="accent">${escapeHtml(state.settings?.userName || 'Dario')}</span>.</h1>
            <button class="btn btn-secondary btn-sm" id="close-week-btn" title="Repaso semanal: guarda en Tempo y, si hay vault, también ahí">📝 Cerrar semana</button>
          </div>
          <div class="today-date" style="margin-bottom:0">${fmtDate(new Date(), { weekday: true, year: true })}</div>
        </div>

        ${buildNextUp()}

        <div class="today-stats" style="margin-bottom:0">
          <div class="stat-card">
            <div class="stat-label">Pendientes</div>
            <div class="stat-value">${open}</div>
            <div class="stat-trend">${doneToday} hecho${doneToday === 1 ? '' : 's'} hoy</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Pomodoros</div>
            <div class="stat-value">${pomosToday} <span class="unit">🍅</span></div>
            <div class="stat-trend">enfoque hoy</div>
          </div>
          <div class="stat-card streak-card">
            <div class="stat-label">Racha</div>
            <div class="stat-value streak-num">${streak}</div>
            <div class="stat-trend">día${streak === 1 ? '' : 's'} con foco</div>
          </div>
        </div>

        <div class="card" id="today-meetings" ${meetings.connected ? '' : 'style="display:none"'}>${renderMeetings()}</div>

        ${renderTodosCard()}
      </div>

      <aside class="col gap-14">
        ${buildHoyTambien()}
        ${buildMoneyTip()}
        <div class="card">
          <div class="card-header">
            <div class="card-title">Atajos</div>
          </div>
          <div class="col gap-6" style="font-size:12.5px;color:var(--text-2)">
            <div>${kbd('⌘K')} · búsqueda</div>
            <div>${kbd('g')} + ${kbd('h/l/p/o/f/c/v')} · navegar</div>
            <div>${kbd('n')} · nuevo pendiente · ${kbd('?')} · ayuda</div>
          </div>
        </div>
      </aside>
    </div>
  `;

  root.querySelectorAll('[data-hoy-done]').forEach(c => c.addEventListener('change', () => {
    const id = c.dataset.hoyDone;
    setTodoDone(id, true);
    toast('Pendiente hecho', 'success', { actionLabel: 'Deshacer', duration: 6000, onAction: () => setTodoDone(id, false) });
  }));
  const add = root.querySelector('#hoy-todo-new');
  add.addEventListener('input', () => { draft = add.value; });
  add.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const text = add.value.trim();
    if (!text) return;
    draft = '';
    addTodo(text);
    toast('Agregado a Pendientes', 'success');
  });
  window._viewCleanup = () => { if (document.activeElement === add) draftFocusAt = Date.now(); };
  if (Date.now() - draftFocusAt < 500) { add.focus(); add.setSelectionRange(add.value.length, add.value.length); }
  root.querySelector('#hoy-todos-all').addEventListener('click', () => router.go('todos'));
  root.querySelector('#close-week-btn').addEventListener('click', openReviewModal);

  loadTodayMeetings(root);
  // BTC de "Hoy también": async, fire-and-forget — jamás bloquea el render.
  loadHoyBtc(root);
};

const fmtHHMM = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

const renderMeetings = () => {
  const items = meetings.events.map(ev => {
    const s = new Date(ev.start);
    const e = new Date(ev.end);
    return {
      title: ev.summary || '(sin título)', location: ev.location, allDay: !!ev.allDay, s, e,
      mins: Math.max(0, Math.round((e - s) / 60000)),
    };
  }).sort((a, b) => (b.allDay - a.allDay) || (a.s - b.s));
  const now = new Date();
  const next = items.find(it => !it.allDay && it.s >= now);
  const head = `<div class="card-header"><div class="card-title">Reuniones de hoy</div><div class="card-sub">${items.length}</div></div>`;
  if (!items.length) return `${head}<div class="muted text-sm">Sin reuniones hoy.</div>`;
  return `${head}<div class="agenda-list">${items.map(it => `
    <div class="agenda-row ${it === next ? 'is-next' : ''} ${!it.allDay && it.e < now ? 'is-past' : ''}">
      <div class="agenda-time">${it.allDay ? '<div>todo el día</div>' : `<div>${fmtHHMM(it.s)}</div><div class="t-end">${fmtHHMM(it.e)}</div>`}</div>
      <div class="agenda-bar"></div>
      <div class="agenda-body">
        <div class="agenda-title">${escapeHtml(it.title)}</div>
        <div class="agenda-meta">${[it.allDay ? '' : minsToHrs(it.mins), it.location ? '📍 ' + escapeHtml(it.location) : ''].filter(Boolean).join(' · ')}</div>
      </div>
    </div>`).join('')}</div>`;
};
