// Ein Release Paket fuer die Update Funktion bauen: pruefen, bauen, nur Programmdateien sammeln, alles als Zip ablegen.
// Aufruf:  node tools/paket.mjs <tag> [betreff] [--repo besitzer/name] [--ohne-bau]
// Beispiel: node tools/paket.mjs v0.048 "Update aus Datei und saubere Pakete"
//
// Das Zip landet in .runtime/pakete. Es enthaelt nur Programmdateien: keine Chats, keine Datenbank,
// keine Schluessel, keine Protokolle und keine Projektordner. Ein Manifest mit Pruefsumme liegt bei.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PROGRAMM, verboten, pruefeBaum, kennblatt, pruefeZipListe } from './paketregeln.mjs';

const ziel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roh = process.argv.slice(2);
const flag = (n) => roh.includes('--' + n);
const wert = (n) => { const i = roh.indexOf('--' + n); return i >= 0 ? String(roh[i + 1] || '').trim() : ''; };
const frei = roh.filter((a, i) => !a.startsWith('--') && !(i > 0 && roh[i - 1].startsWith('--')));
const tag = String(frei[0] || '').trim();
const betreff = String(frei[1] || '').trim() || tag;
const repo = String(wert('repo') || process.env.GOOSE_UPDATE_REPO || '').trim();
const ohneBau = flag('ohne-bau');

if (!/^v\d+\.\d+(\.\d+)?$/.test(tag)) {
  console.error('Aufruf: node tools/paket.mjs <tag> [betreff] [--repo besitzer/name] [--ohne-bau]');
  console.error('Beispiel: node tools/paket.mjs v0.048 "Update aus Datei" --repo maxmustermann/goose-webui');
  process.exit(2);
}
if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  console.error('Die Angabe --repo muss die Form Besitzer/Name haben, zum Beispiel maxmustermann/goose-webui.');
  process.exit(2);
}

const sag = (m) => console.log('[' + new Date().toLocaleTimeString('de-DE') + '] ' + m);
const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',');

// Hilfsprogramme aus der eigenen Installation starten, aber im Zwischenordner arbeiten.
function lauf(name, scriptRel, args, cwd) {
  const p = path.join(ziel, 'node_modules', ...scriptRel);
  if (!fs.existsSync(p)) {
    console.error(name + ' nicht moeglich: ' + p + ' fehlt. Bitte npm install ausfuehren.');
    process.exit(1);
  }
  const r = spawnSync(process.execPath, [p, ...args], { cwd, encoding: 'utf8', maxBuffer: 60_000_000 });
  if (r.status !== 0) {
    const zeilen = (String(r.stdout || '') + String(r.stderr || '')).split(/\r?\n/).filter(Boolean);
    const fehler = zeilen.filter((l) => /error|TS\d{3,5}/i.test(l));
    console.error(name + ' fehlgeschlagen:');
    console.error((fehler.length ? fehler : zeilen.slice(-12)).slice(0, 12).join('\n'));
    process.exit(1);
  }
  sag(name + ' bestanden');
}

// Verbotene Dateien aus dem Zwischenordner entfernen (z. B. ein versehentliches server/.env).
function raeumeAuf(dir, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    const p = path.join(dir, e.name);
    if (verboten(r)) { fs.rmSync(p, { recursive: true, force: true }); continue; }
    if (e.isDirectory()) raeumeAuf(p, r);
  }
}

function gitInfo() {
  const r = spawnSync('git', ['-C', ziel, 'log', '-1', '--format=%H%n%s%n%cI'], { encoding: 'utf8' });
  const [commit, subjekt, zeit] = String(r.stdout || '').split(/\r?\n/);
  return r.status === 0 && commit ? { commit, zeit: zeit || '' } : { commit: '', zeit: new Date().toISOString() };
}

// ---------- 1. Zwischenordner mit genau den Programmteilen ----------
// Der Ordner traegt gleich den Namen, den er im Zip bekommt (goose-webui-<tag>), damit das Packen
// weiter unten genau diesen Ordner meint und nicht einen, den es gar nicht gibt.
const ordner = 'goose-webui-' + tag;
const bau = path.join(ziel, '.runtime', 'paketbau');
const staging = path.join(bau, ordner);
fs.rmSync(staging, { recursive: true, force: true });
fs.mkdirSync(staging, { recursive: true });
let kopiert = 0;
for (const e of PROGRAMM) {
  const s = path.join(ziel, e);
  if (!fs.existsSync(s)) { sag('Fehlt und wird uebersprungen: ' + e); continue; }
  const d = path.join(staging, e);
  fs.mkdirSync(path.dirname(d), { recursive: true });
  fs.cpSync(s, d, { recursive: true });
  kopiert++;
}
raeumeAuf(staging);
sag(kopiert + ' von ' + PROGRAMM.length + ' Teilen kopiert, verbotene Dateien aussortiert');

// ---------- 2. Typpruefung und Build im Zwischenordner ----------
// So bleibt die laufende Installation unberuehrt, bis der Nutzer das Paket wirklich einspielt.
if (!ohneBau) {
  lauf('Typpruefung', ['typescript', 'bin', 'tsc'], ['--noEmit', '-p', '.'], staging);
  lauf('Build', ['vite', 'bin', 'vite.js'], ['build', '--config', 'web/vite.config.ts'], staging);
} else {
  sag('Build uebersprungen (--ohne-bau), web/dist wird uebernommen wie es ist');
}
if (!fs.existsSync(path.join(staging, 'web', 'dist', 'index.html'))) {
  console.error('Im Paket fehlt web/dist/index.html. Ohne gebaute Oberflaeche ist es kein Update.');
  process.exit(1);
}

