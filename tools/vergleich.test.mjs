// Die Messung entscheidet den Weg mit: node tools/vergleich.test.mjs
// Der Prüfstand stellt neben jede Rezeptfassung einen einzelnen Agenten (Profil Standard). Diese Prüfung hält fest,
// dass daraus eine Regel wird: solange der Einzelgänger bei gleicher Qualität billiger ist, gilt der Standardweg, und
// die Aufteilung wird nur vorgeschlagen, wenn eine Messung ihr einen Vorsprung belegt. Ebenso wichtig ist der
// umgekehrte Fall: gewinnt die Aufteilung, muss sie auch wieder vorgeschlagen werden.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROBE = fs.mkdtempSync(path.join(os.tmpdir(), 'vergleich-'));
process.env.GOOSE_PRUEFSTAND_DATEN = PROBE;

const vergleich = await import('../server/vergleich.ts');
const profile = await import('../server/profile.ts');

// Eine gemessene Stufe. Tokens werden je Aufgabe nicht einzeln geführt; bei gleichen Punkten entscheidet die Dauer.
const stufe = (id, name, punkte, dauer) => ({ id, name, ok: true, punkte, dauer, versuche: 1, pakete: 1 });
const lauf = (at, ist, solo, aIst, aSolo) => ({
  at, key: 'k', quelle: 'test', automatisch: true, gewaehlt: '',
  ergebnisse: [
    { variante: 'Jetzige Fassung', slug: 'ist', herkunft: 'jetzt', ok: true, punkte: ist.punkte, dauer: ist.dauer, versuche: 6, pakete: 6, treffer: 6, tokens: ist.tokens, aufgaben: aIst },
    { variante: 'Ein Agent allein (Profil Standard)', slug: 'solo', herkunft: 'vergleich', ok: true, punkte: solo.punkte, dauer: solo.dauer, versuche: 6, pakete: 0, treffer: 6, tokens: solo.tokens, aufgaben: aSolo },
  ],
});
const schreibe = (reihen) => fs.writeFileSync(path.join(PROBE, 'laeufe.jsonl'), reihen.map((r) => JSON.stringify(r) + '\n').join(''), 'utf8');

// V1: Ohne Messung gibt es keinen Vergleich – und ohne Vergleich keine Aufteilung als Vorschlag. Vorher trug die
// Daumenregel «viele Schritte, viele Tokens» die Aufteilung in jedes große Vorhaben, ohne dass sie je gemessen war.
fs.rmSync(path.join(PROBE, 'laeufe.jsonl'), { force: true });
let l = vergleich.lage();
assert.equal(l.gemessen, false, 'ohne Messung ist nichts gemessen');
assert.equal(vergleich.aufteilungLohnt('klein'), false, 'ohne Beleg keine Aufteilung');
assert.match(vergleich.satz(), /keine Vergleichsmessung/, 'der Einschätzer erfährt, dass die Messung fehlt');
const grossesVorhaben = { schaetzung: { machbarkeit: 'machbar', problemrisiko: 0.2, schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } } };
assert.equal(profile.vorschlag(grossesVorhaben), 'standard', 'groß allein macht noch keine Aufteilung');
assert.equal(profile.effektiv({ ...grossesVorhaben, schaetzung: { ...grossesVorhaben.schaetzung, weg: 'ablauf' } }), 'deep', 'ein sehr großes Vorhaben darf der Einschätzer als Aufteilung versuchen');

