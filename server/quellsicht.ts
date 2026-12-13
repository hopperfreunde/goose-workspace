// Der Koordinator liest den Code, schreibt ihn aber nicht.
// Deshalb gibt es hier nur drei harmlose Blicke: einen Ordner auflisten, eine Datei lesen,
// im Projekt suchen. Alles bleibt im Projektordner, nichts geht nach draußen.
import fs from 'node:fs';
import path from 'node:path';

/** Ordnernamen, die nie mitgeliefert werden: zu groß, zu flüchtig oder fremde Daten. */
const AUS = new Set(['.git', 'node_modules', '.runtime', 'data', 'dist', 'build', '.cache', '__pycache__', '.next', '.nuxt', 'target', 'coverage', '.venv', 'venv', '.idea', '.vscode', '.svelte-kit']);
/** Dateiendungen, die kein Text sind (oder Geheimnisse enthalten können). */
const KEIN_TEXT = /\.(png|jpe?g|gif|webp|avif|ico|bmp|svgz|pdf|zip|gz|tgz|bz2|xz|7z|rar|mp3|mp4|m4a|wav|ogg|webm|mov|woff2?|ttf|otf|eot|wasm|db|sqlite3?|bin|exe|dll|so|dylib|class|jar|pyc|log|lock)$/i;
/** Dateien, die nie mitgeliefert werden, auch wenn sie Text sind. */
const NIE = /(^|\/)(\.env(\..*)?|\.npmrc|id_rsa|id_ed25519|.*\.pem|.*\.key)$/i;

const MAX_ZEICHEN = 40000;
const MAX_ZEILEN = 500;
const MAX_EINTRAEGE = 400;
const MAX_TREFFER = 40;
const MAX_TREFFER_JE_DATEI = 3;
const MAX_DATEI_FUER_SUCHE = 400000;

export type Eintrag = { pfad: string; art: 'ordner' | 'datei'; groesse: number };

/** Prüft einen vom Modell gelieferten Pfad und gibt ihn relativ zurück (oder null). */
export function pruefe(pfad: unknown): string | null {
  const roh = String(pfad == null ? '' : pfad).replace(/\\/g, '/').trim();
  if (!roh) return '';
  if (roh.startsWith('/') || /^[a-zA-Z]:/.test(roh)) return null;
  const teile: string[] = [];
  for (const t of roh.split('/')) {
    if (!t || t === '.') continue;
    if (t === '..') return null;
    if (AUS.has(t)) return null;
    teile.push(t);
  }
  return teile.join('/');
}

/** Löst einen relativen Pfad im Projektordner auf und verhindert Ausbrüche über Verknüpfungen. */
function voll(folder: string, rel: string): string | null {
  const wurzel = fs.realpathSync(folder);
  const ziel = path.resolve(wurzel, rel);
  let echt: string;
  try { echt = fs.realpathSync(ziel); } catch { echt = ziel; }
  if (echt !== wurzel && !echt.startsWith(wurzel + path.sep)) return null;
  if (echt.split(path.sep).some((t) => AUS.has(t))) return null;
  return echt;
}

function istText(rel: string): boolean {
  if (NIE.test(rel)) return false;
  return !KEIN_TEXT.test(rel);
}

/** Ordner auflisten (bis Tiefe 2), damit der Koordinator sieht, wie das Projekt gebaut ist. */
export function liste(folder: string, unterordner = ''): { ordner: string; eintraege: Eintrag[]; mehr: number } {
  const rel = pruefe(unterordner);
  if (rel === null) throw new Error('Nur Ordner im Projekt sind erlaubt.');
  const start = voll(folder, rel);
  if (!start) throw new Error('Diesen Ordner gibt es im Projekt nicht: ' + (rel || '.'));
  const eintraege: Eintrag[] = [];
  let mehr = 0;
  const lauf = (dir: string, tiefe: number) => {
    let namen: fs.Dirent[] = [];
    try { namen = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    namen.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name, 'de') : a.isDirectory() ? -1 : 1));
    for (const n of namen) {
      if (AUS.has(n.name)) continue;
      const p = path.join(dir, n.name);
      const rp = path.relative(fs.realpathSync(folder), p).replace(/\\/g, '/');
      if (eintraege.length >= MAX_EINTRAEGE) { mehr++; continue; }
      if (n.isDirectory()) {
        eintraege.push({ pfad: rp + '/', art: 'ordner', groesse: 0 });
        if (tiefe < 2) lauf(p, tiefe + 1);
      } else if (n.isFile()) {
        if (!istText(rp)) continue;
        let groesse = 0;
        try { groesse = fs.statSync(p).size; } catch { }
        eintraege.push({ pfad: rp, art: 'datei', groesse });
      }
    }
  };
  lauf(start, 0);
  return { ordner: rel || '.', eintraege, mehr };
}

