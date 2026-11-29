// Die letzte eigene Nachricht im Arbeitsverlauf (nur Anzeige über dem Eingabefeld): Worum es geht, ist
// zweierlei. Erstens: erkennt die Nachricht einen ausdrücklichen Verweis auf ein Vorhaben («Ich beziehe mich
// auf Nummer 6»)? Dann wird sie an dieses Vorhaben geheftet, nicht an das gerade laufende. Zweitens: wie
// wurde die Nachricht verarbeitet (aufgenommen, als Notiz geheftet, als Antwort übernommen)? Der Verlauf
// selbst bleibt unangetastet; diese Angaben stehen nur im Laufzeitzustand des Chats.
import type { Item, Plan } from '../plan.ts';

// Deutsche Zahlwörter bis zwanzig, damit auch «Nummer sechs» greift (diktiert oder getippt).
const WORT: Record<string, number> = {
  eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10,
  elf: 11, zwölf: 12, zwoelf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, fuenfzehn: 15, sechzehn: 16,
  siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20
};

// «Nummer 6», «Nr. 6», «Nr.6», «Vorhaben 6», «Nummer sechs» → 6. Nur im Anfang der Nachricht suchen:
// dort steht die Zuordnung, ein spätes Zitat weiter unten soll sie nicht umwerfen.
export function verweisNummer(text: string): number | null {
  const t = String(text || '').slice(0, 240);
  const m = /(?:^|[^a-zäöüß0-9])(?:nummer|nr\.?|vorhaben)\.?\s*(\d{1,4}|[a-zäöüß]{3,10})\b/i.exec(t);
  if (!m) return null;
  const w = m[1].toLowerCase();
  if (/^\d+$/.test(w)) { const n = Number(w); return n > 0 && n < 10000 ? n : null; }
  return WORT[w] || null;
}

// Das gemeinte Vorhaben. Sammelköpfe (gruppen) zählen nicht: sie lassen sich nicht bearbeiten.
export function itemZu(pl: Plan | null, nr: number | null): Item | null {
  const it = pl && nr ? pl.items.find((x) => x.id === 'v-' + nr) : null;
  return it && !it.gruppe ? it : null;
}

// Die Überschrift, wie sie auch im Verlauf steht: «Nr. 6 · Titel».
export const titelVon = (it: Item) => 'Nr. ' + it.id.slice(2) + ' · ' + it.titel;

// Kurz und ohne Zeilenumbrüche, damit der Hinweis in eine Zeile passt.
export const einzeilig = (t: string, max = 160) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
