// Abschlussgate (Meta-Harness, Aufgabe 6). Der Test prüft, dass nur Dateien in Sätzen mit Änderungsverb gegen den
// Diff gehalten werden. Review Focus 4: blosse Beispiele, Pfade in verneinten Sätzen und Pfade, die ausdrücklich
// «nicht geändert» wurden, dürfen keine Korrektur auslösen. Das Gate korrigiert höchstens, es bricht nie ab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { behaupteteDateien, pruefeAbschluss } from '../laeufer/gates/abschluss.ts';

test('behauptete Dateien stehen nur in Sätzen mit Änderungsverb', () => {
  const text = 'Ich habe `web/src/App.tsx` angepasst und `server/main.ts` geändert.';
  assert.deepEqual(behaupteteDateien(text), ['web/src/App.tsx', 'server/main.ts']);
});

test('ein Beispiel ohne Änderungsverb ist keine Behauptung', () => {
  assert.deepEqual(behaupteteDateien('Beispiel: `docs/x.md`'), []);
});

test('ein verneinter Satz behauptet keine Änderung', () => {
  assert.deepEqual(behaupteteDateien('`server/main.ts` wurde nicht geändert.'), []);
});

test('fehlende Datei wird benannt und korrigiert', () => {
  const bericht = 'Ich habe `web/src/App.tsx` angepasst und `server/main.ts` geändert.';
  const r = pruefeAbschluss(bericht, ['web/src/App.tsx']);
  assert.deepEqual(r.fehlend, ['server/main.ts']);
  assert.ok(r.korrektur && r.korrektur.includes('server/main.ts'), 'Korrektur nennt die fehlende Datei');
  assert.match(r.korrektur || '', /berichtigen|ändern/i);
});

test('stimmen Bericht und Diff überein, gibt es keine Korrektur', () => {
  const bericht = 'Ich habe `web/src/App.tsx` angepasst und `server/main.ts` geändert.';
  const r = pruefeAbschluss(bericht, ['web/src/App.tsx', './server/main.ts']);
  assert.deepEqual(r.fehlend, []);
  assert.equal(r.korrektur, null);
});

test('Review Focus 4: verneinter Satz und blosses Beispiel lösen nichts aus', () => {
  const bericht =
    '`server/main.ts` wurde nicht geändert.\n' +
    'Beispiel: `docs/x.md`\n' +
    'Die Datei `web/src/App.tsx` habe ich aktualisiert.';
  const r = pruefeAbschluss(bericht, ['web/src/App.tsx']);
  assert.deepEqual(r.fehlend, []);
  assert.equal(r.korrektur, null);
});

test('Backslash-Pfade entsprechen Slash-Pfaden', () => {
  const r = pruefeAbschluss('Ich habe web\\src\\App.tsx geändert.', ['web/src/App.tsx']);
  assert.deepEqual(r.fehlend, []);
  assert.equal(r.korrektur, null);
});

test('ein behaupteter Pfad darf das Ende eines Diff-Pfads sein', () => {
  const r = pruefeAbschluss('Die Datei server/main.ts wurde geändert.', ['projekt/server/main.ts']);
  assert.deepEqual(r.fehlend, []);
});

test('doppelt genannte Datei erscheint nur einmal', () => {
  const bericht = '`a/b.ts` geändert. Dann habe ich `a/b.ts` noch einmal angepasst.';
  const r = pruefeAbschluss(bericht, []);
  assert.deepEqual(r.fehlend, ['a/b.ts']);
});

test('englische Verben und Pfade werden ebenfalls erkannt', () => {
  const r = pruefeAbschluss('I updated web/src/App.tsx and created docs/notes.md.', ['web/src/App.tsx']);
  assert.deepEqual(r.fehlend, ['docs/notes.md']);
  assert.ok(r.korrektur && r.korrektur.includes('docs/notes.md'));
});

test('ein Bericht ohne Behauptungen ergibt keine Korrektur', () => {
  const r = pruefeAbschluss('Ich habe nichts geändert, weil der Auftrag unklar war.', []);
  assert.deepEqual(r.fehlend, []);
  assert.equal(r.korrektur, null);
});