/** Eine Textdatei lesen, wahlweise ab einer Zeile. Große Dateien werden geschnitten. */
export function lies(folder: string, pfad: unknown, ab = 1): { pfad: string; text: string; zeilen: number; von: number; gekuerzt: boolean; fehler: string | null } {
  const rel = pruefe(pfad);
  const nein = (fehler: string) => ({ pfad: String(pfad || ''), text: '', zeilen: 0, von: 1, gekuerzt: false, fehler });
  if (!rel) return nein('Nur Dateien im Projekt sind erlaubt.');
  if (!istText(rel)) return nein('Diese Datei ist kein lesbarer Text: ' + rel);
  const p = voll(folder, rel);
  if (!p) return nein('Diese Datei gibt es im Projekt nicht: ' + rel);
  let roh = '';
  try {
    const gross = fs.statSync(p).size;
    if (gross > 4 * 1024 * 1024) return nein('Diese Datei ist zu groß zum Lesen: ' + rel);
    roh = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  } catch { return nein('Diese Datei gibt es im Projekt nicht: ' + rel); }
  const alle = roh.split('\n');
  const start = Math.max(1, Math.min(Number(ab) || 1, Math.max(1, alle.length)));
  const stueck = alle.slice(start - 1, start - 1 + MAX_ZEILEN).join('\n');
  const gekuerzt = start - 1 + MAX_ZEILEN < alle.length || stueck.length > MAX_ZEICHEN;
  return { pfad: rel, text: stueck.slice(0, MAX_ZEICHEN), zeilen: alle.length, von: start, gekuerzt, fehler: null };
}

/** Im Projekt nach einem Wort oder Ausdruck suchen; liefert Pfad, Zeile und Zeilenanfang. */
export function suche(folder: string, muster: unknown, unterordner = ''): { treffer: { pfad: string; zeile: number; text: string }[]; geprueft: number; voll: boolean; fehler: string | null } {
  const wort = String(muster == null ? '' : muster).trim();
  if (wort.length < 2) return { treffer: [], geprueft: 0, voll: false, fehler: 'Das Suchwort braucht mindestens zwei Zeichen.' };
  let re: RegExp;
  try { re = new RegExp(wort, 'i'); } catch { re = new RegExp(wort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
  const rel = pruefe(unterordner);
  if (rel === null) return { treffer: [], geprueft: 0, voll: false, fehler: 'Nur Ordner im Projekt sind erlaubt.' };
  const start = voll(folder, rel);
  if (!start) return { treffer: [], geprueft: 0, voll: false, fehler: 'Diesen Ordner gibt es im Projekt nicht: ' + (rel || '.') };
  const treffer: { pfad: string; zeile: number; text: string }[] = [];
  let geprueft = 0;
  let ab = false;
  const lauf = (dir: string) => {
    if (ab) return;
    let namen: fs.Dirent[] = [];
    try { namen = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    namen.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, 'de'));
    for (const n of namen) {
      if (ab) return;
      if (AUS.has(n.name)) continue;
      const p = path.join(dir, n.name);
      if (n.isDirectory()) { lauf(p); continue; }
      const rp = path.relative(fs.realpathSync(folder), p).replace(/\\/g, '/');
      if (!istText(rp)) continue;
      let gross = 0;
      try { gross = fs.statSync(p).size; } catch { continue; }
      if (gross > MAX_DATEI_FUER_SUCHE) continue;
      geprueft++;
      let inhalt = '';
      try { inhalt = fs.readFileSync(p, 'utf8'); } catch { continue; }
      let jeDatei = 0;
      const zeilen = inhalt.split('\n');
      for (let i = 0; i < zeilen.length; i++) {
        if (!re.test(zeilen[i])) continue;
        treffer.push({ pfad: rp, zeile: i + 1, text: zeilen[i].trim().slice(0, 160) });
        jeDatei++;
        if (treffer.length >= MAX_TREFFER) { ab = true; return; }
        if (jeDatei >= MAX_TREFFER_JE_DATEI) break;
      }
    }
  };
  lauf(start);
  return { treffer, geprueft, voll: ab, fehler: null };
}
