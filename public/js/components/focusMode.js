// focusMode.js — pantalla completa con el pendiente y el reloj del pomodoro.
// Lee el timer del módulo pomodoro (no hay una segunda instancia).

import { state, setTodoDone } from '../state.js';
import { startPomodoroForTodo, getTimerState, toggleTimer, skipTimer } from '../views/pomodoro.js';
import { toast } from './toast.js';

let overlay, taskEl, timeEl, modeEl, toggleBtn, skipBtn, doneBtn, exitBtn;
let activeTodoId = null;
let tickHandle = null;

const fmt = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
};

const render = () => {
  if (!overlay?.classList.contains('open')) return;
  const t = getTimerState();
  timeEl.textContent = fmt(t.remainingMs);
  modeEl.textContent = t.mode === 'focus' ? 'Foco' : (t.mode === 'long' ? 'Pausa larga' : 'Pausa corta');
  toggleBtn.textContent = t.running ? 'Pausar' : 'Iniciar';
  overlay.classList.toggle('break', t.mode !== 'focus');
};

export const enterFocusMode = (todoId) => {
  if (!overlay) return;
  const todo = state.todos.items.find(t => t.id === todoId);
  if (!todo) { toast('Ese pendiente ya no está', 'error'); return; }
  activeTodoId = todoId;
  taskEl.textContent = todo.text || 'Sin título';

  // Start (or just retarget) the pomodoro.
  startPomodoroForTodo(todoId);

  overlay.classList.add('open');
  document.body.classList.add('focus-on');

  // Tick the display in case the global ticker isn't enough
  if (tickHandle) clearInterval(tickHandle);
  tickHandle = setInterval(render, 500);
  render();
};

export const isFocusModeOpen = () => !!overlay?.classList.contains('open');
export const exitFocusMode = () => {
  if (!overlay) return;
  overlay.classList.remove('open');
  document.body.classList.remove('focus-on');
  if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
};

export const initFocusMode = () => {
  overlay = document.getElementById('focus-overlay');
  if (!overlay) return;
  taskEl = document.getElementById('focus-task');
  timeEl = document.getElementById('focus-time');
  modeEl = document.getElementById('focus-mode');
  toggleBtn = document.getElementById('focus-toggle');
  skipBtn = document.getElementById('focus-skip');
  doneBtn = document.getElementById('focus-done');
  exitBtn = document.getElementById('focus-exit');

  toggleBtn.addEventListener('click', () => { toggleTimer(); render(); });
  skipBtn.addEventListener('click', () => { skipTimer(); render(); });
  doneBtn.addEventListener('click', () => {
    if (!activeTodoId) return;
    setTodoDone(activeTodoId, true);
    toast('Pendiente hecho 🎉', 'success');
    exitFocusMode();
  });
  exitBtn.addEventListener('click', exitFocusMode);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('open')) exitFocusMode();
  });
};
