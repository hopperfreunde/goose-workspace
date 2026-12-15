// Trennt im Koordinator-Chat zwei Sorten von Nachrichten: das Gespräch mit dem Nutzer und den Betrieb.
//
// Betrieb heißt: Der Server hat die Nachricht selbst eingeschickt – «Chat ‹X› ist fertig geworden»,
// ein nachgeholter Anstupser, eine Erinnerung. Solche Nachrichten tragen im Text eine Marke
// (gesetzt in server/betrieb.ts). Alles, was der Koordinator daraufhin tut, gehört zur selben Spur:
// die Antwort bleibt bei der Frage, die sie ausgelöst hat.
//
// Der Wortlaut der Marke steht doppelt (hier und im Server), weil Oberfläche und Server getrennt
// gebaut werden; tools/spur.test.mjs prüft die Übereinstimmung.

export const MARKE = 'Meldung aus dem Betrieb:';

export type Spur = 'chat' | 'log';

export function istBetrieb(text: string): boolean {
  return String(text || '').trimStart().startsWith(MARKE);
}

// Der Text ohne Marke, damit sie nicht zweimal dasteht.
export function ohneBetrieb(text: string): string {
  const t = String(text || '');
  const i = t.indexOf(MARKE);
  if (i < 0 || t.slice(0, i).trim()) return t;
  return t.slice(i + MARKE.length).replace(/^\s+/, '');
}

// Ordnet jedem Verlaufsteil seine Spur zu. Eine Betriebsmeldung beginnt einen Betriebsabschnitt:
// alles bis zur nächsten echten Nachricht des Nutzers läuft mit. Der Schnitt ist eine Zäsur und
// beginnt keinen neuen Abschnitt.
export function spurKarte(items: { id: string; kind: string; text?: string }[]): Map<string, Spur> {
  const karte = new Map<string, Spur>();
  let log = false;
  for (const it of items) {
    if (it.kind === 'user' && istBetrieb(String(it.text || ''))) log = true;
    else if (it.kind === 'user') log = false;
    karte.set(it.id, log ? 'log' : 'chat');
  }
  return karte;
}

// Zählt, wie viel in welcher Spur liegt – für Schalter mit Zahl.
export function spurzahlen(items: { id: string; kind: string; text?: string }[]): { chat: number; log: number } {
  const karte = spurKarte(items);
  let chat = 0; let log = 0;
  for (const s of karte.values()) { if (s === 'log') log++; else chat++; }
  return { chat, log };
}
