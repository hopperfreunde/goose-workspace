// Die Leinwand: Rechnen für Zoom und Passendmachen, die Gerätegrößen und das Übersetzen der Werkzeuge in einen
// Auftrag für den Chat. Hier steht kein JSX; die Anzeige machen ArtefaktBuehne.tsx und ArtefaktWerkzeug.tsx.
// Grundsatz: Die Vorschau zeigt Änderungen sofort, der Quelltext bleibt unangetastet. Erst der Auftrag im Chat
// ändert ihn. So bleibt nachvollziehbar, was wann geändert wurde.

export type Masse = {
  abstand: number; ecken: number; schrift: number;
  rand?: number; rahmen?: number; schatten?: number; staerke?: number;
  farbe?: string; fuellung?: string; ausricht?: string;
  breite?: number; hoehe?: number;
};
// Was in der Vorschau anders aussehen soll. Gesetzt wird nur, was vom Ausgangsstand abweicht.
export type Stil = {
  abstand?: number; rand?: number; ecken?: number; rahmen?: number; schatten?: number;
  schrift?: number; staerke?: number; farbe?: string; fuellung?: string;
  ausricht?: 'left' | 'center' | 'right'; breite?: number; hoehe?: number;
};
export type Marker = { nr: number; selector: string; tag: string; text: string; notiz: string; masse: Masse; stil: Stil };
export type TextAenderung = { selector: string; alt: string; neu: string };
export type Baustein = { key: string; name: string; zweck: string; code: string };
import { gestaltAbschnitt, type GestaltAenderung } from './artefaktGestaltWerte.ts';
import { aenderungen, ausgangswerte, hatStil } from './artefaktStilWerte.ts';

export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 2.5;
export const GERAETE = [
  { key: 'handy', name: 'Handy', breite: 390, hoehe: 780 },
  { key: 'tablet', name: 'Tablet', breite: 834, hoehe: 1112 },
  { key: 'breit', name: 'Schreibtisch', breite: 1180, hoehe: 900 },
];

export function zoome(z: number, faktor: number): number {
  const n = Math.round((Number(z) || 1) * faktor * 100) / 100;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, n));
}

// Zoom um einen festen Punkt: Der Punkt unter dem Zeiger soll beim Zoomen stehen bleiben.
// Die Fläche liegt mittig und wird mit «versatz» verschoben und mit «zoom» skaliert; (px, py) ist der Zeiger
// gemessen vom Mittelpunkt der Fläche aus.
export function zoomAmPunkt(alt: number, neu: number, versatz: { x: number; y: number }, px: number, py: number) {
  const k = (Number(neu) || 1) / (Number(alt) || 1);
  return { zoom: neu, x: px - (px - versatz.x) * k, y: py - (py - versatz.y) * k };
}

// Feste Zoomstufen für die Tasten: 0 holt alles ins Bild, 1 zeigt 100 Prozent.
export const ZOOM_STUFEN = [0.25, 0.5, 0.75, 1, 1.5, 2];

// Die nächste Stufe über oder unter dem aktuellen Zoom.
export function stufe(z: number, hoch: boolean): number {
  const liste = hoch ? ZOOM_STUFEN : [...ZOOM_STUFEN].reverse();
  const t = liste.find((x) => (hoch ? x > z + 0.001 : x < z - 0.001));
  return zoome(t == null ? z : t, 1);
}

// Passend machen: so groß, dass die gewählte Gerätebreite samt Rand in die Fläche passt, aber nie über 1:1.
export function passend(platzBreite: number, platzHoehe: number, geraetBreite: number, geraetHoehe: number, anzahl = 1, luecke = 20): number {
  const b = Math.max(120, Number(platzBreite) || 0) - 2 * luecke;
  const h = Math.max(120, Number(platzHoehe) || 0) - 2 * luecke;
  const gesamt = geraetBreite * Math.max(1, anzahl) + luecke * (Math.max(1, anzahl) - 1);
  const z = Math.min(b / Math.max(1, gesamt), h / Math.max(1, geraetHoehe), 1);
  return Math.max(ZOOM_MIN, Math.round(z * 100) / 100);
}

