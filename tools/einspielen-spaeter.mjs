// Zeitversetztes Einspielen: startet tools/einspielen.mjs erst nach einer Wartezeit und ausserhalb des
// Prozessbaums des Servers. Hintergrund: Der Neustart von Port 4777 beendet den Server und alles, was von ihm
// abstammt, auch den Agentenprozess und die Shell. Ein normales Kindprozess-Verhaeltnis stirbt also mit.
// Ein ueber WMI gestarteter Prozess haengt am WMI-Anbieter und ueberlebt den Neustart.
// Zusaetzlich wacht der Helfer ueber den Neustart: Kommt die App nicht wieder hoch, holt er den gesicherten
// Stand zurueck, damit die Installation nicht liegen bleibt.
// Aufruf: node tools/einspielen-spaeter.mjs <Quellordner> [Sekunden] [--ziel <Installation>] [--ohne <ChatIds>] [--anstupsen] [--angehalten]
// Wird der Helfer aus einem Chat heraus gestartet (Shell des Agenten), meldet er sich im abgekoppelten Teil beim Server
// (POST /api/einspielen/anhalten): arbeitende Chats werden angehalten, damit kein Agent mitten im Werkzeugaufruf abreisst.
// Mit --anstupsen wird der ausloesende Chat nach dem Neustart zusaetzlich wieder angestossen (er war noch mitten in etwas,
// das Einspielen gehoert zu seinem offenen Vorhaben oder der Nutzer hat darum gebeten). Ohne --anstupsen bleibt er angehalten.
// --angehalten sagt, dass der Server das Anhalten schon erledigt hat (Aufruf ueber die Route der Oberflaeche).
// --ohne nennt Chats, die das Einspielen selbst ausgeloest haben. Auf sie zu warten hiesse, auf sich selbst zu
// warten: der Agent bleibt nach dem Absetzen des Helferaufrufs noch eine Weile im selben Durchgang und der
// Einspieler kaeme erst Minuten spaeter dran. Solche Chats werden wieder angestossen, sobald die App neu steht.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const selbst = fileURLToPath(import.meta.url);
const hier = path.dirname(selbst);
const roh = process.argv.slice(2);
let ziel = path.resolve(hier, '..');
let zweite = !!process.env.EINSPIELEN_SPAETER;
const rest = [];
let ohne = [];
let anstupsen = false;
let angehalten = false;
for (let i = 0; i < roh.length; i++) {
  if (roh[i] === '--ziel') { ziel = path.resolve(roh[++i] || ''); continue; }
  if (roh[i] === '--ohne') { ohne = String(roh[++i] || '').split(',').map((s) => s.trim()).filter(Boolean); continue; }
  if (roh[i] === '--phase2') { zweite = true; continue; }
  if (roh[i] === '--anstupsen') { anstupsen = true; continue; }
  if (roh[i] === '--angehalten') { angehalten = true; continue; }
  // Der Port der Installation. Ueber WMI gestartet erbt dieser Prozess die Umgebung nicht, darum kommt er als Angabe.
  if (roh[i] === '--port') { process.env.PORT = String(roh[++i] || ''); continue; }
  rest.push(roh[i]);
}
const quelle = rest[0] ? path.resolve(rest[0]) : '';
const sekunden = Math.max(5, Number(rest[1]) || 30);
// Weitere Angaben hinter der Wartezeit gelten fuer den Einspieler und werden unveraendert weitergereicht
// (zum Beispiel --ohne-pruefung, wenn ein fertig gebautes Release Paket eingespielt wird).
const extra = rest.slice(2);
const einspielen = path.join(ziel, 'tools', 'einspielen.mjs');
const logDatei = path.join(ziel, '.runtime', 'helfer.log');
const PORT = Number(process.env.PORT || 4777);
const schreib = (m) => { try { fs.mkdirSync(path.dirname(logDatei), { recursive: true }); fs.appendFileSync(logDatei, '[' + new Date().toISOString() + '] ' + m + '\n'); } catch { /* Protokoll ist Beiwerk */ } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ein ueber WMI gestarteter Prozess erbt die Umgebung des WMI Dienstes, nicht die eigene. Dort fehlt zum Beispiel
// Git im Suchpfad, und der so gestartete Server konnte danach keine Git Befehle mehr ausfuehren (im Protokoll
// «spawn git ENOENT»). Darum schreibt der Helfer einen kleinen Starter, der PATH und Arbeitsordner selbst setzt,
// und laesst diesen ueber WMI laufen.
function starterDatei(argumente) {
  const ordner = path.join(ziel, '.runtime');
  fs.mkdirSync(ordner, { recursive: true });
  const datei = path.join(ordner, 'neu-start-' + process.pid + '.cmd');
  const gitOrte = [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd'), path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'cmd')]
    .filter((p) => p && fs.existsSync(p));
  const pfad = [process.env.PATH || '', ...gitOrte].filter(Boolean).join(';');
  const zeilen = ['@echo off', 'set "PATH=' + pfad + '"', 'set "PORT=' + PORT + '"', 'cd /d "' + ziel + '"',
    '"' + process.execPath + '" ' + argumente.map((a) => '"' + a + '"').join(' ')];
  fs.writeFileSync(datei, zeilen.join('\r\n') + '\r\n');
  return datei;
}
// Startet node mit diesen Argumenten ausserhalb des eigenen Prozessbaums. Gibt zurueck, wie es gelang.
function starteAusserhalb(argumente) {
  let befehl = '"' + process.execPath + '" ' + argumente.map((a) => '"' + a + '"').join(' ');
  if (process.platform === 'win32') {
    try { befehl = 'cmd.exe /c ""' + starterDatei(argumente) + '""'; } catch { /* dann ohne Starter */ }
    const ps = "Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '" + befehl.replace(/'/g, "''") + "' } | ForEach-Object { $_.ReturnValue }";
    try {
      const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
      if (String(r.stdout || '').trim() === '0') return 'wmi';
    } catch { /* WMI nicht verfuegbar */ }
  }
  try { const ch = spawn(process.execPath, argumente, { cwd: ziel, detached: true, stdio: 'ignore', windowsHide: true }); ch.unref(); return 'spawn'; } catch { return 'nein'; }
}

async function antwortet() {
  try { const r = await fetch('http://127.0.0.1:' + PORT + '/', { signal: AbortSignal.timeout(2500) }); return r.ok; } catch { return false; }
}

// Neueste Sicherung aus .rueckfall (Ordnername ist ein ISO-Zeitstempel)
function neuesteSicherung() {
  try {
    const rf = path.join(ziel, '.rueckfall');
    const namen = fs.readdirSync(rf).filter((n) => /^[0-9TZ-]+$/.test(n)).sort();
    for (let i = namen.length - 1; i >= 0; i--) if (fs.existsSync(path.join(rf, namen[i], 'server'))) return namen[i];
  } catch { /* keine Sicherung */ }
  return '';
}

if (!zweite) {
  if (!quelle) { console.error('Aufruf: node tools/einspielen-spaeter.mjs <Quellordner> [Sekunden] [--ziel <Installation>]'); process.exit(2); }
  if (!fs.existsSync(einspielen)) { console.error('In ' + ziel + ' fehlt tools/einspielen.mjs'); process.exit(2); }
  // Ein zweiter Aufruf, solange ein Helfer noch eingeplant ist und kein Ergebnis da ist, wird abgewiesen (Doppelklick, doppelter Befehl).
  const sperrDatei = path.join(ziel, '.runtime', 'helfer.lock');
  try {
    const alt = JSON.parse(fs.readFileSync(sperrDatei, 'utf8'));
    const ende = (() => { try { return Date.parse(JSON.parse(fs.readFileSync(path.join(ziel, '.runtime', 'einspielen.json'), 'utf8')).ende) || 0; } catch { return 0; } })();
    if (alt && alt.at && Date.now() - alt.at < (Number(alt.sek) + 300) * 1000 && ende < alt.at) { console.error('Es ist schon ein Einspielen eingeplant (seit ' + new Date(alt.at).toISOString() + '). Kein zweiter Helfer.'); schreib('Zweiter Helferaufruf abgewiesen: es ist schon einer eingeplant'); process.exit(3); }
  } catch { /* keine Sperre */ }
  try { fs.mkdirSync(path.dirname(sperrDatei), { recursive: true }); fs.writeFileSync(sperrDatei, JSON.stringify({ at: Date.now(), sek: sekunden })); } catch { /* */ }
  const weg = starteAusserhalb([selbst, quelle, String(sekunden), '--ziel', ziel, '--phase2', ...extra, ...(ohne.length ? ['--ohne', ohne.join(',')] : []), ...(anstupsen ? ['--anstupsen'] : []), ...(angehalten ? ['--angehalten'] : [])]);
  if (weg === 'nein') { console.error('Der Helfer konnte nicht gestartet werden'); process.exit(1); }
  schreib('Helfer eingeplant (' + weg + '): ' + quelle + ' in ' + sekunden + ' s einspielen');
  console.log('Helfer laeuft getrennt weiter (' + weg + '). Eingespielt wird in ' + sekunden + ' Sekunden. Protokoll: ' + logDatei);
  if (!angehalten) console.log('Der Chat, der den Helfer gestartet hat, wird gleich angehalten' + (anstupsen ? ' und nach dem Neustart wieder angestossen.' : ' und bleibt angehalten.') + ' Dieser Durchgang endet damit, das ist gewollt.');
  process.exit(0);
}

// Abgekoppelter Teil: warten, einspielen, Neustart ueberwachen und notfalls zurueckholen
schreib('Warte ' + sekunden + ' s, dann Einspielen von ' + quelle + (ohne.length ? ' (ohne ' + ohne.length + ' ausloesenden Chat' + (ohne.length > 1 ? 's' : '') + ')' : ''));
// Als Erstes arbeitende Chats anhalten lassen. Das geschieht hier und nicht im Aufrufteil: Beim Anhalten wird die Shell des
// Agenten beendet, und mit ihr ein Aufrufteil, der noch auf die Antwort wartet. Dieser Teil ist abgekoppelt und ueberlebt.
async function chatsAnhalten() {
  try {
    const seite = await (await fetch('http://127.0.0.1:' + PORT + '/', { signal: AbortSignal.timeout(2500) })).text();
    const token = /name="app-token"\s+content="([^"]+)"/.exec(seite)?.[1] || '';
    if (!token) { schreib('Anhalten uebersprungen: kein Token'); return; }
    const r = await fetch('http://127.0.0.1:' + PORT + '/api/einspielen/anhalten', { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ anstupsen }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) { schreib('Anhalten nicht moeglich (HTTP ' + r.status + ')'); return; }
    const j = await r.json();
    schreib('Angehalten und wieder anzustossen: ' + ((j.angestossen || []).join(', ') || 'keiner') + '; nur angehalten: ' + ((j.nurAngehalten || []).join(', ') || 'keiner') + (j.haengt?.length ? '; haengt noch: ' + j.haengt.length : ''));
  } catch (e) { schreib('Anhalten fehlgeschlagen: ' + (e && e.message ? e.message : e)); }
}
if (!angehalten) await chatsAnhalten();
await sleep(sekunden * 1000);
// Der Neustart reisst einen arbeitenden Agenten mitten im Satz ab. Deshalb wird nach der Wartezeit zusaetzlich
// gewartet, bis kein Chat mehr arbeitet (hoechstens drei Minuten). So bleibt die feste Wartezeit kurz.
async function arbeitendeChats() {
  try {
    const seite = await (await fetch('http://127.0.0.1:' + PORT + '/', { signal: AbortSignal.timeout(2500) })).text();
    const token = /name="app-token"\s+content="([^"]+)"/.exec(seite)?.[1] || '';
    if (!token) return [];
    const r = await fetch('http://127.0.0.1:' + PORT + '/api/state', { headers: { 'x-token': token }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) return [];
    const j = await r.json();
    // Nur Ablaufchats halten das Einspielen auf. Ein gewoehnlicher Chat, der gerade antwortet, ist fast immer
    // der Chat, der das Einspielen angestossen hat; auf ihn zu warten hiesse, auf sich selbst zu warten.
    return (j.chats || []).filter((c) => c && (c.running || c.status === 'run' || c.status === 'approval'))
      // Ausnahmen zuerst: der Chat, der das Einspielen ausgeloest hat, ist fast immer noch im selben Durchgang.
      .filter((c) => !ohne.includes(String(c.id)))
      .filter((c) => c.status === 'approval' || /^Nr\. \d+ · /.test(String(c.title || '')))
      .map((c) => String(c.title || c.id));
  } catch { return []; }
}
for (let i = 0; i < 60; i++) {
  const w = await arbeitendeChats();
  if (!w.length) break;
  if (i === 0) schreib('Warte noch, solange ein Chat arbeitet: ' + w.slice(0, 3).join(', '));
  await sleep(3000);
}
const startZeit = new Date().toISOString();
schreib('Starte Einspielen');
const weg = starteAusserhalb([einspielen, quelle, ...extra]);
if (weg === 'nein') schreib('Der Einspieler konnte nicht gestartet werden');
else schreib('Einspieler gestartet (' + weg + ')');

