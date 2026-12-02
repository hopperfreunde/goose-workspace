// Der Merker für unentschiedene Entwürfe. Aufruf: node tools/offen.test.mjs
// Der wichtigste Punkt: Ein Entwurf, der über mehrere Leerläufe gemessen wird, verliert seine Messreihe nicht. Genau
// daran ist die Evolution bis zum 2. Dezember gescheitert – in jedem Lauf kam ein neuer Name für dieselbe Idee, und
// jeder begann bei null Messungen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as offen from '../server/pruefstand/offen.ts';

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'offen-daten-'));
process.env.GOOSE_PRUEFSTAND_DATEN = daten;

const entwurf = (name) => ({ name, grund: 'weil', dateien: { 'subrecipes/umsetzer.yaml': 'x: 1\n' } });
const messung = (id, ok) => ({ variante: 'x', slug: 'v1', ok, punkte: ok ? 100 : 0, dauer: 1, versuche: 1, pakete: 1, aufgaben: [{ id, name: id, ok, punkte: ok ? 100 : 0, dauer: 1, versuche: 1, pakete: 1 }] });

// K1: Nichts gemerkt heisst nichts gemerkt
assert.equal(offen.lies('profile/standard'), null);
assert.equal(offen.lies('anderer'), null);

// K2: Merken und wieder lesen funktioniert, samt Rezeptstand («basis»)
const e1 = [entwurf('planer-json'), entwurf('umsetzer-rundung')];
offen.merke('profile/standard', e1, 1, 'rezept A');
const g1 = offen.lies('profile/standard');
assert.equal(g1.entwuerfe.length, 2);
assert.equal(g1.male, 1);
assert.equal(g1.basis, offen.basis('rezept A'), 'der Rezeptstand wird festgehalten');

// K3: Ein Abbruch wirft die schon gemessenen Durchgänge nicht weg
offen.merke('profile/standard', e1, 2, 'rezept A');
const k3 = offen.lies('profile/standard');
assert.equal(k3.male, 2, 'der Zähler für Anläufe steigt');
assert.equal(k3.basis, offen.basis('rezept A'));

// K4: Ein entschiedener Lauf bleibt unentschieden liegen und nimmt seine Messreihe mit
offen.fortsetzen('profile/standard', e1, { ist: [messung('einfach', true)], 'planer-json': [messung('schwer', false)] }, 'rezept A');
const g4 = offen.lies('profile/standard');
assert.equal(g4.entwuerfe.length, 2, 'beide Entwürfe bleiben gemerkt');
assert.equal(g4.male, 0, 'nach einem vollständigen Lauf beginnt der Zähler neu');
assert.equal(g4.messungen['ist'].length, 1);
assert.equal(g4.messungen['planer-json'][0].aufgaben[0].ok, false, 'die Messung selbst bleibt erhalten');

// K5: Ändert sich die jetzige Fassung, sind die alten Reihen wertlos und werden verworfen
offen.merke('profile/standard', e1, 1, 'rezept B');
const g5 = offen.lies('profile/standard');
assert.equal(g5.basis, offen.basis('rezept B'));
assert.equal(g5.messungen, undefined, 'Messreihen gegen eine überholte Fassung zählen nicht');

// K6: Vergessen räumt auf
offen.vergiss();
assert.equal(offen.lies('profile/standard'), null);

// K7: Der Fingerabdruck ist stabil und unterscheidet Texte
assert.equal(offen.basis('gleich'), offen.basis('gleich'));
assert.notEqual(offen.basis('gleich'), offen.basis('anders'));

// K8: Ein leerer Satz wird nicht gemerkt, sondern räumt auf
offen.merke('profile/standard', e1, 0, 'rezept A');
offen.merke('profile/standard', [], 0, 'rezept A');
assert.equal(offen.lies('profile/standard'), null);

// K9: Ein Abbruch nimmt die in diesem Lauf schon gemessenen Stufen mit – ein Lauf, der später abbricht, ist nicht
// verloren, sondern hat einen Durchgang mehr.
offen.merke('profile/standard', e1, 0, 'rezept A');
offen.merke('profile/standard', e1, 1, 'rezept A', { ist: [messung('einfach', true)], 'planer-json': [messung('einfach', true)] });
const g9 = offen.lies('profile/standard');
assert.equal(g9.messungen['ist'].length, 1);
assert.equal(g9.messungen['planer-json'].length, 1);
assert.equal(g9.male, 1);

// K10: Die Kennung des angefangenen Laufs wird mitgeschrieben, damit der nächste Leerlauf denselben Lauf fortsetzt
// und seine schon fertigen Messungen weiter mit den neuen gepaart werden (server/pruefstand/fortsetzung.ts).
offen.vergiss();
offen.merke('profile/standard', e1, 1, 'rezept A', undefined, 'L-2026');
assert.equal(offen.lies('profile/standard').lauf, 'L-2026');
offen.fortsetzen('profile/standard', e1, { ist: [messung('einfach', true)] }, 'rezept A', 'L-2026');
assert.equal(offen.lies('profile/standard').lauf, 'L-2026', 'ein unentschiedener Lauf bleibt derselbe Lauf');
// Ändert sich die Fassung, darf die alte Kennung nicht weiterlaufen.
offen.merke('profile/standard', e1, 1, 'rezept B', undefined, 'L-neu');
assert.equal(offen.lies('profile/standard').lauf, 'L-neu');

fs.rmSync(daten, { recursive: true, force: true });
console.log('offen: alle Prüfungen bestanden');
