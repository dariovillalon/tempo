// Que las figuras sigan siendo cuerpos posibles y que cada error muestre lo que dice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skeletonAt, withError, add, mul, sub, len, SIZE } from '../public/js/tennis/rig.js';
import { ballAt, viewsOf } from '../public/js/tennis/figure.js';
import { drive } from '../public/js/tennis/drive.js';
import { reves1 } from '../public/js/tennis/reves1.js';
import { reves2 } from '../public/js/tennis/reves2.js';
import { saque } from '../public/js/tennis/saque.js';
import { smash } from '../public/js/tennis/smash.js';
import { volea } from '../public/js/tennis/volea.js';
import { nextStop, phaseIn, slowOf, timingOf, toFigure } from '../public/js/tennis/timing.js';
import { JOINTS, drawLimb, pointAt } from '../public/js/tennis/overlay.js';

const STROKES = [drive, reves1, reves2, saque, smash, volea];
const BODY = ['head', 'shR', 'shL', 'elbowR', 'elbowL', 'handR', 'handL', 'hipR', 'hipL', 'kneeR', 'kneeL', 'ankleR', 'ankleL'];
const sets = (s) => [['bien', s.frames], ...s.phases.map(p => [p.id, withError(s.frames, p.patch)])];
const poser = (s) => (id, t) => skeletonAt(id ? withError(s.frames, s.phases.find(p => p.id === id).patch) : s.frames, t);
// Hacia dónde apunta el pecho: 0 = la red, positivo = la derecha del jugador
const deg = (a) => Math.atan2(-(a.shR[0] - a.shL[0]), a.shR[2] - a.shL[2]) * 180 / Math.PI;
const tip = (j) => add(j.handR, mul(j.racket.axis, SIZE.racketHead + SIZE.headL));

