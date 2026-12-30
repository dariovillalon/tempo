// figure.js — dibuja el esqueleto en un canvas: cuerpo, huesos marcados, raqueta, pelota y piso.

import { skeletonAt, SIZE, add, sub, mul, dot, cross, norm } from './rig.js';

const GOOD = '#d6f34a';
const BAD = '#ff6b5e';
const BODY = { skin: '#d9a07c', shirt: '#5b6675', shorts: '#2f3743', shoe: '#e9ecf1', hair: '#33251d', racket: '#eef1f5' };

export const VIEWS = {
  costado: { label: 'Costado', az: 14, el: 7 },
  atras: { label: 'Atrás', az: 104, el: 12 },
  arriba: { label: 'Arriba', az: 14, el: 66 },
};

const BONES = [
  ['shR', 'shL'], ['hipR', 'hipL'], ['shR', 'hipR'], ['shL', 'hipL'],
  ['shR', 'elbowR'], ['elbowR', 'handR'], ['shL', 'elbowL'], ['elbowL', 'handL'],
  ['hipR', 'kneeR'], ['kneeR', 'ankleR'], ['hipL', 'kneeL'], ['kneeL', 'ankleL'],
  ['ankleR', 'toeR'], ['ankleL', 'toeL'],
];
const JOINTS = ['shR', 'shL', 'elbowR', 'elbowL', 'handR', 'handL', 'hipR', 'hipL', 'kneeR', 'kneeL', 'ankleR', 'ankleL'];

