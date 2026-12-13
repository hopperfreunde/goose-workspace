// Reine Hilfen für den Reiter Stand: Beschriftungen, Farben, Ordnung der Zeilen. Keine Datenzugriffe.
// Die Daten kommen aus /api/projects/<id>/register (server/routen/register.ts).

export type StandEintrag = {
  id: string; bereich: string; thema: string; titel: string; text: string;
  zustand: string; gewicht: string; gewichtGrund: string;
  ausfuehrer: { art: string; id: string } | null; vorhaben: string | null;
  schritte: { id: string; titel: string; zustand: string }[];
  erstellt?: string; geaendert?: string; rang?: number; welle?: string;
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

// Zeichen vor der Zeile, wie im Entwurf: Haken, halber Kreis, Punkt, Kreuz.
export const ZEICHEN: Record<string, string> = {
  abgenommen: '✓', inArbeit: '◐', wartet: '●', verworfen: '✕', zurueckgestellt: '⏸', idee: '✦', geplant: '○', ersetzt: '⇄',
};

export const GEWICHT: Record<string, string> = { jetzt: 'jetzt', spaeter: 'später', ueberholt: 'wohl überholt' };
export const AUSFUEHRER: Record<string, string> = { vorhaben: 'Vorhabenliste', chat: 'Chat', koordinator: 'Koordinator' };

export const zustandVon = (e: { zustand: string }) => ZUSTAND[e.zustand] || ZUSTAND.idee;
export const zeichenVon = (e: { zustand: string }) => ZEICHEN[e.zustand] || '○';

// Abgenommen und verworfen sind fertig: sie lassen sich nicht mehr einreihen oder vergeben.
export const istFertig = (e: { zustand: string }) => e.zustand === 'abgenommen' || e.zustand === 'verworfen' || e.zustand === 'ersetzt';

// Was der Ausführer ist, in einem Halbsatz: «Vorhabenliste v-12» oder «Chat».
export function ausfuehrerText(e: StandEintrag): string {
  if (!e.ausfuehrer) return 'niemand';
  const art = AUSFUEHRER[e.ausfuehrer.art] || e.ausfuehrer.art;
  return art + (e.ausfuehrer.art === 'vorhaben' ? ' ' + e.ausfuehrer.id : '');
}

// Zweite Zeile einer Zeile in der Liste: Ausführer oder Thema, dann das Alter.
export function unterzeile(e: StandEintrag): string {
  const teile: string[] = [];
  teile.push(e.ausfuehrer ? ausfuehrerText(e) : e.thema);
  const alter = alterText(e);
  if (alter) teile.push(alter);
  return teile.join(' · ');
}

// Alter aus dem letzten Änderungszeitpunkt, grob in Tagen.
export function alterText(e: { geaendert?: string; erstellt?: string }): string {
  const roh = e.geaendert || e.erstellt; if (!roh) return '';
  const t = new Date(roh).getTime(); if (isNaN(t)) return '';
  const tage = Math.floor((Date.now() - t) / 86400000);
  return tage <= 0 ? 'heute' : tage === 1 ? 'seit gestern' : tage + ' Tage alt';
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

// Welche Knöpfe eine Zeile bekommt. Genau die aus dem Entwurf, abhängig vom Zustand und vom Ausführer.
export type Knopf = 'abnehmen' | 'herausnehmen' | 'imChat' | 'inVorhaben' | 'zurueckstellen' | 'verwerfen';

export function knoepfe(e: StandEintrag): { a: Knopf; t: string }[] {
  if (e.zustand === 'wartet') return [{ a: 'abnehmen', t: 'Abnehmen' }];
  if (istFertig(e)) return [];
  if (e.zustand === 'geplant' && e.ausfuehrer?.art === 'vorhaben') return [{ a: 'herausnehmen', t: 'Herausnehmen' }];
  if (e.ausfuehrer) return [];
  return [{ a: 'imChat', t: 'Im Chat' }, { a: 'inVorhaben', t: 'In Vorhaben' }];
}

// Ziehen: nur was noch nicht fertig und nicht schon vergeben ist, hat einen Griff.
export const ziehbar = (e: StandEintrag) => !istFertig(e) && e.zustand !== 'wartet';

// Gruppen unter «Alles andere», in der Reihenfolge des Entwurfs.
export const REST: { k: string; t: string; passt: (e: StandEintrag) => boolean }[] = [
  { k: 'frei', t: 'Noch nicht eingeplant', passt: (e) => (e.zustand === 'idee' || e.zustand === 'geplant') && !e.ausfuehrer },
  { k: 'ruht', t: 'Ruht', passt: (e) => e.zustand === 'zurueckgestellt' },
  { k: 'ok', t: 'Erledigt', passt: (e) => e.zustand === 'abgenommen' },
  { k: 'weg', t: 'Verworfen', passt: (e) => e.zustand === 'verworfen' || e.zustand === 'ersetzt' },
];

export type Filter = { thema: string; welle: string };

// Der Filter greift auf Thema und Welle. Leer heißt «alle».
export const passt = (e: StandEintrag, f: Filter) =>
  (!f.thema || e.thema === f.thema) && (!f.welle || e.welle === f.welle);

// Die Deutung einer Eingabe in einem Satz, wie sie unter dem Feld steht.
export function deutungSatz(d: { art: string; warum: string } | null): string {
  if (!d) return '';
  const name = d.art === 'frage' ? 'Frage' : d.art === 'auftrag' ? 'Auftrag' : 'Idee';
  return 'Als ' + name + ' gelesen: ' + d.warum;
}
