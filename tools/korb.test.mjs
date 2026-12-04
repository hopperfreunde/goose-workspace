// Aufgabenkorb: die Leiter wächst aus echter Arbeit, ohne dass die Messlatte weich wird.
// Aufruf: node tools/korb.test.mjs
// Geprüft wird, dass eine Aufgabe aus JSON wirklich mitläuft, ein unfertiger Entwurf nicht, ein kaputter Eintrag die
// anderen nicht mitreißt, und dass nur Fälle vorgemerkt werden, die etwas über das Rezept sagen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'korb-daten-'));
process.env.GOOSE_PRUEFSTAND_DATEN = daten;
const ordner = path.join(daten, 'aufgaben');
fs.mkdirSync(ordner, { recursive: true });

const korb = await import('../server/pruefstand/korb.ts');
const ausFall = await import('../server/pruefstand/ausFall.ts');
const aufgabe = await import('../server/pruefstand/aufgabe.ts');

const herkunft = 'Echter Fehlschlag im Projekt Blubber: der Umsetzer hat eine Datei gelesen, die es nicht gab, und die Prüfung ist mit ENOENT gescheitert.';
// Ein Fall kommt nur auf die oberste Sprosse, wenn die Gegenprobe ihn belegt hat: der Stempel deckt Hüllen, Prüfdatei
// und Lösung ab. Hier wird er genauso gebildet wie in server/pruefstand/bau.ts.
const mitBeweis = (roh) => {
  const loesung = { 'src/lese.mjs': 'export function lies(p) { return p; }\n' };
  const stempel = korb.stempel({
    dateien: Object.fromEntries(Object.entries(roh.dateien).map(([k, w]) => [k, String(w)])),
    pruefdateien: {}, pruefen: String(roh.pruefen).trim(), loesung,
  });
  return { ...roh, loesung, nachweis: { at: new Date().toISOString(), stempel } };
};
const aufgabeJson = (o = {}) => ({
  id: 'pfadfall', name: 'Alltag: fehlender Pfad', kurz: 'eine Datei fehlt und muss gemeldet werden',
  herkunft, text: '# Aufgabe\n\nSchreibe eine Funktion, die eine fehlende Datei erkennt und den Pfad in der Meldung nennt, statt zu raten.',
  dateien: { 'src/lese.mjs': 'export function lies(p) { throw new Error("noch nicht umgesetzt"); }\n' },
  pruefen: "console.log('PRUEFUNG BESTANDEN');\nprocess.exit(0);\n",
  ...o,
});
const schreib = (name, inhalt) => fs.writeFileSync(path.join(ordner, name), typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt, null, 2), 'utf8');

