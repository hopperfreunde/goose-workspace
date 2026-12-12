// Gleich zu gleich messen (Meta-Harness, Aufgabe 3).
// Warum: Eine Erfolgsquote ist nur deutbar, wenn vorher und nachher dieselben Modelle geantwortet haben. Wechselt das
// Modell einer Rolle, misst man nicht mehr das Rezept, sondern das Modell – eine gute Fassung sähe schlechter aus und
// würde zurückgenommen, obwohl sie nichts dafür kann. Deshalb trägt jede Messzeile ihren Modellstand, und gerechnet
// wird nur innerhalb desselben Standes. Alte Zeilen ohne die Angabe gelten als «unbekannt», bleiben gültig und werden
// nur unter ihresgleichen verglichen, nie mit einer bekannten Modellbesetzung; Zeilen mit «gewertet: false»
// (Infrastrukturfehler) erscheinen in keiner Quote.
// Reine Rechnung, keine Datei und kein Modellaufruf.
import type { Fehlerklasse } from './laeufer/gates/fehlerklasse.ts';
import { nurGleicherModellstand } from './laeufer/gates/modellstand.ts';

export const UNBEKANNT = 'unbekannt';

export type Messzeile = {
  at: string;
  erfolg: boolean;
  modellstand?: string;      // <rolle>:<modell1>+<modell2>; fehlt bei Zeilen aus der Zeit vor Aufgabe 3
  fehlerklasse?: Fehlerklasse;
  gewertet?: boolean;        // false heißt: kein Messwert, zum Beispiel ein Infrastrukturfehler
};

// Der Stand einer Zeile. Ohne Angabe «unbekannt» – daran erkennt der Vergleich, dass er nichts vergleichen darf.
export function stand(z: { modellstand?: string } | null | undefined): string {
  const s = z?.modellstand;
  return s && String(s).trim() ? String(s).trim() : UNBEKANNT;
}

// Alte Zeilen kennen das Feld nicht und zählen; nur ein ausdrückliches false nimmt eine Zeile aus der Rechnung.
export function wirdGewertet(z: { gewertet?: boolean } | null | undefined): boolean {
  return z?.gewertet !== false;
}

export type Quote = { versuche: number; erfolge: number; quote: number };

export function quote<T extends Messzeile>(es: T[]): Quote {
  const g = (es || []).filter(wirdGewertet);
  const erfolge = g.filter((e) => e.erfolg).length;
  return { versuche: g.length, erfolge, quote: g.length ? Math.round((erfolge / g.length) * 100) / 100 : 0 };
}

// Der Stand, unter dem gerade gemessen wird: der häufigste unter den betrachteten Zeilen. Ein einmaliger Ausrutscher
// auf ein Ausweichmodell verschiebt die Bezugsgröße damit nicht, ein dauerhafter Wechsel schon.
export function hauptstand<T extends Messzeile>(es: T[]): string {
  const z = new Map<string, number>();
  for (const e of es || []) if (wirdGewertet(e)) z.set(stand(e), (z.get(stand(e)) || 0) + 1);
  const beste = [...z.entries()].sort((a, b) => b[1] - a[1])[0];
  return beste ? beste[0] : UNBEKANNT;
}

export type Vergleich<T> = Quote & { referenz: string; vor: T[]; nach: T[]; neu: boolean };

// «Vorher gegen nachher» unter gleichem Modellstand. «neu» heißt: für diesen Stand gibt es noch keine Zeile vor der
// Änderung – dann ist ein Vergleich nicht möglich, und der Hüter sagt das, statt einen Rückfall zu behaupten.
//
// Eine Ausnahme gilt für Zeilen aus der Zeit vor Aufgabe 3, denen der Stand ganz fehlt. Solche Zeilen werden nie mit
// einer bekannten Modellbesetzung verglichen – aber untereinander schon: dort ist die Lage auf beiden Seiten dieselbe
// Unbekannte, und ein alter Bestand soll nicht dadurch unbrauchbar werden, dass er die neue Angabe nicht hat.
export function vorNach<T extends Messzeile>(es: T[], at: string, referenz?: string): Vergleich<T> {
  const gewertet = (es || []).filter(wirdGewertet);
  const nachAlle = gewertet.filter((e) => String(e.at) >= at);
  const vorAlle = gewertet.filter((e) => String(e.at) < at);
  const ref = referenz && String(referenz).trim() ? String(referenz).trim() : hauptstand(nachAlle.length ? nachAlle : gewertet);
  if (ref === UNBEKANNT) {
    const ohne = (x: T[]) => x.filter((e) => stand(e) === UNBEKANNT);
    return { referenz: ref, vor: ohne(vorAlle), nach: ohne(nachAlle), neu: false, ...quote(ohne(nachAlle)) };
  }
  const nach = nurGleicherModellstand(nachAlle, ref);
  const vor = nurGleicherModellstand(vorAlle, ref);
  return { referenz: ref, vor, nach, neu: vor.length === 0, ...quote(nach) };
}

// Der Belegkasten für den Hüter: nur Fehlschläge, die das Modell zu verantworten hat. Infrastrukturfehler bleiben
// draußen – sie sagen nichts über das Rezept. Unklare erscheinen mit Kennzeichen «unklar», damit der Hüter sie von
// einer belastbaren Lehre unterscheiden kann. Ältere Zeilen ohne Fehlerklasse bleiben stehen: sie sind die einzigen
// Zeugnisse, die es gibt, und werden wie ein Modellfehler behandelt.
export type Belegzeile = { erfolg?: boolean; ok?: boolean; fehlerklasse?: Fehlerklasse; gewertet?: boolean };

export function belegkasten<T extends Belegzeile>(es: T[]): { zeile: T; unklar: boolean }[] {
  return (es || [])
    .filter((e) => !(e.erfolg ?? e.ok ?? false) && wirdGewertet(e) && e.fehlerklasse !== 'INFRA')
    .map((e) => ({ zeile: e, unklar: e.fehlerklasse === 'UNKLAR' }));
}