// ---------- 3. Standzettel und Manifest ----------
const gi = gitInfo();
const stand = { ...gi, betreff, release: tag, paket: new Date().toISOString() };
if (repo) stand.repo = repo;
fs.writeFileSync(path.join(staging, 'stand.json'), JSON.stringify(stand, null, 2));
const kb = kennblatt(staging, { tag, betreff, repo, commit: gi.commit, ausgeschlossen: ['data', 'plan', '.env', '.runtime', '.rueckfall', '.git', '.goose-agents', 'node_modules', 'Protokolle', 'Datenbanken'] });
fs.writeFileSync(path.join(staging, 'paket.json'), JSON.stringify(kb, null, 2));

const pruefung = pruefeBaum(staging);
if (pruefung.fehlt.length) {
  console.error('Im Paket fehlen Pflichtteile: ' + pruefung.fehlt.join(', '));
  process.exit(1);
}
if (pruefung.verboten.length) {
  console.error('Im Paket stehen verbotene Dateien: ' + pruefung.verboten.slice(0, 10).join(', '));
  process.exit(1);
}
sag('Manifest geschrieben: ' + kb.dateien + ' Dateien, ' + mb(kb.bytes) + ' MB, SHA256 ' + kb.sha256.slice(0, 16) + ' …');

// ---------- 4. Zippen ----------
const bas = path.join(ziel, '.runtime', 'pakete');
fs.mkdirSync(bas, { recursive: true });
const zip = path.join(bas, ordner + '.zip');
fs.rmSync(zip, { force: true });
let gepackt = false;
function versuch(befehl, args, cwd) {
  const r = spawnSync(befehl, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 20_000_000 });
  return r.status === 0 && fs.existsSync(zip);
}
if (process.platform === 'win32') {
  gepackt = versuch('tar', ['-a', '-c', '-f', zip, '-C', bau, ordner], bau);
  if (!gepackt) gepackt = versuch('powershell', ['-NoProfile', '-Command', 'Compress-Archive -LiteralPath "' + staging + '" -DestinationPath "' + zip + '" -Force'], bau);
} else {
  gepackt = versuch('zip', ['-qr', zip, ordner], bau);
  if (!gepackt) gepackt = versuch('python3', ['-m', 'zipfile', '-c', zip, ordner], bau);
}
if (!gepackt) { console.error('Zippen fehlgeschlagen. Bitte zip oder python3 installieren.'); process.exit(1); }

// ---------- 5. Das fertige Zip noch einmal ansehen ----------
let namen = [];
const liste = process.platform === 'win32'
  ? spawnSync('tar', ['-tf', zip], { encoding: 'utf8' })
  : spawnSync('unzip', ['-Z1', zip], { encoding: 'utf8' });
if (liste.status === 0) namen = String(liste.stdout || '').split(/\r?\n/).filter(Boolean);
if (!namen.length) { console.error('Das Zip ist leer. Das Packen hat nichts gefunden, bitte den Lauf oben pruefen.'); fs.rmSync(zip, { force: true }); process.exit(1); }
const schlecht = pruefeZipListe(namen);
if (schlecht.length) { console.error('Das Zip enthaelt verbotene Pfade: ' + schlecht.slice(0, 10).join(', ')); fs.rmSync(zip, { force: true }); process.exit(1); }
for (const pflicht of ['server/main.ts', 'web/dist/index.html', 'stand.json']) {
  if (namen.length && !namen.some((n) => n === ordner + '/' + pflicht)) {
    console.error('Im Zip fehlt ' + pflicht + '.');
    fs.rmSync(zip, { force: true }); process.exit(1);
  }
}
const zipBytes = fs.statSync(zip).size;
const zipHash = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');

const hinweis = [
  'Goose Workspace ' + tag + ' – ' + betreff,
  'Erstellt: ' + new Date().toLocaleString('de-DE'),
  'Paket: ' + ordner + '.zip (' + mb(zipBytes) + ' MB)',
  'SHA256: ' + zipHash,
  'Inhalt: nur Programmdateien. Keine Chats, keine Datenbank, keine API-Schluessel.',
  '',
  'Verteilen ueber GitHub:',
  '  1. Im oeffentlichen Repository ein Release mit dem Tag ' + tag + ' anlegen.',
  '  2. ' + ordner + '.zip als Anhang hochladen.',
  '  3. Kurz beschreiben, was neu ist; der Text erscheint in Einstellungen > Updates.',
  '  4. In der App unter Einstellungen > Updates das Repository eintragen: ' + (repo || 'Besitzer/Name'),
  '',
  'Verteilen ohne GitHub:',
  '  Die Zip weitergeben und von Hand entpacken. Sehr alte Fassungen ohne Update-Knopf muessen einmalig so',
  '  ersetzt werden; der Ordner data (Chats, Datenbank, Schluessel) bleibt dabei unberuehrt.',
  '',
  'Vor dem Einspielen wird der jetzige Stand gesichert. Startet der neue nicht, kehrt die App selbst zurueck.'
].join('\r\n');
fs.writeFileSync(path.join(bas, ordner + '-HINWEIS.txt'), hinweis, 'utf8');

sag('Paket fertig: ' + zip + ' (' + mb(zipBytes) + ' MB)');
console.log('');
console.log(hinweis);
