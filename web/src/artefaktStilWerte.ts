// Die Eigenschaften eines Elements als reine Rechnerei: Reglergrenzen, tatsächliche Werte und die Worte, mit denen
// eine Änderung im Auftrag an den Chat steht. Kein JSX, damit sich alles prüfen lässt (tools/stil.test.mjs);
// die Anzeige macht ArtefaktEigenschaften.tsx, das Anwenden im Rahmen der Begleiter in artefaktMitarbeit.ts.
import type { Masse, Stil } from './artefaktLeinwand.ts';

export type ZahlFeld = 'abstand' | 'rand' | 'ecken' | 'rahmen' | 'schatten' | 'schrift' | 'staerke' | 'breite' | 'hoehe';
export type FarbFeld = 'farbe' | 'fuellung';
export type StilFeld = keyof Stil;
export type Ausricht = 'left' | 'center' | 'right';

export type Regler = { feld: ZahlFeld; name: string; von: number; bis: number; schritt: number };

// Reihenfolge und Grenzen der Regler im Eigenschaften-Panel. «name» steht so auch im Auftrag an den Chat.
export const REGLER: Regler[] = [
  { feld: 'abstand', name: 'Innenabstand', von: 0, bis: 64, schritt: 1 },
  { feld: 'rand', name: 'Außenabstand', von: 0, bis: 64, schritt: 1 },
  { feld: 'ecken', name: 'Ecken abrunden', von: 0, bis: 48, schritt: 1 },
  { feld: 'rahmen', name: 'Rahmenstärke', von: 0, bis: 12, schritt: 1 },
  { feld: 'schatten', name: 'Schatten', von: 0, bis: 40, schritt: 1 },
  { feld: 'schrift', name: 'Schriftgröße', von: 10, bis: 48, schritt: 1 },
  { feld: 'staerke', name: 'Schriftstärke', von: 100, bis: 900, schritt: 100 },
  { feld: 'breite', name: 'Breite', von: 40, bis: 1180, schritt: 4 },
  { feld: 'hoehe', name: 'Höhe', von: 20, bis: 1200, schritt: 4 },
];

export const FARBEN: { feld: FarbFeld; name: string }[] = [
  { feld: 'farbe', name: 'Schriftfarbe' },
  { feld: 'fuellung', name: 'Hintergrund' },
];

export const AUSRICHT: { wert: Ausricht; name: string }[] = [
  { wert: 'left', name: 'Links' },
  { wert: 'center', name: 'Mitte' },
  { wert: 'right', name: 'Rechts' },
];

// Die Reihenfolge, in der geänderte Eigenschaften genannt werden.
const REIHENFOLGE: StilFeld[] = ['abstand', 'rand', 'ecken', 'rahmen', 'schatten', 'schrift', 'staerke', 'farbe', 'fuellung', 'ausricht', 'breite', 'hoehe'];

// Ein Element ohne Angaben: Damit die Regler auch dann einen Wert zeigen, wenn der Rahmen nichts gemeldet hat.
export const LEERE_MASSE: Masse = {
  abstand: 0, ecken: 0, schrift: 16, rand: 0, rahmen: 0, schatten: 0, staerke: 400,
  farbe: '#000000', fuellung: '#ffffff', ausricht: 'left', breite: 0, hoehe: 0,
};

// Der Wert, den ein Regler zeigt: erst was eingestellt wurde, sonst was das Element tatsächlich hat.
export function zahl(stil: Stil | undefined, masse: Masse | undefined, feld: ZahlFeld): number {
  const s = stil ? stil[feld] : undefined;
  if (typeof s === 'number' && Number.isFinite(s)) return Math.round(s);
  const m = masse ? (masse as any)[feld] : undefined;
  if (typeof m === 'number' && Number.isFinite(m)) return Math.round(m);
  return feld === 'schrift' ? 16 : feld === 'staerke' ? 400 : 0;
}

// «rgb(17, 24, 39)» und «#111» werden zu «#111827», damit der Farbwähler des Browsers sie annimmt.
export function hexFarbe(v: unknown, ersatz = '#000000'): string {
  const t = String(v ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return '#' + t.slice(1).split('').map((c) => c + c).join('');
  const m = t.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const teile = m[1].split(',').map((x) => parseInt(x, 10));
    // Ganz durchsichtig zeigt der Farbwähler den Untergrund, sonst stünde dort ein irreführendes Schwarz.
    if (m[1].split(',').length >= 4 && parseFloat(m[1].split(',')[3]) === 0) return ersatz;
    if (teile.length >= 3 && teile.slice(0, 3).every((n) => Number.isFinite(n))) {
      return '#' + teile.slice(0, 3).map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('');
    }
  }
  return ersatz;
}

