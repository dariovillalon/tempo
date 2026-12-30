// tennis-real.js — El golpe en video real con el cuerpo marcado encima: bien, con errores, o los dos a la par.
// Manda el cuadro (f): lo dice el propio video y con él se dibujan las líneas, así no se despegan.

import { escapeHtml, sanitizeUrl } from '../utils.js';
import { icons } from '../icons.js';
import { drawSkeleton, degrees, phaseAt, round5 } from '../tennis/overlay.js';

const MODES = { bien: 'Bien', error: 'Con errores', comparar: 'Comparar' };
const RATES = [1, 0.5, 0.25];

// Se bajan enteros y quedan en memoria: Safari pide los videos por partes (Range) y el server no las sirve.
// De paso, volver a una pestaña no los baja de nuevo.
const files = new Map();
const load = (url, read) => {
  if (!files.has(url)) {
    files.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return read(r); })
      .catch(e => { files.delete(url); throw e; }));
  }
  return files.get(url);
};
const loadPoints = (url) => load(url, r => r.json());
const loadVideo = (url) => load(url, async r => URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })));

const template = (stroke, top) => `
  <div class="tn tn-real">
    ${top}
    <section class="card tn-video">
      <div class="tn-tabs" role="group" aria-label="Qué saque ver">
        ${Object.entries(MODES).map(([k, label]) => `<button class="tn-tab" data-clip="${k}">${label}</button>`).join('')}
      </div>
      <div class="tn-stage">
        <video muted loop playsinline preload="auto" aria-label="${escapeHtml(stroke.name)} en cámara lenta"></video><canvas></canvas>
        <span class="tn-tag ok">Bien</span><span class="tn-tag bad">Con errores</span>
        <button class="tn-big" aria-label="Reproducir">${icons.play}</button>
        <div class="tn-fail" hidden></div>
      </div>
      <div class="tn-credit">${stroke.real.credit.map(c => `${escapeHtml(c.what)}: <a href="${sanitizeUrl(c.url)}" target="_blank" rel="noopener">${escapeHtml(c.name)}</a>.`).join(' ')} Recortados y con las líneas agregadas.</div>
    </section>

    <section class="card tn-bar">
      <div class="tn-phases" role="group" aria-label="Fases">
        ${stroke.phases.map((p, i) => `<button class="tn-phase" data-phase="${i}"><span class="tn-fill"><i></i></span>${escapeHtml(p.short)}</button>`).join('')}
      </div>
      <div class="tn-controls">
        <button class="tn-ctl" data-frame="-1" aria-label="Cuadro anterior">${icons.frameBack}</button>
        <button class="tn-ctl tn-play"></button>
        <button class="tn-ctl" data-frame="1" aria-label="Cuadro siguiente">${icons.frameFwd}</button>
        <button class="tn-chip tn-lines">Líneas</button>
        <button class="tn-chip tn-rate" title="Velocidad"></button>
      </div>
    </section>

    <section class="card tn-sheet"></section>
  </div>`;

// Los números salen de los mismos puntos que se dibujan, en el cuadro de la fase
export const reading = (points, phase, i, side) => {
  const clip = points[side], at = (side === 'bien' && phase.measure.goodAt) || [clip.keys[i]];
  return at.reduce((sum, f) => sum + degrees(clip.tracks[0][f], phase.measure), 0) / at.length;
};

