// Versionierte Beschreibung (Fahrplan S13): je Vorhaben genau eine gültige Fassung.
// Änderungen (Nachtrag, Revision aus der Abnahme, Anpassung am Tor) landen zuerst als Vorschlag in
// plan/vorhaben/<id>/vorschlag.md. Erst «Übernehmen» macht daraus die neue Fassung; die alte wandert nach
// plan/vorhaben/<id>/f<n>.md. So wächst die Beschreibung nicht mehr durch angehängte Abschnitte.
// Neue Punkte aus dem Vorschlag werden zu Abnahmekriterien, damit der Prüfer sie auch prüft.
import fs from 'node:fs';
import path from 'node:path';
import type { Item } from './plan.ts';
import { punkteAnhaengen } from './kriterien.ts';

export type Vorschlag = { grund: string; von: 'aenderung' | 'revision' | 'tor' | 'hand'; at: string };

const ordner = (folder: string, id: string) => path.join(folder, 'plan', 'vorhaben', id);
export const docDatei = (folder: string, id: string) => path.join(folder, 'plan', 'vorhaben', id + '.md');
const vDatei = (folder: string, id: string, n: number) => path.join(ordner(folder, id), 'f' + n + '.md');
const pDatei = (folder: string, id: string) => path.join(ordner(folder, id), 'vorschlag.md');
const now = () => new Date().toISOString();

export const fassungVon = (it: { fassung?: number }) => Math.max(1, Math.round(Number(it.fassung) || 1));

// Aufzählungspunkte aus dem Text des Nutzers als künftige Kriterien; der Rest bleibt Begründung.
export function punkteAus(text: unknown): string[] {
  const ls = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  return ls.map((l) => (l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/) || [])[1] || '')
    .map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10);
}

// Neue Fassung aus der alten bauen: verlangte Punkte kommen in den Abschnitt Abnahmekriterien,
// alte Beschreibung bleibt sonst unangetastet. Ohne Punkte bleibt der Text, wie er ist.
export function einarbeiten(alt: unknown, text: unknown): { neu: string; punkte: number } {
  const alte = String(alt ?? '');
  const punkte = punkteAus(text);
  if (!punkte.length) return { neu: alte, punkte: 0 };
  return { neu: punkteAnhaengen(alte, punkte), punkte: punkte.length };
}

// Vorschlag ablegen: Text in eine eigene Datei, im Vorhaben nur Art, Grund und Zeitpunkt.
export function vorschlagMerken(folder: string, it: Item, neu: string, o: { grund: string; von: Vorschlag['von'] }) {
  fs.mkdirSync(ordner(folder, it.id), { recursive: true });
  fs.writeFileSync(pDatei(folder, it.id), neu, 'utf8');
  it.vorschlag = { grund: String(o.grund ?? '').replace(/\s+/g, ' ').trim().slice(0, 600), von: o.von, at: now() };
}

export function vorschlagText(folder: string, id: string): string | null {
  try { return fs.readFileSync(pDatei(folder, id), 'utf8'); } catch { return null; }
}
export function vorschlagWeg(folder: string, it: Item) {
  it.vorschlag = null; it.geaendert = now();
  try { fs.rmSync(pDatei(folder, it.id), { force: true }); } catch { /* schon weg */ }
}

// Die gültige Fassung ins Verzeichnis legen, bevor sie ersetzt wird. Liefert die Nummer, oder 0 bei leerem Text.
export function archivieren(folder: string, it: Item): number {
  const d = docDatei(folder, it.id);
  let alt = ''; try { alt = fs.readFileSync(d, 'utf8'); } catch { return 0; }
  if (!alt.trim()) return 0;
  const n = fassungVon(it);
  fs.mkdirSync(ordner(folder, it.id), { recursive: true });
  fs.writeFileSync(vDatei(folder, it.id, n), alt, 'utf8');
  aufraeumen(folder, it.id);
  return n;
}

// Nur die letzten zehn Fassungen behalten; ältere löschen, damit der Ordner nicht unbegrenzt wächst.
function aufraeumen(folder: string, id: string, max = 10) {
  let dateien: string[] = [];
  try { dateien = fs.readdirSync(ordner(folder, id)); } catch { return; }
  const da = dateien.map((f) => ({ f, n: Number((f.match(/^f(\d+)\.md$/) || [])[1]) || 0 })).filter((x) => x.n).sort((a, b) => a.n - b.n);
  for (const x of da.slice(0, Math.max(0, da.length - max))) { try { fs.rmSync(path.join(ordner(folder, id), x.f), { force: true }); } catch { /* */ } }
}

// Vorschlag übernehmen: alte Fassung sichern, Vorschlag wird die gültige Beschreibung, Fassung steigt um eins.
export function uebernehmen(folder: string, it: Item): { fassung: number; alt: number } {
  const neu = vorschlagText(folder, it.id);
  if (neu === null) throw new Error('Für dieses Vorhaben liegt kein Vorschlag vor');
  const alt = archivieren(folder, it);
  fs.mkdirSync(path.dirname(docDatei(folder, it.id)), { recursive: true });
  fs.writeFileSync(docDatei(folder, it.id), neu, 'utf8');
  it.fassung = fassungVon(it) + 1; it.vorschlag = null; it.geaendert = now();
  try { fs.rmSync(pDatei(folder, it.id), { force: true }); } catch { /* */ }
  return { fassung: it.fassung, alt };
}

export type FassungZeile = { n: number; at: string };

// Verlauf der früheren Fassungen, neueste zuerst.
export function verlauf(folder: string, id: string): FassungZeile[] {
  let dateien: string[] = [];
  try { dateien = fs.readdirSync(ordner(folder, id)); } catch { return []; }
  return dateien.map((f) => ({ f, n: Number((f.match(/^f(\d+)\.md$/) || [])[1]) || 0 })).filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
    .map((x) => { let at = ''; try { at = fs.statSync(path.join(ordner(folder, id), x.f)).mtime.toISOString(); } catch { /* */ } return { n: x.n, at }; });
}

export function fassungText(folder: string, id: string, n: unknown): string | null {
  const nr = Math.round(Number(n) || 0); if (nr < 1) return null;
  try { return fs.readFileSync(vDatei(folder, id, nr), 'utf8'); } catch { return null; }
}
