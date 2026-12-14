// Plan-Dokumente weitergeben: der Koordinator sieht, welche Markdown-Dateien im Projekt liegen,
// liest einzelne davon und gibt sie einem neu gestarteten Chat mit auf den Weg.
// Erlaubt ist nur, was unter plan/ liegt und auf .md endet; alles andere wird abgelehnt,
// damit ein Chat nicht versehentlich Zugang zu beliebigen Dateien bekommt.
import fs from 'node:fs';
import path from 'node:path';

export type Datei = { pfad: string; titel: string; zeichen: number };

const MAX_DATEIEN = 200;
const MAX_JE_DATEI = 8_000;
const MAX_GESAMT = 8_000;

const wurzel = (folder: string) => path.join(folder, 'plan');

// Ein Pfad, der unter plan/ liegt. Sonst null.
export function pruefe(pfad: string): string | null {
  const p = String(pfad || '').replace(/\\/g, '/').trim().replace(/^\.\//, '');
  if (!p || p.includes('..') || p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return null;
  if (!/\.md$/i.test(p)) return null;
  if (!p.startsWith('plan/')) return null;
  return p;
}

function ueberschrift(text: string, pfad: string): string {
  const m = /^#\s+(.+)$/m.exec(text);
  return (m ? m[1].trim() : path.posix.basename(pfad).replace(/\.md$/i, '')).slice(0, 80);
}

// Alle Markdown-Dateien unter plan/, flach aufgelistet (Unterordner mit Pfad).
export function dateien(folder: string): Datei[] {
  const raus: Datei[] = [];
  const gehe = (rel: string) => {
    if (raus.length >= MAX_DATEIEN) return;
    let eintraege: fs.Dirent[] = [];
    try { eintraege = fs.readdirSync(path.join(wurzel(folder), rel), { withFileTypes: true }); } catch { return; }
    for (const e of eintraege.sort((a, b) => a.name.localeCompare(b.name, 'de'))) {
      if (raus.length >= MAX_DATEIEN) return;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (!e.name.startsWith('.')) gehe(r); continue; }
      if (!e.isFile() || !/\.md$/i.test(e.name)) continue;
      let text = '';
      try { text = fs.readFileSync(path.join(wurzel(folder), r), 'utf8'); } catch { continue; }
      raus.push({ pfad: 'plan/' + r, titel: ueberschrift(text, r), zeichen: text.length });
    }
  };
  gehe('');
  return raus;
}

// Eine Datei lesen. Fehler werden als Text zurückgegeben, nicht geworfen.
export function lies(folder: string, pfad: string): { pfad: string; text: string; fehler: string | null; gekuerzt: boolean } {
  const p = pruefe(pfad);
  const nein = (fehler: string) => ({ pfad: String(pfad || ''), text: '', fehler, gekuerzt: false });
  if (!p) return nein('Nur Dateien unter plan/ mit der Endung .md sind erlaubt.');
  const voll = path.join(wurzel(folder), p.slice('plan/'.length));
  try {
    const text = fs.readFileSync(voll, 'utf8').replace(/^\uFEFF/, '');
    return { pfad: p, text: text.slice(0, MAX_JE_DATEI), fehler: null, gekuerzt: text.length > MAX_JE_DATEI };
  } catch {
    return nein('Diese Datei gibt es im Projekt nicht: ' + p);
  }
}

// Der Block, der an den Auftrag eines neuen Chats gehängt wird. Die Grenze ist bewusst knapp:
// ein Auftrag ist ein Auftrag, kein Nachschlagewerk. Was fehlt, liest der Chat selbst im Projekt nach.
// Es wird nichts abgeschrieben oder umgeschrieben: die Dateien kommen im Wortlaut mit.
export function mitgeben(folder: string, liste: unknown): { text: string; genommen: string[]; abgelehnt: string[]; gekuerzt: boolean } {
  const roh = Array.isArray(liste) ? liste.map(String).slice(0, 12) : [];
  const genommen: string[] = [];
  const abgelehnt: string[] = [];
  const teile: string[] = [];
  let rest = MAX_GESAMT;
  let gekuerzt = false;
  for (const w of roh) {
    const p = pruefe(w);
    if (!p) { abgelehnt.push(String(w || '(leer)')); continue; }
    const g = lies(folder, p);
    if (g.fehler) { abgelehnt.push(p); continue; }
    if (rest <= 0) { gekuerzt = true; break; }
    const text = g.text.length > rest ? g.text.slice(0, rest) : g.text;
    if (text.length < g.text.length || g.gekuerzt) gekuerzt = true;
    rest -= text.length;
    genommen.push(p);
    teile.push('--- ' + p + ' ---\n' + text.trim());
  }
  if (!teile.length) return { text: '', genommen, abgelehnt, gekuerzt };
  return { text: 'Plandokumente aus dem Projekt:\n\n' + teile.join('\n\n'), genommen, abgelehnt, gekuerzt };
}
