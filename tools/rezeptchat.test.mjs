// Prüft die einmalige Umstellung der Rezeptchats (Schritt S9): node tools/rezeptchat.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../server/db.ts';
import { umstellen } from '../server/rezeptchat.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'rezeptchat-'));
const db = new Db(path.join(ordner, 'probe.db'));

// 1. Rezeptchat mit Sitzung wird ein normaler Chat, der Verlauf bleibt
const p1 = db.addProject('Mit Sitzung', path.join(ordner, 'p1'), null);
const c1 = db.addChat(p1.id, true, p1.folder);
db.setSession(c1.id, 'sitzung-1');
// 2. Rezeptchat ohne Sitzung neben einem Geschwisterchat wandert ins Archiv
const p2 = db.addProject('Leer', path.join(ordner, 'p2'), null);
const c2 = db.addChat(p2.id, true, p2.folder);
const c2b = db.addChat(p2.id, false, p2.folder);
// 3. Einzelner Rezeptchat ohne Sitzung bleibt stehen und wird nur umgestellt
const p3 = db.addProject('Einzeln', path.join(ordner, 'p3'), null);
const c3 = db.addChat(p3.id, true, p3.folder);

const vorher = db.rezeptChats().length;
assert.equal(vorher, 3, 'drei Rezeptchats vor der Umstellung');

const u = umstellen(db);
assert.equal(u.umgestellt, 2, 'zwei Chats umgestellt');
assert.equal(u.archiviert, 1, 'ein leerer Chat archiviert');

assert.equal(db.chat(c1.id)?.recipe, 0, 'Chat mit Verlauf behält keinen Rezeptvermerk');
assert.equal(db.chat(c1.id)?.session_id, 'sitzung-1', 'die Sitzung bleibt erhalten');
assert.equal(db.chat(c1.id)?.archived, 0, 'Chat mit Verlauf bleibt sichtbar');

assert.equal(db.chat(c2.id)?.archived, 1, 'leerer Rezeptchat ist archiviert');
assert.ok(db.chat(c2.id)?.archived_at, 'Archivzeitpunkt ist gesetzt');
assert.equal(db.chat(c2b.id)?.archived, 0, 'der Geschwisterchat bleibt unberührt');

assert.equal(db.chat(c3.id)?.recipe, 0, 'der einzige Chat eines Projekts wird nur umgestellt');
assert.equal(db.chat(c3.id)?.archived, 0, 'der einzige Chat eines Projekts bleibt sichtbar');

// 4. Ein zweiter Aufruf ändert nichts mehr, die Umstellung ist einmalig
const nochmal = umstellen(db);
assert.deepEqual(nochmal, { umgestellt: 0, archiviert: 0 }, 'die Umstellung läuft nur einmal');
assert.equal(db.rezeptChats().length, 0, 'kein Rezeptchat bleibt übrig');

db.db.close();
fs.rmSync(ordner, { recursive: true, force: true });
console.log('rezeptchat.test: alle Prüfungen bestanden');
