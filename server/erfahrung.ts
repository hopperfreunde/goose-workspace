// Erinnerung: was in früheren Läufen schiefging, an einer Stelle, die jede Rolle bei jedem Lauf liest.
// Bisher stand ein Fehler nur im Chatverlauf oder im Protokoll eines Laufs; die nächste Rolle wusste nichts davon
// und machte denselben Fehler noch einmal. Deshalb schreibt der Läufer erkannte Fehler hierher (ohne Modellaufruf),
// und Planer, Umsetzer und Prüfer bekommen die wichtigsten Einträge als Vorspann mit.
// Ablage: plan/erfahrung.jsonl (Wahrheit, maschinenlesbar) und plan/erfahrung.md (dieselben Einträge für Menschen).
// Reine Dateiarbeit: Fehler dürfen den Lauf nie anhalten.
import fs from 'node:fs';
import path from 'node:path';

export type Art = 'pruefer' | 'beweis' | 'plan' | 'abnahme' | 'umgebung' | 'groesse';
const ARTEN: Art[] = ['pruefer', 'beweis', 'plan', 'abnahme', 'umgebung', 'groesse'];

export type Eintrag = { key: string; art: Art; vorgang: string; ursache: string; regel: string; at: string; mal: number };

const datei = (folder: string) => path.join(folder, 'plan', 'erfahrung.jsonl');
const mdDatei = (folder: string) => path.join(folder, 'plan', 'erfahrung.md');
const MAX = 120; // so viele Einträge bleiben; darüber fällt der älteste mit der geringsten Häufigkeit weg

const kurz = (t: unknown, n: number) => String(t ?? '').replace(/\r/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// Zwei Meldungen sind derselbe Fehler, wenn Art und Ursache im Kern übereinstimmen. Kleinschreibung und Satzzeichen
// fallen weg, damit derselbe Fehler nicht bei jedem Lauf neu in der Datei steht.
const kern = (t: string) => t.toLowerCase().replace(/[^a-z0-9äöüß ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
export const schluessel = (art: Art, vorgang: string, ursache: string) => art + '|' + kern(vorgang) + '|' + kern(ursache);

export function eintraege(folder: string): Eintrag[] {
  let roh = '';
  try { roh = fs.readFileSync(datei(folder), 'utf8'); } catch { return []; }
  const aus: Eintrag[] = [];
  for (const l of roh.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try {
      const e: any = JSON.parse(l);
      if (!e || !String(e.key || '').trim()) continue;
      aus.push({ key: String(e.key), art: ARTEN.includes(e.art) ? e.art : 'pruefer', vorgang: kurz(e.vorgang, 200), ursache: kurz(e.ursache, 400), regel: kurz(e.regel, 400), at: String(e.at || ''), mal: Math.max(1, Math.round(Number(e.mal) || 1)) });
    } catch { /* kaputte Zeile auslassen */ }
  }
  return aus;
}

function schreiben(folder: string, liste: Eintrag[]) {
  try {
    fs.mkdirSync(path.join(folder, 'plan'), { recursive: true });
    const tmp = datei(folder) + '.tmp';
    fs.writeFileSync(tmp, liste.map((e) => JSON.stringify(e)).join('\n') + (liste.length ? '\n' : ''), 'utf8');
    fs.renameSync(tmp, datei(folder));
    fs.writeFileSync(mdDatei(folder), alsMarkdown(liste), 'utf8');
  } catch { /* Erinnerung verloren, Lauf läuft weiter */ }
}

// Einen erkannten Fehler merken. Derselbe Fehler zählt hoch statt mehrfach dazustehen; eine neue, bessere Regel
// ersetzt die alte, weil sie aus einem späteren Lauf stammt.
export function merken(folder: string, e: { art: Art; vorgang: string; ursache: string; regel: string }): void {
  const art: Art = ARTEN.includes(e.art) ? e.art : 'pruefer';
  const vorgang = kurz(e.vorgang, 200); const ursache = kurz(e.ursache, 400); const regel = kurz(e.regel, 400);
  if (!ursache && !regel) return;
  const key = schluessel(art, vorgang, ursache);
  const liste = eintraege(folder);
  const da = liste.find((x) => x.key === key);
  if (da) { da.mal += 1; da.at = new Date().toISOString(); if (regel) da.regel = regel; }
  else liste.push({ key, art, vorgang, ursache, regel, at: new Date().toISOString(), mal: 1 });
  // Bei zu vielen Einträgen zuerst die seltenen, alten verlieren
  liste.sort((a, b) => (b.mal - a.mal) || b.at.localeCompare(a.at));
  schreiben(folder, liste.slice(0, MAX));
}

// Die wichtigsten Einträge als Vorspann für eine Rolle. Häufige Fehler zuerst, danach die neuesten. Der Text ist
// bewusst kurz und als Regel formuliert, damit ein Modell ihn befolgen kann statt ihn nur zu lesen.
export function lesen(folder: string, maxZeichen = 1400): string {
  const liste = eintraege(folder).filter((e) => e.regel || e.ursache);
  if (!liste.length) return '';
  liste.sort((a, b) => (b.mal - a.mal) || b.at.localeCompare(a.at));
  const zeilen: string[] = [];
  let laenge = 0;
  for (const e of liste) {
    const z = '• ' + (e.mal > 1 ? '[' + e.mal + '×] ' : '') + (e.regel || e.ursache) + (e.ursache && e.regel ? ' (Ursache: ' + e.ursache.slice(0, 160) + ')' : '');
    if (laenge + z.length > maxZeichen && zeilen.length) break;
    zeilen.push(z); laenge += z.length;
  }
  if (!zeilen.length) return '';
  return '--- Erfahrung aus früheren Läufen (Pflichtlektüre: diese Fehler sind hier schon passiert) ---\n'
    + zeilen.join('\n') + '\n--- Ende Erfahrung ---';
}

const NAME: Record<Art, string> = { pruefer: 'Prüfer', beweis: 'Beweis fehlte', plan: 'Planung', abnahme: 'Abnahme', umgebung: 'Umgebung', groesse: 'Dateigröße' };

export function alsMarkdown(liste: Eintrag[]): string {
  const kopf = '# Erfahrung\n\nVom Läufer selbst geschrieben, nicht von Hand ändern. Jede Rolle liest diese Einträge bei jedem Lauf.\nGleiche Fehler zählen hoch statt mehrfach zu erscheinen. Häufige zuerst.\n';
  if (!liste.length) return kopf + '\nNoch keine Einträge.\n';
  const sortiert = [...liste].sort((a, b) => (b.mal - a.mal) || b.at.localeCompare(a.at));
  const bloecke = sortiert.map((e) => '## ' + NAME[e.art] + (e.mal > 1 ? ' (' + e.mal + '×)' : '') + ' · ' + e.at.slice(0, 16).replace('T', ' ')
    + (e.vorgang ? '\nVorgang: ' + e.vorgang : '') + '\nUrsache: ' + (e.ursache || '—') + '\nRegel: ' + (e.regel || '—'));
  return kopf + '\n' + bloecke.join('\n\n') + '\n';
}

// Für die Anzeige: die letzten Fehler in Kurzform, neueste zuerst
export function uebersicht(folder: string, max = 6): { art: Art; text: string; mal: number }[] {
  return eintraege(folder).sort((a, b) => b.at.localeCompare(a.at)).slice(0, max).map((e) => ({ art: e.art, text: (e.regel || e.ursache).slice(0, 200), mal: e.mal }));
}
