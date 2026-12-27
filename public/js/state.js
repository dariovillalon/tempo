// state.js — single source of truth, persisted to the server

import { api } from './api.js';
import { uid, debounce } from './utils.js';
// Primer import de UI en state.js — toast.js no importa nada, así que no hay ciclo.
import { toast } from './components/toast.js';

const subs = new Set();
let saveStatus = 'idle'; // idle | saving | saved | error

// ----- Fitness (nutrición, peso, gym) -----
export const ACTIVITY_FACTORS = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very: 1.9 };

export const defaultFitnessPlan = () => ({
  name: 'Upper/Lower 4 días — masa + tenis',
  note: 'Volviendo tras parar: arrancá con pesos cómodos (RIR 2–3) y subí de a poco semana a semana. Cuidá la zona lumbar en sentadilla y peso muerto (empezá liviano y priorizá técnica). Sugerencia de semana: Lun D1 · Mar D2 · Jue D3 · Vie D4, tenis Mié/Sáb, descanso Dom. Tocá "cómo se hace" en cada ejercicio para la técnica y el video.',
  days: [
    { name: 'Día 1 · Superior (empuje)', exercises: [
      { name: 'Press banca con mancuernas', sets: 3, reps: '8–10', cue: 'Escápulas retraídas y pegadas al banco. Bajá controlado hasta el pecho con codos a ~45°, empujá sin bloquear de golpe.', yt: 'press de banca con mancuernas técnica' },
      { name: 'Press militar (mancuernas)', sets: 3, reps: '8–10', cue: 'Core y glúteos firmes para no arquear la lumbar. Subí hasta casi extender, bajá a la altura de las orejas.', yt: 'press militar con mancuernas técnica' },
      { name: 'Aperturas / pec deck', sets: 3, reps: '12', cue: 'Codos levemente flexionados y fijos. Abrí con control sintiendo el pecho; no fuerces el hombro al final.', yt: 'aperturas con mancuernas pecho técnica' },
      { name: 'Elevaciones laterales', sets: 3, reps: '12–15', cue: 'Subí hasta la línea de los hombros con los codos guiando. Sin balanceo, bajá lento.', yt: 'elevaciones laterales técnica' },
      { name: 'Extensión de tríceps en polea', sets: 3, reps: '12', cue: 'Codos pegados al cuerpo y fijos. Extendé completo y controlá la vuelta.', yt: 'extensión de triceps en polea técnica' },
      { name: 'Face pull (hombro y postura)', sets: 3, reps: '15', cue: 'Tirá hacia la cara separando las manos, retraé escápulas. Clave para hombro sano y postura.', yt: 'face pull técnica' },
    ]},
    { name: 'Día 2 · Inferior (fuerza)', exercises: [
      { name: 'Sentadilla (o prensa si molesta lumbar)', sets: 3, reps: '8', cue: 'Pies al ancho de hombros. Bajá con el pecho arriba, rodillas siguiendo la punta del pie, a una profundidad cómoda.', yt: 'sentadilla técnica correcta' },
      { name: 'Peso muerto rumano (liviano, técnica)', sets: 3, reps: '10', cue: 'Cadera hacia atrás, espalda neutra, barra/mancuernas pegadas a las piernas. Sentí el isquio; NO redondees la lumbar.', yt: 'peso muerto rumano técnica' },
      { name: 'Zancadas', sets: 3, reps: '10 x pierna', cue: 'Paso largo, rodilla de atrás baja cerca del piso, torso erguido. Empujá con el talón delantero.', yt: 'zancadas técnica' },
      { name: 'Gemelos de pie', sets: 4, reps: '15', cue: 'Rango completo: pausá arriba 1 seg y bajá estirando bien el gemelo.', yt: 'elevación de gemelos técnica' },
      { name: 'Plancha + Pallof anti-rotación (core tenis)', sets: 3, reps: '30 s', cue: 'Plancha: cuerpo recto, glúteos y abdomen activos. Pallof: resistí la rotación de la polea sin girar el torso.', yt: 'pallof press anti rotación técnica' },
    ]},
    { name: 'Día 3 · Superior (jalón)', exercises: [
      { name: 'Dominadas asistidas / jalón al pecho', sets: 3, reps: '8–10', cue: 'Llevá los codos hacia las costillas, pecho arriba. Sin balanceo ni inercia; sentí la espalda.', yt: 'jalón al pecho técnica' },
      { name: 'Remo con mancuerna', sets: 3, reps: '10', cue: 'Espalda neutra. Tirá del codo hacia atrás y apretá la escápula; no rotes el torso.', yt: 'remo con mancuerna técnica' },
      { name: 'Press inclinado con mancuernas', sets: 3, reps: '10', cue: 'Banco a ~30°. Bajá al pecho alto con codos a 45°, empujá controlado.', yt: 'press inclinado con mancuernas técnica' },
      { name: 'Curl de bíceps', sets: 3, reps: '12', cue: 'Codos fijos al costado. Subí sin balancear el cuerpo y controlá la bajada.', yt: 'curl de biceps con mancuernas técnica' },
      { name: 'Pájaros (deltoide posterior)', sets: 3, reps: '15', cue: 'Torso inclinado, codos suaves. Abrí sintiendo la parte de atrás del hombro.', yt: 'pajaros deltoide posterior técnica' },
      { name: 'Face pull', sets: 3, reps: '15', cue: 'Igual que el Día 1: tirá hacia la cara, separá las manos y retraé escápulas.', yt: 'face pull técnica' },
    ]},
    { name: 'Día 4 · Inferior + potencia', exercises: [
      { name: 'Empuje de cadera (hip thrust)', sets: 3, reps: '10', cue: 'Apoyá la espalda alta en el banco, empujá con los talones y apretá el glúteo arriba. No hiperextiendas la lumbar.', yt: 'hip thrust técnica' },
      { name: 'Prensa', sets: 3, reps: '12', cue: 'Pies a media altura de la plataforma. Bajá controlado hasta ~90° y no bloquees las rodillas de golpe.', yt: 'prensa de piernas técnica' },
      { name: 'Step-ups', sets: 3, reps: '10 x pierna', cue: 'Subí empujando con el talón del pie que está en el escalón. Controlá la bajada, sin saltar.', yt: 'step ups al cajón técnica' },
      { name: 'Saltos al cajón (potencia, ligero)', sets: 4, reps: '3', cue: 'Aterrizá suave con rodillas flexionadas. Bajá caminando del cajón. Priorizá calidad y explosividad, no cantidad.', yt: 'salto al cajón box jump técnica' },
      { name: 'Rotaciones de cable / leñador (core tenis)', sets: 3, reps: '12 x lado', cue: 'Girá desde el tronco con los brazos extendidos, controlado. Transfiere directo al saque y la derecha de tenis.', yt: 'leñador con polea woodchopper técnica' },
      { name: 'Movilidad de cadera y tobillo', sets: 1, reps: '5–8 min', cue: 'Sentadilla profunda sostenida, rotaciones de cadera y dorsiflexión de tobillo contra la pared.', yt: 'movilidad de cadera y tobillo rutina' },
    ]},
  ],
});

