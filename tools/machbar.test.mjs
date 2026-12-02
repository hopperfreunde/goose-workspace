// Gegenprobe einer Aufgabe: Hüllen müssen scheitern, die Musterlösung muss bestehen, beides zweimal gleich.
// Aufruf: node tools/machbar.test.mjs
// Der Kern: eine Aufgabe, deren Prüfdatei schon auf den Hüllen besteht, schenkt jeder Fassung einen Treffer; eine
// Aufgabe, die niemand lösen kann, ist eine Wand. Beides muss abgelehnt werden, damit die Trefferquote etwas bedeutet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'machbar-daten-'));
process.env.GOOSE_PRUEFSTAND_DATEN = daten;

const machbar = await import('../server/pruefstand/machbar.ts');

const HUELLE = "export function doppelt(n) {\n  throw new Error('noch nicht umgesetzt');\n}\n";
const LOESUNG = 'export function doppelt(n) {\n  return n * 2;\n}\n';
const PRUEFEN = `import assert from 'node:assert/strict';
import { doppelt } from './src/rechnen.mjs';
try {
  assert.equal(doppelt(2), 4);
  assert.equal(doppelt(-3), -6);
  console.log('PRUEFUNG BESTANDEN');
} catch (e) {
  console.log('FEHLER ' + e.message);
  process.exit(1);
}
`;
const aufgabe = (o = {}) => ({ dateien: { 'src/rechnen.mjs': HUELLE }, pruefen: PRUEFEN, loesung: { 'src/rechnen.mjs': LOESUNG }, ...o });

try {
  // M1: Eine ehrliche Aufgabe besteht die Gegenprobe – die Hüllen scheitern, die Lösung besteht.
  {
    const b = await machbar.pruefe(aufgabe());
    assert.equal(b.ok, true, 'die ehrliche Aufgabe wird angenommen: ' + (b.grund || ''));
    assert.match(b.hull || '', /noch nicht umgesetzt/, 'der Beweis nennt den Fehlschlag der Hüllen');
    assert.match(b.loesung || '', /PRUEFUNG BESTANDEN/);
  }

  // M2: Eine Prüfdatei, die schon auf den Hüllen besteht, wird abgelehnt – sonst gibt es Punkte fürs Nichtstun.
  {
    const faul = "console.log('PRUEFUNG BESTANDEN');\nprocess.exit(0);\n";
    const b = await machbar.pruefe(aufgabe({ pruefen: faul }));
    assert.equal(b.ok, false);
    assert.match(b.grund || '', /besteht schon auf den unveränderten Hüllen/);
  }

  // M3: Eine Aufgabe, deren Lösung die Prüfung nicht besteht, wird abgelehnt – sie wäre eine Wand.
  {
    const falsch = 'export function doppelt(n) {\n  return n * 3;\n}\n';
    const b = await machbar.pruefe(aufgabe({ loesung: { 'src/rechnen.mjs': falsch } }));
    assert.equal(b.ok, false);
    assert.match(b.grund || '', /Lösung besteht die Prüfung nicht/);
  }

  // M4: Eine Prüfdatei, die unbeständig urteilt, wird abgelehnt. Hier: der erste Lauf auf den Hüllen scheitert, der
  // zweite besteht, weil sich die Prüfdatei über eine Datei im Ordner an ihren eigenen Lauf erinnert.
  {
    const wackelig = `import fs from 'node:fs';
const merker = '.gezaehlt';
const n = Number((fs.existsSync(merker) && fs.readFileSync(merker, 'utf8').trim()) || '0') + 1;
fs.writeFileSync(merker, String(n), 'utf8');
if (n % 2 === 1) { console.log('FEHLER erster Lauf scheitert absichtlich'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN');
process.exit(0);`;
    const b = await machbar.pruefe(aufgabe({ pruefen: wackelig }));
    assert.equal(b.ok, false);
    assert.match(b.grund || '', /unbeständig/);
  }

  // M5: Ohne Musterlösung gibt es keinen Beweis – auch wenn die Prüfdatei gut aussieht.
  {
    const b = await machbar.pruefe(aufgabe({ loesung: {} }));
    assert.equal(b.ok, false);
    assert.match(b.grund || '', /keine Lösung/);
  }

  // M6: Die Lösung darf nicht aus dem Ordner ausbrechen.
  {
    const b = await machbar.pruefe(aufgabe({ loesung: { '../ausbruch.mjs': 'x' } }));
    assert.equal(b.ok, false);
    assert.match(b.grund || '', /unzulässiger Pfad/);
  }

  // M7: Der Beweisordner bleibt nicht liegen – sonst sammelt jeder Bauversuch Reste im Datenordner.
  {
    const rest = fs.existsSync(path.join(daten, 'beweise')) ? fs.readdirSync(path.join(daten, 'beweise')) : [];
    assert.equal(rest.length, 0, 'nach dem Beweis bleibt kein Ordner zurück');
  }

  console.log('Gegenprobe: alle Prüfungen bestanden.');
} finally {
  fs.rmSync(daten, { recursive: true, force: true });
}
