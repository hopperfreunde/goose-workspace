// Prüft den Überwacher ohne Modellaufruf: welche Fälle er sich ansieht, wie er ein Urteil liest und was bei den drei
// Folgen passiert (nachbessern, liegen lassen, zurück zum bisherigen Verhalten). Der Modellaufruf ist durch einen
// Stummel ersetzt, der feste Antworten liefert. Reine Rechen- und Dateiarbeit, in Sekunden geprüft.
// Aufruf: node tools/ueberwacher.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as U from '../server/laeufer/ueberwacher.ts';

// ---------------------------------------------------------------- 1. Wann er gar nicht erst hinsieht

assert.equal(U.sinnvoll('Der Prüfer sieht Abnahmekriterien nicht erfüllt: Zeile 3'), true);
assert.equal(U.sinnvoll('Die Abnahme scheitert zweimal am selben Befehl'), true);
assert.equal(U.sinnvoll('agentctl.py nicht gefunden'), false, 'fehlendes Werkzeug ist keine Denkaufgabe');
assert.equal(U.sinnvoll('LiteLLM nicht erreichbar'), false);
assert.equal(U.sinnvoll(''), false);
// Fehler der App selbst (Absturz im eigenen Code) sind keine Planungsfrage.
assert.equal(U.sinnvoll('Fehler im Ablauf: TypeError: Cannot read properties of undefined'), false, 'Absturz im eigenen Code');
assert.equal(U.sinnvoll('Fehler im Ablauf: Cannot find module /tmp/x.ts'), false);
assert.equal(U.sinnvoll('   '), false);

// Höchstens zwei Eingriffe je Vorhaben, danach gilt wieder das bisherige Verhalten.
assert.equal(U.platz({ ueberwacher: 0 }), true);
assert.equal(U.platz({ ueberwacher: 1 }), true);
assert.equal(U.platz({ ueberwacher: 2 }), false);
assert.equal(U.platz(null), true);
assert.equal(U.platz({}), true);

// ---------------------------------------------------------------- 2. Ein Urteil lesen

const gut = U.deuten({ art: 'nachbessern', diagnose: 'Paket P3 scheitert zweimal am selben Importfehler, die Abhängigkeit fehlt.', revision: 'Nimm die fehlende Abhängigkeit in das erste Paket auf, bevor P3 gebaut wird.', sicherheit: 'hoch' });
assert.equal(gut.art, 'nachbessern');
assert.equal(gut.sicherheit, 'hoch');
assert.equal(U.deuten({ art: 'anders', diagnose: 'Paket P5 ist zu groß und läuft in die Zeitgrenze.', revision: 'Teile P5 nach Themen auf.' }).art, 'anders');
assert.equal(U.deuten({ art: 'liegen', diagnose: 'Die Anforderung widerspricht sich; jeder Versuch scheitert an einer anderen Stelle.' }).art, 'liegen');
// Unbekannte Schreibweise fällt auf nachbessern zurück, «teilen» und «kleiner» gelten als anderer Zuschnitt.
assert.equal(U.deuten({ art: 'irgendwas', diagnose: 'Ein Fehler, der zweimal auftritt, steht im Protokoll.', revision: 'Sieh dir den Import an und korrigiere ihn.' }).art, 'nachbessern');
assert.equal(U.deuten({ art: '', diagnose: 'Ein Fehler, der zweimal auftritt, steht im Protokoll.', revision: 'Teile das Paket kleiner auf.' }).art, 'anders');
// Unbrauchbar: keine Diagnose, keine Anweisung bei nachbessern, leer, gar nichts.
assert.equal(U.deuten({ art: 'nachbessern', diagnose: 'zu kurz' }), null);
assert.equal(U.deuten({ art: 'nachbessern', diagnose: 'Paket P2 scheitert zweimal an der Abnahme.' }), null, 'ohne Anweisung wird nicht nachgebessert');
assert.equal(U.deuten({ art: 'liegen', diagnose: 'Die Anforderung widerspricht sich vollständig.' }).revision, '', 'liegen braucht keine Anweisung');
assert.equal(U.deuten(null), null);
assert.equal(U.deuten({}), null);
// Ein Urteil wird nie länger als nötig: der Text wird beschnitten, nicht abgelehnt.
assert.equal(U.deuten({ art: 'nachbessern', diagnose: 'x'.repeat(2000), revision: 'y'.repeat(2000) }).diagnose.length, 700);

