// Das Whiteboard als eigene Fläche: Formen, Zettel, Pfeile und Bereiche liegen hier als reine Daten.
// Gezeichnet wird in ArtefaktBoard.tsx, gespeichert in artefaktBoardSpeichern.ts. Damit lässt sich alles
// ohne Browser prüfen: Verschieben, Größe ändern, Ebenen tauschen, Rückgängig über einen Verlauf.
// Grundsatz wie bei den Artefakten: Das Board ist eine Skizze. Es wird gespeichert und kann als Auftrag
// in den Chat gehen; der Quelltext einer Seite ändert sich dadurch nie von selbst.

export type BoardArt = 'zettel' | 'text' | 'rechteck' | 'ellipse' | 'pfeil' | 'rahmen' | 'linie' | 'stift';
export type BoardElement = {
  id: string; art: BoardArt; x: number; y: number; w: number; h: number;
  text?: string; farbe?: string; fuellung?: string; schrift?: number; dicke?: number;
  // Beim Stift: die Punkte als flache Liste [x1,y1,x2,y2,…], gemessen vom eigenen linken oberen Rand.
  punkte?: number[];
};
export type Punkt = { x: number; y: number };
export type Board = { titel: string; breite: number; hoehe: number; grund?: string; elemente: BoardElement[] };
// Wie es um das Speichern steht; die Anzeige im Kopf richtet sich danach.
export type BoardStand = 'ruhe' | 'speichert' | 'gesichert' | 'fehler';

// Achterraster wie in der Leinwand; die kleinste Kante, damit nichts auf null zusammenfällt.
export const RASTER = 8;
export const KLEIN = 24;
const MAX = 50;

export const ARTEN: { key: BoardArt; name: string; taste: string }[] = [
  { key: 'zettel', name: 'Zettel', taste: 'z' },
  { key: 'text', name: 'Text', taste: 't' },
  { key: 'rechteck', name: 'Rechteck', taste: 'r' },
  { key: 'ellipse', name: 'Ellipse', taste: 'o' },
  { key: 'pfeil', name: 'Pfeil', taste: 'p' },
  { key: 'linie', name: 'Linie', taste: 'l' },
  { key: 'rahmen', name: 'Bereich', taste: 'b' },
  { key: 'stift', name: 'Stift', taste: 's' },
];

export function rasten(v: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n / RASTER) * RASTER : 0;
}

export function leeresBoard(titel = 'Whiteboard'): Board {
  return { titel: String(titel || 'Whiteboard'), breite: 1600, hoehe: 1000, grund: '#ffffff', elemente: [] };
}

// Eine neue Kennung, die im Board noch nicht vorkommt. Ein laufender Zähler sorgt dafür, dass auch
// zwei Elemente ohne bekannte Liste nicht dieselbe Kennung bekommen.
let lauf = 0;
export function neueId(liste: BoardElement[]): string {
  const da = new Set(liste.map((e) => e.id));
  let id = '';
  do { id = 'e' + (++lauf); } while (da.has(id));
  return id;
}

const VORGABEN: Record<BoardArt, Partial<BoardElement>> = {
  zettel: { w: 176, h: 176, text: 'Neuer Zettel', fuellung: '#fde68a', farbe: '#78350f', schrift: 15 },
  text: { w: 260, h: 48, text: 'Text', fuellung: 'transparent', farbe: '#0f172a', schrift: 18 },
  rechteck: { w: 200, h: 120, fuellung: '#ffffff', farbe: '#334155' },
  ellipse: { w: 200, h: 120, fuellung: '#ffffff', farbe: '#334155' },
  pfeil: { w: 0, h: 0, farbe: '#0f172a' },
  linie: { w: 0, h: 0, farbe: '#0f172a' },
  rahmen: { w: 340, h: 240, text: 'Bereich', fuellung: 'transparent', farbe: '#94a3b8' },
  stift: { w: 0, h: 0, farbe: '#0f172a', dicke: 3 },
};

// Ein neues Element an der Stelle, an der die Maus gedrückt wurde. Pfeil und Linie beginnen bei null
// und wachsen beim Ziehen mit.
export function neuesElement(art: BoardArt, x: number, y: number, liste: BoardElement[] = []): BoardElement {
  const v = VORGABEN[art] || VORGABEN.rechteck;
  const el: BoardElement = { id: neueId(liste), art, x: rasten(x), y: rasten(y), w: v.w || 0, h: v.h || 0 };
  if (v.text != null) el.text = v.text;
  if (v.farbe) el.farbe = v.farbe;
  if (v.fuellung) el.fuellung = v.fuellung;
  if (v.schrift) el.schrift = v.schrift;
  if (v.dicke) el.dicke = v.dicke;
  if (art === 'stift') el.punkte = [];
  return el;
}

