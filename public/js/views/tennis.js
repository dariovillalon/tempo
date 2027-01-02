// tennis.js — Tenis: elegís el golpe y lo ves en un profesional, fase por fase, con la técnica y el error típico abajo.
// Manda el reloj del video (V, en segundos); las figuras 3D lo siguen por `toFigure`.

import { escapeHtml, sanitizeUrl } from '../utils.js';
import { icons } from '../icons.js';
import { withError } from '../tennis/rig.js';
import { drawFigure, viewsOf } from '../tennis/figure.js';
import { nextStop, phaseIn, slowOf, timingOf, toFigure } from '../tennis/timing.js';
import { drive } from '../tennis/drive.js';
import { reves1 } from '../tennis/reves1.js';
import { reves2 } from '../tennis/reves2.js';
import { saque } from '../tennis/saque.js';
import { smash } from '../tennis/smash.js';
import { volea } from '../tennis/volea.js';
import { mountClip } from './tennis-clip.js';

const STROKES = [drive, reves1, reves2, saque, smash, volea];
let chosen = drive; // al volver a Tenis sigue en el golpe que estabas mirando
const player1 = new Map(); // qué jugador elegiste en cada golpe
let open3d = false;
// Las dos lentas frenan en cada fase para que dé tiempo a leer; la normal va de corrido
const SPEEDS = { lento: 'Lento', mas: 'Más lento', normal: 'Normal' };
let speed = 'lento';
const PLAYING = 1, PAUSED = 2, BUFFERING = 3;
const VEIL = 4200; // ms que YouTube deja su título y su botón encima cada vez que arranca
const STEP = 66; // ms entre cuadro y cuadro al avanzar en pausa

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
const posterUrl = (v) => `https://i.ytimg.com/vi/${v.id}/${v.tall ? 'oardefault' : 'hqdefault'}.jpg`;

const template = (stroke, video) => `
  <div class="tn" data-shape="${video.tall ? 'tall' : 'wide'}">
    <div class="tn-strokes" role="group" aria-label="Golpe">
      ${STROKES.map(s => `<button class="tn-chip ${s === stroke ? 'on' : ''}" data-stroke="${s.id}" aria-pressed="${s === stroke}">${escapeHtml(s.name)}</button>`).join('')}
    </div>

    <section class="tn-watch">
      <div class="tn-hero">
        <div class="tn-stage">
          <div class="tn-player"></div>
          <button class="tn-poster" aria-label="Ver el golpe de ${escapeHtml(video.who)}"><img src="${posterUrl(video)}" alt=""><span>${icons.play}</span></button>
          <div class="tn-fail" hidden></div>
        </div>
        <div class="tn-phases" role="group" aria-label="Fases">
          ${stroke.phases.map((p, i) => `<button class="tn-phase" data-phase="${i}"><span class="tn-fill"><i></i></span><span>${escapeHtml(p.short)}</span></button>`).join('')}
        </div>
      </div>
      <div class="tn-controls">
        <button class="tn-ctl" data-frame="-1" aria-label="Un cuadro atrás">${icons.frameBack}</button>
        <button class="tn-ctl tn-play"></button>
        <button class="tn-ctl" data-frame="1" aria-label="Un cuadro adelante">${icons.frameFwd}</button>
        <button class="tn-chip tn-rate"></button>
      </div>
      <button class="tn-chip tn-back" hidden>${icons.chevLeft} Volver al golpe</button>
      <div class="tn-who">
        ${stroke.videos.length > 1 ? `<div class="tn-seg tn-players" role="group" aria-label="Jugador">${stroke.videos.map((v, i) => `<button class="${v === video ? 'on' : ''}" data-who="${i}" aria-pressed="${v === video}">${escapeHtml(v.who.split(' ').at(-1))}${v.tag ? `<small>${escapeHtml(v.tag)}</small>` : ''}</button>`).join('')}</div>` : ''}
        <span class="tn-credit"></span>
      </div>
    </section>

    <div class="tn-read">
      <section class="tn-sheet"></section>
      <details class="tn-3d" ${open3d ? 'open' : ''}>
        <summary>Ver en 3D, desde cualquier ángulo ${icons.chevDown}</summary>
        <div class="tn-seg" role="group" aria-label="Ángulo">${Object.entries(viewsOf(stroke)).map(([k, v]) => `<button data-view="${k}">${v.label}</button>`).join('')}</div>
        ${video.figure ? `<p class="tn-credit">${escapeHtml(video.figure)}</p>` : ''}
        <div class="tn-figs ${stroke.frame?.tall > 3 ? 'tall' : ''}">
          <figure class="tn-fig ok"><canvas></canvas><figcaption>Bien</figcaption></figure>
          <figure class="tn-fig bad"><canvas></canvas><figcaption></figcaption></figure>
        </div>
      </details>
    </div>
  </div>`;