// Biblioteca curada de Dario: sólo lo que come seguido, separado por momento del día.
export const defaultFoodLibrary = () => ([
  // ----- Desayuno / Merienda -----
  { id: 'u_des_tostada_3huevos', emoji: '🍳', name: 'Mi desayuno (tostada casera + 3 huevos)',            kcal: 410, protein: 24, group: 'Desayuno / Merienda' },
  { id: 'u_des_4huevos_queso',   emoji: '🍳', name: 'Desayuno: 4 huevos + tostada integral + queso protein', kcal: 370, protein: 31, group: 'Desayuno / Merienda' },
  { id: 'u_huevos_revueltos',    emoji: '🍳', name: 'Huevos revueltos (3)',                                kcal: 270, protein: 19, group: 'Desayuno / Merienda' },
  { id: 'u_banana',              emoji: '🍌', name: 'Banana',                                              kcal: 105, protein: 1,  group: 'Desayuno / Merienda' },
  { id: 'u_flan_proteico',       emoji: '🍮', name: 'Flan proteico casero (1/6)',                          kcal: 186, protein: 19, group: 'Desayuno / Merienda' },
  { id: 'u_frutos_secos',        emoji: '🥜', name: 'Puñado de frutos secos (30g)',                        kcal: 155, protein: 5,  group: 'Desayuno / Merienda' },
  { id: 'u_chocoarroz_limon',    emoji: '🍫', name: 'ChocoArroz alfajor limón (1u)',                       kcal: 99,  protein: 1,  group: 'Desayuno / Merienda' },
  { id: 'u_yogur_proteico_frutos', emoji: '🥣', name: 'Yogur griego proteico (~200g) + frutos secos BEEPURE', kcal: 320, protein: 26, group: 'Desayuno / Merienda' },
  // ----- Almuerzo / Cena -----
  { id: 'u_milanesas_pure',      emoji: '🍗', name: 'Almuerzo: 2 milanesas pollo + queso protein + puré calabaza/papa', kcal: 700, protein: 64, group: 'Almuerzo / Cena' },
  { id: 'u_chicken_poke',        emoji: '🥗', name: 'Chicken Poke (arroz, pollo teriyaki, palta, maíz, veggies)',       kcal: 930, protein: 40, group: 'Almuerzo / Cena' },
  { id: 'u_fajitas_pollo',       emoji: '🌯', name: '4 fajitas de pollo c/ salsa de yogur griego, cebolla y palta',     kcal: 1200,protein: 80, group: 'Almuerzo / Cena' },
  { id: 'u_hojas_verdes',        emoji: '🥬', name: 'Hojas verdes (kale, acelga, remolacha)',              kcal: 30,  protein: 2,  group: 'Almuerzo / Cena' },
  { id: 'u_papas_fritas',        emoji: '🍟', name: 'Papas fritas (porción chica)',                        kcal: 300, protein: 4,  group: 'Almuerzo / Cena' },
  { id: 'u_tarta_pollo_porcion', emoji: '🥧', name: 'Tarta de pollo, huevo y verduras (1 porción)',        kcal: 250, protein: 14, group: 'Almuerzo / Cena' },
  { id: 'u_sushi_combo_wind_15', emoji: '🍣', name: 'Sushi Combo Wind (15 piezas, langostino/salmón)',     kcal: 900, protein: 38, group: 'Almuerzo / Cena' },
]);

