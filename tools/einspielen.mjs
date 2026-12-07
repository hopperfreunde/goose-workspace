// Spielt einen geprüften Stand der Weboberfläche in die laufende Installation ein, mit Rückfall.
// Aufruf:  node tools/einspielen.mjs <Quellordner>          prüfen, sichern, ersetzen, neu starten, bei Fehlstart zurückrollen
//          node tools/einspielen.mjs <Quellordner> --nur-pruefen   nur Typprüfung und Build in der Quelle, nichts wird verändert
//          node tools/einspielen.mjs <Quellordner> --ohne-pruefung  ein fertig gebautes Paket einspielen (Stufe 1 entfällt)
//          node tools/einspielen.mjs --rueckfall <Name>             einen bestimmten gesicherten Stand aus .rueckfall wiederherstellen (Name = Ordnername)
// Die Quelle ist ein Ordner mit server, web/src, tools, package.json und tsconfig.json (zum Beispiel ein Worktree des zusammengeführten Stands).
// Ergebnis steht in .runtime/einspielen.json, Verlauf in .runtime/einspielen.log. Exit 0 bei Erfolg, sonst 1.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ziel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4777); const URL_ = `http://127.0.0.1:${PORT}`;
const RT = path.join(ziel, '.runtime'); const RF = path.join(ziel, '.rueckfall');
// Was zur Installation gehört und ersetzt wird. node_modules, Daten und .runtime bleiben unberührt.
const SATZ = ['server', 'web/src', 'web/dist', 'web/index.html', 'web/vite.config.ts', 'tools', 'package.json', 'tsconfig.json', 'start-app.mjs', 'start-app.bat', 'start.bat', 'stand.json'];
const KEEP = 20;
fs.mkdirSync(RT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2); const flags = new Set(args.filter((a) => a.startsWith('--'))); const pos = args.filter((a) => !a.startsWith('--'));
const t0 = Date.now();
const log = (m) => { const l = `[${new Date().toISOString()}] ${m}`; console.log(l); try { fs.appendFileSync(path.join(RT, 'einspielen.log'), l + '\n'); } catch { /* */ } };
const LOCK = path.join(RT, 'einspielen.lock');
const done = (ok, grund, extra = {}) => { try { fs.rmSync(LOCK, { force: true }); } catch { /* */ }
   try { fs.writeFileSync(path.join(RT, 'einspielen.json'), JSON.stringify({ ok, grund, ende: new Date().toISOString(), sek: Math.round((Date.now() - t0) / 1000), ...extra }, null, 2)); } catch { /* */ } log((ok ? 'FERTIG: ' : 'ABBRUCH: ') + grund); process.exit(ok ? 0 : 1); };

// Laeuft schon ein Einspielen? Die Sperre nennt die Prozessnummer. Steht dort eine tote Nummer, ist sie
// liegengeblieben (Absturz, Stromausfall) und wird entfernt; lebt sie, bricht dieser Lauf ab, statt sich
// mit einem zweiten zu ueberschneiden.
function pidLebt(pid) { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); } }
{
  let alt = 0;
  try { alt = Number(String(fs.readFileSync(LOCK, 'utf8')).split(/\s+/)[0]) || 0; } catch { /* keine Sperre */ }
  if (alt && alt !== process.pid) {
    if (pidLebt(alt)) done(false, 'Es laeuft schon ein Einspielen (Prozess ' + alt + '). Bitte warten, bis die App neu gestartet ist.');
    try { fs.rmSync(LOCK, { force: true }); } catch { /* dann bleibt sie liegen */ }
    log('Alte Sperre von Prozess ' + alt + ' entfernt, der laeuft nicht mehr');
  }
}