// Pfeil und Linie dürfen auch nach links oder oben gezogen werden: negative Breiten werden umgedreht.
export function normalisiere(el: BoardElement): BoardElement {
  const o = { ...el };
  if (o.w < 0) { o.x += o.w; o.w = -o.w; }
  if (o.h < 0) { o.y += o.h; o.h = -o.h; }
  if (o.art === 'pfeil' || o.art === 'linie' || o.art === 'stift') { o.w = Math.max(1, o.w); o.h = Math.max(1, o.h); }
  else { o.w = Math.max(KLEIN, o.w); o.h = Math.max(KLEIN, o.h); }
  return o;
}

// Verschieben. Ohne Raster (rast = 0) läuft es weich mit, mit Raster springt es in Acht-Pixel-Schritten.
export function schiebe(el: BoardElement, dx: number, dy: number, rast = RASTER): BoardElement {
  const x = rast ? rasten(el.x + dx) : Math.round(el.x + dx);
  const y = rast ? rasten(el.y + dy) : Math.round(el.y + dy);
  return { ...el, x, y };
}

// Die acht Griffe: Ecken und Kantenmitten.
export type Griff = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const GRIFFE: Griff[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

// Größe ändern an einem Griff. Die gegenüberliegende Seite bleibt stehen, die kleinste Kante wird gehalten.
export function groesse(el: BoardElement, griff: Griff, dx: number, dy: number, rast = RASTER): BoardElement {
  const o = { ...el };
  // Gerastet wird der Weg der Maus, nicht die Kante: So bleibt die gegenüberliegende Seite genau
  // stehen und die Größe ändert sich in Achter-Schritten.
  if (rast) { dx = rasten(dx); dy = rasten(dy); }
  const x0 = el.x, y0 = el.y, r0 = el.x + el.w, u0 = el.y + el.h;
  let x = x0, y = y0, r = r0, u = u0;
  if (griff.includes('w')) x = x0 + dx;
  if (griff.includes('e')) r = r0 + dx;
  if (griff.includes('n')) y = y0 + dy;
  if (griff.includes('s')) u = u0 + dy;
  const min = el.art === 'pfeil' || el.art === 'linie' || el.art === 'stift' ? 1 : KLEIN;
  if (r - x < min) { if (griff.includes('w')) x = r - min; else r = x + min; }
  if (u - y < min) { if (griff.includes('n')) y = u - min; else u = y + min; }
  return { ...o, x, y, w: r - x, h: u - y };
}

export function hinzu(b: Board, el: BoardElement): Board {
  return { ...b, elemente: [...b.elemente, normalisiere(el)].slice(-MAX * 4) };
}

export function ersetze(b: Board, el: BoardElement): Board {
  return { ...b, elemente: b.elemente.map((x) => (x.id === el.id ? el : x)) };
}

export function entferne(b: Board, id: string): Board {
  return { ...b, elemente: b.elemente.filter((x) => x.id !== id) };
}

export function finde(b: Board, id: string): BoardElement | null {
  return b.elemente.find((x) => x.id === id) || null;
}

// Ebenen: Das zuletzt gezeichnete Element liegt oben. Die Liste zeigt sie deshalb umgekehrt an.
export function hoch(b: Board, id: string): Board {
  const i = b.elemente.findIndex((x) => x.id === id);
  if (i < 0 || i === b.elemente.length - 1) return b;
  const l = b.elemente.slice(); [l[i], l[i + 1]] = [l[i + 1], l[i]];
  return { ...b, elemente: l };
}

export function runter(b: Board, id: string): Board {
  const i = b.elemente.findIndex((x) => x.id === id);
  if (i <= 0) return b;
  const l = b.elemente.slice(); [l[i], l[i - 1]] = [l[i - 1], l[i]];
  return { ...b, elemente: l };
}

const NAMEN: Record<BoardArt, string> = {
  zettel: 'Zettel', text: 'Text', rechteck: 'Rechteck', ellipse: 'Ellipse',
  pfeil: 'Pfeil', linie: 'Linie', rahmen: 'Bereich', stift: 'Stiftstrich',
};

export function kurzText(t: string | undefined, n = 22): string {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

// Was in der Ebenenliste steht: Art und, wenn es eine Beschriftung gibt, ihr Anfang.
export function beschreibe(el: BoardElement): string {
  if (el.art === 'stift') return NAMEN.stift + ' (' + punkteVon(el).length + ' Punkte)';
  return NAMEN[el.art] + (el.text ? ': „' + kurzText(el.text) + '“' : '');
}

// --- Stift ---------------------------------------------------------------------------------
// Ein Strich wird aus der Bewegung der Maus geboren. Gespeichert werden die Punkte vom eigenen
// Ursprung aus; der Rahmen wächst mit, damit der Strich später wie jedes andere Element greifbar ist.

export function punkteVon(el: BoardElement): Punkt[] {
  const r: Punkt[] = [];
  const p = el.punkte || [];
  for (let i = 0; i + 1 < p.length; i += 2) r.push({ x: el.x + p[i], y: el.y + p[i + 1] });
  return r;
}

function rahmen(punkte: Punkt[]) {
  let l = Infinity, o = Infinity, r = -Infinity, u = -Infinity;
  for (const p of punkte) { l = Math.min(l, p.x); o = Math.min(o, p.y); r = Math.max(r, p.x); u = Math.max(u, p.y); }
  if (!punkte.length) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: Math.round(l), y: Math.round(o), w: Math.max(1, Math.round(r - l)), h: Math.max(1, Math.round(u - o)) };
}

// Ein fertiger Strich aus einer Punktfolge. Die Kennung darf von außen kommen, damit beim Zeichnen
// immer dasselbe Element wächst statt bei jeder Mausbewegung ein neues zu entstehen.
export function stiftAus(punkte: Punkt[], liste: BoardElement[] = [], farbe = '#0f172a', dicke = 3, id = ''): BoardElement {
  const k = rahmen(punkte);
  const flach: number[] = [];
  for (const p of punkte) { flach.push(Math.round(p.x) - k.x, Math.round(p.y) - k.y); }
  return { id: id || neueId(liste), art: 'stift', ...k, farbe, dicke, punkte: flach };
}

// Einen weiteren Punkt anhängen. Geht die Maus über den bisherigen Rahmen hinaus, wandert der
// Ursprung mit und alle alten Punkte werden entsprechend verschoben.
export function stiftPunkt(el: BoardElement, x: number, y: number): BoardElement {
  const alt = punkteVon(el);
  alt.push({ x: Math.round(x), y: Math.round(y) });
  return stiftAus(alt, [], el.farbe, el.dicke, el.id);
}

// Der Weg für die Anzeige (SVG-Pfad im eigenen Koordinatenraum). Kurze Striche mit einem Punkt
// bekommen einen winzigen Haken, sonst wäre nichts zu sehen.
export function pfad(el: BoardElement): string {
  const p = el.punkte || [];
  if (p.length < 4) return p.length === 2 ? 'M ' + p[0] + ' ' + p[1] + ' l 0.5 0.5' : '';
  let d = 'M ' + p[0] + ' ' + p[1];
  for (let i = 2; i + 1 < p.length; i += 2) d += ' L ' + p[i] + ' ' + p[i + 1];
  return d;
}

// Feste JSON-Form für die Datenbank. Zahlen werden gerundet, damit kleine Zitterbewegungen keine
// neuen Fassungen erzeugen.
export function schreiben(b: Board): string {
  const elemente = (b.elemente || []).map((e) => ({
    id: String(e.id), art: e.art, x: Math.round(e.x), y: Math.round(e.y),
    w: Math.round(e.w), h: Math.round(e.h),
    ...(e.text != null ? { text: String(e.text) } : {}),
    ...(e.farbe ? { farbe: String(e.farbe) } : {}),
    ...(e.fuellung ? { fuellung: String(e.fuellung) } : {}),
    ...(e.schrift ? { schrift: Math.round(e.schrift) } : {}),
    ...(e.dicke ? { dicke: Math.round(e.dicke) } : {}),
    ...(e.punkte && e.punkte.length ? { punkte: e.punkte.map((n) => Math.round(n)) } : {}),
  }));
  return JSON.stringify({ v: 1, titel: b.titel, breite: b.breite, hoehe: b.hoehe, grund: b.grund, elemente });
}

// Gelesen wird mit Vorsicht: Alte oder fremde Daten sollen die Fläche nicht lahmlegen.
export function lesen(code: string): Board {
  let roh: any = null;
  try { roh = JSON.parse(String(code || '')); } catch { roh = null; }
  if (!roh || typeof roh !== 'object') return leeresBoard();
  const b = leeresBoard(String(roh.titel || 'Whiteboard'));
  b.breite = zahl(roh.breite, 1600, 400, 6000);
  b.hoehe = zahl(roh.hoehe, 1000, 300, 6000);
  b.grund = /^#[0-9a-f]{3,8}$/i.test(String(roh.grund || '')) ? String(roh.grund) : '#ffffff';
  const liste: BoardElement[] = [];
  (Array.isArray(roh.elemente) ? roh.elemente : []).slice(0, 400).forEach((e: any, i: number) => {
    if (!e || !ARTEN.some((a) => a.key === e.art)) return;
    const el: BoardElement = {
      id: String(e.id || 'e' + (i + 1)), art: e.art,
      x: zahl(e.x, 0, -8000, 8000), y: zahl(e.y, 0, -8000, 8000),
      w: zahl(e.w, 120, 1, 8000), h: zahl(e.h, 80, 1, 8000),
    };
    if (e.text != null) el.text = String(e.text).slice(0, 4000);
    if (/^#[0-9a-f]{3,8}$/i.test(String(e.farbe || ''))) el.farbe = String(e.farbe);
    if (/^#[0-9a-f]{3,8}$/i.test(String(e.fuellung || '')) || e.fuellung === 'transparent') el.fuellung = String(e.fuellung);
    if (e.schrift) el.schrift = zahl(e.schrift, 16, 8, 96);
    if (e.dicke) el.dicke = zahl(e.dicke, 3, 1, 40);
    if (Array.isArray(e.punkte)) {
      el.punkte = e.punkte.filter((n: any) => Number.isFinite(Number(n))).slice(0, 6000).map((n: any) => Math.round(Number(n)));
    }
    liste.push(el);
  });
  b.elemente = liste;
  return b;
}

function zahl(v: any, aus: number, min: number, max: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : aus;
}

// Der Weg vom Board in den Chat: eine Skizze wird als Auftrag beschrieben, damit der Agent daraus
// einen sauberen Entwurf bauen kann. Die Lage in Worten hilft, ohne dass ein Bild nötig wäre.
export function alsAuftrag(b: Board, zusatz = ''): string {
  const z: string[] = [];
  z.push('Bitte baue aus dieser Skizze auf dem Whiteboard «' + b.titel + '» einen sauberen Entwurf.');
  z.push('Schreibe das Ergebnis als Artefakt-Block mit dem Titel „' + b.titel + '“, damit es hier als Vorschau erscheint.');
  z.push('');
  z.push('Fläche: ' + b.breite + ' × ' + b.hoehe + ' Pixel. Oben links ist 0,0.');
  z.push('');
  if (b.elemente.length) {
    z.push('## Was auf dem Board steht');
    z.push('');
    for (const e of b.elemente) {
      const lage = 'bei x ' + Math.round(e.x) + ', y ' + Math.round(e.y) + ', ' + Math.round(e.w) + ' × ' + Math.round(e.h) + ' px';
      if (e.art === 'stift') {
        const p = punkteVon(e);
        const anfang = p[0], ende = p[p.length - 1];
        const von = anfang ? ' von (' + Math.round(anfang.x) + ',' + Math.round(anfang.y) + ')' : '';
        const bis = ende ? ' bis (' + Math.round(ende.x) + ',' + Math.round(ende.y) + ')' : '';
        z.push('- Stiftstrich mit ' + p.length + ' Punkten' + von + bis + ', Rahmen ' + lage);
      } else {
        z.push('- ' + NAMEN[e.art] + (e.text ? ' „' + kurzText(e.text, 120) + '“' : '') + ' ' + lage);
      }
    }
    z.push('');
  }
  if (zusatz.trim()) { z.push('## Dazu'); z.push(''); z.push(zusatz.trim()); z.push(''); }
  z.push('## Regeln');
  z.push('');
  z.push('- Die Anordnung der Skizze übernehmen: was links steht, steht links; was untereinander steht, bleibt untereinander.');
  z.push('- Aus den Strichen eine echte Oberfläche machen: echte Abstände, lesbare Schrift, stimmige Farben statt der Skizzenfarben.');
  z.push('- Erfundene Beispieldaten dürfen ergänzt werden, wo die Skizze nur Stichworte nennt.');
  z.push('- Die Skizze selbst nicht mitbauen; sie ist die Vorlage, nicht das Ergebnis.');
  return z.join('\n');
}

// Der Zusatz für «Skizze aufräumen»: Der Agent soll die Striche deuten, nicht abzeichnen.
export const AUFRAEUMEN = 'Die Freihandstriche sind eine grobe Skizze. Erkenne, was gemeint ist – Kästen als Bereiche, Pfeile als Richtungen, Gekritzeltes als Beschriftung – und setze es als saubere Oberfläche um.';