// ---------------------------------------------------------------- 3. Was das Modell sieht

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ueberwacher-'));
fs.mkdirSync(path.join(folder, 'plan', 'lauf'), { recursive: true });
fs.writeFileSync(path.join(folder, 'plan', 'state.json'), JSON.stringify({ pakete: [{ id: 'P1', status: 'ERLEDIGT', ziel: 'Grundgerüst' }, { id: 'P2', status: 'OFFEN', ziel: 'Anmeldung', versuch: 2 }] }));
fs.writeFileSync(path.join(folder, 'plan', 'lauf', 'v-3.log'), 'A next -> 0\nRezept umsetzer {"paket_id":"P2"} -> 124\n');
fs.writeFileSync(path.join(folder, 'plan', 'lauf', 'verlauf.jsonl'), [
  { content: { text: 'Nr. 3 · Anmeldung bauen' } },
  { content: { text: '✕ P2 Abnahmekommandos fehlgeschlagen: npm test exit 1' } },
  { content: { text: '⚠ umsetzer lieferte kein auswertbares Ergebnis' } },
].map((z) => JSON.stringify(z)).join('\n') + '\n');

let gesehen = '';
const haupt = (antwort) => ({
  db: { getSetting: () => 'on' },
  plannerContext: async () => ({ key: 'k', roles: [{ name: 'rolle-planer' }], price: () => ({ in: 0, out: 0 }) }),
  plannerChat: async (_k, _r, msgs) => { gesehen = msgs.map((m) => m.content).join('\n'); return typeof antwort === 'function' ? antwort() : antwort; },
});
const antwortText = '{"art":"anders","diagnose":"Paket P2 scheitert zweimal in der Abnahme, weil der Testbefehl auf ein fehlendes Werkzeug zeigt.","revision":"Stelle den Prüfbefehl auf npm run build um.","sicherheit":"mittel"}';

const ur = await U.befragen(haupt(antwortText), folder, 'Anmeldung bauen', 'v-3', 'Die Abnahme scheitert zweimal am selben Befehl', 'umsetzer wurde nach 8 Minuten ohne Aktivität beendet (Paket P2)');
assert.equal(ur.art, 'anders');
assert.match(gesehen, /P2 \[OFFEN, Versuch 2\]/, 'der Paketstand steht im Auftrag');
assert.match(gesehen, /Abnahmekommandos fehlgeschlagen/, 'der Verlauf steht im Auftrag');
assert.match(gesehen, /Rezept umsetzer/, 'das Laufprotokoll steht im Auftrag');
assert.match(gesehen, /ohne Aktivität beendet/, 'ein Stille-Abbruch wird als Beobachtung genannt');

// ---------------------------------------------------------------- 4. Die drei Folgen

// Jede Folge endet in genau einem Rückruf. So lässt sich prüfen, was der Überwacher tatsächlich auslöst.
const lauf = (antwort, aktiv = true, extra = {}) => new Promise((ok) => {
  const c = { ueberwacher: 0, itemId: 'v-3' };
  const post = [];
  U.starten({
    haupt: haupt(antwort), pid: 'p1', c, folder, itemId: 'v-3', titel: 'Anmeldung', why: 'Die Abnahme scheitert zweimal',
    post: (t) => post.push(t), setNote: () => {}, aktiv: () => aktiv,
    weiter: () => ok({ art: 'weiter', c, post }), liegen: (g) => ok({ art: 'liegen', g, c, post }), zurueck: () => ok({ art: 'zurueck', c, post }),
    ...extra,
  });
  setTimeout(() => ok({ art: 'nichts', c, post }), 500);
});

