// Die festen Aufgaben des Prüfstands: immer dieselben, vollständig beschriebenen Arbeiten – eine leichte und eine
// schwere. Nur so sind zwei Rezeptfassungen vergleichbar; eine wechselnde Aufgabe würde den Unterschied zwischen
// Rezept und Zufall verwischen. Aufgebaut wird jede Aufgabe als eigenes kleines Git-Repository ausserhalb des
// Projektordners, damit ein Lauf nie am echten Vorhaben rührt. Die Prüfdatei wird vor der Abnahme frisch aus diesem
// Modul geschrieben: was der Umsetzer an pruefen.mjs ändert, zählt nicht.
import fs from 'node:fs';
import path from 'node:path';
import { EINFACH } from './aufgaben/einfach.ts';
import { SCHWER } from './aufgaben/schwer.ts';

export type Aufgabe = {
  id: string;              // stabiler Schlüssel, auch für den Arbeitsordner
  name: string;            // Anzeigename
  kurz: string;            // was die Aufgabe misst, eine Zeile
  text: string;            // die Aufgabe als Markdown, so bekommt sie der Planer
  dateien: Record<string, string>; // relative Pfade der Hüllen
  pruefen: string;         // die unveränderliche Prüfdatei
};

// Leicht zuerst, dann schwer: Beide Aufgaben laufen in jedem Messlauf, eine Fassung besteht nur, wenn sie beide besteht.
const LISTE: Aufgabe[] = [EINFACH, SCHWER];

export function aufgaben(): Aufgabe[] { return LISTE; }
export function aufgabe(id: string): Aufgabe | undefined { return LISTE.find((a) => a.id === id); }
export function kennung(): string[] { return LISTE.map((a) => a.id); }

// Ein frisches Sandkastenkonto des Prüfstands: Aufgabe, Hüllen und ein .gitignore. Kein node_modules, keine
// Abhängigkeiten, damit jede Rezeptfassung unter denselben Bedingungen antritt.
export function ablage(ziel: string, id = 'einfach') {
  const a = aufgabe(id) || LISTE[0];
  fs.mkdirSync(ziel, { recursive: true });
  fs.writeFileSync(path.join(ziel, 'AUFGABE.md'), a.text, 'utf8');
  for (const [rel, text] of Object.entries(a.dateien)) {
    const datei = path.join(ziel, rel);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, text, 'utf8');
  }
  fs.writeFileSync(path.join(ziel, 'pruefen.mjs'), a.pruefen, 'utf8');
  fs.writeFileSync(path.join(ziel, '.gitignore'), 'node_modules/\n', 'utf8');
}

// Die unveränderte Prüfdatei in einen Arbeitsordner legen und laufen lassen. Gibt zurück, ob sie bestanden hat,
// die Ausgabe und die belastbarste Fehlerzeile für den Belegkasten.
export async function abnehmen(ordner: string, lauf: (cmd: string, args: string[], cwd: string) => Promise<{ code: number; out: string; err: string }>, id = 'einfach') {
  const a = aufgabe(id) || LISTE[0];
  try { fs.writeFileSync(path.join(ordner, 'pruefen.mjs'), a.pruefen, 'utf8'); } catch { /* Ordner fehlt */ }
  const x = await lauf('node', ['pruefen.mjs'], ordner);
  const text = (x.out || '') + (x.err || '');
  const ok = x.code === 0 && /PRUEFUNG BESTANDEN/.test(text);
  const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  const beleg = [...zeilen].reverse().find((z) => /^FEHLER/.test(z)) || zeilen[zeilen.length - 1] || '';
  return { ok, text: text.slice(-2000), beleg: beleg.slice(0, 300) };
}
