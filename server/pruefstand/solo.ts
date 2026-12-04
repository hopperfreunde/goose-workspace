// Der Einzelgänger: ein Agent, ein Modell, keine Rollenteilung. Er spielt dieselbe Aufgabe im selben Sandkasten wie
// die Rezeptfassungen – aber mit dem Profil «Standard», also einem starken Modell, das selbst plant und umsetzt, ohne
// Planer, ohne Pakete, ohne Prüfer und ohne Zusammenführen. Das ist der Weg, den die Anwendung im Direktlauf nimmt,
// wenn ein Vorhaben klein genug ist.
//
// Wozu das Ganze: Die Aufteilung in drei Rollen kostet drei Modellaufrufe je Paket und ein Vielfaches an Tokens. Sie
// lohnt sich nur, wenn sie messbar mehr Aufgaben besteht oder dabei deutlich billiger ist als ein einzelner Agent.
// Ohne diese Vergleichszeile stand die Frage im Raum, und niemand konnte sie beantworten. Der Einzelgänger ist
// deshalb kein Kandidat: er wird nie übernommen, sondern nur gemessen und neben die Fassungen gestellt.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';
import type { Ergebnis, Variante } from './ergebnis.ts';

export const VARIANTE: Variante = {
  slug: 'solo',
  name: 'Ein Agent allein (Profil Standard)',
  herkunft: 'vergleich',
  dateien: {},
  solo: true,
};

// Die Vergleichsmessung wird gemerkt, damit ein abgebrochener Lauf sie nicht doppelt bezahlt: ein Lauf, der zehn
// Minuten vor dem Ergebnis Platz macht, würde beim Fortsetzen sonst den Einzelgänger ein zweites Mal spielen lassen.
// Gemerkt wird nur die Kennung des Laufs, zu der die Messung gehört.
const datei = () => path.join(daten(), 'solo.json');

export function gemerkt(laufId: string): Ergebnis | null {
  try {
    const x = JSON.parse(fs.readFileSync(datei(), 'utf8'));
    return x && x.lauf === laufId && x.ergebnis ? (x.ergebnis as Ergebnis) : null;
  } catch { return null; }
}

export function merke(r: Ergebnis, basis: string) {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true });
    fs.writeFileSync(datei(), JSON.stringify({ lauf: r.lauf, basis, at: new Date().toISOString(), ergebnis: r }, null, 2) + '\n', 'utf8');
  } catch { /* die Messung ist nicht lebenswichtig */ }
}

// Steht der Vergleich für diesen Rezeptstand schon? Die Frage «rechnet sich die Aufteilung» ändert sich nur, wenn sich
// das Rezept ändert. Deshalb darf der Einzelgänger auch dann einmal antreten, wenn der Hüter gerade keinen Entwurf
// liefert – aber nur einmal je Stand. Sonst liefe jede Nacht dieselbe Messung, weil ohne Gegner sonst gar nicht
// gemessen wird (server/pruefstand/gegner.ts).
export function steht(basis: string): boolean {
  try {
    const x = JSON.parse(fs.readFileSync(datei(), 'utf8'));
    return !!x && x.basis === basis && !!x.ergebnis;
  } catch { return false; }
}

// Der Satz für die Anzeige: was der Einzelgänger im selben Lauf geschafft hat, neben der jetzigen Fassung. Ohne
// diesen Vergleich sähe die Zeile aus wie ein weiterer Verlierer, dabei ist sie die eigentliche Frage.
export function vergleichText(einzeln: Ergebnis | undefined | null, ist: Ergebnis | undefined | null): string {
  if (!einzeln || !ist) return '';
  // Gezählt wird über alle Stufen, die einer der beiden gespielt hat. Sonst entsteht «6 von 5 Aufgaben»: am
  // 4. Dezember stand die jetzige Fassung mit einer Messung aus der Zeit vor der sechsten Stufe da, und die Zeile
  // verglich zwei verschiedene Leitern. Seit der Nachbesserung in fortsetzung.ts wird so eine Messung nicht mehr
  // wiederverwendet; die Anzeige soll trotzdem nie eine Zahl nennen, die es nicht gibt.
  const treffer = (r: Ergebnis) => Number(r.treffer ?? (r.aufgaben || []).filter((t) => t.ok).length);
  const a = treffer(ist), b = treffer(einzeln);
  // Ohne Stufenliste bleibt nur die Zahl der Treffer selbst – dann ist sie auch der Nenner.
  const anz = new Set([...(ist.aufgaben || []), ...(einzeln.aufgaben || [])].map((t) => t.id)).size || Math.max(a, b);
  const teil = (n: number, m: number) => n + ' von ' + m + ' Aufgaben';
  const satz = 'Ein Agent allein: ' + teil(b, anz) + ' · Aufteilung: ' + teil(a, anz);
  if (b > a) return satz + ' — der Einzelgänger besteht mehr.';
  if (b < a) return satz + ' — die Aufteilung besteht mehr.';
  const ti = Number(ist.tokens) || 0, te = Number(einzeln.tokens) || 0;
  if (ti > 0 && te > 0) {
    const f = Math.round((te / ti) * 100);
    return satz + ' — gleich gut, der Einzelgänger brauchte ' + f + ' % der Tokens der Aufteilung.';
  }
  return satz + ' — gleich gut.';
}
