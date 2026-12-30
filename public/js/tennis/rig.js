// rig.js — esqueleto 3D del tenista: interpola los cuadros clave y resuelve las articulaciones.
// Sin DOM, para poder probarlo con node --test.
//
// Ejes del mundo (metros): x hacia la red, y hacia arriba, z hacia la derecha del jugador.
// Las manos y la dirección de la raqueta se cargan en el marco de los hombros: [adelante, arriba, derecha].
//
// Opcionales (van en el primer cuadro del golpe que los usa):
//   tilt    grados que sube el hombro derecho sobre el izquierdo (saque y smash)
//   gaze    grados que levanta la vista
//   holdAt  a qué distancia de la mano derecha agarra la izquierda cuando hold = 1

export const SIZE = {
  hip: 0.115, shoulder: 0.195, trunk: 0.5, neck: 0.25,
  thigh: 0.44, shin: 0.43, upperArm: 0.3, foreArm: 0.3,
  ankle: 0.075, foot: 0.15, toe: 0.07, racketHead: 0.5, headL: 0.17, headW: 0.13,
};

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return mul(a, 1 / l); };
const rad = (d) => d * Math.PI / 180;
const THROAT = 0.27; // de la mano derecha al corazón de la raqueta

// ----- Interpolación -----
// PCHIP: pasa por todos los cuadros sin pasarse de largo (un pie no se hunde en el piso).
const pchip = (ts, vs, t) => {
  const n = ts.length;
  if (t <= ts[0]) return vs[0];
  if (t >= ts[n - 1]) return vs[n - 1];
  let i = 0;
  while (t > ts[i + 1]) i++;
  const h = (k) => ts[k + 1] - ts[k];
  const d = (k) => (vs[k + 1] - vs[k]) / h(k);
  const slope = (k) => {
    if (k === 0 || k === n - 1) return 0;
    const a = d(k - 1), b = d(k);
    if (a * b <= 0) return 0;
    const w1 = 2 * h(k) + h(k - 1), w2 = h(k) + 2 * h(k - 1);
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const H = h(i), s = (t - ts[i]) / H, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * vs[i] + (s3 - 2 * s2 + s) * H * slope(i)
    + (-2 * s3 + 3 * s2) * vs[i + 1] + (s3 - s2) * H * slope(i + 1);
};

// Cada cuadro puede traer solo lo que cambia: lo que falta se interpola entre los que sí lo tienen.
export const poseAt = (frames, t) => {
  const pose = {};
  for (const key of Object.keys(frames[0])) {
    if (key === 't') continue;
    const ks = frames.filter(f => f[key] !== undefined);
    const ts = ks.map(f => f.t);
    pose[key] = Array.isArray(ks[0][key])
      ? ks[0][key].map((_, i) => pchip(ts, ks.map(f => f[key][i]), t))
      : pchip(ts, ks.map(f => f[key]), t);
  }
  return pose;
};

// Mezcla los cambios de un error sobre los cuadros buenos: { 11.25: { shYaw: 48 } }
export const withError = (frames, patch) => {
  const out = frames.map(f => ({ ...f, ...(patch[f.t] || {}) }));
  for (const k of Object.keys(patch)) {
    if (!out.some(f => f.t === Number(k))) out.push({ t: Number(k), ...patch[k] });
  }
  return out.sort((a, b) => a.t - b.t);
};

// ----- Articulaciones -----
// Dos huesos: dado el origen y la punta, ubica el codo o la rodilla del lado que indica `pole`.
const joint = (a, target, l1, l2, pole) => {
  const v = sub(target, a);
  const max = (l1 + l2) * 0.995;
  const d = Math.min(Math.max(len(v), Math.abs(l1 - l2) + 0.02), max);
  const u = norm(v);
  const end = add(a, mul(u, d));
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = norm(sub(pole, mul(u, dot(pole, u))));
  return { mid: add(add(a, mul(u, along)), mul(side, out)), end };
};

const frameOf = (yaw) => {
  const c = Math.cos(rad(yaw)), s = Math.sin(rad(yaw));
  return { f: [c, 0, s], u: [0, 1, 0], r: [-s, 0, c] };
};
const toWorld = (b, v) => add(add(mul(b.f, v[0]), mul(b.u, v[1])), mul(b.r, v[2]));

const foot = ([x, z, yaw, lift, up]) => {
  const d = frameOf(yaw).f;
  const ball = [x, 0.02 + up, z];
  const p = rad(lift);
  const ankle = add(add(ball, mul(d, -SIZE.foot * Math.cos(p))), [0, SIZE.ankle * Math.cos(p) + SIZE.foot * Math.sin(p), 0]);
  const heel = add(add(ball, mul(d, -(SIZE.foot + 0.05) * Math.cos(p))), [0, 0.01 + (SIZE.foot + 0.05) * Math.sin(p), 0]);
  return { ball, ankle, heel, toe: add(ball, mul(d, SIZE.toe)), dir: d };
};

export const solve = (p) => {
  const S = SIZE;
  const { tilt = 0, gaze = 0, holdAt = THROAT } = p;
  const hipB = frameOf(p.hipYaw), shB = frameOf(p.shYaw);
  const pelvis = p.pelvis;
  const up = norm([p.lean[0], 1, p.lean[1]]);
  const chest = add(pelvis, mul(up, S.trunk));
  const line = add(mul(shB.r, Math.cos(rad(tilt))), [0, Math.sin(rad(tilt)), 0]);
  const j = {
    pelvis, chest,
    hipR: add(pelvis, mul(hipB.r, S.hip)), hipL: add(pelvis, mul(hipB.r, -S.hip)),
    shR: add(chest, mul(line, S.shoulder)), shL: add(chest, mul(line, -S.shoulder)),
  };
  const ahead = frameOf(p.look).f, g = rad(gaze);
  const look = add(mul(ahead, Math.cos(g)), [0, Math.sin(g), 0]);
  j.head = add(add(chest, mul(up, S.neck)), mul(look, 0.03));
  j.face = look;
  j.crown = add(mul(ahead, -Math.sin(g)), [0, Math.cos(g), 0]);

  for (const [side, f] of [['R', p.footR], ['L', p.footL]]) {
    const ft = foot(f);
    const pole = norm(add(add(ft.dir, mul(hipB.f, 0.6)), [0, 0.15, 0]));
    const k = joint(j['hip' + side], ft.ankle, S.thigh, S.shin, pole);
    j['knee' + side] = k.mid; j['ankle' + side] = k.end;
    j['ball' + side] = ft.ball; j['toe' + side] = ft.toe; j['heel' + side] = ft.heel;
  }

  const arm = (side, hand, pole) => {
    const a = joint(j['sh' + side], add(chest, toWorld(shB, hand)), S.upperArm, S.foreArm, toWorld(shB, pole));
    j['elbow' + side] = a.mid; j['hand' + side] = a.end;
  };
  arm('R', p.handR, p.poleR);

  const axis = norm(toWorld(shB, p.racket));
  const face = norm(sub(p.face, mul(axis, dot(p.face, axis))));
  j.racket = { axis, face, wide: cross(axis, face), throat: add(j.handR, mul(axis, THROAT)), center: add(j.handR, mul(axis, S.racketHead)) };

  // `hold` = 1: la otra mano va en la raqueta (en el corazón, o en el mango si lo dice holdAt); 0: va por su cuenta.
  const free = add(chest, toWorld(shB, p.handL));
  const target = add(mul(add(j.handR, mul(axis, holdAt)), p.hold), mul(free, 1 - p.hold));
  const a = joint(j.shL, target, S.upperArm, S.foreArm, toWorld(shB, p.poleL));
  j.elbowL = a.mid; j.handL = a.end;
  return j;
};

// Con `from` = { frames, k } pasa de a poco de un juego de cuadros a otro (k de 0 a 1).
export const skeletonAt = (frames, t, from) => {
  const pose = poseAt(frames, t);
  if (from && from.k < 1) {
    const old = poseAt(from.frames, t), k = from.k;
    for (const key of Object.keys(pose)) {
      pose[key] = Array.isArray(pose[key]) ? pose[key].map((v, i) => old[key][i] * (1 - k) + v * k) : old[key] * (1 - k) + pose[key] * k;
    }
  }
  return solve(pose);
};
