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
// Ebene: wo der Fehler sitzt. Unbekannte Angaben fallen auf «auftrag» zurück, damit das Feld nie leer bleibt.assert.equal(U.deuten({ art: 'liegen', ebene: 'kriterien', diagnose: 'K1 verlangt eine Animation, die unter Grenzen ausdrücklich ausgeschlossen ist.' }).ebene, 'kriterien');
assert.equal(U.deuten({ art: 'liegen', ebene: 'irgendwas', diagnose: 'Die Anforderung widerspricht sich vollständig.' }).ebene, 'auftrag');

// Den Prüfer abschalten: das vierte Urteil. Es darf nur im Prüferfall gelten, sonst wäre es ein Freibrief.
const ausRoh = { art: 'abschalten', ebene: 'pruefer', diagnose: 'Der Prüfer ruft node ohne Pfad auf; auf diesem Rechner gibt es node nur unter ~/.local/bin/node, exit 127 nach einer Sekunde.', revision: 'Die Prüfung mit dem nackten Befehl entfällt; der Umsetzer hat den Lauf mit dem vollständigen Pfad dreimal belegt.' };
assert.equal(U.deuten(ausRoh, [], true).art, 'abschalten', 'im Prüferfall darf er abschalten');
assert.equal(U.deuten(ausRoh, [], false).art, 'nachbessern', 'ohne Prüferfall wird daraus eine Nachbesserung');
assert.equal(U.deuten({ art: 'abschalten', diagnose: 'Der Prüfer irrt, der Befehl läuft hier nicht.' }, [], true), null, 'ohne Begründung wird nicht abgeschaltet');
assert.equal(U.deuten({ ...ausRoh, art: 'Prüfer abschalten' }, [], true).art, 'abschalten', 'auch die lange Schreibweise zählt');

// Folgen für die Nachfolger: im Zweifel sperren, nicht durchwinken.
const sperr = U.deuten({ art: 'liegen', diagnose: 'Die Kriterien verlangen Unmögliches, jeder Versuch scheitert anders.' }, ['v-7', 'v-9']);
assert.equal(sperr.folge.weiter, false, 'ohne Angabe des Modells wird gesperrt');
assert.deepEqual(sperr.folge.betroffen, ['v-7', 'v-9'], 'alle bekannten Nachfolger warten mit');
const unab = U.deuten({ art: 'liegen', diagnose: 'Das Vorhaben ist nicht sinnvoll, die Nachfolger hängen nicht daran.', nachfolger: { weiter: true, betroffen: ['v-7'], begruendung: 'Sie sind unabhängig.' } }, ['v-7']);
assert.equal(unab.folge.weiter, true);
assert.deepEqual(unab.folge.betroffen, [], 'bei weiter=true wird niemand gesperrt');
const fremd = U.deuten({ art: 'liegen', diagnose: 'Der Auftrag ist unerfüllbar, weil zwei Kriterien sich widersprechen.', nachfolger: { weiter: false, betroffen: ['v-7', 'v-99'], begruendung: 'baut darauf auf' } }, ['v-7', 'v-8']);
assert.deepEqual(fremd.folge.betroffen, ['v-7'], 'erfundene Nummern werden verworfen');
const ohne = U.deuten({ art: 'liegen', diagnose: 'Das Vorhaben ist nicht sinnvoll, es steht am Ende der Reihe.', nachfolger: { weiter: false } }, ['v-7']);
assert.deepEqual(ohne.folge.betroffen, ['v-7'], 'nennt das Modell keine Nummer, warten alle bekannten');

assert.equal(U.deuten(null), null);
assert.equal(U.deuten({}), null);
// Ein Urteil wird nie länger als nötig: der Text wird beschnitten, nicht abgelehnt.
assert.equal(U.deuten({ art: 'nachbessern', diagnose: 'x'.repeat(2000), revision: 'y'.repeat(2000) }).diagnose.length, 700);