const sheetHtml = (stroke, i, mode, points) => {
  const p = stroke.phases[i], r = stroke.real.phases[i];
  const bad = mode !== 'bien', good = mode !== 'error';
  const number = (side, cls, label) => `<div class="tn-num ${cls}"><strong>${round5(reading(points, r, i, side))}</strong>${escapeHtml(r.measure.label)}, ${label}</div>`;
  return `
    <div class="tn-step">Fase ${i + 1} de ${stroke.phases.length}</div>
    <h2>${escapeHtml(p.name)}</h2>
    <div class="tn-cols">
      <div class="tn-col ok"><h3>Cómo se hace</h3><ul>${r.good.map(g => `<li>${escapeHtml(g)}</li>`).join('')}</ul></div>
      ${bad ? `<div class="tn-col bad"><h3>El error</h3><p>${r.error ? `<strong>${escapeHtml(r.error)}.</strong> ${escapeHtml(r.why)}` : 'Acá no marqué ninguno: en esta toma no se ve uno claro.'}</p></div>` : ''}
      ${bad && r.error ? `<div class="tn-col fix"><h3>Cómo corregirlo</h3><p>${escapeHtml(p.fix)}</p></div>` : ''}
    </div>
    ${r.measure && points ? `<div class="tn-nums">${good ? number('bien', 'ok', 'bien hecho') : ''}${bad ? number('error', 'bad', 'con el error') : ''}</div>` : ''}
    ${good && r.off ? `<p class="tn-note">${escapeHtml(r.off)}</p>` : ''}
    ${good && r.note ? `<p class="tn-note">${escapeHtml(r.note)}</p>` : ''}
    <div class="tn-src">${r.measure ? 'Los ángulos son los que se ven desde cada cámara, y no es la misma: orientan, no son una medida exacta. ' : ''}Fuentes: ${p.sources.map(k => stroke.sources[k]).map(s => `<a href="${sanitizeUrl(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.label)}</a>`).join(' · ')}</div>`;
};

