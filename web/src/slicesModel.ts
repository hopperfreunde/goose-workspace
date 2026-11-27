// Reine Hilfen für die Slice Ansicht: Abschnitte aus der Beschreibung lesen, Hill Chart Punkt, Pillen Farben.
// Keine Datenzugriffe, damit die Ansicht (web/src/Slices.tsx) schlank bleibt.
export type Pille = 'aus' | 'offen' | 'laeuft' | 'fertig';

// Hill Chart: links die Klärung (noch unklar, was zu tun ist), rechts die reine Umsetzung. Die Kurve ist ein
// Quadratischer Bogen von (2,13) über (24,1) nach (46,10); der Punkt sitzt auf der Kurve, kein Prozentbalken.
const P0 = { x: 2, y: 13 }, P1 = { x: 24, y: 1 }, P2 = { x: 46, y: 10 };
export const HILL_PFAD = `M${P0.x},${P0.y} Q${P1.x},${P1.y} ${P2.x},${P2.y}`;
export function hillPunkt(hill: number) {
  const t = Math.max(0, Math.min(100, Number(hill) || 0)) / 100; const u = 1 - t;
  return { x: u * u * P0.x + 2 * u * t * P1.x + t * t * P2.x, y: u * u * P0.y + 2 * u * t * P1.y + t * t * P2.y };
}

// Ein Abschnitt aus der Beschreibung: von «## Titel» bis zur nächsten Überschrift gleicher oder höherer Stufe.
export function abschnitt(doc: string, titel: string): string {
  const ls = String(doc || '').replace(/\r\n/g, '\n').split('\n');
  const stufe = (l: string) => (l.match(/^#+/) || [''])[0].length;
  const start = ls.findIndex((l) => stufe(l) > 0 && l.replace(/^#+\s*/, '').trim().toLowerCase() === titel.toLowerCase());
  if (start < 0) return '';
  const s = stufe(ls[start]); const out: string[] = [];
  for (let i = start + 1; i < ls.length; i++) { const k = stufe(ls[i]); if (k > 0 && k <= s) break; out.push(ls[i]); }
  return out.join('\n').trim();
}

// Abnahmekriterien: derselbe Leser wie im Server (server/kriterien.ts), damit Zähler, Haken und Prüfer dieselben Punkte meinen.
import { lesen, abgehakt as abgehaktListe, kriteriumKey, type Kriterium } from '../../server/kriterien.ts';
export { kriteriumKey };
export function kriterien(doc: string): string[] { return lesen(doc).map((k) => k.text); }

// Welche Kriterien dieser Beschreibung hat der Nutzer selbst abgehakt? key ist die Kennung K1 … (alte Beschreibungen: der Text)
export function abgehakt(doc: string, abnahme: any): { liste: (Kriterium & { drin: boolean })[]; ok: number } {
  return abgehaktListe(lesen(doc), abnahme);
}

export const STATUS_KURZ: Record<string, { t: string; c: string }> = {
  offen: { t: 'offen', c: 'var(--mu)' }, bearbeitung: { t: 'in Arbeit', c: 'var(--acc)' },
  umgesetzt: { t: 'umgesetzt', c: 'var(--ok)' }, fertig: { t: 'fertig', c: 'var(--ok)' }, verworfen: { t: 'verworfen', c: 'var(--mu)' },
};

export const PILLE_FARBE: Record<Pille, string> = { aus: 'var(--bd)', offen: 'var(--mu)', laeuft: 'var(--acc)', fertig: 'var(--ok)' };
export const PILLE_TITEL: Record<Pille, string> = { aus: 'nicht berührt', offen: 'offen', laeuft: 'in Arbeit', fertig: 'fertig' };

export const SCHICHTEN: { k: 'daten' | 'logik' | 'ui'; t: string }[] = [
  { k: 'daten', t: 'Daten' }, { k: 'logik', t: 'Logik' }, { k: 'ui', t: 'UI' },
];
