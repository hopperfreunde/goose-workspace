// Der Modellstand eines Prüfstand-Versuchs und seine Fehlerklasse (Meta-Harness, Aufgabe 3).
// Warum: Der Prüfstand hat bisher jeden Fehlschlag gleich gezählt, auch einen Aufruf, der an 429 oder an einer leeren
// Antwort scheiterte (Befund 9). Solche Fälle sagen nichts über das Rezept und dürfen weder in eine Quote noch in
// eine Rezeptlehre eingehen. Die Modelle stammen aus dem LiteLLM-Protokoll im Zeitfenster des Versuchs (Befund 5),
// denn eine ausdrückliche Rolle steht dort nicht.
import { klassifiziere, type Fehlerklasse } from '../laeufer/gates/fehlerklasse.ts';
import { modellstand } from '../laeufer/gates/modellstand.ts';

// Ausschnitt aus usage.sumWindow: nur, was hier gebraucht wird.
export type Fenster = {
  tok: number;
  ct: number;
  req: number;
  modelle: Record<string, { rolle: string; modell: string; req: number; tok: number }>;
};

export const leeresFenster = (): Fenster => ({ tok: 0, ct: 0, req: 0, modelle: {} });

// Ein Versuch kann mehrere Rollen ansprechen. Für den Vergleich zählt die Rolle mit den meisten Aufrufen, und alle
// Modelle, die in dieser Rolle geantwortet haben: sprang ein Ausweichmodell ein, stehen zwei Namen im Stand, und der
// Versuch wird nicht mehr mit Läufen verglichen, in denen nur das Hauptmodell geantwortet hat.
export function standAus(u: Fenster): string {
  const je = new Map<string, { req: number; modelle: Set<string> }>();
  for (const x of Object.values(u?.modelle || {})) {
    const rolle = String(x.rolle || '');
    const g = je.get(rolle) || { req: 0, modelle: new Set<string>() };
    g.req += Number(x.req) || 0;
    if (x.modell) g.modelle.add(String(x.modell));
    je.set(rolle, g);
  }
  const groesste = [...je.entries()].sort((a, b) => b[1].req - a[1].req)[0];
  if (!groesste) return modellstand('versuch', []);
  return modellstand(groesste[0], [...groesste[1].modelle]);
}

// Die Fehlerklasse eines Versuchs. Der Exitcode des Prüfbefehls (hier immer 1) steht für das, was der Prüfstand
// wirklich sieht: der Lauf ist nicht bestanden. Kam vorher kein einziger Modellaufruf zustande oder blieb die
// Antwort leer, ist es INFRA – dann
// wiederholt der Aufrufer, statt den Versuch als Fehlschlag zu buchen. Einen Stillewächter unterscheidet der
// Prüfstand nicht, deshalb kommt UNKLAR hier nicht vor; das ist eine Lücke, keine Behauptung.
export function klasse(r: { ok: boolean; beleg?: string; abgebrochen?: boolean }, u: Fenster): Fehlerklasse | null {
  // Ein Abbruch liegt an der Zeit, nicht am Modell: er wird nie wiederholt, sonst verlängerte die Wiederholung genau
  // den Lauf, der Platz machen sollte.
  if (r.ok || r.abgebrochen) return null;
  return klassifiziere({
    tokensAus: Number(u?.ct) || 0,
    modellaufrufe: Number(u?.req) || 0,
    inhaltLeer: !r.beleg,
    pruefbefehlExit: 1,
  });
}