for (const s of STROKES) {
  test(`${s.name}: huesos con largo constante, nada bajo el piso y sin saltos`, () => {
    for (const [name, frames] of sets(s)) {
      let prev = null;
      for (let t = s.start; t <= s.end + 1e-9; t += 0.05) {
        const j = skeletonAt(frames, t), where = `${name} ${t.toFixed(2)}`;
        for (const [a, b, l] of [['shR', 'elbowR', SIZE.upperArm], ['elbowR', 'handR', SIZE.foreArm], ['elbowL', 'handL', SIZE.foreArm], ['hipR', 'kneeR', SIZE.thigh], ['kneeL', 'ankleL', SIZE.shin]]) {
          assert.ok(Math.abs(len(sub(j[a], j[b])) - l) < 1e-6, `${where} ${a}-${b}`);
        }
        for (const k of ['ballR', 'ballL', 'heelR', 'heelL']) assert.ok(j[k][1] >= 0, `${where} ${k} bajo el piso`);
        assert.ok(tip(j)[1] > 0, `${where} raqueta bajo el piso`);
        for (const k of ['R', 'L']) assert.ok(len(sub(j['ankle' + k], j['hip' + k])) < 0.87, `${where} pierna ${k} no llega`);
        if (prev) for (const k of ['handR', 'handL', 'elbowR', 'elbowL', 'kneeR', 'kneeL']) assert.ok(len(sub(j[k], prev[k])) < 0.16, `${where} salto en ${k}`);
        prev = j;
      }
    }
  });

  test(`${s.name}: las fases cubren el golpe sin huecos y cada una tiene fuente y clase`, () => {
    s.phases.forEach((p, i) => {
      assert.equal(p.from, i ? s.phases[i - 1].to : s.start, p.id);
      assert.ok(p.key >= p.from && p.key <= p.to, `${p.id}: cuadro fuera de la fase`);
      assert.ok(p.sources.length && p.sources.every(k => s.sources[k]), `${p.id}: fuente que no existe`);
      for (const c of [p.clase, p.errorVideo].filter(Boolean)) assert.ok(c.id && c.end > c.start, `${p.id}: tramo de clase`);
      assert.ok(viewsOf(s)[p.view || s.view || 'costado'], `${p.id}: ángulo que no existe`);
      const loose = Object.keys(p.patch).filter(t => Number(t) < s.start || Number(t) > s.end);
      assert.deepEqual(loose, [], `${p.id}: cuadros fuera del golpe`);
      // Una clave que no está en el primer cuadro no se interpola: el parche no haría nada
      const lost = Object.values(p.patch).flatMap(Object.keys).filter(k => !(k in s.frames[0]));
      assert.deepEqual(lost, [], `${p.id}: claves que no se usan`);
    });
    assert.equal(s.phases.at(-1).to, s.end);
    const used = new Set(s.phases.flatMap(p => p.sources));
    assert.deepEqual(Object.keys(s.sources).filter(k => !used.has(k)), [], 'fuentes sin usar');
  });

  test(`${s.name}: cada error se ve de un vistazo en el cuadro de su fase`, () => {
    for (const p of s.phases) {
      const good = skeletonAt(s.frames, p.key), bad = skeletonAt(withError(s.frames, p.patch), p.key);
      const moved = Math.max(...BODY.map(k => len(sub(good[k], bad[k]))), len(sub(good.racket.center, bad.racket.center)));
      // Con recorrido largo el error se ve en la estela, no en el cuadro quieto
      const back = p.trail ? [0, 0.25, 0.5, 0.75, 1].map(f => Math.max(s.start, p.key - p.trail * f)) : [];
      const path = Math.max(0, ...back.map(t => len(sub(skeletonAt(s.frames, t).racket.center, skeletonAt(withError(s.frames, p.patch), t).racket.center))));
      assert.ok(Math.max(moved, path) > 0.2, `${p.id}: apenas se mueve ${Math.max(moved, path).toFixed(2)} m`);
    }
  });

  test(`${s.name}: la pelota llega a las cuerdas en el impacto, sin saltos`, () => {
    for (const [ball, frames] of [[s.ball, s.frames], ...s.phases.filter(p => p.ball).map(p => [p.ball, withError(s.frames, p.patch)])]) {
      const at = (t) => ballAt(s, frames, t, ball);
      assert.ok(len(sub(at(s.contact), skeletonAt(frames, s.contact).racket.center)) < 1e-6);
      assert.ok(len(sub(at(s.contact - 0.01), at(s.contact))) < 0.06);
      if (ball.toss) assert.ok(len(sub(at(ball.toss.t + 0.01), at(ball.toss.t))) < 0.06, 'salta al soltarla');
    }
  });
}

test('drive: cada error muestra lo que dice', () => {
  const at = poser(drive), c = drive.contact;
  assert.ok(at(null, c).racket.center[0] > at(null, c).hipL[0] + 0.3, 'bien: impacto adelante de la cadera');
  assert.ok(at('impacto', c).racket.center[0] < at('impacto', c).hipL[0] + 0.05, 'impacto atrasado');
  assert.ok(at(null, c).racket.center[1] > at(null, c).pelvis[1] && at(null, c).racket.center[1] < at(null, c).chest[1], 'altura entre cintura y hombros');
  assert.ok(deg(at(null, 4)) > 80 && deg(at('giro', 4)) < 30, 'giro de hombros');
  assert.ok(at('espera', 0).pelvis[1] - at(null, 0).pelvis[1] > 0.08, 'espera parado');
  assert.ok(at(null, 7.2).handR[2] > at('carga', 7.2).handR[2] + 0.4, 'armado largo: la mano pasa la espalda');
  assert.ok(at(null, 5.6).racket.center[1] - at('caida', 5.6).racket.center[1] > 0.8, 'raqueta baja al ir para atrás');
  assert.ok(at('final', 13.8).handR[0] > at(null, 13.8).handR[0] + 0.15, 'golpe cortado');
});

