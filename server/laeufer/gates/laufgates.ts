// Die Gates an einem Lauf (Meta-Harness, Aufgabe 8).
// Warum dieses Modul: Der Läufer soll nur «an oder aus» und «was kommt dabei heraus» sehen; die vier Gates samt
// ihrer Reihenfolge stehen hier an einer Stelle. Der Läufer bleibt dadurch kurz und unter der Größensperre.
// Bei ausgeschaltetem Gate wird die jeweilige Gate-Funktion nicht aufgerufen (nachgewiesen in gates_verdrahtung).

import { leseGates, vorspannMitUmgebung, AbschlussKorrektur, Schleifenwache, type Gates } from './verdrahtung.ts';
import { Ereignisbeobachter } from './beobachter.ts';
import * as kontext from '../../kontext.ts';

export class Laufgates {
  readonly an: Gates;
  private wache: Schleifenwache;
  private beobachter: Ereignisbeobachter;
  private abschluss = new AbschlussKorrektur();

  constructor(an: Gates) {
    this.an = an;
    this.wache = new Schleifenwache(an.schleifenbremse);
    this.beobachter = new Ereignisbeobachter(this.wache);
  }

  get schleifenbremse(): boolean {
    return this.an.schleifenbremse;
  }

  // Gate 1: Der Vorspann bekommt bei eingeschaltetem Schnappschuss den Abschnitt «Umgebung» vorangestellt.
  async vorspann(verzeichnis: string, auftrag: string): Promise<string> {
    return vorspannMitUmgebung(this.an.schnappschuss, verzeichnis, auftrag, await kontext.fuerDirekt(verzeichnis, auftrag));
  }

  // Gate 4: Der Stillewächter fragt diese Funktion im Takt; sie liefert den Abbruchgrund oder null.
  // Bei ausgeschaltetem Gate gibt es keine Funktion, dann fragt der Wächter gar nicht erst.
  schleife(events: () => any[], melde: (text: string) => void): (() => string | null) | undefined {
    if (!this.an.schleifenbremse) return undefined;
    return () => {
      const b = this.beobachter.verarbeite(events());
      for (const t of b.warnungen) melde('⚠ Schleifenbremse: ' + t);
      if (b.abbruch) melde('■ Schleifenbremse beendet den Schritt: ' + b.abbruch);
      return b.abbruch;
    };
  }

  // Was nach dem Lauf aus dem Ergebnis des Kindprozesses folgt: die Abbruchart und ihre Meldung.
  abbruch(res: { abbruch?: string }): string | null {
    if (!res.abbruch) return null;
    return 'Schleifenbremse (Abbruchart schleife): ' + String(res.abbruch).slice(0, 300);
  }

  // Gate 3: Der Bericht behauptet Dateien, der Diff kennt sie nicht. Höchstens eine Korrektur je Lauf, nie ein
  // Abbruch. Rückgabe true heißt: Es gibt eine Korrektur und der Lauf soll noch einmal umsetzen.
  async absolviere(o: { bericht: string; git: (dir: string, args: string[]) => Promise<string>; folder: string; diff: string; nachbessern: (text: string) => void; melde: (text: string) => void }): Promise<boolean> {
    if (!this.an.abschluss || !o.bericht) return false;
    const dateien = (await o.git(o.folder, ['diff', '--name-only', o.diff])).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const korrektur = this.abschluss.einmal(true, o.bericht, dateien);
    if (!korrektur) return false;
    o.melde('⚠ Abschlussgate: ' + korrektur.slice(0, 400));
    o.nachbessern(korrektur);
    return true;
  }
}

// Aus der Einstellung `gates` (JSON in der Tabelle settings). Fehlt sie, gelten alle vier als aus.
export function fuer(db: { getSetting(key: string): string | null }): Laufgates {
  return new Laufgates(leseGates(db.getSetting('gates')));
}
