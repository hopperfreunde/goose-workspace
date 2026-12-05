/* Clientseitige Nachrichtenwarteschlange.
   Nachrichten werden je Chat gesammelt und erst beim naechsten Abholen (Polling) an den Agenten
   zugestellt. Shift+Enter stellt sofort zu. Die Reihenfolge bleibt erhalten, jede Nachricht hat eine
   feste Kennung und wird hoechstens einmal zugestellt. Jeder Chat hat seine eigene Warteschlange. */

export type WartendeNachricht = { id: string; text: string; anhaenge?: any[]; ts: number };

const SPEICHER = 'warteschlange';
const TAKT_SPEICHER = 'warteschlangeTakt';
const TAKT_STANDARD = 30; // Sekunden; der Auftrag sieht 30 bis 60 vor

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

export class Warteschlange {
  private q: Record<string, WartendeNachricht[]> = {};
  private zugestellt = new Set<string>();
  private laeuft: Record<string, boolean> = {};
  private timer: any = null;
  private zustellen: (chatId: string, n: WartendeNachricht) => Promise<any>;
  private melden: (text: string) => void;
  private aendern: () => void;

  constructor(zustellen: (chatId: string, n: WartendeNachricht) => Promise<any>, melden: (text: string) => void, aendern: () => void) {
    this.zustellen = zustellen; this.melden = melden; this.aendern = aendern;
    this.laden();
  }

  // Warteschlange aus dem Browserspeicher holen, damit ein Neuladen die Nachrichten nicht verliert
  private laden() {
    try {
      const roh = localStorage.getItem(SPEICHER);
      if (!roh) return;
      const j = JSON.parse(roh);
      if (j && typeof j === 'object') for (const k of Object.keys(j)) {
        if (Array.isArray(j[k])) this.q[k] = j[k].filter((n: any) => n && typeof n.id === 'string' && typeof n.text === 'string');
      }
    } catch { /* kaputter Speicher: leer starten */ }
  }
  private sichern() {
    try { localStorage.setItem(SPEICHER, JSON.stringify(this.q)); } catch { /* zu gross: nur im Speicher halten */ }
  }

  anzahl(chatId: string): number { return (this.q[chatId] || []).length; }
  liste(chatId: string): WartendeNachricht[] { return [...(this.q[chatId] || [])]; }
  gesamt(): number { let s = 0; for (const k of Object.keys(this.q)) s += this.q[k].length; return s; }

  // Nachricht hinten anhaengen; die Reihenfolge bleibt damit erhalten
  hinzufuegen(chatId: string, text: string, anhaenge?: any[]): WartendeNachricht {
    const n: WartendeNachricht = {
      id: 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      text, anhaenge: anhaenge && anhaenge.length ? anhaenge : undefined, ts: Date.now(),
    };
    (this.q[chatId] = this.q[chatId] || []).push(n);
    this.sichern(); this.aendern();
    return n;
  }

  // Eine Nachricht wieder vorn einreihen (etwa wenn das sofortige Senden nicht geklappt hat)
  zurueck(chatId: string, n: WartendeNachricht) {
    if ((this.q[chatId] || []).some((x) => x.id === n.id)) return;
    (this.q[chatId] = this.q[chatId] || []).unshift(n);
    this.sichern(); this.aendern();
  }

  entfernen(chatId: string, id: string) {
    this.q[chatId] = (this.q[chatId] || []).filter((n) => n.id !== id);
    if (!this.q[chatId].length) delete this.q[chatId];
    this.sichern(); this.aendern();
  }

  // Sofort zustellen (Shift+Enter): alles, was fuer diesen Chat wartet, der Reihe nach abgeben
  async sofort(chatId: string): Promise<boolean> { return this.abholen(chatId); }

  // Abholen: die Warteschlange eines Chats der Reihe nach zustellen. Beim ersten Fehler wird abgebrochen,
  // damit die Reihenfolge erhalten bleibt und keine Nachricht verloren geht.
  async abholen(chatId: string): Promise<boolean> {
    if (this.laeuft[chatId]) return false;
    this.laeuft[chatId] = true;
    let alle = true;
    try {
      for (;;) {
        const n = (this.q[chatId] || [])[0];
        if (!n) break;
        if (this.zugestellt.has(n.id)) { this.entfernen(chatId, n.id); continue; }
        try { await this.zustellen(chatId, n); }
        catch (e: any) {
          alle = false;
          this.melden('Zustellung fehlgeschlagen, die Nachricht bleibt in der Warteschlange: ' + (e && e.message ? e.message : 'unbekannter Fehler'));
          break;
        }
        this.zugestellt.add(n.id);
        if (this.zugestellt.size > 500) this.zugestellt.clear();
        this.entfernen(chatId, n.id);
      }
    } finally { this.laeuft[chatId] = false; }
    return alle;
  }

  async abholenAlle(): Promise<void> {
    for (const chatId of Object.keys(this.q)) await this.abholen(chatId);
  }

  // Polling: in festem Takt alle Warteschlangen abholen
  start() {
    if (this.timer) return;
    const takt = () => { this.abholenAlle().catch(() => { /* naechster Takt versucht es erneut */ }); };
    this.timer = setInterval(takt, taktSekunden() * 1000);
    setTimeout(takt, 1500); // beim Oeffnen der App gleich einmal nachsehen
  }
  stop() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
  neuTakt() { this.stop(); this.start(); }
}
