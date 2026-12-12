// Verdrahtung der Gates (Meta-Harness, Aufgabe 8).
// Warum: Die Gates selbst sind reine Module. Hier steht die Entscheidung «an oder aus» an einer Stelle, und jede
// Gate-Funktion ist austauschbar (eingespritzt), damit ein Test beweisen kann, dass bei ausgeschaltetem Gate nichts
// aufgerufen wird. Die Läufer rufen nur diese Bausteine auf; sie kennen die Gates nicht im Einzelnen.

import crypto from 'node:crypto';
import { leseGates, type Gates } from './schalter.ts';
import { erzeugeSchnappschuss } from './schnappschuss.ts';
import { leseJsonRobust, type JsonErgebnis } from './jsonReparatur.ts';
import { pruefeAbschluss } from './abschluss.ts';
import { Schleifenbremse, type Werkzeugereignis, type Befund } from './schleifenbremse.ts';

export { leseGates, type Gates };

// 1. Schnappschuss: Der Abschnitt «Umgebung» wird dem Vorspann vorangestellt. Scheitert er, bleibt der Vorspann.
export async function vorspannMitUmgebung(
  an: boolean,
  arbeitsverzeichnis: string,
  auftragsText: string,
  vorspann: string,
  erzeuge: (dir: string, auftrag: string) => Promise<string> = erzeugeSchnappschuss,
): Promise<string> {
  if (!an) return vorspann;
  try {
    const text = await erzeuge(arbeitsverzeichnis, auftragsText);
    return 'Umgebung\n' + text + '\n\n' + vorspann;
  } catch {
    return vorspann; // ein Fehler im Schnappschuss darf den Lauf nicht aufhalten
  }
}

// 2. JSON-Reparatur: erst der bisherige Weg, nur bei Fehlschlag die Reparatur. Gibt an, ob repariert wurde.
export function urteilMitReparatur<T>(
  text: string,
  an: boolean,
  auswerten: (text: string) => T | null,
  repariere: (text: string) => JsonErgebnis = leseJsonRobust,
): { urteil: T | null; repariert: boolean } {
  const direkt = auswerten(text);
  if (direkt !== null && direkt !== undefined) return { urteil: direkt, repariert: false };
  if (!an) return { urteil: null, repariert: false };
  const r = repariere(text);
  if (!r.ok) return { urteil: null, repariert: false };
  const u = auswerten(JSON.stringify(r.wert));
  return { urteil: u ?? null, repariert: u !== null && u !== undefined };
}

// 3. Abschlussgate: höchstens eine Korrektur je Lauf, nie ein Abbruch.
export class AbschlussKorrektur {
  private gegeben = false;

  einmal(
    an: boolean,
    bericht: string,
    diffDateien: string[],
    pruefe: (bericht: string, diff: string[]) => { fehlend: string[]; korrektur: string | null } = pruefeAbschluss,
  ): string | null {
    if (!an || this.gegeben) return null;
    const r = pruefe(bericht, diffDateien);
    if (!r.korrektur) return null;
    this.gegeben = true;
    return r.korrektur;
  }

  zuruecksetzen(): void {
    this.gegeben = false;
  }
}

// 4. Schleifenbremse: ein Mitleser je Lauf. Bei ausgeschaltetem Gate entsteht nicht einmal eine Bremse.
export class Schleifenwache {
  private bremse: Schleifenbremse | null;
  readonly meldungen: string[] = [];

  constructor(an: boolean, bremse?: Schleifenbremse) {
    this.bremse = an ? bremse ?? new Schleifenbremse() : null;
  }

  get aktiv(): boolean {
    return this.bremse !== null;
  }

  note(e: Werkzeugereignis): { befund: Befund; abbruch: boolean } {
    if (!this.bremse) return { befund: null, abbruch: false };
    const befund = this.bremse.pruefe(e);
    if (befund) this.meldungen.push(befund.text);
    return { befund, abbruch: befund?.stufe === 'abbruch' };
  }

  zuruecksetzen(): void {
    this.bremse?.zuruecksetzen();
  }
}

// Übersetzt ein Goose-Ereignis in ein Werkzeugereignis. Nur abgeschlossene Aufrufe zählen (laufende haben noch kein
// Ergebnis). Der Ergebnishash entsteht aus dem Inhalt, die Signatur aus Name und Argumenten (siehe Schleifenbremse).
export function werkzeugAusEreignis(u: any): Werkzeugereignis | null {
  if (!u || (u.sessionUpdate !== 'tool_call' && u.sessionUpdate !== 'tool_call_update')) return null;
  const status = String(u.status || '').toLowerCase();
  if (status !== 'completed' && status !== 'failed' && status !== 'error') return null;
  const name = String(u.title || u.toolName || u.name || '').slice(0, 80) || 'werkzeug';
  const ergebnis = JSON.stringify(u.content ?? u.rawOutput ?? u.result ?? '');
  return {
    name,
    args: u.rawInput ?? {},
    ergebnisHash: crypto.createHash('sha1').update(ergebnis).digest('hex'),
    fehler: status === 'failed' || status === 'error',
  };
}
