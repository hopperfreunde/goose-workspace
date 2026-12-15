// Prüft den lesenden Blick in den Code: Pfade bleiben im Projekt, Geheimnisse und Fremdordner
// kommen nicht mit, große Dateien werden geschnitten. Aufruf: node tools/quellsicht.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as qs from '../server/quellsicht.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'quellsicht-'));
const schreib = (rel, text) => { const p = path.join(ordner, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

schreib('server/main.ts', 'const a = 1;\nfunction start() {}\n');
schreib('server/tief/mehr.ts', 'export const tief = true;\n');
schreib('web/src/App.tsx', 'export function App() { return null; }\n');
schreib('.env', 'GEHEIM=1\n');
schreib('server/id_rsa', 'PRIVATE\n');
schreib('node_modules/x/index.js', 'module.exports = 1;\n');
schreib('bild.png', 'nicht wirklich ein Bild');
schreib('gross.txt', Array.from({ length: 700 }, (_, i) => 'Zeile ' + (i + 1)).join('\n'));

// Pfadprüfung: kein Ausbruch, keine Fremdordner, keine Geheimnisse
assert.equal(qs.pruefe('../etc/passwd'), null, 'Ein Ausbruch nach oben wird abgelehnt');
assert.equal(qs.pruefe('/etc/passwd'), null, 'Ein absoluter Pfad wird abgelehnt');
assert.equal(qs.pruefe('server/../../x'), null, 'Ein Ausbruch mitten im Pfad wird abgelehnt');
assert.equal(qs.pruefe('node_modules/x/index.js'), null, 'Fremdordner werden abgelehnt');
assert.equal(qs.pruefe('./server/main.ts'), 'server/main.ts', 'Ein sauberer Pfad kommt durch');

// Liste: Ordner und Dateien, ohne Ballast
const l = qs.liste(ordner);
const pfade = l.eintraege.map((e) => e.pfad);
assert.ok(pfade.includes('server/'), 'Ordner werden gezeigt');
assert.ok(pfade.includes('server/main.ts'), 'Dateien werden gezeigt');
assert.ok(!pfade.some((x) => x.includes('node_modules')), 'node_modules fehlt');
assert.ok(!pfade.includes('.env'), 'Geheimnisse fehlen');
assert.ok(!pfade.includes('bild.png'), 'Bilder fehlen');
assert.throws(() => qs.liste(ordner, '../'), /erlaubt/, 'Ein Ausbruch beim Auflisten wird abgelehnt');

// Lesen
const g = qs.lies(ordner, 'server/main.ts');
assert.equal(g.fehler, null);
assert.ok(g.text.includes('function start'), 'Der Wortlaut kommt an');
assert.equal(g.zeilen, 3, 'Die Zeilenzahl stimmt');
assert.match(qs.lies(ordner, '.env').fehler, /kein lesbarer Text/, 'Geheimnisse werden nicht gelesen');
assert.match(qs.lies(ordner, 'node_modules/x/index.js').fehler, /erlaubt/, 'Fremdordner werden nicht gelesen');
assert.match(qs.lies(ordner, 'server/fehlt.ts').fehler, /gibt es im Projekt nicht/, 'Fehlende Dateien werden benannt');
const gross = qs.lies(ordner, 'gross.txt');
assert.equal(gross.zeilen, 700, 'Die volle Zeilenzahl wird gemeldet');
assert.equal(gross.gekuerzt, true, 'Lange Dateien werden geschnitten');
const weiter = qs.lies(ordner, 'gross.txt', 600);
assert.ok(weiter.text.startsWith('Zeile 600'), 'Mit «ab» liest man weiter');
assert.equal(weiter.gekuerzt, false, 'Am Ende ist nichts mehr zu kürzen');

// Suchen
const t = qs.suche(ordner, 'start');
assert.equal(t.treffer.length, 1, 'Ein Treffer');
assert.deepEqual(t.treffer[0], { pfad: 'server/main.ts', zeile: 2, text: 'function start() {}' });
assert.match(qs.suche(ordner, 'a').fehler, /mindestens zwei Zeichen/, 'Zu kurze Suchworte werden abgelehnt');
assert.equal(qs.suche(ordner, 'GEHEIM').treffer.length, 0, 'In Geheimnissen wird nicht gesucht');
assert.equal(qs.suche(ordner, 'tief').treffer[0].pfad, 'server/tief/mehr.ts', 'Auch tiefe Ordner werden durchsucht');

fs.rmSync(ordner, { recursive: true, force: true });
console.log('quellsicht: ok');
