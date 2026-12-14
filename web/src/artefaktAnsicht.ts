// Die Ansicht der Leinwand als eigene Rechnung: Zurück und Vor für Zoom und Verschiebung, der Navigator
// (Übersichtskarte mit dem sichtbaren Ausschnitt) und das Vollbild.
// Hier steht kein JSX; die Anzeige machen ArtefaktBuehne.tsx und ArtefaktNavigator.tsx.

export type Versatz = { x: number; y: number };
export type Ansicht = { zoom: number; versatz: Versatz };
export type Fenster = { x: number; y: number; w: number; h: number };

// Zwei Ansichten gelten als gleich, wenn sie sich kaum unterscheiden. So sammelt ein einziger Mausradschwung
// keine zwanzig Einträge im Verlauf.
export function gleich(a: Ansicht, b: Ansicht, fein = 0.5): boolean {
  if (!a || !b) return false;
  return Math.abs(a.zoom - b.zoom) < 0.001
    && Math.abs(a.versatz.x - b.versatz.x) < fein
    && Math.abs(a.versatz.y - b.versatz.y) < fein;
}

// Einen Stand in den Verlauf legen. Der neueste steht hinten; alte fallen vorn heraus.
export function neuMerken(stapel: Ansicht[], eintrag: Ansicht, max = 40): Ansicht[] {
  const letzte = stapel[stapel.length - 1];
  if (letzte && gleich(letzte, eintrag, 1)) return stapel;
  const neu = [...stapel, { zoom: eintrag.zoom, versatz: { ...eintrag.versatz } }];
  return neu.length > Math.max(1, max) ? neu.slice(neu.length - Math.max(1, max)) : neu;
}

// Einen Schritt zurück: Der jetzige Stand wandert nach vorn, der vorige wird gezeigt.
// Gibt null zurück, wenn es nichts zurückzunehmen gibt.
export function nimmZurueck(zurueck: Ansicht[], vor: Ansicht[], jetzt: Ansicht) {
  if (!zurueck.length) return null;
  const ziel = zurueck[zurueck.length - 1];
  return { jetzt: ziel, zurueck: zurueck.slice(0, -1), vor: neuMerken(vor, jetzt) };
}

// Einen Schritt vor: nur möglich, wenn vorher zurückgenommen wurde.
export function nimmVor(zurueck: Ansicht[], vor: Ansicht[], jetzt: Ansicht) {
  if (!vor.length) return null;
  const ziel = vor[vor.length - 1];
  return { jetzt: ziel, zurueck: neuMerken(zurueck, jetzt), vor: vor.slice(0, -1) };
}

// Der Maßstab der Übersichtskarte: so groß, dass die ganze Fläche in den angebotenen Platz passt.
export function karteMasse(inhalt: { w: number; h: number }, platz: { w: number; h: number }): number {
  const w = Math.max(1, Number(inhalt.w) || 0);
  const h = Math.max(1, Number(inhalt.h) || 0);
  const k = Math.min(Math.max(20, Number(platz.w) || 0) / w, Math.max(20, Number(platz.h) || 0) / h);
  return Math.max(0.02, Math.min(1, k));
}

// Welcher Ausschnitt ist gerade zu sehen? Gemessen in der Fläche (0/0 ist die linke obere Ecke des Inhalts).
// Der Inhalt sitzt mittig in der Fläche und ist zusätzlich mit «versatz» verschoben und mit «zoom» skaliert.
export function sichtFenster(o: { platte: { w: number; h: number }; inhalt: { w: number; h: number }; zoom: number; versatz: Versatz }): Fenster {
  const z = Math.max(0.01, Number(o.zoom) || 1);
  const pw = Math.max(1, o.platte.w || 0);
  const ph = Math.max(1, o.platte.h || 0);
  const iw = Math.max(1, o.inhalt.w || 0);
  const ih = Math.max(1, o.inhalt.h || 0);
  const x0 = (-pw / 2 - o.versatz.x) / z + iw / 2;
  const x1 = (pw / 2 - o.versatz.x) / z + iw / 2;
  const y0 = (-ph / 2 - o.versatz.y) / z + ih / 2;
  const y1 = (ph / 2 - o.versatz.y) / z + ih / 2;
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

// Den sichtbaren Ausschnitt auf den Inhalt begrenzen, damit die Übersichtskarte sauber zeichnet.
export function imInhalt(f: Fenster, inhalt: { w: number; h: number }): Fenster {
  const x0 = Math.max(0, f.x);
  const y0 = Math.max(0, f.y);
  const x1 = Math.min(Math.max(1, inhalt.w), f.x + f.w);
  const y1 = Math.min(Math.max(1, inhalt.h), f.y + f.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

// Klick in die Übersichtskarte: Der angeklickte Punkt der Fläche soll in die Mitte rücken.
export function versatzFuerPunkt(o: { inhalt: { w: number; h: number }; zoom: number; punkt: { x: number; y: number } }): Versatz {
  const z = Math.max(0.01, Number(o.zoom) || 1);
  const rund = (v: number) => { const r = Math.round(v); return r === 0 ? 0 : r; };
  return {
    x: rund(-(o.punkt.x - o.inhalt.w / 2) * z),
    y: rund(-(o.punkt.y - o.inhalt.h / 2) * z),
  };
}

// Größe des Inhalts auf der Bühne: alle Fassungen nebeneinander samt Lücke.
export function inhaltMasse(anzahl: number, breite: number, hoehe: number, luecke = 20) {
  const n = Math.max(1, Math.round(anzahl) || 1);
  return { w: breite * n + luecke * (n - 1), h: Math.max(1, hoehe) };
}

// Ist das Vollbild in diesem Browser möglich? Auf dem Handy fehlt es oft.
export function vollbildMoeglich(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as any;
  return !!(el && (el.requestFullscreen || el.webkitRequestFullscreen));
}

export function imVollbild(): boolean {
  if (typeof document === 'undefined') return false;
  return !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
}

// Vollbild ein- oder ausschalten. Gibt zurück, ob es danach an ist.
export async function vollbildUmschalten(el: HTMLElement | null): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const d = document as any;
  try {
    if (imVollbild()) {
      if (d.exitFullscreen) await d.exitFullscreen();
      else if (d.webkitExitFullscreen) d.webkitExitFullscreen();
      return false;
    }
    const ziel = (el || document.documentElement) as any;
    if (ziel.requestFullscreen) await ziel.requestFullscreen();
    else if (ziel.webkitRequestFullscreen) ziel.webkitRequestFullscreen();
    else return false;
    return true;
  } catch { return imVollbild(); }
}