async function page() { try { const r = await fetch(URL_ + '/', { signal: AbortSignal.timeout(2000) }); return r.ok ? await r.text() : null; } catch { return null; } }
async function healthy(ms, tot) { const end = Date.now() + ms; while (Date.now() < end) { if (await page()) return true; if (tot?.ended) return false; await sleep(500); } return false; }
// Welche Prozesse muessen weichen? Nur der Server DIESER Installation: derselbe Port oder derselbe Arbeitsordner.
// Ein pauschales Beenden aller server/main.ts wuerde fremde Installationen auf demselben Rechner treffen.
function pids() {
  const nummern = (t) => String(t || '').split(/\s+/).map(Number).filter((p) => p && p !== process.pid);
  // Windows: wer haelt den Port?
  if (process.platform === 'win32') {
    const p = spawnSync('powershell', ['-NoProfile', '-Command', `Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess`], { encoding: 'utf8' });
    const liste = nummern(p.stdout);
    if (liste.length) return liste;
    // Rueckfall, falls das Cmdlet fehlt: node Prozesse mit server/main.ts (WMI nennt keinen Arbeitsordner)
    const r = spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server*main.ts*' -and $_.CommandLine -notlike '*--aenderungsserver*' } | ForEach-Object { $_.ProcessId }`], { encoding: 'utf8' });
    return nummern(r.stdout);
  }
  // Linux: Prozesse mit server/main.ts, deren Arbeitsordner diese Installation ist
  const aus = [];
  try {
    for (const n of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(n)) continue;
      let cmd = '';
      try { cmd = fs.readFileSync('/proc/' + n + '/cmdline', 'utf8').replace(/\0/g, ' '); } catch { continue; }
      if (!/server\/main\.ts/.test(cmd)) continue;
      let cwd = '';
      try { cwd = fs.readlinkSync('/proc/' + n + '/cwd'); } catch { continue; }
      if (path.resolve(cwd) === ziel) aus.push(Number(n));
    }
  } catch { /* kein /proc (macOS) */ }
  if (aus.length) return aus;
  // Letzter Ausweg: wer haelt den Port (ohne lsof bleibt die Liste leer, dann wird nicht hart beendet)
  return nummern(spawnSync('lsof', ['-ti', 'tcp:' + PORT, '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout);
}
async function stop() {
  const html = await page(); if (!html) return;
  const token = /name="app-token"\s+content="([^"]+)"/.exec(html)?.[1] || '';
  try { await fetch(URL_ + '/api/shutdown', { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3000) }); } catch { /* */ }
  for (let i = 0; i < 20 && (await page()); i++) await sleep(500);
  if (await page()) { log('Server antwortet noch, beende den Prozess hart'); for (const p of pids()) { try { process.platform === 'win32' ? spawnSync('taskkill', ['/PID', String(p), '/T', '/F']) : process.kill(p, 'SIGKILL'); } catch { /* */ } } await sleep(1500); }
}
function start() {
  const fd = fs.openSync(path.join(RT, 'server.log'), 'a');
  const p = spawn(process.execPath, [path.join('server', 'main.ts')], { cwd: ziel, detached: true, stdio: ['ignore', fd, fd], windowsHide: true }); p.unref();
  const h = { ended: false }; p.on('exit', () => { h.ended = true; }); return h;
}
const rmx = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
// Der Ordner tools/installer gehoert nicht zum Programm: er enthaelt nur die Skripte, mit denen auf einem fremden
// Rechner eingerichtet wird (Setup, Docker, Startskripte), und wird deshalb beim Einspielen ausgelassen.
const KEIN_PROGRAMM = path.join('tools', 'installer');
const imProgramm = (from, q) => { const rel = path.relative(from, q); return rel !== KEIN_PROGRAMM && !rel.startsWith(KEIN_PROGRAMM + path.sep); };
function copySatz(from, to) { for (const e of SATZ) { const s = path.join(from, e); if (!fs.existsSync(s)) continue; const d = path.join(to, e); rmx(d); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.cpSync(s, d, { recursive: true, filter: (q) => imProgramm(from, q) }); } }
function gitInfo(dir) { const r = spawnSync('git', ['-C', dir, 'log', '-1', '--format=%H%n%s%n%cI'], { encoding: 'utf8' }); const [commit, betreff, zeit] = String(r.stdout || '').split(/\r?\n/); return r.status === 0 && commit ? { commit, betreff: betreff || '', zeit: zeit || '' } : null; }
// Sicherung des aktuellen Stands samt Angabe, was sie enthält (stand.json liegt im Satz) und warum sie entstand
function sichern(art) {
  const name = new Date().toISOString().replace(/[:.]/g, '-'); const sich = path.join(RF, name);
  fs.mkdirSync(sich, { recursive: true }); for (const e of SATZ) { const s = path.join(ziel, e); if (fs.existsSync(s)) { fs.mkdirSync(path.dirname(path.join(sich, e)), { recursive: true }); fs.cpSync(s, path.join(sich, e), { recursive: true }); } }
  fs.writeFileSync(path.join(sich, 'meta.json'), JSON.stringify({ art, erstellt: new Date().toISOString() }));
  log('Gesichert nach .rueckfall/' + name + ' (' + art + ')'); return name;
}
function bereinigen() { try { for (const d of fs.readdirSync(RF).sort().slice(0, -KEEP)) rmx(path.join(RF, d)); } catch { /* */ } }