// Versión de la biblioteca curada. Subir este número fuerza un reemplazo de la
// lista vieja (genérica) por la nueva en la próxima carga, una sola vez.
export const FOOD_LIBRARY_VERSION = 5;

export const defaultFitness = () => ({
  profile: { sex: 'male', age: 30, heightCm: 175, weightKg: 75, activity: 'moderate', goal: 'gain', proteinPerKg: 1.8, surplusPct: 12 },
  days: {},        // 'YYYY-MM-DD' -> { calories, protein, activity, sleepHours, waterMl, meditationMin, habits, soreness, meals[] }
  weighIns: [],    // { id, date, kg, bodyFatPct? }
  plan: defaultFitnessPlan(),
  workoutLogs: [], // { id, date, dayIndex, dayName, entries: [{ name, sets, weight, reps }] }
  foodLibrary: defaultFoodLibrary(),
});

// ----- Cuentas por pagar: seed inicial (del Google Sheet "resumenes") -----
// Se agregan UNA vez (BILLS_SEED_VERSION) y solo las que no existan ya por
// nombre — no pisa ediciones ni pagos marcados. Las anuales entran con el año
// actual ya pagado (Dario ya pagó el anual 2026): reaparecen solas en enero.
export const BILLS_SEED_VERSION = 3;
export const defaultBillsSeed = () => {
  const y = String(new Date().getFullYear());
  return [
    { name: 'Visa BBVA', frequency: 'mensual', dueDay: 10, payMethod: '', ref: '', autoDebit: false, url: '', notes: 'La está pagando Cosca — me va a quedar un poco más igual para pagar' },
    { name: 'Visa Santander', frequency: 'mensual', dueDay: 10, payMethod: '', ref: '', autoDebit: false, url: '', notes: '' },
    { name: 'Mastercard', frequency: 'mensual', dueDay: 10, payMethod: '', ref: '', autoDebit: false, url: '', notes: '' },
    { name: 'Gas', frequency: 'mensual', dueDay: '', payMethod: 'Autogestión', ref: '', autoDebit: false, url: '', notes: '' },
    { name: 'Cable / Internet', frequency: 'mensual', dueDay: '', payMethod: '', ref: '', autoDebit: true, url: '', notes: 'DA verificado' },
    { name: 'Teléfono vieja', frequency: 'mensual', dueDay: '', payMethod: '', ref: '', autoDebit: true, url: '', notes: 'DA verificado' },
    { name: 'Teléfono mío', frequency: 'mensual', dueDay: '', payMethod: '', ref: '', autoDebit: false, url: '', notes: '' },
    { name: 'Luz', frequency: 'mensual', dueDay: '', payMethod: 'Personal', ref: '', autoDebit: false, url: '', notes: 'Entro a EPEC y pago con el QR' },
    { name: 'Monotributo', frequency: 'mensual', dueDay: '', payMethod: '', ref: '', autoDebit: true, url: '', notes: '' },
    { name: 'Expensas', frequency: 'mensual', dueDay: '', payMethod: 'Personal Pay', ref: 'x00010192', autoDebit: false, url: 'https://admtown.com.ar/tpt/home.aspx#myPage', notes: 'Personal Pay ya asociado · no está TDV · 15-01' },
    { name: 'Municipal casa', frequency: 'mensual', dueDay: '', payMethod: 'Ppay TD', ref: '340212701200000', autoDebit: false, url: 'https://www.tributariomuni.gob.ar/samweb/index.php?r=/objeto/objeto/index&to=1', notes: 'Pago mensual' },
    { name: 'Agua', frequency: 'mensual', dueDay: '', payMethod: 'Crédito', ref: '818365', autoDebit: false, url: 'https://www.aguascordobesas.com.ar/espacioClientes/seccion/gestionDeuda', notes: '' },
    // Anuales — ya pagadas este año, reaparecen en enero del año que viene
    { name: 'Rentas (inmueble)', frequency: 'anual', dueDay: '', payMethod: 'Ppay TD', ref: '110143497348', autoDebit: false, url: 'https://www.rentascordoba.gob.ar/emisiontributaria/perfil/impuestos', notes: 'Pago anual', paidMonths: [y] },
    { name: 'Rentas (auto)', frequency: 'anual', dueDay: '', payMethod: 'Ppay TD', ref: 'AB991KJ', autoDebit: false, url: 'https://www.rentascordoba.gob.ar/emision/ver-y-pagar/automotor', notes: 'Pago anual', paidMonths: [y] },
    { name: 'Municipal (auto)', frequency: 'anual', dueDay: '', payMethod: '', ref: 'AB991KJ', autoDebit: false, url: 'https://www.municipalidad.com/rio3/deuda', notes: 'Pago anual', paidMonths: [y] },
  ];
};

