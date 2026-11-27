// Meldet eine Änderung, die ein Chat selbst gemacht hat, als «Direktvorhaben» in der Abnahme des Projekts.
// Aufruf im Projektordner oder im Arbeitsordner des Chats:
//   node vorhaben-direkt.mjs --titel "Kurzer Titel" --text "Was wurde geändert, in zwei bis vier Sätzen" [--art feature|fehler]
//        [--bereich "Chat"] [--eingespielt] [--commit <hash>] [--ordner <pfad>] [--chat <id>] [--probe] [--port 4777]
// Ohne --commit wird der letzte Commit des Ordners genommen. Mit --eingespielt gilt die Änderung schon als eingespielt.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const wert = (n, v = null) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : v; };
const flagge = (n) => args.includes('--' + n);
const fehler = (m, c = 1) => { console.error(m); process.exit(c); };

const titel = wert('titel'); const text = wert('text');
if (!titel || !text) fehler('Es fehlen --titel und --text.', 2);
const ordner = path.resolve(wert('ordner', process.cwd()));
const port = wert('port', '4777'); const BASIS = 'http://127.0.0.1:' + port;
const appOrdner = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = wert('db', path.join(appOrdner, 'data', 'app.db'));

const git = (...a) => { try { return execFileSync('git', a, { cwd: ordner, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const commit = wert('commit') || git('rev-parse', 'HEAD');
if (!/^[0-9a-f]{7,40}$/i.test(commit)) fehler('Kein Commit gefunden. Erst committen, dann melden (oder --commit angeben).', 2);
const dateien = git('show', '--name-only', '--format=', commit).split(/\r?\n/).filter(Boolean).slice(0, 30);
const zweig = git('rev-parse', '--abbrev-ref', 'HEAD');

let token = wert('token');
if (!token) {
  try { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(DB, { readOnly: true }); token = d.prepare("select value from settings where key = 'appToken'").get()?.value; d.close(); } catch { /* */ }
}
if (!token) fehler('Kein Token gefunden. Pfad der App-Datenbank prüfen (' + DB + ') oder --token angeben.', 2);

const hole = async (p, opt = {}) => {
  const r = await fetch(BASIS + p, { ...opt, headers: { 'x-token': token, 'content-type': 'application/json', origin: BASIS } });
  const t = await r.text(); let d = null; try { d = JSON.parse(t); } catch { /* */ }
  if (!r.ok) throw new Error((d && d.error) || 'HTTP ' + r.status + ': ' + t.slice(0, 300));
  return d;
};

// Projekt: Arbeitsordner eines Chat-Zweigs (<projekt>.wt\chat-…) gehört zum Projekt davor
const norm = (s) => String(s || '').replace(/[\\/]+$/, '').toLowerCase();
const basis = norm(ordner).replace(/\.wt[\\/].*$/, '');
const st = await hole('/api/state');
const projekt = (st.projects || []).find((x) => norm(x.folder) === basis || basis.startsWith(norm(x.folder) + path.sep));
if (!projekt) fehler('Zu diesem Ordner gehört kein Projekt der Weboberfläche: ' + ordner + '. Vorhanden: ' + (st.projects || []).map((x) => x.name + ' → ' + x.folder).join('; '));

console.log('Projekt: ' + projekt.name + ' | Ordner: ' + ordner + ' | Zweig: ' + zweig + ' | Commit: ' + commit.slice(0, 7) + ' | Dateien: ' + dateien.length);
if (flagge('probe')) { console.log('Trockenlauf: nichts gesendet.'); process.exit(0); }

const antwort = await hole('/api/projects/' + projekt.id + '/plan/direkt', {
  method: 'POST',
  body: JSON.stringify({ titel, text, art: wert('art', 'feature'), bereich: wert('bereich', 'Chat'), commit, dateien, ordner, chat: wert('chat'), eingespielt: flagge('eingespielt') }),
});
console.log('Angelegt: Nr. ' + String(antwort.created).slice(2) + (antwort.zweig ? ' (Zweig ' + antwort.zweig + ')' : '') + (antwort.eingespielt ? ', schon eingespielt' : ', für den Hauptzweig vorgemerkt'));
