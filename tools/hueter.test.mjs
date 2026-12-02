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

// K8: Ein ganzer Rezeptsatz in Bewährung. Übernommen werden oft zwei oder drei Dateien zugleich, bewertet kann aber
// immer nur eine Fassung werden: sonst lässt sich Ursache und Wirkung nicht mehr trennen. Die übrigen warten, und die
// Uhr der laufenden Messung startet durch eine weitere Übernahme nicht neu.
{
  const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-satz-'));
  process.env.GOOSE_WERKSTATT_DATEN = daten;
  const t3 = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-satz-lauf-'));
  // Ohne angelegte Werkstatt gibt es keine Rezepte zu bewähren; deshalb hier die Vorlage spiegeln.
  const werkstatt = await import('../server/werkstatt.ts');
  const quelle = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-satz-quelle-'));
  fs.cpSync(new URL('../server/vorlagen', import.meta.url), quelle, { recursive: true });
  fs.mkdirSync(path.join(quelle, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(quelle, 'scripts', 'agentctl.py'), '# Werkzeug\n', 'utf8');
  werkstatt.oeffnen(quelle);
  hueter.merkeFassung({ folders: [t3], key: 'subrecipes/umsetzer', von: 1, nach: 2, rolle: 'umsetzer', grund: 'Prüfstand: Probe' });
  const sDatei = path.join(daten, 'hueter', 'stand.json');
  const vorher = JSON.parse(fs.readFileSync(sDatei, 'utf8'));
  hueter.merkeFassung({ folders: [t3], key: 'subrecipes/pruefer', von: 4, nach: 5, rolle: 'pruefer', grund: 'Prüfstand: Probe' });
  const b = hueter.bewaehrung();
  assert.equal(b.jetzt.key, 'subrecipes/umsetzer', 'die erste Fassung wird gemessen');
  assert.equal(b.wartend.length, 1, 'die zweite wartet');
  assert.equal(b.wartend[0].key, 'subrecipes/pruefer');
  assert.equal(JSON.parse(fs.readFileSync(sDatei, 'utf8')).seitAenderung, vorher.seitAenderung,
    'eine weitere Übernahme startet die Uhr der laufenden Messung nicht neu');
  // Ist die Messung frei, rückt die wartende Fassung nach – mit frischer Uhr.
  const st = JSON.parse(fs.readFileSync(sDatei, 'utf8'));
  fs.writeFileSync(sDatei, JSON.stringify({ ...st, offenRezept: null, warteschlange: st.warteschlange }, null, 2) + '\n');
  await hueter.nachLauf({ folders: [t3], post: () => {}, rolle: 'rolle-hueter', chat: async () => '' });
  const danach = hueter.bewaehrung();
  assert.equal(danach.jetzt.key, 'subrecipes/pruefer', 'danach ist die wartende Fassung an der Reihe');
  assert.equal(danach.wartend.length, 0, 'die Warteschlange ist leer');
  fs.rmSync(t3, { recursive: true, force: true });
  fs.rmSync(daten, { recursive: true, force: true });
}

// K9: Eine Bewährung nach zwei Läufen ist keine Messung. Vorher sprang eine Fassung schon nach zwei Versuchen
// zurück, sobald einer scheiterte – bei vorher 75 Prozent sah das wie ein Rückfall um 25 Punkte aus, obwohl es ein
// einziger unglücklicher Lauf war. Jetzt entscheidet ein einseitiger Test: erst wenn so wenige Erfolge unter einer
// unveränderten Fassung unwahrscheinlich sind, gilt der Rückfall als belegt.
{
  assert.equal(hueter.MINDESTVERSUCHE, 3, 'drei Versuche sind das Minimum');
  assert.equal(hueter.IRRTUM, 0.1, 'zehn Prozent Irrtumswahrscheinlichkeit');
  assert.equal(hueter.rueckfallBelegt(0.75, 1, 3), false, 'ein Fehlschlag von drei ist kein Rückfall');
  assert.equal(hueter.rueckfallBelegt(0.75, 0, 3), true, 'drei Fehlschläge von drei sind einer');
  assert.equal(hueter.rueckfallBelegt(1, 2, 3), true, 'bei einer lückenlosen Quote ist schon ein Fehlschlag auffällig');
  assert.equal(hueter.rueckfallBelegt(0.5, 1, 6), false, 'zwei Fehlschläge von sechs sind bei 50 Prozent normal');
  assert.equal(hueter.rueckfallBelegt(0.5, 0, 6), true, 'sechs Fehlschläge von sechs sind keiner');
  assert.equal(hueter.rueckfallBelegt(0.29, 0, 3), false, 'bei 29 Prozent brauchen drei Fehlschläge mehr Beweise');
  assert.ok(hueter.HOECHSTVERSUCHE > hueter.MINDESTVERSUCHE, 'die Geduld ist länger als das Minimum');
}

// K10: Eine Bewährung gehört zu der Fassung, die gerade die Datei ist. Wird inzwischen weitergeschrieben oder
// zurückgesetzt, ist die Messung gegenstandslos – sie würde sonst eine neuere Fassung mit zurücknehmen, die niemand
// gemessen hat. Außerdem gilt für Rezepte dieselbe Zufallsschwelle wie für die Zahlen: ein einzelner Fehlschlag bei
// drei Versuchen ist kein Rückfall.
{
  const werkstatt = await import('../server/werkstatt.ts');
  const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-veraltet-'));
  process.env.GOOSE_WERKSTATT_DATEN = daten;
  const quelle = fs.mkdtempSync(path.join(os.tmpdir(), 'hueter-veraltet-quelle-'));
  fs.cpSync(new URL('../server/vorlagen', import.meta.url), quelle, { recursive: true });
  fs.mkdirSync(path.join(quelle, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(quelle, 'scripts', 'agentctl.py'), '# Werkzeug\n', 'utf8');
  werkstatt.oeffnen(quelle);
  const key = 'profile/standard';
  const alt = werkstatt.lies(key);
  const r2 = werkstatt.schreiben(key, alt + '\n', { grund: 'Fassung 2' });
  assert.equal(r2.nach, 2);
  hueter.merkeFassung({ folders: [], key, von: 1, nach: 2, rolle: 'umsetzer', grund: 'Prüfstand: Probe' });
  assert.equal(hueter.bewaehrung().jetzt.nach, 2, 'die frische Fassung steht unter Bewährung');
  // Inzwischen schreibt jemand weiter: die Bewährung zeigt nicht mehr auf die geltende Fassung.
  const r3 = werkstatt.schreiben(key, (werkstatt.lies(key) || '') + '\n', { grund: 'Fassung 3' });
  assert.equal(r3.nach, 3);
  assert.equal(hueter.bewaehrung().jetzt, null, 'die überholte Bewährung fällt weg');
  assert.equal(JSON.parse(fs.readFileSync(path.join(daten, 'hueter', 'stand.json'), 'utf8')).offenRezept.nach, 2,
    'in der Datei steht sie noch, bis der nächste Lauf aufräumt');
  await hueter.nachLauf({ folders: [], post: () => {}, rolle: 'rolle-hueter', chat: async () => '' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(daten, 'hueter', 'stand.json'), 'utf8')).offenRezept, null,
    'der nächste Lauf räumt den überholten Eintrag weg');
  // Dieselbe Regel für die Warteschlange: auch dort zählt nur die geltende Fassung.
  hueter.merkeFassung({ folders: [], key, von: 2, nach: 3, rolle: 'umsetzer', grund: 'Prüfstand: Probe' });
  hueter.merkeFassung({ folders: [], key: 'subrecipes/pruefer', von: 1, nach: 2, rolle: 'pruefer', grund: 'Prüfstand: Probe' });
  assert.equal(hueter.bewaehrung().wartend.length, 1, 'die wartende Fassung ohne Vorgeschichte bleibt');
  assert.equal(hueter.bewaehrung().wartend[0].key, 'subrecipes/pruefer');
  // Rezeptschwelle: Ein prozentualer Abstand beweist nichts. Bei 75 Prozent sind drei Fehlschläge in Folge ein
  // Rückfall, einer nicht. Bei der echten Quote von 29 Prozent braucht es mehr: dort ist auch eine gute Fassung
  // dreimal hintereinander erfolglos, erst sieben Fehlschläge in Folge sind mehr als der Zufall erklärt.
  assert.equal(hueter.rueckfallBelegt(0.75, 2, 3), false, 'ein Fehlschlag von drei ist kein Rückfall');
  assert.equal(hueter.rueckfallBelegt(0.75, 0, 3), true, 'drei Fehlschläge von drei sind einer');
  assert.equal(hueter.rueckfallBelegt(0.29, 0, 3), false, 'bei niedriger Quote sind drei Fehlschläge Zufall');
  assert.equal(hueter.rueckfallBelegt(0.29, 0, 7), true, 'bei 29 Prozent belegen sieben Fehlschläge den Rückfall');
  assert.equal(hueter.rueckfallBelegt(0, 0, 0), false, 'ohne Vorher gibt es keinen Rückfall');
  fs.rmSync(quelle, { recursive: true, force: true });
  fs.rmSync(daten, { recursive: true, force: true });
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('hueter.test: alle Fälle bestanden');