// In-memory state (mirror of server state)
export const state = {
  // Secciones que se sacaron de la app en dic-2026 (Proyectos, Board, Agenda, Pizarra, Mi tiempo,
  // Dashboard). Nada las lee ni las escribe, pero viajan en cada guardado para no perder el dato.
  projects: [], tasks: [], blocks: [], whiteboards: [], activity: [],
  mytime: { days: {}, reflections: [] },
  pomodoroLog: [],
  pomodoroSettings: { focus: 25, shortBreak: 5, longBreak: 15, longEvery: 4 },
  settings: { userName: 'Dario', theme: 'dark' },
  fitness: defaultFitness(),
  bills: [],   // cuentas por pagar: { id, name, amount, frequency, dueDay, payMethod, url, notes, paidMonths:[] }
  promos: [],  // promociones/cupones: { id, name, source, card, benefit, cadence, validUntil, usedDates:[], notes, url }
  // Empleado: { people: [{ id, name, salary:{amount,cur}, opening:{amount,cur,rate,favor}, months:{ 'YYYY-MM': { salary, advances:[], expenses:[], paid } } }] }
  payroll: { people: [] },
  // Pendientes: { categories: [{ id, name }], items: [{ id, text, done, catId, createdAt, doneAt }] }.
  // El orden de los arrays es el orden en pantalla. catId null = "Sin categoría".
  todos: { categories: [], items: [] },
  reviews: [], // cierres semanales: { id, weekOf (lunes YYYY-MM-DD), done:[], focusMins, answers:{}, createdAt }
  vault: null,
  lastUsed: { projectId: null, view: 'today' },
};

let initialized = false;
const LAST_USED_KEY = 'tempo.lastUsed';

