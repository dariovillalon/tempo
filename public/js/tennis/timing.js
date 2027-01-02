// timing.js — Cada golpe tiene su figura (con su propio tiempo) y uno o más videos. Acá se pasa de uno a otro.
// `marks` de un video = [dónde empieza, cuadro que se muestra] de cada fase, en segundos de ese video.

// Sin `marks`, el video y la figura comparten el tiempo: la figura se calibró con ese video
export const timingOf = (stroke, video) => {
  const marks = video.marks || stroke.phases.map(p => [p.from, p.key]);
  const end = video.end ?? stroke.end;
  return { start: marks[0][0], end, phases: marks.map(([from, key], i) => ({ from, key, to: marks[i + 1]?.[0] ?? end })) };
};

export const phaseIn = (timing, v) => Math.max(0, timing.phases.findLastIndex(p => p.from <= v));

// Cámara lenta: cada video trae su propia lentitud, así que se fija cuánto dura el golpe entero en pantalla
const LAP = 32; // segundos
export const slowOf = (timing) => Math.max(0.25, Math.min(0.8, (timing.end - timing.start) / LAP));

// La próxima fase en la que frena, o -1 si ya pasó por todas
export const nextStop = (timing, v) => timing.phases.findIndex(p => p.key > v + 0.05);

// Segundo del video -> segundo de la figura, estirando cada tramo para que las fases coincidan
export const toFigure = (stroke, timing, v) => {
  const from = [], to = [];
  timing.phases.forEach((p, i) => { from.push(p.from, p.key); to.push(stroke.phases[i].from, stroke.phases[i].key); });
  from.push(timing.end); to.push(stroke.end);
  if (v <= from[0]) return to[0];
  const i = from.findIndex(x => v <= x);
  if (i < 0) return to.at(-1);
  const span = from[i] - from[i - 1];
  return span ? to[i - 1] + (v - from[i - 1]) / span * (to[i] - to[i - 1]) : to[i];
};