// V2: Der Einzelgänger ist gleich gut, schneller und deutlich billiger – der Regelfall der Messung vom 4. Dezember.
const aIst = [stufe('einfach', 'Leicht', 93, 48000), stufe('schwer', 'Schwer', 86, 100000), stufe('bestand', 'Bestand', 90, 79000)];
const aSolo = [stufe('einfach', 'Leicht', 94, 16000), stufe('schwer', 'Schwer', 93, 46000), stufe('bestand', 'Bestand', 94, 32000)];
schreibe([lauf('2026-12-04T10:00:00Z', { punkte: 531, tokens: 1349856, dauer: 471604 }, { punkte: 562, tokens: 488292, dauer: 154756 }, aIst, aSolo)]);
l = vergleich.lage();
assert.equal(l.gemessen, true, 'die Messung wird gelesen');
assert.equal(l.laeufe, 1, 'ein Lauf, ein Vergleich');
assert.equal(l.sieger, 'solo', 'der Einzelgänger liegt vorn');
assert.ok(l.ersparnis > 50, 'die Ersparnis wird ausgerechnet: ' + l.ersparnis);
assert.ok(l.aufgaben.every((a) => a.sieger === 'solo'), 'jede Stufe geht an den Einzelgänger');
assert.match(l.text, /Ein Agent allein/, 'der Satz für die Anzeige nennt beide Seiten');
assert.match(vergleich.kurz(), /billiger/, 'die Kurzzeile nennt den Aufwand');
assert.match(vergleich.satz(), /Nimm "ablauf" nur/, 'der Einschätzer bekommt eine Regel, keine Zahl');

// V3: Die Regel greift auch dort, wo die alte Daumenregel «deep» gesagt hätte.
assert.equal(vergleich.aufteilungLohnt('klein'), false, 'kein Beleg für die Aufteilung');
assert.equal(profile.vorschlag(grossesVorhaben), 'standard', 'trotz acht Schritten Standard');
assert.equal(profile.effektiv({ schaetzung: { weg: 'ablauf', schritte: Array(3).fill({}), kosten: { tokensMax: 100000 } } }), 'standard', 'der Einschätzer darf die Messung nicht überstimmen');
assert.match(profile.grund({ schaetzung: { weg: 'ablauf', schritte: [], kosten: { tokensMax: 1000 } } }), /die Messung rät ab/, 'die Anzeige sagt, warum es Standard bleibt');
assert.equal(profile.effektiv({ schaetzung: { weg: 'direkt', schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } } }), 'standard', 'auch ein großes Vorhaben bleibt beim Einzelagenten, wenn der Einschätzer das sagt');
// Die Wahl des Menschen steht über allem: sie wird nie überschrieben.
assert.equal(profile.effektiv({ profil: 'deep', schaetzung: { weg: 'direkt' } }), 'deep', 'eine eigene Wahl gilt');
assert.equal(profile.grund({ profil: 'deep', schaetzung: {} }), '', 'bei eigener Wahl braucht es keine Begründung');

// V4: Der umgekehrte Fall. Besteht die Aufteilung mehr, muss sie wieder Vorschlag werden – sonst wäre die Regel eine
// Voreingenommenheit und keine Messung. Beurteilt wird getrennt je Klasse: hier gewinnt sie bei den gewöhnlichen Stufen
// und bei der großen, teilbaren Aufgabe.
const bIst = [stufe('einfach', 'Leicht', 98, 40000), stufe('schwer', 'Schwer', 97, 90000), stufe('verbund', 'Groß: fünf Pakete', 96, 120000)];
const bSolo = [stufe('einfach', 'Leicht', 70, 30000), stufe('schwer', 'Schwer', 50, 80000), stufe('verbund', 'Groß: fünf Pakete', 55, 90000)];
schreibe([lauf('2026-12-05T10:00:00Z', { punkte: 291, tokens: 900000, dauer: 250000 }, { punkte: 175, tokens: 700000, dauer: 200000 }, bIst, bSolo)]);
l = vergleich.lage();
assert.equal(l.sieger, 'aufteilung', 'jetzt liegt die Aufteilung vorn');
assert.equal(vergleich.aufteilungLohnt('klein'), true, 'die Aufteilung ist belegt');
assert.equal(vergleich.aufteilungLohnt('gross'), true, 'auch für die große Klasse ist sie belegt');
assert.equal(profile.vorschlag(grossesVorhaben), 'deep', 'und wird für große Vorhaben wieder vorgeschlagen');
assert.equal(profile.effektiv({ schaetzung: { weg: 'ablauf', schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } } }), 'deep', 'der Einschätzer darf sie wieder wählen');
assert.match(profile.grund({ schaetzung: { weg: 'ablauf', wegGrund: 'fünf Pakete', schritte: [], kosten: { tokensMax: 900000 } } }), /fünf Pakete/, 'der Grund des Einschätzers steht in der Anzeige');

