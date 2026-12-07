// Test fuer den ganzen Update-Weg: node --test tools/update-einspielen.test.mjs
// Baut eine Wegwerf-Installation (eigener Port, eigene Datenbank), stellt einen nachgebauten GitHub Server
// davor (GOOSE_UPDATE_API) und laesst die App ein Release einspielen: nachsehen, laden, entpacken, ersetzen,
// neu starten. Danach wird geprueft, dass der neue Stand laeuft und dass die persoenlichen Daten unberuehrt sind.
// Dauer: etwa eine Minute (der Einspieler wartet 20 Sekunden, damit ein Chat in Ruhe fertig werden kann).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const quelle = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const portApp = 4713;
const portGit = 4711;
const tag = 'v9.99';
const ordner = 'goose-webui-' + tag;
const tmp = path.join(os.tmpdir(), 'gw-update-einspielen-' + portApp);
const rel = path.join(os.tmpdir(), 'gw-update-release-' + portApp);
const SATZ = ['server', 'tools', 'web/dist', 'web/index.html', 'web/vite.config.ts', 'package.json', 'tsconfig.json', 'start-app.mjs'];

for (const d of [tmp, rel]) fs.rmSync(d, { recursive: true, force: true });
fs.mkdirSync(rel, { recursive: true });
fs.mkdirSync(path.join(tmp, 'data'), { recursive: true });
for (const e of SATZ) if (fs.existsSync(path.join(quelle, e))) fs.cpSync(path.join(quelle, e), path.join(tmp, e), { recursive: true });

// Datenbank: eine Kopie der echten Daten (nur lesen geoeffnet), damit die App startet
const echteDaten = path.join(quelle, 'data', 'app.db');
if (fs.existsSync(echteDaten)) {
  try {
    execFileSync(process.execPath, ['-e', `const {DatabaseSync}=require('node:sqlite');new DatabaseSync(${JSON.stringify(echteDaten)},{readOnly:true}).exec("VACUUM INTO '${path.join(tmp, 'data', 'app.db').replace(/\\/g, '/')}'")`]);
  } catch { fs.copyFileSync(echteDaten, path.join(tmp, 'data', 'app.db')); }
}
assert.ok(fs.existsSync(path.join(tmp, 'data', 'app.db')), 'Ohne Datenbank startet die Wegwerf-Installation nicht');

// Das Release: derselbe Programmstand unter einem Ordner im Zip, so wie GitHub es ausliefert
const paketOrdner = path.join(rel, ordner);
fs.mkdirSync(paketOrdner, { recursive: true });
for (const e of SATZ) if (fs.existsSync(path.join(quelle, e))) fs.cpSync(path.join(quelle, e), path.join(paketOrdner, e), { recursive: true });
fs.writeFileSync(path.join(paketOrdner, 'stand.json'), JSON.stringify({ commit: '', betreff: 'Testrelease ' + tag, zeit: new Date().toISOString(), release: tag }));
const zip = path.join(rel, ordner + '.zip');
const z = spawnSync('python3', ['-m', 'zipfile', '-c', zip, paketOrdner], { encoding: 'utf8' });
assert.equal(z.status, 0, 'Zip bauen fehlgeschlagen: ' + String(z.stderr || '').slice(0, 300));
assert.ok(fs.statSync(zip).size > 50000, 'Das Testpaket ist zu klein: ' + fs.statSync(zip).size);

// Nachgebauter GitHub Server: neuestes Release mit Zip als Anhang
const git = http.createServer((req, res) => {
  if (req.url === '/repos/besitzer/goose-webui/releases/latest') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      tag_name: tag, name: 'Testrelease ' + tag, body: 'Ein Release aus dem Test.', published_at: new Date().toISOString(),
      assets: [{ name: ordner + '.zip', browser_download_url: 'http://127.0.0.1:' + portGit + '/download/' + ordner + '.zip', size: fs.statSync(zip).size }]
    }));
    return;
  }
  if (req.url === '/download/' + ordner + '.zip') {
    res.writeHead(200, { 'content-type': 'application/zip' });
    fs.createReadStream(zip).pipe(res);
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' }); res.end('{}');
});
await new Promise((r) => git.listen(portGit, '127.0.0.1', r));