// Cámara: az = 0 mira desde el costado derecho del jugador; positivo la lleva hacia atrás de él.
const camera = ({ az, el }, w, h) => {
  const high = Math.max(0, (el - 20) / 46); // desde arriba entra menos alto y más largo
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  const target = [-0.02, 0.94, 0.05 - 0.02 * high];
  const dir = [-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  const dist = 6;
  const eye = add(target, mul(dir, dist));
  const fwd = mul(dir, -1);
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const scale = Math.min(h / (2.2 + 0.35 * high), w / 2.75) * dist;
  return (p) => {
    const v = sub(p, eye);
    const z = dot(v, fwd);
    return { x: w / 2 + dot(v, right) * scale / z, y: h / 2 - dot(v, up) * scale / z, z, k: scale / z };
  };
};

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c.join(',')})`;
};

// Tramo del cuerpo: dos círculos de distinto radio y lo que queda entre los dos.
const capsule = (ctx, a, b, ra, rb, color) => {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  const A = ra * a.k, B = rb * b.k;
  const g = ctx.createLinearGradient(Math.min(a.x, b.x) - A, 0, Math.max(a.x, b.x) + A, 0);
  g.addColorStop(0, shade(color, 0.72)); g.addColorStop(0.6, color); g.addColorStop(1, shade(color, 1.12));
  ctx.fillStyle = g;
  ctx.beginPath();
  if (d <= Math.abs(A - B)) { const m = A > B ? a : b; ctx.arc(m.x, m.y, Math.max(A, B), 0, 7); ctx.fill(); return; }
  const t = Math.atan2(dy, dx), o = Math.acos((A - B) / d);
  ctx.arc(a.x, a.y, A, t + o, t - o + Math.PI * 2);
  ctx.arc(b.x, b.y, B, t - o, t + o);
  ctx.closePath(); ctx.fill();
};

const hull = (pts) => {
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(s), ...half(s.reverse())];
};

const blob = (ctx, balls, color) => {
  const pts = balls.flatMap(({ p, r }) => Array.from({ length: 14 }, (_, i) => ({ x: p.x + Math.cos(i / 14 * Math.PI * 2) * r * p.k, y: p.y + Math.sin(i / 14 * Math.PI * 2) * r * p.k })));
  const h = hull(pts);
  const xs = h.map(p => p.x);
  const g = ctx.createLinearGradient(Math.min(...xs), 0, Math.max(...xs), 0);
  g.addColorStop(0, shade(color, 0.72)); g.addColorStop(0.6, color); g.addColorStop(1, shade(color, 1.14));
  ctx.fillStyle = g;
  ctx.beginPath(); h.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y)); ctx.closePath(); ctx.fill();
};

const mid = (a, b, t = 0.5) => add(mul(a, 1 - t), mul(b, t));

const drawCourt = (ctx, P, w, h) => {
  ctx.fillStyle = '#16191f'; ctx.fillRect(0, 0, w, h);
  const quad = (pts, fill) => { ctx.beginPath(); pts.map(P).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  quad([[-1.7, 0, -1.7], [2.1, 0, -1.7], [2.1, 0, 1.7], [-1.7, 0, 1.7]], '#1f3a5c');
  quad([[0.95, 0, -1.7], [1.01, 0, -1.7], [1.01, 0, 1.7], [0.95, 0, 1.7]], 'rgba(255,255,255,.55)');
};

const drawRacket = (ctx, P, j, color) => {
  const { axis, wide, throat, center } = j.racket;
  const rim = Array.from({ length: 33 }, (_, i) => {
    const a = i / 32 * Math.PI * 2;
    return add(center, add(mul(axis, Math.cos(a) * SIZE.headL), mul(wide, Math.sin(a) * SIZE.headW)));
  });
  const k = P(center).k;
  const line = (a, b, wd, c) => { const p = P(a), q = P(b); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.lineWidth = wd; ctx.strokeStyle = c; ctx.stroke(); };
  ctx.beginPath(); rim.map(P).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y)); ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fill();
  for (let i = -3; i <= 3; i++) {
    const q = i / 4, r = Math.sqrt(1 - q * q);
    line(add(center, add(mul(axis, q * SIZE.headL), mul(wide, r * SIZE.headW))), add(center, add(mul(axis, q * SIZE.headL), mul(wide, -r * SIZE.headW))), 0.6, 'rgba(255,255,255,.35)');
    line(add(center, add(mul(wide, q * SIZE.headW), mul(axis, r * SIZE.headL))), add(center, add(mul(wide, q * SIZE.headW), mul(axis, -r * SIZE.headL))), 0.6, 'rgba(255,255,255,.35)');
  }
  ctx.beginPath(); rim.map(P).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y)); ctx.closePath();
  ctx.lineWidth = 0.022 * k; ctx.strokeStyle = color; ctx.stroke();
  const butt = add(j.handR, mul(axis, -0.06));
  line(throat, butt, 0.032 * k, '#8b95a5');
  for (const s of [-1, 1]) line(throat, add(center, add(mul(axis, -0.8 * SIZE.headL), mul(wide, s * 0.6 * SIZE.headW))), 0.016 * k, color);
};

// Dónde está la pelota: llega desde la red y sale después del impacto; el golpe la pone en las cuerdas.
const ballAt = (stroke, frames, t, from) => {
  const c = skeletonAt(frames, stroke.contact, from).racket.center;
  const dt = t - stroke.contact;
  if (dt < -1.6 || dt > 0.9) return null;
  const { vx, vy } = stroke.ball;
  return dt < 0 ? [c[0] - vx * dt, c[1] + 0.12 * dt, c[2]] : [c[0] + vx * 1.5 * dt, c[1] + vy * dt, c[2] - 0.2 * dt];
};

// Dibuja un cuadro. `hot`: articulaciones a marcar en rojo. `ok`: figura correcta o con error.
// `trail`: cuántos segundos del recorrido de la raqueta quedan dibujados. `from`: ver skeletonAt.
export const drawFigure = (canvas, { stroke, frames, t, view, ok, hot = [], trail = 2.4, from }) => {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = camera(view, w, h);
  const j = skeletonAt(frames, t, from);
  const tint = ok ? GOOD : BAD;

  drawCourt(ctx, P, w, h);
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  const g = P([(j.ankleR[0] + j.ankleL[0]) / 2, 0, (j.ankleR[2] + j.ankleL[2]) / 2]);
  ctx.beginPath(); ctx.ellipse(g.x, g.y, 0.5 * g.k, (0.1 + 0.4 * Math.sin(view.el * Math.PI / 180)) * g.k, 0, 0, 7); ctx.fill();

  // Recorrido de la punta de la raqueta
  const steps = Math.round(trail * 11), span = trail;
  let prev = null;
  ctx.lineCap = 'butt';
  for (let i = 0; i <= steps; i++) {
    const tt = t - span + span * i / steps;
    if (tt < 0) continue;
    const p = P(skeletonAt(frames, tt, from).racket.center);
    if (prev) { ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.lineWidth = 1 + 3 * i / steps; ctx.globalAlpha = trail > 3 ? 0.35 + 0.5 * i / steps : 0.75 * i / steps; ctx.strokeStyle = tint; ctx.stroke(); }
    prev = p;
  }
  ctx.globalAlpha = 1; ctx.lineCap = 'round';

  const q = Object.fromEntries(Object.entries(j).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, P(v)]));
  const parts = [];
  const part = (pts, draw) => parts.push({ z: pts.reduce((s, p) => s + p.z, 0) / pts.length, draw });
  const limb = (a, b, ra, rb, c) => part([a, b], () => capsule(ctx, a, b, ra, rb, c));
  for (const s of ['R', 'L']) {
    const thighEnd = P(mid(j['hip' + s], j['knee' + s], 0.62));
    limb(q['knee' + s], q['ankle' + s], 0.062, 0.042, BODY.skin);
    limb(thighEnd, q['knee' + s], 0.072, 0.06, BODY.skin);
    limb(q['hip' + s], thighEnd, 0.098, 0.088, BODY.shorts);
    part([q['ankle' + s], q['toe' + s]], () => { capsule(ctx, q['ankle' + s], q['heel' + s], 0.04, 0.036, BODY.shoe); capsule(ctx, q['heel' + s], q['toe' + s], 0.036, 0.034, BODY.shoe); });
    const sleeve = P(mid(j['sh' + s], j['elbow' + s], 0.55));
    limb(sleeve, q['elbow' + s], 0.044, 0.04, BODY.skin);
    limb(q['sh' + s], sleeve, 0.064, 0.06, BODY.shirt);
    limb(q['elbow' + s], q['hand' + s], 0.041, 0.034, BODY.skin);
    part([q['hand' + s]], () => capsule(ctx, q['hand' + s], q['hand' + s], 0.045, 0.045, BODY.skin));
  }
  const waist = P(mid(j.pelvis, j.chest, 0.25));
  part([q.pelvis, q.chest], () => {
    blob(ctx, [{ p: q.hipR, r: 0.095 }, { p: q.hipL, r: 0.095 }, { p: waist, r: 0.12 }], BODY.shorts);
    blob(ctx, [{ p: q.shR, r: 0.07 }, { p: q.shL, r: 0.07 }, { p: waist, r: 0.125 }, { p: P(mid(j.pelvis, j.chest, 0.7)), r: 0.13 }], BODY.shirt);
  });
  part([q.head], () => {
    capsule(ctx, q.chest, q.head, 0.055, 0.05, BODY.skin);
    const crown = P(add(j.head, [0, 0.045, 0])), jaw = P(add(j.head, add([0, -0.05, 0], mul(j.face, 0.025))));
    capsule(ctx, crown, jaw, 0.098, 0.072, BODY.skin);
    const back = P(add(j.head, add([0, 0.06, 0], mul(j.face, -0.03))));
    capsule(ctx, back, P(add(j.head, add([0, 0.085, 0], mul(j.face, 0.02)))), 0.096, 0.08, BODY.hair);
    const nose = add(j.head, add([0, -0.005, 0], mul(j.face, 0.105)));
    if (P(nose).z < P(j.head).z + 0.07) capsule(ctx, P(nose), P(nose), 0.018, 0.018, BODY.skin);
  });
  part([P(j.racket.center), q.handR], () => drawRacket(ctx, P, j, BODY.racket));
  parts.sort((a, b) => b.z - a.z).forEach(p => p.draw());

  // Huesos encima, como los marca un análisis de video
  ctx.globalAlpha = 0.9;
  for (const [a, b] of BONES) {
    const bad = !ok && hot.includes(a) && hot.includes(b);
    ctx.beginPath(); ctx.moveTo(q[a].x, q[a].y); ctx.lineTo(q[b].x, q[b].y);
    ctx.lineWidth = bad ? 3 : 1.8; ctx.strokeStyle = bad ? BAD : GOOD; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const k of JOINTS) {
    const bad = !ok && hot.includes(k);
    if (bad) { ctx.beginPath(); ctx.arc(q[k].x, q[k].y, 9, 0, 7); ctx.fillStyle = 'rgba(255,107,94,.3)'; ctx.fill(); }
    ctx.beginPath(); ctx.arc(q[k].x, q[k].y, bad ? 4 : 2.6, 0, 7); ctx.fillStyle = bad ? BAD : '#fff'; ctx.fill();
  }

  const ball = ballAt(stroke, frames, t, from);
  if (ball) {
    const b = P(ball);
    ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(3, 0.036 * b.k), 0, 7); ctx.fillStyle = '#e4f83c'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
  }
};
