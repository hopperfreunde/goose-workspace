// Register schreiben und lesen: Anlegen, Ändern mit Prüfung, Ausführer nur einmal, Ordnung, Eingang, Wellen.
// Reine Dateiarbeit in einem Wegwerfordner, kein Server, kein Modellaufruf.
// Aufruf: node --experimental-strip-types tools/register.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const reg = await import('../server/register.ts');
const abl = await import('../server/registerablage.ts');
const ein = await import('../server/einordnung.ts');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'register-'));
fs.mkdirSync(path.join(folder, 'plan'), { recursive: true });

// 1. Anlegen: eine neue Idee landet im Zustand «idee» mit Rang hinter den vorhandenen.
const a = abl.anlegen(folder, { titel: 'Erste Idee', text: 'Text', thema: 'Welt', gewicht: 'spaeter', gewichtGrund: 'weil' });
assert.equal(a.zustand, 'idee');
assert.equal(a.thema, 'Welt');
assert.equal(a.ausfuehrer, null);
const b = abl.anlegen(folder, { titel: 'Zweite Idee', thema: 'Welt' });
assert.ok((b.rang ?? 0) > (a.rang ?? 0), 'neue Einträge kommen hinten an');

// 2. Ändern: Zustand wechseln setzt einen neuen Rang; unbekannte Werte werden abgelehnt.
const geaendert = abl.aendern(folder, a.id, { zustand: 'geplant' });
assert.equal(geaendert.zustand, 'geplant');
assert.throws(() => abl.aendern(folder, a.id, { zustand: 'fertig' }), /Diesen Zustand gibt es nicht/);
assert.throws(() => abl.aendern(folder, a.id, { gewicht: 'dringend' }), /Dieses Gewicht gibt es nicht/);
const titelGeaendert = abl.aendern(folder, a.id, { titel: 'Erste Idee, klarer' });
assert.equal(titelGeaendert.titel, 'Erste Idee, klarer');
assert.equal(abl.aendern(folder, 'gibt-es-nicht', { titel: 'x' }), null);

// Ein Aufruf darf keine fremden Felder in die Datei schreiben.
abl.aendern(folder, a.id, { quatsch: 'rein', id: 'uebernommen' });
const roh = JSON.parse(fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8'));
const gespeichert = roh.eintraege.find((x) => x.id === a.id);
assert.equal(gespeichert.quatsch, undefined, 'fremde Felder fallen weg');
assert.equal(gespeichert.id, a.id);

// 3. Ausführer: die erste Vergabe gilt, die zweite wird abgelehnt; wechseln geht nur nach Lösen.
const r1 = abl.reserviere(folder, b.id, { art: 'vorhaben', id: 'v-7' });
assert.equal(r1.fehler, null);
assert.equal(r1.eintrag.zustand, 'geplant', 'mit Ausführer rückt der Eintrag vor');
const r2 = abl.reserviere(folder, b.id, { art: 'chat', id: 'c-1' });
assert.match(r2.fehler, /bereits/);
const r3 = abl.reserviere(folder, b.id, { art: 'vorhaben', id: 'v-7' });
assert.equal(r3.fehler, null, 'derselbe Ausführer noch einmal ist in Ordnung');

// 4. Ordnung: nur Einträge im Zustand «geplant» werden sortiert.
abl.aendern(folder, a.id, { zustand: 'geplant' });
abl.reihenfolge(folder, [a.id, b.id]);
const liste = reg.clean(JSON.parse(fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8')));
const sortiert = reg.sortiert(liste.eintraege).map((e) => e.id);
assert.equal(sortiert[0], a.id, 'die gezogene Reihenfolge schlägt das Gewicht');

// 5. Eingang: ablegen, lesen, zuordnen, ignorieren.
const e1 = abl.eingangAdd(folder, 'Irgendwas Kurzes');
assert.equal(abl.eingangLesen(folder).length, 1);
const zu = abl.eingangZuordnen(folder, e1.id, 'Welt');
assert.equal(zu.thema, 'Welt');
assert.equal(abl.eingangLesen(folder).length, 0, 'zugeordnet ist nicht mehr im Eingang');
const e2 = abl.eingangAdd(folder, 'Noch etwas');
assert.equal(abl.eingangWeg(folder, e2.id), true);
assert.equal(abl.eingangWeg(folder, e2.id), false);

// 6. Löschen.
const vorher = reg.clean(JSON.parse(fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8'))).eintraege.length;
assert.equal(abl.loeschen(folder, a.id), true);
assert.equal(abl.loeschen(folder, a.id), false);
assert.equal(reg.clean(JSON.parse(fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8'))).eintraege.length, vorher - 1);

// 7. Wellen aus dem Titel und Deutung der Eingabe.
assert.equal(reg.welle({ titel: 'Welle 8: Wegfindung' }), '8');
assert.equal(reg.welle({ titel: 'Nebenauftrag Dichte' }), '');
assert.deepEqual(reg.wellen({ version: 1, eintraege: [{ titel: 'Welle 9: x' }, { titel: 'Welle 7: y' }, { titel: 'ohne' }] }), ['7', '9']);

assert.equal(ein.deuten('Was ist mit Welle 8?').art, 'frage');
assert.equal(ein.deuten('Bitte baue das Dach fertig').art, 'auftrag');
assert.equal(ein.deuten('Die Figur könnte im Regen frieren').art, 'idee');
assert.equal(ein.deuten('kurz').sicher, false, 'zu kurze Sätze gehen in den Eingang');
assert.equal(ein.themewahl('Feuer und Wärme am Ofen', ['Wärme und Feuer', 'Welt']), 'Wärme und Feuer');

// 8. Einordnung aus einer Modellantwort: fremdes Thema fällt auf die Weiche zurück.
const o = ein.einordnung({ thema: 'Welt', gewicht: 'spaeter', grund: 'passt', sicher: true }, ['Welt', 'Kognition']);
assert.deepEqual([o.thema, o.gewicht, o.sicher], ['Welt', 'spaeter', true]);
assert.equal(ein.einordnung({ thema: 'Kochen', gewicht: 'quatsch' }, ['Welt']).thema, 'Allgemein');
assert.equal(ein.einordnung(null, ['Welt']), null);

fs.rmSync(folder, { recursive: true, force: true });
console.log('register: alle Prüfungen bestanden');