async function neuStartenMitPruefung() {
  const h = start(); if (!(await healthy(25000, h))) return false; // endet der Prozess früh, wird nicht bis zur Zeitgrenze gewartet
  await sleep(4000); return !h.ended && !!(await page()); // fängt Abstürze kurz nach dem Start ab
}
async function restore(name) {
  const dir = path.join(RF, name); log('Stelle ' + name + ' wieder her'); await stop(); if (!fs.existsSync(path.join(dir, 'stand.json'))) rmx(path.join(ziel, 'stand.json')); copySatz(dir, ziel);
  const ok = await neuStartenMitPruefung(); return ok;
}

if (flags.has('--rueckfall')) {
  const n = pos[0]; if (!n || !/^[0-9TZ-]+$/.test(n) || !fs.existsSync(path.join(RF, n, 'server'))) done(false, 'Bitte einen vorhandenen Stand aus dem Versionsverlauf wählen');
  // Der heutige Stand wird vorher gesichert, damit auch ein Rückfall selbst wieder rückgängig zu machen ist
  fs.writeFileSync(LOCK, String(process.pid)); const davor = sichern('vor-rueckfall');
  const ok = await restore(n); if (ok) bereinigen(); done(ok, ok ? 'Stand ' + n + ' wiederhergestellt, Server läuft. Der vorherige Stand ist als ' + davor + ' gesichert' : 'Wiederherstellung von ' + n + ' fehlgeschlagen, Server startet nicht', { wiederhergestellt: n, sicherung: davor });
}

const quelle = pos[0] ? path.resolve(pos[0]) : ''; if (!quelle || !fs.existsSync(path.join(quelle, 'server', 'main.ts'))) done(false, 'Quellordner fehlt oder enthält kein server/main.ts');
if (quelle === ziel) done(false, 'Quelle und Installation sind derselbe Ordner');
log('Quelle: ' + quelle);

// Stufe 1: Typprüfung und Build in der Quelle. Hier bricht ein Fehler ab, ohne dass die laufende Installation berührt wird.
// Bei --ohne-pruefung entfällt sie: so ein Paket kommt fertig gebaut aus einem Release und bringt web/dist schon mit.
if (!flags.has('--ohne-pruefung')) {
  const nm = path.join(quelle, 'node_modules'); let linked = false;
  if (!fs.existsSync(nm)) { try { fs.symlinkSync(path.join(ziel, 'node_modules'), nm, 'junction'); linked = true; } catch (e) { done(false, 'node_modules der Quelle nicht verfügbar: ' + e.message); } }
  const unlink = () => { if (linked) { try { fs.unlinkSync(nm); } catch { try { fs.rmdirSync(nm); } catch { /* */ } } linked = false; } };
  const step = (name, scriptRel, a) => {
    const script = path.join(nm, ...scriptRel); const r = spawnSync(process.execPath, [script, ...a], { cwd: quelle, encoding: 'utf8', maxBuffer: 20_000_000 });
    if (r.status !== 0) { const out = (String(r.stdout || '') + String(r.stderr || '')).split(/\r?\n/).filter(Boolean); const err = out.filter((l) => /error|TS\d{3,5}/i.test(l)); unlink(); done(false, name + ' fehlgeschlagen: ' + (err.length ? err : out.slice(-6)).slice(0, 8).join(' | ').slice(0, 900)); }
    log(name + ' bestanden');
  };
  step('Typprüfung', ['typescript', 'bin', 'tsc'], ['--noEmit', '-p', '.']);
  step('Build', ['vite', 'bin', 'vite.js'], ['build', '--config', 'web/vite.config.ts']);
  unlink();
  if (flags.has('--nur-pruefen')) done(true, 'Quelle besteht Typprüfung und Build, nichts verändert');
} else {
  log('Paket wird ohne Typprüfung und Build übernommen (--ohne-pruefung)');
}