// Pendientes: deja la forma válida sin perder nada (estados viejos no tienen el campo).
// Un ítem cuya categoría ya no existe pasa a "Sin categoría" en vez de quedar invisible.
const normalizeTodos = (t) => {
  const out = { categories: [], items: [] };
  if (!t || typeof t !== 'object') return out;
  out.categories = (Array.isArray(t.categories) ? t.categories : [])
    .filter(c => c && typeof c.id === 'string')
    .map(c => ({ ...c, name: typeof c.name === 'string' ? c.name : '' }));
  const catIds = new Set(out.categories.map(c => c.id));
  out.items = (Array.isArray(t.items) ? t.items : [])
    .filter(i => i && typeof i.id === 'string')
    .map(i => ({ ...i, text: typeof i.text === 'string' ? i.text : '', done: !!i.done, catId: catIds.has(i.catId) ? i.catId : null }));
  return out;
};

// ----- Disponibilidad del vault -----
// El vault de Obsidian vive en el filesystem del Mac: el server local lo puede
// leer, el deploy en la nube no. GET /api/config trae `vaultAvailable` y acá
// se cachea una vez al boot. Default TRUE: si el fetch falla (server viejo,
// red caída), el modo local sigue funcionando como siempre.
let vaultAvailable = true;
export const isVaultAvailable = () => vaultAvailable;

export const subscribe = (fn) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

const notify = (event = 'change') => {
  for (const fn of subs) try { fn(event, state); } catch (e) { console.error(e); }
};

export const getSaveStatus = () => saveStatus;

const setSaveStatus = (s) => {
  saveStatus = s;
  notify('save-status');
};

// ----- Server persistence (debounced + retry + optimistic locking) -----
// serverRev: última revisión conocida del servidor (contrato: rev vive dentro
// del blob de estado; el PUT manda { state, rev } y el server responde 409 si
// otro cliente guardó primero).
let serverRev = 0;
let mutSeq = 0;             // se incrementa en cada mutación persistible
let dirtySinceSave = false; // hay cambios locales sin confirmar por el server
let saveInFlight = false;
let saveQueued = false;
let retryCount = 0;
let retryTimer = null;
let lastFailToastAt = 0;
// JSON del último payload que el server tiene confirmado (cargado o guardado).
// Si el payload actual es idéntico, el PUT se saltea: no bumpea rev, así otro
// dispositivo abierto no recibe un 409 por un guardado que no cambió nada.
let lastSavedJson = null;

const MAX_RETRIES = 5;

// Cuando un endpoint del server bumpea rev por su cuenta (conectar/desconectar
// vault, import), responde el rev nuevo: sincronizarlo acá evita que el próximo
// PUT de esta misma pestaña reciba un 409 espurio y "pierda" sus cambios.
export const syncServerRev = (rev) => {
  if (typeof rev === 'number' && rev > serverRev) serverRev = rev;
};

// `src` permite armar el mismo payload desde un blob recién bajado del server
// (para fijar lastSavedJson antes de que las migraciones de initState lo toquen).
const buildPayload = (src = state) => ({
  projects: src.projects,
  tasks: src.tasks,
  blocks: src.blocks,
  pomodoroLog: src.pomodoroLog,
  whiteboards: src.whiteboards,
  activity: src.activity,
  pomodoroSettings: src.pomodoroSettings,
  settings: src.settings,
  fitness: src.fitness,
  mytime: src.mytime,
  bills: src.bills,
  billsSeedVersion: src.billsSeedVersion,
  promos: src.promos,
  payroll: src.payroll,
  todos: src.todos,
  reviews: src.reviews,
  lastUsed: src.lastUsed,
});

const scheduleRetry = () => {
  if (retryTimer) clearTimeout(retryTimer);
  // Backoff exponencial con jitter, techo 30s
  const delay = Math.min(30_000, 1000 * 2 ** retryCount) + Math.random() * 300;
  retryCount++;
  retryTimer = setTimeout(() => { retryTimer = null; doSave(); }, delay);
};

const maybeFailToast = (msg) => {
  if (Date.now() - lastFailToastAt < 8000) return;
  lastFailToastAt = Date.now();
  toast(msg, 'error', {
    actionLabel: 'Reintentar',
    onAction: () => { retryCount = 0; lastFailToastAt = 0; doSave(); },
    duration: 8000,
  });
};

