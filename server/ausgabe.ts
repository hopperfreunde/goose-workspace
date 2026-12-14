// Ausgabe einer Vorschau als PDF oder PNG. Gerendert wird in einem eigenen Wegwerf-Browser: dort gilt
// dasselbe HTML wie in der Vorschau, nur ohne die Skripte zum Mitmachen und Gestalten.
// Einmal immer nur eine Ausgabe: Zwei gleichzeitige Fenster würden nur Speicher kosten.
import { WorkspaceBrowser } from './browser.ts';

export type Papier = 'folien' | 'a4' | 'breit';

const FOLIE = { breite: 1280, hoehe: 720 };
const A4 = { breite: 794, hoehe: 1123 }; // 210 × 297 mm bei 96 dpi

const zahl = (v: unknown, min: number, max: number, ersatz: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : ersatz;
};

let reihe: Promise<unknown> = Promise.resolve();
// Ausgaben nacheinander abarbeiten: der nächste Auftrag wartet, bis der Browser des vorigen zu ist.
function nacheinander<T>(f: () => Promise<T>): Promise<T> {
  const r = reihe.then(f, f);
  reihe = r.catch(() => { /* ein Fehler hält die Reihe nicht auf */ });
  return r;
}

// Seite setzen, warten, messen, aufnehmen – und den Browser in jedem Fall wieder schließen.
async function mitSeite<T>(fenster: { breite: number; hoehe: number }, html: string, tun: (b: WorkspaceBrowser) => Promise<T>): Promise<T> {
  const b = new WorkspaceBrowser({ headless: true, breite: fenster.breite, hoehe: fenster.hoehe });
  try {
    await b.start();
    await b.seiteSetzen(html);
    await b.warteFertig(9000);
    return await tun(b);
  } finally {
    await b.stop().catch(() => { /* Browser schließt sich beim nächsten Lauf von selbst */ });
  }
}

// PDF: Folien kommen randlos auf 1280 × 720 (eine Folie je Seite), alles andere auf A4 hochkant.
export function alsPdf(html: string, o: { papier?: Papier; breite?: number; hoehe?: number } = {}): Promise<Buffer> {
  const papier = o.papier === 'folien' || o.papier === 'breit' ? o.papier : 'a4';
  const mass = papier === 'folien' ? FOLIE
    : papier === 'breit' ? { breite: zahl(o.breite, 600, 1600, 1024), hoehe: zahl(o.hoehe, 600, 1600, 800) }
      : A4;
  return nacheinander(() => mitSeite(mass, html, (b) => b.pdf({ ...mass, cssSeite: papier === 'folien' })));
}

// PNG: die ganze Seite als ein Bild. «maxHoehe» hält lange Seiten im Rahmen, «skala» macht das Bild schärfer.
export function alsPng(html: string, o: { breite?: number; hoehe?: number; maxHoehe?: number; skala?: number } = {}): Promise<{ bild: Buffer; breite: number; hoehe: number }> {
  const fenster = { breite: zahl(o.breite, 320, 2000, 1024), hoehe: zahl(o.hoehe, 240, 2000, 800) };
  const maxHoehe = zahl(o.maxHoehe, 240, 20000, 12000);
  const skala = o.skala === 2 ? 2 : 1;
  return nacheinander(() => mitSeite(fenster, html, (b) => b.ganzesBild(maxHoehe, skala)));
}
