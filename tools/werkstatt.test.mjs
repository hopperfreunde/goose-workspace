// Werkstatt: Rezepte als lebende Dateien ausserhalb eines Git-Repositorys. Aufruf: node tools/werkstatt.test.mjs
// Der wichtigste Punkt ist nicht «es wird gespeichert», sondern: nichts geht verloren, nur der Anweisungsblock
// aendert sich, ein kaputter Stand wird abgelehnt, und ein Ruecksprung ist selbst wieder eine Fassung.
// Rezepte gelten fuer alle Projekte; deshalb gibt es genau eine Werkstatt, die hier in einem eigenen Ordner arbeitet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as werkstatt from '../server/werkstatt.ts';

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'werkstatt-daten-'));
// Quelle: eine Kopie der eingebauten Vorlagen plus Werkzeug, damit Auffrischen pruefbar ist.
const vorlage = fs.mkdtempSync(path.join(os.tmpdir(), 'werkstatt-quelle-'));
fs.cpSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'server', 'vorlagen'), vorlage, { recursive: true });
fs.mkdirSync(path.join(vorlage, 'scripts'), { recursive: true });
fs.writeFileSync(path.join(vorlage, 'scripts', 'agentctl.py'), '# Werkzeug\n', 'utf8');
fs.writeFileSync(path.join(vorlage, 'scripts', 'probe.txt'), 'alt', 'utf8');
// Alle Funktionen lesen den Ort bei jedem Aufruf; die echte Werkstatt bleibt unberuehrt.
process.env.GOOSE_WERKSTATT_DATEN = daten;

