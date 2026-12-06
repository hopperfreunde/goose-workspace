/* Clientseitige Nachrichtenwarteschlange.
   Nachrichten werden je Chat gesammelt und erst beim naechsten Abholen (Polling) an den Agenten
   zugestellt. Shift+Enter stellt sofort zu. Die Reihenfolge bleibt erhalten, jede Nachricht hat eine
   feste Kennung und wird hoechstens einmal zugestellt. Jeder Chat hat seine eigene Warteschlange.

   Nichts darf verschwinden, was nicht ausdruecklich geloescht oder zugestellt wurde. Deshalb:
   - Der Browserspeicher wird vor jedem Sichern mit dem Stand der anderen Registerkarten zusammengefuehrt.
     Zwei offene Fenster ueberschreiben sich damit nicht mehr gegenseitig.
   - Zugestellte und geloeschte Nachrichten hinterlassen eine Kennung (Grabstein), damit sie nicht aus
     einer alten Kopie wieder auftauchen.
   - Wird der Speicher zu voll (grosse Bilder), bleiben wenigstens die Nachrichten erhalten; die
     Bilddaten fallen weg und der Nutzer wird darauf hingewiesen.
   - Eine Nachricht, die gerade von Hand zugestellt wird, wird belegt, damit der Takt sie nicht
     gleichzeitig ein zweites Mal schickt. */

/* Clientseitige Nachrichtenwarteschlange.
   Nachrichten werden je Chat gesammelt und erst beim naechsten Abholen (Polling) an den Agenten
   zugestellt. Shift+Enter stellt sofort zu. Die Reihenfolge bleibt erhalten, jede Nachricht hat eine
   feste Kennung und wird hoechstens einmal zugestellt. Jeder Chat hat seine eigene Warteschlange.

   Nichts darf verschwinden, was nicht ausdruecklich geloescht oder zugestellt wurde. Deshalb:
   - Der Browserspeicher wird vor jedem Sichern mit dem Stand der anderen Registerkarten zusammengefuehrt.
     Zwei offene Fenster ueberschreiben sich damit nicht mehr gegenseitig.
   - Zugestellte und geloeschte Nachrichten hinterlassen eine Kennung (Grabstein), damit sie nicht aus
     einer alten Kopie wieder auftauchen.
   - Wird der Speicher zu voll (grosse Bilder), bleiben wenigstens die Nachrichten erhalten; die
     Bilddaten fallen weg und der Nutzer wird darauf hingewiesen.
   - Eine Nachricht, die gerade von Hand zugestellt wird, wird belegt, damit der Takt sie nicht
     gleichzeitig ein zweites Mal schickt.
   Wie der Stand im Browserspeicher aussieht, steht in warteschlangeSpeicher.ts. */

import { BELEG_MS, MAX_ERLEDIGT, SPEICHER, leseStand, schreibeStand, taktSekunden, type Beleg, type Stand, type WartendeNachricht } from './warteschlangeSpeicher';
export { taktSekunden, setzeTaktSekunden } from './warteschlangeSpeicher';
export type { WartendeNachricht } from './warteschlangeSpeicher';

const KENNUNG = 'tab' + Math.random().toString(36).slice(2, 8);

export class Warteschlange {
  private q: Record<string, WartendeNachricht[]> = {};
  private erledigt = new Set<string>();
  private belege: Record<string, Beleg> = {};
  private zugestellt = new Set<string>();
  // Nachrichten, die in diesem Fenster gerade zugestellt werden. Ein Klick auf «Direkt senden» darf dieselbe
  // Nachricht nicht ein zweites Mal schicken, waehrend der Takt sie schon abgibt.
  private inArbeit = new Set<string>();
  private letzteMeldung: Record<string, string> = {};
  private laeuft: Record<string, boolean> = {};
  private speicherWarnung = false;
  private timer: any = null;
  private zustellen: (chatId: string, n: WartendeNachricht) => Promise<any>;
  private melden: (text: string) => void;
  private aendern: () => void;

  constructor(zustellen: (chatId: string, n: WartendeNachricht) => Promise<any>, melden: (text: string) => void, aendern: () => void) {
    this.zustellen = zustellen; this.melden = melden; this.aendern = aendern;
    this.laden();
    this.horchen();
  }

  // Warteschlange aus dem Browserspeicher holen, damit ein Neuladen die Nachrichten nicht verliert
  private laden() {
    const s = leseStand();
    if (!s) return;
    this.q = s.q; this.erledigt = new Set(s.erledigt); this.belege = s.belege;
  }

  // Stand fuer den Speicher bauen; ohneBilder laesst die Bilddaten weg (sie sprengen sonst die Groesse)
  private bauen(ohneBilder = false): Stand {
    const q: Record<string, WartendeNachricht[]> = {};
    for (const k of Object.keys(this.q)) {
      q[k] = this.q[k].map((n) => (ohneBilder && n.anhaenge
        ? { ...n, anhaenge: n.anhaenge.map((a: any) => ({ name: a?.name || '', mime: a?.mime || '', bildVerloren: true })) }
        : n));
    }
    return { v: 2, q, erledigt: [...this.erledigt].slice(-MAX_ERLEDIGT), belege: this.belege };
  }

