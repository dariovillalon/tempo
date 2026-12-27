// pomodoro.js — focus timer

import { state, logPomodoro, openTodos } from '../state.js';
import { todayKey, addDays, dayName, escapeHtml } from '../utils.js';

let timer = {
  running: false,
  mode: 'focus',     // 'focus' | 'short' | 'long'
  remainingMs: 25 * 60 * 1000,
  totalMs: 25 * 60 * 1000,
  todoId: null,      // el pendiente en el que estás, si elegiste uno
  startedAt: null,
  intervalId: null,
  cycleCount: 0,
};

const formatTime = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const updateMiniDisplay = () => {
  updateFloatingMini();
  const time = document.getElementById('pom-mini-time');
  const label = document.getElementById('pom-mini-label');
  const prog = document.getElementById('pom-mini-progress');
  const wrap = document.getElementById('pom-mini');
  if (!time) return;
  time.textContent = formatTime(timer.remainingMs);
  label.textContent = timer.mode === 'focus' ? 'Foco' : (timer.mode === 'long' ? 'Pausa larga' : 'Pausa');
  const C = 2 * Math.PI * 10; // circumference for r=10
  const ratio = timer.totalMs ? (1 - timer.remainingMs / timer.totalMs) : 0;
  if (prog) {
    prog.setAttribute('stroke-dasharray', String(C));
    prog.setAttribute('stroke-dashoffset', String(C * (1 - ratio)));
  }
  if (wrap) wrap.classList.toggle('running', timer.running);
};

// ---- Pomodoro flotante: corre en chiquito y te deja en la página actual ----
// (Se monta una vez en <body> y aparece sólo cuando hay una sesión activa.)
let _floatMounted = false;
const mountFloatingMini = () => {
  if (typeof document === 'undefined' || _floatMounted) return;
  if (document.getElementById('pom-float')) { _floatMounted = true; return; }
  const el = document.createElement('div');
  el.id = 'pom-float';
  el.className = 'pom-float';
  el.innerHTML = `
    <svg class="pom-float-ring" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="var(--surface-3)" stroke-width="2.5"/>
      <circle id="pom-float-progress" cx="12" cy="12" r="10" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="62.83" stroke-dashoffset="0" transform="rotate(-90 12 12)"/>
    </svg>
    <div class="pom-float-info">
      <div class="pom-float-time" id="pom-float-time">25:00</div>
      <div class="pom-float-label" id="pom-float-label">Foco</div>
    </div>
    <div class="pom-float-ctrls">
      <button class="pom-float-btn" id="pom-float-toggle" title="Pausar / Reanudar">⏸</button>
      <button class="pom-float-btn" id="pom-float-skip" title="Saltar">⏭</button>
      <button class="pom-float-btn" id="pom-float-expand" title="Abrir pomodoro">⤢</button>
      <button class="pom-float-btn" id="pom-float-close" title="Cerrar">✕</button>
    </div>`;
  document.body.appendChild(el);
  el.querySelector('#pom-float-toggle').addEventListener('click', () => { if (timer.running) pause(); else start(); rerender(); });
  el.querySelector('#pom-float-skip').addEventListener('click', () => { finish(); });
  // Abrir la vista completa reutiliza el click del mini de la topbar (evita import circular del router)
  el.querySelector('#pom-float-expand').addEventListener('click', () => { const m = document.getElementById('pom-mini'); if (m) m.click(); });
  el.querySelector('#pom-float-close').addEventListener('click', () => { pause(); reset(); updateFloatingMini(); });
  _floatMounted = true;
};

const updateFloatingMini = () => {
  const el = document.getElementById('pom-float');
  if (!el) return;
  const active = timer.running || (timer.remainingMs > 0 && timer.remainingMs < timer.totalMs);
  el.classList.toggle('show', !!active);
  const time = el.querySelector('#pom-float-time');
  const label = el.querySelector('#pom-float-label');
  const prog = el.querySelector('#pom-float-progress');
  const toggle = el.querySelector('#pom-float-toggle');
  if (time) time.textContent = formatTime(timer.remainingMs);
  if (label) label.textContent = timer.mode === 'focus' ? 'Foco' : (timer.mode === 'long' ? 'Pausa larga' : 'Pausa corta');
  if (toggle) toggle.textContent = timer.running ? '⏸' : '▶';
  const C = 2 * Math.PI * 10;
  const ratio = timer.totalMs ? (1 - timer.remainingMs / timer.totalMs) : 0;
  if (prog) { prog.setAttribute('stroke-dasharray', String(C)); prog.setAttribute('stroke-dashoffset', String(C * (1 - ratio))); }
};

const setMode = (mode) => {
  const s = state.pomodoroSettings || { focus: 25, shortBreak: 5, longBreak: 15, longEvery: 4 };
  let mins = s.focus;
  if (mode === 'short') mins = s.shortBreak;
  if (mode === 'long') mins = s.longBreak;
  timer.mode = mode;
  timer.totalMs = mins * 60 * 1000;
  timer.remainingMs = timer.totalMs;
};

