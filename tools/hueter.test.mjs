// Hüter: Stellschrauben, Lernschleife und Anzeige. Aufruf: node tools/hueter.test.mjs
// Der wichtigste Punkt ist nicht «er ändert etwas», sondern: er ändert messbar, begrenzt und nimmt zurück, wenn es
// schlechter wird. Genau das prüfen die letzten Fälle.
// Der Hüter arbeitet für alle Projekte an einem Rezeptsatz; sein Stand liegt einmal unter data/werkstatt/hueter.
// Die Prüfung schiebt mit GOOSE_WERKSTATT_DATEN ein eigenes Datenverzeichnis unter, damit der echte Stand unberührt bleibt.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as hueter from '../server/hueter.ts';
import * as route from '../server/routen/hueter.ts';
import { serverQuelle } from './serverquelle.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-'));
process.env.GOOSE_WERKSTATT_DATEN = tmp;
const hueterOrdner = path.join(tmp, 'hueter');

// K1: Ohne Datei gelten die Standardwerte; nur benannte Stellschrauben sind erlaubt
assert.equal(hueter.wert('kontext.planerZeichen'), 14000);
assert.equal(hueter.wert('gibtsnicht'), 0, 'unbekannte Schraube hat keinen Wert');
assert.equal(hueter.stellen('gibtsnicht', 5, 'Probe').ok, false, 'unbekannte Schraube wird nicht gedreht');
assert.equal(hueter.werte().length, hueter.REGLER.length, 'alle Schrauben erscheinen mit Wert');
assert.ok(hueter.werte().every((w) => w.wert >= w.min && w.wert <= w.max), 'jeder Wert liegt in seinen Grenzen');

// K2: Drehen wirkt, wird protokolliert und bleibt in den Grenzen
const r1 = hueter.stellen('pruefer.diffMax', 90000, 'größere Aufträge werden abgeschnitten');
assert.equal(r1.ok, true); assert.equal(r1.alt, 60000); assert.equal(r1.neu, 90000);
assert.equal(hueter.wert('pruefer.diffMax'), 90000);
const r2 = hueter.stellen('pruefer.diffMax', 999999, 'zu weit');
assert.equal(r2.neu, 120000, 'über der Grenze wird auf das Höchstmaß gekappt');
assert.equal(hueter.stellen('pruefer.diffMax', 120000, 'schon so').ok, false, 'kein Schritt ohne Änderung');
const datei = JSON.parse(fs.readFileSync(path.join(hueterOrdner, 'regler.json'), 'utf8'));
assert.equal(datei['pruefer.diffMax'], 120000, 'die Einstellung liegt einmal für alle Projekte in data/werkstatt/hueter');
const md = fs.readFileSync(path.join(hueterOrdner, 'verlauf.md'), 'utf8');
assert.match(md, /60000 → 90000/, 'jeder Schritt steht im lesbaren Verlauf');

// K3: Der Verlauf kommt als Liste zurück, der jüngste zuerst in der Anzeige
const v = hueter.verlauf();
assert.equal(v.length, 2); assert.equal(v[0].schluessel, 'pruefer.diffMax');
const u = route.uebersicht([tmp]);
assert.equal(u.werte.find((w) => w.schluessel === 'pruefer.diffMax').wert, 120000, 'die Übersicht zeigt den geltenden Wert');
assert.equal(u.verlauf[0].neu, 120000, 'die Übersicht zeigt den jüngsten Schritt zuerst');
assert.equal(typeof u.lage.quote, 'number');
assert.equal(u.vorschlaege, '', 'ohne Vorschlagsdatei ein leerer Text');
assert.equal(u.ordner, hueterOrdner, 'die Übersicht nennt den gemeinsamen Ort');

// K4: Eine halb geschriebene Protokollzeile kippt nichts
fs.appendFileSync(path.join(hueterOrdner, 'evolution.jsonl'), '{"at":"kaputt"\n');
assert.equal(hueter.verlauf().length, 2, 'kaputte Zeilen fallen weg');

