// dashboard.js — executive cockpit. Designed to surface things you can't see in
// the sidebar/today/board: weekly metrics, what needs attention, upcoming meetings,
// and what got done.

import { state } from '../state.js';
import { api } from '../api.js';
import {
  todayKey, addDays, dayName, minsBetween, minsToHrs, relTime, escapeHtml, pad, pomodoroStreak,
  startOfWeek,
} from '../utils.js';
import { router } from '../router.js';
import { openTaskModal } from '../components/taskModal.js';
import { openReviewModal } from '../components/reviewModal.js';

let weekMeetingsCache = { weekKey: null, events: [] };

// La actividad se guarda con **negrita** de Markdown
const activityHtml = (text = '') => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

export const renderDashboard = (root) => {
  const today = new Date();
  const tk = todayKey();

  // ---- Weekly window (rolling last 7 days) ----
  const weekStart = new Date(today); weekStart.setDate(weekStart.getDate() - 6); weekStart.setHours(0, 0, 0, 0);
  const dayKeys = []; for (let i = 6; i >= 0; i--) dayKeys.push(todayKey(addDays(today, -i)));

  const weekBlocks = state.blocks.filter(b => dayKeys.includes(b.date));
  const weekMins = weekBlocks.reduce((s, b) => s + minsBetween(b.start, b.end), 0);
  const weekGoalMin = (state.settings?.weeklyGoalHours || 35) * 60;
  const weekPct = Math.min(100, (weekMins / weekGoalMin) * 100);

  const weekPomos = (state.pomodoroLog || []).filter(p =>
    dayKeys.includes(todayKey(new Date(p.completedAt))) && p.type !== 'break').length;

  const weekTasksDone = state.tasks.filter(t =>
    t.state === 'done' && t.createdAt && dayKeys.includes(todayKey(new Date(t.createdAt))));
  // Use activity log to find tasks that TRANSITIONED to done this week (more accurate)
  const doneThisWeek = (state.activity || []).filter(a =>
    a.type === 'task.state' && /Hecho/.test(a.text || '') &&
    dayKeys.includes(todayKey(new Date(a.ts))));

  const streak = pomodoroStreak(state.pomodoroLog);

  // ---- Attention buckets ----
  const inboxCount = state.tasks.filter(t => t.state === 'inbox').length;
  const overdueFollowUps = state.tasks.filter(t =>
    t.state !== 'done' && t.followUpAt && t.followUpAt <= tk).length;
  const overdueTasks = state.tasks.filter(t =>
    t.state !== 'done' && t.due && t.due < tk).length;
  const stuckDoing = state.tasks.filter(t => {
    if (t.state !== 'doing') return false;
    // proxy: no activity touching this task in last 3 days
    const last = (state.activity || []).find(a => a.taskId === t.id);
    return !last || (Date.now() - last.ts) > 3 * 86400_000;
  }).length;

  // ---- Per-day minutes for the chart ----
  const dayMins = dayKeys.map(k => weekBlocks
    .filter(b => b.date === k).reduce((s, b) => s + minsBetween(b.start, b.end), 0));
  const maxDayMin = Math.max(1, ...dayMins);

  // ---- Build attention items only when nonzero ----
  const attention = [];
  if (inboxCount)         attention.push({ kind: 'inbox',    count: inboxCount,         label: `${inboxCount} en Inbox sin asignar`,   action: () => router.go('board') });
  if (overdueFollowUps)   attention.push({ kind: 'followup', count: overdueFollowUps,   label: `${overdueFollowUps} seguimiento(s) pendiente(s)`, action: () => router.go('today') });
  if (overdueTasks)       attention.push({ kind: 'overdue',  count: overdueTasks,       label: `${overdueTasks} tarea(s) vencida(s)`,  action: () => router.go('today') });
  if (stuckDoing)         attention.push({ kind: 'stuck',    count: stuckDoing,         label: `${stuckDoing} en curso sin movimiento (3 días o más)`, action: () => router.go('board') });

  // ---- Weekly review status (¿ya se cerró esta semana?) ----
  // Misma ancla que reviewModal: un lunes, "la semana" es la que acaba de terminar.
  const reviewAnchor = today.getDay() === 1 ? addDays(today, -1) : today;
  const currentWeekOf = todayKey(startOfWeek(reviewAnchor));
  const weekClosed = (state.reviews || []).some(r => r.weekOf === currentWeekOf);

  // ---- Render ----
  root.innerHTML = `
    <div class="view-h">
      <h2>Dashboard</h2>
      <div class="view-h-actions">
        <button class="btn btn-ghost" id="dash-weekly-review" title="Cerrar la semana — guarda la review en Tempo">📝 Cerrar semana</button>
        ${weekClosed ? '<span class="muted text-xs" style="align-self:center;white-space:nowrap;color:var(--green-text)">✓ semana cerrada</span>' : ''}
      </div>
    </div>

    <!-- KPI strip -->
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="kpi-label">Foco esta semana</div>
        <div class="kpi-value">${escapeHtml(minsToHrs(weekMins) || '0m')}</div>
        <div class="kpi-progress"><div class="kpi-progress-fill" style="width:${weekPct}%"></div></div>
        <div class="kpi-trend">${weekPct.toFixed(0)}% de ${weekGoalMin / 60}h</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pomodoros</div>
        <div class="kpi-value">${weekPomos} <span class="unit">🍅</span></div>
        <div class="kpi-trend">esta semana</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tareas terminadas</div>
        <div class="kpi-value">${doneThisWeek.length}</div>
        <div class="kpi-trend">últimos 7 días</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Reuniones</div>
        <div class="kpi-value" id="kpi-meetings">—</div>
        <div class="kpi-trend">esta semana</div>
      </div>
      <div class="kpi-card streak-card">
        <div class="kpi-label">Racha</div>
        <div class="kpi-value streak-num">${streak}</div>
        <div class="kpi-trend">día(s) con foco</div>
      </div>
    </div>

    ${attention.length ? `
      <div class="card attention-card" style="margin-top:14px">
        <div class="card-header">
          <div class="card-title">Atención requerida</div>
          <div class="card-sub">qué te está esperando</div>
        </div>
        <div class="attention-grid">
          ${attention.map((a, i) => `
            <div class="attention-pill ${a.kind} ${a.action ? 'clickable' : ''}" data-att="${i}">
              <span class="att-count">${a.count}</span>
              <span class="att-label">${escapeHtml(a.label)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    ` : `
      <div class="card" style="margin-top:14px;border-left:3px solid var(--green)">
        <div class="card-title">Sin pendientes urgentes</div>
        <div class="card-sub" style="margin-top:4px">Inbox limpio, seguimientos al día, nada vencido. 🎉</div>
      </div>
    `}

    <div class="dash-grid" style="margin-top:14px">
      <div class="dash-cell col-8">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Tiempo · últimos 7 días</div>
              <div class="card-sub">${minsToHrs(weekMins) || '0'} de ${weekGoalMin / 60}h (${weekPct.toFixed(0)}%)</div>
            </div>
          </div>
          <div class="time-chart" style="height:160px">
            ${dayMins.map((m, i) => {
              const k = dayKeys[i];
              const h = Math.max(2, (m / maxDayMin) * 130);
              const isToday = k === tk;
              return `
                <div class="bar-wrap" title="${k}: ${minsToHrs(m) || '0'}">
                  <div class="bar ${m > 0 ? 'has-time' : ''}" style="height:${h}px;${isToday ? 'background:var(--accent)' : ''}"></div>
                  <div class="label" style="${isToday ? 'color:var(--accent-text);font-weight:600' : ''}">${dayName(addDays(today, -(6 - i)), true)}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card" style="margin-top:14px" id="upcoming-meetings-card">
          <div class="card-header">
            <div class="card-title">Próximas reuniones</div>
            <div class="card-sub" id="upcoming-meetings-sub">cargando…</div>
          </div>
          <div id="upcoming-meetings-body">
            <div class="muted text-sm" style="padding:8px">Cargando agenda…</div>
          </div>
        </div>
      </div>

      <div class="dash-cell col-4">
        <div class="card">
          <div class="card-header"><div class="card-title">Hecho esta semana</div></div>
          ${doneThisWeek.length === 0
            ? `<div class="muted text-sm" style="padding:8px 4px">Nada terminado todavía.</div>`
            : `<div class="activity-list">
                ${doneThisWeek.slice(0, 12).map(a => `
                  <div class="activity-item">
                    <div class="when">${relTime(a.ts)}</div>
                    <div class="text">${activityHtml(a.text)}</div>
                  </div>`).join('')}
              </div>`}
        </div>

        <div class="card" style="margin-top:14px">
          <div class="card-header"><div class="card-title">Actividad reciente</div></div>
          <div class="activity-list">
            ${(state.activity || []).slice(0, 16).map(a => `
              <div class="activity-item">
                <div class="when">${relTime(a.ts)}</div>
                <div class="text">${activityHtml(a.text)}</div>
              </div>`).join('') || '<div class="muted text-sm" style="padding:8px 4px">Sin actividad.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;

  // Wire actions
  root.querySelector('#dash-weekly-review').addEventListener('click', () => openReviewModal('week'));
  root.querySelectorAll('.attention-pill[data-att]').forEach(node => {
    const i = Number(node.dataset.att);
    if (attention[i]?.action) node.addEventListener('click', attention[i].action);
  });

  // Async-load meetings
  loadUpcomingMeetings(root);
};

const loadUpcomingMeetings = async (root) => {
  try {
    const today = new Date();
    const from = new Date(today); from.setHours(0,0,0,0);
    const to = new Date(from); to.setDate(to.getDate() + 7);
    const res = await api.getCalendarEvents(from.toISOString(), to.toISOString());
    const events = res.connected ? (res.events || []) : [];
    const now = Date.now();
    const upcoming = events.filter(ev => new Date(ev.end).getTime() >= now).slice(0, 8);

    const kpi = root.querySelector('#kpi-meetings');
    if (kpi) kpi.textContent = events.length;

    const sub = root.querySelector('#upcoming-meetings-sub');
    const body = root.querySelector('#upcoming-meetings-body');
    if (!body) return;
    if (!res.connected) {
      sub.textContent = 'sin calendario conectado';
      body.innerHTML = `<div class="muted text-sm" style="padding:8px">Conectá Google Calendar en <strong>Ajustes</strong> para verlas acá.</div>`;
      return;
    }
    if (!upcoming.length) {
      sub.textContent = '0 próximas';
      body.innerHTML = `<div class="muted text-sm" style="padding:8px">Sin reuniones próximas. 🍵</div>`;
      return;
    }
    sub.textContent = `${upcoming.length} próximas`;
    body.innerHTML = `
      <div class="upcoming-list">
        ${upcoming.map(ev => {
          const s = new Date(ev.start);
          const e = new Date(ev.end);
          const dateStr = s.toDateString() === today.toDateString()
            ? 'Hoy'
            : s.toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: 'short' });
          return `
            <div class="upcoming-row">
              <div class="up-day">${escapeHtml(dateStr)}</div>
              <div class="up-time">${ev.allDay ? 'todo el día' : pad(s.getHours()) + ':' + pad(s.getMinutes())}</div>
              <div class="up-title">📅 ${escapeHtml(ev.summary)}</div>
              <div class="up-loc">${ev.location ? escapeHtml(ev.location) : ''}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } catch (e) {
    const body = root.querySelector('#upcoming-meetings-body');
    if (body) body.innerHTML = `<div class="muted text-sm" style="padding:8px;color:var(--red-text)">Error: ${escapeHtml(e.message)}</div>`;
  }
};