const sheetHtml = (stroke, video, p, i) => {
  const clip = stroke.errorClip, seen = clip?.phases[p.id], off = video.off?.[p.id];
  return `
  <div class="tn-step">Fase ${i + 1} de ${stroke.phases.length}</div>
  <h2>${escapeHtml(p.name)}</h2>
  <ul class="tn-good">${p.good.map(g => `<li>${icons.check}<span>${escapeHtml(g)}</span></li>`).join('')}</ul>
  ${off ? `<p class="tn-off">${escapeHtml(off)}</p>` : ''}
  <div class="tn-error">
    <div class="tn-kicker">Error típico</div>
    <h3>${escapeHtml(p.error)}</h3>
    <p>${escapeHtml(p.why)}</p>
    <p class="tn-fix"><strong>Cómo corregirlo.</strong> ${escapeHtml(p.fix)}</p>
    ${seen ? `
    <figure class="tn-clip">
      <div class="tn-clip-box"><video muted playsinline preload="auto" aria-label="${escapeHtml(seen.error)}"></video><canvas></canvas></div>
      <figcaption><strong>Así se ve: ${escapeHtml(seen.error[0].toLowerCase() + seen.error.slice(1))}.</strong> ${escapeHtml(seen.why)}<small>Video de <a href="${sanitizeUrl(clip.credit.url)}" target="_blank" rel="noopener">${escapeHtml(clip.credit.name)}</a>, recortado</small></figcaption>
    </figure>` : ''}
  </div>
  <div class="tn-more">
    ${p.clase ? `<button class="tn-chip" data-mode="clase">${icons.play} La explicación de un profe</button>` : ''}
    ${p.errorVideo ? `<button class="tn-chip" data-mode="error">${icons.play} El error, explicado</button>` : ''}
  </div>
  <div class="tn-src">Fuentes: ${p.sources.map(k => stroke.sources[k]).map(s => `<a href="${sanitizeUrl(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.label)}</a>`).join(' · ')}</div>`;
};

