// tennis.js — Tenis: elegís el golpe y lo ves fase por fase, bien hecho y con el error típico al lado.
// Un solo reloj (T, en segundos del video en cámara lenta) mueve el video real y las dos figuras.

import { escapeHtml, sanitizeUrl } from '../utils.js';
import { icons } from '../icons.js';
import { withError } from '../tennis/rig.js';
import { drawFigure, viewsOf } from '../tennis/figure.js';
import { drive } from '../tennis/drive.js';
import { reves1 } from '../tennis/reves1.js';
import { reves2 } from '../tennis/reves2.js';
import { saque } from '../tennis/saque.js';
import { smash } from '../tennis/smash.js';
import { volea } from '../tennis/volea.js';
import { renderReal } from './tennis-real.js';

const STROKES = [drive, reves1, reves2, saque, smash, volea];
let chosen = drive; // al volver a Tenis sigue en el golpe que estabas mirando
const LOOKS = { real: 'Video con líneas', figura: 'Figura' };
let look = 'real'; // en los golpes que tienen las dos formas
const RATES = [1, 2, 0.5];
const PLAYING = 1, PAUSED = 2;

// ----- API del reproductor de YouTube (se carga recién al entrar a Tenis) -----
let apiPromise = null;
const loadYouTube = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ||= new Promise((resolve, reject) => {
    const fail = () => { apiPromise = null; reject(new Error('YouTube no respondió')); };
    const timer = setTimeout(fail, 10_000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { clearTimeout(timer); s.remove(); fail(); };
    document.head.append(s);
  });
  return apiPromise;
};

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const watchUrl = (v) => `https://www.youtube.com/watch?v=${v.id}${v.start ? `&t=${v.start}s` : ''}`;

const topHtml = (stroke) => `
    <div class="tn-top">
      <div class="tn-strokes" role="group" aria-label="Golpe">
        ${STROKES.map(s => `<button class="tn-chip ${s === stroke ? 'on' : ''}" data-stroke="${s.id}" aria-pressed="${s === stroke}">${escapeHtml(s.name)}</button>`).join('')}
      </div>
      ${stroke.real ? `<div class="tn-seg" role="group" aria-label="Cómo verlo">${Object.entries(LOOKS).map(([k, label]) => `<button class="${k === look ? 'on' : ''}" data-look="${k}" aria-pressed="${k === look}">${label}</button>`).join('')}</div>` : ''}
    </div>`;

const template = (stroke) => `
  <div class="tn">
    ${topHtml(stroke)}

    <section class="card tn-video">
      <div class="tn-tabs" role="group" aria-label="Video">
        <button class="tn-tab" data-mode="golpe">Golpe real</button>
        <button class="tn-tab" data-mode="clase">La clase</button>
        <button class="tn-tab" data-mode="error">El error</button>
      </div>
      <div class="tn-screen"><div class="tn-player"></div><div class="tn-fail" hidden></div></div>
      <div class="tn-credit"></div>
    </section>

    <section class="card tn-bar">
      <div class="tn-phases" role="group" aria-label="Fases">
        ${stroke.phases.map((p, i) => `<button class="tn-phase" data-phase="${i}"><span class="tn-fill"><i></i></span>${escapeHtml(p.short)}</button>`).join('')}
      </div>
      <div class="tn-controls">
        <button class="tn-ctl" data-step="-1" aria-label="Fase anterior">${icons.chevLeft}</button>
        <button class="tn-ctl tn-play" aria-label="Reproducir">${icons.play}</button>
        <button class="tn-ctl" data-step="1" aria-label="Fase siguiente">${icons.chevRight}</button>
        <button class="tn-chip tn-loop" aria-pressed="false">Repetir fase</button>
        <button class="tn-chip tn-rate" title="Velocidad"></button>
      </div>
    </section>

    <section class="card tn-compare">
      <div class="tn-seg" role="group" aria-label="Ángulo">${Object.entries(viewsOf(stroke)).map(([k, v]) => `<button data-view="${k}">${v.label}</button>`).join('')}</div>
      <div class="tn-figs ${stroke.frame?.tall > 3 ? 'tall' : ''}">
        <figure class="tn-fig ok"><canvas></canvas><figcaption>Bien</figcaption></figure>
        <figure class="tn-fig bad"><canvas></canvas><figcaption></figcaption></figure>
      </div>
    </section>

    <section class="card tn-sheet"></section>
  </div>`;