// Erst warten, bis der Server aus ist (hoechstens 80 s). Ein Neustart kann so schnell gehen,
// dass die Pause zwischen zwei Abfragen faellt: dann gilt ein frisch abgeschlossenes Einspielen als Erfolg.
let aus = false; let fertig = null;
const ergebnis = () => { try { const j = JSON.parse(fs.readFileSync(path.join(ziel, '.runtime', 'einspielen.json'), 'utf8')); return j && j.ende && String(j.ende) >= startZeit ? j : null; } catch { return null; } };
// Ein Neustart dauert manchmal nur eine halbe Sekunde. Dann faellt die Pause zwischen zwei Abfragen genau in diese
// Luecke, der Helfer sieht den Server nie wegbleiben und haelt den Lauf fuer gescheitert, obwohl er geklappt hat.
// Deshalb gilt auch eine frische stand.json als Beleg, dass der Einspieler wirklich gearbeitet hat.
const standFrisch = () => { try { const j = JSON.parse(fs.readFileSync(path.join(ziel, 'stand.json'), 'utf8')); return j && j.eingespielt && String(j.eingespielt) >= startZeit ? j : null; } catch { return null; } };
for (let i = 0; i < 180; i++) { await sleep(500); fertig = ergebnis(); if (fertig) break; if (!(await antwortet())) { aus = true; break; } }
if (!aus && !fertig) { await sleep(4000); fertig = ergebnis(); }
if (!aus && !fertig) {
  const st = standFrisch();
  if (st) { schreib('Einspieler hat gearbeitet (stand.json ' + st.eingespielt + ', Nummer ' + st.nummer + '), die App lief dabei durch: gilt als Erfolg'); process.exit(0); }
  let grund = ''; let ende = '';
  try { const j = JSON.parse(fs.readFileSync(path.join(ziel, '.runtime', 'einspielen.json'), 'utf8')); grund = String(j.grund || ''); ende = String(j.ende || ''); } catch { /* */ }
  schreib('Der Server lief weiter, es wurde nichts eingespielt' + (grund ? ': ' + grund : '') + (ende ? ' (letztes Ergebnis von ' + ende + ', also aelter als dieser Lauf)' : ''));
  process.exit(0);
}
if (fertig && !aus) {
  schreib('Einspielen in einem Zug durchgelaufen (' + (fertig.ok ? 'ok' : 'nicht ok') + (fertig.grund ? ': ' + fertig.grund : '') + ')');
  if (fertig.ok) process.exit(0);
}
schreib('Server ist aus, warte auf den neuen Stand');

// Dann warten, bis er wieder antwortet (hoechstens 180 s)
for (let i = 0; i < 60; i++) {
  await sleep(3000);
  if (await antwortet()) {
    let grund = ''; let ok = '?';
    const j = ergebnis();
    if (j) { grund = String(j.grund || ''); ok = j.ok ? 'ok' : 'nicht ok'; }
    else if (standFrisch()) { ok = 'ok'; grund = 'stand.json ist neu, das Ergebnis wird noch geschrieben'; }
    else { ok = '?'; grund = 'Ergebnis noch nicht geschrieben'; }
    schreib('Neuer Stand antwortet wieder (' + ok + (grund ? ': ' + grund : '') + ')');
    process.exit(0);
  }
}

// Kein Server: den gesicherten Stand zurueckholen, damit die App nicht liegen bleibt
const sicherung = neuesteSicherung();
if (!sicherung) { schreib('Kein Server nach 180 s und keine Sicherung gefunden. Bitte von Hand starten.'); process.exit(1); }
schreib('Kein Server nach 180 s, hole den gesicherten Stand ' + sicherung + ' zurueck');
starteAusserhalb([einspielen, '--rueckfall', sicherung]);
