// Eigene Ansichtsseiten veroeffentlichen: kopiert einen Ordner (oder eine einzelne HTML Datei) nach data/ansichten/<name>.
// Von dort liefert sie die laufende App selbst aus, unter /ansichten/<name>/. Relative Adresse, also auf jedem Geraet
// erreichbar, auch am Handy, und im Vorschau-Reiter einbettbar. Ein Neubau der Oberflaeche loescht sie nicht.
//
// Aufruf:  node tools/ansicht.mjs <Quelle> [Name]
//          Quelle ist ein Ordner mit index.html oder eine einzelne .html Datei.
//          Ohne Name wird der Ordnername genommen (bei einer Datei der Dateiname ohne Endung).
//          node tools/ansicht.mjs --liste      zeigt die vorhandenen Ansichten
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZIEL = path.join(ROOT, 'data', 'ansichten');

const sauber = (s) =>
  String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

function liste() {
  const da = fs.existsSync(ZIEL) ? fs.readdirSync(ZIEL, { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
  if (!da.length) return console.log('Noch keine Ansichten in ' + ZIEL);
  console.log('Ansichten in ' + ZIEL + ':');
  for (const d of da.sort((a, b) => a.name.localeCompare(b.name))) console.log('  /ansichten/' + d.name + '/');
}

const [quelle, nameArg] = process.argv.slice(2);
if (!quelle || quelle === '--liste' || quelle === '-l') { liste(); process.exit(0); }
if (!fs.existsSync(quelle)) { console.error('Nicht gefunden: ' + quelle); process.exit(1); }
const stat = fs.statSync(quelle);
if (!stat.isDirectory() && !stat.isFile()) { console.error('Weder Ordner noch Datei: ' + quelle); process.exit(1); }

const name = sauber(nameArg || (stat.isDirectory() ? path.basename(quelle) : path.basename(quelle, path.extname(quelle))));
if (!name) { console.error('Kein brauchbarer Name. Bitte einen Namen angeben.'); process.exit(1); }
if (!stat.isDirectory() && path.extname(quelle).toLowerCase() !== '.html') {
  console.error('Einzelne Dateien muessen .html sein. Für Bilder und Beilagen den ganzen Ordner angeben.');
  process.exit(1);
}

const ziel = path.join(ZIEL, name);
if (!ziel.startsWith(ZIEL + path.sep)) { console.error('Ziel liegt ausserhalb von ' + ZIEL); process.exit(1); }

fs.mkdirSync(ZIEL, { recursive: true });
fs.rmSync(ziel, { recursive: true, force: true });
fs.mkdirSync(ziel, { recursive: true });

let dateien = 0;
if (stat.isDirectory()) {
  fs.cpSync(quelle, ziel, { recursive: true });
  dateien = (function zaehle(d) {
    return fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? zaehle(path.join(d, e.name)) : 1), 0);
  })(ziel);
  if (!fs.existsSync(path.join(ziel, 'index.html'))) {
    const html = fs.readdirSync(ziel).filter((f) => f.toLowerCase().endsWith('.html'));
    if (html.length === 1) fs.copyFileSync(path.join(ziel, html[0]), path.join(ziel, 'index.html'));
    else console.warn('Hinweis: im Ordner liegt keine index.html. Die Adresse muss dann auf die Datei zeigen.');
  }
} else {
  fs.copyFileSync(quelle, path.join(ziel, 'index.html'));
  dateien = 1;
}

console.log('Veroeffentlicht: /ansichten/' + name + '/  (' + dateien + (dateien === 1 ? ' Datei' : ' Dateien') + ')');
console.log('Im Vorschau-Reiter als Adresse eintragen: /ansichten/' + name + '/');
