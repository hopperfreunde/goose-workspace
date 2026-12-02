// Die Leiter wächst: aus einem echten Fehlschlag baut der Hüter eine fertige Stufe, die Gegenprobe prüft sie.
// Aufruf: node tools/bau.test.mjs
// Geprüft wird, dass nur offene Fehlerklassen gebaut werden, dass eine ehrliche Aufgabe auf die Leiter kommt, dass
// eine unsaubere Aufgabe abgelehnt und dann eine Zeit lang nicht wiederholt wird, und dass je Klasse nur eine Stufe
// entsteht. Der Modellaufruf ist gefälscht; die Gegenprobe läuft echt mit node.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'bau-daten-'));
process.env.GOOSE_PRUEFSTAND_DATEN = daten;
fs.mkdirSync(path.join(daten, 'aufgaben'), { recursive: true });

const bau = await import('../server/pruefstand/bau.ts');
const korb = await import('../server/pruefstand/korb.ts');
const aufgabe = await import('../server/pruefstand/aufgabe.ts');

const herkunft = 'Echter Fehlschlag im Projekt Blubber: der Umsetzer hat eine Zeitgrenze nicht beachtet und die Prüfung ist mit Zeitüberschreitung gescheitert, statt den Fehler zu melden.';
const vorschlag = (klasse, at) => ({ at, projekt: 'Blubber', paket: 'P02', kategorie: 'zeit', klasse, begruendung: 'Der Lauf endete in der Zeitgrenze, weil die Warteschleife nie abbrach.', vorschlagstext: 'Zeitgrenze beachten' });
const schreibVorschlag = (v) => fs.appendFileSync(path.join(daten, 'vorschlaege.jsonl'), JSON.stringify(v) + '\n', 'utf8');

// Die Antwort des Hüters: eine ehrliche kleine Aufgabe mit Hülle, Prüfdatei und Musterlösung.
const ehrlich = (id) => JSON.stringify({
  id, name: 'Alltag: Zeitgrenze', kurz: 'eine Warteschleife muss nach n Schritten aufgeben',
  herkunft, klasse: 'sollte-überschrieben-werden',
  text: '# Aufgabe\n\nSchreibe in src/warte.mjs eine Funktion warte(bis), die höchstens 5 Schritte lang wiederholt und danach einen Fehler mit dem Wort Zeitgrenze wirft.',
  dateien: { 'src/warte.mjs': "export function warte(bis) {\n  throw new Error('noch nicht umgesetzt');\n}\n" },
  pruefen: `import assert from 'node:assert/strict';
import { warte } from './src/warte.mjs';
try {
  assert.equal(warte(3), 3);
  assert.throws(() => warte(99), /Zeitgrenze/);
  console.log('PRUEFUNG BESTANDEN');
} catch (e) {
  console.log('FEHLER ' + e.message);
  process.exit(1);
}
`,
  loesung: { 'src/warte.mjs': 'export function warte(bis) {\n  if (bis > 5) throw new Error("Zeitgrenze erreicht");\n  return bis;\n}\n' },
});

// Eine unsaubere Aufgabe: die Prüfdatei besteht schon auf der Hülle – sie würde Punkte verschenken.
const faul = () => JSON.stringify({
  id: 'faulerfall', name: 'Faule Stufe', kurz: 'prüft nichts', herkunft, klasse: 'gleich',
  text: '# Aufgabe\n\nSchreibe irgendetwas in src/faul.mjs, die Prüfung besteht ohnehin und misst nichts.',
  dateien: { 'src/faul.mjs': "export const x = 1;\n" },
  pruefen: "console.log('PRUEFUNG BESTANDEN');\nprocess.exit(0);\n",
  loesung: { 'src/faul.mjs': "export const x = 2;\n" },
});

let antwort = ehrlich('zeitgrenze');
const haupt = {
  plannerContext: async () => ({ key: 'k', roles: [{ name: 'rolle-hueter' }, { name: 'rolle-planer' }] }),
  plannerChat: async () => antwort,
};

