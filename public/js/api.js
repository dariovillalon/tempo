// api.js — thin wrapper around the Tempo server REST API

const json = async (res) => {
  const ct = res.headers.get('content-type') || '';
  if (!res.ok) {
    let err;
    try { err = ct.includes('json') ? await res.json() : await res.text(); }
    catch { err = res.statusText; }
    const error = new Error(typeof err === 'string' ? err : (err.error || res.statusText));
    error.status = res.status;
    // El PUT /api/state devuelve el rev vigente en un 409 (conflicto de versiones)
    if (err && typeof err === 'object' && err.rev !== undefined) error.rev = err.rev;
    throw error;
  }
  return ct.includes('json') ? res.json() : res.text();
};

export const api = {
  health:        () => fetch('/api/health').then(json),
  getState:      () => fetch('/api/state').then(json),
  putState:      (state, rev) => fetch('/api/state', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ state, rev })
                  }).then(json),
  getConfig:     () => fetch('/api/config').then(json),
  connectVault:  (path) => fetch('/api/vault', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path })
                  }).then(json),
  disconnectVault: () => fetch('/api/vault', { method: 'DELETE' }).then(json),
  getObsidian:   (fresh = false) => fetch('/api/obsidian' + (fresh ? '?fresh=1' : '')).then(json),
  getObsidianNote: (path) => fetch('/api/obsidian/note?path=' + encodeURIComponent(path)).then(json),
  searchObsidian: (q) => fetch('/api/obsidian/search?q=' + encodeURIComponent(q)).then(json),
  // baseMtime: la versión que se estaba editando; si cambió en el vault, el server responde 409
  saveVaultFile: (path, content, baseMtime) => fetch('/api/vault/save', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path, content, baseMtime })
                  }).then(json),
  suggestVaults: () => fetch('/api/vault/suggest').then(json),


  // Google Calendar (iCal subscriptions, multiple)
  getCalendarUrls: () => fetch('/api/calendar/urls').then(json),
  setCalendarUrls: (urls) => fetch('/api/calendar/urls', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ urls }),
                  }).then(json),
  addCalendarUrl: (url) => fetch('/api/calendar/urls/add', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url }),
                  }).then(json),
  removeCalendarUrl: (url) => fetch('/api/calendar/urls/remove', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url }),
                  }).then(json),
  getCalendarEvents: (from, to) =>
                    fetch(`/api/calendar/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).then(json),

  // BTC price alerts
  getBtcPrice:    () => fetch('/api/btc/price').then(json),
  getDolarBlue:   () => fetch('/api/dolar/blue').then(json),
  listBtcAlerts:  () => fetch('/api/btc/alerts').then(json),
  createBtcAlert: (data) => fetch('/api/btc/alerts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
  updateBtcAlert: (id, data) => fetch('/api/btc/alerts/' + encodeURIComponent(id), {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
  deleteBtcAlert: (id) => fetch('/api/btc/alerts/' + encodeURIComponent(id), {
                    method: 'DELETE',
                  }).then(json),
  forceBtcCheck:  (force = false) => fetch('/api/btc/check', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ force }),
                  }).then(json),
  sendBtcTestEmail: (to) => fetch('/api/btc/test-email', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ to }),
                  }).then(json),

  // Vuelos
  getFlights:    () => fetch('/api/flights').then(json),
  saveFlightSettings: (data) => fetch('/api/flights/settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
  createFlightWatch: (data) => fetch('/api/flights/watches', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
  updateFlightWatch: (id, data) => fetch('/api/flights/watches/' + encodeURIComponent(id), {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
  deleteFlightWatch: (id) => fetch('/api/flights/watches/' + encodeURIComponent(id), {
                    method: 'DELETE',
                  }).then(json),
  updateFlightDeal: (id, data) => fetch('/api/flights/deals/' + encodeURIComponent(id), {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
  deleteFlightDeal: (id) => fetch('/api/flights/deals/' + encodeURIComponent(id), {
                    method: 'DELETE',
                  }).then(json),
  sendFlightTestEmail: (to) => fetch('/api/flights/test-email', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ to }),
                  }).then(json),

  // Backup / restore
  exportAll:     () => fetch('/api/export').then(json),
  importAll:     (data) => fetch('/api/import', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                  }).then(json),
};
