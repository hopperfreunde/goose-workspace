// SQLite fuer Daten der App. Nachrichten speichert die App nicht, die liefert Goose.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

export type Project = { id: string; name: string; folder: string; recipe_id: string | null; sort: number; archived: number; created: string; archived_at: string | null; deleted_at: string | null; folder_gone: number };
export type Chat = {
  id: string; project_id: string | null; session_id: string | null; title: string; recipe: number; folder: string;
  sort: number; pinned: number; archived: number; created: string; archived_at: string | null; deleted_at: string | null;
  outcome: string | null; outcome_seq: number; seen_seq: number; tok_in: number; tok_out: number; run_ms: number;
};

export class Db {
  db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT NOT NULL UNIQUE, recipe_id TEXT,
        sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY, project_id TEXT REFERENCES projects(id), session_id TEXT, title TEXT NOT NULL,
        recipe INTEGER NOT NULL DEFAULT 0, folder TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0,
        pinned INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL,
        outcome TEXT, outcome_seq INTEGER NOT NULL DEFAULT 0, seen_seq INTEGER NOT NULL DEFAULT 0,
        tok_in INTEGER NOT NULL DEFAULT 0, tok_out INTEGER NOT NULL DEFAULT 0, run_ms INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS msg_usage (
        chat_id TEXT NOT NULL, message_id TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
        in_tok INTEGER NOT NULL DEFAULT 0, out_tok INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (chat_id, message_id));
      CREATE TABLE IF NOT EXISTS bilder (
        id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, message_id TEXT NOT NULL DEFAULT '',
        text_key TEXT NOT NULL DEFAULT '', datei TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL DEFAULT '', ts INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS bilder_chat ON bilder(chat_id, ts);
      CREATE TABLE IF NOT EXISTS artefakte (
        id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, project_id TEXT,
        key TEXT NOT NULL DEFAULT '', titel TEXT NOT NULL DEFAULT '', faellung INTEGER NOT NULL DEFAULT 1,
        art TEXT NOT NULL DEFAULT 'html', code TEXT NOT NULL DEFAULT '', ts INTEGER NOT NULL DEFAULT 0,
        stern INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '');
      CREATE INDEX IF NOT EXISTS artefakte_chat ON artefakte(chat_id, key, ts);
      CREATE INDEX IF NOT EXISTS artefakte_zeit ON artefakte(ts);
    `);
    // Spalten, die spaeter dazukamen
    const addCol = (t: string, col: string, def: string) => {
      const cols = (this.db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((r) => r.name);
      if (!cols.includes(col)) this.db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${def}`);
    };
    addCol('projects', 'archived_at', 'TEXT'); addCol('projects', 'deleted_at', 'TEXT'); addCol('projects', 'folder_gone', 'INTEGER NOT NULL DEFAULT 0');
    addCol('chats', 'archived_at', 'TEXT'); addCol('chats', 'deleted_at', 'TEXT');
  }
  // Token je Antwort: eine Zeile je Chat und Nachricht, damit die Zahlen ein Neuladen des Verlaufs ueberstehen.
  // seq ist die Position der Antwort im Chat und dient als Rueckfall, wenn Goose beim Laden andere Kennungen liefert.
  setMsgUsage(chatId: string, messageId: string, seq: number, input: number, output: number) {
    this.db.prepare('INSERT INTO msg_usage(chat_id, message_id, seq, in_tok, out_tok, ts) VALUES(?, ?, ?, ?, ?, ?) ON CONFLICT(chat_id, message_id) DO UPDATE SET seq = excluded.seq, in_tok = excluded.in_tok, out_tok = excluded.out_tok, ts = excluded.ts').run(chatId, messageId, seq, input, output, Date.now());
  }
  msgUsage(chatId: string): { message_id: string; seq: number; in_tok: number; out_tok: number }[] {
    return this.db.prepare('SELECT message_id, seq, in_tok, out_tok FROM msg_usage WHERE chat_id = ? ORDER BY seq').all(chatId) as { message_id: string; seq: number; in_tok: number; out_tok: number }[];
  }
  // Bilder aus dem Chat: die Datei liegt unter data/bilder/<chatId>/, die Zeile hier haelt den Textbezug fuer das Neuladen.
  addBild(b: { id: string; chat_id: string; message_id: string; text_key: string; datei: string; mime: string; name: string; ts: number }) {
    this.db.prepare('INSERT INTO bilder(id, chat_id, message_id, text_key, datei, mime, name, ts) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
      .run(b.id, b.chat_id, b.message_id, b.text_key, b.datei, b.mime, b.name, b.ts);
  }
  bilder(chatId: string): { id: string; chat_id: string; message_id: string; text_key: string; datei: string; mime: string; name: string; ts: number }[] {
    return this.db.prepare('SELECT * FROM bilder WHERE chat_id = ? ORDER BY ts').all(chatId) as any;
  }
  now() { return new Date().toISOString(); }
  uid() { return crypto.randomUUID(); }

  getSetting(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return r ? r.value : null;
  }
  setSetting(key: string, value: string) { this.db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value); }

  projects(): Project[] { return this.db.prepare('SELECT * FROM projects WHERE archived = 0 AND deleted_at IS NULL ORDER BY sort, created').all() as Project[]; }
  project(id: string): Project | undefined { return this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Project | undefined; }
  addProject(name: string, folder: string, recipeId: string | null): Project {
    const id = this.uid();
    const sort = ((this.db.prepare('SELECT MAX(sort) AS m FROM projects').get() as { m: number | null }).m ?? -1) + 1;
    this.db.prepare('INSERT INTO projects(id, name, folder, recipe_id, sort, created) VALUES(?, ?, ?, ?, ?, ?)').run(id, name, folder, recipeId, sort, this.now());
    return this.project(id)!;
  }

  renameProject(id: string, name: string) { this.db.prepare('UPDATE projects SET name = ? WHERE id = ?').run(name, id); }

  chats(): Chat[] {
    return this.db.prepare(`SELECT c.* FROM chats c LEFT JOIN projects p ON p.id = c.project_id
      WHERE c.archived = 0 AND c.deleted_at IS NULL AND (c.project_id IS NULL OR (p.archived = 0 AND p.deleted_at IS NULL))
      ORDER BY c.sort, c.created`).all() as Chat[];
  }
  // Archiv und Zuletzt gelöscht
  archivedProjects(): Project[] { return this.db.prepare('SELECT * FROM projects WHERE archived = 1 AND deleted_at IS NULL ORDER BY archived_at DESC').all() as Project[]; }
  deletedProjects(): Project[] { return this.db.prepare('SELECT * FROM projects WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').all() as Project[]; }
  deletedChats(): Chat[] {
    return this.db.prepare(`SELECT c.* FROM chats c LEFT JOIN projects p ON p.id = c.project_id
      WHERE c.deleted_at IS NOT NULL AND (c.project_id IS NULL OR p.deleted_at IS NULL) ORDER BY c.deleted_at DESC`).all() as Chat[];
  }
  chatsOfProject(projectId: string): Chat[] { return this.db.prepare('SELECT * FROM chats WHERE project_id = ?').all(projectId) as Chat[]; }
  setProjectArchived(id: string, on: boolean) { this.db.prepare('UPDATE projects SET archived = ?, archived_at = ? WHERE id = ?').run(on ? 1 : 0, on ? this.now() : null, id); }
  softDeleteProject(id: string, folderGone: boolean) {
    const t = this.now();
    this.db.prepare('UPDATE projects SET deleted_at = ?, folder_gone = ? WHERE id = ?').run(t, folderGone ? 1 : 0, id);
    this.db.prepare('UPDATE chats SET deleted_at = ? WHERE project_id = ? AND deleted_at IS NULL').run(t, id);
  }
  softDeleteChat(id: string) { this.db.prepare('UPDATE chats SET deleted_at = ? WHERE id = ?').run(this.now(), id); }
  restoreProject(id: string) {
    const p = this.project(id);
    if (!p || !p.deleted_at) return;
    this.db.prepare('UPDATE chats SET deleted_at = NULL WHERE project_id = ? AND deleted_at = ?').run(id, p.deleted_at);
    this.db.prepare('UPDATE projects SET deleted_at = NULL WHERE id = ?').run(id);
  }
  restoreChat(id: string) { this.db.prepare('UPDATE chats SET deleted_at = NULL WHERE id = ?').run(id); }
  purgeProject(id: string) { this.db.prepare('DELETE FROM bilder WHERE chat_id IN (SELECT id FROM chats WHERE project_id = ?)').run(id); this.db.prepare('DELETE FROM msg_usage WHERE chat_id IN (SELECT id FROM chats WHERE project_id = ?)').run(id); this.db.prepare('DELETE FROM chats WHERE project_id = ?').run(id); this.db.prepare('DELETE FROM projects WHERE id = ?').run(id); }
  purgeChat(id: string) { this.db.prepare('DELETE FROM bilder WHERE chat_id = ?').run(id); this.db.prepare('DELETE FROM msg_usage WHERE chat_id = ?').run(id); this.db.prepare('DELETE FROM chats WHERE id = ?').run(id); }
  expired(days: number): { projects: Project[]; chats: Chat[] } {
    const cut = new Date(Date.now() - days * 864e5).toISOString();
    return {
      projects: this.db.prepare('SELECT * FROM projects WHERE deleted_at IS NOT NULL AND deleted_at < ?').all(cut) as Project[],
      chats: this.db.prepare('SELECT * FROM chats WHERE deleted_at IS NOT NULL AND deleted_at < ? AND (project_id IS NULL OR project_id NOT IN (SELECT id FROM projects WHERE deleted_at IS NOT NULL))').all(cut) as Chat[]
    };
  }
  setProjectOrder(ids: string[]) { const st = this.db.prepare('UPDATE projects SET sort = ? WHERE id = ?'); ids.forEach((id, i) => st.run(i, id)); }
  setChatOrder(ids: string[]) { const st = this.db.prepare('UPDATE chats SET sort = ? WHERE id = ?'); ids.forEach((id, i) => st.run(i, id)); }
  moveChat(id: string, projectId: string | null, folder: string) {
    const min = (this.db.prepare('SELECT MIN(sort) AS m FROM chats WHERE project_id IS ?').get(projectId) as { m: number | null }).m ?? 1;
    this.db.prepare('UPDATE chats SET project_id = ?, folder = ?, recipe = 0, sort = ? WHERE id = ?').run(projectId, folder, min - 1, id);
  }
  chat(id: string): Chat | undefined { return this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as Chat | undefined; }
  addChat(projectId: string | null, recipe: boolean, folder: string): Chat {
    const id = this.uid();
    // Neue Chats oben: kleinster Sortwert minus eins
    const min = (this.db.prepare('SELECT MIN(sort) AS m FROM chats WHERE project_id IS ?').get(projectId) as { m: number | null }).m ?? 1;
    this.db.prepare('INSERT INTO chats(id, project_id, title, recipe, folder, sort, created) VALUES(?, ?, ?, ?, ?, ?, ?)').run(id, projectId, 'Neuer Chat', recipe ? 1 : 0, folder, min - 1, this.now());
    return this.chat(id)!;
  }
  setSession(id: string, sessionId: string) { this.db.prepare('UPDATE chats SET session_id = ? WHERE id = ?').run(sessionId, id); }
  setTitle(id: string, title: string) { this.db.prepare('UPDATE chats SET title = ? WHERE id = ?').run(title, id); }
  setPinned(id: string, pinned: boolean) { this.db.prepare('UPDATE chats SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id); }
  // S9: Rezeptchats gibt es nur noch als Altlast; die Umstellung braucht Lesen, Entfernen und Archivieren.
  rezeptChats(): Chat[] { return this.db.prepare('SELECT * FROM chats WHERE recipe = 1 AND deleted_at IS NULL').all() as Chat[]; }
  setRecipe(id: string, on: boolean) { this.db.prepare('UPDATE chats SET recipe = ? WHERE id = ?').run(on ? 1 : 0, id); }
  archiveChat(id: string) { this.db.prepare('UPDATE chats SET archived = 1, archived_at = ? WHERE id = ?').run(this.now(), id); }
  // Ein Ereignis (fertig, Fehler) erhoeht outcome_seq; gesehen ist es, wenn seen_seq aufgeholt hat. So gilt "gesehen" je Ereignis.
  setOutcome(id: string, outcome: 'done' | 'error' | null) {
    if (outcome) this.db.prepare('UPDATE chats SET outcome = ?, outcome_seq = outcome_seq + 1 WHERE id = ?').run(outcome, id);
    else this.db.prepare('UPDATE chats SET outcome = NULL WHERE id = ?').run(id);
  }
  markSeen(id: string) { this.db.prepare('UPDATE chats SET seen_seq = outcome_seq WHERE id = ?').run(id); }
  addUsage(id: string, input: number, output: number, ms: number) { this.db.prepare('UPDATE chats SET tok_in = tok_in + ?, tok_out = tok_out + ?, run_ms = run_ms + ? WHERE id = ?').run(input, output, ms, id); }
}