export function farbe(stil: Stil | undefined, masse: Masse | undefined, feld: FarbFeld): string {
  const ersatz = feld === 'fuellung' ? '#ffffff' : '#000000';
  const eigene = stil ? stil[feld] : undefined;
  if (typeof eigene === 'string' && eigene) return hexFarbe(eigene, ersatz);
  return hexFarbe(masse ? (masse as any)[feld] : undefined, ersatz);
}

export function ausrichtWert(stil: Stil | undefined, masse: Masse | undefined): Ausricht {
  const w = String((stil && stil.ausricht) || (masse && masse.ausricht) || 'left');
  return w === 'center' || w === 'right' ? w : 'left';
}

// Steht in «stil» überhaupt eine Änderung? Leere Einträge zählen nicht.
export function hatStil(stil: Stil | undefined): boolean {
  if (!stil) return false;
  return (Object.keys(stil) as StilFeld[]).some((k) => stil[k] != null && stil[k] !== '');
}

function ausrichtName(w: unknown): string {
  return w === 'center' ? 'mittig' : w === 'right' ? 'rechts' : 'links';
}

// Eine einzelne Eigenschaft in Worten: «Innenabstand 18px», «Schriftfarbe #111827», «Ausrichtung mittig».
export function wertText(feld: StilFeld, wert: unknown): string {
  if (feld === 'farbe' || feld === 'fuellung') {
    return (feld === 'farbe' ? 'Schriftfarbe ' : 'Hintergrund ') + hexFarbe(wert, feld === 'fuellung' ? '#ffffff' : '#000000');
  }
  if (feld === 'ausricht') return 'Ausrichtung ' + ausrichtName(wert);
  const r = REGLER.find((x) => x.feld === feld);
  const n = Math.round(Number(wert));
  return (r ? r.name : String(feld)) + ' ' + (Number.isFinite(n) ? n : 0) + (feld === 'staerke' ? '' : 'px');
}

// Alle gesetzten Eigenschaften in fester Reihenfolge, mit Wert.
export function aenderungen(stil: Stil | undefined): { feld: StilFeld; text: string }[] {
  if (!stil) return [];
  return (Object.keys(stil) as StilFeld[])
    .filter((k) => stil[k] != null && stil[k] !== '')
    .sort((a, b) => REIHENFOLGE.indexOf(a) - REIHENFOLGE.indexOf(b))
    .map((k) => ({ feld: k, text: wertText(k, stil[k]) }));
}

// Die Werte vor der Änderung, für dieselben Eigenschaften: «So sieht es jetzt aus».
export function ausgangswerte(stil: Stil | undefined, masse: Masse | undefined): string[] {
  if (!stil || !masse) return [];
  return aenderungen(stil).map((a) => {
    if (a.feld === 'farbe' || a.feld === 'fuellung') return wertText(a.feld, farbe(undefined, masse, a.feld));
    if (a.feld === 'ausricht') return wertText(a.feld, ausrichtWert(undefined, masse));
    return wertText(a.feld, zahl(undefined, masse, a.feld as ZahlFeld));
  });
}

// Hat ein Wert wieder den Ausgangsstand erreicht? Dann verschwindet er aus der Liste.
export function istAusgang(feld: StilFeld, wert: unknown, masse: Masse | undefined): boolean {
  if (!masse) return false;
  if (feld === 'farbe' || feld === 'fuellung') return farbe(undefined, masse, feld) === hexFarbe(wert, feld === 'fuellung' ? '#ffffff' : '#000000');
  if (feld === 'ausricht') return ausrichtWert(undefined, masse) === String(wert);
  return zahl(undefined, masse, feld as ZahlFeld) === Math.round(Number(wert));
}

// Kurzform für Listen: «Innenabstand 24px · Hintergrund #f8fafc».
export function kurzStil(stil: Stil | undefined): string {
  return aenderungen(stil).map((a) => a.text).join(' · ') || 'unverändert';
}
