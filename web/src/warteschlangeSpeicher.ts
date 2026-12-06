/* Der Browserspeicher der Warteschlange.
   Ausgelagert aus warteschlange.ts, damit beide Dateien klein bleiben. Hier steht nur, wie der Stand
   gelesen, geprueft und geschrieben wird; das Zustellen selbst macht warteschlange.ts.

   Der gespeicherte Stand hat die Form { v: 2, q, erledigt, belege }:
   - q         die wartenden Nachrichten je Chat
   - erledigt  Grabsteine: Kennungen, die zugestellt oder geloescht sind. Eine alte Kopie aus einem anderen
               Fenster darf sie damit nicht zurueckbringen.
   - belege    Kennungen, die gerade zugestellt werden (mit Ablaufzeit), damit nicht zwei Fenster dieselbe
               Nachricht gleichzeitig schicken.

   Alte Staende (nur Chats, ohne Grabsteine) werden weiterhin gelesen. */

export type WartendeNachricht = { id: string; text: string; anhaenge?: any[]; ts: number };
export type Beleg = { tab: string; bis: number };
export type Stand = { v: 2; q: Record<string, WartendeNachricht[]>; erledigt: string[]; belege: Record<string, Beleg> };

export const SPEICHER = 'warteschlange';
const TAKT_SPEICHER = 'warteschlangeTakt';
const TAKT_STANDARD = 30; // Sekunden; der Auftrag sieht 30 bis 60 vor
// So lange gilt ein Beleg. Reicht fuer eine Zustellung mit Frist, ohne eine Nachricht dauerhaft zu sperren.
export const BELEG_MS = 45_000;
export const MAX_ERLEDIGT = 400;

// Abhol-Takt in Sekunden, einstellbar zwischen 5 und 600
export function taktSekunden(): number {
  try {
    const v = Number(localStorage.getItem(TAKT_SPEICHER));
    if (Number.isFinite(v) && v >= 5 && v <= 600) return v;
  } catch { /* ohne Speicherzugriff gilt der Standard */ }
  return TAKT_STANDARD;
}

export function setzeTaktSekunden(s: number): number {
  const v = Math.max(5, Math.min(600, Math.round(Number(s) || TAKT_STANDARD)));
  try { localStorage.setItem(TAKT_SPEICHER, String(v)); } catch { /* ohne Merken */ }
  return v;
}

// Eine brauchbare Nachricht: Kennung, Zeit und entweder Text oder wenigstens ein Anhang.
function brauchbar(n: any): boolean {
  if (!n || typeof n.id !== 'string' || !n.id) return false;
  if (!Number.isFinite(Number(n.ts))) return false;
  const text = typeof n.text === 'string' && n.text !== '';
  const anhang = Array.isArray(n.anhaenge) && n.anhaenge.length > 0;
  return text || anhang;
}

// Ein Anhang ohne Daten (etwa weil der Browserspeicher voll war) wuerde die Zustellung dauerhaft blockieren,
// weil der Server ihn als beschaedigt ablehnt. Er fliegt darum beim Laden raus; die Nachricht selbst bleibt
// und geht mit einem kurzen Hinweis hinaus.
function ohneLeereAnhaenge(n: WartendeNachricht): WartendeNachricht {
  const alle = n.anhaenge || [];
  if (!alle.length) return n;
  const gut = alle.filter((a: any) => a && typeof a.data === 'string' && a.data.length > 8);
  if (gut.length === alle.length) return n;
  const fehlen = alle.length - gut.length;
  const hinweis = '[' + (fehlen === 1 ? 'Ein Anhang wurde' : fehlen + ' Anhänge wurden') + ' nicht gespeichert und fehlt.]';
  return { ...n, anhaenge: gut.length ? gut : undefined, text: (n.text ? n.text + ' ' : '') + hinweis };
}

// Gespeicherten Stand lesen; alte Staende (nur Chats) werden mit uebernommen.
export function leseStand(): Stand | null {
  try {
    const roh = localStorage.getItem(SPEICHER);
    if (!roh) return null;
    const j = JSON.parse(roh);
    const s: Stand = { v: 2, q: {}, erledigt: [], belege: {} };
    if (j && j.v === 2 && j.q && typeof j.q === 'object') {
      for (const k of Object.keys(j.q)) if (Array.isArray(j.q[k])) s.q[k] = j.q[k].filter(brauchbar).map(ohneLeereAnhaenge);
      if (Array.isArray(j.erledigt)) s.erledigt = j.erledigt.filter((x: any) => typeof x === 'string');
      if (j.belege && typeof j.belege === 'object') for (const k of Object.keys(j.belege)) {
        const b = j.belege[k]; if (b && Number.isFinite(Number(b.bis))) s.belege[k] = { tab: String(b.tab || ''), bis: Number(b.bis) };
      }
    } else if (j && typeof j === 'object') {
      for (const k of Object.keys(j)) if (Array.isArray(j[k])) s.q[k] = j[k].filter(brauchbar).map(ohneLeereAnhaenge);
    }
    return s;
  } catch { return null; }
}

// Schreibt den Stand. false heisst: zu gross (meist wegen Bilddaten) oder der Speicher ist voll.
export function schreibeStand(s: Stand): boolean {
  try { localStorage.setItem(SPEICHER, JSON.stringify(s)); return true; } catch { return false; }
}
