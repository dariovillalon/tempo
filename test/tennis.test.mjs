// Que las figuras sigan siendo cuerpos posibles y que cada error muestre lo que dice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skeletonAt, withError, sub, len, SIZE } from '../public/js/tennis/rig.js';
import { drive } from '../public/js/tennis/drive.js';

const sets = [['bien', drive.frames], ...drive.phases.map(p => [p.id, withError(drive.frames, p.patch)])];
const phase = (id) => drive.phases.find(p => p.id === id);
const at = (id, t) => skeletonAt(id ? withError(drive.frames, phase(id).patch) : drive.frames, t);
const deg = (a) => Math.atan2(-(a.shR[0] - a.shL[0]), a.shR[2] - a.shL[2]) * 180 / Math.PI;

test('huesos con largo constante, nada bajo el piso y sin saltos', () => {
  for (const [name, frames] of sets) {
    let prev = null;
    for (let t = 0; t <= drive.duration; t += 0.05) {
      const j = skeletonAt(frames, t);
      for (const [a, b, l] of [['shR', 'elbowR', SIZE.upperArm], ['elbowR', 'handR', SIZE.foreArm], ['elbowL', 'handL', SIZE.foreArm], ['hipR', 'kneeR', SIZE.thigh], ['kneeL', 'ankleL', SIZE.shin]]) {
        assert.ok(Math.abs(len(sub(j[a], j[b])) - l) < 1e-6, `${name} ${t.toFixed(2)} ${a}-${b}`);
      }
      for (const k of ['ballR', 'ballL', 'heelR', 'heelL']) assert.ok(j[k][1] >= 0, `${name} ${t.toFixed(2)} ${k} bajo el piso`);
      for (const k of ['R', 'L']) assert.ok(len(sub(j['ankle' + k], j['hip' + k])) < 0.87, `${name} ${t.toFixed(2)} pierna ${k} no llega`);
      if (prev) for (const k of ['handR', 'handL', 'elbowR', 'elbowL', 'kneeR', 'kneeL']) assert.ok(len(sub(j[k], prev[k])) < 0.16, `${name} ${t.toFixed(2)} salto en ${k}`);
      prev = j;
    }
  }
});

test('cada error se nota en su fase', () => {
  const c = drive.contact;
  assert.ok(at(null, c).racket.center[0] > at(null, c).hipL[0] + 0.3, 'bien: impacto adelante de la cadera');
  assert.ok(at('impacto', c).racket.center[0] < at('impacto', c).hipL[0] + 0.05, 'impacto atrasado');
  assert.ok(at(null, c).racket.center[1] > at(null, c).pelvis[1] && at(null, c).racket.center[1] < at(null, c).chest[1], 'altura entre cintura y hombros');
  assert.ok(deg(at(null, 4)) > 80 && deg(at('giro', 4)) < 30, 'giro de hombros');
  assert.ok(at('espera', 0).pelvis[1] - at(null, 0).pelvis[1] > 0.08, 'espera parado');
  assert.ok(at(null, 7.2).handR[2] > at('carga', 7.2).handR[2] + 0.4, 'armado largo: la mano pasa la espalda');
  assert.ok(at(null, 5.6).racket.center[1] - at('caida', 5.6).racket.center[1] > 0.8, 'raqueta baja al ir para atrás');
  assert.ok(at('final', 13.8).handR[0] > at(null, 13.8).handR[0] + 0.15, 'golpe cortado');
});

test('las fases cubren el golpe sin huecos y cada una tiene fuente y clase', () => {
  drive.phases.forEach((p, i) => {
    assert.equal(p.from, i ? drive.phases[i - 1].to : 0);
    assert.ok(p.key >= p.from && p.key <= p.to);
    assert.ok(p.sources.length && p.sources.every(s => drive.sources[s]));
    assert.ok(p.clase.end > p.clase.start);
  });
  assert.equal(drive.phases.at(-1).to, drive.duration);
});
