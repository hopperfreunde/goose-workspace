// Bausteinwechsel: Der Hüter darf eine zitierte Stelle ersetzen, statt die ganze Anweisung neu zu schreiben.
// Geprüft wird, dass nur die zitierte Stelle sich ändert, dass eine fehlende oder mehrdeutige Stelle abgelehnt wird,
// dass die Grenzen (Länge, Anzahl) greifen und dass eine dadurch gestrichene Schutzregel auffällt.
// Aufruf: node tools/baustein.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.GOOSE_WERKSTATT_DATEN = fs.mkdtempSync(path.join(os.tmpdir(), 'baustein-werk-'));
const b = await import('../server/pruefstand/baustein.ts');
const werkstatt = await import('../server/werkstatt.ts');

const ANW = [
  'Du bist ein fokussierter Entwickler fuer genau ein Paket.',
  '',
  'Arbeitsordner: {{ worktree }}',
  '',
  'VORGEHEN',
  '1. Fuehre im Arbeitsordner A show {{ paket_id }} aus.',
  '2. Arbeite ausschliesslich im Arbeitsordner {{ worktree }}.',
  '3. Pruefe am Ende mit einem Selbsttest.',
  '4. Melde BLOCKIERT, wenn eine Datei fehlt.',
  'Commit, Merge und Push uebernimmt die Anwendung, fuehre sie nicht aus.',
].join('\n');

// 1. Eine Stelle ersetzen: alles andere bleibt Zeichen für Zeichen stehen, auch Platzhalter und Regeln.
const e1 = b.ersetze(ANW, [{ alt: '2. Arbeite ausschliesslich im Arbeitsordner {{ worktree }}.', neu: '2. Arbeite ausschliesslich im Arbeitsordner {{ worktree }} und nur an den gelisteten Dateien.' }]);
assert.equal(e1.ok, true, 'die eindeutige Stelle wird ersetzt');
assert.match(e1.text, /nur an den gelisteten Dateien/);
assert.equal(b.ersetze(ANW, [{ alt: '3. Pruefe am Ende mit einem Selbsttest.', neu: '3. Pruefe am Ende mit einem Selbsttest.' }]).ok, false, 'ohne Unterschied keine Ersetzung');
assert.deepEqual(e1.stellen.length, 1);

// 2. Mehrere Stellen in einem Zug, und die Zählung bleibt richtig.
const e2 = b.ersetze(ANW, [
  { alt: '3. Pruefe am Ende mit einem Selbsttest.', neu: '3. Pruefe am Ende mit einem Selbsttest gegen die Abnahmekriterien des Pakets.' },
  { alt: '4. Melde BLOCKIERT, wenn eine Datei fehlt.', neu: '4. Melde BLOCKIERT, wenn eine Datei oder ein Pfad fehlt.' },
]);
assert.equal(e2.ok, true);
assert.match(e2.text, /Abnahmekriterien/);
assert.match(e2.text, /oder ein Pfad fehlt/);
assert.equal(e2.stellen.length, 2);

// 3. Eine Stelle, die es nicht gibt, wird nicht geraten.
const e3 = b.ersetze(ANW, [{ alt: 'osteuropaeische Waehrung umrechnen', neu: 'irgendwas anderes hier' }]);
assert.equal(e3.ok, false);
assert.match(e3.grund, /kommt im Rezept nicht vor/);

// 4. Eine mehrdeutige Stelle wird abgelehnt, statt die erste zu nehmen.
const doppelt = ANW + '\nArbeite ausschliesslich im Arbeitsordner {{ worktree }}.\n';
const e4 = b.ersetze(doppelt, [{ alt: 'Arbeite ausschliesslich im Arbeitsordner {{ worktree }}.', neu: 'Arbeite nur im Arbeitsordner {{ worktree }}.' }]);
assert.equal(e4.ok, false);
assert.match(e4.grund, /mehrdeutig/);

// 5. Grenzen: zu kurz, zu lang, zu viele Stellen.
assert.equal(b.ersetze(ANW, [{ alt: 'VORGEHEN', neu: 'ABLAUF' }]).ok, false, 'zu kurzes Zitat');
assert.equal(b.ersetze(ANW, [{ alt: 'VORGEHEN', neu: 'x'.repeat(4000) }]).ok, false, 'zu langer neuer Wortlaut');
assert.equal(b.ersetze(ANW, Array.from({ length: 5 }, (_, i) => ({ alt: 'Zeile ' + i + ' im Rezept', neu: 'neu ' + i }))).ok, false, 'zu viele Stellen');

// 6. Über die Werkstattprüfung: ein Bausteinwechsel, der den Selbsttest streicht, fällt auf – der Wortlaut der
//    übrigen Regeln bleibt ja stehen, deshalb kann nur die Schutzprüfung das verhindern.
const ohneTest = b.ersetze(ANW, [{ alt: '3. Pruefe am Ende mit einem Selbsttest.', neu: '3. Melde fertig, sobald der Code geschrieben ist.' }]);
assert.equal(ohneTest.ok, true, 'der Baustein selbst ist zulässig');
const datei = 'version: "1.0.0"\ninstructions: |\n' + ANW.split('\n').map((z) => '  ' + z).join('\n') + '\n';
const neu = werkstatt.setzeAnweisung(datei, ohneTest.text);
const p = werkstatt.pruefenText(datei, neu);
assert.equal(p.ok, false, 'die gestrichene Schutzregel wird erkannt');
assert.match(p.grund, /Selbsttest/i);

// 7. Derselbe Bausteinwechsel, aber ohne Verlust einer Regel, geht durch.
const gut = b.ersetze(ANW, [{ alt: '1. Fuehre im Arbeitsordner A show {{ paket_id }} aus.', neu: '1. Fuehre im Arbeitsordner A show {{ paket_id }} aus und notiere ziel, dateien und akzeptanz.' }]);
assert.equal(gut.ok, true);
const p2 = werkstatt.pruefenText(datei, werkstatt.setzeAnweisung(datei, gut.text));
assert.equal(p2.ok, true, 'eine Regeländerung ohne Verlust geht durch: ' + (p2.grund || ''));

console.log('Bausteinwechsel: alle Prüfungen bestanden.');
