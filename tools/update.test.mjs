// Test fuer die Update Routen: node --test tools/update.test.mjs
// Startet eine Serverkopie in einem Wegwerfordner (eigener Port, Goose absichtlich ungueltig, Datenbankkopie)
// und fragt die drei Wege ab: Stand lesen, Repository eintragen, nachsehen. Der Weg zum Einspielen wird nur
// abgewiesen geprueft (ohne Release gibt es nichts zu installieren), damit der Test nichts veraendert.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const quelle = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4712;
const tmp = path.join(os.tmpdir(), 'gw-update-test-' + port);
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(path.join(tmp, 'data'), { recursive: true });
fs.cpSync(path.join(quelle, 'server'), path.join(tmp, 'server'), { recursive: true });
for (const f of ['package.json', 'tsconfig.json']) if (fs.existsSync(path.join(quelle, f))) fs.copyFileSync(path.join(quelle, f), path.join(tmp, f));
const echteDaten = path.join(quelle, 'data', 'app.db');
if (fs.existsSync(echteDaten)) {
  try { execFileSync(process.execPath, ['-e', `const {DatabaseSync}=require('node:sqlite');new DatabaseSync(${JSON.stringify(echteDaten)},{readOnly:true}).exec("VACUUM INTO '${path.join(tmp, 'data', 'app.db').replace(/\\/g, '/')}'")`]); }
  catch { fs.copyFileSync(echteDaten, path.join(tmp, 'data', 'app.db')); }
}
const env = { ...process.env, PORT: String(port), GOOSE_LAN: '0', GOOSE_BIN: path.join(tmp, 'kein-goose.exe') };
const log = fs.openSync(path.join(tmp, 'server.log'), 'w');
const kind = spawn(process.execPath, ['server/main.ts'], { cwd: tmp, env, stdio: ['ignore', log, log], windowsHide: true });
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const aufraeumen = () => { try { process.platform === 'win32' ? execFileSync('taskkill', ['/PID', String(kind.pid), '/T', '/F']) : kind.kill('SIGKILL'); } catch { /* schon weg */ } };

try {
  let oben = false;
  for (let i = 0; i < 60 && !oben; i++) { await warte(500); try { oben = (await fetch('http://127.0.0.1:' + port + '/')).status > 0; } catch { /* noch nicht */ } }
  assert.ok(oben, 'Der Testserver startet nicht: ' + String(fs.readFileSync(path.join(tmp, 'server.log'), 'utf8')).slice(-800));

  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(tmp, 'data', 'app.db'), { readOnly: true });
  const token = db.prepare("select value from settings where key = 'appToken'").get()?.value;
  assert.ok(token, 'Kein Zugangskennzeichen in der Datenbank');
  const ruf = async (weg, opts = {}) => {
    const r = await fetch('http://127.0.0.1:' + port + weg, { method: opts.method || (opts.body ? 'PUT' : 'GET'), headers: { 'x-token': token, 'content-type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };

  // 1. Stand lesen: die Felder, auf die sich die Oberflaeche verlaesst
  const stand = await ruf('/api/update');
  assert.equal(stand.status, 200);
  for (const feld of ['repo', 'laeuft', 'release', 'verfuegbar', 'neueste', 'unterwegs', 'fehler']) assert.ok(feld in stand.body, 'Feld fehlt: ' + feld);
  assert.equal(stand.body.verfuegbar, false, 'Ohne Pruefung ist kein Update bekannt');

  // 2. Ein unsinniges Repository wird abgewiesen, ein richtiges uebernommen
  const falsch = await ruf('/api/update/repo', { method: 'PUT', body: { repo: 'kein schraegstrich' } });
  assert.equal(falsch.status, 400, 'Unsinnige Angabe muss abgewiesen werden');
  const richtig = await ruf('/api/update/repo', { method: 'PUT', body: { repo: 'besitzer/goose-webui' } });
  assert.equal(richtig.status, 200);
  assert.equal(richtig.body.repo, 'besitzer/goose-webui');

  // 3. Nachsehen: GitHub ist erreichbar oder nicht, in jedem Fall kommt eine Antwort und kein Absturz.
  //    Ein unbekanntes Repository fuehrt zu einem erklaerten Fehler statt zu einer Ausnahme.
  const geprueft = await ruf('/api/update/pruefen', { method: 'POST', body: {} });
  assert.equal(geprueft.status, 200);
  assert.equal(typeof geprueft.body.fehler, 'string');
  assert.ok(geprueft.body.geprueft > 0, 'Der Zeitpunkt der Pruefung fehlt');
  assert.equal(geprueft.body.verfuegbar, false);

  // 4. Ohne bekanntes Release wird das Einspielen sauber abgewiesen (409), nicht halb ausgefuehrt
  const installiert = await ruf('/api/update/installieren', { method: 'POST', body: {} });
  assert.equal(installiert.status, 409);

  // 5. Der Server lebt nach allen Abfragen noch
  assert.equal((await ruf('/api/update')).status, 200);
  console.log('Update Routen: alle Pruefungen bestanden');
} finally {
  aufraeumen();
}