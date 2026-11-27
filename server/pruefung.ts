// Maschinelle Prüfung vor dem Urteil des Prüfers: Typprüfung und Build laufen als Kommandos im Arbeitsverzeichnis der Umsetzung.
// Das ist eine feste, billige Stufe ohne Modell. Schlägt sie fehl, geht der Befund als Rückmeldung an die Umsetzung, der Prüfer wird gar nicht erst gefragt.
// Konfiguration je Projekt in plan/pruefung.json: {"kommandos":["npx tsc --noEmit -p .","npm run build"],"timeoutSec":240} oder {"aus":true}.
// Ohne Datei wird vorsichtig erkannt: tsc, wenn tsconfig.json und node_modules da sind; «npm run build», wenn package.json ein Skript build hat.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { exec } from './ablauf.ts';
import { umsetzerHinweis } from './groesse.ts';

export type Lauf = { kommando: string; code: number; ms: number; auszug: string; zeit: boolean };
export type Ergebnis = { ok: boolean; uebersprungen: boolean; laeufe: Lauf[]; text: string };

export function konfig(repo: string): { kommandos: string[]; timeoutSec: number; quelle: 'datei' | 'erkannt' | 'aus' | 'keine' } {
  const f = path.join(repo, 'plan', 'pruefung.json');
  if (fs.existsSync(f)) {
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));
      if (j?.aus === true) return { kommandos: [], timeoutSec: 0, quelle: 'aus' };
      const k = (Array.isArray(j?.kommandos) ? j.kommandos : []).map((x: any) => String(x).trim()).filter(Boolean).slice(0, 6);
      return { kommandos: k, timeoutSec: Math.min(900, Math.max(10, Number(j?.timeoutSec) || 240)), quelle: 'datei' };
    } catch { /* kaputte Datei: wie nicht vorhanden behandeln, aber nicht stillschweigend ohne Prüfung weiter */ return { kommandos: ['__kaputt__'], timeoutSec: 10, quelle: 'datei' }; }
  }
  const k: string[] = [];
  if (fs.existsSync(path.join(repo, 'tsconfig.json')) && fs.existsSync(path.join(repo, 'node_modules'))) k.push('npx tsc --noEmit -p .');
  try { const pk = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8').replace(/^﻿/, '')); if (pk?.scripts?.build && fs.existsSync(path.join(repo, 'node_modules'))) k.push('npm run build'); } catch { /* kein package.json */ }
  return { kommandos: k, timeoutSec: 240, quelle: k.length ? 'erkannt' : 'keine' };
}

// Die wichtigsten Zeilen aus der Ausgabe: Fehlerzeilen zuerst, sonst das Ende
function auszug(out: string): string {
  const lines = out.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const errs = lines.filter((l) => /error|fehler|failed|cannot find|TS\d{3,5}/i.test(l));
  return (errs.length ? errs.slice(0, 8) : lines.slice(-8)).join('\n').slice(0, 900);
}

// dir: Arbeitsverzeichnis der Umsetzung (Worktree). repo: Projektordner mit plan/ und node_modules.
export async function laufen(repo: string, dir: string): Promise<Ergebnis> {
  const cfg = konfig(repo);
  if (!cfg.kommandos.length) return { ok: true, uebersprungen: true, laeufe: [], text: cfg.quelle === 'aus' ? 'maschinelle Prüfung ausgeschaltet' : 'keine maschinelle Prüfung eingerichtet' };
  if (cfg.kommandos[0] === '__kaputt__') return { ok: false, uebersprungen: false, laeufe: [], text: 'plan/pruefung.json ist nicht lesbar (kein gültiges JSON)' };
  // Ein Worktree hat keine eigenen node_modules: für die Dauer der Prüfung eine Verknüpfung auf die des Projekts, danach nur die Verknüpfung entfernen
  const nm = path.join(dir, 'node_modules'); const src = path.join(repo, 'node_modules'); let linked = false;
  if (path.resolve(dir) !== path.resolve(repo) && !fs.existsSync(nm) && fs.existsSync(src)) { try { fs.symlinkSync(src, nm, 'junction'); linked = true; } catch { /* ohne Verknüpfung weiter, der Befund zeigt es */ } }
  const laeufe: Lauf[] = [];
  try {
    for (const k of cfg.kommandos) {
      const t0 = Date.now();
      const win = process.platform === 'win32';
      const r = await exec(win ? 'cmd' : 'sh', win ? ['/d', '/s', '/c', k] : ['-c', k], dir, cfg.timeoutSec * 1000);
      const l: Lauf = { kommando: k, code: r.code, ms: Date.now() - t0, auszug: auszug(r.out + '\n' + r.err), zeit: r.timedOut };
      laeufe.push(l);
      if (r.code !== 0 || r.timedOut) break;
    }
  } finally {
    if (linked) { try { fs.unlinkSync(nm); } catch { try { fs.rmdirSync(nm); } catch { /* bleibt liegen, aber nur als Verknüpfung */ } } }
  }
  const bad = laeufe.find((l) => l.code !== 0 || l.zeit);
  if (bad) return { ok: false, uebersprungen: false, laeufe, text: 'Maschinelle Prüfung fehlgeschlagen bei «' + bad.kommando + '»' + (bad.zeit ? ' (Zeitgrenze von ' + cfg.timeoutSec + ' s überschritten)' : ' (Exit ' + bad.code + ')') + (bad.auszug ? ':\n' + bad.auszug : '') };
  return { ok: true, uebersprungen: false, laeufe, text: 'maschinelle Prüfung bestanden (' + laeufe.map((l) => l.kommando + ' ' + Math.round(l.ms / 100) / 10 + ' s').join(', ') + ')' };
}

