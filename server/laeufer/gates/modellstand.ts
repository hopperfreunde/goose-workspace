// Modellstand (Meta-Harness, Aufgabe 2).
// Warum: Eine Erfolgsquote ohne Angabe der beteiligten Modelle ist nicht deutbar. Ändert sich das Modell einer
// Rolle, misst man nicht mehr das Rezept, sondern das Modell. Der Modellstand hält deshalb fest, welche Modelle
// in einem Versuch tatsächlich geantwortet haben; verglichen werden nur Versuche mit gleichem Stand.
//
// Form: <rolle>:<modell1>+<modell2>... – alphabetisch sortiert und ohne Doppelungen, damit dieselbe Lage immer
// dieselbe Zeichenkette ergibt (Reihenfolge der Aufrufe soll keine Rolle spielen). Fehlt eine Angabe, gilt
// «unbekannt»; solche Versuche werden mit nichts verglichen.

const UNBEKANNT = 'unbekannt';

export function modellstand(rolle: string, modelle: string[]): string {
  // Leere Namen (und reine Leerzeichen) sind keine Angabe
  const namen = [...new Set((modelle || []).map((m) => String(m || '').trim()).filter(Boolean))].sort();
  return rolle + ':' + (namen.length ? namen.join('+') : UNBEKANNT);
}

// Zwei Stände sind nur vergleichbar, wenn beide bekannt und gleich sind. «unbekannt» gegen «unbekannt» ist
// ausdrücklich nicht vergleichbar: man weiß nicht, ob dieselben Modelle liefen.
export function vergleichbar(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  if (a.endsWith(':' + UNBEKANNT) || b.endsWith(':' + UNBEKANNT)) return false;
  return a === b;
}

// Die Vergleichsmenge: alle Versuche mit genau dem Stand der Fassung, die bewertet wird.
export function nurGleicherModellstand<T extends { modellstand?: string }>(versuche: T[], referenz: string): T[] {
  return (versuche || []).filter((v) => vergleichbar(v?.modellstand, referenz));
}
