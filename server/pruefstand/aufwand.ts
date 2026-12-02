// Die Aufwandsgrenze als zweite Bedingung. Das Urteil des Prüfstands fragt bisher nur, wie oft eine Fassung besteht:
// eine Fassung, die eine Aufgabe häufiger besteht, aber dafür dreimal so viele Tokens und dreimal so viel Zeit braucht,
// wäre trotzdem übernommen worden – im Alltag ist das kein Fortschritt, sondern eine Rechnung, die niemand bezahlt.
// Deshalb bekommt jeder Lauf zwei Aufwandsmaße, Tokens und Dauer. Übernommen wird nur, wer höchstens um ein Drittel
// teurer ist. Es ist ein Vetorecht, keine Punktewertung: solange der Preis im Rahmen bleibt, entscheidet allein die
// Trefferquote, und wer gar nicht besser besteht, gewinnt auch mit weniger Aufwand nichts.
import type { Ergebnis } from './lauf.ts';

export type Aufwand = { tokens?: number; dauer?: number };

const tok = (a: Aufwand) => Math.max(0, Number(a.tokens) || 0);
const zeit = (a: Aufwand) => Math.max(0, Number(a.dauer) || 0);

// Wie viel teurer der Kandidat ist, als Faktor. Jedes Maß zählt gleich; fehlt eines (kein LiteLLM-Protokoll), zählt
// nur das andere. Ohne jedes Maß gibt es kein Veto – dann bleibt es bei der Trefferquote.
export function faktor(ist: Aufwand, kand: Aufwand): number | null {
  const teile: number[] = [];
  const it = tok(ist), kt = tok(kand);
  if (it > 0 && kt > 0) teile.push(kt / it);
  const iz = zeit(ist), kz = zeit(kand);
  if (iz > 0 && kz > 0) teile.push(kz / iz);
  if (!teile.length) return null;
  return teile.reduce((s, x) => s + x, 0) / teile.length;
}

export const GRENZE = 1.35;

export type Veto = { veto: boolean; grund: string; faktor?: number };

// Das Veto. Der Text nennt beide Maße, damit in der Anzeige steht, warum eine schnellere Übernahme ausbleibt.
export function pruefe(ist: Aufwand, kand: Aufwand, grenze = GRENZE): Veto {
  const f = faktor(ist, kand);
  if (f == null) return { veto: false, grund: 'kein Aufwandsmaß vorhanden' };
  if (f <= grenze) return { veto: false, grund: '', faktor: f };
  const zahl = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
  return {
    veto: true,
    faktor: f,
    grund: 'kostet das ' + zahl(f) + '-Fache an Tokens und Zeit je Durchgang (erlaubt bis zum ' + zahl(grenze) + '-Fachen)',
  };
}

// Die Maße eines gemessenen Laufs, damit die Anzeige sie neben den Punkten zeigen kann.
export function aus(r: Ergebnis): Aufwand { return { tokens: Number(r.tokens) || 0, dauer: Number(r.dauer) || 0 }; }

// Die zweite Richtung derselben Grenze: gleich gut, aber deutlich billiger. Bisher konnte der Aufwand nur ein Veto
// aussprechen; eine Fassung, die genauso oft besteht und ein Viertel weniger verbraucht, wäre nie übernommen worden,
// weil die Trefferquote gleich blieb. Dabei ist genau das im Alltag Fortschritt: dieselbe Arbeit für weniger Geld.
// «Deutlich» heißt mindestens ein Fünftel weniger; ein paar Prozent sind Messtoleranz.
export const SPARSAM = 0.8;

export function sparsamer(ist: Aufwand, kand: Aufwand, grenze = SPARSAM): { sparsam: boolean; faktor: number | null; grund: string } {
  const f = faktor(ist, kand);
  if (f == null) return { sparsam: false, faktor: null, grund: 'kein Aufwandsmaß vorhanden' };
  if (f > grenze) return { sparsam: false, faktor: f, grund: '' };
  const zahl = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
  return {
    sparsam: true, faktor: f,
    grund: 'verbraucht nur das ' + zahl(f) + '-Fache an Tokens und Zeit je Durchgang (gleiche Trefferlage)',
  };
}