// `at` = fase a la que ir apenas esté listo (al cambiar de jugador se sigue en la misma)
export const renderTennis = (root, stroke = chosen, at = null) => {
  chosen = stroke;
  const video = stroke.videos[player1.get(stroke.id) || 0];
  const timing = timingOf(stroke, video);
  const VIEWS = viewsOf(stroke), viewOf = (p) => ({ ...VIEWS[p.view || stroke.view || 'costado'] });
  root.innerHTML = template(stroke, video);
  const $ = (q) => root.querySelector(q);
  const $$ = (q) => [...root.querySelectorAll(q)];

  let phase = at ?? 0, V = at === null ? timing.start : timing.phases[at].key;
  const slow = slowOf(timing), RATE = { lento: slow, mas: slow / 2, normal: 1 };
  let playing = false, mode = 'golpe';
  let rate = slow, stop = -1, lead = false; // a qué velocidad va, en qué fase frena (-1 = sigue) y si es solo para mostrar esa fase
  let view = viewOf(stroke.phases[phase]);
  let bad = withError(stroke.frames, stroke.phases[phase].patch);
  let blend = null; // al cambiar de error en marcha, la figura pasa de uno a otro sin saltar
  let dirty = true, closeClip = null;

  // ----- Video -----
  // El golpe va sin los botones de YouTube (acá hay controles propios); la clase los necesita.
  // Eso se define al crear el reproductor, así que hay uno por tipo.
  let YT = null, player = null, playerKind = '', ready = false, failed = false, alive = true;
  let seen = 0, seenAt = 0, waitingSince = 0, started = false;
  let veilUntil = Infinity; // hasta cuándo YouTube tiene su título encima; si se pausa antes, queda
  // Cámara lenta: con la imagen ya limpia, el video queda en pausa y se avanza cuadro por cuadro. Así puede
  // ir más lento que el mínimo de YouTube (0,25) y frenar y seguir sin que vuelva a aparecer el título.
  let stepping = false, sentAt = 0;
  let insisted = false, moves = 0; // arranques: si ya se insistió y cuántas veces hubo que llevarlo a su segundo
  const broken = new Set(); // videos que YouTube no deja ver: los demás siguen andando
  const synced = () => ready && !failed && mode === 'golpe' && playerKind === 'golpe' && !broken.has(video.id);
  const clip = () => (mode === 'golpe' ? video : stroke.phases[phase][mode === 'clase' ? 'clase' : 'errorVideo']);

  const showFail = () => {
    const box = $('.tn-fail');
    box.hidden = false; $('.tn-poster').hidden = true;
    box.innerHTML = `<p>No pude cargar el video acá.</p><a class="btn btn-secondary" href="${watchUrl(clip())}" target="_blank" rel="noopener">Verlo en YouTube</a>`;
    if (mode === 'golpe') $('.tn-3d').open = true; // sin video, al menos la figura
  };

  const mountPlayer = (kind) => {
    try { player?.destroy(); } catch { /* el iframe ya no está */ }
    const box = $('.tn-stage');
    box.querySelector('iframe, .tn-player')?.remove();
    const slot = document.createElement('div');
    slot.className = 'tn-player';
    box.prepend(slot);
    ready = started = false; playerKind = kind;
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

  // La foto tapa el reproductor hasta que arranca; `busy` avisa que está cargando
  const cover = (busy) => { $('.tn-poster').hidden = false; $('.tn-poster').classList.toggle('busy', busy); };

  // YouTube solo acepta 0,25, 0,5, 0,75 y 1
  const nativeRate = () => Math.max(0.25, Math.floor(rate * 4) / 4);
  const clean = () => started && performance.now() > veilUntil;
  const buffered = (t) => { const d = player.getDuration(); return player.getVideoLoadedFraction() * d >= Math.min(d - 0.1, t + 0.3); };

  // Corre desde V. Hasta que arranca de verdad se carga de nuevo: un salto a mitad de la carga lo manda al segundo 0
  const roll = () => {
    if (!synced()) return;
    stepping = false; veilUntil = Infinity; seen = V; seenAt = performance.now(); // se empieza a contar cuando arranca de verdad
    if (!started) { player.mute(); player.loadVideoById({ videoId: video.id, startSeconds: V }); }
    else { player.seekTo(V, true); player.playVideo(); }
    player.setPlaybackRate(nativeRate());
  };
  const halt = () => {
    if (stepping) { stepping = false; return; } // ya está en pausa
    if (performance.now() < veilUntil) veilUntil = Infinity;
    player.pauseVideo();
  };
  const step = (v) => { V = seen = v; sentAt = performance.now(); player.seekTo(v, true); };
  const startStepping = () => { stepping = true; player.pauseVideo(); step(V); };
  // Con el título todavía por salir, se arranca lo justo antes para que al llegar a `key` ya se haya ido
  const early = (key) => Math.max(0, key - (VEIL + 100) / 1000 * nativeRate());
  // Arranca desde V: cuadro por cuadro si ya se puede, y si no, con el video andando
  const go = () => {
    playing = true; waitingSince = 0; insisted = false; moves = 0;
    if (!synced()) return;
    if (rate < 1 && clean() && buffered(V)) startStepping(); else roll();
  };
  const jump = () => { // en pausa: muestra el cuadro de V sin volver a arrancar
    if (!synced() || !started) return;
    player.seekTo(V, true); seen = V;
  };

  const onVideoState = (data) => {
    if (data === PLAYING) {
      $('.tn-poster').hidden = true;
      veilUntil = performance.now() + VEIL; stepping = false;
      if (!started) { started = true; if (!playing) { halt(); return; } } // lo pausaste antes de que arrancara
      if (!playing) { aim(); playing = true; paintControls(); } // le diste play tocando el propio video
      player.setPlaybackRate(nativeRate()); // al cargar vuelve a 1
    }
    if (data === PAUSED && playing && !stepping) { playing = false; if (performance.now() < veilUntil) veilUntil = Infinity; paintControls(); }
  };

  const loadClip = () => {
    const c = clip();
    $('.tn').dataset.shape = mode === 'golpe' && video.tall ? 'tall' : 'wide';
    $('.tn-credit').innerHTML = mode === 'golpe'
      ? `${stroke.videos.length > 1 ? '' : `<strong>${escapeHtml(c.who)}</strong> · `}Video de <a href="${watchUrl(c)}" target="_blank" rel="noopener">${escapeHtml(c.name)}</a>${c.note ? `. ${escapeHtml(c.note)}` : ''}`
      : `<strong>${escapeHtml(c.name)}</strong>, de ${mmss(c.start)} a ${mmss(c.end)} · <a href="${watchUrl(c)}" target="_blank" rel="noopener">Ver la clase entera</a>`;
    $('.tn-fail').hidden = true;
    if (failed || broken.has(c.id)) { showFail(); return; }
    if (!YT) return;
    const kind = mode === 'golpe' ? 'golpe' : 'clase';
    if (playerKind !== kind) { mountPlayer(kind); return; } // sigue en onReady
    if (!ready) return;
    if (mode !== 'golpe') { player.loadVideoById({ videoId: c.id, startSeconds: c.start, endSeconds: c.end }); return; }
    if (at !== null) { const i = at; at = null; goPhase(i); }
    else if (playing) roll(); // tocaste play antes de que estuviera
    else player.cueVideoById({ videoId: c.id, startSeconds: V }); // no arranca nada solo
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
    $('.tn-fig.bad figcaption').textContent = p.error;
    closeClip?.(); closeClip = null;
    $('.tn-sheet').innerHTML = sheetHtml(stroke, video, p, phase);
    const box = $('.tn-clip-box');
    if (box) closeClip = mountClip(box, stroke.errorClip, phase, stroke.errorClip.phases[p.id].hot);
  };
  const paintControls = () => {
    const play = $('.tn-play');
    const held = !playing && V > timing.start && V < timing.end - 0.05 && speed !== 'normal' && (started || failed);
    play.classList.toggle('more', held);
    play.innerHTML = playing ? icons.pause : `${icons.play}${held ? 'Seguir' : ''}`;
    play.setAttribute('aria-label', playing ? 'Pausar' : held ? 'Seguir' : 'Reproducir');
    $('.tn-controls').hidden = mode !== 'golpe'; $('.tn-back').hidden = mode === 'golpe';
    $('.tn-rate').textContent = SPEEDS[speed];
    $('.tn-rate').setAttribute('aria-label', `Velocidad: ${SPEEDS[speed].toLowerCase()}. Tocá para cambiar`);
    $$('[data-view]').forEach(b => { const v = VIEWS[b.dataset.view], on = v.az === view.az && v.el === view.el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  };

  const aim = () => { rate = RATE[speed]; lead = false; stop = speed === 'normal' ? -1 : nextStop(timing, V); };
  const setPlaying = (on) => {
    if (on) {
      if (V >= timing.end - 0.05) V = timing.start;
      $('.tn-poster').classList.add('busy');
      aim();
      if (V === timing.start && rate < 1 && !clean()) V = early(timing.phases[0].key);
      go();
    } else { playing = false; $('.tn-poster').classList.remove('busy'); if (synced()) halt(); }
    paintControls();
  };

  const setPhase = (i) => {
    if (i === phase) return;
    if (playing) blend = { frames: bad, ball: stroke.phases[phase].ball, at: performance.now() };
    phase = i;
    bad = withError(stroke.frames, stroke.phases[i].patch);
    dirty = true;
    paint();
  };

  const freeze = (t) => { // queda quieto en ese cuadro
    V = t; playing = false; dirty = true;
    if (synced()) { halt(); jump(); }
    paintControls();
  };

  const goPhase = (i) => {
    const key = timing.phases[i].key;
    setPhase(i);
    view = viewOf(stroke.phases[i]); blend = null; dirty = true;
    if (mode !== 'golpe') { mode = 'golpe'; at = i; playing = false; V = key; cover(true); paintControls(); loadClip(); return; }
    if (!synced()) { playing = false; V = key; if (!ready && !failed) { at = i; $('.tn-poster').classList.add('busy'); } paintControls(); return; }
    rate = speed === 'mas' ? RATE.mas : slow; stop = i; lead = true;
    // Muestra el tramo en cámara lenta y frena. Si YouTube todavía va a poner su título, arranca antes: al frenar ya se fue
    if (clean() && buffered(key)) V = Math.max(timing.phases[i].from, key - 5 * rate);
    else { $('.tn-poster').classList.add('busy'); V = early(key); }
    go(); paintControls();
  };

  const setMode = (next) => {
    if (playing) setPlaying(false);
    mode = next; V = timing.phases[phase].key; dirty = true;
    if (next === 'golpe') { at = phase; cover(true); } else $('.tn-poster').hidden = true;
    paintControls(); loadClip();
    $('.tn-stage').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  // ----- Reloj -----
  let last = performance.now(), raf = 0;
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) {
      const st = synced() ? player.getPlayerState() : null;
      if (stepping) {
        // No se pide otro cuadro hasta que llegó el anterior: si el teléfono tarda, va más lento pero no se saltea nada
        const late = Math.abs((player.getCurrentTime() ?? V) - V) > 0.05 && now - sentAt < 1500;
        const every = Math.max(STEP, 1000 / 60 / rate);
        if (!buffered(V)) roll();
        else if (!late && now - sentAt >= every - 4) step(Math.min(V + every / 1000 * rate, stop < 0 ? timing.end : timing.phases[stop].key));
      } else if (st === PLAYING) {
        waitingSince = 0;
        const vt = player.getCurrentTime() ?? seen; // recién cargado puede no saberlo todavía
        if (V - vt > 1 && moves < 3) { // a veces arranca del segundo 0 y no de donde se le pidió
          if (now - Math.max(sentAt, veilUntil - VEIL) > 600) { moves++; sentAt = now; player.seekTo(V, true); }
        } else {
          if (vt !== seen) { seen = vt; seenAt = now; }
          const next = seen + Math.min(0.4, (now - seenAt) / 1000 * nativeRate());
          if (next > V || V - next > 0.35) V = next; // el video avisa a saltos: no retroceder por eso
        }
      } else if (st !== null) {
        waitingSince ||= now;
        // A veces YouTube ignora el primer pedido de arrancar: se insiste una vez antes de dejarte su botón
        const waited = now - waitingSince;
        if (waited > 2500 && !insisted && st !== BUFFERING) { insisted = true; roll(); }
        // No arranca solo (en el iPhone pasa con el ahorro de batería): se destapa para tocar el botón de YouTube
        if (waited > 5000) $('.tn-poster').hidden = true;
      } else if (ready || failed) {
        V += dt * rate;
      }
      const canStop = !synced() || clean(); // con el título encima no se frena: quedaría puesto
      const key = stop < 0 ? Infinity : timing.phases[stop].key;
      if (!lead) setPhase(stop < 0 ? phaseIn(timing, V) : Math.min(stop, phaseIn(timing, V)));
      if (V >= key - 1e-6 && canStop) freeze(key);
      else if (V >= timing.end - 1e-6) freeze(timing.end);
      else if (!stepping && synced() && rate < 1 && clean() && buffered(V)) startStepping();
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    $$('.tn-phase').forEach((b, i) => {
      const q = timing.phases[i];
      b.style.setProperty('--done', Math.max(0, Math.min(1, (V - q.from) / (q.to - q.from))));
    });
    if (!$('.tn-3d').open) return;
    const k = blend ? (now - blend.at) / 500 : 1;
    if (k >= 1) blend = null;
    dirty = !!blend;
    const p = stroke.phases[phase], t = toFigure(stroke, timing, V);
    const [good, wrong] = $$('.tn-fig canvas');
    drawFigure(good, { stroke, frames: stroke.frames, t, view, trail: p.trail, ok: true });
    drawFigure(wrong, { stroke, frames: bad, t, view, trail: p.trail, ball: p.ball, from: blend && { frames: blend.frames, ball: blend.ball, k: Math.max(0, k) }, ok: false, hot: t >= p.from && t <= p.to ? p.hot : [] });
  };

  // ----- Interacción -----
  const swap = (next, focus, keep = null) => {
    window._viewCleanup(); // corta el video anterior antes de montar el nuevo
    renderTennis(root, next, keep);
    root.querySelector(focus).focus({ preventScroll: true });
  };
  root.querySelector('.tn').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.stroke) { if (b.dataset.stroke !== stroke.id) swap(STROKES.find(s => s.id === b.dataset.stroke), '.tn-strokes .on'); }
    else if (b.dataset.who) { const i = Number(b.dataset.who); if (stroke.videos[i] !== video) { player1.set(stroke.id, i); swap(stroke, '[data-who].on', phase); } }
    else if (b.dataset.phase) goPhase(Number(b.dataset.phase));
    else if (b.dataset.mode) { if (b.dataset.mode !== mode) setMode(b.dataset.mode); }
    else if (b.classList.contains('tn-back')) setMode('golpe');
    else if (b.dataset.frame) { const v = Math.max(timing.start, Math.min(timing.end, V + Number(b.dataset.frame) / 30)); freeze(v); setPhase(phaseIn(timing, v)); }
    else if (b.classList.contains('tn-rate')) {
      const all = Object.keys(SPEEDS);
      speed = all[(all.indexOf(speed) + 1) % all.length];
      if (playing) { aim(); if (stepping && rate === 1) roll(); else if (synced() && !stepping) player.setPlaybackRate(nativeRate()); }
      paintControls();
    }
    else if (b.dataset.view) { view = { ...VIEWS[b.dataset.view] }; dirty = true; paintControls(); }
    else if (b.classList.contains('tn-play') || b.classList.contains('tn-poster')) setPlaying(!playing);
  });
  $('.tn-3d').addEventListener('toggle', () => { open3d = $('.tn-3d').open; dirty = true; });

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

  if (at !== null) $('.tn-poster').classList.add('busy');
  $('.tn-strokes .on').scrollIntoView({ block: 'nearest', inline: 'center' }); // en el celular la fila se desliza
  paint(); paintControls(); loadClip();
  raf = requestAnimationFrame(tick);

  window._viewCleanup = () => {
    alive = false;
    cancelAnimationFrame(raf);
    ro.disconnect(); closeClip?.();
    try { player?.destroy(); } catch { /* el iframe ya no está */ }
  };
};
