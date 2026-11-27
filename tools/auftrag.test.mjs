// Prüft Fahrplan S2: frischer Auftrag im Direktlauf mit Slice Block, Nachbesserungsauftrag ohne Stapeln, Laufnotizen
// am Vorhaben und das Entfernen reiner Prüfpakete aus Planerentwürfen. Aufruf: node tools/auftrag.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as auftrag from '../server/auftrag.ts';
import * as plan from '../server/plan.ts';
import * as planregeln from '../server/planregeln.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auftrag-test-'));
const jetzt = new Date().toISOString();
const basis = { art: 'feature', status: 'offen', bereich: '', abhaengig: [], angeheftet: false, schwere: null, zu: null, chat: null, erstellt: jetzt, geaendert: jetzt, umgesetzt: null, fertig: null, schaetzung: null };
const pl = {
  version: 1, next: 4, order: ['v-2', 'v-3'], pakete: [], nextPaket: 1,
  items: [
    { ...basis, id: 'v-1', titel: 'Export', eltern: null, teil: null, gruppe: true, slices: true },
    { ...basis, id: 'v-2', titel: 'Export als CSV', eltern: 'v-1', teil: 1, gruppe: false, status: 'bearbeitung', slice: { happy: 'Knopf Export liefert eine CSV Datei', schichten: { daten: false, logik: true, ui: true }, nogos: ['kein Excel Format'] } },
    { ...basis, id: 'v-3', titel: 'Export als PDF', eltern: 'v-1', teil: 2, gruppe: false },
  ],
};
fs.mkdirSync(path.join(dir, 'plan', 'vorhaben'), { recursive: true });
fs.writeFileSync(path.join(dir, 'plan', 'vorhaben.json'), JSON.stringify(pl));
fs.writeFileSync(path.join(dir, 'plan', 'vorhaben', 'v-2.md'), '# Export als CSV\n\n## Abnahmekriterien\n- CSV enthält alle Zeilen\n');
const d = { arbeitsordner: path.join(dir + '.wt', 'v-2'), schutz: 'Schutzhinweis' };
const lies = (f) => fs.readFileSync(f, 'utf8');

