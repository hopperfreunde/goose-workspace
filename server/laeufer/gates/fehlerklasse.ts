// Fehlerklassen und Wiederholung (Meta-Harness, Aufgabe 1).
// Warum: Bisher zählt jeder Fehlschlag gleich, auch wenn in Wahrheit die Infrastruktur gestört hat (429, 5xx,
// Netzabbruch, Prozessende vor dem ersten Modellaufruf). Solche Fälle sagen nichts über das Modell und dürfen
// weder als Modellfehler in eine Quote noch in eine Rezeptlehre eingehen. Die Einordnung geschieht deshalb
// vor der Bewertung, und nur Fehlschläge, die das Modell zu verantworten hat, bleiben als Fehlschlag stehen.
//
// Die Reihenfolge der Regeln ist Teil der Vorgabe: erst INFRA (Infrastruktur), dann UNKLAR (Stillewächter),
// dann MODELL (Modell hat gearbeitet, der Prüfbefehl scheitert). Ein späterer Treffer ändert einen früheren
// nicht, deshalb steht INFRA vorn.

export type Fehlerklasse = 'INFRA' | 'MODELL' | 'UNKLAR';

export type VersuchRoh = {
  httpStatus?: number;          // letzter Status des Modellaufrufs, falls bekannt
  tokensAus: number;            // Ausgabetokens des Versuchs
  modellaufrufe: number;        // Anzahl Modellaufrufe im Versuch
  inhaltLeer: boolean;          // kam überhaupt Inhalt zurück
  abbruch?: 'stillewaechter' | 'zeitlimit' | 'prozessfehler';
  pruefbefehlExit?: number;     // Exitcode des Prüfbefehls, falls er lief
};

// null heißt: kein Fehlschlag. Sonst die Klasse, die bestimmt, ob wiederholt oder gewertet wird.
export function klassifiziere(v: VersuchRoh): Fehlerklasse | null {
  const s = v.httpStatus;
  // Zu viele Anfragen oder ein Fehler auf der Anbieterseite: nicht die Schuld des Modells
  if (s === 429 || (typeof s === 'number' && s >= 500 && s <= 599)) return 'INFRA';
  // Kein einziger Modellaufruf: der Prozess ist vorher gestorben (Anmeldung, Werkzeug, Absturz)
  if (v.modellaufrufe === 0) return 'INFRA';
  // Aufrufe liefen, aber nichts kam zurück: Abbruch im Netz oder ein leeres Ergebnis
  if (v.tokensAus === 0 && v.inhaltLeer) return 'INFRA';
  // Der Stillewächter hat abgebrochen: das Modell hat gearbeitet, das Ergebnis ist aber nicht deutbar
  if (v.abbruch === 'stillewaechter') return 'UNKLAR';
  // Modell hat gearbeitet und die Prüfung nicht bestanden, oder es lief in die Zeitgrenze
  if ((v.pruefbefehlExit !== undefined && v.pruefbefehlExit !== 0) || v.abbruch === 'zeitlimit') return 'MODELL';
  return null;
}

// Wie oft eine Klasse wiederholt werden darf, insgesamt gerechnet (erster Versuch mitgezählt).
// INFRA höchstens dreimal (also zwei Wiederholungen), UNKLAR höchstens zweimal (eine Wiederholung), MODELL nie.
const VERSUCHE_BIS: Record<Fehlerklasse, number> = { INFRA: 3, UNKLAR: 2, MODELL: 1 };

// Standardwartezeiten: das Limit der Hochschule liegt bei acht Aufrufen je Minute, 20 und 60 Sekunden halten
// die Wiederholung davon fern, das Limit selbst erneut auszulösen.
const WARTEZEITEN = [20000, 60000];

// Einen Lauf wiederholen, solange die Klasse es erlaubt. «gewertet» ist falsch, wenn am Ende ein
// Infrastrukturfehler steht: dieser Versuch wird dann in keiner Quote geführt, weder als Erfolg noch als Fehlschlag.
export async function mitWiederholung<T>(
  lauf: () => Promise<T>,
  klasseVon: (ergebnis: T) => Fehlerklasse | null,
  opts: { wartezeitenMs?: number[]; schlafe?: (ms: number) => Promise<void> } = {},
): Promise<{ ergebnis: T; versuche: number; gewertet: boolean }> {
  const wartezeiten = opts.wartezeitenMs && opts.wartezeitenMs.length ? opts.wartezeitenMs : WARTEZEITEN;
  const schlafe = opts.schlafe || ((ms: number) => new Promise<void>((fertig) => setTimeout(fertig, ms)));
  let versuche = 0;
  let ergebnis!: T;
  let klasse: Fehlerklasse | null = null;
  for (;;) {
    ergebnis = await lauf();
    versuche++;
    klasse = klasseVon(ergebnis);
    if (!klasse) break;
    if (versuche >= VERSUCHE_BIS[klasse]) break;
    // Die letzte Wartezeit gilt weiter, falls mehr Wiederholungen erlaubt wären als Zeiten angegeben sind
    const ms = wartezeiten[Math.min(versuche - 1, wartezeiten.length - 1)];
    await schlafe(ms);
  }
  return { ergebnis, versuche, gewertet: klasse !== 'INFRA' };
}