async function doSave() {
  if (saveInFlight) { saveQueued = true; return; }
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  const payload = buildPayload();
  const payloadJson = JSON.stringify(payload);
  if (payloadJson === lastSavedJson) {
    // Mutación sin cambio real (ej. re-elegir la misma opción): nada que mandar.
    dirtySinceSave = false;
    retryCount = 0;
    if (saveStatus !== 'idle') setSaveStatus('idle');
    return;
  }
  saveInFlight = true;
  setSaveStatus('saving');
  const seqAtStart = mutSeq;
  try {
    const res = await api.putState(payload, serverRev);
    if (typeof res?.rev === 'number') serverRev = res.rev;
    lastSavedJson = payloadJson;
    retryCount = 0;
    saveInFlight = false;
    if (mutSeq === seqAtStart) dirtySinceSave = false;
    if (saveQueued || mutSeq !== seqAtStart) {
      // Hubo mutaciones mientras guardábamos: guardar de nuevo
      saveQueued = false;
      doSave();
      return;
    }
    setSaveStatus('saved');
    setTimeout(() => { if (saveStatus === 'saved') setSaveStatus('idle'); }, 1200);
  } catch (e) {
    saveInFlight = false;
    if (e?.status === 409) {
      // Otro cliente guardó primero. Recargar (refresca serverRev) y NO
      // reintentar con el rev viejo — sería 409 para siempre.
      console.warn('[save] conflicto de versiones (409), recargando estado', e);
      retryCount = 0;
      saveQueued = false;
      dirtySinceSave = false;
      const ok = await reloadState();
      setSaveStatus(ok ? 'idle' : 'error');
      toast('Otro dispositivo guardó cambios — recargué el estado del servidor', 'error');
      return;
    }
    console.error('save failed', e);
    setSaveStatus('error');
    const firstFailure = retryCount === 0;
    const exhausted = retryCount >= MAX_RETRIES;
    if (!exhausted) scheduleRetry();
    if (firstFailure) maybeFailToast('No pude guardar los cambios');
    else if (exhausted) maybeFailToast('Sigo sin poder guardar los cambios');
  }
}

// Debounced server persistence
const persist = debounce(() => doSave(), 350);

// Flush inmediato al ocultar/cerrar la pestaña: una mutación puede quedar
// dentro de la ventana del debounce (350ms) o de un retry. keepalive falla en
// Chromium con bodies >64KB (TypeError inmediato), de ahí el fallback a fetch
// normal — best-effort; la defensa principal es el retry loop de doSave.
const flushPendingSave = () => {
  if (!dirtySinceSave) return;
  // Con un doSave en vuelo, ese PUT ya lleva estos cambios: duplicarlo con el
  // mismo rev le regalaría un 409 espurio a uno de los dos (y el handler recarga).
  if (saveInFlight) return;
  const payloadJson = JSON.stringify(buildPayload());
  if (payloadJson === lastSavedJson) { dirtySinceSave = false; return; }
  const seqAtFlush = mutSeq;
  const body = `{"state":${payloadJson},"rev":${JSON.stringify(serverRev)}}`;
  const opts = { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body };
  // Si la pestaña sigue viva (visibilitychange), aprendé el rev nuevo para
  // que el próximo save no choque con 409. "Limpio" solo si no hubo mutaciones
  // durante el vuelo del flush (mismo criterio que doSave).
  const learnRev = (p) => p
    .then(r => (r && r.ok ? r.json() : null))
    .then(j => {
      if (j && typeof j.rev === 'number') {
        serverRev = j.rev;
        lastSavedJson = payloadJson;
        if (mutSeq === seqAtFlush) dirtySinceSave = false;
      }
    });
  const plain = () => { try { learnRev(fetch('/api/state', opts)).catch(() => {}); } catch { /* nada más que hacer */ } };
  try {
    // El límite de 64KB puede rechazar la promesa o tirar sync según el browser
    learnRev(fetch('/api/state', { ...opts, keepalive: true })).catch(plain);
  } catch {
    plain();
  }
};
window.addEventListener('pagehide', flushPendingSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingSave();
});

