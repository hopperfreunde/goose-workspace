// Änderungsserver: ein fester zweiter Server (Port 4790), der immer den Code eines Vorhaben Zweigs zeigt, mit einer Kopie der Daten.
// Er läuft als eigener, losgelöster Prozess und übersteht das Einspielen und den Neustart der Hauptanwendung. Die Kommandozeile trägt
// --aenderungsserver, damit tools/einspielen.mjs ihn beim Ersetzen der Hauptanwendung nicht beendet. Nur zum Ansehen: er teilt Projektordner und LiteLLM.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const PORT = 4790;
const URL_ = 'http://127.0.0.1:' + PORT;
let runtime = '';
export const init = (dir: string) => { runtime = dir; fs.mkdirSync(dir, { recursive: true }); };
const stateFile = () => path.join(runtime, 'aenderung.json');
type Zustand = { pid: number; id: string; branch: string; dir: string; seit: number };
const lesen = (): Zustand | null => { try { const j = JSON.parse(fs.readFileSync(stateFile(), 'utf8').replace(/^﻿/, '')); return j && j.pid ? j : null; } catch { return null; } };
const lebt = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Zeigt der Änderungsserver gerade dieses Vorhaben (id) oder, ohne id, irgendein Vorhaben?
export function info(id?: string) {
  const z = lesen(); if (!z || !lebt(z.pid)) return null;
  if (id && z.id !== id) return null;
  return { url: URL_, id: z.id, branch: z.branch, seit: z.seit };
}
export function stoppen(id?: string) {
  const z = lesen(); if (!z) return false;
  if (id && z.id !== id) return false;
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(z.pid), '/T', '/F']); else process.kill(z.pid, 'SIGKILL'); } catch { /* schon beendet */ }
  try { fs.unlinkSync(stateFile()); } catch { /* */ }
  return true;
}

function lauf(cmd: string, args: string[], cwd: string, ms: number): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, windowsHide: true }); let out = '';
    const t = setTimeout(() => { try { p.kill(); } catch { /* */ } }, ms);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: String(e.message) }); });
    p.on('close', (c) => { clearTimeout(t); resolve({ code: c ?? -1, out }); });
  });
}

// repo: Entwicklungsordner mit node_modules, dir: Arbeitsordner des Zweigs, snapshot: schreibt eine Kopie der Datenbank in die angegebene Datei
export async function starten(o: { repo: string; id: string; branch: string; dir: string; snapshot: (file: string) => void }): Promise<{ url: string }> {
  stoppen();
  const vite = path.join(o.repo, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(vite)) throw new Error('Im Entwicklungsordner fehlt node_modules (vite). Erst npm install ausführen.');
  const nm = (p: string) => p.replace(/\\/g, '/');
  // Eigene Konfiguration im Entwicklungsordner, damit Vite seine Module dort findet; Quelle und Ausgabe liegen im Arbeitsordner des Zweigs
  const cfg = path.join(o.repo, 'web', 'vite.vorschau.' + o.id + '.config.ts');
  fs.writeFileSync(cfg, `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ root: ${JSON.stringify(nm(path.join(o.dir, 'web')))}, plugins: [react()], resolve: { alias: { 'react-dom': ${JSON.stringify(nm(path.join(o.repo, 'node_modules', 'react-dom')))}, react: ${JSON.stringify(nm(path.join(o.repo, 'node_modules', 'react')))} } }, build: { outDir: ${JSON.stringify(nm(path.join(o.dir, 'web', 'dist')))}, emptyOutDir: true } });\n`, 'utf8');
  let b; try { b = await lauf(process.execPath, [vite, 'build', '--config', cfg], o.repo, 120000); } finally { try { fs.unlinkSync(cfg); } catch { /* */ } }
  if (b.code !== 0) throw new Error('Build des Zweigs fehlgeschlagen: ' + b.out.split(/\r?\n/).filter(Boolean).slice(-4).join(' | ').slice(0, 500));
  // Kennzeichnung: Schild unten links und Titel, damit der Änderungsserver nie mit der Hauptanwendung verwechselt wird
  const idx = path.join(o.dir, 'web', 'dist', 'index.html');
  try {
    let h = fs.readFileSync(idx, 'utf8'); const nr = o.id.replace(/^v-/, '');
    const badge = `<div id="aenderungsschild" style="position:fixed;left:10px;bottom:10px;z-index:2147483647;pointer-events:none;background:#d97706;color:#111;font:600 12px Inter,system-ui,sans-serif;padding:5px 10px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.4)">ÄNDERUNGSSERVER · Nr. ${nr} · nur zum Testen</div><script>document.title='[TEST Nr. ${nr}] '+document.title;new MutationObserver(function(){if(document.title.indexOf('[TEST')!==0)document.title='[TEST Nr. ${nr}] '+document.title}).observe(document.querySelector('title'),{childList:true});</script>`;
    h = h.includes('</body>') ? h.replace('</body>', badge + '</body>') : h + badge; fs.writeFileSync(idx, h, 'utf8');
  } catch { /* ohne Schild starten */ }
  const data = path.join(o.dir, 'data'); fs.mkdirSync(data, { recursive: true });
  for (const f of ['app.db', 'app.db-wal', 'app.db-shm']) { try { fs.unlinkSync(path.join(data, f)); } catch { /* gab es nicht */ } }
  o.snapshot(path.join(data, 'app.db'));
  const logf = path.join(runtime, 'aenderung.log'); const fd = fs.openSync(logf, 'w');
  const proc = spawn(process.execPath, [path.join('server', 'main.ts'), '--aenderungsserver'], { cwd: o.dir, env: { ...process.env, PORT: String(PORT) }, detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
  proc.unref();
  fs.writeFileSync(stateFile(), JSON.stringify({ pid: proc.pid, id: o.id, branch: o.branch, dir: o.dir, seit: Date.now() }), 'utf8');
  const tail = () => { try { return fs.readFileSync(logf, 'utf8').split(/\r?\n/).filter(Boolean).slice(-3).join(' | ').slice(0, 400); } catch { return ''; } };
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (!lebt(proc.pid!)) { try { fs.unlinkSync(stateFile()); } catch { /* */ } throw new Error('Der Änderungsserver hat sich beendet: ' + tail()); }
    try { const r = await fetch(URL_ + '/', { signal: AbortSignal.timeout(1500) }); if (r.ok) return { url: URL_ }; } catch { /* noch nicht bereit */ }
  }
  stoppen(); throw new Error('Der Änderungsserver antwortet nicht unter ' + URL_ + ': ' + tail());
}