try {
  // K1: Eine bewiesene Aufgabe aus JSON tritt mit an – ohne Codeänderung, als gewachsene Stufe erkennbar
  schreib('pfadfall.json', mitBeweis(aufgabeJson()));
  const liste = aufgabe.aufgaben();
  assert.equal(liste.some((a) => a.id === 'pfadfall'), true, 'die Aufgabe aus dem Korb gehört zur Leiter');
  assert.equal(aufgabe.feste().some((a) => a.id === 'pfadfall'), false, 'sie ist nicht eingebaut');
  const anzeige = korb.laden();
  assert.deepEqual(anzeige.abgelehnt, [], 'ein gültiger Eintrag wird nicht abgelehnt');
  const stand = (await import('../server/pruefstand/index.ts'));
  const zeile = stand.aufgabenListe().find((a) => a.id === 'pfadfall');
  assert.equal(zeile?.quelle, 'datei', 'die Anzeige nennt die Herkunft der Stufe');
  assert.equal(stand.aufgabenListe().find((a) => a.id === 'einfach')?.quelle, 'fest', 'die eingebauten Stufen bleiben fest');
  assert.deepEqual(aufgabe.ohneHerkunft(), [], 'jede Stufe hat eine Herkunft aus echter Arbeit');

  // K2: Ein Entwurf wird noch nicht gespielt. Er steht getrennt und hält den Lauf nicht auf.
  schreib('entwurf.json', aufgabeJson({ id: 'nochoffen', entwurf: true, name: 'Entwurf: nochoffen', kurz: 'Noch zu beschreiben', grund: 'aus dem Vorschlagskorb vom 2026-12-02' }));
  const k2 = korb.laden();
  assert.equal(k2.aufgaben.some((a) => a.id === 'nochoffen'), false, 'ein Entwurf ist keine Aufgabe');
  assert.equal(k2.entwuerfe.some((e) => e.slug === 'nochoffen'), true, 'der Entwurf wird getrennt geführt');
  assert.equal(aufgabe.aufgaben().some((a) => a.id === 'nochoffen'), false, 'der Lauf sieht den Entwurf nicht');

  // K3: Ein kaputter Eintrag wird genannt und fällt weg – die anderen bleiben gültig
  schreib('kaputt.json', '{ das ist kein JSON');
  schreib('ohneherkunft.json', aufgabeJson({ id: 'ohneherkunft', herkunft: 'zu knapp' }));
  schreib('ohnepruefung.json', aufgabeJson({ id: 'ohnepruefung', pruefen: "console.log('fertig');\n" }));
  schreib('boeserpfad.json', aufgabeJson({ id: 'boeserpfad', dateien: { '../ausbruch.mjs': 'x' } }));
  const k3 = korb.laden();
  const gruende = new Map(k3.abgelehnt.map((x) => [x.datei, x.grund]));
  assert.match(gruende.get('kaputt.json') || '', /kein gültiges JSON/);
  assert.match(gruende.get('ohneherkunft.json') || '', /Herkunft/);
  assert.match(gruende.get('ohnepruefung.json') || '', /meldet kein Ergebnis/);
  assert.match(gruende.get('boeserpfad.json') || '', /unzulässiger Dateipfad/);
  assert.equal(k3.aufgaben.some((a) => a.id === 'pfadfall'), true, 'der gültige Eintrag bleibt auf der Leiter');
  for (const n of ['kaputt.json', 'ohneherkunft.json', 'ohnepruefung.json', 'boeserpfad.json']) fs.rmSync(path.join(ordner, n));

  // K4: Nur messbare Fälle kommen in den Vorschlagskorb. Umgebung und unklare Anforderung sagen nichts über das Rezept.
  const umgebung = ausFall.ausEskalation({ projekt: 'Blubber', paket: 'P02', kategorie: 'umgebung', begruendung: 'node fehlt im Prüfbefehl des Pakets' });
  assert.equal(umgebung.ok, false, 'ein fehlendes Werkzeug wird nicht vorgemerkt');
  assert.match(umgebung.grund, /Werkzeug/);
  const unklar = ausFall.ausEskalation({ projekt: 'Blubber', kategorie: 'anforderung_unklar', begruendung: 'das Ziel war mehrdeutig beschrieben' });
  assert.equal(unklar.ok, false, 'eine unklare Anforderung wird nicht vorgemerkt');
  const ohne = ausFall.ausEskalation({ projekt: 'Blubber', kategorie: 'dateiliste_falsch' });
  assert.equal(ohne.ok, false, 'ohne Begründung ist der Fall nicht nachvollziehbar');

  // K5: Ein messbarer Fall landet genau einmal im Korb, auch wenn dieselbe Eskalation mehrfach gemeldet wird
  const erst = ausFall.ausEskalation({ projekt: 'Blubber', paket: 'P02', kategorie: 'dateiliste_falsch', begruendung: 'der Umsetzer brauchte src/preis.mjs, das nicht in seiner Dateiliste stand', vorschlagstext: 'Dateilisten im Plan vollständig angeben' });
  assert.equal(erst.ok, true);
  assert.equal(erst.klasse, 'pfad');
  const nochmal = ausFall.ausEskalation({ projekt: 'Blubber', paket: 'P03', kategorie: 'dateiliste_falsch', begruendung: 'derselbe Fehler im nächsten Paket' });
  assert.equal(nochmal.ok, false, 'dieselbe Klasse im selben Projekt zählt einmal');
  const anderesProjekt = ausFall.ausEskalation({ projekt: 'Jarvis', kategorie: 'dateiliste_falsch', begruendung: 'der Umsetzer brauchte eine Datei außerhalb seiner Liste' });
  assert.equal(anderesProjekt.ok, true, 'in einem anderen Projekt ist es ein eigener Fall');
  const gemerkt = korb.vorschlaege(10);
  assert.equal(gemerkt.length, 2, 'zwei Vorschläge, keine Dubletten');
  assert.equal(gemerkt.some((v) => v.klasse === 'pfad' && v.projekt === 'Blubber'), true);

  // K6: Aus einem Vorschlag entsteht auf Knopfdruck ein Entwurf – und der wird nicht gespielt
  const v = gemerkt.find((x) => x.projekt === 'Blubber');
  assert.ok(v, 'der Blubber-Fall liegt im Korb');
  const slug = ausFall.slugFuer(v);
  assert.match(slug, /^[a-z0-9][a-z0-9-]*$/, 'der Name des Entwurfs ist lesbar und stabil');
  const angelegt = korb.entwurfAnlegen(slug, v);
  assert.equal(angelegt.ok, true, 'der Entwurf wird angelegt');
  const nachher = korb.laden();
  assert.equal(nachher.entwuerfe.some((e) => e.slug === slug), true, 'er steht bei den Entwürfen');
  assert.equal(nachher.aufgaben.some((a) => a.id === slug), false, 'er tritt noch nicht mit an');
  const doppelt = korb.entwurfAnlegen(slug, v);
  assert.equal(doppelt.ok, false, 'derselbe Entwurf wird nicht zweimal angelegt');
  const weg = korb.entwurfEntfernen(slug);
  assert.equal(weg.ok, true);
  assert.equal(korb.laden().entwuerfe.some((e) => e.slug === slug), false, 'nach dem Entfernen ist dieser Entwurf weg');

  // K7: Nur bekannte Kategorien zählen; eine erfundene wird nicht stillschweigend übernommen
  const fremd = ausFall.ausEskalation({ projekt: 'Blubber', kategorie: 'irgendwas', begruendung: 'eine Kategorie, die es nicht gibt' });
  assert.equal(fremd.ok, false);
  assert.match(fremd.grund, /unbekannte Kategorie/);

  // K8: Die Leiter wächst nicht mit jedem Fall. Die oberste Sprosse ist ein Platz: sie trägt den jüngsten bewiesenen
  // echten Fall, die eingebaute Stufe «bestand» ist nur sein Platzhalter. Weitere Fälle warten mit Grund, statt einen
  // siebten und achten Durchgang zu bezahlen, der ohnehin von jeder Fassung bestanden wird.
  const alt = mitBeweis(aufgabeJson({ id: 'fall-alt', name: 'Alltag: alter Fall' }));
  const neu = mitBeweis(aufgabeJson({ id: 'fall-neu', name: 'Alltag: neuer Fall' }));
  schreib('fall-alt.json', alt);
  schreib('fall-neu.json', neu);
  // Die Dateizeit entscheidet, wer oben steht; im Test wird sie gesetzt, damit das Ergebnis nicht von der Uhr abhängt.
  const spaeter = (min) => new Date(Date.now() + min * 60000);
  fs.utimesSync(path.join(ordner, 'fall-alt.json'), spaeter(30), spaeter(30));
  fs.utimesSync(path.join(ordner, 'fall-neu.json'), spaeter(60), spaeter(60));
  const l = aufgabe.leiter();
  assert.equal(l.aufgaben.length, 6, 'die Leiter hat sechs Stufen – ein echter Fall ersetzt die oberste, er kommt nicht dazu');
  assert.equal(l.oben.id, 'fall-neu', 'oben steht der jüngste bewiesene Fall');
  assert.deepEqual(l.aufgaben.map((a) => a.id).slice(-1), ['fall-neu']);
  assert.equal(l.aufgaben.some((a) => a.id === 'bestand'), false, 'die eingebaute Stufe ist nur der Platzhalter');
  const wartend = new Map(l.wartet.map((w) => [w.id, w.grund]));
  assert.match(wartend.get('fall-alt') || '', /bewiesen/, 'der ältere bewiesene Fall wartet mit Grund');
  assert.equal(l.aufgaben.some((a) => a.id === 'pfadfall'), false, 'nur die oberste Sprosse ist für den Korb frei');
  assert.match(wartend.get('pfadfall') || '', /bewiesen/, 'die ältere bewiesene Stufe wartet, sie ist nicht verworfen');
  schreib('unbewiesen.json', aufgabeJson({ id: 'unbewiesen', name: 'Unbewiesen: ohne Gegenprobe' }));
  assert.match(new Map(aufgabe.leiter().wartet.map((w) => [w.id, w.grund])).get('unbewiesen') || '', /Gegenprobe/, 'ein unbewiesener Fall steht nicht oben');
  fs.rmSync(path.join(ordner, 'unbewiesen.json'));
  assert.equal(aufgabe.feste().some((a) => a.id === 'fall-neu'), false, 'ein Fall aus dem Korb bleibt gewachsen, nicht eingebaut');
  fs.rmSync(path.join(ordner, 'fall-alt.json'));
  fs.rmSync(path.join(ordner, 'fall-neu.json'));
  fs.rmSync(path.join(ordner, 'pfadfall.json'));
  assert.equal(aufgabe.leiter().oben.id, 'bestand', 'ohne echten Fall steht wieder der Platzhalter oben');

  console.log('Aufgabenkorb: alle Prüfungen bestanden.');
} finally {
  fs.rmSync(daten, { recursive: true, force: true });
}
