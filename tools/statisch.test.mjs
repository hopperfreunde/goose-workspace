// Auslieferung der Oberfläche (server/statisch.ts): node tools/statisch.test.mjs
// Prüft die Wege, die vorher in main.ts steckten: Bündel, eigene Seiten, Ausbruch aus dem Ordner, Token in der Startseite.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as st from '../server/statisch.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'statisch-'));
const dist = path.join(tmp, 'dist'); const ansi = path.join(tmp, 'ansichten');
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
fs.mkdirSync(path.join(ansi, 'galerie'), { recursive: true });
fs.writeFileSync(path.join(dist, 'index.html'), '<p>__APP_TOKEN__</p>');
fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
fs.writeFileSync(path.join(dist, 'app.webmanifest'), '{}');
fs.writeFileSync(path.join(ansi, 'galerie', 'index.html'), '<p>Bilder</p>');
fs.writeFileSync(path.join(ansi, 'galerie', 'bild.png'), 'x');
fs.writeFileSync(path.join(tmp, 'geheim.txt'), 'nein');
const orte = { dist, ansichten: ansi, token: 'abc123' };

// Unechte Antwort: merkt sich Status, Köpfe und Rumpf, damit die Auslieferung ohne echten Server prüfbar ist
function antwort() {
  const r = { status: 0, kopf: {}, rumpf: '' };
  r.writeHead = (s, k) => { r.status = s; r.kopf = k || {}; return r; };
  r.end = (b) => { r.rumpf = b === undefined ? '' : String(b); return r; };
  return r;
}
const hol = (pfad) => { const r = antwort(); st.serveStatic(r, new URL('http://x' + pfad), orte); return r; };

// 1. Die Startseite bekommt das echte Token und darf nie zwischengespeichert werden
const index = hol('/');
assert.equal(index.status, 200);
assert.equal(index.rumpf, '<p>abc123</p>');
assert.equal(index.kopf['cache-control'], 'no-store');
assert.match(index.kopf['content-type'], /text\/html/);

// 2. Andere Dateien kommen mit Typ und Zwischenspeicher, ohne Token im Rumpf
const js = hol('/assets/app.js');
assert.equal(js.status, 200); assert.equal(js.rumpf, 'console.log(1)');
assert.equal(js.kopf['content-type'], 'text/javascript'); assert.equal(js.kopf['cache-control'], 'max-age=3600');

// 3. Die Manifest-Endung wird als Typ erkannt (vorher fehlte sie im Bauordner)
assert.equal(hol('/app.webmanifest').kopf['content-type'], 'application/manifest+json');

// 4. Eigene Seiten des Agenten liegen unter /ansichten/ und sind im Rahmen erlaubt
const seite = hol('/ansichten/galerie/');
assert.equal(seite.status, 200); assert.equal(seite.rumpf, '<p>Bilder</p>');
assert.equal(seite.kopf['cache-control'], 'no-store');
assert.equal(seite.kopf['x-frame-options'], 'SAMEORIGIN', 'eigene Seiten dürfen eingebettet werden');
assert.match(seite.kopf['content-security-policy'], /frame-ancestors 'self'/);
assert.equal(hol('/ansichten/galerie/bild.png').kopf['content-type'], 'image/png', 'Bilder mit richtigem Typ');
assert.equal(hol('/ansichten').status, 404, 'ohne Startseite im Ordner: nicht gefunden');

// 5. Ausbruch aus dem Ordner wird abgewiesen, nicht aufgelöst. Ein offenes «..» räumt schon der URL-Leser weg
// (die Anfrage landet dann einfach nicht im Ordner), ein kodiertes «..» kommt erst beim Dekodieren an und muss hier scheitern.
assert.equal(hol('/ansichten/%2e%2e%2fgeheim.txt').status, 403);
assert.equal(hol('/%2e%2e%2fgeheim.txt').status, 403);
assert.equal(hol('/ansichten/../geheim.txt').status, 404, 'offenes «..» zeigt nie auf die Datei daneben');

// 6. Fehlende Dateien melden 404 als JSON, nicht als Absturz
const fehlt = hol('/gibtsnicht.js');
assert.equal(fehlt.status, 404); assert.match(fehlt.rumpf, /nicht gefunden/);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('statisch.test: alle Fälle bestanden');
