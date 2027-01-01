// overlay.js — Marca en rojo la parte del cuerpo que tiene el error, sobre un video propio (nunca sobre YouTube).
// Los puntos vienen medidos cuadro por cuadro, de 0 a 1 dentro del recuadro; null = en ese cuadro no se ve.

export const JOINTS = ['shR', 'shL', 'elR', 'elL', 'wrR', 'wrL', 'hipR', 'hipL', 'knR', 'knL', 'anR', 'anL'];
const BAD = '#ff6b5e';

export const pointAt = (row, name) => {
  const i = JOINTS.indexOf(name) * 2;
  return row?.[i] == null ? null : [row[i], row[i + 1]];
};

export const drawLimb = (ctx, row, limb, w, h) => {
  const pts = limb.map(n => pointAt(row, n)).filter(Boolean).map(([x, y]) => [x * w, y * h]);
  ctx.clearRect(0, 0, w, h);
  if (pts.length < 2) return;
  const k = Math.max(0.7, w / 300);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [color, width] of [['rgba(255, 107, 94, .32)', 11], [BAD, 3]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width * k;
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (const p of pts) { ctx.beginPath(); ctx.arc(p[0], p[1], 3.4 * k, 0, 7); ctx.fill(); }
};
