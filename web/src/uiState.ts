// Oberflaechenzustand, der ein Neuladen uebersteht: aufgeklappte Projekte und die Breiten der Leisten.
// Gespeichert wird im lokalen Speicher des Browsers. Der gilt je Adresse und damit auch fuer ein zweites
// Fenster derselben Adresse. Inhaltliches (Nachrichten, Titel, Reihenfolge, Pinning, Gesehen-Merker)
// liegt weiterhin in der Datenbank; hier steht nur die Ansicht.

const KEY = 'gw.ui';

export type UiState = {
  open: Record<string, boolean>;
  sbW: number;
  actW: number;
  // Breite des Lesers (Markdown, Vorhabenkarte), der als eigener Reiter im Seitenbereich sitzt
  docW?: number;
  // Breite der Seitenleiste im Reiter Slices (Peek Drawer), gezogen am Griff daneben
  sliceW?: number;
  actFull: boolean;
  leftHidden: boolean;
};

// Grenzen wie in den Ziehgriffen der Leisten, damit ein alter oder fremder Wert die Ansicht nicht zerlegt.
const GRENZEN = { sbW: [300, 520], actW: [240, 900], docW: [260, 900], sliceW: [260, 720] } as const;

function zahl(v: unknown, von: number, bis: number): number | null {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(bis, Math.max(von, Math.round(n)));
}

let cache: Partial<UiState> | null = null;

export function lesen(): Partial<UiState> {
  if (cache) return cache;
  const out: Partial<UiState> = {};
  try {
    const roh = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (roh && typeof roh.open === 'object' && roh.open) {
      const open: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(roh.open)) if (typeof v === 'boolean') open[k] = v;
      out.open = open;
    }
    const sb = zahl(roh?.sbW, GRENZEN.sbW[0], GRENZEN.sbW[1]); if (sb !== null) out.sbW = sb;
    const act = zahl(roh?.actW, GRENZEN.actW[0], GRENZEN.actW[1]); if (act !== null) out.actW = act;
    const dw = zahl(roh?.docW, GRENZEN.docW[0], GRENZEN.docW[1]); if (dw !== null) out.docW = dw;
    const sl = zahl(roh?.sliceW, GRENZEN.sliceW[0], GRENZEN.sliceW[1]); if (sl !== null) out.sliceW = sl;
    if (typeof roh?.actFull === 'boolean') out.actFull = roh.actFull;
    if (typeof roh?.leftHidden === 'boolean') out.leftHidden = roh.leftHidden;
  } catch { /* ohne Speicher gilt die Ansicht bis zum Neuladen */ }
  cache = out;
  return out;
}

let zeit: ReturnType<typeof setTimeout> | null = null;

// Schreibt gesammelt: waehrend des Ziehens einer Leiste aendert sich der Wert bei jeder Mausbewegung.
export function merken(teil: Partial<UiState>) {
  cache = { ...(cache || lesen()), ...teil };
  if (zeit) clearTimeout(zeit);
  zeit = setTimeout(() => {
    zeit = null;
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* zu voll oder gesperrt: Ansicht gilt bis zum Neuladen */ }
  }, 400);
}

// Nur fuer Pruefungen und ein bewusstes Zuruecksetzen.
export function vergessen() {
  cache = null;
  if (zeit) { clearTimeout(zeit); zeit = null; }
  try { localStorage.removeItem(KEY); } catch { /* nichts zu loeschen */ }
}
