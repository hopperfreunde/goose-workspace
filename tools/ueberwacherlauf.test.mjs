// Prüft die Verbindung zwischen Überwacher und Lauf (server/laeufer/ueberwacherlauf.ts) ohne Modellaufruf: wann ein
// Eingriff lohnt, und was nach einem Urteil im Ablauf und im Direktlauf tatsächlich passiert. Aufruf:
// node tools/ueberwacherlauf.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as L from '../server/laeufer/ueberwacherlauf.ts';
import * as zustand from '../server/laeufer/zustand.ts';

// Der Laufzustand ist ein Speicher im Arbeitsspeicher; er braucht nur einen Hauptteil, der Meldungen weiterreicht.
zustand.init({ broadcast: () => {}, db: { getSetting: () => '', project: () => ({ folder: '' }) } });

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'ueberwacherlauf-'));
fs.mkdirSync(path.join(ordner, 'plan', 'lauf'), { recursive: true });
fs.writeFileSync(path.join(ordner, 'plan', 'vorhaben.json'), JSON.stringify({
  version: 1, order: ['v-3'],
  items: [{ id: 'v-3', art: 'feature', titel: 'Anmeldung bauen', status: 'bearbeitung', abhaengig: [], tags: [] }],
}));

// ---------------------------------------------------------------- 1. Wann lohnt sich ein Eingriff

// Gespeichert wird 'on'/'off' (so schreibt es PUT /api/settings), genau diesen Wert prüft der Schalter.
const hauptAn = { db: { getSetting: () => 'on', project: () => ({ folder: ordner }) } };
const hauptAus = { db: { getSetting: () => 'off', project: () => ({ folder: ordner }) } };
assert.equal(L.lohnt(hauptAn, { itemId: 'v-3' }, 'Der Prüfer sieht Abnahmekriterien nicht erfüllt'), true);
assert.equal(L.lohnt(hauptAus, { itemId: 'v-3' }, 'Der Prüfer sieht Abnahmekriterien nicht erfüllt'), false, 'Schalter aus');
assert.equal(L.lohnt(hauptAn, { itemId: 'v-3', ueberwacher: 2 }, 'Der Prüfer sieht Abnahmekriterien nicht erfüllt'), false, 'kein Platz mehr');
assert.equal(L.lohnt(hauptAn, { itemId: 'v-3' }, 'agentctl.py nicht gefunden'), false, 'kein Nachdenken nötig');
assert.equal(L.lohnt(hauptAn, null, 'irgendetwas'), false);

// ---------------------------------------------------------------- 2. Nach dem Urteil: Ablauf und Direktlauf

// Zählt, welcher Antrieb gerufen wird, und hält den Text der Laufnotiz fest.
const zaehle = () => {
  const rufe = [];
  return { rufe, a: { drive: async (p) => rufe.push('drive:' + p), driveDirect: async (p) => rufe.push('direkt:' + p), halt: (p, w) => rufe.push('halt:' + w) } };
};

// Ablauf: die Anweisung steht in c.revision, der Planer bekommt sie beim nächsten Schritt. Kein Auftrag wird geschrieben.
{
  const { rufe, a } = zaehle();
  const c = { itemId: 'v-3', modus: 'ablauf', revision: 'Nachbesserung: Prüfbefehl umstellen.' };
  L.weiter(hauptAn, 'p1', c, a);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(rufe, ['drive:p1'], 'der Ablauf startet neu');
  assert.match(c.revision, /Prüfbefehl umstellen/, 'die Anweisung bleibt für den Planer stehen');
}

// Läuft der Ablauf noch, wird nicht doppelt gestartet: sein Ende nimmt die Nachbesserung auf.
{
  const { rufe, a } = zaehle();
  const c = { itemId: 'v-3', modus: 'ablauf', revision: 'x', driving: true };
  L.weiter(hauptAn, 'p1', c, a);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(rufe, [], 'kein zweiter Start während eines laufenden Ablaufs');
  assert.equal(c.nachbessern, true, 'das Ende des Laufs nimmt die Nachbesserung auf');
}

// Direktlauf: es gibt keinen Planer. Die Anweisung wird zum Nachbesserungsauftrag, der Einzelversuch gilt als verbraucht.
{
  const { rufe, a } = zaehle();
  const c = { itemId: 'v-3', modus: 'direkt', revision: 'Nachbesserung (Überwacher, Eingriff 1): Der Prüfbefehl zeigt auf ein fehlendes Werkzeug, stelle ihn auf npm run build um.' };
  L.weiter(hauptAn, 'p1', c, a);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(rufe, ['direkt:p1'], 'der Direktlauf startet neu');
  assert.equal(c.needRun, true, 'die Umsetzung läuft in der nächsten Runde erneut');
  assert.equal(c.retried, true, 'der eingebaute Einzelversuch ist verbraucht');
  assert.equal(c.revision, undefined, 'im Direktlauf gibt es keinen Planer, der sie lesen könnte');
  const auftrag = fs.readFileSync(path.join(ordner, 'plan', 'lauf', 'v-3-direkt.md'), 'utf8');
  assert.match(auftrag, /Der Überwacher hat den stehen gebliebenen Lauf von außen angesehen/);
  assert.match(auftrag, /stelle ihn auf npm run build um/, 'die Anweisung steht im Nachbesserungsauftrag');
  const roh = fs.readFileSync(path.join(ordner, 'plan', 'vorhaben.json'), 'utf8');
  assert.match(roh, /"art": ?"ueberwacher"/, 'die Notiz steht am Vorhaben');
}

console.log('Überwacher im Lauf: alle Prüfungen bestanden.');