// ---------------------------------------------------------------- 3. Was das Modell sieht

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ueberwacher-'));
fs.mkdirSync(path.join(folder, 'plan', 'lauf'), { recursive: true });
fs.mkdirSync(path.join(folder, 'plan', 'vorhaben'), { recursive: true });
fs.writeFileSync(path.join(folder, 'plan', 'vorhaben', 'v-3.md'), '## Ziel\nAnmeldung mit E-Mail und Passwort.\n\n## Abnahmekriterien\n- K1 [Durchstich] Anmeldung funktioniert\n- K2 [Daten] Sitzung wird gespeichert\n');
fs.writeFileSync(path.join(folder, 'plan', 'vorhaben.json'), JSON.stringify({
  version: 1, next: 8, order: ['v-3', 'v-7'],
  items: [
    { id: 'v-3', art: 'feature', titel: 'Anmeldung bauen', status: 'bearbeitung', abhaengig: [] },
    { id: 'v-7', art: 'feature', titel: 'Profilseite mit Sitzung', status: 'offen', abhaengig: ['v-3'] },
  ],
}));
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
assert.match(gesehen, /K2 \[Daten\] Sitzung wird gespeichert/, 'die Abnahmekriterien stehen im Auftrag');
assert.match(gesehen, /Nr\. 7 «Profilseite mit Sitzung»/, 'die Nachfolger stehen im Auftrag');
assert.match(gesehen, /hängt an Nr\. 3/, 'mit ihrer Abhängigkeit');

// ---------------------------------------------------------------- 4. Die drei Folgen

// Jede Folge endet in genau einem Rückruf. So lässt sich prüfen, was der Überwacher tatsächlich auslöst.
const lauf = (antwort, aktiv = true, extra = {}, vor = {}) => new Promise((ok) => {
  const c = { ueberwacher: 0, itemId: 'v-3', ...vor };
  const post = [];
  U.starten({
    haupt: haupt(antwort), pid: 'p1', c, folder, itemId: 'v-3', titel: 'Anmeldung', why: 'Die Abnahme scheitert zweimal',
    post: (t) => post.push(t), setNote: () => {}, aktiv: () => aktiv,
    weiter: () => ok({ art: 'weiter', c, post }), liegen: (g, sp) => ok({ art: 'liegen', g, s: sp, c, post }),
    abschalten: (b, p) => ok({ art: 'abschalten', b, p, c, post }), zurueck: () => ok({ art: 'zurueck', c, post }),
    ...extra,
  });
  setTimeout(() => ok({ art: 'nichts', c, post }), 500);
});

const a = await lauf(antwortText);
assert.equal(a.art, 'weiter', 'ein brauchbares Urteil startet den Lauf neu');
assert.equal(a.c.ueberwacher, 1, 'ein Eingriff ist verbraucht');
assert.match(a.c.revision, /^Anderer Zuschnitt \(Überwacher, Blick 1\): /);
assert.equal(a.post.length, 3, 'drei Zeilen im Arbeitsverlauf: Blick, Diagnose, Folge');
assert.match(a.post[1], /^🔎 Überwacher \(Auftrag an den Umsetzer\): /, 'die Ebene steht in der Meldung');

// Liegen lassen: der Grund ist die Diagnose, keine Anweisung.
const b = await lauf('{"art":"liegen","diagnose":"Die Anforderung widerspricht sich, jeder Versuch scheitert anders."}');
assert.equal(b.art, 'liegen');
assert.match(b.g, /^Überwacher: Die Anforderung/);
assert.equal(b.c.ueberwacher, 1);

// Liegen bleiben und die Nachfolger: was auf dem Vorhaben aufbaut, wird mit gesperrt statt durchgewinkt.
const nfText = '{"art":"liegen","ebene":"kriterien","diagnose":"K1 verlangt eine Animation, die unter Grenzen ausdrücklich ausgeschlossen ist.","nachfolger":{"weiter":false,"betroffen":["v-7"],"begruendung":"Die Profilseite braucht die Sitzung aus Nr. 3."}}';
const g1 = await lauf(nfText);
assert.equal(g1.art, 'liegen');
assert.deepEqual(g1.s, ['v-7'], 'der Nachfolger wird mit gesperrt');
assert.match(g1.post[1], /^🔎 Überwacher \(Abnahmekriterien\): /, 'die Ebene steht in der Meldung');
assert.match(g1.post.join('\n'), /warten deshalb auf dich: Nr\. 7/, 'der Arbeitsverlauf sagt, wer jetzt wartet');
const g2 = await lauf('{"art":"liegen","diagnose":"Das Vorhaben ist nicht sinnvoll, die Nachfolger hängen nicht daran.","nachfolger":{"weiter":true,"begruendung":"Sie sind unabhängig."}}');
assert.deepEqual(g2.s, [], 'unabhängige Nachfolger laufen weiter');

