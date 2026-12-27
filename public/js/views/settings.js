// settings.js — preferences, theme, vault, data export/import

import { state, updateSettings, updatePomodoroSettings, setVault, syncServerRev, isVaultAvailable } from '../state.js';
import { api } from '../api.js';
import { toast } from '../components/toast.js';
import { openVaultModal } from '../components/vaultModal.js';
import { router } from '../router.js';
import { escapeHtml } from '../utils.js';
import { applyTheme } from '../theme.js';
import { invalidateMeetingsCache } from './today.js';

export const renderSettings = (root) => {
  const s = state.settings;
  const ps = state.pomodoroSettings;
  const v = state.vault;

  root.innerHTML = `
    <div class="view-h">
      <h2>Ajustes</h2>
    </div>

    <div class="settings-grid">
      <div class="card">
        <div class="card-header"><div class="card-title">Perfil</div></div>
        <div class="field">
          <label>Tu nombre (saludo)</label>
          <input type="text" class="input" id="set-username" value="${escapeHtml(s.userName || '')}" placeholder="Dario">
        </div>
        <div class="field">
          <label>Tema</label>
          <div class="board-filter-group" id="theme-group">
            <button class="board-filter ${s.theme === 'dark' ? 'active' : ''}" data-theme="dark">Oscuro</button>
            <button class="board-filter ${s.theme === 'light' ? 'active' : ''}" data-theme="light">Claro</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Pomodoro</div></div>
        <div class="field-row">
          <div class="field">
            <label>Foco (min)</label>
            <input type="number" class="input" id="pom-focus" min="1" max="120" value="${ps.focus}">
          </div>
          <div class="field">
            <label>Pausa corta (min)</label>
            <input type="number" class="input" id="pom-short" min="1" max="60" value="${ps.shortBreak}">
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Pausa larga (min)</label>
            <input type="number" class="input" id="pom-long" min="1" max="60" value="${ps.longBreak}">
          </div>
          <div class="field">
            <label>Pausa larga c/</label>
            <input type="number" class="input" id="pom-every" min="2" max="20" value="${ps.longEvery}">
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">Obsidian</div></div>
        ${!isVaultAvailable()
          ? `<div class="muted text-sm" style="line-height:1.6">
              El vault vive en tu Mac. Desde acá ves la copia de tus notas
              personales que la Mac sube cada 15 minutos.
             </div>`
          : v?.path
          ? `<div class="text-sm" style="margin-bottom:10px">
              <strong>Conectado:</strong>
              <div class="muted mono text-xs" style="word-break:break-all;margin-top:3px">${escapeHtml(v.path)}</div>
             </div>
             <div class="row gap-6" style="flex-wrap:wrap;margin-top:8px">
               <button class="btn btn-secondary btn-sm" id="vault-change">Cambiar carpeta</button>
               <button class="btn btn-danger btn-sm" id="vault-disconnect">Desconectar vault</button>
             </div>`
          : `<div class="muted text-sm" style="margin-bottom:10px">Conectá tu vault para leer tus notas desde Tempo.</div>
             <button class="btn btn-primary btn-sm" id="vault-connect">Conectar</button>`
        }
      </div>

      <div class="card" style="grid-column:1/-1">
        <div class="card-header"><div class="card-title">Google Calendar</div></div>
        <div class="muted text-sm" style="margin-bottom:10px;line-height:1.55">
          Pegá una o más URLs <strong>secretas iCal</strong> (laburo + personal, etc).
          Tempo muestra las reuniones del día en <em>Hoy</em>.
        </div>
        <div id="cal-urls-list"></div>
        <div class="row gap-6" style="align-items:stretch;margin-top:8px">
          <input type="text" class="input mono" id="cal-url-new" placeholder="https://calendar.google.com/calendar/ical/..." style="font-size:11.5px">
          <button class="btn btn-secondary btn-sm" id="cal-url-add">+ Agregar</button>
        </div>
        <div class="muted text-xs" id="cal-status" style="margin-top:8px"></div>
      </div>

      <div class="card" style="grid-column:1/-1">
        <div class="card-header"><div class="card-title">Datos</div></div>
        <div class="muted text-sm" style="margin-bottom:10px">
          Backup completo: estado + notas locales en un único JSON.
          Importar fusiona el estado y agrega las notas.
        </div>
        <div class="row gap-6" style="flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="data-export">Exportar JSON</button>
          <input type="file" id="data-import-file" accept=".json,application/json" style="display:none">
          <button class="btn btn-secondary btn-sm" id="data-import">Importar JSON</button>
        </div>
      </div>
    </div>
  `;

  // ---- Wiring ----
  const u = root.querySelector('#set-username');
  u.addEventListener('change', () => updateSettings({ userName: u.value.trim() || 'Dario' }));

  root.querySelectorAll('#theme-group [data-theme]').forEach(b => {
    b.addEventListener('click', () => {
      const t = b.dataset.theme;
      updateSettings({ theme: t });
      applyTheme(t);
      router.refresh();
    });
  });

  for (const id of ['pom-focus','pom-short','pom-long','pom-every']) {
    const el = root.querySelector('#' + id);
    el.addEventListener('change', () => {
      const map = { 'pom-focus':'focus', 'pom-short':'shortBreak', 'pom-long':'longBreak', 'pom-every':'longEvery' };
      updatePomodoroSettings({ [map[id]]: clamp(+el.value, 1, 240) });
    });
  }

  const vc = root.querySelector('#vault-connect'); if (vc) vc.addEventListener('click', openVaultModal);
  const vch = root.querySelector('#vault-change'); if (vch) vch.addEventListener('click', openVaultModal);
  const vd = root.querySelector('#vault-disconnect');
  if (vd) vd.addEventListener('click', async () => {
    if (!confirm('¿Desconectar el vault?')) return;
    try {
      const res = await api.disconnectVault();
      syncServerRev(res?.rev); // el server bumpeó rev al reflejar la desconexión
      setVault(null); toast('Vault desconectado'); router.refresh();
    }
    catch (e) { toast('Error: ' + e.message, 'error'); }
  });

  root.querySelector('#data-export').addEventListener('click', async () => {
    try {
      const data = await api.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tempo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Exportado', 'success');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  });

  // ---- Calendar wiring (multi-URL, atomic add/remove via server) ----
  const listEl = root.querySelector('#cal-urls-list');
  const newInput = root.querySelector('#cal-url-new');
  const addBtn = root.querySelector('#cal-url-add');
  const calStatus = root.querySelector('#cal-status');
  let urls = [];
  let isLoaded = false;
  // Block writes until we know the current server state — prevents accidental wipe.
  addBtn.disabled = true;
  newInput.disabled = true;

  const renderList = () => {
    if (!isLoaded) {
      listEl.innerHTML = `<div class="muted text-sm" style="padding:8px 0">Cargando…</div>`;
      return;
    }
    if (!urls.length) {
      listEl.innerHTML = `<div class="muted text-sm" style="padding:8px 0">Sin calendarios conectados.</div>`;
      return;
    }
    listEl.innerHTML = urls.map((u) => `
      <div class="row gap-6" style="align-items:center;padding:6px 0;border-bottom:1px solid var(--border-soft)">
        <span class="muted text-xs mono" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHtml(u)}">${escapeHtml(u)}</span>
        <button class="btn btn-danger btn-sm" data-rm-url="${escapeHtml(u)}">Quitar</button>
      </div>
    `).join('');
    listEl.querySelectorAll('[data-rm-url]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('¿Quitar este calendario?')) return;
      try {
        const r = await api.removeCalendarUrl(b.dataset.rmUrl);
        urls = r.urls || [];
        invalidateMeetingsCache();
        renderList();
        refreshStatus();
        toast('Calendario quitado', 'success');
      } catch (e) { toast('Error: ' + e.message, 'error'); }
    }));
  };

  const refreshStatus = async () => {
    if (!urls.length) { calStatus.textContent = ''; return; }
    try {
      const from = new Date(); from.setHours(0,0,0,0);
      const to = new Date(from.getTime() + 7 * 86400000);
      const ev = await api.getCalendarEvents(from.toISOString(), to.toISOString());
      calStatus.textContent = `${urls.length} calendario(s) · ${ev.events.length} evento(s) en los próximos 7 días.`;
    } catch (e) { calStatus.textContent = 'Lectura falló: ' + e.message; }
  };

  // Load initial list, then unlock controls.
  api.getCalendarUrls().then(r => {
    urls = r.urls || [];
    isLoaded = true;
    addBtn.disabled = false;
    newInput.disabled = false;
    renderList();
    refreshStatus();
  }).catch((e) => {
    isLoaded = true;
    addBtn.disabled = false;
    newInput.disabled = false;
    listEl.innerHTML = `<div class="muted text-sm" style="color:var(--red-text);padding:8px 0">Error: ${escapeHtml(e.message)}</div>`;
  });

  addBtn.addEventListener('click', async () => {
    if (!isLoaded) return;
    const v = newInput.value.trim();
    if (!v) return;
    if (urls.includes(v)) { toast('Ya está en la lista', 'info'); return; }
    addBtn.disabled = true;
    try {
      const r = await api.addCalendarUrl(v);
      urls = r.urls || [];
      newInput.value = '';
      invalidateMeetingsCache();
      renderList();
      refreshStatus();
      toast('Calendario agregado', 'success');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
    finally { addBtn.disabled = false; }
  });
  newInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !addBtn.disabled) addBtn.click();
  });

  const fileInp = root.querySelector('#data-import-file');
  root.querySelector('#data-import').addEventListener('click', () => fileInp.click());
  fileInp.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!confirm('Importar este JSON? El estado actual se va a fusionar (no destructivo) y las notas se van a agregar.')) return;
    try {
      const text = await f.text();
      const parsed = JSON.parse(text);
      const res = await api.importAll(parsed);
      toast(`Importado · ${res.importedNotes ?? 0} notas`, 'success');
      // hard reload to pick up state
      setTimeout(() => location.reload(), 400);
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  });
};

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, isNaN(n) ? lo : n));
