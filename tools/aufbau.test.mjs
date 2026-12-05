// Prüft die Aufbau-Wahl ohne Modellaufruf: welche Stufe gilt für welche Vorhabensgröße, wie der Hüter sie stellt,
// und dass der Einzelagent jeden Gleichstand gewinnt. Reine Rechen- und Dateiarbeit, in Sekunden geprüft.
// Aufruf: node tools/aufbau.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as A from '../server/aufbau.ts';
import * as H from '../server/hueter.ts';

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), n));
process.env.GOOSE_PRUEFSTAND_DATEN = tmp('aufbau-pruefstand-');
process.env.GOOSE_WERKSTATT_DATEN = tmp('aufbau-werkstatt-');

// ---------------------------------------------------------------- 1. Größe und Zahlenschreibweise

assert.equal(A.klasseFuerPakete(0), 'klein');
assert.equal(A.klasseFuerPakete(2), 'klein');
assert.equal(A.klasseFuerPakete(3), 'mittel');
assert.equal(A.klasseFuerPakete(4), 'mittel');
assert.equal(A.klasseFuerPakete(5), 'gross');
assert.equal(A.klasseFuerPakete(12), 'gross');

// 0 heißt «automatisch», also «entscheide nach Messung». Alles andere ist eine feste Stufe.
assert.equal(A.ausZahl(0), null, '0 ist automatisch');
assert.equal(A.ausZahl(1), 'solo');
assert.equal(A.ausZahl(2), 'planer');
assert.equal(A.ausZahl(3), 'parallel');
assert.equal(A.ausZahl(4), 'geprueft');
assert.equal(A.ausZahl(9), null, 'unbekannte Zahl fällt auf automatisch zurück');
assert.equal(A.ausZahl('quatsch'), null);

// ---------------------------------------------------------------- 2. Ohne Messung bleibt es beim vollen Bild

assert.equal(A.lies().length, 0);
const leer = A.wahl('gross');
assert.equal(leer.id, 'geprueft', 'ohne Messung wird nichts stillschweigend umgestellt');
assert.equal(leer.gemessen, false);
assert.match(A.satz(), /nicht gemessen/);

// ---------------------------------------------------------------- 3. Erst aufteilen, wenn es messbar besser ist

const zug = (klasse, aufbau, ok, tokens = 100000) => A.messen({
  at: new Date().toISOString(), klasse, aufbau, pakete: klasse === 'gross' ? 5 : 3, ok, dauer: 1000, tokens,
});

// Ein Agent allein besteht zweimal, das volle Bild zweimal: dann gewinnt der Einzelagent, denn er kostet weniger Rollen.
zug('gross', 'solo', true); zug('gross', 'solo', true);
zug('gross', 'geprueft', true); zug('gross', 'geprueft', true);
const gleich = A.wahl('gross');
assert.equal(gleich.id, 'solo', 'der Einzelagent gewinnt jeden Gleichstand');
assert.match(gleich.grund, /Einzelagent/);

// Ein einziger Lauf ist keine Messung: der zweite Aufbau braucht ebenfalls zwei.
assert.equal(A.wahl('mittel').gemessen, false);

// Ein knapper Vorsprung von 20 Punkten entsteht bei zwei Läufen schon durch einen Treffer mehr – das ist Rauschen.
zug('mittel', 'solo', true); zug('mittel', 'solo', true);
zug('mittel', 'geprueft', true); zug('mittel', 'geprueft', false);
assert.equal(A.wahl('mittel').id, 'solo', 'zehn Punkte Vorsprung sind kein Grund zu wechseln');

// Ein klarer Vorsprung dagegen schon: 2 von 2 gegen 0 von 2.
zug('klein', 'solo', false); zug('klein', 'solo', false);
zug('klein', 'geprueft', true); zug('klein', 'geprueft', true);
const klar = A.wahl('klein');
assert.equal(klar.id, 'geprueft', 'ein klarer Vorsprung schlägt den Einzelagenten');
assert.match(klar.grund, /schlägt den Einzelagenten/);

// ---------------------------------------------------------------- 4. Was der Lauf daraus macht

const stelle = A.anweisung('gross', 4);
assert.equal(stelle.aufbau, 'solo');
assert.equal(stelle.gleichzeitig, 1, 'ein Agent allein läuft immer allein');
assert.equal(stelle.pruefer, false, 'ohne Aufteilung gibt es keinen Prüfer je Paket');

const voll = A.anweisung('klein', 4);
assert.equal(voll.aufbau, 'geprueft');
assert.equal(voll.gleichzeitig, 4, 'das volle Bild nimmt die gemessene Zahl gleichzeitiger Umsetzer');
assert.equal(voll.pruefer, true);

// Eine vom Hüter gestellte Stufe gilt, auch gegen die Messung. Sie ist eine Entscheidung, keine Schätzung.
const fest = A.anweisung('gross', 4, undefined, 'parallel');
assert.equal(fest.aufbau, 'parallel');
assert.equal(fest.pruefer, false, 'der Hüter darf den Prüfer ganz weglassen');
assert.equal(fest.gleichzeitig, 4, 'und mehrere Umsetzer zugleich zulassen');
assert.equal(A.wahl('gross', undefined, 'planer').id, 'planer');
assert.match(A.wahl('gross', undefined, 'planer').grund, /gestellt/);

// Ein Hüter-Eingriff von einem Umsetzer lässt nur einen laufen, egal was gemessen wurde.
assert.equal(A.anweisung('gross', 8, undefined, 'planer').gleichzeitig, 1);

