// Das Whiteboard in der Datenbank: Es liegt in derselben Sammlung wie die Artefakte, nur mit der Art «board».
// Der Inhalt ist die feste JSON-Form aus artefaktBoardDaten.ts. Beim Bearbeiten wird derselbe Eintrag fortgeschrieben,
// damit nicht bei jedem Tastendruck eine neue Fassung entsteht; auf Wunsch legt «Fassung» eine daneben an.
import { api } from './api';
import { leeresBoard, type Board } from './artefaktBoardDaten';
import { lesen, schreiben } from './artefaktBoardForm';
import type { Artefakt } from './artefaktModell';

// Ohne Chat (Bibliothek ohne ausgewählten Chat) landen Boards unter dieser Kennung.
export const OHNE_CHAT = 'whiteboards';

export type BoardDaten = { id: string; key: string; chat_id: string; faellung: number; board: Board };

// Der Schlüssel bleibt über alle Fassungen gleich; die Zeit macht ihn eindeutig.
export function neuerSchluessel(): string {
  return 'board-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1296).toString(36);
}

export async function boardNeu(o: { chatId: string | null; projektId: string | null; titel?: string }): Promise<BoardDaten> {
  const board = leeresBoard(o.titel || 'Whiteboard');
  const key = neuerSchluessel();
  const chat = o.chatId || OHNE_CHAT;
  const r = await api<{ ids: string[] }>('/api/artefakte', {
    body: { chatId: chat, projektId: o.projektId, artefakte: [{ chat_id: chat, project_id: o.projektId, key, titel: board.titel, faellung: 1, art: 'board', code: schreiben(board) }] },
  });
  return { id: String(r?.ids?.[0] || ''), key, chat_id: chat, faellung: 1, board };
}

// Fortschreiben: derselbe Eintrag bekommt den neuen Inhalt. Gibt die Zeit des Servers zurück.
export async function boardSpeichern(o: { id: string; board: Board }): Promise<string> {
  if (!o.id) throw new Error('Dieses Board hat noch keinen Platz in der Datenbank');
  await api('/api/artefakte/' + encodeURIComponent(o.id), { method: 'PUT', body: { code: schreiben(o.board), titel: o.board.titel, art: 'board' } });
  return new Date().toISOString();
}

// Eine neue Fassung daneben: die alte bleibt zum Vergleich erhalten.
export async function boardFassung(o: BoardDaten): Promise<BoardDaten> {
  const chat = o.chat_id;
  const r = await api<{ ids: string[] }>('/api/artefakte', {
    body: { chatId: chat, artefakte: [{ chat_id: chat, project_id: null, key: o.key, titel: o.board.titel, faellung: o.faellung + 1, art: 'board', code: schreiben(o.board) }] },
  });
  return { ...o, id: String(r?.ids?.[0] || o.id), faellung: o.faellung + 1 };
}

// Ein Board aus der Bibliothek auf die Fläche holen: die gewählte Fassung lesen, Kennung mitnehmen.
export function boardAusArtefakt(a: Artefakt, nr: number, chatId = ''): BoardDaten | null {
  const f = a.fassungen.find((x) => x.nr === nr) || a.fassungen[a.fassungen.length - 1];
  if (!f) return null;
  return { id: String(f.id || ''), key: a.key, chat_id: chatId, faellung: f.nr, board: lesen(f.code) };
}
