// Fahrplan S10: Prüfkarte mit Belegart je Abnahmekriterium. Aufruf: node tools/pruefkarte.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as pk from '../server/pruefkarte.ts';
import * as plan from '../server/plan.ts';
import { serverQuelle } from './serverquelle.mjs';

// K1: Die Ersatzregel, wenn der Prüfer keine Belegart nennt: Sichtbares gehört in den Browser, Unerfülltes ist nicht belegt
assert.equal(pk.belegFuer('Der Knopf «Verschieben» öffnet einen Dialog', true), 'browser');
assert.equal(pk.belegFuer('Die Route GET /api/chats liefert die Liste', true), 'diff');
assert.equal(pk.belegFuer('Die Route liefert die Liste', false), 'keiner');
assert.equal(pk.belegFuer('Der Knopf zeigt den Dialog', null), 'keiner');
assert.deepEqual(pk.BELEGE, ['maschine', 'diff', 'browser', 'keiner'], 'vier Belegarten, keine mehr');

// K2: Aus der Prüferantwort wird eine Karte; Kennung und Belegart bleiben erhalten, fehlende Belege fallen auf die Regel zurück
const karte = pk.ausBericht({ urteil: 'FAIL', info: { mitPruefer: true, abgeschnitten: true, kriterien: [
  { k: 'K1', kriterium: 'K1 Route liefert die Liste', erfuellt: true, beleg: 'maschine', fundstelle: 'tools/routen.test.mjs' },
  { kriterium: 'K2 Der Knopf zeigt den Dialog', erfuellt: true },
  { kriterium: 'K3 Die Karte zählt grün und rot', erfuellt: false, grund: 'der Zähler fehlt' },
] } });
assert.equal(karte.urteil, 'FAIL', 'FAIL bleibt FAIL');
assert.equal(karte.abgeschnitten, true, 'der gekürzte Diff wird vermerkt');
assert.deepEqual(karte.kriterien.map((k) => k.k), ['K1', 'K2', 'K3'], 'Kennungen K1 bis K3');
assert.equal(karte.kriterien[0].text, 'Route liefert die Liste', 'die Kennung steht nicht doppelt im Text');
assert.equal(karte.kriterien[0].beleg, 'maschine', 'genannte Belegart gilt');
assert.equal(karte.kriterien[0].fundstelle, 'tools/routen.test.mjs', 'die Fundstelle bleibt erhalten');
assert.equal(karte.kriterien[1].beleg, 'browser', 'fehlende Belegart: Sichtbares im Browser');
assert.equal(karte.kriterien[2].beleg, 'keiner', 'fehlende Belegart: Unerfülltes nicht belegt');
assert.equal(karte.kriterien[2].grund, 'der Zähler fehlt');

// K3: Läufe ohne Prüfer tragen die Kriterien der Beschreibung, aber keinen Beleg
const ohne = pk.ohnePruefer(['Route liefert die Liste', 'Der Knopf zeigt drei Einträge'], 'PASS');
assert.equal(ohne.mitPruefer, false);
assert.deepEqual(ohne.kriterien.map((k) => k.beleg), ['keiner', 'keiner'], 'ohne Prüfer ist nichts belegt');
assert.deepEqual(ohne.kriterien.map((k) => k.k), ['K1', 'K2']);
assert.equal(ohne.kriterien[1].erfuellt, null, 'ohne Prüfer bleibt das Urteil je Punkt offen');

// K4: Zählung für die Anzeige: grün nur Maschine, Browser oder der eigene Haken; Diff ist gelb, offen grau, falsch rot
const z = pk.zaehlen(karte, new Set(['K3']));
assert.deepEqual(z, { gruen: 3, gelb: 0, grau: 0, rot: 0, von: 3 }, 'K1 Maschine, K2 im Browser und K3 mit eigenem Haken sind grün');
assert.deepEqual(pk.zaehlen({ urteil: 'PASS', at: '', mitPruefer: true, kriterien: [
  { k: 'K1', text: 'nur im Diff', erfuellt: true, beleg: 'diff' },
  { k: 'K2', text: 'offen', erfuellt: null, beleg: 'keiner' },
  { k: 'K3', text: 'falsch', erfuellt: false, beleg: 'keiner' },
] }, new Set()), { gruen: 0, gelb: 1, grau: 1, rot: 1, von: 3 }, 'gelb, grau und rot getrennt');
assert.deepEqual(pk.zaehlen(null, new Set()), { gruen: 0, gelb: 0, grau: 0, rot: 0, von: 0 }, 'ohne Karte nichts zu zählen');

// K5: Kaputte Karten fallen still weg, brauchbare bleiben beim Laden erhalten
assert.equal(pk.cleanPruefkarte(null), undefined);
assert.equal(pk.cleanPruefkarte({ kriterien: [] }), undefined, 'ohne Urteil keine Karte');
assert.equal(pk.cleanPruefkarte({ urteil: 'vielleicht' }), undefined, 'nur PASS und FAIL gelten');
const viele = pk.cleanPruefkarte({ urteil: 'PASS', kriterien: Array.from({ length: 30 }, (_, i) => ({ text: 'Punkt ' + i, erfuellt: true })) });
assert.equal(viele.kriterien.length, 20, 'höchstens 20 Kriterien');
assert.deepEqual(viele.kriterien.map((k) => k.k).slice(0, 2), ['K1', 'K2'], 'fehlende Kennungen werden durchnummeriert');
assert.equal(viele.kriterien[0].beleg, 'diff', 'fehlende Belegart wird nach der Regel ergänzt');

// K6: Die Karte hängt am Vorhaben und übersteht Speichern und Laden
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-'));
const p = plan.loadPlan(tmp);
const [id] = plan.acceptDrafts(tmp, p, [{ art: 'feature', titel: 'Karte', bereich: 'x', beschreibung: '## Abnahmekriterien\n- K1 Route liefert die Liste\n', schaetzung: { machbarkeit: 'ja' }, abhaengig: [], abhaengigNeu: [] }]);
pk.setzen(p, id, karte); plan.savePlan(tmp, p);
const wieder = plan.loadPlan(tmp).items.find((x) => x.id === id);
assert.equal(wieder.pruefung.urteil, 'FAIL', 'das Urteil steht im Vorhaben');
assert.equal(wieder.pruefung.kriterien.length, 3, 'alle Kriterien kommen zurück');
assert.equal(wieder.pruefung.kriterien[0].beleg, 'maschine', 'die Belegart übersteht die Datei');
assert.equal(wieder.pruefung.abgeschnitten, true, 'die Kürzung übersteht die Datei');

// K7: Der Läufer legt die Karte nach jeder Prüfung ab, ohne den Lauf zu kippen
const quelle = serverQuelle();
assert.match(quelle, /function karteMerken\(/, 'der Läufer merkt sich die Karte');
assert.match(quelle, /karteMerken\(p\.folder, c\.itemId, pruefkarte\.ausBericht/, 'nach der Prüferrunde wird die Karte geschrieben');
assert.match(quelle, /karteMerken\(p\.folder, c\.itemId, pruefkarte\.ohnePruefer/, 'auch der Lauf ohne Prüfer bekommt eine Karte');
assert.match(quelle, /"beleg":"diff, browser, maschine oder keiner"/, 'der Prüfer wird nach der Belegart gefragt');
// Die Grenze ist seit dem Hüter einstellbar (pruefer.diffMax); gemeldet wird weiter, ob der Diff darüber lag.
assert.match(quelle, /abgeschnitten: diff\.length > DIFF_MAX/, 'ein gekürzter Diff wird gemeldet');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('pruefkarte.test: alle Prüfungen bestanden');
