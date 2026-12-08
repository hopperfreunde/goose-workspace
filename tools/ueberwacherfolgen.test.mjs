// Prüft die beiden Folgen eines Überwacher-Urteils (server/laeufer/ueberwacherfolgen.ts) ohne Modellaufruf: den Prüfer
// abschalten und das Vorhaben liegen lassen. Der Läufer selbst wird durch einen Stummel ersetzt, der festhält, was gerufen
// wurde. Reine Dateiarbeit in einem Temp-Ordner, in Sekunden geprüft. Aufruf: node tools/ueberwacherfolgen.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as F from '../server/laeufer/ueberwacherfolgen.ts';
import * as plan from '../server/plan.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'ueberwacherfolgen-'));
fs.mkdirSync(path.join(ordner, 'plan', 'lauf'), { recursive: true });
const schreibePlan = (items) => fs.writeFileSync(path.join(ordner, 'plan', 'vorhaben.json'), JSON.stringify({ version: 1, order: items.map((i) => i.id), items }));
const haupt = { db: { project: () => ({ folder: ordner }) } };
const buehne = (c) => {
  const post = []; const notizen = []; const rufe = [];
  return { post, notizen, rufe, d: { haupt, pid: 'p1', c, post: (t) => post.push(t), setNote: (t) => notizen.push(t), fahre: (was) => rufe.push('fahre:' + was), naechstes: (n) => rufe.push('naechstes:' + n) } };
};

// ---------------------------------------------------------------- 1. Den Prüfer abschalten

schreibePlan([
  { id: 'v-3', art: 'feature', titel: 'Zeitraffer', status: 'bearbeitung', abhaengig: [] },
  { id: 'v-7', art: 'feature', titel: 'Erzähler', status: 'offen', abhaengig: ['v-3'] },
]);
const c1 = { itemId: 'v-3', modus: 'ablauf', wait: { kind: 'halt', text: 'Der Prüfer sieht Abnahmekriterien nicht erfüllt' }, revision: 'Der Prüfer sieht Abnahmekriterien nicht erfüllt: node nicht gefunden' };
const b1 = buehne(c1);
F.abschalten(b1.d, 'Der Prüfer ruft node ohne Pfad auf, vorhanden ist nur ~/.local/bin/node.', 'K1 entfällt, der Lauf mit vollem Pfad ist belegt.');
assert.equal(b1.d.c.prueferAus.grund.includes('~/.local/bin/node'), true, 'die Begründung wird festgehalten');
assert.match(b1.d.c.prueferAus.grund, /K1 entfällt/, 'samt der entfallenden Prüfung');
assert.equal(b1.d.c.revision, undefined, 'die Beanstandung läuft nicht als Revisionsauftrag an den Planer weiter');
assert.equal(b1.d.c.wait, null, 'der Lauf steht nicht mehr auf «wartet»');
assert.deepEqual(b1.rufe, ['fahre:Fehler nach dem Abschalten des Prüfers'], 'danach fährt der Lauf weiter');
assert.match(b1.post[0], /^⏻ Prüfer für Nr\. 3 abgeschaltet/, 'der Arbeitsverlauf sagt es deutlich');
assert.match(b1.notizen[0], /ungeprüft übernommen/, 'die Notiz ebenso');
let it3 = plan.loadPlan(ordner).items.find((x) => x.id === 'v-3');
const talk = (it3.schaetzung?.diskussion || []).map((t) => t.text).join('\n');
assert.match(talk, /Prüfer für dieses Vorhaben abgeschaltet/, 'die Entscheidung bleibt am Vorhaben stehen');
assert.match(talk, /~\/\.local\/bin\/node/, 'mit ihrem Grund, damit sie am Morgen nicht fehlt');
assert.equal(it3.nachtPause, undefined, 'abgeschaltet ist nicht liegen gelassen');

// Im Direktlauf ist schon gebaut: es wird nicht neu gearbeitet.
const c1d = { itemId: 'v-3', modus: 'direkt' };
F.abschalten(buehne(c1d).d, 'Der Prüfer besteht auf einem Befehl, der hier nicht laufen kann.', 'Die Abnahme entfällt.');
assert.equal(c1d.needRun, false, 'ohne neue Umsetzung, nur noch zusammenführen');

// ---------------------------------------------------------------- 2. Liegen lassen

schreibePlan([
  { id: 'v-3', art: 'feature', titel: 'Zeitraffer', status: 'bearbeitung', abhaengig: [] },
  { id: 'v-7', art: 'feature', titel: 'Erzähler', status: 'offen', abhaengig: ['v-3'] },
  { id: 'v-9', art: 'feature', titel: 'Freies Vorhaben', status: 'offen', abhaengig: [] },
]);
const c2 = { itemId: 'v-3', modus: 'ablauf' };
const b2 = buehne(c2);
F.liegenLassen(b2.d, 'Die Kriterien verlangen Unmögliches, jeder Versuch scheitert anders.', ['v-7']);
const p2 = plan.loadPlan(ordner);
assert.equal(p2.items.find((x) => x.id === 'v-3').nachtPause !== undefined, true, 'das Vorhaben liegt');
assert.match(p2.items.find((x) => x.id === 'v-3').nachtPause.grund, /verlangen Unmögliches/, 'mit seinem Grund');
assert.equal(p2.items.find((x) => x.id === 'v-7').nachtPause !== undefined, true, 'was darauf aufbaut, wartet mit');
assert.match(p2.items.find((x) => x.id === 'v-7').nachtPause.grund, /Wartet auf Nr\. 3/, 'und nennt den Grund dafür');
assert.equal(p2.items.find((x) => x.id === 'v-9').nachtPause, undefined, 'was nicht darauf aufbaut, läuft weiter');
assert.match(b2.post.join('\n'), /Mit gesperrt, weil es darauf aufbaut: Nr\. 7/, 'der Arbeitsverlauf nennt die Mitgesperrten');
assert.equal(b2.rufe.length, 1, 'genau eine Folge');
assert.match(b2.rufe[0], /^naechstes:Nr\. 3 liegt/, 'der Lauf macht mit dem nächsten Vorhaben weiter');

console.log('Überwacher-Folgen: alle Prüfungen bestanden.');
