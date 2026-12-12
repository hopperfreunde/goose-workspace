// Rückblickende Fehleranalyse (Meta-Harness, Aufgabe 9). Der Test bildet den Beispieldatensatz aus dem Auftrag nach:
// sechs Fehlschläge, davon zwei mit dem Text «CRLF», einer «429», einer «Stillewächter» und zwei ohne mechanisches
// Muster. Erwartet werden vier mechanische Fehler (66,7 Prozent). Außerdem: null Fehlschläge ergeben «keine
// Fehlschläge» ohne Division durch null, und ein Modellstand mit weniger als acht Fehlschlägen wird als
// «zu wenig Daten (n)» gekennzeichnet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { auswerten, MECHANISCHE_MUSTER } from '../scripts/fehlerklassen.ts';

const f = (nr: number, text: string, extra: Record<string, unknown> = {}) => ({
  at: `2026-12-12T10:0${nr}:00.000Z`,
  lauf: `lauf-${nr}`,
  stand: 'rolle-umsetzer:a',
  ok: false,
  text,
  ...extra,
});

test('sechs Fehlschläge ergeben vier mechanische (66,7 Prozent)', () => {
  const a = auswerten([
    f(0, 'Zeilenende CRLF verhindert die Ersetzung'),
    f(1, 'Ersetzung traf nicht, Datei ist CRLF'),
    f(2, 'HTTP 429 zu viele Anfragen'),
    f(3, 'Stillewächter hat abgebrochen'),
    f(4, 'Prüfbefehl exit 1, Logik falsch'),
    f(5, 'Erwartung 3, bekommen 4'),
  ]);
  assert.equal(a.fehlschlaege, 6);
  assert.equal(a.mechanisch, 4);
  assert.equal(a.anteilMechanisch, 66.7);
  assert.equal(a.infra, 1, 'die 429 ist Infrastruktur');
  assert.equal(a.unklar, 1, 'der Stillewächter ist unklar');
  assert.equal(a.modell, 4);
  assert.equal(a.mechanische.length, 4, 'je mechanischem Fehler eine Zeile');
  assert.ok(a.mechanische.some((m) => m.muster === '429'));
  assert.ok(a.mechanische.some((m) => m.muster === 'Stillewächter'));
  assert.equal(a.mechanische.filter((m) => m.muster === 'CRLF').length, 2);
});

test('null Fehlschläge ergeben keine Quote und keine Division durch null', () => {
  const a = auswerten([{ at: '2026-12-12T10:00:00.000Z', lauf: 'a', stand: 'unbekannt', ok: true, text: '' }]);
  assert.equal(a.fehlschlaege, 0);
  assert.equal(a.anteilMechanisch, null);
  assert.match(a.hinweis, /keine Fehlschläge/);
});

test('unter acht Fehlschlägen je Modellstand gilt «zu wenig Daten»', () => {
  const sechs = auswerten(Array.from({ length: 6 }, (_, i) => f(i, 'CRLF')));
  assert.equal(sechs.gruppen[0].zuWenig, true);
  assert.equal(sechs.gruppen[0].hinweis, 'zu wenig Daten (6)');

  const neun = auswerten(Array.from({ length: 9 }, (_, i) => ({ ...f(i, 'CRLF'), lauf: `l-${i}` })));
  assert.equal(neun.gruppen[0].zuWenig, false);
  assert.equal(neun.gruppen[0].hinweis, undefined);
});

test('Läufe und Fehlschläge werden je Modellstand gezählt, ohne Stand als «unbekannt»', () => {
  const a = auswerten([
    { at: '2026-12-12T10:00:00.000Z', lauf: 'r1', stand: 'rolle-umsetzer:a', ok: true, text: '' },
    { at: '2026-12-12T10:01:00.000Z', lauf: 'r1', stand: 'rolle-umsetzer:a', ok: false, text: 'CRLF' },
    { at: '2026-12-12T10:02:00.000Z', lauf: 'r2', stand: '', ok: false, text: 'Timeout' },
  ]);
  const aStand = a.gruppen.find((g) => g.stand === 'rolle-umsetzer:a');
  const unbekannt = a.gruppen.find((g) => g.stand === 'unbekannt');
  assert.equal(aStand?.laeufe, 1, 'zwei Ergebnisse desselben Laufs sind ein Lauf');
  assert.equal(aStand?.fehlschlaege, 1);
  assert.equal(unbekannt?.fehlschlaege, 1);
});

test('je Modellstand zählen nur die jüngsten zwanzig Fehlschläge', () => {
  const viele = Array.from({ length: 25 }, (_, i) => ({
    at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    lauf: `l-${i}`,
    stand: 'rolle-umsetzer:a',
    ok: false,
    text: 'CRLF',
  }));
  const a = auswerten(viele);
  assert.equal(a.gruppen[0].fehlschlaege, 20);
  assert.equal(a.mechanische.length, 20);
});

test('die Musterliste entspricht Abschnitt 3 des Auftrags', () => {
  assert.deepEqual(MECHANISCHE_MUSTER, ['CRLF', 'BOM', 'ENOENT', 'JSON', 'Schleife', 'Stillewächter', '429', 'Timeout']);
});