// Stufe 2: sichern, ersetzen, neu starten, bei Fehlstart zurückrollen
// Fortlaufende Nummer des Einspielvorgangs: sie wird als Versionsnummer v0.001, v0.002 ... angezeigt.
// Grundlage ist die zuletzt vergebene Nummer; fehlt sie noch, zaehlen die vorhandenen Einspielsicherungen.
const nummer = (() => {
  let alt = 0;
  try { alt = Number(JSON.parse(fs.readFileSync(path.join(ziel, 'stand.json'), 'utf8')).nummer) || 0; } catch { /* noch keine Nummer */ }
  let sicherungen = 0;
  try {
    sicherungen = fs.readdirSync(RF).filter((n) => {
      try { return JSON.parse(fs.readFileSync(path.join(RF, n, 'meta.json'), 'utf8')).art === 'einspielen'; } catch { return false; }
    }).length;
  } catch { /* keine Sicherungen */ }
  return Math.max(alt, sicherungen) + 1;
})();
// Tag workspace-v0.<nummer> auf den eingespielten Commit der Quelle (Planung Teil 2, 9.2): das Logbuch zeigt so,
// welcher Projektstand als welche Workspace Version läuft. Ein Fehler hier bricht das Einspielen nicht ab.
function workspaceTag() {
  const gi = gitInfo(quelle); if (!gi) return;
  const tag = 'workspace-v0.' + String(nummer).padStart(3, '0');
  const r = spawnSync('git', ['-C', quelle, '-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost', 'tag', '-a', tag, '-m', 'Workspace v0.' + String(nummer).padStart(3, '0') + ' eingespielt: ' + gi.betreff, gi.commit], { encoding: 'utf8' });
  log(r.status === 0 ? 'Tag ' + tag + ' gesetzt' : 'Tag ' + tag + ' nicht gesetzt: ' + String(r.stderr || '').trim().slice(0, 200));
}
const name = sichern('einspielen');
// Der Update Kanal (Repository) ueberlebt jedes Einspielen, auch wenn das Paket keinen mitbringt.
const alterKanal = (() => { try { return String(JSON.parse(fs.readFileSync(path.join(ziel, 'stand.json'), 'utf8')).repo || ''); } catch { return ''; } })();
const warLaufend = !!(await page());
fs.writeFileSync(LOCK, String(process.pid)); // start-app.mjs wartet damit auf den neuen Server, statt zu beenden
await stop(); copySatz(quelle, ziel);
{ // Bei einem Git-Stand beschreibt der Commit den neuen Stand. Bei einem fertigen Release Paket ohne Git gilt die
  // mitgelieferte stand.json (Release Tag, Betreff, Datum), damit die Versionsanzeige stimmt.
  let paket = {}; try { paket = JSON.parse(fs.readFileSync(path.join(quelle, 'stand.json'), 'utf8')); } catch { /* kein Paketzettel */ }
  const gi = gitInfo(quelle);
  const stand = gi ? { ...gi } : { commit: String(paket.commit || ''), betreff: String(paket.betreff || 'Quelle ohne Git'), zeit: String(paket.zeit || ''), release: String(paket.release || '') };
  const kanal = String(paket.repo || alterKanal || '');
  fs.writeFileSync(path.join(ziel, 'stand.json'), JSON.stringify({ ...stand, ...(kanal ? { repo: kanal } : {}), nummer, eingespielt: new Date().toISOString() }));
}
log('Dateien ersetzt');
const ok = await neuStartenMitPruefung();
if (!ok) {
  log('Neuer Stand startet nicht, rolle zurück');
  for (const p of pids()) { try { process.platform === 'win32' ? spawnSync('taskkill', ['/PID', String(p), '/T', '/F']) : process.kill(p, 'SIGKILL'); } catch { /* */ } }
  await sleep(1000); const back = await restore(name);
  done(false, 'Der neue Stand startete nicht' + (back ? ', der alte läuft wieder' : ' und auch der alte startet nicht, bitte manuell prüfen (.rueckfall/' + name + ')'), { zurueckgerollt: back, sicherung: name });
}
workspaceTag();
bereinigen();
done(true, 'Neuer Stand läuft' + (warLaufend ? '' : ' (der Server lief vorher nicht und wurde gestartet)'), { sicherung: name });
