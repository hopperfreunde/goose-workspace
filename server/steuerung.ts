// Nachgeschobene Nachrichten (steer) waehrend eines laufenden Durchgangs.
//
// Goose meldet Nutzernachrichten live nicht zurueck (siehe runPrompt). Eine nachgeschobene Nachricht bleibt
// deshalb unsichtbar: aus der Warteschlange ist sie raus, im Verlauf taucht sie nie auf. Sie wird hier sofort
// selbst eingetragen. Ein paar Sekunden spaeter meldet Goose sie aber doch zurueck, mit eigener messageId und
// dem Kennzeichen _meta.goose.steer. Diese Rueckmeldung darf den Eintrag nicht verdoppeln, darum der Abgleich.
import crypto from 'node:crypto';
import { ohneVorspann } from './nachschub.ts';

// Nur so lange nach dem Eintragen gilt ein Treffer als dieselbe Nachricht. Danach ist es ein neuer Beitrag.
const FENSTER_MS = 120_000;
// So weit zurueck wird gesucht. Die Rueckmeldung kommt nach Sekunden, nicht nach hunderten Ereignissen.
const TIEFE = 200;

export type Umgebung = {
  events: (chatId: string) => any[];
  broadcast: (nachricht: any) => void;
  pushChat: (chatId: string) => void;
  trim: (events: any[]) => void;
};

// Den schon vorhandenen lokalen Eintrag zu einer nachgeschobenen Nachricht finden (null, wenn keiner da ist).
export function lokaleNachricht(events: any[], text: string, createdMs = 0): any | null {
  const gleich = String(text || '').trim();
  if (!gleich) return null;
  const ab = Math.max(0, events.length - TIEFE);
  for (let i = events.length - 1; i >= ab; i--) {
    const e = events[i];
    if (e?.sessionUpdate !== 'user_message_chunk' || e?.content?.type !== 'text') continue;
    if (!String(e.messageId || '').startsWith('local-') || e._bestaetigt) continue;
    if (String(e.content.text || '').trim() !== gleich) continue;
    if (createdMs && Number(e.ts) && Math.abs(Number(e.ts) - createdMs) >= FENSTER_MS) continue;
    return e;
  }
  return null;
}

// Rueckmeldung von Goose zu einer nachgeschobenen Nachricht: true heisst «ist schon eingetragen, nicht anzeigen».
export function uebernehmen(u: Umgebung, chatId: string, ev: any): boolean {
  if (ev?.sessionUpdate !== 'user_message_chunk' || typeof ev.content?.text !== 'string') return false;
  // Der Vorspann ist eine Anweisung an den Agenten, kein Text des Nutzers: er wird hier aus jeder
  // Nutzernachricht entfernt, die Goose zurueckmeldet oder aus dem Verlauf nachlaedt. Erst danach wird
  // verglichen, sonst faellt der Abgleich mit dem lokalen Eintrag aus und der Vorspann steht im Chat.
  ev.content.text = ohneVorspann(ev.content.text);
  if (!ev?._meta?.goose?.steer) return false;
  const lokal = lokaleNachricht(u.events(chatId), ev.content.text, Number(ev._meta.goose.created || 0) * 1000);
  if (!lokal) return false;
  bestaetigen(lokal, String(ev.messageId || ''));
  return true;
}

// Den lokalen Eintrag als von Goose bestaetigt kennzeichnen: er bleibt stehen, die Rueckmeldung entfaellt.
export function bestaetigen(lokal: any, steerId: string): void {
  if (!lokal) return;
  lokal._bestaetigt = true;
  lokal._steuerId = String(steerId || '');
}

// Wurde derselbe Text gerade eben schon eingetragen (von Goose zurueckgemeldet)? Dann nicht noch einmal.
function vorKurzemGesehen(events: any[], text: string): boolean {
  const jetzt = Date.now();
  return events.slice(-20).some((e: any) => e?.sessionUpdate === 'user_message_chunk' && e?.content?.type === 'text'
    && String(e.content.text || '').trim() === text && Number(e.ts) > 0 && jetzt - Number(e.ts) < 5000);
}

// Die nachgeschobene Nachricht als Nutzernachricht in den Verlauf eintragen.
export function merken(u: Umgebung, chatId: string, text: string): void {
  const gleich = String(text || '').trim();
  if (gleich && vorKurzemGesehen(u.events(chatId), gleich)) return;
  const ev = { sessionUpdate: 'user_message_chunk', content: { type: 'text', text }, messageId: 'local-' + crypto.randomUUID(), ts: Date.now() };
  const liste = u.events(chatId);
  liste.push(ev);
  u.trim(liste);
  u.broadcast({ type: 'event', chatId, ev });
  u.pushChat(chatId);
}
