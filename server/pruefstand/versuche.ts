// Das Gedächtnis der Versuche. Der Hüter hat in einer Nacht mehrfach dieselbe Richtung eingeschlagen – Anweisung
// straffen, Antwortblock betonen, Rundung erwähnen – und jede Fassung ist auf dieselbe Weise gescheitert, weil er den
// eigenen Fehlversuch nicht kannte. Hier liegt jede gemessene Variante mit ihrem Stempel, ihrem Ausgang und ihrer
// Fehlerklasse. Beim nächsten Entwurf liest der Hüter daraus, was schon versucht wurde, und eine wortgleiche
// Wiederholung wird gar nicht erst gemessen: ein Lauf kostet Stunden, ein Vergleich von Text kostet nichts.
// Reine Dateiarbeit; ein kaputter Eintrag fällt weg und hält nie einen Lauf an.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';
import * as messung from '../messung.ts';

export type Versuch = {
  at: string;
  key: string;            // die gemessene Rezeptdatei
  name: string;           // Name des Entwurfs
  grund: string;          // die Ursache, die der Hüter behauptet hat
  stempel: string;        // Kurzform der geänderten Texte, erkennt eine wortgleiche Wiederholung
  dateien: string[];      // welche Rezeptdateien geändert wurden
  ok: boolean;
  treffer: number;        // bestandene Aufgaben je Durchgang
  punkte: number;
  klasse?: string;        // Fehlerklasse aus der Diagnose
  aufgaben?: { id: string; ok: boolean }[];
  // Gleich zu gleich messen (Aufgabe 3): Stand der Modelle, Einordnung des Fehlschlags und ob er als Messwert zählt.
  // Alle drei Felder sind freiwillig, damit alte Zeilen gültig bleiben.
  modellstand?: string;
  fehlerklasse?: 'INFRA' | 'MODELL' | 'UNKLAR';
  gewertet?: boolean;
};

// Eine gelesene Zeile mit den Feldern, die erst Aufgabe 3 einführt: alt heißt «unbekannt» und «gewertet». Damit
// müssen weder alte Dateien noch alte Aufrufer angepasst werden, und der Vergleich kann trotzdem erkennen, dass er
// eine solche Zeile nicht mit einer anderen vergleichen darf.
function mitStand(v: Versuch): Versuch { return { ...v, modellstand: messung.stand(v), gewertet: messung.wirdGewertet(v) }; }

const datei = () => path.join(daten(), 'versuche.jsonl');
const GRENZE = 120;

// Der Stempel über Dateinamen und vollen Text: gleiche Änderung, gleicher Stempel, unabhängig von Reihenfolge
// der Schlüssel und von Zeilenenden.
export function stempel(dateien: Record<string, string>): string {
  // Rezeptdateien werden je nach Stelle mit und ohne Endung geführt; für den Vergleich zählt der Name ohne Endung.
  const teile = Object.entries(dateien || {}).map(([k, t]) => k.replace(/\.ya?ml$/i, '') + '\u0000' + String(t).replace(/\r\n/g, '\n'));
  teile.sort();
  return crypto.createHash('sha256').update(teile.join('\u0001')).digest('hex').slice(0, 12);
}

export function merke(v: Versuch): void {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true });
    fs.appendFileSync(datei(), JSON.stringify(v) + '\n', 'utf8');
    // Die Datei bleibt klein: nur die letzten Versuche zählen für den nächsten Entwurf.
    const roh = fs.readFileSync(datei(), 'utf8').split(/\r?\n/).filter(Boolean);
    if (roh.length > GRENZE * 2) fs.writeFileSync(datei(), roh.slice(-GRENZE).join('\n') + '\n', 'utf8');
  } catch { /* ohne Gedächtnis wird wieder gemessen */ }
}

export function lies(hoechstens = GRENZE): Versuch[] {
  let roh = ''; try { roh = fs.readFileSync(datei(), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens)
    .map((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' && typeof v.stempel === 'string' ? mitStand(v as Versuch) : null; } catch { return null; } })
    .filter(Boolean) as Versuch[];
}

// Eine Änderung, die schon einmal gescheitert ist. Nur der gleiche Stempel zählt: eine ähnliche, aber veränderte
// Anweisung ist ein neuer Versuch und wird gemessen. So wird wiederholt, was wörtlich wiederholt wird.
export function schonVersucht(dateien: Record<string, string>, hoechstens = GRENZE): Versuch | null {
  const s = stempel(dateien);
  for (const v of lies(hoechstens).reverse()) if (v.stempel === s && !v.ok) return v;
  return null;
}

const wann = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
};
const dateien = (v: Versuch) => (v.dateien || []).map((k) => k.replace(/^subrecipes\//, '')).join(', ');

// Für den Hüter: was in dieser Richtung schon versucht wurde, neueste zuerst. Mit Fehlerklasse und Ausgang, damit er
// eine andere Stelle probiert statt denselben Gedanken neu zu formulieren.
export function hinweis(key: string, hoechstens = 6): string {
  const passend = lies().filter((v) => (v.dateien || []).some((d) => d === key || d === key.replace(/\.ya?ml$/i, '')))
    // Der Belegkasten: Infrastrukturfehler bleiben draußen, weil sie nichts über das Rezept sagen. Unklare bleiben
    // stehen, aber mit Kennzeichen – eine Lehre lässt sich daraus nicht ziehen, eine Wiederholung schon.
    .filter((v) => messung.belegkasten([v]).length > 0 || v.ok);
  return passend.slice(-hoechstens).reverse()
    .map((v) => '- ' + wann(v.at) + ' «' + v.name + '» auf ' + dateien(v) + ' · ' + (v.ok ? 'bestanden' : 'gescheitert')
      + (v.fehlerklasse === 'UNKLAR' ? ' (unklar)' : '') + (v.klasse ? ' (' + v.klasse + ')' : '') + (v.grund ? ': ' + v.grund : ''))
    .join('\n');
}

// Wie oft welche Fehlerklasse schon angegangen wurde und wie oft es half. Das ist die kurze Bilanz, die der Hüter
// braucht, um nicht dieselbe Klasse immer wieder mit derselben Art Änderung zu bearbeiten.
export function bilanz(hoechstens = GRENZE): { klasse: string; versuche: number; erfolge: number }[] {
  const map = new Map<string, { versuche: number; erfolge: number }>();
  for (const v of lies(hoechstens)) {
    const k = String(v.klasse || 'ohne Klasse');
    const z = map.get(k) || { versuche: 0, erfolge: 0 };
    z.versuche++; if (v.ok) z.erfolge++; map.set(k, z);
  }
  return [...map.entries()].map(([klasse, z]) => ({ klasse, ...z })).sort((a, b) => b.versuche - a.versuche);
}
