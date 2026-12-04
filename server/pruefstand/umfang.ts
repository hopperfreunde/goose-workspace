// Der Umfang einer Umsetzung: wie viele Zeilen Code sie hinzugefügt oder entfernt hat. Das ist das dritte
// Aufwandsmaß neben Tokens und Zeit – und das einzige, das nicht rauscht. Tokens und Zeit schwanken von Lauf zu Lauf
// um zehn Prozent, weil Modell, Maschine und Tagesform mitreden; deshalb ließ sich in der Nacht vom 3. auf den
// 4. Dezember aus 60 Läufen kein Aufwandsunterschied belegen, obwohl alle Fassungen dasselbe bestanden. Die Zahl der
// geänderten Zeilen dagegen ist eine Eigenschaft der Umsetzung selbst: wer für einen Fehler 12 Zeilen anfasst, hat
// sauberer gearbeitet als wer 180 Zeilen umschreibt, und das gilt bei jedem Durchgang gleich.
//
// Gezählt wird der Unterschied zwischen dem Ausgangsstand der Aufgabe und dem zusammengeführten Ergebnis, ohne die
// Dateien, die der Prüfstand selbst schreibt: der Plan, die Aufgabe und die Prüfdatei. Sonst hinge die Zahl daran,
// wie ausführlich der Planer seinen Entwurf beschreibt, und nicht daran, wie viel Code die Umsetzung gebraucht hat.
export type Zahl = { umfang?: number };

// Die Dateien, die zum Messen gehören – aber nicht zur Arbeit. Der Plan ist Text über die Arbeit, die Aufgabe ist
// vorgegeben, und die Prüfdatei schreibt der Prüfstand vor jeder Abnahme frisch.
const NICHT_ARBEIT = [
  /^plan\//i,
  /^AUFGABE\.md$/i,
  /^pruefen[^/]*\.mjs$/i,
  /^package-lock\.json$/i,
  /(^|\/)node_modules\//i,
];

export function zaehlt(pfad: string): boolean {
  const p = pfad.replace(/\\/g, '/').trim();
  return !!p && !NICHT_ARBEIT.some((r) => r.test(p));
}

// Die Ausgabe von «git diff --numstat»: je Datei drei Spalten, hinzugefügte und entfernte Zeilen und der Pfad.
// Binärdateien tragen «-» statt Zahlen und zählen nicht mit.
export function zaehle(aus: string): number {
  let summe = 0;
  for (const zeile of String(aus || '').split(/\r?\n/)) {
    const teile = zeile.split('\t');
    if (teile.length < 3) continue;
    if (!zaehlt(teile.slice(2).join('\t'))) continue;
    const dazu = Number(teile[0]);
    const weg = Number(teile[1]);
    if (!Number.isFinite(dazu) || !Number.isFinite(weg)) continue;
    summe += Math.max(0, dazu) + Math.max(0, weg);
  }
  return summe;
}

// Der Umfang eines Laufs. Fehlt der Ausgangsstand oder scheitert git, gibt es keine Zahl – ein fehlender Wert ist
// keine Null, sonst sähe eine nicht messbare Umsetzung wie die knappste aus.
export async function miss(
  ordner: string,
  basis: string,
  lauf: (args: string[], cwd: string) => Promise<{ code: number; out: string }>,
): Promise<number | undefined> {
  if (!basis || !ordner) return undefined;
  try {
    const x = await lauf(['diff', '--numstat', basis, '--', '.'], ordner);
    if (x.code !== 0) return undefined;
    return zaehle(x.out);
  } catch { return undefined; }
}