test('revés a una mano: cada error muestra lo que dice', () => {
  const at = poser(reves1), c = reves1.contact, good = at(null, c);
  const held = (j) => len(sub(j.handL, j.racket.throat));
  assert.ok(held(at(null, 5)) < 0.02 && held(at('giro', 5)) > 0.5, 'la otra mano suelta la raqueta');
  assert.ok(deg(at(null, 8.3)) < -90 && deg(at('carga', 8.3)) > -70, 'mostrar la espalda');
  assert.ok(at(null, 9.85).racket.center[1] < good.racket.center[1] - 0.05, 'bien: la raqueta cae debajo de la pelota');
  assert.ok(at('caida', 9.85).racket.center[1] > at('caida', c).racket.center[1], 'va directo, sin caer');
  assert.ok(good.racket.center[0] > good.ballR[0] + 0.15, 'bien: impacto adelante del pie de adelante');
  assert.ok(len(sub(good.handR, good.shR)) > 0.55 && len(sub(at('impacto', c).handR, at('impacto', c).shR)) < 0.5, 'brazo estirado contra doblado');
  assert.ok(at(null, 11.9).handR[1] > at(null, 11.9).shR[1], 'bien: la mano termina arriba del hombro');
  assert.ok(at(null, 11.1).ballL[0] < at(null, 11.1).ballR[0] - 0.5 && at('final', 11.1).ballL[0] > at('final', 11.1).ballR[0] - 0.1, 'la pierna pasa a la vez');
});

test('revés a dos manos: las dos manos en el mango y cada error muestra lo que dice', () => {
  const at = poser(reves2), c = reves2.contact, good = at(null, c);
  for (const [name, frames] of sets(reves2)) for (let t = reves2.start; t <= reves2.end; t += 0.1) {
    const j = skeletonAt(frames, t);
    assert.ok(len(sub(j.handL, add(j.handR, mul(j.racket.axis, 0.1)))) < 0.04, `${name} ${t.toFixed(1)}: la izquierda no llega al mango`);
  }
  assert.ok(at('espera', 7.9).pelvis[1] - at(null, 7.9).pelvis[1] > 0.12, 'espera parado');
  assert.ok(tip(at(null, 11.3))[1] > at(null, 11.3).handR[1] + 0.4 && tip(at('giro', 11.3))[1] < at('giro', 11.3).handR[1] - 0.4, 'punta hacia abajo');
  assert.ok(at('carga', 13.4).ballR[2] < at('carga', 13.4).ballL[2] - 0.25 && at(null, 13.4).ballR[2] > at(null, 13.4).ballL[2], 'piernas cruzadas');
  assert.ok(tip(at(null, 14.8))[1] < at(null, 14.8).handR[1] - 0.1 && tip(at('caida', 14.8))[1] > at('caida', 14.8).handR[1], 'la raqueta no cae');
  assert.ok(good.racket.center[0] > at('impacto', c).racket.center[0] + 0.25, 'impacto ahogado');
  assert.ok(at(null, 17).handR[1] > at('final', 17).handR[1] + 0.35, 'termina bajo');
});

test('saque: cada error muestra lo que dice', () => {
  const at = poser(saque), c = saque.contact, ball = (id, t) => { const p = saque.phases.find(x => x.id === id); return ballAt(saque, withError(saque.frames, p?.patch || {}), t, p?.ball); };
  assert.ok(deg(at(null, 10)) > 65 && deg(at('base', 10)) < 20, 'de costado contra de frente');
  assert.ok(ball(null, c)[0] - ball('lanza', c)[0] > 0.3, 'la pelota se va para atrás');
  assert.ok(at(null, 17).handL[1] > at(null, 17).head[1] && at('trofeo', 17).handL[1] < at('trofeo', 17).shL[1] - 0.2, 'brazo que lanza');
  assert.ok(tip(at(null, 18.5))[1] < at(null, 18.5).handR[1] - 0.4 && tip(at('caida', 18.5))[1] > at('caida', 18.5).handR[1] - 0.05, 'bandeja de mozo');
  assert.ok(Math.abs(at('caida', 18.5).racket.face[1]) > 0.95, 'cuerdas al cielo');
  assert.ok(at(null, c).racket.center[1] - at('impacto', c).racket.center[1] > 0.35, 'impacto bajo');
  assert.ok(at(null, c).ballL[1] > 0.05, 'bien: en el aire');
  assert.ok(at(null, 21).ballL[0] > saque.line + 0.1 && at('final', 21).ballL[0] < saque.line, 'entra a la cancha contra frenarse');
  for (const [name, frames] of sets(saque)) for (let t = saque.start; t < 18.7; t += 0.1) {
    const j = skeletonAt(frames, t);
    assert.ok(Math.max(j.toeL?.[0] ?? j.ballL[0], j.ballR[0]) < saque.line, `${name} ${t.toFixed(1)}: pisa la línea antes de pegar`);
  }
});