  private sichern() {
    this.fremdesUebernehmen();
    if (schreibeStand(this.bauen())) return;
    // Zu gross, meist wegen grosser Bilder: dann ohne Bilddaten sichern, damit die Nachrichten bleiben.
    if (schreibeStand(this.bauen(true))) {
      if (!this.speicherWarnung) { this.speicherWarnung = true; this.melden('Die Warteschlange ist zu groß für den Browserspeicher. Die Nachrichten bleiben erhalten, die angehängten Bilder nicht.'); }
      return;
    }
    if (!this.speicherWarnung) { this.speicherWarnung = true; this.melden('Die Warteschlange ließ sich nicht sichern, der Browserspeicher ist voll. Nach einem Neuladen gehen wartende Nachrichten verloren.'); }
  }

  // Stand der anderen Registerkarten einarbeiten: Loeschungen uebernehmen, fremde Nachrichten ergaenzen.
  private fremdesUebernehmen(): boolean {
    const f = leseStand();
    if (!f) return false;
    let geaendert = false;
    for (const id of f.erledigt) if (!this.erledigt.has(id)) { this.erledigt.add(id); geaendert = true; }
    for (const k of Object.keys(this.q)) {
      const vorher = this.q[k].length;
      this.q[k] = this.q[k].filter((n) => !this.erledigt.has(n.id));
      if (this.q[k].length !== vorher) geaendert = true;
      if (!this.q[k].length) delete this.q[k];
    }
    for (const k of Object.keys(f.q)) for (const n of f.q[k]) {
      if (this.erledigt.has(n.id)) continue;
      if ((this.q[k] || []).some((x) => x.id === n.id)) continue;
      (this.q[k] = this.q[k] || []).push(n);
      geaendert = true;
    }
    if (geaendert) for (const k of Object.keys(this.q)) this.q[k].sort((a, b) => a.ts - b.ts);
    for (const id of Object.keys(f.belege)) {
      const eigen = this.belege[id];
      if (!eigen || f.belege[id].bis > eigen.bis) { this.belege[id] = f.belege[id]; geaendert = true; }
    }
    return geaendert;
  }

  private horchen() {
    try {
      window.addEventListener('storage', (e: any) => {
        if (e.key !== SPEICHER) return;
        if (this.fremdesUebernehmen()) this.aendern();
      });
    } catch { /* ohne Fenster (Server) gibt es nichts zu horchen */ }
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
    this.erledigt.delete(n.id);
    this.sichern(); this.aendern();
    return n;
  }

  // Eine Nachricht wieder vorn einreihen (etwa wenn das sofortige Senden nicht geklappt hat)
  zurueck(chatId: string, n: WartendeNachricht) {
    if ((this.q[chatId] || []).some((x) => x.id === n.id)) return;
    (this.q[chatId] = this.q[chatId] || []).unshift(n);
    this.erledigt.delete(n.id); delete this.belege[n.id];
    this.sichern(); this.aendern();
  }

  entfernen(chatId: string, id: string) {
    this.q[chatId] = (this.q[chatId] || []).filter((n) => n.id !== id);
    if (!this.q[chatId].length) delete this.q[chatId];
    // Grabstein: eine alte Kopie aus einer anderen Registerkarte darf die Nachricht nicht zurueckbringen.
    this.erledigt.add(id);
    while (this.erledigt.size > MAX_ERLEDIGT) this.erledigt.delete(this.erledigt.values().next().value as string);
    delete this.belege[id];
    this.sichern(); this.aendern();
  }

  // Belegen: diese Nachricht wird gerade von Hand zugestellt, der Takt soll sie in Ruhe lassen.
  belegen(id: string) {
    this.belege[id] = { tab: KENNUNG, bis: Date.now() + BELEG_MS };
    this.sichern();
  }
  freigeben(id: string) {
    if (this.belege[id] && this.belege[id].tab === KENNUNG) { delete this.belege[id]; this.sichern(); }
  }
  belegt(id: string): boolean {
    const b = this.belege[id];
    return !!b && b.bis > Date.now();
  }
  // Wird diese Nachricht gerade schon zugestellt (vom Takt hier oder in einem anderen Fenster)?
  laeuftGerade(id: string): boolean { return this.inArbeit.has(id) || this.belegt(id); }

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
        // Belegt: entweder stellt gerade eine andere Registerkarte zu oder hier laeuft ein Direktversand.
        if (this.belegt(n.id) || this.inArbeit.has(n.id)) break;
        this.belegen(n.id);
        this.inArbeit.add(n.id);
        try { await this.zustellen(chatId, n); }
        catch (e: any) {
          alle = false;
          this.freigeben(n.id);
          // Dieselbe Nachricht scheitert im Takt immer wieder am selben Grund (etwa ein Anhang waehrend
          // eines Durchgangs). Dann nur einmal melden, sonst kaeme die Meldung alle 30 Sekunden.
          const grund = e && e.message ? e.message : 'unbekannter Fehler';
          if (this.letzteMeldung[n.id] !== grund) {
            this.letzteMeldung[n.id] = grund;
            this.melden('Zustellung fehlgeschlagen, die Nachricht bleibt in der Warteschlange: ' + grund);
          }
          break;
        } finally { this.inArbeit.delete(n.id); }
        delete this.letzteMeldung[n.id];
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