export const initState = async () => {
  if (initialized) return;
  // Capability check (una sola vez al boot). Falla → default true (local sigue).
  try {
    const cfg = await api.getConfig();
    if (cfg && typeof cfg.vaultAvailable === 'boolean') vaultAvailable = cfg.vaultAvailable;
  } catch { vaultAvailable = true; }
  try {
    const data = await api.getState();
    // Antes de las migraciones de abajo (mutan data por referencia): lo que
    // migren cuenta como cambio y viaja en el próximo guardado.
    lastSavedJson = JSON.stringify(buildPayload(data));
    Object.assign(state, data);
    serverRev = typeof data.rev === 'number' ? data.rev : 0;
    // ensure required arrays exist
    state.projects ||= [];
    state.tasks ||= [];
    state.blocks ||= [];
    state.pomodoroLog ||= [];
    state.whiteboards ||= [];
    state.activity ||= [];
    state.pomodoroSettings ||= { focus: 25, shortBreak: 5, longBreak: 15, longEvery: 4 };
    state.settings ||= { userName: 'Dario', theme: 'dark' };
    state.settings.userName ||= 'Dario';
    state.settings.theme ||= 'dark';
    state.lastUsed ||= { projectId: null, view: 'today' };
    // La última vista es de cada dispositivo (celu y compu no se pisan)
    try { Object.assign(state.lastUsed, JSON.parse(localStorage.getItem(LAST_USED_KEY) || '{}')); } catch { /* sin storage: queda la del server */ }
    // Fitness slice — backfill so older state files gain it transparently
    state.fitness ||= defaultFitness();
    state.fitness.profile ||= defaultFitness().profile;
    state.fitness.days ||= {};
    if (!Array.isArray(state.fitness.weighIns)) state.fitness.weighIns = [];
    if (!state.fitness.plan || !Array.isArray(state.fitness.plan.days) || !state.fitness.plan.days.length) {
      state.fitness.plan = defaultFitnessPlan();
    }
    // Upgrade NO destructivo: planes guardados antes de los campos de técnica/
    // video (cue/yt) conservan los ejercicios que el usuario editó — solo se
    // completan los campos faltantes que el plan default trae, como ''.
    // NUNCA se reemplaza el plan entero (eso pisaba ediciones del usuario).
    {
      const defaultExKeys = new Set();
      for (const d of defaultFitnessPlan().days) {
        for (const ex of d.exercises) for (const k of Object.keys(ex)) defaultExKeys.add(k);
      }
      for (const d of (state.fitness.plan.days || [])) {
        for (const ex of (d?.exercises || [])) {
          if (!ex || typeof ex !== 'object') continue;
          for (const k of defaultExKeys) if (ex[k] === undefined) ex[k] = '';
        }
      }
    }
    if (!Array.isArray(state.fitness.workoutLogs)) state.fitness.workoutLogs = [];
    if (!Array.isArray(state.fitness.foodLibrary) || !state.fitness.foodLibrary.length
        || state.fitness.foodLibraryVersion !== FOOD_LIBRARY_VERSION) {
      // Reemplaza la biblioteca vieja (genérica) por la curada de Dario, una sola vez.
      state.fitness.foodLibrary = defaultFoodLibrary();
      state.fitness.foodLibraryVersion = FOOD_LIBRARY_VERSION;
    }
    // Cuentas por pagar + promociones
    if (!Array.isArray(state.bills)) state.bills = [];
    // Backfill de campos nuevos (referencia + débito automático)
    for (const b of state.bills) {
      if (b.ref === undefined) b.ref = '';
      if (b.autoDebit === undefined) b.autoDebit = false;
    }
    // Seed one-shot de las cuentas de Dario: agrega solo las que falten por
    // nombre (case-insensitive) — nunca pisa ni duplica lo ya cargado.
    if (state.billsSeedVersion !== BILLS_SEED_VERSION) {
      // Correcciones sobre lo ya sembrado en versiones anteriores (renombres y
      // nº de referencia mal cargado) — por nombre exacto, no toca lo demás.
      const RENAMES = { 'Teléfono': 'Teléfono vieja', 'Municipal': 'Municipal casa' };
      for (const b of state.bills) {
        const nn = RENAMES[(b.name || '').trim()];
        if (nn) b.name = nn;
        if ((b.name || '').trim() === 'Municipal casa' && b.ref === '3402127012000') b.ref = '340212701200000';
      }
      const have = new Set(state.bills.map(b => (b.name || '').trim().toLowerCase()));
      for (const seed of defaultBillsSeed()) {
        if (have.has(seed.name.trim().toLowerCase())) continue;
        state.bills.push({ id: uid(), amount: '', paidMonths: [], ...seed });
      }
      state.billsSeedVersion = BILLS_SEED_VERSION;
    }
    if (!Array.isArray(state.promos)) state.promos = [];
    // Empleado (sueldo como cuenta corriente)
    state.payroll ||= { people: [] };
    if (!Array.isArray(state.payroll.people)) state.payroll.people = [];
    state.todos = normalizeTodos(state.todos);
    // Cierres semanales (reviews) — backfill para estados anteriores
    if (!Array.isArray(state.reviews)) state.reviews = [];
    initialized = true;
    notify('init');
  } catch (e) {
    console.error('initState failed', e);
    throw e;
  }
};

