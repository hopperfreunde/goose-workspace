// Prüft, dass der Überwacher die Prüfung anpassen kann, statt abzuschalten oder die Kette liegen zu lassen: Zeitgrenze
// anheben, Befehle ersetzen, Wortlaut eines Kriteriums korrigieren. Ohne Modellaufruf, in einem Temp-Ordner.
// Aufruf: node tools/ueberwacherpruefung.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as U from '../server/laeufer/ueberwacher.ts';
import * as F from '../server/laeufer/ueberwacherfolgen.ts';
import * as plan from '../server/plan.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'ueberwacherpruefung-'));
fs.mkdirSync(path.join(ordner, 'plan', 'lauf'), { recursive: true });
fs.mkdirSync(path.join(ordner, 'plan', 'vorhaben'), { recursive: true });
const schreibePlan = (items) => fs.writeFileSync(path.join(ordner, 'plan', 'vorhaben.json'), JSON.stringify({ version: 1, order: items.map((i) => i.id), items }));
const pruefJson = () => JSON.parse(fs.readFileSync(path.join(ordner, 'plan', 'pruefung.json'), 'utf8'));
fs.writeFileSync(path.join(ordner, 'plan', 'pruefung.json'), JSON.stringify({ kommandos: ['sh bauen.sh', 'for t in tests/*.js; do node "$t" || exit 1; done'], timeoutSec: 600, schutz: ['x/'] }));
schreibePlan([{ id: 'v-5', art: 'feature', titel: 'Test', status: 'bearbeitung', abhaengig: [] }]);
fs.writeFileSync(path.join(ordner, 'plan', 'vorhaben', 'v-5.md'), '## Abnahmekriterien\n\n- K1 [Daten] Alles läuft.\n- K2 [Daten] Alle Prüfskripte laufen nacheinander in unter 100 s.\n');

// 1. feste Regel: Zeitgrenze
const why = 'Maschinelle Prüfung fehlgeschlagen bei «for t in tests/*.js; do ...» (Zeitgrenze von 600 s überschritten)';
assert.equal(U.zeitgrenzeAnheben(ordner, why), 900, 'von 600 s geht es auf die Obergrenze 900 s');
assert.equal(U.zeitgrenzeAnheben(ordner, 'Maschinelle Prüfung fehlgeschlagen bei «x» (Exit 1)'), null, 'ein echter Fehler hebt keine Zeitgrenze an');
fs.writeFileSync(path.join(ordner, 'plan', 'pruefung.json'), JSON.stringify({ kommandos: ['a'], timeoutSec: 240 }));
assert.equal(U.zeitgrenzeAnheben(ordner, why.replace('600', '240')), 360, 'von 240 s auf 360 s, je Schritt mindestens 120 s mehr');
fs.writeFileSync(path.join(ordner, 'plan', 'pruefung.json'), JSON.stringify({ kommandos: ['sh bauen.sh', 'for t in tests/*.js; do node "$t" || exit 1; done'], timeoutSec: 900, schutz: ['x/'] }));
assert.equal(U.zeitgrenzeAnheben(ordner, why.replace('600', '900')), null, 'bei 900 s ist die Grenze erreicht, dann muss der Überwacher die Befehle ändern');

// 2. Urteil mit Änderung der Prüfung
const roh = { art: 'pruefung', ebene: 'pruefer', diagnose: 'Der Sammellauf braucht nacheinander mehr als 600 s, die Skripte einzeln aber nur 90 bis 220 s.', revision: 'Die Skripte parallel starten, der Anspruch bleibt: jedes Skript muss mit Exit 0 enden.',
  pruefung: { kommandos: ['ls tests/*.js | xargs -P 3 -I{} node {}'], timeoutSec: 5000, kriterien: [{ k: 'k2', text: 'K2 [Daten] Alle Prüfskripte laufen parallel in unter 400 s.' }, { k: 'x', text: 'zu kurz' }] } };
const ur = U.deuten(roh, [], false);
assert.equal(ur.art, 'pruefung', 'das Urteil «pruefung» gilt');
assert.equal(ur.pruefung.timeoutSec, 900, 'die Zeitgrenze wird auf 900 s gedeckelt');
assert.deepEqual(ur.pruefung.kriterien.map((k) => k.k), ['K2'], 'ungültige Kriterien fallen weg, die Kennung wird großgeschrieben');
assert.equal(U.deuten({ ...roh, pruefung: {} }, [], false).art, 'nachbessern', 'ohne brauchbare Änderung wird daraus ein Nachbessern');
assert.notEqual(U.deuten({ art: 'abschalten', diagnose: 'Der Prüfer irrt, der Befehl läuft hier nicht.', revision: 'Die Prüfung entfällt, weil es so nicht geht.' }, [], false).art, 'abschalten', 'abschalten gibt es ohne ausdrückliche Einstellung nicht mehr');

// 3. Folge: Prüfung anpassen
const c = { itemId: 'v-5', modus: 'direkt', wait: { kind: 'halt', text: 'x' }, revision: 'alt' };
const post = []; const note = []; const rufe = [];
const haupt = { db: { project: () => ({ folder: ordner }) } };
const d = { haupt, pid: 'p1', c, post: (t) => post.push(t), setNote: (t) => note.push(t), fahre: (w) => rufe.push(w), naechstes: () => rufe.push('naechstes') };
F.pruefungAnpassen(d, ur.pruefung, ur.diagnose);
const j = pruefJson();
assert.deepEqual(j.kommandos, ['ls tests/*.js | xargs -P 3 -I{} node {}'], 'die Befehle sind ersetzt');
assert.equal(j.timeoutSec, 900, 'die Zeitgrenze ist gesetzt');
assert.deepEqual(j.schutz, ['x/'], 'andere Einträge bleiben erhalten');
const doc = fs.readFileSync(path.join(ordner, 'plan', 'vorhaben', 'v-5.md'), 'utf8');
assert.match(doc, /- K2 \[Daten\] Alle Prüfskripte laufen parallel in unter 400 s\./, 'der Wortlaut von K2 ist neu gefasst');
assert.match(doc, /- K1 \[Daten\] Alles läuft\./, 'K1 bleibt unberührt');
assert.equal(c.revision, undefined, 'es läuft keine Nachbesserung des Auftrags');
assert.equal(c.needRun, false, 'im Direktlauf wird nicht neu gebaut');
assert.equal(c.pruefungAngepasst, 1, 'die Anpassung wird gezählt');
assert.equal(c.prueferAus, undefined, 'der Prüfer bleibt an');
assert.deepEqual(rufe, ['Fehler nach der Anpassung der Prüfung'], 'danach wird neu geprüft');
const talk = (plan.loadPlan(ordner).items[0].schaetzung?.diskussion || []).map((x) => x.text).join('\n');
assert.match(talk, /Prüfung angepasst, nicht übergangen/, 'am Vorhaben steht die Änderung');
assert.match(talk, /Alt: .*Neu: /, 'mit altem und neuem Stand');
console.log('Überwacher Prüfung anpassen: alle Prüfungen bestanden.');