const tick = () => {
  if (!timer.running) return;
  const now = Date.now();
  const elapsed = now - timer._lastTick;
  timer._lastTick = now;
  timer.remainingMs -= elapsed;

  if (timer.remainingMs <= 0) {
    finish();
  } else {
    rerender();
  }
};

const start = () => {
  // Arranca siempre con un click: es cuando el navegador deja pedir el permiso para avisar al final
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  timer.running = true;
  timer.startedAt = Date.now();
  timer._lastTick = Date.now();
  timer.intervalId = setInterval(tick, 250);
};

const pause = () => {
  timer.running = false;
  if (timer.intervalId) { clearInterval(timer.intervalId); timer.intervalId = null; }
};

const reset = () => {
  pause();
  setMode(timer.mode);
};

const finish = () => {
  pause();
  // Log if it was a focus session
  if (timer.mode === 'focus') {
    logPomodoro({
      duration: state.pomodoroSettings?.focus || 25,
      todoId: timer.todoId,
      type: 'focus',
    });
    timer.cycleCount++;
    // Decide next break
    const longEvery = state.pomodoroSettings?.longEvery || 4;
    setMode(timer.cycleCount % longEvery === 0 ? 'long' : 'short');
  } else {
    setMode('focus');
  }
  // Notify
  notify();
  rerender();
};

const notify = () => {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      // finish() ya pasó al modo que sigue: si ahora toca foco, lo que terminó fue la pausa
      new Notification('Tempo', { body: timer.mode === 'focus' ? 'Pausa terminada, volvé al foco.' : '¡Foco completado! Tomate una pausa.' });
    }
  } catch {}
  // Alarma: secuencia de beeps para que se escuche bien
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const baseFreq = timer.mode === 'focus' ? 523 : 880; // terminó el foco = más agudo
    const beeps = 4;
    const beepDur = 0.25;
    const gap = 0.12;
    for (let i = 0; i < beeps; i++) {
      const t0 = ctx.currentTime + i * (beepDur + gap);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = baseFreq;
      osc.connect(gain); gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
      gain.gain.setValueAtTime(0.35, t0 + beepDur - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + beepDur);
      osc.start(t0);
      osc.stop(t0 + beepDur + 0.02);
    }
  } catch {}
};

let lastRoot = null;

const rerender = () => {
  if (lastRoot && lastRoot.isConnected && lastRoot.querySelector('.pom-time')) {
    paint(lastRoot, /*partial*/ true);
  }
  updateMiniDisplay();
};

export const renderPomodoro = (root) => {
  lastRoot = root;
  paint(root, false);

  // Cleanup on view exit
  window._viewCleanup = () => { lastRoot = null; };
};

