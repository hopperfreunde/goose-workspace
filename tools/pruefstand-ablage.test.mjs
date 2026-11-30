// Prüfstand-Ablage: ganze Rezeptsätze als Varianten. Aufruf: node tools/pruefstand-ablage.test.mjs
// Der wichtigste Punkt: eine Ablage ist ein Vergleichsangebot, kein zweites Programm. Fremde Dateien und Wege aus
// dem Ordner heraus dürfen nie in den Sandkasten gelangen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as ablage from '../server/pruefstand/ablage.ts';

const pid = 'test-ablage-' + process.pid;
const daten = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'pruefstand', pid);
const quelle = fs.mkdtempSync(path.join(os.tmpdir(), 'ablage-quelle-'));

try {
  // K1: Leer heißt leer, und aus dem Ordner führt kein Weg heraus
  assert.deepEqual(ablage.liste(pid), []);
  assert.equal(ablage.lesen(pid, 'gibtsnicht'), null);
  assert.equal(ablage.lesen(pid, '../boese'), null, 'kein Weg aus dem Ordner');
  assert.match(ablage.pfad(pid), /varianten$/, 'der Ort ist der Variantenordner');

  // Ein Rezeptsatz, wie er in der Werkstatt liegt, plus Dinge, die nicht mitreisen dürfen
  fs.mkdirSync(path.join(quelle, 'subrecipes'), { recursive: true });
  fs.mkdirSync(path.join(quelle, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(quelle, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(quelle, 'subrecipes', 'umsetzer.yaml'), 'goose_model: x\ninstructions: |\n  tu etwas\n', 'utf8');
  fs.writeFileSync(path.join(quelle, 'scripts', 'agentctl.py'), '# werkzeug\n', 'utf8');
  fs.writeFileSync(path.join(quelle, 'notiz.md'), '# Notiz\n', 'utf8');
  fs.writeFileSync(path.join(quelle, 'schaedlich.sh'), 'rm -rf /\n', 'utf8');
  fs.writeFileSync(path.join(quelle, 'node_modules', 'x.js'), 'boom\n', 'utf8');

  // K2: Ablegen übernimmt Rezepte, Werkzeug und Notizen, aber nichts Fremdes
  const a = ablage.ablegen(pid, 'variante-1', 'Meine Variante', quelle);
  assert.equal(a.ok, true, a.grund);
  const liste = ablage.liste(pid);
  assert.equal(liste.length, 1);
  assert.equal(liste[0].name, 'Meine Variante');
  assert.deepEqual(liste[0].dateien, ['notiz.md', 'scripts/agentctl.py', 'subrecipes/umsetzer.yaml'], 'nur erlaubte Dateien');
  assert.match(String(liste[0].fehler || ''), /schaedlich\.sh/, 'übergangene Datei wird genannt');
  assert.equal(fs.existsSync(path.join(daten, 'varianten', 'variante-1', 'node_modules')), false, 'node_modules bleibt draußen');
  assert.equal(fs.existsSync(path.join(daten, 'varianten', 'variante-1', 'schaedlich.sh')), false, 'fremder Dateityp bleibt draußen');

  // K3: Lesen liefert die Inhalte so, wie sie im Sandkasten landen
  const inhalt = ablage.lesen(pid, 'variante-1');
  assert.equal(inhalt.name, 'Meine Variante');
  assert.match(inhalt.dateien['subrecipes/umsetzer.yaml'], /instructions:/);
  assert.equal(inhalt.fehler.length, 1, 'die übergangene Datei bleibt gemeldet');

  // K4: Ein unzulässiger Name wird abgewiesen, ein zweites Ablegen ersetzt die Variante statt sie zu doppeln
  assert.equal(ablage.ablegen(pid, 'Böse/Lücke', 'x', quelle).ok, false, 'kein Pfad im Namen');
  assert.equal(ablage.ablegen(pid, 'variante-1', 'Meine Variante', quelle).ok, true);
  assert.equal(ablage.liste(pid).length, 1, 'kein Doppel');

  // K5: Entfernen räumt den Ordner wieder weg
  assert.equal(ablage.entfernen(pid, 'variante-1').ok, true);
  assert.deepEqual(ablage.liste(pid), []);
  assert.equal(ablage.entfernen(pid, 'gibtsnicht').ok, true, 'entfernen ist geduldig');

  console.log('Prüfstand-Ablage: alle Fälle bestanden');
} finally {
  fs.rmSync(daten, { recursive: true, force: true });
  fs.rmSync(quelle, { recursive: true, force: true });
}