const a = await lauf(antwortText);
assert.equal(a.art, 'weiter', 'ein brauchbares Urteil startet den Lauf neu');
assert.equal(a.c.ueberwacher, 1, 'ein Eingriff ist verbraucht');
assert.match(a.c.revision, /^Anderer Zuschnitt \(Überwacher, Eingriff 1\): /);
assert.equal(a.post.length, 3, 'drei Zeilen im Arbeitsverlauf: Blick, Diagnose, Folge');
assert.match(a.post[1], /^🔎 Überwacher: /);

// Liegen lassen: der Grund ist die Diagnose, keine Anweisung.
const b = await lauf('{"art":"liegen","diagnose":"Die Anforderung widerspricht sich, jeder Versuch scheitert anders."}');
assert.equal(b.art, 'liegen');
assert.match(b.g, /^Überwacher: Die Anforderung/);
assert.equal(b.c.ueberwacher, 1);

// Kein verwertbares JSON und ein ausgefallenes Modell führen zum bisherigen Verhalten, ohne einen Eingriff zu kosten.
const d = await lauf('das hier ist kein json');
assert.equal(d.art, 'zurueck');
assert.equal(d.c.ueberwacher, 0, 'ein unbrauchbares Urteil verbraucht keinen Eingriff');
const e = await lauf(() => { throw new Error('502'); });
assert.equal(e.art, 'zurueck');

// Ein inzwischen angehaltener Lauf wird nicht mehr angerührt.
const f = await lauf(antwortText, false);
assert.equal(f.art, 'nichts');
assert.equal(f.c.ueberwacher, 0);

// Nach zwei Eingriffen ist Schluss: der Aufrufer fragt platz() und ruft den Überwacher gar nicht mehr.
assert.equal(U.platz({ ueberwacher: 2 }), false);

// Ein Modell, das nicht antwortet, wird nicht zum zweiten stillen Hänger: die Frist greift, das bisherige Verhalten gilt.
const haengt = await lauf(() => new Promise(() => {}), true, { fristMs: 60 });
assert.equal(haengt.art, 'zurueck', 'keine Antwort in der Frist heißt: wie bisher');
assert.equal(haengt.c.ueberwacher, 0, 'eine Frist ist kein verbrauchter Eingriff');

// Beim zweiten Eingriff kennt er seinen ersten: sonst rät er dieselbe Anweisung noch einmal.
gesehen = '';
const zweiter = await lauf(antwortText, true, {});
assert.equal(zweiter.art, 'weiter');
assert.ok(zweiter.c.ueberwacherLetzte, 'der erste Eingriff wird gemerkt');
gesehen = '';
await U.befragen(haupt(antwortText), folder, 'Anmeldung bauen', 'v-3', 'Die Abnahme scheitert wieder am selben Befehl', undefined, zweiter.c.ueberwacherLetzte);
assert.match(gesehen, /früherer Eingriff bei diesem Vorhaben/, 'der frühere Eingriff steht im Auftrag an das Modell');
assert.match(gesehen, /Stelle den Prüfbefehl auf npm run build um/, 'samt Anweisung');

// Zwei Anhalter kurz hintereinander setzen nicht zwei Modelle auf dasselbe Vorhaben an.
let rufe = 0;
const c2 = { ueberwacher: 0, itemId: 'v-3' };
const u2 = {
  haupt: haupt(() => { rufe += 1; return antwortText; }), pid: 'p1', c: c2, folder, itemId: 'v-3', titel: 'Anmeldung',
  why: 'Die Abnahme scheitert zweimal', post: () => {}, setNote: () => {}, aktiv: () => true,
  weiter: () => {}, liegen: () => {}, zurueck: () => {},
};
U.starten(u2); U.starten(u2);
await new Promise((r) => setTimeout(r, 300));
assert.equal(rufe, 1, 'nur ein Modellaufruf, solange der erste Eingriff läuft');
assert.equal(c2.ueberwacher, 1);
assert.equal(c2.ueberwacherAktiv, false, 'nach dem Eingriff ist der Weg wieder frei');

console.log('Überwacher: alle Prüfungen bestanden.');