// Kriterium 1: Direktlauf enthält Happy Path, No Gos und den Hinweis auf spätere Slices, dazu die Beschreibung
const f = auftrag.erneuern(dir, 'v-2', 'direkt', { start: true, direkt: d });
assert.equal(f, path.join(dir, 'plan', 'lauf', 'v-2-direkt.md'));
let t = lies(f);
assert.match(t, /Slice 1 von 2/);
assert.match(t, /Happy Path.*Knopf Export liefert eine CSV Datei/);
assert.match(t, /kein Excel Format/);
assert.match(t, /Spätere Scheiben.*Nr\. 3 Export als PDF/);
assert.match(t, /## Beschreibung[\s\S]*CSV enthält alle Zeilen/);
assert.match(t, /Arbeitsordner: /);
assert.doesNotMatch(t, /Nachbesserungsauftrag/);
assert.doesNotMatch(t, /SIGNAL=/, 'Direktlauf meldet über JSON, nicht über SIGNAL');

// Kriterium 2: zwei Prüferrückmeldungen nacheinander, im Auftrag steht nur die jüngste, genau einmal
auftrag.erneuern(dir, 'v-2', 'direkt', { notiz: { art: 'pruefer', text: 'ALT: Kopfzeile fehlt' }, direkt: d });
auftrag.erneuern(dir, 'v-2', 'direkt', { notiz: { art: 'chris', text: 'Bitte Semikolon als Trenner' }, direkt: d });
auftrag.erneuern(dir, 'v-2', 'direkt', { notiz: { art: 'pruefer', text: 'NEU: Umlaute kaputt' }, direkt: d });
auftrag.erneuern(dir, 'v-2', 'direkt', { direkt: d }); // neuer Durchgang ohne neue Notiz
t = lies(f);
assert.equal(t.split('## Nachbesserungsauftrag').length - 1, 1, 'Block genau einmal');
assert.equal(t.split('NEU: Umlaute kaputt').length - 1, 1, 'jüngste Rückmeldung genau einmal');
assert.doesNotMatch(t, /ALT: Kopfzeile fehlt/, 'ältere Rückmeldung nicht angehängt');
assert.match(t, /Bitte Semikolon als Trenner/);
assert.equal(t.split('Happy Path').length - 1, 1, 'Datei wird neu geschrieben, nicht fortgeschrieben');

// Kriterium 3 (Datenseite): Laufnotizen stehen am Vorhaben und überstehen Laden und Speichern
const it = plan.loadPlan(dir).items.find((x) => x.id === 'v-2');
assert.deepEqual(it.laufnotizen.map((n) => n.art), ['start', 'pruefer', 'chris', 'pruefer']);
const v = plan.view(plan.loadPlan(dir)).items.find((x) => x.id === 'v-2');
assert.equal(v.laufnotizen.length, 4, 'Ansicht liefert die Laufnotizen an die Oberfläche');
// Neuer Lauf: alte Notizen gelten nicht mehr für den Auftrag
auftrag.erneuern(dir, 'v-2', 'direkt', { start: true, direkt: d });
assert.doesNotMatch(lies(f), /Nachbesserungsauftrag/);
// Ablauf schreibt plan/lauf/v-2.md ohne Beschreibung, mit Verweis
const fa = auftrag.erneuern(dir, 'v-2', 'ablauf', { notiz: { art: 'antwort', text: 'Ja, mit Kopfzeile' } });
assert.match(lies(fa), /plan\/vorhaben\/v-2\.md/);
assert.match(lies(fa), /Antworten von Chris auf Rückfragen:\nJa, mit Kopfzeile/);

// Kriterium 4: reine Prüfpakete fallen weg, Abhängigkeiten bleiben schlüssig
const entwurf = { pakete: [
  { id: 'P01', ziel: 'Route /api/export ergänzen', abhaengig_von: [] },
  { id: 'P02', ziel: 'Knopf Export in der Oberfläche anlegen', abhaengig_von: ['P01'] },
  { id: 'P03', ziel: 'Tests für den CSV Export schreiben', abhaengig_von: ['P02'] },
  { id: 'P04', ziel: 'Pruefung des gesamten Vorhabens v-2: alle Abnahmekriterien einzeln bestaetigen', abhaengig_von: ['P02', 'P03'] },
  { id: 'P05', ziel: 'Dokumentation nachziehen', abhaengig_von: ['P04'] },
] };
const ef = path.join(dir, 'plan', 'entwurf.json'); fs.writeFileSync(ef, JSON.stringify(entwurf));
const r = planregeln.bereinigeDatei(ef);
assert.deepEqual(r.entfernt.map((p) => p.id), ['P04']);
const neu = JSON.parse(lies(ef));
assert.deepEqual(neu.pakete.map((p) => p.id), ['P01', 'P02', 'P03', 'P05']);
assert.deepEqual(neu.pakete.find((p) => p.id === 'P05').abhaengig_von.sort(), ['P02', 'P03']);
for (const z of ['Abschließende Prüfung aller Kriterien', 'Verifikation im Browser', 'Testlauf und Abnahme', 'P07: Review des Codes']) assert.ok(planregeln.istReinesPruefpaket({ id: 'X', ziel: z }), z);
for (const z of ['Prüfung der Eingabe ergänzen', 'Tests schreiben für den Export', 'Validierung im Formular implementieren']) assert.ok(!planregeln.istReinesPruefpaket({ id: 'X', ziel: z }), z);
// Nur Prüfpakete: Entwurf wird abgewiesen und bleibt unverändert
fs.writeFileSync(ef, JSON.stringify({ pakete: [{ id: 'P01', ziel: 'Prüfen, ob alles läuft' }] }));
assert.ok(planregeln.bereinigeDatei(ef).fehler.length > 0);

// Kein appendFileSync mehr auf Auftragsdateien
const main = lies(new URL('../server/main.ts', import.meta.url));
assert.doesNotMatch(main, /appendFileSync\([^)]*(task|-direkt|lauf', c\.itemId \+ '\.md)/);

fs.rmSync(dir, { recursive: true, force: true });
console.log('auftrag.test: alle Prüfungen bestanden');