// Die Anzeige nennt die gestellte Stufe, nicht die Messung.
assert.match(A.satz(undefined, (k) => (k === 'gross' ? 'parallel' : null)), /5 und mehr Pakete: Planer und mehrere Umsetzer \(vom Hüter gestellt\)/);

// ---------------------------------------------------------------- 5. Der Hüter darf die Stufe stellen

const schraube = H.REGLER.find((r) => r.schluessel === 'aufbau.gross');
assert.ok(schraube, 'der Aufbau ist eine Stellschraube für den Hüter');
assert.equal(schraube.min, 0);
assert.equal(schraube.max, 4);
assert.equal(schraube.ruht, undefined, 'sie steht im Katalog des Hüters, sonst dürfte er sie nie drehen');
assert.deepEqual(schraube.namen, H.AUFBAU_NAMEN);
assert.equal(H.wert('aufbau.gross'), 0, 'Standard ist automatisch');
assert.equal(H.bezeichnung('aufbau.gross', 3), 'Planer, mehrere Umsetzer');
assert.equal(H.bezeichnung('umsetzer.parallel', 3), '3', 'ohne Namen bleibt es bei der Zahl');

const r = H.stellen('aufbau.gross', 3, 'Versuch: Rollen sparen');
assert.equal(r.ok, true);
assert.match(r.text, /Planer, mehrere Umsetzer/);
assert.equal(H.wert('aufbau.gross'), 3);
assert.equal(A.ausZahl(H.wert('aufbau.gross')), 'parallel', 'die Zahl des Hüters ist die Stufe des Laufs');

// Grenzen gelten auch hier: 7 wird auf 4 gekappt, nicht abgelehnt.
H.stellen('aufbau.gross', 7, 'zu hoch');
assert.equal(H.wert('aufbau.gross'), 4);

// Zurück auf automatisch ist eine gewöhnliche Änderung, keine Sonderbehandlung.
assert.equal(H.stellen('aufbau.gross', 0, 'zurück auf Messung').ok, true);
assert.equal(H.wert('aufbau.gross'), 0);
assert.equal(A.ausZahl(H.wert('aufbau.gross')), null);

// ---------------------------------------------------------------- 6. Ab wann ein Agent genügt – schon vor dem Planen

assert.equal(A.klasseAusSchaetzung({ schritte: [], kosten: { tokensMax: 50000 } }), 'klein');
assert.equal(A.klasseAusSchaetzung({ schritte: Array(4).fill({}), kosten: { tokensMax: 120000 } }), 'mittel');
assert.equal(A.klasseAusSchaetzung({ schritte: Array(7).fill({}), kosten: { tokensMax: 120000 } }), 'gross');
assert.equal(A.klasseAusSchaetzung({ schritte: [], kosten: { tokensMax: 900000 } }), 'gross', 'viele Tokens sind auch ein großes Vorhaben');
assert.equal(A.klasseAusSchaetzung(undefined), 'klein', 'ohne Einschätzung bleibt es bei der kleinsten Größe');

// Oben gemessen: für «gross» gewinnt der Einzelagent den Gleichstand, für «klein» hat die Aufteilung gewonnen.
assert.equal(A.soloGilt('gross'), true);
assert.equal(A.soloGilt('klein'), false, 'wo die Aufteilung gewonnen hat, bleibt sie');
assert.equal(A.soloFuer({ schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } }), true, 'ein großes Vorhaben geht als Einzelagent');
assert.equal(A.soloFuer({ schritte: [], kosten: { tokensMax: 1000 } }), false);

// Der Hüter darf auch «ein Agent allein» stellen – dann gilt es sofort, ohne Messung.
const kleinigkeit = { schritte: [], kosten: { tokensMax: 1000 } };
assert.equal(A.soloFuer(kleinigkeit), false, 'wo die Aufteilung gewonnen hat, bleibt es bei ihr');
assert.equal(H.stellen('aufbau.klein', 1, 'Versuch: Rollen sparen').ok, true);
const gestellt = A.ausZahl(H.wert('aufbau.klein'));
assert.equal(gestellt, 'solo', 'die Zahl des Hüters ist die Stufe');
assert.equal(A.soloGilt('klein', undefined, gestellt), true, 'die Stellung des Hüters gilt');
assert.equal(A.soloFuer(kleinigkeit, gestellt), true);
H.stellen('aufbau.klein', 0, 'zurück auf Messung');
assert.equal(A.soloGilt('klein', undefined, A.ausZahl(H.wert('aufbau.klein'))), false, 'danach entscheidet wieder die Messung');

// Die Anzeige nennt den Gegner je Größe, damit man weiß, was überhaupt gemessen wird.
assert.match(A.gegnerSatz(), /1–2 Pakete gegen Planer und ein Umsetzer/);
assert.match(A.gegnerSatz(), /5 und mehr Pakete gegen Vollbild mit Prüfer/);
assert.match(A.gegnerSatz((k) => (k === 'gross' ? 'parallel' : null)), /5 und mehr Pakete gegen Planer und mehrere Umsetzer/);

// ---------------------------------------------------------------- 7. Der Weg folgt der Messung

const profile = await import('../server/profile.ts');
const grossesVorhaben = { schaetzung: { weg: 'ablauf', schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } } };
assert.equal(profile.effektiv(grossesVorhaben), 'standard', 'belegt die Messung den Einzelagenten, startet kein Ablauf');
assert.match(profile.grund(grossesVorhaben), /Aufbaumessung/, 'und die Anzeige sagt, warum');
assert.equal(profile.effektiv({ profil: 'deep', ...grossesVorhaben }), 'deep', 'eine eigene Wahl des Menschen gilt weiter');

console.log('aufbau: alle Prüfungen bestanden');
