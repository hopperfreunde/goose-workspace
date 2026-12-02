// Die festen Aufgaben des Prüfstands: immer dieselben, vollständig beschriebenen Arbeiten, von leicht bis sehr
// schwer. Nur so sind zwei Rezeptfassungen vergleichbar; eine wechselnde Aufgabe würde den Unterschied zwischen
// Rezept und Zufall verwischen. Aufgebaut wird jede Aufgabe als eigenes kleines Git-Repository ausserhalb des
// Projektordners, damit ein Lauf nie am echten Vorhaben rührt. Die Prüfdatei wird vor der Abnahme frisch aus diesem
// Modul geschrieben: was der Umsetzer an pruefen.mjs ändert, zählt nicht.
import fs from 'node:fs';
import path from 'node:path';
import * as korb from './korb.ts';
import { EINFACH } from './aufgaben/einfach.ts';
import { BLUBBER } from './aufgaben/blubber.ts';
import { SCHWER } from './aufgaben/schwer.ts';
import { PRUEFER } from './aufgaben/pruefer.ts';
import { SEHR_SCHWER } from './aufgaben/sehrSchwer.ts';

export type Aufgabe = {
  id: string;              // stabiler Schlüssel, auch für den Arbeitsordner
  name: string;            // Anzeigename
  kurz: string;            // was die Aufgabe misst, eine Zeile
  herkunft: string;        // welcher reale Fehlschlag hinter der Aufgabe steht
  klasse?: string;         // Fehlerklasse (server/pruefstand/diagnose.ts): was diese Stufe messbar macht
  text: string;            // die Aufgabe als Markdown, so bekommt sie der Planer
  dateien: Record<string, string>; // relative Pfade der Hüllen
  pruefdateien?: Record<string, string>; // Prüfbefehle je Paket, bei jeder Abnahme frisch geschrieben
  pruefen: string;         // die unveränderliche Prüfdatei
  beweis?: boolean;        // ob der Prüfstempel zur Datei passt: Hüllen scheitern, Lösung besteht (server/pruefstand/machbar.ts)
};

// Alle Aufgaben laufen in jedem Messlauf; «bestanden» heißt, dass eine Fassung alle besteht. Die Punkte werden
// summiert, damit ein Vorsprung bei einer Aufgabe nicht einen Fehlschlag bei einer anderen verdeckt. Die Leiter
// steigt: erst ein kleines Paket, dann der Alltag (Pfade und fehlende Dateien), dann zwei Pakete mit Rundungsfalle,
// dann ein Fehler in fertigem Code, der nur über die Beschreibung zu finden ist, zuletzt drei Pakete, bei denen erst
// verschmolzen und dann gerechnet wird. So gibt es einen Hang, an dem Selektion greifen kann – und eine Stufe, die
// nicht rechnet, sondern liest, weil genau dort die echten Läufe scheitern.
const LISTE: Aufgabe[] = [EINFACH, BLUBBER, SCHWER, PRUEFER, SEHR_SCHWER];

// Dazu kommen Aufgaben aus dem Korb: JSON-Dateien in data/pruefstand/aufgaben, die dieselben Bedingungen erfüllen.
// Sie gelten für alle Projekte und brauchen keine Codeänderung. Ein unfertiger Entwurf im Korb wird nicht gespielt.
export function aufgaben(): Aufgabe[] { return [...LISTE, ...korb.laden().aufgaben]; }

// Die eingebauten Stufen. Sie bleiben im Code und nicht in den Daten: sie sind der feste Maßstab, an dem jede
// Fassung gemessen wird, und dürfen nicht im Betrieb umgeschrieben werden. Was wächst, kommt aus dem Korb dazu.
export function feste(): Aufgabe[] { return [...LISTE]; }
export function aufgabe(id: string): Aufgabe | undefined { return aufgaben().find((a) => a.id === id); }

// Die Herkunftsregel: eine Stufe kommt nur auf die Leiter, wenn sie einen Fehlschlag vertritt, der in echter Arbeit
// vorkommt oder vorkommen kann. Ohne diesen Vermerk wäre die nächste Stufe einfach «noch fieser» – und die Auswahl
// würde Aufgaben belohnen, die mit dem Alltag nichts mehr zu tun haben. Wer eine Stufe ergänzt, muss die Herkunft
// mitschreiben; diese Prüfung hält daran fest.
export function ohneHerkunft(): string[] {
  return aufgaben().filter((a) => String(a.herkunft || '').trim().length < 40).map((a) => a.id);
}
export function kennung(): string[] { return aufgaben().map((a) => a.id); }

// Ein frisches Sandkastenkonto des Prüfstands: Aufgabe, Hüllen und ein .gitignore. Kein node_modules, keine
// Abhängigkeiten, damit jede Rezeptfassung unter denselben Bedingungen antritt.
export function ablage(ziel: string, id = 'einfach') {
  const a = aufgabe(id) || LISTE[0];
  fs.mkdirSync(ziel, { recursive: true });
  fs.writeFileSync(path.join(ziel, 'AUFGABE.md'), a.text, 'utf8');
  // Die Paketprüfungen sind kein Stoff, an dem gearbeitet wird, sondern der Maßstab: sie stehen bei der Ablage und
  // bei jeder Abnahme frisch aus diesem Modul im Ordner. Sonst könnte eine Fassung sich selbst bestanden machen,
  // indem sie den Prüfbefehl ihres Pakets abschwächt.
  for (const [rel, text] of Object.entries({ ...a.dateien, ...(a.pruefdateien || {}) })) {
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
  try {
    fs.writeFileSync(path.join(ordner, 'pruefen.mjs'), a.pruefen, 'utf8');
    for (const [rel, text] of Object.entries(a.pruefdateien || {})) fs.writeFileSync(path.join(ordner, rel), text, 'utf8');
  } catch { /* Ordner fehlt */ }
  const x = await lauf('node', ['pruefen.mjs'], ordner);
  const text = (x.out || '') + (x.err || '');
  const ok = x.code === 0 && /PRUEFUNG BESTANDEN/.test(text);
  const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  const beleg = [...zeilen].reverse().find((z) => /^FEHLER/.test(z)) || zeilen[zeilen.length - 1] || '';
  return { ok, text: text.slice(-2000), beleg: beleg.slice(0, 300) };
}