const sheetHtml = (stroke, p, i) => `
  <div class="tn-step">Fase ${i + 1} de ${stroke.phases.length}</div>
  <h2>${escapeHtml(p.name)}</h2>
  <div class="tn-cols">
    <div class="tn-col ok"><h3>Cómo se hace</h3><ul>${p.good.map(g => `<li>${escapeHtml(g)}</li>`).join('')}</ul></div>
    <div class="tn-col bad"><h3>Error típico</h3><p><strong>${escapeHtml(p.error)}.</strong> ${escapeHtml(p.why)}</p></div>
    <div class="tn-col fix"><h3>Cómo corregirlo</h3><p>${escapeHtml(p.fix)}</p></div>
  </div>
  <div class="tn-src">Fuentes: ${p.sources.map(k => stroke.sources[k]).map(s => `<a href="${sanitizeUrl(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.label)}</a>`).join(' · ')}</div>`;

// Cambia de golpe o de forma de verlo; dice si el botón era de esos
const navigate = (root, stroke, b) => {
  const next = b?.dataset.stroke ? STROKES.find(s => s.id === b.dataset.stroke) : stroke;
  if (!b?.dataset.stroke && !b?.dataset.look) return false;
  if (next === stroke && (!b.dataset.look || b.dataset.look === look)) return true;
  if (b.dataset.look) look = b.dataset.look;
  window._viewCleanup(); // corta el video anterior antes de montar el nuevo
  renderTennis(root, next, true);
  root.querySelector(b.dataset.look ? '[data-look].on' : '.tn-strokes .on').focus();
  return true;
};
const centerChosen = (root) => root.querySelector('.tn-strokes .on').scrollIntoView({ block: 'nearest', inline: 'center' }); // en el celular la fila se desliza

