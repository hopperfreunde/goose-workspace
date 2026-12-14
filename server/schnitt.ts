// Der Schnitt in einem Chat: Alles bis hierher bleibt lesbar, geht aber nicht mehr ans Modell.
// Abgelegt in DATA/schnitte/<chatId>/<n>.json: die Ereignisse bis zum Schnitt und das Übergabeprotokoll.
// Der Chat selbst bleibt derselbe; goose bekommt eine neue Sitzung, die nur das Protokoll kennt.
import fs from 'node:fs';
import path from 'node:path';

let BASIS = '';

export function init(dir: string) {
  BASIS = path.join(dir, 'schnitte');
  fs.mkdirSync(BASIS, { recursive: true });
}

export type Stueck = { nr: number; ts: string; protokoll: string; events: any[] };

const ordner = (chatId: string) => path.join(BASIS, chatId);

export function stuecke(chatId: string): Stueck[] {
  let namen: string[] = [];
  try { namen = fs.readdirSync(ordner(chatId)).filter((n) => /^\d+\.json$/.test(n)); } catch { return []; }
  const aus: Stueck[] = [];
  for (const n of namen.sort((a, b) => Number(a.replace('.json', '')) - Number(b.replace('.json', '')))) {
    try {
      const roh = JSON.parse(fs.readFileSync(path.join(ordner(chatId), n), 'utf8'));
      aus.push({ nr: Number(roh.nr) || Number(n.replace('.json', '')), ts: String(roh.ts || ''), protokoll: String(roh.protokoll || ''), events: Array.isArray(roh.events) ? roh.events : [] });
    } catch { /* ein kaputtes Stück wird übersprungen, die anderen bleiben */ }
  }
  return aus;
}

export const letztes = (chatId: string): Stueck | null => { const s = stuecke(chatId); return s.length ? s[s.length - 1] : null; };

/** Die Ereignisse bis zum Schnitt sichern. Gibt die Nummer des Stücks zurück. */
export function ablegen(chatId: string, events: any[], protokoll: string): number {
  const alt = stuecke(chatId);
  const nr = (alt.length ? alt[alt.length - 1].nr : 0) + 1;
  const ord = ordner(chatId);
  fs.mkdirSync(ord, { recursive: true });
  fs.writeFileSync(path.join(ord, nr + '.json'), JSON.stringify({ nr, ts: new Date().toISOString(), protokoll, events }, null, 0), 'utf8');
  return nr;
}

/** Der alte Verlauf für die Anzeige: die Stücke in Reihenfolge, dazwischen je eine Trennlinie mit dem Protokoll. */
export function archiv(chatId: string): any[] {
  const aus: any[] = [];
  for (const s of stuecke(chatId)) {
    for (const e of s.events) aus.push({ ...e, alt: true });
    const t = Date.parse(s.ts) || 0;
    aus.push({
      sessionUpdate: '_schnitt', alt: true, ts: t, nummer: s.nr, protokoll: s.protokoll,
      text: 'Schnitt ' + (t ? new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''),
    });
  }
  return aus;
}

// Die neue Sitzung trägt als erste Nachricht genau das Protokoll. Es soll im Chat nicht als eigene
// Nachricht stehen (es geht nur die Maschine an). Darum wird es beim Laden wieder weggenommen.
export function ohneProtokoll(events: any[], protokoll: string): any[] {
  if (!protokoll) return events;
  const text = (e: any) => (e && e.sessionUpdate === 'user_message_chunk' && e.content?.type === 'text' ? String(e.content.text || '') : '');
  let i = 0;
  while (i < events.length && !text(events[i])) i++;
  if (i >= events.length) return events;
  let zusammen = '';
  let j = i;
  for (; j < events.length; j++) {
    const t = text(events[j]);
    if (!t) break;
    zusammen += t;
  }
  if (zusammen.trim() !== protokoll.trim()) return events;
  return events.slice(j);
}

/** Wie viele Schnitte dieser Chat hat. */
export const anzahl = (chatId: string): number => stuecke(chatId).length;