try {
  // B1: Ein Vorschlag ohne Stufe ist offen und wird gezählt.
  schreibVorschlag(vorschlag('zeitgrenze', '2026-12-02T10:00:00.000Z'));
  schreibVorschlag(vorschlag('zeitgrenze', '2026-12-02T11:00:00.000Z'));
  const o1 = bau.offene();
  assert.equal(o1.length, 1, 'genau eine offene Klasse');
  assert.equal(o1[0].klasse, 'zeitgrenze');
  assert.equal(o1[0].anzahl, 2, 'die Häufigkeit zählt die Vorfälle');

  // B2: Der Bau läuft durch, die Datei ist bewiesen und die Stufe spielt mit. Die Klasse kommt aus dem Vorschlag,
  // nicht aus der Antwort des Hüters.
  const b1 = await bau.baue(haupt);
  assert.equal(b1.ok, true, 'die ehrliche Aufgabe wird gebaut: ' + b1.text);
  const datei = path.join(daten, 'aufgaben', 'zeitgrenze.json');
  assert.equal(fs.existsSync(datei), true, 'die Aufgabendatei liegt im Korb');
  const j = JSON.parse(fs.readFileSync(datei, 'utf8'));
  assert.equal(j.klasse, 'zeitgrenze', 'die Fehlerklasse stammt aus dem Vorschlag');
  assert.equal(typeof j.nachweis?.stempel, 'string', 'die Datei trägt den Prüfstempel');
  const geladen = korb.laden().aufgaben.find((a) => a.id === 'zeitgrenze');
  assert.equal(!!geladen, true, 'die Aufgabe tritt mit an');
  assert.equal(geladen.beweis, true, 'der Stempel passt, die Stufe gilt als bewiesen');
  assert.equal(aufgabe.aufgaben().some((a) => a.id === 'zeitgrenze'), true);
  assert.equal(bau.offene().some((x) => x.klasse === 'zeitgrenze'), false, 'die Klasse ist jetzt abgedeckt');

  // B3: Eine nachträgliche Änderung an der Prüfdatei entwertet den Beweis – der Stempel passt nicht mehr.
  fs.writeFileSync(datei, JSON.stringify({ ...j, pruefen: j.pruefen.replace('99', '3') }, null, 2), 'utf8');
  assert.equal(korb.laden().aufgaben.find((a) => a.id === 'zeitgrenze')?.beweis, false, 'ohne passenden Stempel ist die Stufe unbewiesen');
  fs.writeFileSync(datei, JSON.stringify(j, null, 2), 'utf8'); // zurück für die weiteren Fälle

  // B4: Eine unsaubere Aufgabe wird abgelehnt und danach nicht sofort wieder versucht.
  antwort = faul();
  schreibVorschlag(vorschlag('faulklasse', '2026-12-02T12:00:00.000Z'));
  const b2 = await bau.baue(haupt);
  assert.equal(b2.ok, false, 'die faule Aufgabe kommt nicht auf die Leiter');
  assert.match(b2.text, /Gegenprobe/);
  assert.equal(fs.existsSync(path.join(daten, 'aufgaben', 'faulerfall.json')), false, 'nichts wird abgelegt');
  assert.equal(bau.offene().some((x) => x.klasse === 'faulklasse'), false, 'ein Fehlversuch wird eine Zeit lang nicht wiederholt');
  assert.equal(bau.versuche().some((v) => v.klasse === 'faulklasse' && v.ok === false), true, 'der Fehlversuch steht im Protokoll');

  // B5: Eine Antwort ohne JSON führt zu einer klaren Meldung statt zu einem Absturz.
  antwort = 'Ich habe leider keine Idee.';
  schreibVorschlag(vorschlag('ohneantwort', '2026-12-02T13:00:00.000Z'));
  const b3 = await bau.baue(haupt);
  assert.equal(b3.ok, false);
  assert.match(b3.text, /keine auswertbare Aufgabe/);

  // B6: Ohne offene Klasse gibt es nichts zu bauen – und die Antwort sagt das.
  const leer = await bau.baue(haupt, { klasse: 'gibtesnicht' });
  assert.equal(leer.ok, false);
  assert.match(leer.text, /Kein offener Fehlschlag/);

  console.log('Aufgabenbau: alle Prüfungen bestanden.');
} finally {
  fs.rmSync(daten, { recursive: true, force: true });
}