test('smash: cada error muestra lo que dice', () => {
  const at = poser(smash), c = smash.contact;
  assert.ok(deg(at(null, 18.4)) > 60 && deg(at('giro', 18.4)) < 20, 'de costado contra de frente');
  assert.ok(at(null, c).racket.center[0] - at(null, c).hipR[0] > 0.3 && at('ubica', c).racket.center[0] < at('ubica', c).hipR[0], 'pelota atrás');
  assert.ok(Math.min(...[17, 18, 19, 20].map(t => tip(at('armado', t))[1])) < 0.5 && Math.min(...[17, 18, 19, 20].map(t => tip(at(null, t))[1])) > 1.6, 'armado de abajo hacia atrás');
  assert.ok(tip(at(null, 29.5))[1] < at(null, 29.5).handR[1] - 0.4 && tip(at('caida', 29.5))[1] > at('caida', 29.5).handR[1] + 0.3, 'matamoscas: la raqueta no cae');
  assert.ok(at(null, c).face[1] > 0.5 && at('impacto', c).face[1] < -0.4, 'cabeza abajo');
  assert.ok(at(null, 33.2).chest[2] - at('final', 33.2).chest[2] > 0.3, 'se cae al costado');
});

test('volea: cada error muestra lo que dice', () => {
  const at = poser(volea), c = volea.contact;
  const ahead = (j) => (j.elbowR[0] - j.chest[0]);
  assert.ok(ahead(at(null, 30.8)) > ahead(at('espera', 30.8)) + 0.08, 'codos pegados');
  assert.ok(at(null, 33.2).handR[0] > at(null, 33.2).shR[0] + 0.1 && at('giro', 33.2).handR[0] < at('giro', 33.2).shR[0] - 0.1, 'armado largo');
  assert.ok(at(null, 34.6).ballR[2] - at('paso', 34.6).ballR[2] > 0.3, 'no mueve las piernas');
  assert.ok(tip(at(null, c))[1] > at(null, c).handR[1] && tip(at('impacto', c))[1] < at('impacto', c).handR[1] - 0.3, 'cabeza de la raqueta caída');
  assert.ok(at(null, 36.6).racket.center[2] - at('final', 36.6).racket.center[2] > 0.8, 'manotazo');
});