// K5: Der Anschluss an den Läufer: auch ein angehaltener Lauf geht an den Hüter, und doppelt zählt er nicht
const q = serverQuelle();
assert.match(q, /if \(c && c\.itemId\) hueterlauf\.nach\(pid, c\.itemId\)/, 'auch das Anhalten weckt den Hüter');
assert.match(q, /const SPERRE_MS = 10 \* 60 \* 1000/, 'dieselbe Kennung zählt nicht doppelt');
assert.match(q, /const was = parts\[2\] \|\| ''/, 'die Werkstatt liest ihre Route aus dem dritten Pfadteil');
assert.match(q, /was === 'hueter' && m === 'GET'/, 'die Anzeige des Hüters hat eine eigene Route');

// K6: Die Schleife selbst: nach drei Läufen wird bewertet, bei schlechterer Quote nimmt der Hüter zurück
{
  // Eigener Datenordner: der Hüter misst global, die Messungen kommen aber weiter aus den Projektordnern.
  const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-daten-'));
  process.env.GOOSE_WERKSTATT_DATEN = daten;
  const t2 = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-lauf-'));
  const leiter = await import('../server/leiter.ts');
  const eintrag = (id, erfolg, at) => ({ at, paket: 'p-' + id, versuch: 1, stufe: 1, rolle: 'umsetzer', modell: 'm', erfolg, tokens: 0, dauerS: 1, kosten: 0 });
  // Vorher: vier erfolgreiche Versuche
  for (let i = 0; i < 4; i++) leiter.merken(t2, eintrag('x' + i, true, '2026-11-01T10:0' + i + ':00.000Z'));
  const meldungen = [];
  const haken = (antwort) => ({ folders: [t2], post: (t) => meldungen.push(t), rolle: 'rolle-hueter', chat: async () => antwort });
  const dreh = JSON.stringify({ beobachtung: 'Diff-Fenster zu klein', hypothese: 'mehr Diff, weniger falsche Urteile', aenderung: { schluessel: 'pruefer.diffMax', wert: 30000, warum: 'halbe Umsetzung war unsichtbar' } });
  // Vier Läufe abwarten, dann darf der Hüter drehen
  for (let i = 0; i < 4; i++) await hueter.nachLauf(haken(dreh));
  assert.equal(hueter.wert('pruefer.diffMax'), 30000, 'nach vier Läufen dreht der Hüter');
  assert.ok(meldungen.some((m) => /Stellschraube gedreht/.test(m)), 'die Änderung wird gemeldet');
  const offen = hueter.stand().offen;
  assert.equal(offen.schluessel, 'pruefer.diffMax', 'die Änderung ist als offen vermerkt und wartet auf Messung');
  // Danach drei schlechte Versuche: die Quote fällt, die Änderung wird zurückgenommen.
  // Die Messung zählt nur Einträge nach dem Zeitpunkt der Änderung, deshalb liegen die Versuche dahinter.
  const nach = new Date(Date.parse(offen.at) + 1000).toISOString();
  for (let i = 0; i < 3; i++) leiter.merken(t2, eintrag('y' + i, false, new Date(Date.parse(nach) + i * 1000).toISOString()));
  for (let i = 0; i < 3; i++) await hueter.nachLauf(haken(dreh));
  assert.equal(hueter.wert('pruefer.diffMax'), 60000, 'schlechtere Quote: der Hüter nimmt seine Änderung selbst zurück');
  assert.equal(hueter.stand().offen, null, 'danach ist nichts mehr offen');
  assert.ok(meldungen.some((m) => /zurückgenommen/.test(m)), 'die Rücknahme wird gemeldet');
  fs.rmSync(t2, { recursive: true, force: true });
  fs.rmSync(daten, { recursive: true, force: true });
}

// K7: Ein alter, projektbezogener Hüterstand wird einmal an den gemeinsamen Platz geholt
{
  const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-umzug-'));
  const alt = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-alt-'));
  process.env.GOOSE_WERKSTATT_DATEN = daten;
  fs.mkdirSync(path.join(alt, 'plan', 'hueter'), { recursive: true });
  fs.writeFileSync(path.join(alt, 'plan', 'hueter', 'regler.json'), JSON.stringify({ 'pruefer.diffMax': 80000 }) + '\n');
  hueter.oeffnen([alt]);
  assert.equal(hueter.wert('pruefer.diffMax'), 80000, 'der alte Stand gilt nach dem Umzug weiter');
  fs.rmSync(daten, { recursive: true, force: true });
  fs.rmSync(alt, { recursive: true, force: true });
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('hueter.test: alle Fälle bestanden');