// Derselbe Rat noch einmal ist kein neuer Versuch, sondern der Beweis, dass es so nicht geht: dann liegen lassen.
const gl = await lauf(antwortText, true, {}, { ueberwacher: 1, ueberwacherRat: 'Stelle den Prüfbefehl auf npm run build um.' });
assert.equal(gl.art, 'liegen', 'derselbe Rat noch einmal lässt das Vorhaben liegen');
assert.match(gl.post[1], /Derselbe Rat noch einmal/, 'und sagt es auch');

// Prüfer abschalten: das Vorhaben läuft weiter und wird ungeprüft übernommen, statt liegen zu bleiben. Das Modell
// bekommt dafür den Grund des Anhaltens; nur wenn der Prüfer der Anlass war, gilt sein Urteil.
const prueferWhy = 'Der Prüfer sieht Abnahmekriterien nicht erfüllt: K1 scheitert, node nicht gefunden.';
const ausText = JSON.stringify(ausRoh);
const abschalten = (why) => new Promise((ok) => {
  const c = { ueberwacher: 0, itemId: 'v-3' }; const post = [];
  U.starten({
    haupt: haupt(ausText), pid: 'p1', c, folder, itemId: 'v-3', titel: 'Anmeldung', why,
    post: (t) => post.push(t), setNote: () => {}, aktiv: () => true,
    weiter: () => ok({ art: 'weiter', c, post }), liegen: () => ok({ art: 'liegen', c, post }),
    abschalten: (b, p) => ok({ art: 'abschalten', b, p, c, post }), zurueck: () => ok({ art: 'zurueck', c, post }),
  });
  setTimeout(() => ok({ art: 'nichts', c, post }), 500);
});
gesehen = '';
const ab1 = await abschalten(prueferWhy);
assert.equal(ab1.art, 'abschalten', 'der Prüfer wird für dieses Vorhaben abgeschaltet');
assert.match(ab1.b, /node ohne Pfad/, 'die Diagnose geht als Begründung mit');
assert.match(ab1.p, /Prüfung mit dem nackten Befehl entfällt/, 'samt der entfallenden Prüfung');
assert.match(gesehen, /du darfst ihn für dieses eine Vorhaben abschalten/, 'das Modell erfährt, dass es das darf');
assert.match(ab1.post[1], /^🔎 Überwacher \(Prüfer\): /, 'die Ebene steht in der Meldung');
assert.match(ab1.post[2], /^⏻ Er schaltet den Prüfer für dieses Vorhaben ab/, 'und die Folge wird genannt');
const ab2 = await abschalten('Ein Paket ist zweimal an der Abnahme gescheitert');
assert.equal(ab2.art, 'weiter', 'ohne Prüferfall wird aus dem Abschalten eine Nachbesserung, kein Freibrief');

// Der Prüfer bleibt aus: derselbe Rat noch einmal darf daraus kein Liegenlassen machen.
const ab3 = await new Promise((ok) => {
  const c = { ueberwacher: 1, ueberwacherRat: ausRoh.revision, itemId: 'v-3' }; const post = [];
  U.starten({
    haupt: haupt(ausText), pid: 'p1', c, folder, itemId: 'v-3', titel: 'Anmeldung', why: prueferWhy,
    post: (t) => post.push(t), setNote: () => {}, aktiv: () => true,
    weiter: () => ok({ art: 'weiter', c, post }), liegen: () => ok({ art: 'liegen', c, post }),
    abschalten: (b, p) => ok({ art: 'abschalten', b, p, c, post }), zurueck: () => ok({ art: 'zurueck', c, post }),
  });
  setTimeout(() => ok({ art: 'nichts', c, post }), 500);
});
assert.equal(ab3.art, 'abschalten', 'ein wiederholter Abschalt-Grund wird nicht zum Liegenlassen');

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
