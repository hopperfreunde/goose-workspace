// JSON-Reparatur (Meta-Harness, Aufgabe 5). Der Test hält fest, was gerettet werden darf (Codezaun, Vor- und
// Nachtext, nachgestellte Kommas) und was ausdrücklich nicht (abgeschnittenes JSON, leere Antwort). Besonders
// wichtig ist Review Focus 3: Klammern und Anführungszeichen INNERHALB von Zeichenketten dürfen die Reparatur
// nicht zerlegen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leseJsonRobust } from '../laeufer/gates/jsonReparatur.ts';

test('sauberes JSON wird unverändert gelesen', () => {
  const r = leseJsonRobust('{"a": 1, "b": [1, 2]}');
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.wert, { a: 1, b: [1, 2] });
    assert.equal(r.repariert, false);
  }
});

test('Codezaun wird entfernt', () => {
  const r = leseJsonRobust('```json\n{"a": 1}\n```');
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.wert, { a: 1 });
    assert.equal(r.repariert, true);
  }
});

test('Codezaun ohne Sprachangabe wird ebenfalls entfernt', () => {
  const r = leseJsonRobust('```\n{"a": 2}\n```');
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.wert, { a: 2 });
});

test('einleitender Satz und nachfolgender Text fallen weg', () => {
  const r = leseJsonRobust('Hier ist das Ergebnis: {"a": 3, "b": "x"} Das war es.');
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.wert, { a: 3, b: 'x' });
    assert.equal(r.repariert, true);
  }
});

test('auch ein Array mit Vor- und Nachtext wird gelesen', () => {
  const r = leseJsonRobust('Ergebnis:\n[1, 2, 3]\nEnde.');
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.wert, [1, 2, 3]);
});

test('nachgestelltes Komma im Objekt und im Array wird entfernt', () => {
  const r = leseJsonRobust('{"a": 1, "b": [1, 2,],}');
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.wert, { a: 1, b: [1, 2] });
    assert.equal(r.repariert, true);
  }
});

test('Review Focus 3: Klammern und Anführungszeichen in Zeichenketten bleiben heil', () => {
  const gueltig = '{"a": "klammer } und \\" anführungszeichen"}';
  const erwartet = JSON.parse(gueltig);
  for (const text of ['```json\n' + gueltig + '\n```', 'Ergebnis: ' + gueltig + ' Ende']) {
    const r = leseJsonRobust(text);
    assert.equal(r.ok, true, 'Text: ' + text);
    if (r.ok) assert.deepEqual(r.wert, erwartet, 'Text: ' + text);
  }
});

test('abgeschnittenes JSON ergibt einen Grund statt eines Werts', () => {
  const r = leseJsonRobust('{"a": 1,');
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.grund.length > 0);
});

test('leere Zeichenkette ergibt einen Grund', () => {
  const r = leseJsonRobust('');
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.grund.length > 0);
});

test('Text ohne jede JSON-Struktur ergibt einen Grund', () => {
  const r = leseJsonRobust('Ich habe nichts geändert.');
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.grund.length > 0);
});

test('BOM am Anfang stört nicht', () => {
  const r = leseJsonRobust('\uFEFF{"a": 5}');
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.wert, { a: 5 });
});
