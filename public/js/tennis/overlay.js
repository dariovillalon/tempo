// overlay.js — El esqueleto dibujado sobre un video real. Los puntos vienen medidos cuadro por cuadro,
// de 0 a 1 dentro del recuadro del jugador; null = en ese cuadro no se ve.

export const JOINTS = ['shR', 'shL', 'elR', 'elL', 'wrR', 'wrL', 'hipR', 'hipL', 'knR', 'knL', 'anR', 'anL'];
export const ASPECT = 4 / 5; // ancho / alto del recuadro de cada jugador
const BONES = [['shR', 'shL'], ['shR', 'elR'], ['elR', 'wrR'], ['shL', 'elL'], ['elL', 'wrL'], ['shR', 'hipR'], ['shL', 'hipL'], ['hipR', 'hipL'], ['hipR', 'knR'], ['knR', 'anR'], ['hipL', 'knL'], ['knL', 'anL']];
const GOOD = '#d6f34a', BAD = '#ff6b5e', EDGE = 'rgba(8, 12, 4, .6)';
const TRAIL = 12; // cuadros que dura la estela de la mano de la raqueta

const at = (row, name) => {
  const i = JOINTS.indexOf(name) * 2;
  return row?.[i] == null ? null : [row[i], row[i + 1]];
};

export const phaseAt = (clip, f) => clip.starts.findLastIndex(s => s <= f);

const corner = (a, o, b) => {
  const from = Math.atan2(a[1] - o[1], a[0] - o[0]);
  let turn = Math.atan2(b[1] - o[1], b[0] - o[0]) - from;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  return { from, turn };
};

// `joint` = ángulo de una articulación; `rise` = cuánto sube un brazo sobre la horizontal
const spread = (m, P) => {
  if (m.joint) { const [a, o, b] = m.joint.map(n => P(n)); return a && o && b && { a, o, b }; }
  const [o, b] = m.rise.map(n => P(n));
  return o && b && { a: [o[0] + (b[0] < o[0] ? -1 : 1) * Math.hypot(b[0] - o[0], b[1] - o[1]) * 0.8, o[1]], o, b, level: true };
};
export const degrees = (row, m) => {
  const s = spread(m, n => { const p = at(row, n); return p && [p[0] * ASPECT, p[1]]; });
  return s ? Math.abs(corner(s.a, s.o, s.b).turn) * 180 / Math.PI : null;
};
export const round5 = (d) => `${Math.round(d / 5) * 5}°`; // mirando un video no hay más precisión que esa

export const drawSkeleton = (ctx, { rows, f, x, w, h, bad, hot = [], measure }) => {
  const k = Math.max(0.62, Math.min(1.15, w / 400));
  const P = (n, row = rows[f]) => { const p = at(row, n); return p && [x + p[0] * w, p[1] * h]; };
  const stroke = (a, b, color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
  const dot = (p, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill(); };

  ctx.save();
  ctx.beginPath(); ctx.rect(x, 0, w, h); ctx.clip();
  ctx.lineCap = ctx.lineJoin = 'round';

  for (let i = 1; i < TRAIL && f - i >= 0; i++) {
    const a = P('wrR', rows[f - i]), b = P('wrR', rows[f - i + 1]);
    if (a && b) stroke(a, b, `rgba(255, 255, 255, ${0.5 * (1 - i / TRAIL)})`, 5 * k * (1 - i / (TRAIL + 2)));
  }

  const bones = BONES.map(([a, b]) => ({ a, b, pa: P(a), pb: P(b), red: hot.includes(a) && hot.includes(b) })).filter(b => b.pa && b.pb);
  for (const b of bones) stroke(b.pa, b.pb, EDGE, 6.6 * k);
  for (const b of bones) stroke(b.pa, b.pb, b.red ? BAD : GOOD, 3.6 * k);
  for (const n of new Set(bones.flatMap(b => [b.a, b.b]))) {
    const red = hot.includes(n);
    if (red) dot(P(n), 13 * k, 'rgba(255, 107, 94, .3)');
    dot(P(n), 5.4 * k, red ? BAD : '#fff');
    ctx.strokeStyle = EDGE; ctx.lineWidth = 1.5 * k; ctx.stroke();
  }

  const s = measure && spread(measure, P);
  if (s) {
    const { from, turn } = corner(s.a, s.o, s.b), r = 25 * k;
    if (s.level) { ctx.setLineDash([5, 5]); stroke(s.o, s.a, '#fff', 1.8 * k); ctx.setLineDash([]); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4 * k;
    ctx.beginPath(); ctx.arc(s.o[0], s.o[1], r, from, from + turn, turn < 0); ctx.stroke();
    const label = round5(degrees(rows[f], measure)), mid = from + turn / 2;
    ctx.font = `700 ${Math.round(15 * k + 1)}px system-ui, sans-serif`;
    const lw = ctx.measureText(label).width + 14 * k, lh = 24 * k;
    const lx = Math.max(x + 6, Math.min(x + w - lw - 6, s.o[0] + Math.cos(mid) * (r + 26 * k) - lw / 2));
    const ly = Math.max(6, s.o[1] + Math.sin(mid) * (r + 22 * k) - lh / 2);
    ctx.fillStyle = bad ? BAD : GOOD;
    ctx.beginPath(); ctx.roundRect(lx, ly, lw, lh, lh / 2); ctx.fill();
    ctx.fillStyle = bad ? '#2b0906' : '#141a05'; ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + 7 * k, ly + lh / 2 + 0.5);
  }
  ctx.restore();
};
