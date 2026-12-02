// Die Rückprobe gegen einen Glückstreffer: jede im Prüfstand übernommene Fassung tritt im nächsten Leerlauf noch
// einmal gegen ihren Vorgänger an. Hier wird geprüft, dass die Notiz geschrieben, gelesen, ersetzt und gelöscht wird,
// dass der Vorgänger als Variante antritt, dass eine überholte Probe verfällt und dass ein Rückfall die Übernahme
// zurücknimmt. Aufruf: node tools/rueckprobe.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROBE = fs.mkdtempSync(path.join(os.tmpdir(), 'rueckprobe-'));
const WERK = fs.mkdtempSync(path.join(os.tmpdir(), 'rueckprobe-werk-'));
process.env.GOOSE_PRUEFSTAND_DATEN = PROBE;
process.env.GOOSE_WERKSTATT_DATEN = WERK;

const route = await import('../server/pruefstand/rueckprobe.ts');
const werkstatt = await import('../server/werkstatt.ts');

const eintrag = { at: '2026-12-02T10:00:00.000Z', key: 'subrecipes/umsetzer', name: 'umsetzer-grenzfall', von: 2, nach: 3 };

// 1. Ohne Notiz gibt es keine Probe.
assert.equal(route.lies(), null, 'ohne Eintrag keine Probe');

// 2. Geschrieben und gelesen wird derselbe Eintrag samt Vorgängerfassung.
route.merke(eintrag);
const gelesen = route.lies();
assert.equal(gelesen?.key, eintrag.key, 'Schlüssel kommt zurück');
assert.equal(gelesen?.von, 2, 'die Vorgängerfassung ist vermerkt');
assert.equal(gelesen?.nach, 3, 'die übernommene Fassung ist vermerkt');

// 3. Eine neue Übernahme ersetzt die alte: es steht immer nur eine Probe an.
route.merke({ ...eintrag, name: 'zweiter Versuch', von: 3, nach: 4 });
assert.equal(route.lies()?.von, 3, 'die jüngste Übernahme zählt');

// 4. Gelöscht ist gelöscht, und ein zweites Löschen ist kein Fehler.
route.loesche();
assert.equal(route.lies(), null, 'nach dem Löschen keine Probe');
route.loesche();

// 5. Ein kaputter Eintrag hält den Prüfstand nicht auf.
fs.writeFileSync(path.join(PROBE, 'rueckprobe.json'), 'kein json', 'utf8');
assert.equal(route.lies(), null, 'unlesbarer Eintrag wird übergangen');
assert.doesNotThrow(() => route.loesche(), 'Löschen räumt auch Kaputtes weg');

// 6. Mit einem echten Stand in der Werkstatt tritt der Vorgänger an: drei Fassungen, die letzte ist die Übernahme.
const datei = path.join(WERK, 'rezepte', 'subrecipes', 'umsetzer.yaml');
fs.mkdirSync(path.dirname(datei), { recursive: true });
fs.writeFileSync(datei, 'anweisung: alt\n', 'utf8');
const a = werkstatt.schreiben('subrecipes/umsetzer', 'anweisung: zweite\n', { grund: 'Probe 1', ohnePruefung: true });
const b = werkstatt.schreiben('subrecipes/umsetzer', 'anweisung: dritte\n', { grund: 'Probe 2', ohnePruefung: true });
assert.equal(a.nach, 2); assert.equal(b.nach, 3);
route.merke({ at: '2026-12-02T10:00:00.000Z', key: 'subrecipes/umsetzer', name: 'dritte', von: 2, nach: 3 });
const v = route.variant(route.lies());
assert.ok(v, 'der Vorgänger tritt an');
assert.equal(v.slug, 'rueck');
assert.equal(v.herkunft, 'rueckprobe');
assert.match(String(v.dateien['subrecipes/umsetzer.yaml']), /anweisung: zweite/, 'gemessen wird der Vorgänger, nicht der jetzige Stand');

// 7. Wird der Schlüssel weitergeschrieben, verfällt die Probe: sie verglich sonst einen überholten Vorgänger.
werkstatt.schreiben('subrecipes/umsetzer', 'anweisung: vierte\n', { grund: 'Probe 3', ohnePruefung: true });
assert.equal(route.variant(route.lies()), null, 'eine überholte Probe tritt nicht an');

// 8. Ein Rückfall nimmt die Übernahme zurück: der Vorgänger wird wieder die jüngste Fassung, aber als neue Fassung.
route.merke({ at: '2026-12-02T11:00:00.000Z', key: 'subrecipes/umsetzer', name: 'vierte', von: 3, nach: 4 });
const zurueck = route.zuruecknehmen(route.lies(), 'fällt zurück bei Schwer');
assert.equal(zurueck?.ok, true, 'die Rücknahme wird geschrieben');
assert.match(werkstatt.lies('subrecipes/umsetzer') || '', /anweisung: dritte/, 'der Vorgänger steht wieder');

fs.rmSync(PROBE, { recursive: true, force: true });
fs.rmSync(WERK, { recursive: true, force: true });
console.log('Rueckprobe: alle Pruefungen bestanden');
