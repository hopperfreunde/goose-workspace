// Die Artefakt-Bibliothek: alles, was im Chat als Vorschau entstanden ist, an einer Stelle.
// Der Chat selbst hält die Blöcke in seinen Nachrichten; hier liegt je Fassung eine Zeile, damit die
// Sammlung einen Chatwechsel, ein Neuladen und ein Löschen des Chats übersteht.
// Gleicher Text wird nicht doppelt abgelegt: Erkannt wird das an einem Fingerabdruck (hash) aus dem Quelltext.
import crypto from 'node:crypto';

export type Eintrag = {
  id: string; chat_id: string; project_id: string | null; key: string; titel: string;
  faellung: number; art: string; ts: number; stern: number; hash: string;
};
export type Zeile = Eintrag & { code: string; chat_titel?: string };

// Sehr große Vorschauen würden die Datenbank aufblähen; 400 kB genügen für jede Oberfläche, die hier entsteht.
const MAX_CODE = 400_000;

export const fingerabdruck = (code: string) => crypto.createHash('sha1').update(String(code || ''), 'utf8').digest('hex');

type Speicher = {
  db: { prepare: (s: string) => { run: (...a: any[]) => any; get: (...a: any[]) => any; all: (...a: any[]) => any[] } };
  uid: () => string;
};

// Eine Fassung ablegen. Gibt es denselben Text für denselben Titel schon, wird nur die Zeit nachgezogen.
export function sichern(speicher: Speicher, e: { chat_id: string; project_id?: string | null; key: string; titel: string; faellung: number; art: string; code: string }) {
  const code = String(e.code || '').slice(0, MAX_CODE);
  if (!code.trim() || !e.chat_id) return { id: '', neu: false };
  const hash = fingerabdruck(code);
  const key = String(e.key || 'artefakt').slice(0, 120);
  const da = speicher.db.prepare('SELECT id FROM artefakte WHERE chat_id = ? AND key = ? AND hash = ?').get(e.chat_id, key, hash) as { id: string } | undefined;
  if (da) {
    speicher.db.prepare('UPDATE artefakte SET ts = ?, titel = ?, art = ? WHERE id = ?')
      .run(Date.now(), String(e.titel || 'Artefakt').slice(0, 200), String(e.art || 'html').slice(0, 20), da.id);
    return { id: da.id, neu: false };
  }
  const id = speicher.uid();
  speicher.db.prepare('INSERT INTO artefakte(id, chat_id, project_id, key, titel, faellung, art, code, ts, stern, hash) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
    .run(id, e.chat_id, e.project_id || null, key, String(e.titel || 'Artefakt').slice(0, 200), Math.max(1, Math.round(Number(e.faellung) || 1)), String(e.art || 'html').slice(0, 20), code, Date.now(), hash);
  return { id, neu: true };
}

export type Filter = { q?: string; chat?: string; project?: string; key?: string; voll?: boolean; grenze?: number };

// Die Sammlung, neueste zuerst. Ohne «voll» kommt nur der Steckbrief, nicht der Quelltext.
export function liste(speicher: Speicher, f: Filter = {}): (Eintrag | Zeile)[] {
  const wo: string[] = [];
  const werte: any[] = [];
  const q = String(f.q || '').trim();
  if (q) { wo.push('(a.titel LIKE ? OR a.key LIKE ? OR COALESCE(c.title, \'\') LIKE ?)'); const m = '%' + q + '%'; werte.push(m, m, m); }
  if (f.chat) { wo.push('a.chat_id = ?'); werte.push(f.chat); }
  if (f.project) { wo.push('a.project_id = ?'); werte.push(f.project); }
  if (f.key) { wo.push('a.key = ?'); werte.push(f.key); }
  const grenze = Math.max(1, Math.min(1000, Math.round(Number(f.grenze) || 300)));
  const spalten = f.voll ? 'a.*' : 'a.id, a.chat_id, a.project_id, a.key, a.titel, a.faellung, a.art, a.ts, a.stern, a.hash, LENGTH(a.code) AS groesse';
  const sql = 'SELECT ' + spalten + ', c.title AS chat_titel FROM artefakte a LEFT JOIN chats c ON c.id = a.chat_id'
    + (wo.length ? ' WHERE ' + wo.join(' AND ') : '') + ' ORDER BY a.stern DESC, a.ts DESC LIMIT ' + grenze;
  const zeilen = speicher.db.prepare(sql).all(...werte) as any[];
  // Fassungen eines Artefakts stehen in der Reihenfolge, in der sie entstanden sind.
  return f.voll ? (zeilen as Zeile[]).sort((x, y) => x.faellung - y.faellung) : (zeilen as Eintrag[]);
}

export function holen(speicher: Speicher, id: string): Zeile | undefined {
  return speicher.db.prepare('SELECT a.*, c.title AS chat_titel FROM artefakte a LEFT JOIN chats c ON c.id = a.chat_id WHERE a.id = ?').get(id) as Zeile | undefined;
}

export function aendern(speicher: Speicher, id: string, f: { stern?: boolean; titel?: string; code?: string; art?: string }): Zeile | undefined {
  const da = holen(speicher, id);
  if (!da) return undefined;
  if (typeof f.stern === 'boolean') speicher.db.prepare('UPDATE artefakte SET stern = ? WHERE id = ?').run(f.stern ? 1 : 0, id);
  if (typeof f.titel === 'string' && f.titel.trim()) speicher.db.prepare('UPDATE artefakte SET titel = ? WHERE id = ?').run(f.titel.trim().slice(0, 200), id);
  // Ein Whiteboard wird beim Bearbeiten fortgeschrieben: derselbe Eintrag behält seinen Platz,
  // nur Inhalt, Fingerabdruck und Zeit ziehen nach. Eine neue Fassung entsteht auf Wunsch daneben.
  if (typeof f.code === 'string' && f.code.trim()) {
    const code = f.code.slice(0, MAX_CODE);
    speicher.db.prepare('UPDATE artefakte SET code = ?, hash = ?, ts = ?, art = ? WHERE id = ?')
      .run(code, fingerabdruck(code), Date.now(), String(f.art || da.art || 'html').slice(0, 20), id);
  }
  return holen(speicher, id);
}

export function loeschen(speicher: Speicher, id: string): boolean {
  const da = holen(speicher, id);
  if (!da) return false;
  speicher.db.prepare('DELETE FROM artefakte WHERE id = ?').run(id);
  return true;
}

// Alles zu einem Titel in einem Chat: das ergibt eine Vorschau mit allen Fassungen, auch nach einem Neuladen.
export function fassungen(speicher: Speicher, chat: string, key: string): Zeile[] {
  return liste(speicher, { chat, key, voll: true }) as Zeile[];
}
