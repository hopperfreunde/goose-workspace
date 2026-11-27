// Routenvergleich (S4): Serverkopie in einem Wegwerfordner starten (eigener Port, Datenkopie, Goose Pfad ungültig),
// dann Routen abfragen. Aufruf: node tools/routenvergleich.cjs <quelle> <port> <ausgabe.json>
const fs = require('fs'); const path = require('path'); const os = require('os'); const { spawn, execFileSync } = require('child_process');
const [quelle, port, aus] = [path.resolve(process.argv[2]), Number(process.argv[3]), process.argv[4]];
const tmp = path.join(os.tmpdir(), 'gw-lauftest-' + port); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(path.join(tmp, 'data'), { recursive: true });
fs.cpSync(path.join(quelle, 'server'), path.join(tmp, 'server'), { recursive: true });
for (const f of ['package.json', 'stand.json', 'tsconfig.json']) if (fs.existsSync(path.join(quelle, f))) fs.copyFileSync(path.join(quelle, f), path.join(tmp, f));
const echteDaten = path.resolve(__dirname, '..', 'data');
// Datenbank konsistent kopieren (SQLite mit WAL): per node:sqlite Backup, sonst Dateikopie
try { execFileSync(process.execPath, ['-e', `const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(${JSON.stringify(path.join(echteDaten, 'app.db'))},{readOnly:true});d.exec("VACUUM INTO '${path.join(tmp, 'data', 'app.db').replace(/\\/g, '/')}'");`]); } catch (e) { fs.copyFileSync(path.join(echteDaten, 'app.db'), path.join(tmp, 'data', 'app.db')); }
const env = { ...process.env, PORT: String(port), GOOSE_LAN: '0', GOOSE_BIN: path.join(tmp, 'kein-goose.exe') };
const log = fs.openSync(path.join(tmp, 'server.log'), 'w');
const ch = spawn(process.execPath, ['server/main.ts'], { cwd: tmp, env, stdio: ['ignore', log, log], windowsHide: true });
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let ok = false; for (let i = 0; i < 40 && !ok; i++) { await warte(500); try { const r = await fetch('http://127.0.0.1:' + port + '/'); ok = r.status > 0; } catch { /* noch nicht */ } }
  const ergebnis = { gestartet: ok, routen: {} };
  if (ok) {
    const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(path.join(tmp, 'data', 'app.db'), { readOnly: true });
    const token = d.prepare("select value from settings where key='appToken'").get()?.value;
    const projekte = d.prepare('select id from projects').all().map((x) => x.id); const chat = d.prepare('select id from chats where deleted_at is null limit 1').get()?.id; d.close();
    const pid = process.env.PID || projekte[0]; const it = process.env.ITEM || ''; const h = { 'x-token': token };
    const pfade = ['/api/ping', '/api/state', '/api/settings', '/api/tts/settings', '/api/einspielen/staende', '/api/rollen', '/api/profile', '/api/zugang', '/api/llm/usage', '/api/plan/laeufe', '/api/plan/summary', '/api/auftraege', '/api/trash', '/api/lauf', '/api/bericht/vorschau?fach=20&laenge=50', '/api/projects/' + pid + '/git', '/api/projects/' + pid + '/plan', '/api/projects/' + pid + '/plan/messungen', '/api/projects/' + pid + '/plan/abnahme', '/api/projects/' + pid + '/modelle', '/api/chats/' + chat, '/api/chats/' + chat + '/subs', '/api/gibtsnicht', ...['next', 'ziele', 'staende', 'einspielen/pruefen', 'doppelt', 'vertraeglich'].map((x) => '/api/projects/' + pid + '/plan/' + x), ...(it ? ['zweig', 'parkplatz-text', 'doc'].map((x) => '/api/projects/' + pid + '/plan/items/' + it + '/' + x) : []), '/api/projects/' + pid + '/plan/gibtsnicht'];
    for (const p of pfade) { try { const r = await fetch('http://127.0.0.1:' + port + p, { headers: h }); let t = await r.text(); t = t.replace(/"(at|ts|zeit|now|seit|updated|uptime|ms|lastSeen|letzte|netMs|waitMs|alter)":\s*\d+/g, '"$1":0'); ergebnis.routen[p.replace(pid, 'PID').replace(chat, 'CHAT')] = { status: r.status, laenge: t.length, kopf: t.slice(0, 160) }; } catch (e) { ergebnis.routen[p] = { fehler: String(e) }; } }
  }
  ch.kill(); await warte(800);
  ergebnis.log = fs.readFileSync(path.join(tmp, 'server.log'), 'utf8').split('\n').filter((l) => /error|Error|Fehler/.test(l)).slice(0, 15);
  fs.writeFileSync(aus, JSON.stringify(ergebnis, null, 1)); console.log('gestartet', ok, Object.keys(ergebnis.routen).length, 'Routen');
  process.exit(0);
})();
