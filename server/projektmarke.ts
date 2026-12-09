/** Projektmarke: erkennt, ob ein Ordner das Zielprojekt ist oder nur ein Nebenordner. */

import fs from 'node:fs';
import path from 'node:path';

export interface Projektmarke {
  rolle?: string;
  name?: string;
  ziel?: string;
}

export const MARKE = '.goose-projekt.json';

/** Liest die Marke im Ordner; null, wenn keine gesetzt ist. */
export function leseMarke(folder: string): Projektmarke | null {
  const datei = path.join(folder, MARKE);
  if (!fs.existsSync(datei)) return null;
  try {
    const roh = JSON.parse(fs.readFileSync(datei, 'utf8'));
    return roh && typeof roh === 'object' ? (roh as Projektmarke) : { rolle: 'unlesbar' };
  } catch {
    return { rolle: 'unlesbar' };
  }
}

/**
 * Liefert einen Sperrtext, wenn in diesem Ordner kein Agent starten darf.
 * Nur ausdrücklich markierte Nebenordner werden gesperrt; neue, leere Projekte
 * bleiben erlaubt, weil sie noch keine Marke haben.
 */
export function sperrgrund(folder: string): string | null {
  const marke = leseMarke(folder);
  if (!marke) return null;
  if (marke.rolle === 'nebenordner') {
    return 'Dieser Ordner ist als Nebenordner markiert, nicht als Zielprojekt.' +
      (marke.ziel ? ` Das echte Projekt liegt unter ${marke.ziel}.` : '') +
      ' Bitte dort weiterarbeiten.';
  }
  if (marke.rolle === 'unlesbar') {
    return 'Die Projektmarke .goose-projekt.json ist nicht lesbar. Bitte prüfen, welcher Ordner das Ziel ist.';
  }
  return null;
}
