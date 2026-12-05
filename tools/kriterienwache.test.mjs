// Die Wache für Abnahmekriterien: Sätze, die nur ein Programmierer beantworten kann, gehen zurück an den Einschätzer.
// Aufruf: node tools/kriterienwache.test.mjs
import assert from 'node:assert/strict';
import * as W from '../server/kriterienwache.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as pk from '../server/pruefkarte.ts';
import * as plan from '../server/plan.ts';
import * as auftrag from '../server/auftrag.ts';
import { serverQuelle } from './serverquelle.mjs';

// K1: Technik wird erkannt: Route, JSON, Datei, Datenbank und die alten Marken
for (const [satz, wort] of [
  ['Die Route GET /api/notizen liefert die Liste', 'API'],
  ['Der Endpunkt antwortet mit JSON', 'JSON'],
  ['Die Datenbank speichert den Eintrag dauerhaft', 'Datenbank'],
  ['Ein Unit-Test prüft die Funktion', 'Unit-Test'],
]) {
  const m = W.pruefeSatz('K1', satz);
  assert.ok(m, 'erkannt: ' + satz); assert.equal(m.art, 'Technik', satz); assert.equal(m.wort, wort, satz);
}
const marke = W.pruefeSatz('K2', '[Server] Die Liste kommt an');
assert.ok(marke); assert.equal(marke.art, 'Marke'); assert.equal(marke.wort, '[Server]');

// K2: Ein Nutzersatz bleibt gültig, auch wenn ein Fachwort darin vorkommt
for (const gut of [
  'Du tippst deinen Namen ins Feld und siehst ihn danach oben in der Liste',
  'Du öffnest die Notizen und findest die zuletzt gespeicherte Notiz oben',
  'Nach dem Neuladen steht der Eintrag weiterhin in der Liste',
  'Du klickst auf «Speichern», die Liste zeigt den neuen Eintrag',
]) assert.equal(W.pruefeSatz('K1', gut), null, 'gültig: ' + gut);
// ohne sichtbares Geschehen macht ein Fachwort das Kriterium technisch
const fach = W.pruefeSatz('K3', 'Die Funktion speichert den Eintrag dauerhaft');
assert.ok(fach); assert.equal(fach.art, 'Fachwort'); assert.equal(fach.wort, 'Funktion');

// K3: Die Wache liest genau den Abschnitt «Abnahmekriterien» und nimmt je Satz nur den stärksten Verstoß
const doc = '## Ziel\nx\n\n## Abnahmekriterien\n- K1 Die Route liefert die Liste\n- K2 Du siehst die Liste nach dem Neuladen\n- K3 Der Endpunkt antwortet mit JSON\n\n## Sondierung\n- Route GET /api/notizen, Tabelle notizen';
const ms = W.maengelVon(doc);
assert.deepEqual(ms.map((m) => m.k), ['K1', 'K3'], 'nur die Kriterien, Sondierung bleibt unangetastet');
assert.deepEqual(W.maengel([{ titel: 'Notizen', beschreibung: doc }]).map((m) => m.titel), ['Notizen', 'Notizen'], 'der Titel reist für die Meldung mit');
assert.deepEqual(W.maengelVon('## Abnahmekriterien\n- K1 Du klickst «Neu» und tippst einen Titel'), [], 'ein sauberes Kriterium ergibt nichts');

// K4: Die Nachfrage nennt die betroffenen Punkte und verlangt dasselbe JSON zurück
const z = W.zusatz(W.maengel([{ titel: 'Notizen', beschreibung: doc }]));
assert.match(z, /KORREKTUR DER WACHE/);
assert.match(z, /K1/); assert.match(z, /K3/); assert.match(z, /Sondierung/);
assert.match(z, /Antworte erneut mit dem vollständigen JSON/);
assert.doesNotMatch(z, /K2/, 'gültige Punkte werden nicht angemeckert');

// K5: Der Einschätzungsweg ruft die Wache wirklich auf, sie ist kein totes Modul
const quelle = serverQuelle();
assert.match(quelle, /kriterienwache\.maengel\(/, 'die Wache prüft die Entwürfe');
assert.match(quelle, /kriterienwache\.zusatz\(/, 'die Wache stellt die Nachfrage');
assert.match(quelle, /Wache: /, 'der zweite Durchgang wird protokolliert');

// K6: Ein sichtbares Kriterium gilt nicht als «Maschine»-geprüft: Test grün heißt noch nicht Bildschirm grün
assert.equal(pk.wirksam('Du klickst «Start» und siehst den Punkt in der Liste', 'maschine'), 'diff');
assert.equal(pk.wirksam('Die Route liefert die Liste', 'maschine'), 'maschine');
assert.equal(pk.wirksam('Du siehst den Dialog', 'browser'), 'browser');
const zaehlung = pk.zaehlen({ urteil: 'PASS', mitPruefer: true, kriterien: [{ k: 'K1', text: 'Du klickst «Start» und siehst den Punkt', erfuellt: true, beleg: 'maschine' }] }, new Set());
assert.equal(zaehlung.gruen, 0, 'ein Test am sichtbaren Kriterium zählt nicht grün'); assert.equal(zaehlung.gelb, 1, 'er zählt als Hinweis');

// K7: Ein Verbund trägt sein Leitziel; der Auftrag an den Umsetzer nennt es und die ganze Leiter, bauen darf er nur seine Scheibe
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wache-'));
const pl = plan.loadPlan(tmp);
plan.acceptDrafts(tmp, pl, [
  { art: 'feature', titel: 'Notiz anlegen', bereich: 'Notizen', gruppe: 'Notizen', teil: 1, gruppeKurz: 'Notizen festhalten und wiederfinden', leitziel: 'Du hältst Notizen auf dem Tablet fest und findest sie nach dem Neuladen wieder.', beschreibung: '## Abnahmekriterien\n- K1 Du tippst eine Notiz und siehst sie in der Liste', schaetzung: { machbarkeit: 'ja' }, abhaengig: [], abhaengigNeu: [] },
  { art: 'feature', titel: 'Notiz löschen', bereich: 'Notizen', gruppe: 'Notizen', teil: 2, gruppeKurz: 'Notizen festhalten und wiederfinden', leitziel: 'Du hältst Notizen auf dem Tablet fest und findest sie nach dem Neuladen wieder.', beschreibung: '## Abnahmekriterien\n- K1 Du wischst eine Notiz weg und siehst sie danach nicht mehr', schaetzung: { machbarkeit: 'ja' }, abhaengig: [], abhaengigNeu: [] },
]);
const kopf = pl.items.find((i) => i.gruppe);
assert.ok(kopf && kopf.leitziel, 'der Sammelkopf trägt das Leitziel');
const erste = pl.items.find((i) => i.eltern === kopf.id && i.teil === 1);
const planText = auftrag.sliceBlock(erste, pl);
assert.match(planText, /Leitziel des Verbunds/);
assert.match(planText, /Du hältst Notizen auf dem Tablet fest/, 'das gemeinsame Ziel steht im Auftrag');
assert.match(planText, /Alle Scheiben dieses Verbunds in Reihenfolge[\s\S]*2\. Notiz löschen/, 'die späteren Scheiben sind sichtbar');
assert.match(planText, /Du baust ausschließlich Slice 1/, 'gebaut wird nur die eigene Scheibe');
console.log('kriterienwache: alle Prüfungen bestanden');