// Re-sincroniza el estado desde el servidor (para cuando una pestaña vuelve a foco,
// y así no pisar con datos viejos lo que se cargó en otro lado).
export const reloadState = async () => {
  try {
    const data = await api.getState();
    lastSavedJson = JSON.stringify(buildPayload(data));
    const myLastUsed = state.lastUsed;
    Object.assign(state, data);
    if (myLastUsed) state.lastUsed = myLastUsed; // la vista de este dispositivo, no la del otro
    serverRev = typeof data.rev === 'number' ? data.rev : serverRev;
    state.projects ||= []; state.tasks ||= []; state.blocks ||= [];
    state.pomodoroLog ||= []; state.whiteboards ||= []; state.activity ||= [];
    state.settings ||= {};
    state.fitness ||= {}; state.fitness.days ||= {};
    if (!Array.isArray(state.reviews)) state.reviews = [];
    state.payroll ||= { people: [] };
    if (!Array.isArray(state.payroll.people)) state.payroll.people = [];
    state.todos = normalizeTodos(state.todos);
    notify('change');
    return true;
  } catch (e) { console.warn('reloadState failed', e); return false; }
};

export const mutate = (fn, opts = {}) => {
  const result = fn(state);
  notify(opts.event || 'change');
  if (!opts.skipSave) {
    mutSeq++;
    dirtySinceSave = true;
    persist();
  }
  return result;
};

// ----- Pendientes -----
// Lo que comparten Pendientes, Hoy, Pomodoro y la captura rápida.
// Abiertos en el orden de la pestaña: por categoría y, al final, los que no tienen.
export const openTodos = () => {
  const { categories, items } = state.todos;
  return [...categories, { id: null, name: '' }].flatMap(c =>
    items.filter(i => !i.done && (i.catId || null) === c.id).map(i => ({ ...i, catName: c.name })));
};
export const addTodo = (text, catId = null) => {
  const it = { id: uid(), text, done: false, catId: catId || null, createdAt: Date.now(), doneAt: null };
  mutate(s => { s.todos.items.push(it); });
  return it;
};
export const setTodoDone = (id, done) => mutate(s => {
  const it = s.todos.items.find(i => i.id === id); if (!it) return;
  it.done = done;
  it.doneAt = done ? Date.now() : null;
});

// ----- Pomodoros -----
export const logPomodoro = (data) => {
  const p = {
    id: uid(),
    completedAt: Date.now(),
    duration: data.duration,
    todoId: data.todoId || null, // los registros viejos traen taskId y projectId (Board)
    type: data.type || 'focus',
  };
  mutate(s => {
    s.pomodoroLog.unshift(p);
    if (s.pomodoroLog.length > 1000) s.pomodoroLog.length = 1000;
  });
};

// ----- Settings / Vault -----
export const updateSettings = (patch) => {
  mutate(s => { Object.assign(s.settings, patch); });
};

export const updatePomodoroSettings = (patch) => {
  mutate(s => { Object.assign(s.pomodoroSettings, patch); });
};

export const setVault = (vaultInfo) => {
  mutate(s => { s.vault = vaultInfo; }, { skipSave: true }); // server already persisted vault
};

// Navegar no guarda en el server: cada cambio de vista era un PUT del blob
// entero (+ rev) y le metía 409 al otro dispositivo. Va a localStorage; el
// server se entera con el próximo guardado real.
export const setLastUsed = (patch) => {
  mutate(s => { Object.assign(s.lastUsed, patch); }, { skipSave: true });
  try { localStorage.setItem(LAST_USED_KEY, JSON.stringify(state.lastUsed)); } catch { /* storage bloqueado: no pasa nada */ }
};
