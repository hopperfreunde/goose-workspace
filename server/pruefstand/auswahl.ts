// Die Auswahl der Mitbewerber und die Übernahme des Gewinners. Beides gehört nicht zur Messung selbst, sondern zum
// Vorhof und zum Nachlauf eines Durchgangs: welche abgelegten Rezeptsätze überhaupt mitspielen dürfen, wie ein
// Gleichstand entschieden wird und wie aus einem gewonnenen Satz Fassungen in der Werkstatt werden. Ausgelagert aus
// server/pruefstand/index.ts, das sonst über seine Größengrenze wächst.
import * as werkstatt from '../werkstatt.ts';
import * as ablage from './ablage.ts';
import type { Variante } from './lauf.ts';

// Varianten aus der Ablage: ganze Rezeptsätze, die dort abgelegt wurden. Sie treten immer mit an, auch wenn der
// Hüter gerade nichts vorschlägt. Was die Werkstattprüfung nicht durchlässt, leer ist oder den Rahmen sprengt,
// fällt still weg – ein unbrauchbares Angebot darf den Lauf nicht aufhalten.
export function ablageVarianten(hoechstens = 3): { varianten: Variante[]; abgelehnt: string[] } {
  const out: Variante[] = []; const abgelehnt: string[] = [];
  for (const e of ablage.liste()) {
    if (out.length >= hoechstens) { abgelehnt.push(e.name + ': höchstens ' + hoechstens + ' Ablagevarianten je Lauf'); break; }
    const inhalt = ablage.lesen(e.slug);
    if (!inhalt || !Object.keys(inhalt.dateien).length) { abgelehnt.push(e.name + ': leer'); continue; }
    let grund = '';
    for (const [rel, text] of Object.entries(inhalt.dateien)) {
      if (!/\.ya?ml$/i.test(rel)) continue;
      const alt = werkstatt.lies(rel.replace(/\.ya?ml$/i, ''));
      if (alt == null) continue; // neue Datei: im Sandkasten erlaubt, übernommen wird sie nicht
      const p = werkstatt.pruefenText(alt, text);
      if (!p.ok) { grund = rel + ': ' + (p.grund || 'unzulässig'); break; }
    }
    if (grund) { abgelehnt.push(e.name + ' — ' + grund); continue; }
    out.push({ slug: 'a' + (out.length + 1), name: inhalt.name, herkunft: 'ablage', dateien: inhalt.dateien });
  }
  return { varianten: out, abgelehnt };
}

// Um wie viele Zeichen eine Variante die betroffenen Rezepte kürzer macht, sonst 0. Das ist der Maßstab für einen
// Gleichstand: gleich gut, aber deutlich knapper ist ein Zwischenschritt, den die Messung selbst nicht sehen kann.
// «Deutlich» heißt mindestens ein Zehntel – eine kürzere Formulierung ohne Verlust, nicht bloß ein anderes Wort.
export function kuerzer(v: Variante): number {
  let alt = 0, neu = 0;
  for (const [rel, text] of Object.entries(v.dateien || {})) {
    const key = rel.replace(/\.ya?ml$/i, '');
    const a = werkstatt.lies(key);
    if (a == null) return 0; // neue Datei: nicht vergleichbar
    alt += a.length; neu += text.length;
  }
  if (!alt || neu > alt * 0.9) return 0;
  return alt - neu;
}

// Einen gewinnenden Rezeptsatz in die Werkstatt übernehmen: Rezepte werden zu Fassungen. Werkzeugdateien und neue
// Dateien bleiben draußen, weil die Werkstatt nur Rezepte verwaltet und der Prüfstand kein Programm ersetzt.
export function uebernehmeSatz(v: Variante, grund: string): { uebernommen: string[]; abgelehnt: string[]; fassungen: { key: string; von?: number; nach: number }[] } {
  const uebernommen: string[] = []; const abgelehnt: string[] = []; const fassungen: { key: string; von?: number; nach: number }[] = [];
  for (const [rel, text] of Object.entries(v.dateien)) {
    if (!/\.ya?ml$/i.test(rel)) { abgelehnt.push(rel + ' (kein Rezept)'); continue; }
    const key = rel.replace(/\.ya?ml$/i, '');
    if (!werkstatt.lies(key)) { abgelehnt.push(rel + ' (neu)'); continue; }
    const w = werkstatt.schreiben(key, String(text), { grund, art: 'pruefstand' });
    if (w.ok) { uebernommen.push(key + ' Fassung ' + w.nach); fassungen.push({ key, von: w.von == null ? undefined : Number(w.von), nach: Number(w.nach) }); }
    else if (/unveraendert/i.test(String(w.grund || ''))) continue;
    else abgelehnt.push(key + ': ' + (w.grund || 'nicht übernehmbar'));
  }
  return { uebernommen, abgelehnt, fassungen };
}
