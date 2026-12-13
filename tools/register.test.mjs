// Prüft die reinen Regeln des Registers und die Textauslese: Erstbefüllung aus der Vorhabenliste,
// Reihenfolge der Gruppen, Aufräumen fehlerhafter Eingaben und das Finden einer Stelle in einer Datei.
// Kein Server, keine Datei: node --test tools/register.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as reg from '../server/register.ts';
import * as txt from '../server/registertext.ts';

const item = (o) => ({ id: 'v-1', titel: 'Fundament', status: 'offen', bereich: 'Kern', ...o });

test('Erstbefüllung: je Vorhaben ein Eintrag, Sammelköpfe fallen weg', () => {
  const r = reg.ausPlan([
    item({ id: 'v-1' }),
    item({ id: 'v-2', titel: 'Verbund', gruppe: true }),
    item({ id: 'v-3', titel: 'Wegfindung', status: 'umgesetzt' }),
    item({ id: 'v-4', titel: 'Alter Plan', status: 'verworfen' }),
  ], null);
  assert.deepEqual(r.eintraege.map((e) => e.id), ['v-1', 'v-3']);
  const v3 = r.eintraege.find((e) => e.id === 'v-3');
  assert.equal(v3.zustand, 'wartet');
  assert.deepEqual(v3.ausfuehrer, { art: 'vorhaben', id: 'v-3' });
  assert.equal(v3.vorhaben, 'v-3');
  // Verweise statt kopierter Texte: der Eintrag hat keinerlei eigene Beschreibung
  assert.equal(v3.text, '');
});

test('Erstbefüllung: Starteinträge kommen dazu, doppelte Kennungen nicht', () => {
  const start = { eintraege: [
    { id: 'x-1', titel: 'Ziel des Projekts', text: 'Ein Satz', zustand: 'abgenommen', bereich: 'Kern', schritte: [{ id: 's1', titel: 'Etappe H2', quelle: { datei: 'PLAN.md', ueberschrift: 'Etappen', marke: 'H2' } }] },
    { id: 'v-1', titel: 'Doppelt', zustand: 'idee' },
  ] };
  const r = reg.ausPlan([item({ id: 'v-1' })], start);
  assert.deepEqual(r.eintraege.map((e) => e.id), ['v-1', 'x-1']);
  assert.equal(r.eintraege[1].schritte[0].quelle.marke, 'H2');
});

test('Gruppen und Reihenfolge: wartet, läuft, als Nächstes, Rest eingeklappt', () => {
  const r = { version: 1, eintraege: [
    { id: 'a', bereich: 'X', thema: 'X', titel: 'A', text: '', zustand: 'abgenommen', gewicht: 'ueberholt', gewichtGrund: '', ausfuehrer: null, vorhaben: null, schritte: [], erstellt: 'x', geaendert: 'x' },
    { id: 'b', bereich: 'X', thema: 'X', titel: 'B', text: '', zustand: 'geplant', gewicht: 'spaeter', gewichtGrund: '', ausfuehrer: null, vorhaben: null, schritte: [], erstellt: 'x', geaendert: 'x' },
    { id: 'c', bereich: 'X', thema: 'X', titel: 'C', text: '', zustand: 'inArbeit', gewicht: 'jetzt', gewichtGrund: '', ausfuehrer: null, vorhaben: null, schritte: [], erstellt: 'x', geaendert: 'x' },
    { id: 'd', bereich: 'X', thema: 'X', titel: 'D', text: '', zustand: 'wartet', gewicht: 'spaeter', gewichtGrund: '', ausfuehrer: null, vorhaben: null, schritte: [], erstellt: 'x', geaendert: 'x' },
  ] };
  const g = reg.gruppen(r);
  assert.deepEqual(reg.sortiert(g.wartet).map((e) => e.id), ['d']);
  assert.deepEqual(reg.sortiert(g.laeuft).map((e) => e.id), ['c']);
  assert.deepEqual(reg.sortiert(g.naechstes).map((e) => e.id), ['b']);
  assert.deepEqual(reg.sortiert(g.eingeklappt).map((e) => e.id), ['a']);
  assert.equal(reg.pruefen(r), null);
});

test('Aufräumen: unbekannte Zustände werden zur Idee, falsche Verweise fallen auf', () => {
  const r = reg.clean({ eintraege: [
    { id: 'a', titel: 'A', zustand: 'quatsch', vorhaben: 'v-7' },
    { id: 'b', titel: 'B', zustand: 'wartet', vorhaben: 'sieben' },
    { id: 'a', titel: 'A doppelt' },
    { titel: 'ohne Kennung' },
  ] });
  // Doppelte Kennungen fallen weg, Einträge ohne Kennung bekommen eine eigene
  assert.equal(r.eintraege.length, 3);
  assert.deepEqual(r.eintraege.slice(0, 2).map((e) => e.id), ['a', 'b']);
  assert.match(r.eintraege[2].id, /^e-/);
  // Unbekannter Zustand wird zur Idee, nicht zur laufenden Arbeit
  assert.equal(r.eintraege[0].zustand, 'idee');
  assert.match(String(reg.pruefen(r)), /sieben/);
});

test('Textauslese: Abschnitt unter Überschrift, Absatz an der Marke', () => {
  const doc = ['# Plan', '', '## Etappen', '', 'H1 Fundament', '', 'H2 Wegfindung', 'Der Weg entsteht.', '', 'H2b Nebenweg', 'Anderer Text.', '', '## Anhang', 'H2 taucht hier nicht auf.'].join('\n');
  const teil = txt.abschnitt(doc, 'Etappen');
  assert.match(teil, /H1 Fundament/);
  assert.doesNotMatch(teil, /Anhang/);
  assert.equal(txt.absatz(teil, 'H2'), 'H2 Wegfindung\nDer Weg entsteht.');
  // «H2» darf nicht auf «H2b» passen
  assert.match(txt.absatz(teil, 'H2b'), /Anderer Text/);
  assert.equal(txt.ueberschriftVon(doc, 'H2b'), 'Etappen');
  assert.equal(txt.abschnitt(doc, 'Gibt es nicht'), '');
});

test('Kapitel: jede Überschrift zweiter Stufe mit ihrem Text', () => {
  const ks = txt.kapitel(['# Titel', '## Eins', 'a', '### Fein', 'b', '## Zwei', 'c'].join('\n'));
  assert.deepEqual(ks.map((k) => k.titel), ['Eins', 'Zwei']);
  assert.match(ks[0].text, /### Fein/);
  assert.equal(ks[1].text, 'c');
});
