// tennis-clip.js — El error en video, adentro de la ficha: corre hasta el momento del error, frena ahí y vuelve a empezar.

import { drawLimb } from '../tennis/overlay.js';

// Se baja entero y queda en memoria: Safari pide los videos por partes (Range) y el server no las sirve.
const files = new Map();
const load = (url, read) => {
  if (!files.has(url)) {
    files.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return read(r); })
      .catch(e => { files.delete(url); throw e; }));
  }
  return files.get(url);
};

const HOLD = 2600; // lo que queda quieto en el error

// `box` tiene un <video> y un <canvas> encima. Devuelve cómo apagarlo.
export const mountClip = (box, clip, phase, hot) => {
  const video = box.querySelector('video'), canvas = box.querySelector('canvas');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true, raf = 0, timer = 0;

  Promise.all([
    load(clip.points, r => r.json()),
    load(clip.video, async r => URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' }))),
  ]).then(([points, src]) => {
    if (!alive) return;
    const key = points.keys[phase], from = Math.min(points.starts[phase], key - 12);
    const time = (f) => (f + 0.5) / points.fps; // al medio del cuadro: justo en el borde puede caer en el anterior
    const draw = (f) => {
      const { width, height } = canvas.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      if (!width) return;
      const W = Math.round(width * dpr), H = Math.round(height * dpr);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawLimb(ctx, points.rows[f], hot, width, height);
    };
    const again = () => { if (!alive) return; video.currentTime = time(from); video.play().catch(() => stop()); };
    const stop = () => { video.pause(); video.currentTime = time(key); };
    const onFrame = (t) => {
      const f = Math.min(points.frames - 1, Math.floor(t * points.fps + 0.02));
      draw(f);
      if (f >= key && !video.paused) { stop(); if (!still) timer = setTimeout(again, HOLD); }
    };
    // El navegador avisa cada cuadro que pone en pantalla; donde no avisa, se mira la hora del video
    if (video.requestVideoFrameCallback) {
      const next = (_, info) => { if (!alive) return; onFrame(info.mediaTime); video.requestVideoFrameCallback(next); };
      video.requestVideoFrameCallback(next);
    } else {
      const next = () => { onFrame(video.currentTime); raf = requestAnimationFrame(next); };
      raf = requestAnimationFrame(next);
    }
    video.onloadedmetadata = () => { video.playbackRate = 0.3; if (still) stop(); else again(); };
    video.src = src;
  }).catch(() => { if (alive) box.closest('.tn-clip').hidden = true; }); // sin el clip, el error ya está explicado en palabras

  return () => {
    alive = false;
    clearTimeout(timer); cancelAnimationFrame(raf);
    video.onloadedmetadata = null; video.pause(); video.removeAttribute('src'); video.load();
  };
};