// Schutzdateien: Was Einspielen, Rückfall und Prüfung selbst ausmacht, darf ein Vorhaben nicht ändern, sonst könnte ein Fehler dort den Weg zurück zerstören.
// Standardliste plus eigene Einträge in plan/pruefung.json unter "schutz" (Pfade relativ zum Repository, ein Eintrag mit Schrägstrich am Ende gilt für den ganzen Ordner).
const SCHUTZ_STANDARD = ['tools/einspielen.mjs', 'start-app.mjs', 'start-app.bat', 'start.bat', 'server/pruefung.ts', 'plan/pruefung.json', 'plan/groesse-grenzen.json'];
export function schutzListe(repo: string): string[] {
  const out = [...SCHUTZ_STANDARD];
  try {
    const j = JSON.parse(fs.readFileSync(path.join(repo, 'plan', 'pruefung.json'), 'utf8').replace(/^﻿/, ''));
    if (Array.isArray(j?.schutz)) for (const x of j.schutz.slice(0, 50)) { const t = String(x).trim().replace(/\\/g, '/').replace(/^\.\//, ''); if (t && !t.startsWith('/') && !t.includes('..')) out.push(t); }
  } catch { /* keine Datei oder kaputt: nur die Standardliste */ }
  return out;
}
export function schutzHinweis(repo: string): string {
  return 'Diese Dateien darfst du nicht ändern, weil sie das Einspielen und den Rückfall der Anwendung betreffen: ' + schutzListe(repo).join(', ') + '. Eine Änderung daran lässt die Prüfung scheitern. Alle Dateien sind UTF-8 ohne BOM. Ändere sie mit dem Edit Werkzeug durch gezielte Ersetzungen und schreibe sie nie mit PowerShell (Set-Content, Out-File, Get-Content mit Set-Content) oder einem anderen Weg komplett neu, weil dabei Umlaute zerstört werden und ein BOM entsteht. Lies Dateien mit Get-Content -Encoding UTF8 und nur die Zeilen, die du brauchst (zum Beispiel Select-String oder -TotalCount), sonst erscheinen Umlaute zerstört und der Kontext läuft voll. Für eine Ersetzung reichen meist wenige Zeilen als Suchtext. Gib nie eine ganze Datei über das Write Werkzeug aus.' + groesseHinweis(repo);
}
// Größenregel (server/groesse.ts) gilt für jedes Projekt; der Umsetzer erfährt sie vorab, statt erst an der Prüfung zu scheitern
const groesseHinweis = (repo: string) => umsetzerHinweis(repo);
function gitOut(cwd: string, args: string[]): Promise<string> {
  return new Promise((res) => { execFile('git', args, { cwd, windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 30000 }, (e, so) => res(e ? '' : String(so))); });
}
// Liefert die geänderten Schutzdateien (gegenüber dem Basisstand, einschließlich neuer Dateien); leer, wenn keine berührt wurden
export async function schutzBeruehrt(repo: string, dir: string, basis: string): Promise<string[]> {
  if (!basis) return [];
  const names = new Set<string>();
  for (const a of [['diff', '--name-only', basis], ['ls-files', '--others', '--exclude-standard']]) for (const l of (await gitOut(dir, a)).split(/\r?\n/)) { const t = l.trim().replace(/\\/g, '/'); if (t) names.add(t); }
  const liste = schutzListe(repo);
  return [...names].filter((n) => liste.some((g) => (g.endsWith('/') ? n.startsWith(g) : n === g))).sort();
}

// Zeichensatzprüfung: Ein Neuschreiben unter Windows (PowerShell, falsche Kodierung) macht aus ä ein Ã¤ und setzt ein BOM. Das kompiliert und baut, zerstört aber alle Texte.
// Ein Treffer zählt nur, wenn die Datei gegenüber dem Basisstand mehr verdächtige Stellen oder ein neues BOM hat.
const TEXTENDUNG = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|yml|yaml|txt)$/i;
const MOJIBAKE = /[\u00C3\u00C2\u00E2][\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]|\uFFFD/g;
export async function kodierungsFehler(dir: string, basis: string): Promise<string[]> {
  if (!basis) return [];
  const names = new Set<string>();
  for (const a of [['diff', '--name-only', '--diff-filter=AM', basis], ['ls-files', '--others', '--exclude-standard']]) for (const l of (await gitOut(dir, a)).split(/\r?\n/)) { const t = l.trim().replace(/\\/g, '/'); if (t && TEXTENDUNG.test(t)) names.add(t); }
  const bad: string[] = [];
  for (const n of [...names].slice(0, 200)) {
    let buf: Buffer; try { buf = fs.readFileSync(path.join(dir, n)); } catch { continue; }
    if (buf.length > 4 * 1024 * 1024) continue;
    const alt = await gitOut(dir, ['show', basis + ':' + n]);
    const neuBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf && !alt.startsWith('\uFEFF');
    const zaehl = (t: string) => (t.match(MOJIBAKE) || []).length;
    const mehr = zaehl(buf.toString('utf8')) > zaehl(alt);
    if (neuBom || mehr) bad.push(n + (neuBom ? ' (neues BOM)' : '') + (mehr ? ' (zerstörte Umlaute oder Sonderzeichen)' : ''));
  }
  return bad;
}

// Zeilenenden angleichen: Schreibt ein Werkzeug eine Datei neu (zum Beispiel PowerShell Set-Content), wechselt sie von LF nach CRLF oder umgekehrt, und der Diff zeigt die ganze Datei als geändert.
// Der Prüfer sieht dann tausend Zeilen statt zehn. Vor der Prüfung bekommt jede geänderte Textdatei wieder die Zeilenenden ihres Basisstands. Neue Dateien bleiben unberührt.
function gitBuf(cwd: string, args: string[]): Promise<Buffer | null> {
  return new Promise((resolve) => execFile('git', args, { cwd, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out) => resolve(e ? null : (out as Buffer))));
}
export async function zeilenenden(dir: string, basis: string): Promise<string[]> {
  if (!basis) return [];
  const fixed: string[] = [];
  const names = (await gitOut(dir, ['diff', '--name-only', '--diff-filter=M', basis])).split(/\r?\n/).map((l) => l.trim().replace(/\\/g, '/')).filter((t) => t && TEXTENDUNG.test(t));
  for (const n of names.slice(0, 200)) {
    const fp = path.join(dir, n); let cur: Buffer; try { cur = fs.readFileSync(fp); } catch { continue; }
    if (cur.length > 4 * 1024 * 1024) continue;
    const base = await gitBuf(dir, ['show', basis + ':' + n]); if (!base) continue;
    const cnt = (b: Buffer) => { const t = b.toString('latin1'); const crlf = (t.match(/\r\n/g) || []).length; const lf = (t.match(/\n/g) || []).length - crlf; return { crlf, lf }; };
    const b = cnt(base); const c = cnt(cur);
    let next: string | null = null;
    if (b.crlf === 0 && c.crlf > 0) next = cur.toString('latin1').replace(/\r\n/g, '\n');
    else if (b.lf === 0 && b.crlf > 0 && c.lf > 0) next = cur.toString('latin1').replace(/\r?\n/g, '\r\n');
    if (next !== null) { try { fs.writeFileSync(fp, Buffer.from(next, 'latin1')); fixed.push(n); } catch { /* bleibt wie es ist */ } }
  }
  return fixed;
}
