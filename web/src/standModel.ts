// Reine Hilfen für den Reiter Stand: Beschriftungen, Farben, Ordnung der Zeilen. Keine Datenzugriffe.
// Die Daten kommen aus /api/projects/<id>/register (server/routen/register.ts).

export type StandEintrag = {
  id: string; bereich: string; thema: string; titel: string; text: string;
  zustand: string; gewicht: string; gewichtGrund: string;
  ausfuehrer: { art: string; id: string } | null; vorhaben: string | null;
  schritte: { id: string; titel: string; zustand: string }[];
};

// Farbe und Wort je Zustand. «Abgenommen» setzt nur Chris, deshalb steht es so und nicht «fertig».
export const ZUSTAND: Record<string, { t: string; c: string }> = {
  idee: { t: 'Idee', c: 'var(--mu)' },
  geplant: { t: 'geplant', c: 'var(--acc)' },
  inArbeit: { t: 'in Arbeit', c: 'var(--warn)' },
  wartet: { t: 'wartet auf dich', c: 'var(--warn)' },
  abgenommen: { t: 'abgenommen', c: 'var(--ok)' },
  zurueckgestellt: { t: 'zurückgestellt', c: 'var(--mu)' },
  verworfen: { t: 'verworfen', c: 'var(--mu)' },
  ersetzt: { t: 'ersetzt', c: 'var(--mu)' },
};

export const GEWICHT: Record<string, string> = { jetzt: 'jetzt', spaeter: 'später', ueberholt: 'wohl überholt' };
export const AUSFUEHRER: Record<string, string> = { vorhaben: 'Vorhabenliste', chat: 'Chat', koordinator: 'Koordinator' };

export const zustandVon = (e: { zustand: string }) => ZUSTAND[e.zustand] || ZUSTAND.idee;

// Was der Ausführer ist, in einem Halbsatz: «Vorhabenliste v-12» oder «Chat».
export function ausfuehrerText(e: StandEintrag): string {
  if (!e.ausfuehrer) return 'niemand';
  const art = AUSFUEHRER[e.ausfuehrer.art] || e.ausfuehrer.art;
  return art + (e.ausfuehrer.art === 'vorhaben' ? ' ' + e.ausfuehrer.id : '');
}

// Zweite Zeile einer Zeile in der Liste: Thema, Ausführer, Schritte.
export function unterzeile(e: StandEintrag): string {
  const teile = [e.thema];
  if (e.ausfuehrer) teile.push(ausfuehrerText(e));
  if (e.schritte.length) teile.push(e.schritte.length + (e.schritte.length === 1 ? ' Schritt' : ' Schritte'));
  return teile.join(' · ');
}

// Ein Kapitel im Fenster: aus einer Textstelle der genannten Datei oder aus der Beschreibung des Vorhabens.
export type Kapitel = {
  id: string; titel: string; text: string; zustand?: string;
  herkunft: { datei: string; ueberschrift: string; marke?: string } | null;
  gefunden: boolean;
};

export const herkunftText = (herkunft: Kapitel['herkunft']) => {
  if (!herkunft) return '';
  const datei = String(herkunft.datei || '').split(/[\\/]/).pop() || '';
  return datei + ' · ' + herkunft.ueberschrift;
};

// Offene Schritte zählen, damit die Zeile den Fortschritt zeigt, ohne den Text zu laden.
export function offenText(e: StandEintrag): string {
  const offen = e.schritte.filter((s) => s.zustand !== 'fertig' && s.zustand !== 'verworfen').length;
  return e.schritte.length ? offen + ' offen' : '';
}