// ----- Los videos y el reloj de la figura -----
for (const s of STROKES) {
  for (const v of s.videos) {
    test(`${s.name}, ${v.who}: las fases del video van en orden y la figura las sigue`, () => {
      const t = timingOf(s, v);
      assert.match(v.id, /^[\w-]{11}$/);
      assert.ok(v.who && v.name);
      assert.equal(t.phases.length, s.phases.length, 'una marca por fase');
      if (v.marks) assert.ok(v.end, 'con marcas propias hace falta el final');
      assert.deepEqual(Object.keys(v.off || {}).filter(k => !s.phases.some(p => p.id === k)), [], 'nota de una fase que no existe');
      t.phases.forEach((q, i) => {
        assert.ok(q.from <= q.key && q.key < q.to, `${s.phases[i].id}: el cuadro cae fuera de la fase`);
        assert.equal(phaseIn(t, q.key), i);
        assert.ok(Math.abs(toFigure(s, t, q.key) - s.phases[i].key) < 1e-9, `${s.phases[i].id}: la figura muestra otro momento`);
      });
      // En cámara lenta frena una vez en cada fase, y el golpe entero dura lo suficiente para seguirlo
      const stops = [];
      for (let x = t.start, i; (i = nextStop(t, x)) >= 0; x = t.phases[i].key) stops.push(i);
      assert.deepEqual(stops, s.phases.map((_, i) => i));
      const lasts = (t.end - t.start) / slowOf(t);
      assert.ok(lasts >= 25 && lasts <= 40, `en cámara lenta dura ${lasts.toFixed(0)} s`);
      assert.equal(toFigure(s, t, t.start - 1), s.start);
      assert.equal(toFigure(s, t, t.end), s.end);
      assert.equal(toFigure(s, t, t.end + 1), s.end);
      let prev = -Infinity;
      for (let x = t.start; x <= t.end; x += 0.05) { const f = toFigure(s, t, x); assert.ok(f >= prev, 'la figura va para atrás'); prev = f; }
    });
  }
}

// ----- El error en video -----
for (const s of STROKES.filter(x => x.errorClip)) {
  const { errorClip } = s, file = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url));
  const points = JSON.parse(file(errorClip.points));

  test(`${s.name}, el error en video: un renglón por cuadro y las fases en orden`, () => {
    assert.equal(file(errorClip.video).toString('latin1', 4, 8), 'ftyp', 'no es un mp4');
    assert.equal(points.rows.length, points.frames);
    for (const row of points.rows) {
      assert.equal(row.length, JOINTS.length * 2);
      assert.ok(row.every(v => v === null || (v > -0.3 && v < 1.3)), 'punto lejos del jugador');
    }
    assert.equal(points.starts.length, s.phases.length);
    points.keys.forEach((k, i) => assert.ok(k >= points.starts[i] && k < (points.starts[i + 1] ?? points.frames), `${s.phases[i].id}: el cuadro cae en otra fase`));
  });

  test(`${s.name}, el error en video: la parte marcada se ve en el cuadro donde frena`, () => {
    for (const [id, e] of Object.entries(errorClip.phases)) {
      const i = s.phases.findIndex(p => p.id === id);
      assert.ok(i >= 0 && e.error && e.why, id);
      const pts = e.hot.map(n => pointAt(points.rows[points.keys[i]], n));
      assert.ok(pts.every(Boolean), `${id}: falta un punto`);
      // Los tres dicen "codo doblado" o "a media altura": hombro, codo y mano no pueden estar en línea recta hacia arriba
      const [a, b, c] = pts, up = (a[1] - c[1]) / Math.hypot(a[0] - c[0], a[1] - c[1]);
      const bend = Math.abs(Math.atan2(a[1] - b[1], a[0] - b[0]) - Math.atan2(c[1] - b[1], c[0] - b[0])) * 180 / Math.PI;
      assert.ok(Math.min(bend, 360 - bend) < 160 || up < 0.8, `${id}: el brazo está estirado hacia arriba`);
    }
  });
}

test('la parte marcada: une los puntos que se ven y no dibuja si falta', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { o[k] = v; return true; } });
  const row = (o) => JOINTS.flatMap(n => o[n] || [null, null]), limb = ['shR', 'elR', 'wrR'];
  drawLimb(ctx, row({ shR: [0, 0], elR: [0.5, 0.5], wrR: [1, 0] }), limb, 200, 100);
  assert.deepEqual(calls.filter(c => c[0] === 'lineTo').slice(0, 2), [['lineTo', 100, 50], ['lineTo', 200, 0]]);
  calls.length = 0;
  drawLimb(ctx, row({ shR: [0, 0] }), limb, 200, 100);
  assert.deepEqual(calls, [['clearRect', 0, 0, 200, 100]]);
  calls.length = 0;
  drawLimb(ctx, undefined, limb, 200, 100);
  assert.deepEqual(calls, [['clearRect', 0, 0, 200, 100]], 'un cuadro sin puntos no rompe');
});
