// Die feste Form, in der ein Whiteboard in der Datenbank liegt. Lesen geschieht mit Vorsicht:
// Alte oder fremde Daten sollen die Fläche nicht lahmlegen.
import { ARTEN, leeresBoard, type Board, type BoardElement } from './artefaktBoardDaten.ts';

// Die feste JSON-Form. Zahlen werden gerundet, damit kleine Zitterbewegungen keine neuen Fassungen
// erzeugen.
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