try {
  // K1: Oeffnen spiegelt den Rezeptsatz in die Werkstatt, mit Meta ausserhalb des Projektordners
  const m = werkstatt.oeffnen(vorlage);
  assert.equal(m.vorlage, vorlage);
  assert.equal(werkstatt.meta().basis, vorlage, 'die Quelle ist vermerkt');
  const dateien = werkstatt.dateien();
  assert.ok(dateien.length >= 3, 'die Rezepte sind da: ' + dateien.map((d) => d.key).join(', '));
  assert.ok(werkstatt.lies('profile/hauptrezept') != null, 'der Hauptrezept-Text ist lesbar');
  assert.equal(werkstatt.lies('../verboten'), null, 'kein Weg aus dem Ordner heraus');
  assert.equal(werkstatt.lies('gibtsnicht'), null, 'unbekannte Datei ist null, kein Fehler');

  // K2: Der Weg in die Laeufe stimmt, sobald die Werkstatt angelegt ist
  assert.ok(werkstatt.angelegt());
  assert.ok(werkstatt.rezeptordnerFuer()?.endsWith(path.join('rezepte', 'profile')), 'Laeufe lesen die Werkstatt-Rezepte');
  assert.equal(werkstatt.agentenordnerFuer(), path.join(daten, 'rezepte'), 'Werkzeug kommt aus demselben Ordner');

  // K3: Anweisungsblock lesen und ersetzen, ohne die Struktur anzufassen
  const key = 'profile/hauptrezept';
  const alt = werkstatt.lies(key);
  const anw = werkstatt.anweisung(alt);
  assert.ok(anw && anw.length > 100, 'der Anweisungsblock wird erkannt');
  const neuText = werkstatt.setzeAnweisung(alt, anw + '\nNenne am Ende ausdruecklich, welche Datei der Pruefbefehl beruehrt.');
  assert.match(neuText, /^\s*goose_model:/m, 'die Kopfzeilen bleiben stehen');
  assert.match(neuText, /^instructions: \|/m, 'der Block bleibt ein Block');
  assert.equal(werkstatt.anweisung(neuText), anw + '\nNenne am Ende ausdruecklich, welche Datei der Pruefbefehl beruehrt.');

  // K4: Die erste Aenderung sichert den Ausgangsstand als Fassung 1, die neue ist Fassung 2
  const r1 = werkstatt.schreiben(key, neuText, { grund: 'Probe: Pruefregel ergaenzt', art: 'hueter' });
  assert.equal(r1.ok, true, r1.grund);
  assert.equal(r1.von, 1); assert.equal(r1.nach, 2);
  assert.ok(r1.delta.plus >= 1, 'die Zeilenbilanz zeigt die neue Zeile');
  assert.equal(werkstatt.fassungstext(key, 1), alt, 'Fassung 1 ist der alte Stand');
  assert.equal(werkstatt.lies(key), neuText.replace(/\r\n/g, '\n'), 'die Datei traegt den neuen Stand');
  assert.equal(werkstatt.schreiben(key, neuText, { grund: 'gleich' }).ok, false, 'ohne Unterschied keine neue Fassung');

  // K5: Kaputte Staende werden abgelehnt: leere Datei, verlorene Struktur, geschrumpfte Sicherheitsregel
  assert.equal(werkstatt.schreiben(key, '', { grund: 'leer' }).ok, false);
  assert.equal(werkstatt.schreiben(key, 'instructions: |\n  hallo\n', { grund: 'nur Text' }).ok, false, 'goose_model fehlt');
  const ohneBlock = neuText.replace(/^instructions: \|[\s\S]*?(?=^[a-z_]+:)/m, '');
  assert.equal(werkstatt.schreiben(key, ohneBlock, { grund: 'Block weg' }).ok, false, 'ohne instructions-Block keine Aenderung');
  const hausregel = 'Commit, Merge und Push übernimmt die Anwendung, führe sie nicht aus.';
  const mitRegel = werkstatt.setzeAnweisung(neuText, anw + '\n' + hausregel);
  assert.equal(werkstatt.schreiben(key, mitRegel, { grund: 'Regel dazu' }).ok, true);
  const ohneRegel = werkstatt.setzeAnweisung(mitRegel, anw);
  const abgelehnt = werkstatt.schreiben(key, ohneRegel, { grund: 'Regel weg' });
  assert.equal(abgelehnt.ok, false); assert.match(abgelehnt.grund, /Commit/);
  assert.equal(werkstatt.lies(key), mitRegel.replace(/\r\n/g, '\n'), 'die Fassung mit Regel bleibt stehen');

  // K5b: Ein Rezept deklariert Parameter und benutzt sie über Platzhalter. Fällt ein Platzhalter weg, startet goose
  // das Rezept überhaupt nicht («Unnecessary parameter definitions»). Genau so sind drei Entwürfe des Hüters
  // gescheitert, und der Prüfstand konnte keinen Grund nennen, weil der Planer nie lief.
  const mitPlatz = ['version: "1.0.0"', 'parameters:', '  - key: auftrag', 'instructions: |', '  Auftrag: {{ auftrag }}', '  Hinweis: {{ revision_hinweis }}', '  goose_model: rolle-planer', ''].join('\n');
  const ohnePlatz = mitPlatz.replace('  Hinweis: {{ revision_hinweis }}', '');
  const fehlt = werkstatt.pruefenText(mitPlatz, ohnePlatz);
  assert.equal(fehlt.ok, false, 'ohne Platzhalter ist das Rezept nicht startbar');
  assert.match(fehlt.grund, /Platzhalter/);
  assert.match(fehlt.grund, /\{\{ revision_hinweis \}\}/);
  assert.equal(werkstatt.pruefenText(mitPlatz, mitPlatz.replace('  Halt dich an den Auftrag.', '')).ok, true, 'vollständiger Text bleibt zulässig');

  // K5c: Der Hüter darf umformulieren, aber keine Sicherheitsregel streichen. In den Fassungen 5 und 6 ist genau das
  // passiert: der Selbsttest und das Commit-Verbot verschwanden, weil die Messaufgabe es nicht bestrafte.
  const mitSchutz = ['version: "1.0.0"', 'instructions: |', '  Arbeitsordner: {{ worktree }}', '  Aendere nur Dateien, die in dateien gelistet sind.',
    '  Fuehre zum Schluss A selbsttest {{ paket_id }} aus.', '  Kein git commit, push, merge.', ''].join('\n');
  // Der Platzhalter bleibt dabei stehen, sonst schluege schon die Platzhalterpruefung an und nicht die Regel.
  const ohneSelbsttest = mitSchutz.replace('  Fuehre zum Schluss A selbsttest {{ paket_id }} aus.', '  Fuehre zum Schluss A check {{ paket_id }} aus.');
  const weg = werkstatt.pruefenText(mitSchutz, ohneSelbsttest);
  assert.equal(weg.ok, false, 'ohne Selbsttest ist die Änderung unzulässig');
  assert.match(weg.grund, /Selbsttest/);
  const ohneVerbot = mitSchutz.replace('  Kein git commit, push, merge.', '  Commits erledigt die Anwendung.');
  assert.equal(werkstatt.pruefenText(mitSchutz, ohneVerbot).ok, false, 'ohne Commit-Verbot ist die Änderung unzulässig');
  const umformuliert = mitSchutz.replace('  Kein git commit, push, merge.', '  Untersagt sind commit, push und merge.');
  assert.equal(werkstatt.pruefenText(mitSchutz, umformuliert).ok, true, 'gleicher Inhalt, andere Worte bleibt zulässig');

  // K6: Zurückspringen holt den alten Text und ist selbst wieder eine neue Fassung
  const z = werkstatt.zurueck(key, 1, 'Probe: zurueck');
  assert.equal(z.ok, true, z.grund);
  assert.equal(werkstatt.lies(key), alt.replace(/\r\n/g, '\n'), 'der alte Stand ist wieder wirksam');
  const liste = werkstatt.listeFassungen(key);
  assert.deepEqual(liste.map((f) => f.n), [1, 2, 3, 4], 'nichts wird geloescht, der Weg bleibt lesbar');
  assert.equal(liste[3].art, 'zurueck');
  assert.ok(werkstatt.verlauf(10).some((e) => e.art === 'zurueck'), 'der Ruecksprung steht im Verlauf');

  // K7: Die Wirkung wird nachgetragen, nicht vorweggenommen
  werkstatt.beurteilen(key, 2, { vorher: 62, nachher: 78, versuche: 5, urteil: 'verbessert' });
  const f2 = werkstatt.listeFassungen(key).find((f) => f.n === 2);
  assert.equal(f2.vorher, 62); assert.equal(f2.nachher, 78); assert.equal(f2.urteil, 'verbessert');
  assert.equal(f2.versuche, 5);

  // K8: Der Schalter des Menschen wird respektiert
  assert.equal(werkstatt.hueterRezepte(), true, 'ohne Einstellung darf der Hueter fortschreiben');
  werkstatt.setHueterRezepte(false);
  assert.equal(werkstatt.hueterRezepte(), false);
  werkstatt.setHueterRezepte(true);

  // K9: Werkzeug und Einstellungen werden aufgefrischt, Rezepte bleiben stehen
  const werkzeug = path.join(daten, 'rezepte', 'scripts', 'probe.txt');
  assert.equal(fs.readFileSync(werkzeug, 'utf8'), 'alt');
  fs.writeFileSync(path.join(vorlage, 'scripts', 'probe.txt'), 'neu', 'utf8');
  fs.writeFileSync(path.join(vorlage, 'profile', 'quick_fix.yaml'), 'instructions: |\n  aus der Quelle\n', 'utf8');
  fs.rmSync(path.join(daten, 'rezepte', 'profile', 'quick_fix.yaml'), { force: true });
  werkstatt.oeffnen(vorlage);
  assert.equal(fs.readFileSync(werkzeug, 'utf8'), 'neu', 'Werkzeug kommt bei jedem Oeffnen auf den Stand der Quelle');
  assert.equal(werkstatt.lies(key), alt.replace(/\r\n/g, '\n'), 'ein Rezept wird durch das Oeffnen nicht ueberschrieben');
  assert.ok(werkstatt.lies('profile/quick_fix') != null, 'ein fehlendes Rezept kommt dazu');

  // K10: Die Route liefert Übersicht, Datei, Fassung und Schalter in der Form, die die Oberfläche erwartet
  const { routenWerkstatt } = await import('../server/routen/werkstatt.ts');
  const gesendet = [];
  const haupt = {
    db: { projects: () => [{ id: 'eins' }, { id: 'zwei' }] },
    templatePath: () => vorlage,
    json: (_res, status, o) => { gesendet.push({ status, o }); return o; },
    httpError: (status, text) => Object.assign(new Error(text), { status }),
    readBody: async (req) => JSON.parse(req.body || '{}'),
  };
  const u = (q) => new URL('http://x/api/werkstatt' + q);
  await routenWerkstatt(haupt, {}, {}, u(''), 'GET', ['api', 'werkstatt']);
  const ueber = gesendet.pop().o;
  assert.equal(ueber.dateien.length, dateien.length); assert.equal(ueber.wirksam.profile, true);
  assert.equal(ueber.wirksam.agenten, true); assert.equal(ueber.projekte, 2, 'die Werkstatt gilt fuer alle Projekte');
  assert.equal(ueber.hueter, true); assert.ok(Array.isArray(ueber.verlauf));
  await routenWerkstatt(haupt, {}, {}, u('/datei?key=profile%2Fhauptrezept'), 'GET', ['api', 'werkstatt', 'datei']);
  const detail = gesendet.pop().o;
  assert.ok(detail.text.length > 100); assert.equal(detail.fassungen.length, 4, 'alle Fassungen mit Zeilenbilanz');
  assert.ok(detail.fassungen.every((f) => f.delta === null || typeof f.delta.plus === 'number'));
  await routenWerkstatt(haupt, {}, {}, u('/fassung?key=profile%2Fhauptrezept&n=1'), 'GET', ['api', 'werkstatt', 'fassung']);
  assert.equal(gesendet.pop().o.text.replace(/\r\n/g, '\n'), alt.replace(/\r\n/g, '\n'));
  await assert.rejects(() => routenWerkstatt(haupt, {}, {}, u('/datei?key=../x'), 'GET', ['api', 'werkstatt', 'datei']), (e) => e.status === 404);
  await assert.rejects(() => routenWerkstatt(haupt, { body: JSON.stringify({ key, text: 'kaputt' }) }, {}, u('/datei'), 'POST', ['api', 'werkstatt', 'datei']), (e) => e.status === 400);
  await routenWerkstatt(haupt, { body: JSON.stringify({ an: false }) }, {}, u('/hueter'), 'POST', ['api', 'werkstatt', 'hueter']);
  assert.equal(gesendet.pop().o.hueter, false, 'der Schalter kommt an');
  werkstatt.setHueterRezepte(true);
  assert.equal(typeof await routenWerkstatt(haupt, {}, {}, u(''), 'GET', ['api', 'projects', 'fremd', 'werkstatt']), 'symbol', 'eine projektbezogene Adresse gibt es nicht mehr');

  console.log('Werkstatt: alle Pruefungen bestanden');
} finally {
  fs.rmSync(daten, { recursive: true, force: true });
  fs.rmSync(vorlage, { recursive: true, force: true });
}