// V5: Nur die jüngsten Läufe zählen, und nur Läufe mit beiden Seiten. Ein Lauf ohne Einzelgänger ist kein Vergleich,
// eine alte Messung sagt nichts über den heutigen Rezeptstand.
const ohneSolo = { at: '2026-12-06T10:00:00Z', ergebnisse: [{ slug: 'ist', ok: true, punkte: 500, tokens: 1, dauer: 1, aufgaben: aIst }] };
const siegSolo = (at) => lauf(at, { punkte: 531, tokens: 1349856, dauer: 471604 }, { punkte: 562, tokens: 488292, dauer: 154756 }, aIst, aSolo);
schreibe([
  lauf('2026-12-01T10:00:00Z', { punkte: 195, tokens: 900000, dauer: 130000 }, { punkte: 120, tokens: 700000, dauer: 110000 }, bIst, bSolo),
  ohneSolo,
  siegSolo('2026-12-06T10:00:00Z'), siegSolo('2026-12-07T10:00:00Z'), siegSolo('2026-12-08T11:00:00Z'),
]);
l = vergleich.lage();
assert.equal(l.laeufe, 3, 'der Lauf ohne Einzelgänger zählt nicht mit, und älter als drei Läufe zählt nicht');
assert.equal(l.sieger, 'solo', 'der jüngste Vergleich entscheidet');
assert.equal(l.aufgaben.length, 3, 'die Aufgaben der jüngsten Messung geben die Liste vor');

// V6: Gemischt – eine Stufe für den Einzelgänger (gleiche Punkte, viel schneller), eine für die Aufteilung. Bei
// Gleichstand der Zahl entscheidet die Mehrheit der Stufen, nicht das Bauchgefühl.
const mIst = [stufe('einfach', 'Leicht', 94, 50000), stufe('schwer', 'Schwer', 88, 120000)];
const mSolo = [stufe('einfach', 'Leicht', 94, 13000), stufe('schwer', 'Schwer', 80, 40000)];
schreibe([lauf('2026-12-08T10:00:00Z', { punkte: 182, tokens: 1000000, dauer: 200000 }, { punkte: 174, tokens: 600000, dauer: 120000 }, mIst, mSolo)]);
l = vergleich.lage();
assert.equal(l.aufgaben.find((a) => a.id === 'einfach').sieger, 'solo', 'gleich gut, aber viermal so schnell');
assert.equal(l.aufgaben.find((a) => a.id === 'schwer').sieger, 'aufteilung', 'hier besteht die Aufteilung mehr');
assert.equal(l.sieger, 'gleich', 'ein Gleichstand bleibt ein Gleichstand');
assert.equal(vergleich.aufteilungLohnt('klein'), false, 'ohne Mehrheit keine Aufteilung');

// V7: Auch die große Klasse kann der Einzelgänger gewinnen. Dann fällt die Aufteilung weg, egal wie groß das Vorhaben
// ist und ob der Einschätzer sie verlangt. Das war die letzte Lücke: «groß und teilbar» allein galt bisher als
// Erlaubnis, obwohl für genau diese Klasse eine Messung vorlag.
const gIst = [stufe('einfach', 'Leicht', 94, 13000), stufe('verbund', 'Groß: fünf Pakete', 80, 260000)];
const gSolo = [stufe('einfach', 'Leicht', 95, 12000), stufe('verbund', 'Groß: fünf Pakete', 93, 90000)];
schreibe([lauf('2026-12-09T10:00:00Z', { punkte: 174, tokens: 1000000, dauer: 300000 }, { punkte: 188, tokens: 600000, dauer: 120000 }, gIst, gSolo)]);
assert.equal(vergleich.urteil('gross'), 'solo', 'gemessen und für den Einzelgänger entschieden');
assert.equal(vergleich.aufteilungLohnt('gross'), false, 'die Aufteilung ist für diese Klasse widerlegt');
assert.match(vergleich.satz(), /widerlegt/, 'der Einschätzer liest die Folge, nicht nur die Zahl');
assert.equal(profile.effektiv({ schaetzung: { weg: 'ablauf', schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } } }), 'standard',
  'auch ein großes Vorhaben bleibt beim Einzelagenten, wenn die Messung die Aufteilung widerlegt');
