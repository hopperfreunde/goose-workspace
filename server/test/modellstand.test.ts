// Modellstand (Aufgabe 2, Meta-Harness).
// Zweck: Zwei Messungen dürfen nur verglichen werden, wenn dieselben Modelle gearbeitet haben. Sonst schreibt
// ein stärkeres Modell den Erfolg des Rezepts gut, und eine Rezeptänderung wird ohne Grund übernommen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { modellstand, vergleichbar, nurGleicherModellstand } from '../laeufer/gates/modellstand.ts';

test('Modelle werden sortiert, doppelt nur einmal, mit Rolle davor', () => {
  assert.equal(modellstand('rolle-umsetzer', ['b', 'a', 'a']), 'rolle-umsetzer:a+b');
});

test('ohne Modellangabe gilt unbekannt', () => {
  assert.equal(modellstand('rolle-umsetzer', []), 'rolle-umsetzer:unbekannt');
});

test('leere Modellnamen zählen nicht', () => {
  assert.equal(modellstand('rolle-pruefer', ['', '  ', 'gpt-x']), 'rolle-pruefer:gpt-x');
});

test('vergleichbar nur bei gleicher, bekannter Angabe', () => {
  assert.equal(vergleichbar('x:a', 'x:a'), true);
  assert.equal(vergleichbar('x:a', 'x:a+b'), false);
  assert.equal(vergleichbar(undefined, undefined), false);
  assert.equal(vergleichbar('x:unbekannt', 'x:unbekannt'), false);
  assert.equal(vergleichbar(undefined, 'x:a'), false);
});

test('nur Versuche mit demselben Modellstand bleiben übrig', () => {
  const versuche = [{ modellstand: 'x:a' }, { modellstand: 'x:a+b' }, {}];
  assert.deepEqual(nurGleicherModellstand(versuche, 'x:a'), [{ modellstand: 'x:a' }]);
});