const env = { ...process.env, PORT: String(portApp), GOOSE_LAN: '0', GOOSE_BIN: path.join(tmp, 'kein-goose.exe'), GOOSE_UPDATE_API: 'http://127.0.0.1:' + portGit, GOOSE_UPDATE_REPO: 'besitzer/goose-webui' };
const logDatei = fs.openSync(path.join(tmp, 'server.log'), 'w');
let kind = spawn(process.execPath, ['server/main.ts'], { cwd: tmp, env, stdio: ['ignore', logDatei, logDatei], windowsHide: true });
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const da = async () => { try { return (await fetch('http://127.0.0.1:' + portApp + '/', { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
const toete = (p) => { try { p.kill('SIGKILL'); } catch { /* schon weg */ } };
// Nach dem Test kann ein neu gestarteter Server uebrig sein: beendet wird, wessen Arbeitsordner die
// Wegwerf-Installation ist. Nur so bleibt der eigene Rechner sauber, ohne fremde Prozesse zu treffen.
function eigeneProzesse() {
  const aus = [];
  try {
    for (const n of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(n)) continue;
      let cmd = '';
      try { cmd = fs.readFileSync('/proc/' + n + '/cmdline', 'utf8').replace(/\0/g, ' '); } catch { continue; }
      if (!/server\/main\.ts/.test(cmd)) continue;
      let cwd = '';
      try { cwd = fs.readlinkSync('/proc/' + n + '/cwd'); } catch { continue; }
      if (path.resolve(cwd) === tmp) aus.push(Number(n));
    }
  } catch { /* kein /proc */ }
  return aus;
}
const aufraeumen = () => {
  try { git.close(); } catch { /* */ }
  toete(kind);
  for (const p of eigeneProzesse()) { try { process.kill(p, 'SIGKILL'); } catch { /* schon weg */ } }
};

try {
  let oben = false;
  for (let i = 0; i < 60 && !oben; i++) { await warte(500); oben = await da(); }
  assert.ok(oben, 'Die Wegwerf-Installation startet nicht: ' + String(fs.readFileSync(path.join(tmp, 'server.log'), 'utf8')).slice(-800));

  const { DatabaseSync } = await import('node:sqlite');
  let db = new DatabaseSync(path.join(tmp, 'data', 'app.db'));
  const token = db.prepare("select value from settings where key = 'appToken'").get()?.value;
  assert.ok(token, 'Kein Zugangskennzeichen in der Datenbank');
  // Ein Merker in den Daten: er muss das Update ueberleben
  db.prepare("insert into settings (key, value) values ('testMerker', 'bleibt') on conflict(key) do update set value = 'bleibt'").run();
  db.close();
  // Ein Merker in den Programmdateien: web/dist wird ersetzt, er muss verschwinden
  fs.writeFileSync(path.join(tmp, 'web', 'dist', 'nur-im-alten-stand.txt'), 'weg damit');

  const ruf = async (weg, opts = {}) => {
    const r = await fetch('http://127.0.0.1:' + portApp + weg, { method: opts.method || 'GET', headers: { 'x-token': token, 'content-type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };

  const vorher = await ruf('/api/update');
  assert.equal(vorher.status, 200);
  assert.equal(vorher.body.repo, 'besitzer/goose-webui', 'Das Repository kommt aus der Umgebung');

  const geprueft = await ruf('/api/update/pruefen', { method: 'POST', body: {} });
  assert.equal(geprueft.status, 200);
  assert.equal(geprueft.body.fehler, '', 'Die Abfrage darf nicht scheitern: ' + geprueft.body.fehler);
  assert.equal(geprueft.body.neueste?.tag, tag);
  assert.equal(geprueft.body.verfuegbar, true, 'Das Release muss als neuer gelten');

  const start = await ruf('/api/update/installieren', { method: 'POST', body: {} });
  assert.equal(start.status, 200, 'Einspielen wird angenommen: ' + JSON.stringify(start.body));
  assert.equal(start.body.gestartet, true);

  // Der Einspieler wartet 20 s, ersetzt dann und startet neu. Danach muss die App wieder antworten
  // und den neuen Stand zeigen (hoechstens zwei Minuten).
  let danach = null;
  for (let i = 0; i < 90; i++) {
    await warte(2000);
    if (!(await da())) continue;
    const st = await ruf('/api/update');
    if (st.status === 200 && String(st.body.release) === tag) { danach = st.body; break; }
  }
  assert.ok(danach, 'Die App zeigt nach dem Einspielen nicht das Release ' + tag + ': ' + JSON.stringify(danach)
    + ' | Einspieler: ' + (fs.existsSync(path.join(tmp, '.runtime', 'einspielen.json')) ? fs.readFileSync(path.join(tmp, '.runtime', 'einspielen.json'), 'utf8').slice(0, 500) : 'kein Ergebnis'));

  // Der neue Stand laeuft, die Versionsanzeige stimmt
  assert.ok(String(danach.laeuft).includes(tag), 'Die laufende Version nennt das Release: ' + danach.laeuft);
  assert.equal(danach.betreff, 'Testrelease ' + tag);
  // Die Seite antwortet schon, bevor der Einspieler sein Ergebnis geschrieben hat: darauf warten.
  const ergDatei = path.join(tmp, '.runtime', 'einspielen.json');
  let erg = null;
  for (let i = 0; i < 90 && !erg; i++) {
    try { const j = JSON.parse(fs.readFileSync(ergDatei, 'utf8')); if (j && j.ok === true) erg = j; } catch { /* noch nicht geschrieben */ }
    if (!erg) await warte(1000);
  }
  assert.ok(erg, 'Der Einspieler meldet keinen Erfolg: ' + (fs.existsSync(ergDatei) ? fs.readFileSync(ergDatei, 'utf8').slice(0, 600) : 'kein Ergebnis geschrieben'));

  // Programmdateien sind ersetzt, persoenliche Daten nicht angeruehrt
  assert.ok(!fs.existsSync(path.join(tmp, 'web', 'dist', 'nur-im-alten-stand.txt')), 'Der alte Stand liegt noch da, es wurde nicht ersetzt');
  db = new DatabaseSync(path.join(tmp, 'data', 'app.db'), { readOnly: true });
  assert.equal(db.prepare("select value from settings where key = 'testMerker'").get()?.value, 'bleibt', 'Die Datenbank wurde angetastet');
  db.close();
  for (const verboten of ['.env', '.git', 'node_modules']) assert.ok(!fs.existsSync(path.join(tmp, verboten)), verboten + ' gehoert nicht in die Installation');
  assert.ok(fs.existsSync(path.join(tmp, 'data', 'app.db')), 'Die Datenbank fehlt nach dem Update');

  console.log('Update aus GitHub: pruefen, laden, einspielen, neu starten bestanden; Daten unberuehrt');
} finally {
  aufraeumen();
  for (const d of [tmp, rel]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* Windows haelt Dateien */ } }
}
