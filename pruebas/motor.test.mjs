import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../motor.js';
import { leerActa, leerEquipo } from '../scripts/fmp.mjs';
import { crearNombres } from '../scripts/nombres.mjs';

test('los nombres pierden los apellidos y no se repiten', () => {
  const n = crearNombres([
    { nombre: 'Ana ', ap1: 'Uno', ap2: 'Dos' }, { nombre: 'ANA', ap1: 'Urraca', ap2: 'Tres' }, { nombre: 'Luz', ap1: 'Ñu', ap2: 'Mar' }]);
  assert.deepEqual(n.claves, ['Ana U.D.', 'Ana U.T.', 'Luz Ñ.']);
  assert.equal(n.buscar('ana  urraca tres'), 'Ana U.T.');
  assert.equal(n.buscar('Pepe Cedido Garcia'), 'Pepe C. *');
});

test('el acta sale bien aunque la FMP deje celdas sin cerrar', () => {
  const html = `Fecha: 30/11/2026 <table><thead><tr><th>Turno 1º</th></tr></thead><tbody>
    <tr><td>A B C (260 Ptos.) <td class="x">7<td>6</td><td><b>D E F</b> (180 Ptos.)</td></tr>
    <tr><td>G H I (0 Ptos.)</td><td>4</td><td>6</td><td><b>J K L</b> (20 Ptos.)</td></tr>
    <tr><td>260 Ptos.</td><td></td><td></td><td>200 Ptos.</td></tr></tbody></table>`;
  const a = leerActa(html);
  assert.equal(a.fecha, '2026-11-30');
  assert.deepEqual(a.parejas[0].sets, [[7, 6], [4, 6]]);
  assert.equal(a.parejas[0].gana, 1);
  assert.deepEqual(a.parejas[0].local[0], { nombre: 'A B C', puntos: 260 });
  assert.equal(leerEquipo('<p>vacío</p>').jugadores.length, 0);
});

test('ganar con el peor suma más y perder con el mejor resta más', () => {
  assert.equal(m.puntosRanking(true, 0), 20);
  assert.equal(m.puntosRanking(true, 1), 10);
  assert.equal(m.puntosRanking(false, 0), -5);
  assert.equal(m.puntosRanking(false, 1), -15);
});

test('la alineación usa a diez jugadores distintos, ordenados por puntos y sin las bajas', () => {
  const jugadores = Array.from({ length: 13 }, (_, i) => ({ clave: `J${i}`, puntos: i * 20 }));
  const p = { jornada: 1, local: 'a', visita: 'b', marcador: null };
  const liga = { equipos: { a: { jugadores }, b: { jugadores } }, partidos: [p] };
  const niveles = m.ajustarNiveles(liga);
  const r = m.proponer(liga, niveles, 'a', p, { fuera: ['J12', 'J0'] });
  const js = r.flatMap(x => x.pareja);
  assert.equal(new Set(js).size, 10);
  assert.ok(!js.includes('J12') && !js.includes('J0'));
  assert.ok(r.every((x, i) => !i || r[i - 1].puntos >= x.puntos));
  assert.equal(m.proponer(liga, niveles, 'a', p, { fuera: jugadores.slice(0, 4).map(j => j.clave) }), null);
});

test('probabilidad de ganar la eliminatoria', () => {
  assert.ok(Math.abs(m.probVictoria([.5, .5, .5, .5, .5]) - .5) < 1e-9);
  assert.equal(m.probVictoria([1, 1, 1, 0, 0]), 1);
});