const paint = (root, partial) => {
  if (partial) {
    const time = root.querySelector('.pom-time');
    const mode = root.querySelector('.pom-mode');
    const prog = root.querySelector('.pom-circle .progress');
    const startBtn = root.querySelector('#pom-start');
    if (time) time.textContent = formatTime(timer.remainingMs);
    if (mode) mode.textContent = timer.mode === 'focus' ? 'Foco' : (timer.mode === 'long' ? 'Pausa larga' : 'Pausa corta');
    if (prog) {
      const r = 130;
      const C = 2 * Math.PI * r;
      const ratio = timer.totalMs ? (1 - timer.remainingMs / timer.totalMs) : 0;
      prog.setAttribute('stroke-dasharray', String(C));
      prog.setAttribute('stroke-dashoffset', String(C * (1 - ratio)));
    }
    const circleEl = root.querySelector('.pom-circle');
    if (circleEl) circleEl.classList.toggle('break', timer.mode !== 'focus');
    if (startBtn) startBtn.textContent = timer.running ? 'Pausar' : 'Iniciar';
    return;
  }

  const r = 130;
  const C = 2 * Math.PI * r;
  const ratio = timer.totalMs ? (1 - timer.remainingMs / timer.totalMs) : 0;
  const dashoffset = C * (1 - ratio);

  // History (last 7 days)
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(addDays(new Date(), -i));
  const historyByDay = days.map(d => {
    const k = todayKey(d);
    const pomos = state.pomodoroLog.filter(p => todayKey(new Date(p.completedAt)) === k && p.type !== 'break');
    return { date: d, key: k, count: pomos.length };
  });

  const todos = openTodos();
  // El elegido se pudo haber marcado hecho o borrado en Pendientes
  if (timer.todoId && !todos.some(t => t.id === timer.todoId)) timer.todoId = null;

  root.innerHTML = `
    <div class="pom-wrap">
      <div class="pom-presets">
        <button class="pom-preset ${timer.mode === 'focus' ? 'active' : ''}" data-mode="focus">Foco · ${state.pomodoroSettings?.focus || 25}m</button>
        <button class="pom-preset ${timer.mode === 'short' ? 'active' : ''}" data-mode="short">Pausa · ${state.pomodoroSettings?.shortBreak || 5}m</button>
        <button class="pom-preset ${timer.mode === 'long' ? 'active' : ''}" data-mode="long">Larga · ${state.pomodoroSettings?.longBreak || 15}m</button>
      </div>

      <div style="margin-top:30px"></div>

      <div class="pom-circle-wrap">
        <svg class="pom-circle ${timer.mode !== 'focus' ? 'break' : ''}" viewBox="0 0 280 280">
          <circle class="track" cx="140" cy="140" r="${r}"/>
          <circle class="progress" cx="140" cy="140" r="${r}" stroke-dasharray="${C}" stroke-dashoffset="${dashoffset}"/>
        </svg>
        <div class="pom-time-display">
          <div class="pom-time">${formatTime(timer.remainingMs)}</div>
          <div class="pom-mode">${timer.mode === 'focus' ? 'Foco' : (timer.mode === 'long' ? 'Pausa larga' : 'Pausa corta')}</div>
        </div>
      </div>

      <div class="pom-controls">
        <button class="btn btn-primary pom-btn-big" id="pom-start">${timer.running ? 'Pausar' : 'Iniciar'}</button>
        <button class="btn btn-secondary pom-btn-big" id="pom-reset">Reiniciar</button>
        <button class="btn btn-ghost pom-btn-big" id="pom-skip">Saltar</button>
      </div>

      <div style="display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap;justify-content:center">
        <label style="font-size:11px;color:var(--text-3);text-transform:uppercase" for="pom-todo">Pendiente</label>
        <select class="select" id="pom-todo" style="width:280px;max-width:100%">
          <option value="">— ninguno —</option>
          ${todos.map(t => `<option value="${t.id}" ${timer.todoId === t.id ? 'selected' : ''}>${escapeHtml(t.text.slice(0, 60))}</option>`).join('')}
        </select>
        <button class="btn btn-secondary btn-sm" id="pom-focus-mode" title="Pantalla completa con timer, oculta todo lo demás" ${timer.todoId ? '' : 'disabled style="opacity:.5"'}>🎯 Modo foco</button>
      </div>

      <div class="pom-history">
        <div class="card-title" style="margin-bottom:10px">Últimos 7 días</div>
        ${historyByDay.map(h => `
          <div class="pom-day-row">
            <div style="width:60px;font-size:12px;color:var(--text-3)">${dayName(h.date, true)}</div>
            <div class="pom-tomatoes">
              ${Array(h.count).fill('<div class="pom-tomato" title="🍅"></div>').join('') || '<span style="color:var(--text-4);font-size:11.5px">·</span>'}
            </div>
            <div class="mono text-sm muted">${h.count}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  root.querySelectorAll('.pom-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      pause();
      setMode(btn.dataset.mode);
      paint(root, false);
    });
  });
  root.querySelector('#pom-start').addEventListener('click', () => {
    if (timer.running) pause(); else start();
    paint(root, true);
  });
  root.querySelector('#pom-reset').addEventListener('click', () => {
    reset(); paint(root, false);
  });
  root.querySelector('#pom-skip').addEventListener('click', () => {
    finish();
  });
  root.querySelector('#pom-todo').addEventListener('change', (e) => {
    timer.todoId = e.target.value || null;
    paint(root, false);
  });
  root.querySelector('#pom-focus-mode').addEventListener('click', async () => {
    if (!timer.todoId) return;
    // Lazy import to avoid circular dep with focusMode → pomodoro
    const { enterFocusMode } = await import('../components/focusMode.js');
    enterFocusMode(timer.todoId);
  });
};

// Topbar mini-control: clicking it goes to pomodoro view (handled in app.js)
// Also keep mini display ticking even when not in view
export const startGlobalTicker = () => {
  mountFloatingMini();
  updateFloatingMini();
  setInterval(updateMiniDisplay, 1000);
};

// Arranca un foco para un pendiente. Si ya hay una sesión corriendo solo cambia
// el pendiente, sin reiniciar el tiempo.
export const startPomodoroForTodo = (todoId) => {
  timer.todoId = todoId;
  if (!timer.running) {
    if (timer.mode !== 'focus' || timer.remainingMs <= 0) setMode('focus');
    start();
  }
  rerender();
};

// Read-only getters/controls used by Focus Mode (distraction-free overlay).
export const getTimerState = () => ({
  running: timer.running,
  mode: timer.mode,
  remainingMs: timer.remainingMs,
  totalMs: timer.totalMs,
  todoId: timer.todoId,
});
export const toggleTimer = () => { if (timer.running) pause(); else start(); rerender(); };
export const skipTimer  = () => { finish(); };
