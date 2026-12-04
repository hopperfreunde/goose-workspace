// Die Aufwandsgrenze als zweite Bedingung. Das Urteil des Prüfstands fragt bisher nur, wie oft eine Fassung besteht:
// eine Fassung, die eine Aufgabe häufiger besteht, aber dafür dreimal so viele Tokens und dreimal so viel Zeit braucht,
// wäre trotzdem übernommen worden – im Alltag ist das kein Fortschritt, sondern eine Rechnung, die niemand bezahlt.
// Deshalb bekommt jeder Lauf zwei Aufwandsmaße, Tokens und Dauer. Übernommen wird nur, wer höchstens um ein Drittel
// teurer ist. Es ist ein Vetorecht, keine Punktewertung: solange der Preis im Rahmen bleibt, entscheidet allein die
// Trefferquote, und wer gar nicht besser besteht, gewinnt auch mit weniger Aufwand nichts.
//
// Das dritte Maß sind die Versuche: wie oft der Umsetzer nachbessern musste. Zwei Fassungen, die am Ende dasselbe
// abliefern, sind nicht gleich gut, wenn die eine alles im ersten Anlauf schafft und die andere dreimal nachlegt –
// jede Schleife kostet Zeit, Tokens und Nerven. Es zählt deshalb als eigenes Maß neben Tokens und Zeit, und mehr
// Versuche können eine Übernahme verhindern, auch wenn der Zettel am Ende billiger aussieht.
import type { Ergebnis } from './lauf.ts';

// «zeilen» ist der Umfang der Umsetzung, also die geänderten Codezeilen (server/pruefstand/umfang.ts). Er steht
// neben Tokens, Zeit und Versuchen, hat aber als einziges Maß kein Rauschen: dieselbe Umsetzung ändert beim zweiten
// Mal dieselbe Zahl von Zeilen. Deshalb darf er allein eine Übernahme tragen, während Tokens und Zeit das nur als
// klarer Vorsprung dürfen.
export type Aufwand = { tokens?: number; dauer?: number; versuche?: number; zeilen?: number };

const tok = (a: Aufwand) => Math.max(0, Number(a.tokens) || 0);
const zeit = (a: Aufwand) => Math.max(0, Number(a.dauer) || 0);
const vers = (a: Aufwand) => Math.max(0, Number(a.versuche) || 0);
const zeil = (a: Aufwand) => Math.max(0, Number(a.zeilen) || 0);

// Wie viel teurer der Kandidat ist, als Faktor, je Maß. Fehlt ein Maß auf einer Seite, zählt es nicht – ohne
// LiteLLM-Protokoll gibt es keine Tokens, und ein fehlender Wert ist keine Null.
export function faktoren(ist: Aufwand, kand: Aufwand): { tokens?: number; dauer?: number; versuche?: number } {
  const je = (a: number, b: number) => (a > 0 && b > 0 ? b / a : undefined);
  return { tokens: je(tok(ist), tok(kand)), dauer: je(zeit(ist), zeit(kand)), versuche: je(vers(ist), vers(kand)) };
}

// Der gemeinsame Faktor: jedes vorhandene Maß zählt gleich. Ohne jedes Maß gibt es kein Urteil (null).
export function faktor(ist: Aufwand, kand: Aufwand): number | null {
  const f = faktoren(ist, kand);
  const teile = [f.tokens, f.dauer, f.versuche].filter((x): x is number => x != null && Number.isFinite(x));
  if (!teile.length) return null;
  return teile.reduce((s, x) => s + x, 0) / teile.length;
}

// Wie viel mehr oder weniger Code ein Kandidat ändert, als Faktor. Ohne Zahl auf einer Seite gibt es keinen
// Vergleich – wie bei den übrigen Maßen ist ein fehlender Wert keine Null.
export function zeilenFaktor(ist: Aufwand, kand: Aufwand): number | undefined {
  const a = zeil(ist), b = zeil(kand);
  return a > 0 && b > 0 ? b / a : undefined;
}

export const GRENZE = 1.35;

export type Veto = { veto: boolean; grund: string; faktor?: number };

// Das Veto. Es greift, wenn ein einzelnes Maß die Grenze überschreitet – nicht erst der Durchschnitt: eine Fassung,
// die doppelt so viele Nachbesserungen braucht, ist nicht dadurch billiger, dass ihre Tokens gleich bleiben. Der Text
// nennt das Maß, damit in der Anzeige steht, warum eine Übernahme ausbleibt.
export function pruefe(ist: Aufwand, kand: Aufwand, grenze = GRENZE): Veto {
  const f = faktoren(ist, kand);
  const zahl = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
  const namen: [keyof typeof f, string][] = [['tokens', 'Tokens'], ['dauer', 'Zeit'], ['versuche', 'Versuche']];
  const ueber = namen.map(([k, n]) => ({ n, x: f[k] })).filter((o) => o.x != null && Number.isFinite(o.x) && (o.x as number) > grenze);
  const durch = faktor(ist, kand);
  if (!ueber.length) return { veto: false, grund: '', ...(durch != null ? { faktor: durch } : {}) };
  const schlimm = ueber.sort((a, b) => (b.x as number) - (a.x as number))[0];
  return {
    veto: true,
    ...(durch != null ? { faktor: durch } : {}),
    grund: 'kostet das ' + zahl(schlimm.x as number) + '-Fache an ' + schlimm.n + ' je Durchgang (erlaubt bis zum ' + zahl(grenze) + '-Fachen)',
  };
}

