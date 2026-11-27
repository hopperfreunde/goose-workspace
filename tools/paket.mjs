// Ein Release Paket fuer die Update Funktion bauen: pruefen, bauen, die Programmdateien sammeln, alles als Zip ablegen.
// Aufruf:  node tools/paket.mjs <tag> [betreff]
// Beispiel: node tools/paket.mjs v0.073 "Netz Reiter und Update Funktion"
// Das Zip landet in .runtime/pakete. Es wird als Anhang an ein GitHub Release mit demselben Tag gehaengt;
// die App sucht genau dort (Einstellungen > Updates, Repository Besitzer/Name).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ziel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = String(process.argv[2] || '').trim();
const betreff = String(process.argv[3] || '').trim() || tag;
if (!/^v\d+\.\d+(\.\d+)?$/.test(tag)) {
  console.error('Aufruf: node tools/paket.mjs <tag> [betreff]   zum Beispiel: node tools/paket.mjs v0.073 "Update Funktion"');
  process.exit(2);
}

// Was ins Paket gehoert. Dieselbe Liste wie in tools/einspielen.mjs: was dort ersetzt wird, muss hier drin sein.
// node_modules fehlt absichtlich: die bringt die Installation schon mit, und sie waere zig Megabyte gross.
const SATZ = ['server', 'web/src', 'web/dist', 'web/index.html', 'web/vite.config.ts', 'tools', 'package.json', 'tsconfig.json', 'start-app.mjs', 'start-app.bat', 'start.bat'];

const sag = (m) => console.log('[' + new Date().toLocaleTimeString('de-DE') + '] ' + m);
const lauf = (name, script, args, cwd) => {
  const p = path.join(ziel, 'node_modules', ...script);
  if (!fs.existsSync(p)) { console.error(name + ' nicht moeglich: ' + p + ' fehlt. Bitte npm install ausfuehren.'); process.exit(1); }
  const r = spawnSync(process.execPath, [p, ...args], { cwd: cwd || ziel, encoding: 'utf8', maxBuffer: 40_000_000 });
  if (r.status !== 0) {
    const zeilen = (String(r.stdout || '') + String(r.stderr || '')).split(/\r?\n/).filter(Boolean);
    const fehler = zeilen.filter((l) => /error|TS\d{3,5}/i.test(l));
    console.error(name + ' fehlgeschlagen:');
    console.error((fehler.length ? fehler : zeilen.slice(-12)).slice(0, 12).join('\n'));
    process.exit(1);
  }
  sag(name + ' bestanden');
};

// 1. Pruefen und bauen. Was hier nicht durchgeht, wird nicht veroeffentlicht.
lauf('Typpruefung', ['typescript', 'bin', 'tsc'], ['--noEmit', '-p', '.']);
lauf('Build', ['vite', 'bin', 'vite.js'], ['build', '--config', 'web/vite.config.ts']);
if (!fs.existsSync(path.join(ziel, 'web', 'dist', 'index.html'))) { console.error('Nach dem Build fehlt web/dist/index.html.'); process.exit(1); }

// 2. Die Programmdateien in einen eigenen Ordner kopieren. Der Ordnername ist der Tag, so heisst auch das Zip.
const ordner = 'goose-webui-' + tag;
const bas = path.join(ziel, '.runtime', 'pakete');
const quelle = path.join(bas, ordner);
const zip = path.join(bas, ordner + '.zip');
fs.rmSync(quelle, { recursive: true, force: true });
fs.mkdirSync(quelle, { recursive: true });
let anzahl = 0;
for (const e of SATZ) {
  const s = path.join(ziel, e);
  if (!fs.existsSync(s)) { sag('Fehlt und wird uebersprungen: ' + e); continue; }
  fs.cpSync(s, path.join(quelle, e), { recursive: true });
  anzahl++;
}
sag(anzahl + ' von ' + SATZ.length + ' Teilen kopiert');

// 3. Der Zettel zum Stand: Commit aus dem Repository, sonst nur Tag und Betreff. Die App zeigt ihn als laufende Version.
function gitInfo() {
  const r = spawnSync('git', ['-C', ziel, 'log', '-1', '--format=%H%n%s%n%cI'], { encoding: 'utf8' });
  const [commit, subjekt, zeit] = String(r.stdout || '').split(/\r?\n/);
  return r.status === 0 && commit ? { commit, zeit: zeit || '' } : { commit: '', zeit: new Date().toISOString() };
}
const gi = gitInfo();
fs.writeFileSync(path.join(quelle, 'stand.json'), JSON.stringify({ ...gi, betreff, release: tag, paket: new Date().toISOString() }, null, 2));
sag('stand.json geschrieben (' + tag + ', ' + betreff + ')');

// 4. Zippen. Windows bringt tar mit, das aus der Endung .zip das richtige Format waehlt; sonst PowerShell.
fs.rmSync(zip, { force: true });
let gepackt = false;
const tar = spawnSync('tar', ['-a', '-c', '-f', zip, '-C', bas, ordner], { encoding: 'utf8', windowsHide: true });
if (tar.status === 0 && fs.existsSync(zip)) gepackt = true;
if (!gepackt) {
  const ps = 'Compress-Archive -LiteralPath "' + quelle + '" -DestinationPath "' + zip + '" -Force';
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true });
  if (r.status === 0 && fs.existsSync(zip)) gepackt = true;
  else { console.error('Zippen fehlgeschlagen: ' + String(r.stderr || tar.stderr || '').slice(0, 500)); process.exit(1); }
}
const mb = (fs.statSync(zip).size / 1048576).toFixed(1).replace('.', ',');
sag('Paket fertig: ' + zip + ' (' + mb + ' MB)');
console.log('');
console.log('So veroeffentlichen:');
console.log('  1. Auf github.com im Repository ein neues Release anlegen, Tag ' + tag + '.');
console.log('  2. Die Datei ' + ordner + '.zip als Anhang hochladen.');
console.log('  3. Kurz beschreiben, was neu ist; dieser Text erscheint in den Einstellungen unter Updates.');