export const renderReal = (root, stroke, top) => {
  const real = stroke.real;
  root.innerHTML = template(stroke, top);
  const $ = (q) => root.querySelector(q);
  const $$ = (q) => [...root.querySelectorAll(q)];
  const video = $('video'), canvas = $('.tn-stage canvas'), stage = $('.tn-stage');

  let mode = 'bien', points = null, phase = real.start, f = 0;
  let ready = false, playing = false, lines = true, rate = 1, touched = false, alive = true;

  const clip = () => points[mode];

  // ----- Dibujo -----
  const draw = () => {
    const box = canvas.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = Math.round(box.width * dpr), H = Math.round(box.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    if (!ready) return;
    const c = clip(), r = real.phases[phase], w = box.width / c.tracks.length;
    if (lines) {
      c.tracks.forEach((rows, side) => {
        const bad = mode === 'error' || side === 1;
        drawSkeleton(ctx, { rows, f, x: side * w, w, h: box.height, bad, hot: bad ? r.hot : [], measure: playing ? null : r.measure });
      });
    }
    $$('.tn-fill i').forEach((bar, i) => {
      const from = c.starts[i], to = c.starts[i + 1] ?? c.frames;
      bar.style.width = `${Math.max(0, Math.min(1, (f - from + 1) / (to - from))) * 100}%`;
    });
  };

  const paintPhase = () => {
    $$('.tn-phase').forEach((b, i) => {
      const r = real.phases[i];
      b.classList.toggle('on', i === phase); b.setAttribute('aria-pressed', i === phase);
      b.classList.toggle('bad', mode !== 'bien' && !!r.error);
      b.classList.toggle('ok', mode === 'bien' && !r.off);
    });
    $('.tn-sheet').innerHTML = sheetHtml(stroke, phase, mode, points);
  };
  const paintControls = () => {
    const play = $('.tn-play');
    play.innerHTML = playing ? icons.pause : icons.play;
    play.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir');
    $('.tn-big').hidden = touched || !ready;
    $('.tn-lines').classList.toggle('on', lines); $('.tn-lines').setAttribute('aria-pressed', lines);
    $('.tn-rate').textContent = `${String(rate).replace('.', ',')}×`;
    $('.tn-rate').setAttribute('aria-label', `Velocidad ${String(rate).replace('.', ',')}, tocá para cambiar`);
    $$('.tn-tab').forEach(b => { const on = b.dataset.clip === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    stage.classList.toggle('two', mode === 'comparar');
    $('.tn-tag.ok').hidden = mode === 'error'; $('.tn-tag.bad').hidden = mode === 'bien';
  };

  // ----- Video -----
  const show = (frame) => {
    f = Math.max(0, Math.min(clip().frames - 1, frame));
    const i = phaseAt(clip(), f);
    if (i !== phase) { phase = i; paintPhase(); }
    draw();
  };
  const seek = (frame) => {
    show(frame);
    video.currentTime = (f + 0.5) / clip().fps; // al medio del cuadro: justo en el borde puede caer en el anterior
  };
  const setPlaying = (on) => {
    if (!alive) return; // el aviso del video puede llegar con otra pantalla ya montada
    if (on) touched = true;
    playing = on;
    if (ready) { if (on) video.play().catch(() => setPlaying(false)); else video.pause(); }
    paintControls(); draw();
  };

  // El navegador avisa cada cuadro que pone en pantalla; donde no avisa, se mira la hora del video
  const onFrame = (time) => { if (ready && !video.seeking) show(Math.floor(time * clip().fps + 0.02)); };
  let raf = 0;
  if (video.requestVideoFrameCallback) {
    const next = (_, info) => { if (!alive) return; onFrame(info.mediaTime); video.requestVideoFrameCallback(next); };
    video.requestVideoFrameCallback(next);
  } else {
    const next = () => { if (playing) onFrame(video.currentTime); raf = requestAnimationFrame(next); };
    raf = requestAnimationFrame(next);
  }

  const message = (html) => { $('.tn-fail').hidden = !html; $('.tn-fail').innerHTML = html; };
  const open = async (next) => {
    const at = phase; // al cambiar de pestaña sigue en la misma fase
    mode = next; ready = false; video.pause();
    message('<p>Cargando el video…</p>');
    paintControls(); paintPhase(); draw();
    try {
      const [data, src] = await Promise.all([loadPoints(real.data), loadVideo(real.clips[next])]);
      if (!alive || mode !== next) return;
      points = data;
      await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; /* el iPhone no pasa de acá hasta que se mueve o se reproduce */ video.onerror = reject; video.src = src; video.load(); });
      if (!alive || mode !== next) return;
    } catch {
      if (!alive || mode !== next) return;
      setPlaying(false);
      message('<p>No pude cargar el video.</p><button class="btn btn-secondary tn-retry">Probar de nuevo</button>');
      return;
    }
    ready = true; phase = at;
    video.defaultPlaybackRate = video.playbackRate = rate;
    message(''); paintPhase();
    seek(clip().keys[at]);
    setPlaying(playing);
  };

  // ----- Interacción -----
  root.querySelector('.tn').addEventListener('click', (e) => {
    if (e.target === canvas) { if (ready) setPlaying(!playing); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.clip) { if (b.dataset.clip !== mode) open(b.dataset.clip); }
    else if (b.classList.contains('tn-retry')) open(mode);
    else if (b.classList.contains('tn-rate')) { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; video.defaultPlaybackRate = video.playbackRate = rate; paintControls(); }
    else if (b.classList.contains('tn-lines')) { lines = !lines; paintControls(); draw(); }
    else if (!ready) return;
    else if (b.classList.contains('tn-play') || b.classList.contains('tn-big')) setPlaying(!playing);
    else if (b.dataset.phase) { touched = true; setPlaying(false); seek(clip().keys[Number(b.dataset.phase)]); }
    else if (b.dataset.frame) { touched = true; setPlaying(false); seek(f + Number(b.dataset.frame)); }
  });
  // Si lo frena el sistema (una llamada, otra app con audio), los controles tienen que decirlo
  video.addEventListener('pause', () => { if (ready && playing && !video.seeking) setPlaying(false); });

  const ro = new ResizeObserver(draw);
  ro.observe(canvas);
  open(mode);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    ro.disconnect();
    video.pause(); video.removeAttribute('src'); video.load();
  };
};