export const renderTennis = (root, stroke = chosen, touched = false) => {
  chosen = stroke;
  if (stroke.real && look === 'real') {
    window._viewCleanup = renderReal(root, stroke, topHtml(stroke));
    root.querySelector('.tn').addEventListener('click', (e) => navigate(root, stroke, e.target.closest('button')));
    centerChosen(root);
    return;
  }
  const VIEWS = viewsOf(stroke), viewOf = (p) => ({ ...VIEWS[p.view || stroke.view || 'costado'] });
  root.innerHTML = template(stroke);
  const $ = (q) => root.querySelector(q);
  const $$ = (q) => [...root.querySelectorAll(q)];

  let phase = 0, T = stroke.phases[0].key;
  let playing = false, loop = false, rate = 1, mode = 'golpe';
  let view = viewOf(stroke.phases[0]);
  let bad = withError(stroke.frames, stroke.phases[0].patch);
  let blend = null; // al cambiar de error en marcha, la figura pasa de uno a otro sin saltar
  let dirty = true;

  // ----- Video -----
  // El golpe real va sin los botones de YouTube (tapan la imagen en pausa y acá hay controles propios);
  // la clase los necesita. Eso se define al crear el reproductor, así que hay uno por tipo.
  let YT = null, player = null, playerKind = '', ready = false, failed = false, priming = false, alive = true;
  let seen = 0, seenAt = 0, waitingSince = 0;
  // Hasta el primer toque (`touched`) queda la portada: no arranca nada solo
  const broken = new Set(); // videos que YouTube no deja ver: los demás siguen andando
  const synced = () => ready && !failed && mode === 'golpe' && playerKind === 'golpe' && !broken.has(stroke.video.id);

  const clip = () => (mode === 'golpe' ? stroke.video : stroke.phases[phase][mode === 'clase' ? 'clase' : 'errorVideo']);

  const showFail = () => {
    const box = $('.tn-fail');
    box.hidden = false;
    box.innerHTML = `<p>No pude cargar el video acá.</p><a class="btn btn-secondary" href="${watchUrl(clip())}" target="_blank" rel="noopener">Verlo en YouTube</a>`;
  };

  const seekVideo = (t) => { if (synced()) { player.seekTo(t, true); seen = t; seenAt = performance.now(); } };

  const mountPlayer = (kind) => {
    try { player?.destroy(); } catch { /* el iframe ya no está */ }
    const box = $('.tn-screen');
    box.querySelector('iframe, .tn-player')?.remove();
    const slot = document.createElement('div');
    slot.className = 'tn-player';
    box.prepend(slot);
    ready = false; priming = false; playerKind = kind;
    const mine = player = new YT.Player(slot, {
      host: 'https://www.youtube-nocookie.com',
      playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, ...(kind === 'golpe' ? { controls: 0, disablekb: 1, fs: 0, mute: 1 } : {}) },
      events: {
        onReady: () => { if (alive && player === mine) { ready = true; loadClip(); } },
        onError: () => { if (alive && player === mine) { broken.add(clip().id); showFail(); } },
        onStateChange: ({ data }) => { if (alive && player === mine && synced()) onVideoState(data); },
      },
    });
  };

  // Muestra el cuadro de la fase sin dejarlo corriendo: arranca en silencio y pausa apenas llega.
  const prime = () => { priming = true; player.mute(); player.loadVideoById({ videoId: stroke.video.id, startSeconds: T }); };
  // Pausa recién cuando el video avanzó de verdad: si pausa antes del primer cuadro, queda en negro.
  let settling = false;
  const settle = (mine, since) => {
    settling = alive && player === mine && priming;
    if (!settling) return;
    if (!(player.getCurrentTime() >= T + 0.25) && performance.now() - since < 3000) { setTimeout(settle, 80, mine, since); return; }
    settling = priming = false;
    if (!synced()) return;
    player.setPlaybackRate(rate);
    if (!playing) { player.pauseVideo(); player.seekTo(T, true); }
  };
  const onVideoState = (data) => {
    if (priming) {
      if (data === PLAYING && !settling) settle(player, performance.now());
      return;
    }
    // Si le das play o pausa tocando el propio video, las figuras lo siguen
    if (data === PLAYING && !playing) setPlaying(true, false);
    if (data === PAUSED && playing) setPlaying(false, false);
  };

  const loadClip = () => {
    const c = clip();
    $('.tn-credit').innerHTML = mode === 'golpe'
      ? `${escapeHtml(c.who)}, en cámara lenta. Video de <a href="${watchUrl(c)}" target="_blank" rel="noopener">${escapeHtml(c.name)}</a>${c.note ? `. ${escapeHtml(c.note)}` : ''}`
      : `${escapeHtml(c.name)}, de ${mmss(c.start)} a ${mmss(c.end)}. <a href="${watchUrl(c)}" target="_blank" rel="noopener">Ver la clase entera</a>`;
    $('.tn-fail').hidden = true;
    if (failed || broken.has(c.id)) { showFail(); return; }
    if (!YT) return;
    const kind = mode === 'golpe' ? 'golpe' : 'clase';
    if (playerKind !== kind) { mountPlayer(kind); return; } // sigue en onReady
    if (!ready) return;
    if (mode === 'golpe') { if (touched) prime(); else player.cueVideoById({ videoId: c.id, startSeconds: T }); return; }
    priming = false;
    player.loadVideoById({ videoId: c.id, startSeconds: c.start, endSeconds: c.end });
  };

  loadYouTube().then((api) => {
    if (!alive) return;
    YT = api;
    loadClip();
  }).catch(() => { if (alive) { failed = true; showFail(); } });

  // ----- Pantalla -----
  const paint = () => {
    const p = stroke.phases[phase];
    $$('.tn-phase').forEach((b, i) => { b.classList.toggle('on', i === phase); b.setAttribute('aria-pressed', i === phase); });
    $$('.tn-tab').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', b.dataset.mode === mode); });
    $('.tn-tab[data-mode="error"]').hidden = !p.errorVideo;
    $('.tn-fig.bad figcaption').textContent = p.error;
    $('.tn-sheet').innerHTML = sheetHtml(stroke, p, phase);
  };
  const paintControls = () => {
    const play = $('.tn-play');
    play.innerHTML = playing ? icons.pause : icons.play;
    play.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir');
    $('.tn-loop').classList.toggle('on', loop); $('.tn-loop').setAttribute('aria-pressed', loop);
    $('.tn-rate').textContent = `${String(rate).replace('.', ',')}×`;
    $('.tn-rate').setAttribute('aria-label', `Velocidad ${String(rate).replace('.', ',')}, tocá para cambiar`);
    $$('[data-view]').forEach(b => { const v = VIEWS[b.dataset.view], on = v.az === view.az && v.el === view.el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  };

  const setPlaying = (on, tellVideo = true) => {
    playing = on; waitingSince = 0; if (on) touched = true;
    if (tellVideo && synced()) { if (on) { player.setPlaybackRate(rate); player.playVideo(); } else player.pauseVideo(); }
    paintControls();
  };

  const setPhase = (i) => {
    if (playing) blend = { frames: bad, ball: stroke.phases[phase].ball, at: performance.now() };
    phase = i;
    bad = withError(stroke.frames, stroke.phases[i].patch);
    dirty = true;
    paint();
  };

  const goPhase = (i) => {
    const n = stroke.phases.length;
    setPhase((i + n) % n);
    const p = stroke.phases[phase];
    T = p.key;
    view = viewOf(p);
    blend = null;
    setPlaying(false);
    if (mode === 'error' && !p.errorVideo) mode = 'golpe';
    paint(); paintControls();
    const st = synced() && !priming ? player.getPlayerState() : null;
    touched = true;
    if (st === PLAYING || st === PAUSED) seekVideo(T); else loadClip();
  };

  // ----- Reloj -----
  // Con la clase puesta, las figuras repiten la fase que se está explicando
  const looping = () => loop || mode !== 'golpe';
  const range = () => (looping() ? [stroke.phases[phase].from, stroke.phases[phase].to] : [stroke.start, stroke.end]);
  let last = performance.now(), raf = 0;
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) {
      const st = synced() ? player.getPlayerState() : null;
      if (st === PLAYING) {
        waitingSince = 0;
        const vt = player.getCurrentTime() ?? seen; // recién cargado puede no saberlo todavía
        if (vt !== seen) { seen = vt; seenAt = now; }
        const next = seen + Math.min(0.4, (now - seenAt) / 1000 * rate);
        if (next > T || T - next > 0.35) T = next; // el video avisa a saltos: no retroceder por eso
      } else if (st !== null) {
        waitingSince ||= now;
        if (now - waitingSince > 4000) T += dt * rate; // el video no arranca: que sigan las figuras
      } else {
        T += dt * rate;
      }
      const [from, to] = range();
      if (T >= to || T < from - 0.4) { T = from; seekVideo(from); }
      if (!looping()) {
        const i = stroke.phases.findIndex(p => T < p.to);
        if (i >= 0 && i !== phase) setPhase(i);
      }
      dirty = true;
    }
    if (!dirty) return;
    const k = blend ? (now - blend.at) / 500 : 1;
    if (k >= 1) blend = null;
    dirty = !!blend;
    const p = stroke.phases[phase];
    const [good, wrong] = $$('.tn-fig canvas');
    drawFigure(good, { stroke, frames: stroke.frames, t: T, view, trail: p.trail, ok: true });
    drawFigure(wrong, { stroke, frames: bad, t: T, view, trail: p.trail, ball: p.ball, from: blend && { frames: blend.frames, ball: blend.ball, k: Math.max(0, k) }, ok: false, hot: T >= p.from && T <= p.to ? p.hot : [] });
    $$('.tn-phase').forEach((b, i) => {
      const q = stroke.phases[i];
      b.querySelector('i').style.width = `${Math.max(0, Math.min(1, (T - q.from) / (q.to - q.from))) * 100}%`;
    });
  };

  // ----- Interacción -----
  root.querySelector('.tn').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (navigate(root, stroke, b)) return;
    if (b.dataset.phase) goPhase(Number(b.dataset.phase));
    else if (b.dataset.step) goPhase(phase + Number(b.dataset.step));
    else if (b.dataset.mode) { if (b.dataset.mode !== mode || mode !== 'golpe') { mode = b.dataset.mode; touched = true; setPlaying(false, false); paint(); loadClip(); } }
    else if (b.classList.contains('tn-rate')) { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; if (synced()) player.setPlaybackRate(rate); paintControls(); }
    else if (b.dataset.view) { view = { ...VIEWS[b.dataset.view] }; dirty = true; paintControls(); }
    else if (b.classList.contains('tn-loop')) { loop = !loop; paintControls(); }
    else if (b.classList.contains('tn-play')) setPlaying(!playing);
  });

  // Arrastrar para girar la cámara; las dos figuras giran juntas
  const figs = $('.tn-figs');
  let drag = null;
  figs.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ...view }; e.target.setPointerCapture?.(e.pointerId); });
  figs.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view = { az: drag.az + (e.clientX - drag.x) * 0.5, el: Math.max(2, Math.min(80, drag.el + (e.pointerType === 'mouse' ? (e.clientY - drag.y) * 0.4 : 0))) };
    dirty = true; paintControls();
  });
  for (const ev of ['pointerup', 'pointercancel']) figs.addEventListener(ev, () => { drag = null; });

  const ro = new ResizeObserver(() => { dirty = true; });
  ro.observe(figs);

  centerChosen(root);
  paint(); paintControls(); loadClip();
  raf = requestAnimationFrame(tick);

  window._viewCleanup = () => {
    alive = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    try { player?.destroy(); } catch { /* el iframe ya no está */ }
  };
};
