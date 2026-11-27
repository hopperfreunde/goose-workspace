// Netz der Projektdokumentation fuer den Reiter Netz (Obsidian Ansicht).
// Liest alle Markdown Dateien des Projektordners und baut daraus Knoten (Dateien) und Kanten (Verweise).
// Erkannt werden [[Wikilinks]] wie in Obsidian, normale Links [Text](pfad.md) und blanke Pfade wie plan/konzepte/x.md.
import fs from 'node:fs';
import path from 'node:path';

const MAX_DATEIEN = 800;
const MAX_BYTES = 400_000;
// Ordner, die nie Dokumentation des Projekts sind oder riesig werden koennen.
const AUSLASSEN = new Set(['node_modules', '.git', 'dist', 'build', '.rueckfall', '.runtime', '.obsidian', '.vite', 'coverage', '.next', 'out']);

export type Knoten = { id: string; titel: string; gruppe: string; groesse: number; tags: string[] };
export type Kante = { von: string; nach: string };
export type Netz = { ordner: string; knoten: Knoten[]; kanten: Kante[]; abgeschnitten: boolean; vault: boolean };

function sammeln(wurzel: string): { dateien: string[]; abgeschnitten: boolean } {
  const dateien: string[] = []; let abgeschnitten = false;
  const gehe = (rel: string) => {
    if (dateien.length >= MAX_DATEIEN) { abgeschnitten = true; return; }
    let eintraege: fs.Dirent[] = [];
    try { eintraege = fs.readdirSync(path.join(wurzel, rel), { withFileTypes: true }); } catch { return; }
    for (const e of eintraege) {
      if (dateien.length >= MAX_DATEIEN) { abgeschnitten = true; return; }
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) {
        if (AUSLASSEN.has(e.name) || e.name.endsWith('.wt')) continue;
        gehe(r);
      } else if (e.isFile() && /\.md$/i.test(e.name)) dateien.push(r);
    }
  };
  gehe('');
  return { dateien: dateien.sort(), abgeschnitten };
}

function titelVon(text: string, pfad: string): string {
  const m = /^#\s+(.+)$/m.exec(text);
  const t = m ? m[1].trim() : path.posix.basename(pfad).replace(/\.md$/i, '');
  return t.slice(0, 80);
}

function tagsVon(text: string): string[] {
  const s = new Set<string>();
  // Obsidian Tags (#name) ausserhalb von Ueberschriften; Ueberschriften beginnen mit "# " und fallen damit heraus.
  for (const m of text.matchAll(/(?:^|\s)#([A-Za-zÄÖÜäöüß][\wÄÖÜäöüß\-/]{1,30})/g)) { s.add(m[1].toLowerCase()); if (s.size >= 8) break; }
  return [...s];
}

// Sucht zu einem Verweis die passende Datei: relativ zur Datei, relativ zur Wurzel, sonst nach Dateinamen (wie Obsidian).
function aufloesen(ziel: string, von: string, alle: Set<string>, nachName: Map<string, string[]>): string | null {
  let z = ziel.split('#')[0].split('|')[0].trim().replace(/\\/g, '/');
  try { z = decodeURIComponent(z); } catch { /* so lassen */ }
  if (!z || /^[a-z]+:\/\//i.test(z)) return null;
  const mitEndung = /\.md$/i.test(z) ? z : z + '.md';
  const relativ = path.posix.normalize(path.posix.join(path.posix.dirname(von), mitEndung));
  if (alle.has(relativ)) return relativ;
  const absolut = path.posix.normalize(mitEndung.replace(/^\.?\//, ''));
  if (alle.has(absolut)) return absolut;
  const kandidaten = nachName.get(path.posix.basename(mitEndung).toLowerCase());
  if (kandidaten && kandidaten.length) {
    // Bei gleichen Namen gewinnt die Datei, deren Pfad auf den Verweis endet, sonst die kuerzeste.
    const passt = kandidaten.find((k) => k.endsWith(absolut));
    return passt || [...kandidaten].sort((a, b) => a.length - b.length)[0];
  }
  return null;
}

export function bauen(folder: string): Netz {
  const wurzel = path.resolve(folder);
  const { dateien, abgeschnitten } = sammeln(wurzel);
  const alle = new Set(dateien);
  const nachName = new Map<string, string[]>();
  for (const d of dateien) { const k = path.posix.basename(d).toLowerCase(); nachName.set(k, [...(nachName.get(k) || []), d]); }
  const knoten: Knoten[] = []; const kanten: Kante[] = []; const gesehen = new Set<string>();
  for (const d of dateien) {
    let text = '';
    try { const st = fs.statSync(path.join(wurzel, d)); if (st.size <= MAX_BYTES) text = fs.readFileSync(path.join(wurzel, d), 'utf8'); } catch { /* unlesbar */ }
    const teile = d.split('/');
    knoten.push({ id: d, titel: titelVon(text, d), gruppe: teile.length > 1 ? teile.slice(0, Math.min(2, teile.length - 1)).join('/') : '.', groesse: text.length, tags: tagsVon(text) });
    const ziele: string[] = [];
    for (const m of text.matchAll(/\[\[([^\]\n]+)\]\]/g)) ziele.push(m[1]);
    for (const m of text.matchAll(/\]\(([^)\s]+\.md(?:#[^)\s]*)?)\)/gi)) ziele.push(m[1]);
    for (const m of text.matchAll(/(?<![\w/.\\(\[])((?:[\w.\-]+\/)+[\w.\-]+\.md)(?![\w.])/g)) ziele.push(m[1]);
    // «Nr. 67» meint in dieser Oberflaeche das Vorhaben plan/vorhaben/v-67.md
    for (const m of text.matchAll(/Nr\.\s*(\d{1,4})(?!\d)/g)) if (alle.has('plan/vorhaben/v-' + m[1] + '.md')) ziele.push('plan/vorhaben/v-' + m[1] + '.md');
    for (const z of ziele) {
      const n = aufloesen(z, d, alle, nachName);
      if (!n || n === d) continue;
      const k = d + '>' + n; if (gesehen.has(k)) continue; gesehen.add(k);
      kanten.push({ von: d, nach: n });
    }
  }
  return { ordner: wurzel, knoten, kanten, abgeschnitten, vault: fs.existsSync(path.join(wurzel, '.obsidian')) };
}

// Macht den Projektordner zu einem Obsidian Tresor, indem der leere Ordner .obsidian angelegt wird.
// Obsidian legt seine Einstellungen dort selbst ab. Weitere Dateien schreibt die Weboberflaeche nicht.
export function alsTresor(folder: string): boolean {
  const ziel = path.join(path.resolve(folder), '.obsidian');
  if (!fs.existsSync(ziel)) fs.mkdirSync(ziel);
  // Obsidian schreibt laufend Fenster und Einstellungen nach .obsidian; das gehoert nicht in Git
  const gi = path.join(path.resolve(folder), '.gitignore');
  let alt = ''; try { alt = fs.readFileSync(gi, 'utf8'); } catch { /* noch keine */ }
  if (!/^\/?\.obsidian\/?\s*$/m.test(alt)) fs.writeFileSync(gi, alt + (alt && !alt.endsWith('\n') ? '\n' : '') + '.obsidian/\n');
  return true;
}