// Die Maße eines gemessenen Laufs, damit die Anzeige sie neben den Punkten zeigen kann.
export function aus(r: Ergebnis): Aufwand {
  return {
    tokens: Number(r.tokens) || 0, dauer: Number(r.dauer) || 0, versuche: Number(r.versuche) || 0,
    ...(r.umfang != null ? { zeilen: Number(r.umfang) || 0 } : {}),
  };
}

// Die zweite Richtung derselben Grenze: gleich gut, aber deutlich billiger. Bisher konnte der Aufwand nur ein Veto
// aussprechen; eine Fassung, die genauso oft besteht und ein Viertel weniger verbraucht, wäre nie übernommen worden,
// weil die Trefferquote gleich blieb. Dabei ist genau das im Alltag Fortschritt: dieselbe Arbeit für weniger Geld.
// «Deutlich» heißt mindestens ein Fünftel weniger; ein paar Prozent sind Messtoleranz.
export const SPARSAM = 0.8;
// Mehr Nachbesserungsschleifen sind kein Fortschritt, auch wenn am Ende weniger Tokens auf dem Zettel stehen: der
// Umsetzer hat öfter danebengegriffen. Ein Zehntel Spielraum bleibt, weil ein einzelner zusätzlicher Versuch bei
// sechs Stufen schon im Rauschen liegt. Dieselbe Grenze wie in der Mehrlaufmessung (server/pruefstand/streuung.ts).
export const MEHR_VERSUCHE = 1.1;

export function sparsamer(ist: Aufwand, kand: Aufwand, grenze = SPARSAM): { sparsam: boolean; faktor: number | null; zeilen?: number; grund: string } {
  const f = faktoren(ist, kand);
  const zahl = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
  const preis = [f.tokens, f.dauer].filter((x): x is number => x != null && Number.isFinite(x));
  const preisF = preis.length ? preis.reduce((s2, x) => s2 + x, 0) / preis.length : null;
  const versF = f.versuche != null && Number.isFinite(f.versuche) ? f.versuche : null;
  const zF = zeilenFaktor(ist, kand);
  const hatZeilen = zF != null && Number.isFinite(zF);
  if (preisF == null && versF == null && !hatZeilen) return { sparsam: false, faktor: null, grund: 'kein Aufwandsmaß vorhanden' };
  // Mehr Schleifen sind kein Fortschritt, auch wenn am Ende weniger Tokens auf dem Zettel stehen: der Umsetzer hat
  // öfter danebengegriffen. Diese Sperre gilt in beide Richtungen, sie lässt sich nicht mit Tokens aufwiegen.
  if (versF != null && versF > MEHR_VERSUCHE) {
    return { sparsam: false, faktor: preisF, grund: 'braucht das ' + zahl(versF) + '-Fache an Versuchen' };
  }
  // Der dritte Weg: deutlich weniger Code für dieselbe Arbeit. Er ist der belastbarste von allen, weil die Zahl der
  // geänderten Zeilen nicht schwankt wie Tokens und Zeit – wer 60 statt 120 Zeilen anfasst und dieselbe Prüfung
  // besteht, hat sauberer gearbeitet, und das zeigt sich in jedem Durchgang gleich.
  if (hatZeilen && (zF as number) <= grenze) {
    return { sparsam: true, faktor: preisF, zeilen: zF as number, grund: 'ändert nur das ' + zahl(zF as number) + '-Fache an Codezeilen für dieselbe Arbeit' };
  }
  // Zwei Wege zum selben Ziel: deutlich billiger bei gleicher Trefferlage, oder derselbe Preis mit deutlich weniger
  // Nachbesserungen. Der zweite Weg ist der erste Anlauf: dieselbe Arbeit, ohne dass der Umsetzer zweimal nachlegt.
  if (preisF != null && preisF <= grenze) {
    return {
      sparsam: true, faktor: preisF,
      grund: 'verbraucht nur das ' + zahl(preisF) + '-Fache an Tokens und Zeit je Durchgang (gleiche Trefferlage)'
        + (versF != null ? ', bei ' + zahl(versF) + '-Fachem an Versuchen' : ''),
    };
  }
  if (versF != null && versF <= grenze && (preisF == null || preisF <= 1)) {
    return {
      sparsam: true, faktor: preisF,
      grund: 'braucht bei gleichem Preis nur das ' + zahl(versF) + '-Fache an Versuchen – öfter im ersten Anlauf',
    };
  }
  return { sparsam: false, faktor: preisF, grund: '' };
}
