// Werkstatt: Rezepte als lebende Dateien ausserhalb des Git-Repositorys. Aufruf: node tools/werkstatt.test.mjs
// Der wichtigste Punkt ist nicht «es wird gespeichert», sondern: nichts geht verloren, nur der Anweisungsblock
// aendert sich, ein kaputter Stand wird abgelehnt, und ein Ruecksprung ist selbst wieder eine Fassung.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as werkstatt from '../server/werkstatt.ts';

const pid = 'test-werkstatt-' + process.pid;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'werkstatt-projekt-'));
const vorlage = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'server', 'vorlagen');

try {
  // K1: Oeffnen spiegelt den Rezeptsatz in die Werkstatt, mit Meta ausserhalb des Projektordners
  const m = werkstatt.oeffnen(pid, folder, vorlage);
  assert.equal(m.projektId, pid);
  assert.equal(werkstatt.meta(pid).folder, folder, 'die Werkstatt kennt ihren Projektordner');
  const dateien = werkstatt.dateien(pid);
  assert.ok(dateien.length >= 3, 'die Rezepte sind da: ' + dateien.map((d) => d.key).join(', '));
  assert.ok(werkstatt.lies(pid, 'profile/hauptrezept') != null, 'der Hauptrezept-Text ist lesbar');
  assert.equal(werkstatt.lies(pid, '../verboten'), null, 'kein Weg aus dem Ordner heraus');
  assert.equal(werkstatt.lies(pid, 'gibtsnicht'), null, 'unbekannte Datei ist null, kein Fehler');

  // K2: Der Weg in die Laeufe stimmt, sobald die Werkstatt angelegt ist
  assert.equal(werkstatt.projektZu(folder), pid);
  assert.ok(werkstatt.rezeptordnerFuer(folder)?.endsWith(path.join('rezepte', 'profile')), 'Laeufe lesen die Werkstatt-Rezepte');
  assert.equal(werkstatt.projektZu(path.join(folder, 'anderer')), null, 'fremde Ordner bleiben unberuehrt');

  // K3: Anweisungsblock lesen und ersetzen, ohne die Struktur anzufassen
  const key = 'profile/hauptrezept';
  const alt = werkstatt.lies(pid, key);
  const anw = werkstatt.anweisung(alt);
  assert.ok(anw && anw.length > 100, 'der Anweisungsblock wird erkannt');
  const neuText = werkstatt.setzeAnweisung(alt, anw + '\nNenne am Ende ausdruecklich, welche Datei der Pruefbefehl beruehrt.');
  assert.match(neuText, /^\s*goose_model:/m, 'die Kopfzeilen bleiben stehen');
  assert.match(neuText, /^instructions: \|/m, 'der Block bleibt ein Block');
  assert.equal(werkstatt.anweisung(neuText), anw + '\nNenne am Ende ausdruecklich, welche Datei der Pruefbefehl beruehrt.');

  // K4: Die erste Aenderung sichert den Ausgangsstand als Fassung 1, die neue ist Fassung 2
  const r1 = werkstatt.schreiben(pid, key, neuText, { grund: 'Probe: Pruefregel ergaenzt', art: 'hueter' });
  assert.equal(r1.ok, true, r1.grund);
  assert.equal(r1.von, 1); assert.equal(r1.nach, 2);
  assert.ok(r1.delta.plus >= 1, 'die Zeilenbilanz zeigt die neue Zeile');
  assert.equal(werkstatt.fassungstext(pid, key, 1), alt, 'Fassung 1 ist der alte Stand');
  assert.equal(werkstatt.lies(pid, key), neuText.replace(/\r\n/g, '\n'), 'die Datei traegt den neuen Stand');
  assert.equal(werkstatt.schreiben(pid, key, neuText, { grund: 'gleich' }).ok, false, 'ohne Unterschied keine neue Fassung');

  // K5: Kaputte Staende werden abgelehnt: leere Datei, verlorene Struktur, geschrumpfte Sicherheitsregel
  assert.equal(werkstatt.schreiben(pid, key, '', { grund: 'leer' }).ok, false);
  assert.equal(werkstatt.schreiben(pid, key, 'instructions: |\n  hallo\n', { grund: 'nur Text' }).ok, false, 'goose_model fehlt');
  const ohneBlock = neuText.replace(/^instructions: \|[\s\S]*?(?=^[a-z_]+:)/m, '');
  assert.equal(werkstatt.schreiben(pid, key, ohneBlock, { grund: 'Block weg' }).ok, false, 'ohne instructions-Block keine Aenderung');
  const hausregel = 'Commit, Merge und Push übernimmt die Anwendung, führe sie nicht aus.';
  const mitRegel = werkstatt.setzeAnweisung(neuText, anw + '\n' + hausregel);
  assert.equal(werkstatt.schreiben(pid, key, mitRegel, { grund: 'Regel dazu' }).ok, true);
  const ohneRegel = werkstatt.setzeAnweisung(mitRegel, anw);
  const abgelehnt = werkstatt.schreiben(pid, key, ohneRegel, { grund: 'Regel weg' });
  assert.equal(abgelehnt.ok, false); assert.match(abgelehnt.grund, /Commit/);
  assert.equal(werkstatt.lies(pid, key), mitRegel.replace(/\r\n/g, '\n'), 'die Fassung mit Regel bleibt stehen');

  // K6: Zurueckspringen holt den alten Text und ist selbst wieder eine neue Fassung
  const z = werkstatt.zurueck(pid, key, 1, 'Probe: zurueck');
  assert.equal(z.ok, true, z.grund);
  assert.equal(werkstatt.lies(pid, key), alt.replace(/\r\n/g, '\n'), 'der alte Stand ist wieder wirksam');
  const liste = werkstatt.listeFassungen(pid, key);
  assert.deepEqual(liste.map((f) => f.n), [1, 2, 3, 4], 'nichts wird geloescht, der Weg bleibt lesbar');
  assert.equal(liste[3].art, 'zurueck');
  assert.ok(werkstatt.verlauf(pid, 10).some((e) => e.art === 'zurueck'), 'der Ruecksprung steht im Verlauf');

  // K7: Die Wirkung wird nachgetragen, nicht vorweggenommen
  werkstatt.beurteilen(pid, key, 2, { vorher: 62, nachher: 78, versuche: 5, urteil: 'verbessert' });
  const f2 = werkstatt.listeFassungen(pid, key).find((f) => f.n === 2);
  assert.equal(f2.vorher, 62); assert.equal(f2.nachher, 78); assert.equal(f2.urteil, 'verbessert');
  assert.equal(f2.versuche, 5);

  // K8: Der Schalter des Menschen wird respektiert
  assert.equal(werkstatt.hueterRezepte(pid), true, 'ohne Einstellung darf der Hueter fortschreiben');
  werkstatt.setHueterRezepte(pid, false);
  assert.equal(werkstatt.hueterRezepte(pid), false);
  werkstatt.setHueterRezepte(pid, true);

  // K9: Werkzeug und Einstellungen werden aufgefrischt, Rezepte bleiben stehen
  const werkzeug = path.join(werkstatt.DATEN, pid, 'rezepte', 'scripts', 'probe.txt');
  fs.mkdirSync(path.dirname(werkzeug), { recursive: true });
  fs.writeFileSync(werkzeug, 'alt', 'utf8');
  const quelle = path.join(folder, '.goose-agents');
  fs.mkdirSync(path.join(quelle, 'profile'), { recursive: true });
  fs.mkdirSync(path.join(quelle, 'scripts'), { recursive: true });
  fs.copyFileSync(path.join(vorlage, 'profile', 'hauptrezept.yaml'), path.join(quelle, 'profile', 'hauptrezept.yaml'));
  fs.writeFileSync(path.join(quelle, 'scripts', 'probe.txt'), 'neu', 'utf8');
  fs.writeFileSync(path.join(quelle, 'profile', 'quick_fix.yaml'), 'instructions: |\n  aus der Quelle\n', 'utf8');
  werkstatt.oeffnen(pid, folder, vorlage);
  assert.equal(fs.readFileSync(werkzeug, 'utf8'), 'neu', 'Werkzeug kommt bei jedem Oeffnen auf den Stand der Quelle');
  assert.equal(werkstatt.lies(pid, key), alt.replace(/\r\n/g, '\n'), 'ein Rezept wird durch das Oeffnen nicht ueberschrieben');
  assert.ok(werkstatt.lies(pid, 'profile/quick_fix') != null, 'ein fehlendes Rezept kommt dazu');


  // K10: Die Route liefert Übersicht, Datei, Fassung und Schalter in der Form, die die Oberfläche erwartet
  const { routenWerkstatt } = await import('../server/routen/werkstatt.ts');
  const gesendet = [];
  const haupt = {
    db: { project: (id) => (id === pid ? { id: pid, name: 'Probe', folder } : null) },
    templatePath: () => vorlage,
    json: (_res, status, o) => { gesendet.push({ status, o }); return o; },
    httpError: (status, text) => Object.assign(new Error(text), { status }),
    readBody: async (req) => JSON.parse(req.body || '{}'),
  };
  const u = (q) => new URL('http://x/api/projects/' + pid + '/werkstatt' + q);
  await routenWerkstatt(haupt, {}, {}, u(''), 'GET', ['api', 'projects', pid, 'werkstatt']);
  const ueber = gesendet.pop().o;
  assert.equal(ueber.dateien.length, dateien.length); assert.equal(ueber.wirksam.profile, true);
  assert.equal(ueber.hueter, true); assert.ok(Array.isArray(ueber.verlauf));
  await routenWerkstatt(haupt, {}, {}, u('/datei?key=profile%2Fhauptrezept'), 'GET', ['api', 'projects', pid, 'werkstatt', 'datei']);
  const detail = gesendet.pop().o;
  assert.ok(detail.text.length > 100); assert.equal(detail.fassungen.length, 4, 'alle Fassungen mit Zeilenbilanz');
  assert.ok(detail.fassungen.every((f) => f.delta === null || typeof f.delta.plus === 'number'));
  await routenWerkstatt(haupt, {}, {}, u('/fassung?key=profile%2Fhauptrezept&n=1'), 'GET', ['api', 'projects', pid, 'werkstatt', 'fassung']);
  assert.equal(gesendet.pop().o.text.replace(/\r\n/g, '\n'), alt.replace(/\r\n/g, '\n'));
  await assert.rejects(() => routenWerkstatt(haupt, {}, {}, u('/datei?key=../x'), 'GET', ['api', 'projects', pid, 'werkstatt', 'datei']), (e) => e.status === 404);
  await assert.rejects(() => routenWerkstatt(haupt, { body: JSON.stringify({ key, text: 'kaputt' }) }, {}, u('/datei'), 'POST', ['api', 'projects', pid, 'werkstatt', 'datei']), (e) => e.status === 400);
  await routenWerkstatt(haupt, { body: JSON.stringify({ an: false }) }, {}, u('/hueter'), 'POST', ['api', 'projects', pid, 'werkstatt', 'hueter']);
  assert.equal(gesendet.pop().o.hueter, false, 'der Schalter kommt an');
  werkstatt.setHueterRezepte(pid, true);
  assert.equal(await routenWerkstatt(haupt, {}, {}, u(''), 'GET', ['api', 'projects', 'fremd', 'werkstatt']).catch((e) => e.status === 404), true, 'unbekanntes Projekt ergibt 404');

  console.log('Werkstatt: alle Pruefungen bestanden');
} finally {
  fs.rmSync(path.join(werkstatt.DATEN, pid), { recursive: true, force: true });
  fs.rmSync(folder, { recursive: true, force: true });
}