assert.match(profile.grund({ schaetzung: { weg: 'ablauf', schritte: Array(8).fill({}), kosten: { tokensMax: 900000 } } }), /die Messung rät ab/,
  'die Anzeige nennt die Messung als Grund');

// V8: «Ein Agent» heißt nicht automatisch «Standard». Eine winzige, risikoarme Korrektur bleibt beim billigeren
// Quick Fix, auch wenn der Einschätzer «direkt» gesagt hat. Vorher fiel sie auf Standard zurück, weil das Feld «weg»
// seit jeder Einschätzung gesetzt ist und die Regel es als feste Wahl las.
const kleinigkeit = { schaetzung: { machbarkeit: 'machbar', problemrisiko: 0.05, schritte: Array(1).fill({}), kosten: { tokensMax: 20000 }, weg: 'direkt' } };
assert.equal(profile.effektiv(kleinigkeit), 'quick', 'eine Kleinigkeit geht an Quick Fix, nicht an Standard');
assert.match(profile.grund(kleinigkeit), /Klein und risikoarm/, 'die Anzeige nennt den Grund für Quick Fix');
assert.equal(profile.effektiv({ ...kleinigkeit, profil: 'deep' }), 'deep', 'eine eigene Wahl steht weiterhin über der Regel');

// V9: Der Weg ist Teil der Einschätzung, nicht nur der ersten Antwort. Trägt der Nutzer eine Nachbesserung nach, die
// aus einer Kleinigkeit ein großes Vorhaben macht, darf der Einschätzer den Weg neu setzen – und umgekehrt.
const planner = await import('../server/planner.ts');
const preis = () => ({ in: 0, out: 0, known: true });
let e = planner.reassess({ weg: 'direkt', schritte: Array(1).fill({ titel: 'a', rolle: 'r', ein: [1, 1], aus: [1, 1] }), problemrisiko: 0.05, kosten: { tokensMax: 1000 } },
  { bewertung: { weg: 'ablauf', wegGrund: 'fünf unabhängige Pakete', schritte: Array(8).fill({ titel: 'b', rolle: 'r', tokens_ein: [1, 1], tokens_aus: [1, 1] }) } }, [], preis, 'test');
assert.equal(e.weg, 'ablauf', 'die Nachbesserung darf den Weg auf Aufteilung stellen');
assert.equal(e.wegGrund, 'fünf unabhängige Pakete', 'der Grund wird mitgeführt');
e = planner.reassess(e, { bewertung: { weg: 'direkt' } }, [], preis, 'test');
assert.equal(e.weg, 'direkt', 'und wieder zurück');
assert.equal(e.wegGrund, undefined, 'ein alter Grund bleibt nicht an einem Direktlauf hängen');
e = planner.reassess({ weg: 'ablauf', wegGrund: 'viele Pakete', schritte: [] }, { bewertung: { machbarkeit: 'machbar' } }, [], preis, 'test');
assert.equal(e.weg, 'ablauf', 'ohne Angabe bleibt der bisherige Weg erhalten');
// Der Einschätzer liest die Messung auch im Gespräch über eine Nachbesserung, nicht nur bei der ersten Einschätzung.
const gespraech = planner.buildDiscussMessages({ id: 'v-1', titel: 'T', art: 'feature', status: 'offen', schaetzung: { weg: 'direkt' } }, '', [], 'mehr', [], 'Test', true);
assert.match(gespraech[0].content, /WAS DER PRÜFSTAND ZUM WEG GEMESSEN HAT/, 'die Messung steht im Systemprompt des Gesprächs');
assert.match(gespraech[0].content, /"weg":"direkt" oder "ablauf"/, 'der Einschätzer darf den Weg neu setzen');

fs.rmSync(PROBE, { recursive: true, force: true });
console.log('vergleich.test: alle Fälle bestanden');
