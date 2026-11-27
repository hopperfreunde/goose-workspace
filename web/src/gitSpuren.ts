// Spuren des Logbuchs (Fahrplan S11): wo liegt ein Commit, wie laufen die Linien.
// Reine Rechnung, damit sich die Grafik ohne Browser prüfen lässt (tools/gitSpuren.test.mjs).
export const ZEILE_H = 30; // Höhe einer Zeile in der Liste
export const SPUR_B = 14; // Breite einer Spur, links neben dem Text

export type Zeile = {
  id: string; kurz: string; eltern: string[]; uebernahme: boolean; betreff: string; titel: string;
  nr: string | null; tags: string[]; at: string; zweige?: string[]; herkunft?: string; sicherung?: boolean;
};
export type Spur = { zweig: string; anzeige: string; nr: string | null; commits: string[] };
export type Lage = { zeile: number; spur: number };
export type Strich = { x1: number; y1: number; x2: number; y2: number; haupt: boolean };

export const xVon = (spur: number) => spur * SPUR_B + SPUR_B / 2;
export const yVon = (zeile: number) => zeile * ZEILE_H + ZEILE_H / 2;

// Der Hauptzweig läuft auf Spur 0 durch, jeder Nebenzweig bekommt die nächste freie Spur.
// Was zu keinem Zweig gehört (etwa Commits eines gelöschten Zweigs), landet auf der letzten Spur.
export function spurenLegen(zeilen: Zeile[], spuren: Spur[]): { lagen: Map<string, Lage>; breite: number } {
  const lagen = new Map<string, Lage>();
  zeilen.forEach((z, i) => { if (z.uebernahme) lagen.set(z.id, { zeile: i, spur: 0 }); });
  let naechste = 1;
  for (const s of spuren) {
    const frei = (s.commits || []).filter((c) => !lagen.has(c));
    if (!frei.length) continue;
    for (const c of frei) { const i = zeilen.findIndex((z) => z.id === c); if (i >= 0) lagen.set(c, { zeile: i, spur: naechste }); }
    naechste++;
  }
  const rest = naechste > 1 ? naechste : 1;
  zeilen.forEach((z, i) => { if (!lagen.has(z.id)) lagen.set(z.id, { zeile: i, spur: rest }); });
  return { lagen, breite: (rest + 1) * SPUR_B };
}

// Striche zwischen Kind und Eltern; liegt der Elterncommit eine Zeile tiefer, wird daraus eine Senkrechte.
export function striche(zeilen: Zeile[], lagen: Map<string, Lage>): Strich[] {
  const out: Strich[] = [];
  for (const z of zeilen) {
    const a = lagen.get(z.id); if (!a) continue;
    for (const p of z.eltern || []) {
      const b = lagen.get(p); if (!b) continue;
      out.push({ x1: xVon(a.spur), y1: yVon(a.zeile), x2: xVon(b.spur), y2: yVon(b.zeile), haupt: a.spur === 0 && b.spur === 0 });
    }
  }
  return out;
}

// Pfeil oder Knick als SVG Pfad; gebogene Linien, damit Seitenzweige wie Abzweigungen aussehen.
export function pfad(s: Strich): string {
  if (s.x1 === s.x2) return 'M' + s.x1 + ' ' + s.y1 + 'L' + s.x2 + ' ' + s.y2;
  const mitte = (s.y1 + s.y2) / 2;
  return 'M' + s.x1 + ' ' + s.y1 + 'C' + s.x1 + ' ' + mitte + ',' + s.x2 + ' ' + mitte + ',' + s.x2 + ' ' + s.y2;
}

export type TagArt = 'stand' | 'sicherung' | 'version' | 'sonst';
export function tagArt(tag: string): TagArt {
  if (/^stand-\d+$/.test(tag)) return 'stand';
  if (/^ursprung-vor-umbau-/.test(tag)) return 'sicherung';
  if (/^(?:workspace-v\d|v\d+\.\d+)/.test(tag)) return 'version';
  return 'sonst';
}

export function tagText(tag: string): string {
  const art = tagArt(tag);
  if (art === 'stand') return 'Stand ' + tag.slice(6);
  if (art === 'sicherung') return 'Ursprung vor Umbau';
  return tag;
}

// Uhrzeit und Tag kurz, in der Zeitzone des Rechners
export function zeitKurz(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const z = (n: number) => String(n).padStart(2, '0');
  return z(d.getDate()) + '.' + z(d.getMonth() + 1) + '. ' + z(d.getHours()) + ':' + z(d.getMinutes());
}

// Zustand eines Zweigs im Klartext, so wie er in der Karte steht
export function zustandText(zustand: string): string {
  if (zustand === 'konflikt') return 'Konflikt mit dem Hauptzweig';
  if (zustand === 'verwaist') return 'Arbeitsordner fehlt';
  if (zustand === 'nichts-neues') return 'Nichts Neues gegenüber dem Hauptzweig';
  return 'Kann übernommen werden';
}
