// Beobachter der Schleifenbremse (Meta-Harness, Aufgabe 8).
// Warum: Der Rezeptlauf startet Goose als Kindprozess; dessen Werkzeugaufrufe kommen nicht als Ereignisstrom beim
// Server an (Befund 2). Der Beobachter liest deshalb im Takt des Stillewächters den Ereignispuffer des Chats und
// erzeugt daraus Werkzeugereignisse. Sind keine Ereignisse da, meldet er nichts — das ist die im Auftrag genannte
// Grenze und wird im Protokoll festgehalten. Er ist bei ausgeschaltetem Gate völlig untätig.

import { Schleifenwache, werkzeugAusEreignis } from './verdrahtung.ts';

export type Beobachtung = { warnungen: string[]; abbruch: string | null };

export class Ereignisbeobachter {
  private gesehen = 0;
  private wache: Schleifenwache;

  constructor(wache: Schleifenwache) {
    this.wache = wache;
  }

  get aktiv(): boolean {
    return this.wache.aktiv;
  }

  // Wertet alle seit dem letzten Aufruf hinzugekommenen Ereignisse aus. Ein geschrumpfter Puffer (neuer Chat oder
  // gekürzter Verlauf) beginnt von vorn, damit keine alten Aufrufe doppelt zählen.
  verarbeite(events: any[]): Beobachtung {
    const leer: Beobachtung = { warnungen: [], abbruch: null };
    if (!this.wache.aktiv) return leer;
    const liste = Array.isArray(events) ? events : [];
    if (liste.length < this.gesehen) this.gesehen = 0;
    const warnungen: string[] = [];
    let abbruch: string | null = null;
    for (let i = this.gesehen; i < liste.length; i++) {
      const e = werkzeugAusEreignis(liste[i]);
      if (!e) continue;
      const r = this.wache.note(e);
      if (!r.befund) continue;
      if (r.abbruch) abbruch = r.befund.text;
      else warnungen.push(r.befund.text);
    }
    this.gesehen = liste.length;
    return { warnungen, abbruch };
  }

  zuruecksetzen(): void {
    this.gesehen = 0;
    this.wache.zuruecksetzen();
  }
}
