// Reiter Dateien: Projektordner nur lesend. Arbeitsstand (Dateien auf der Platte) oder ein Zweig (letzter Commit), dazu Änderungen und Diff.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const MAX_FILE = 300_000; // Bytes, die der Inhalt höchstens liefert
export const MAX_RAW = 60 * 1024 * 1024; // Bytes, die eine Bild-, Ton- oder Filmdatei höchstens liefert
export const MAX_LIST = 6000; // Dateien in der Liste
export class FilesError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }
export type Change = 'A' | 'M' | 'D' | 'R';

function git(cwd: string, args: string[], max = 4_000_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, encoding: 'buffer', maxBuffer: max, timeout: 30000, windowsHide: true } as any, (e: any, out: any, err: any) => {
      if (e) reject(new Error(String(err && err.length ? err : e.message).trim() || 'git fehlgeschlagen'));
      else resolve(out as Buffer);
    });
  });
}
const gitText = async (cwd: string, args: string[], max?: number) => (await git(cwd, args, max)).toString('utf8').trim();

export async function isRepo(folder: string): Promise<boolean> {
  try { return (await gitText(folder, ['rev-parse', '--is-inside-work-tree'])) === 'true'; } catch { return false; }
}

// Schlüsseldateien zeigt die Oberfläche nie an (.env.example und ähnliche Vorlagen sind harmlos).
export function isSecretPath(rel: string): boolean {
  const base = rel.split('/').pop() || '';
  if (/^\.env\.(example|sample|template|dist)$/i.test(base)) return false;
  return /^\.env(\.|$)/i.test(base) || /\.(pem|key|pfx|p12|ppk)$/i.test(base) || /^id_(rsa|ed25519|ecdsa|dsa)(\.|$)/i.test(base) || /^(\.npmrc|\.netrc|\.pypirc)$/i.test(base) || /credentials/i.test(base);
}

export function cleanRel(raw: unknown): string {
  const rel = String(raw ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!rel || rel.includes('\0') || rel.startsWith('/') || rel.startsWith('-') || /^[a-zA-Z]:/.test(rel) || rel.split('/').some((s) => s === '..')) throw new FilesError(400, 'Ungültiger Pfad');
  return rel;
}

// Zweigname prüfen: erlaubt ist nur ein vorhandener lokaler Zweig. Leer bedeutet Arbeitsstand.
export async function cleanRef(folder: string, raw: unknown): Promise<string> {
  const ref = String(raw ?? '').trim();
  if (!ref) return '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._\/@+-]*$/.test(ref) || ref.includes('..')) throw new FilesError(400, 'Ungültiger Zweigname');
  try { await git(folder, ['rev-parse', '--verify', '--quiet', 'refs/heads/' + ref + '^{commit}']); } catch { throw new FilesError(404, 'Der Zweig „' + ref + '“ existiert nicht'); }
  return ref;
}

