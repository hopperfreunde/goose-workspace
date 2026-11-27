// Startet die Goose Weboberfläche als eigenes Fenster (Microsoft Edge im App Modus mit eigenem Profil, getrennt von Alltagsprofilen).
// Läuft der Server schon, wird er nur genutzt; hat dieses Skript ihn gestartet, wird er beim Schließen des Fensters sauber beendet.
// Aufruf: node start-app.mjs   (Node 23.6 oder neuer)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4777);
const URL_ = `http://127.0.0.1:${PORT}`;
const profile = path.join(here, '.runtime', 'edge-profile');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function up() { try { const r = await fetch(URL_ + '/', { signal: AbortSignal.timeout(1500) }); return r.ok ? await r.text() : null; } catch { return null; } }

function findEdge() {
  const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  for (const r of roots) { const p = path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'); if (existsSync(p)) return p; }
  return null;
}

let server = null;
let html = await up();
if (!html) {
  server = spawn(process.execPath, [path.join('server', 'main.ts')], { cwd: here, stdio: 'inherit', windowsHide: true });
  server.on('exit', async (c) => {
    if (closing) return;
    // Beim Einspielen eines neuen Stands (tools/einspielen.mjs) startet dieses Werkzeug den Server selbst neu: dann warten statt beenden
    if (existsSync(path.join(here, '.runtime', 'einspielen.lock'))) {
      console.log('Server wird gerade ersetzt, warte auf den neuen Stand ...');
      for (let i = 0; i < 240 && existsSync(path.join(here, '.runtime', 'einspielen.lock')); i++) await sleep(500);
      html = await up(); if (html) { console.log('Neuer Stand läuft.'); return; }
    }
    console.error('Server beendet, Code ' + c); process.exit(1);
  });
  for (let i = 0; i < 40 && !html; i++) { await sleep(500); html = await up(); }
  if (!html) { console.error('Der Server antwortet nicht unter ' + URL_); server.kill(); process.exit(1); }
}

let closing = false;
async function stopServer() {
  closing = true;
  if (!server) return;
  try {
    html = (await up()) || html;
    const token = /name="app-token"\s+content="([^"]+)"/.exec(html || '')?.[1] || '';
    await fetch(URL_ + '/api/shutdown', { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3000) });
    await sleep(2200);
  } catch { /* Server schon weg */ }
  try { server.kill(); } catch { /* beendet */ }
}

const edge = findEdge();
if (!edge) {
  console.error('Microsoft Edge nicht gefunden. Die Oberfläche ist unter ' + URL_ + ' im Browser erreichbar; Server läuft weiter.');
  if (!server) process.exit(0);
  process.on('SIGINT', async () => { await stopServer(); process.exit(0); });
} else {
  mkdirSync(profile, { recursive: true });
  // Eigenes Profil: Edge startet damit einen eigenen Prozess, der genau so lange läuft wie das Fenster offen ist.
  const win = spawn(edge, [`--app=${URL_}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1500,950'], { stdio: 'ignore' });
  win.on('exit', async () => { await stopServer(); process.exit(0); });
}
