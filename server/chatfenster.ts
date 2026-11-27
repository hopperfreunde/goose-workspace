// Arbeitszeiten der Chats: wann hat welcher Chat an einem Auftrag gearbeitet?
// Ein Commit im Hauptzweig traegt keinen Chat-Namen. Die Commitwache ordnet ihn deshalb dem Chat zu,
// der zur Commitzeit gearbeitet hat, und damit dem Projekt dieses Chats (nicht dem Projekt des Repositories).
// Die Zeiten liegen in einer kleinen Datei, damit ein Neustart (Einspielen) sie nicht vergisst.
import fs from 'node:fs';

type Fenster = { chat: string; von: number; bis: number | null };
let datei = '';
let liste: Fenster[] = [];
const MAX = 300;
const TAGE = 4 * 24 * 3600 * 1000;

function speichern() {
  if (!datei) return;
  try { fs.writeFileSync(datei, JSON.stringify(liste.slice(-MAX)), 'utf8'); } catch { /* Zuordnung faellt dann auf das Repository-Projekt zurueck */ }
}

export function init(file: string) {
  datei = file;
  let mtime = Date.now();
  try {
    mtime = fs.statSync(file).mtimeMs;
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(j)) liste = j.filter((f: any) => f && typeof f.chat === 'string' && Number.isFinite(f.von)).map((f: any) => ({ chat: f.chat, von: Number(f.von), bis: f.bis == null ? null : Number(f.bis) }));
  } catch { /* noch keine Datei */ }
  // Offene Fenster eines frueheren Prozesses: der Server wurde beendet, das Ende ist die letzte Schreibzeit
  for (const f of liste) if (f.bis == null) f.bis = Math.max(f.von, mtime);
  const grenze = Date.now() - TAGE;
  liste = liste.filter((f) => (f.bis ?? f.von) > grenze);
}

export function start(chat: string) {
  const t = Date.now();
  for (const f of liste) if (f.chat === chat && f.bis == null) f.bis = t;
  liste.push({ chat, von: t, bis: null });
  if (liste.length > MAX) liste = liste.slice(-MAX);
  speichern();
}

export function ende(chat: string) {
  const t = Date.now(); let geaendert = false;
  for (const f of liste) if (f.chat === chat && f.bis == null) { f.bis = t; geaendert = true; }
  if (geaendert) speichern();
}

// Chat, der zur angegebenen Zeit (ms) gearbeitet hat. Bei mehreren gleichzeitig der zuletzt gestartete.
export function zuordnen(ms: number, toleranzMs = 20000): string | null {
  let best: Fenster | null = null;
  for (const f of liste) {
    const bis = f.bis ?? Date.now();
    if (ms >= f.von - 3000 && ms <= bis + toleranzMs && (!best || f.von > best.von)) best = f;
  }
  return best ? best.chat : null;
}