export type Refs = { git: boolean; head: string; base: string; integration: string; refs: string[] };
export async function refsOf(folder: string, stateBase: string, stateBranch: string): Promise<Refs> {
  if (!(await isRepo(folder))) return { git: false, head: '', base: '', integration: '', refs: [] };
  let refs: string[] = [];
  try { refs = (await gitText(folder, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'])).split(/\r?\n/).filter(Boolean); } catch { /* leeres Repository */ }
  let head = ''; try { head = await gitText(folder, ['rev-parse', '--abbrev-ref', 'HEAD']); } catch { /* ohne Commit */ }
  const base = [stateBase, 'main', 'master'].find((b) => b && refs.includes(b)) || (refs.includes(head) ? head : refs[0] || '');
  return { git: true, head, base, integration: refs.includes(stateBranch) ? stateBranch : '', refs };
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.idea', '.vs', 'dist', 'build', '.next', 'target']);
function walk(root: string, rel: string, out: string[]) {
  if (out.length >= MAX_LIST) return;
  let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (out.length >= MAX_LIST) return;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(root, r, out); } else if (e.isFile()) out.push(r);
  }
}

async function changesOf(folder: string, ref: string, base: string): Promise<Record<string, Change>> {
  const ch: Record<string, Change> = {};
  const letter = (s: string): Change => (s[0] === 'A' || s[0] === '?' ? 'A' : s[0] === 'D' ? 'D' : s[0] === 'R' || s[0] === 'C' ? 'R' : 'M');
  if (!ref) {
    let out = ''; try { out = (await git(folder, ['status', '--porcelain', '-z', '--untracked-files=all'])).toString('utf8'); } catch { return ch; }
    const t = out.split('\0'); // "XY pfad", bei Umbenennung folgt der alte Pfad als eigener Eintrag
    for (let i = 0; i < t.length; i++) {
      const e = t[i]; if (e.length < 4) continue;
      const xy = e.slice(0, 2); const p = e.slice(3);
      if (xy[0] === 'R' || xy[0] === 'C' || xy[1] === 'R' || xy[1] === 'C') i++;
      ch[p] = letter(xy === '??' ? 'A' : xy[0] !== ' ' ? xy[0] : xy[1]);
    }
    return ch;
  }
  if (!base || ref === base) return ch;
  let out = ''; try { out = (await git(folder, ['diff', '--name-status', '-z', base + '...' + ref])).toString('utf8'); } catch { return ch; }
  const t = out.split('\0');
  for (let i = 0; i < t.length; i++) {
    const s = t[i]; if (!s) continue;
    if (s[0] === 'R' || s[0] === 'C') { ch[t[i + 2]] = 'R'; i += 2; } else { ch[t[i + 1]] = letter(s); i += 1; }
  }
  return ch;
}

export async function listFiles(folder: string, ref: string, base: string) {
  const repo = await isRepo(folder);
  let files: string[] = []; let truncated = false;
  if (ref) {
    const out = (await git(folder, ['ls-tree', '-r', '-z', '--name-only', 'refs/heads/' + ref], 16_000_000)).toString('utf8');
    files = out.split('\0').filter(Boolean);
  } else if (repo) {
    try { files = (await git(folder, ['ls-files', '-z', '-c', '-o', '--exclude-standard'], 16_000_000)).toString('utf8').split('\0').filter(Boolean); }
    catch { walk(folder, '', files); }
  } else walk(folder, '', files);
  const changes = repo ? await changesOf(folder, ref, base) : {};
  if (!ref) { const have = new Set(files); for (const [p, c] of Object.entries(changes)) if (c === 'D' && !have.has(p)) files.push(p); }
  if (files.length > MAX_LIST) { files = files.slice(0, MAX_LIST); truncated = true; }
  files.sort((a, b) => a.localeCompare(b));
  return { files, changes, truncated, repo };
}

function looksBinary(buf: Buffer) { const n = Math.min(buf.length, 8000); for (let i = 0; i < n; i++) if (buf[i] === 0) return true; return false; }

export async function readContent(folder: string, ref: string, relRaw: unknown) {
  const rel = cleanRel(relRaw);
  if (isSecretPath(rel)) return { secret: true, binary: false, text: '', size: 0, truncated: false };
  let buf: Buffer;
  if (ref) {
    try { buf = await git(folder, ['show', 'refs/heads/' + ref + ':' + rel], MAX_FILE * 4); }
    catch (e: any) { if (/maxBuffer/i.test(e.message)) return { secret: false, binary: false, text: '', size: -1, truncated: true, tooBig: true }; throw new FilesError(404, 'Die Datei gibt es in diesem Zweig nicht'); }
  } else {
    const root = fs.realpathSync(folder); const abs = path.resolve(root, rel);
    let real: string; try { real = fs.realpathSync(abs); } catch { throw new FilesError(404, 'Die Datei gibt es nicht (mehr)'); }
    if (real !== root && !real.startsWith(root + path.sep)) throw new FilesError(403, 'Die Datei liegt außerhalb des Projektordners');
    const st = fs.statSync(real); if (!st.isFile()) throw new FilesError(400, 'Das ist keine Datei');
    if (st.size > MAX_FILE * 4) return { secret: false, binary: false, text: '', size: st.size, truncated: true, tooBig: true };
    buf = fs.readFileSync(real);
  }
  if (looksBinary(buf)) return { secret: false, binary: true, text: '', size: buf.length, truncated: false };
  const truncated = buf.length > MAX_FILE;
  let text = buf.subarray(0, MAX_FILE).toString('utf8'); if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return { secret: false, binary: false, text, size: buf.length, truncated };
}

// Bilder, Filme, Ton und PDF zeigt der Reiter Dateien als Vorschau an; dafür braucht der Browser die Rohdatei.
const TYPEN: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/x-m4v', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', opus: 'audio/opus',
  pdf: 'application/pdf',
};
export function mediaType(rel: string): string | null {
  const ext = (rel.split('/').pop() || '').split('.').pop()?.toLowerCase() || '';
  return TYPEN[ext] || null;
}

export async function readRaw(folder: string, ref: string, relRaw: unknown): Promise<{ buf: Buffer; typ: string }> {
  const rel = cleanRel(relRaw);
  if (isSecretPath(rel)) throw new FilesError(403, 'Diese Datei kann Schlüssel enthalten. Sie wird hier nie angezeigt.');
  const typ = mediaType(rel) || 'application/octet-stream';
  if (ref) {
    try { return { buf: await git(folder, ['show', 'refs/heads/' + ref + ':' + rel], MAX_RAW), typ }; }
    catch (e: any) { if (/maxBuffer/i.test(e.message)) throw new FilesError(413, 'Die Datei ist zu groß für die Vorschau'); throw new FilesError(404, 'Die Datei gibt es in diesem Zweig nicht'); }
  }
  const root = fs.realpathSync(folder); const abs = path.resolve(root, rel);
  let real: string; try { real = fs.realpathSync(abs); } catch { throw new FilesError(404, 'Die Datei gibt es nicht (mehr)'); }
  if (real !== root && !real.startsWith(root + path.sep)) throw new FilesError(403, 'Die Datei liegt außerhalb des Projektordners');
  const st = fs.statSync(real); if (!st.isFile()) throw new FilesError(400, 'Das ist keine Datei');
  if (st.size > MAX_RAW) throw new FilesError(413, 'Die Datei ist zu groß für die Vorschau');
  return { buf: fs.readFileSync(real), typ };
}

export async function readDiff(folder: string, ref: string, base: string, relRaw: unknown) {
  const rel = cleanRel(relRaw);
  if (isSecretPath(rel)) return { secret: true, diff: '', note: '' };
  const cap = (s: string) => (s.length > MAX_FILE ? { diff: s.slice(0, MAX_FILE), truncated: true } : { diff: s, truncated: false });
  if (ref) {
    if (!base || ref === base) return { secret: false, diff: '', note: 'Dieser Zweig ist der Basiszweig, es gibt nichts zu vergleichen.' };
    const s = (await git(folder, ['diff', '--no-color', '--unified=3', 'refs/heads/' + base + '...refs/heads/' + ref, '--', rel], MAX_FILE * 8)).toString('utf8');
    return { secret: false, note: s ? '' : 'Keine Änderung gegenüber ' + base + '.', ...cap(s) };
  }
  let s = '';
  try { s = (await git(folder, ['diff', '--no-color', '--unified=3', 'HEAD', '--', rel], MAX_FILE * 8)).toString('utf8'); } catch { /* ohne Commit oder nicht versioniert */ }
  if (!s) {
    // Neue, noch nicht versionierte Datei: ganzer Inhalt als hinzugefügt
    const tracked = await git(folder, ['ls-files', '--error-unmatch', '--', rel]).then(() => true, () => false);
    if (!tracked) {
      const c = await readContent(folder, '', rel);
      if (c.binary) return { secret: false, diff: '', note: 'Neue Binärdatei.' };
      if (c.text) s = '--- /dev/null\n+++ b/' + rel + '\n@@ neue Datei @@\n' + c.text.replace(/\n$/, '').split('\n').map((l: string) => '+' + l).join('\n');
    }
  }
  return { secret: false, note: s ? '' : 'Keine Änderung gegenüber dem letzten Commit.', ...cap(s) };
}