export function kurz(t: string, n = 42): string {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

// Ein Element so beschreiben, dass der Chat es im Quelltext wiederfindet: Aussehen, Beschriftung und Pfad.
export function beschreibe(m: Marker): string {
  const teile: string[] = [];
  const art = m.tag ? '<' + m.tag + '>' : 'Element';
  teile.push('**' + (m.nr ? 'Nr. ' + m.nr + ' · ' : '') + art + '**' + (m.text ? ' mit der Beschriftung „' + kurz(m.text) + '“' : ''));
  if (m.notiz) teile.push('Wunsch: ' + m.notiz);
  const ist = ausgangswerte(m.stil, m.masse);
  if (ist.length) teile.push('So sieht es jetzt aus: ' + ist.join(', ') + '.');
  const soll = aenderungen(m.stil).map((x) => x.text);
  if (soll.length) teile.push('So soll es aussehen: ' + soll.join(', ') + '.');
  teile.push('Stelle im Quelltext: `' + m.selector + '`');
  return '- ' + teile.join(' ') ;
}

// Der Auftrag an den Chat. Er nennt Fassung und Titel, damit die Antwort als neue Fassung desselben Artefakts gilt,
// und fasst alles zusammen, was in der Leinwand gesammelt wurde.
export function baueAuftrag(o: { titel: string; nr: number; react: boolean; marker: Marker[]; texte: TextAenderung[]; bausteine: Baustein[]; gestalt?: GestaltAenderung[] }): string {
  const z: string[] = [];
  z.push('Bitte überarbeite das Artefakt «' + o.titel + '» (bisher Fassung v' + o.nr + ') und schreibe es als neuen Block neu:');
  z.push('Schreibe das Ergebnis wieder als Artefakt-Block mit demselben Titel „' + o.titel + '“, damit es hier als neue Fassung erscheint.');
  z.push('');
  const mark = o.marker.filter((m) => m.notiz.trim() || hatStil(m.stil));
  if (mark.length) {
    z.push('## Markierungen');
    z.push('');
    mark.forEach((m) => { z.push(beschreibe(m)); z.push(''); });
  }
  z.push(...gestaltAbschnitt(o.gestalt || []));
  if (o.texte.length) {
    z.push('## Texte');
    z.push('');
    o.texte.forEach((t) => z.push('- `' + t.selector + '`: „' + t.alt + '“ wird zu „' + t.neu + '“'));
    z.push('');
  }
  if (o.bausteine.length) {
    z.push('## Bausteine');
    z.push('');
    z.push('Diese fertigen Stücke einbauen, an der Stelle, an die sie gehören (Aussehen und Beispieldaten dürfen angepasst werden):');
    z.push('');
    o.bausteine.forEach((b) => {
      z.push('### ' + b.name);
      z.push('');
      z.push('```' + (o.react ? 'jsx' : 'html'));
      z.push(b.code);
      z.push('```');
      z.push('');
    });
  }
  z.push('## Regeln');
  z.push('');
  z.push('- Alles, was oben nicht genannt ist, bleibt unverändert: Aufbau, Farben, Texte und Beispieldaten.');
  z.push('- Angefasste Elemente bekommen Lage und Größe als feste Werte (CSS), ohne ihr übriges Aussehen zu ändern; die Verschiebung wird nicht als negatives Außenmaß nachgebaut.');
  z.push('- ' + (o.react ? 'Es bleibt React (JSX). Der Block läuft ohne Importe, React liegt bereit.'
    : 'Es bleibt eine HTML-Seite mit Tailwind-Klassen.'));
  z.push('- Die Beschriftungen der Werkzeuge nicht mitbauen; sie gehören zur Vorschau, nicht zur Seite.');
  return z.join('\n');
}

// Die fünfzehn Bausteine stehen in artefaktBausteine.ts; hier bleibt der Name für die Oberfläche.
export { BAUSTEINE } from './artefaktBausteine.ts';
