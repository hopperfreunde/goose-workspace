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

const KARTE = '<div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">\n'
  + '  <h3 class="text-base font-semibold text-slate-800">Titel der Karte</h3>\n'
  + '  <p class="mt-1 text-sm text-slate-500">Kurzer Text, der erklärt, worum es geht.</p>\n'
  + '  <button class="mt-4 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Weiter</button>\n'
  + '</div>';

const KOPF = '<header class="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">\n'
  + '  <span class="text-sm font-semibold text-slate-800">Meine Seite</span>\n'
  + '  <nav class="ml-auto flex gap-1 text-sm text-slate-600">\n'
  + '    <a class="rounded-md px-2 py-1 hover:bg-slate-100" href="#">Übersicht</a>\n'
  + '    <a class="rounded-md px-2 py-1 hover:bg-slate-100" href="#">Einstellungen</a>\n'
  + '  </nav>\n'
  + '</header>';

const TABELLE = '<table class="w-full border-collapse text-sm">\n'
  + '  <thead><tr class="border-b border-slate-200 text-left text-slate-500">\n'
  + '    <th class="py-2 pr-4 font-medium">Position</th><th class="py-2 pr-4 font-medium">Menge</th><th class="py-2 font-medium">Preis</th>\n'
  + '  </tr></thead>\n'
  + '  <tbody>\n'
  + '    <tr class="border-b border-slate-100"><td class="py-2 pr-4">Espresso</td><td class="py-2 pr-4">2</td><td class="py-2">4,60 €</td></tr>\n'
  + '    <tr class="border-b border-slate-100"><td class="py-2 pr-4">Croissant</td><td class="py-2 pr-4">1</td><td class="py-2">2,30 €</td></tr>\n'
  + '  </tbody>\n'
  + '</table>';

const FORMULAR = '<form class="flex flex-col gap-3">\n'
  + '  <label class="flex flex-col gap-1 text-sm text-slate-600">Name\n'
  + '    <input class="rounded-lg border border-slate-300 px-3 py-2 text-slate-900" placeholder="Vor- und Nachname" />\n'
  + '  </label>\n'
  + '  <label class="flex flex-col gap-1 text-sm text-slate-600">E-Mail\n'
  + '    <input type="email" class="rounded-lg border border-slate-300 px-3 py-2 text-slate-900" placeholder="name@beispiel.de" />\n'
  + '  </label>\n'
  + '  <button class="self-start rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Absenden</button>\n'
  + '</form>';

const KENNZAHLEN = '<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-4">\n'
  + '    <div class="text-xs uppercase tracking-wide text-slate-500">Bestellungen</div>\n'
  + '    <div class="mt-1 text-2xl font-semibold text-slate-900">128</div>\n'
  + '    <div class="text-xs text-emerald-600">+12 % zur Vorwoche</div>\n'
  + '  </div>\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-4">\n'
  + '    <div class="text-xs uppercase tracking-wide text-slate-500">Umsatz</div>\n'
  + '    <div class="mt-1 text-2xl font-semibold text-slate-900">2.140 €</div>\n'
  + '    <div class="text-xs text-slate-500">in den letzten 7 Tagen</div>\n'
  + '  </div>\n'
  + '  <div class="rounded-xl border border-slate-200 bg-white p-4">\n'
  + '    <div class="text-xs uppercase tracking-wide text-slate-500">Offen</div>\n'
  + '    <div class="mt-1 text-2xl font-semibold text-slate-900">6</div>\n'
  + '    <div class="text-xs text-amber-600">warten auf Antwort</div>\n'
  + '  </div>\n'
  + '</div>';

const REITER = '<div class="flex gap-1 border-b border-slate-200">\n'
  + '  <button class="border-b-2 border-slate-900 px-3 py-2 text-sm font-medium text-slate-900">Heute</button>\n'
  + '  <button class="px-3 py-2 text-sm text-slate-500 hover:text-slate-800">Diese Woche</button>\n'
  + '  <button class="px-3 py-2 text-sm text-slate-500 hover:text-slate-800">Diesen Monat</button>\n'
  + '</div>';

const HINWEIS = '<div role="status" class="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">\n'
  + '  <span class="mt-0.5">!</span>\n'
  + '  <span>Hier steht ein Hinweis, der kurz erklärt, was zu tun ist.</span>\n'
  + '</div>';

export const BAUSTEINE: Baustein[] = [
  { key: 'karte', name: 'Karte', zweck: 'Ein Kästchen für einen Inhalt mit Überschrift, Text und Knopf', code: KARTE },
  { key: 'kopf', name: 'Kopfleiste', zweck: 'Name der Seite und ein paar Verweise ganz oben', code: KOPF },
  { key: 'tabelle', name: 'Tabelle', zweck: 'Zeilen mit Spalten, zum Beispiel eine Speisekarte oder Preise', code: TABELLE },
  { key: 'formular', name: 'Formular', zweck: 'Felder zum Ausfüllen mit einem Absendeknopf', code: FORMULAR },
  { key: 'kennzahlen', name: 'Kennzahlen', zweck: 'Drei Zahlen mit kurzer Erklärung nebeneinander', code: KENNZAHLEN },
  { key: 'reiter', name: 'Reiter', zweck: 'Mehrere Ansichten, von denen eine gewählt ist', code: REITER },
  { key: 'hinweis', name: 'Hinweis', zweck: 'Ein farbiges Kästchen für eine wichtige Bemerkung', code: HINWEIS },
];
