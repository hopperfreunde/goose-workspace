// Prüft die Artefakt-Bibliothek: Ablage, Wiedererkennen, Suche, Stern, Löschen und die Gruppierung in der Oberfläche.
// Gelaufen wird gegen eine echte, aber wegwerfbare SQLite-Datei im Temp-Ordner: node tools/artefaktbibliothek.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../server/db.ts';
import * as bib from '../server/artefakte.ts';
import * as web from '../web/src/artefaktBibKlein.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'artefaktbib-'));
const db = new Db(path.join(ordner, 'probe.db'));
const speicher = { db: db.db, uid: () => db.uid() };

const p = db.addProject('Kasse', path.join(ordner, 'kasse'), null);
const c1 = db.addChat(p.id, false, p.folder);
const c2 = db.addChat(p.id, false, p.folder);
db.setTitle(c1.id, 'Kasse bauen');
db.setTitle(c2.id, 'Bericht');

const neu = (chat, key, titel, nr, code, art = 'html') =>
  bib.sichern(speicher, { chat_id: chat, project_id: p.id, key, titel, faellung: nr, art, code });

// B1: Eine Fassung wird abgelegt; derselbe Text ein zweites Mal legt keine zweite Zeile an.
{
  const a = neu(c1.id, 'kasse', 'Kasse', 1, '<div class="p-4">eins</div>');
  assert.equal(a.neu, true);
  const b = neu(c1.id, 'kasse', 'Kasse', 1, '<div class="p-4">eins</div>');
  assert.equal(b.neu, false, 'gleicher Text wurde doppelt abgelegt');
  assert.equal(b.id, a.id);
  assert.equal(bib.liste(speicher).length, 1);
}

// B2: Eine neue Fassung ist eine eigene Zeile, und alles zu einem Titel lässt sich wieder zusammensetzen.
{
  neu(c1.id, 'kasse', 'Kasse', 2, '<div class="p-4">zwei</div>');
  const f = bib.fassungen(speicher, c1.id, 'kasse');
  assert.deepEqual(f.map((z) => z.faellung), [1, 2]);
  assert.equal(f[1].code, '<div class="p-4">zwei</div>');
}

// B3: Leere Angaben und leerer Quelltext werden nicht abgelegt.
{
  assert.equal(neu(c1.id, 'leer', 'Leer', 1, '   ').neu, false);
  assert.equal(neu('', 'ohne', 'Ohne Chat', 1, '<b>x</b>').neu, false);
}

// B4: Die Liste kennt den Chat, die Suche findet Titel, Schlüssel und Chatnamen.
{
  neu(c2.id, 'bericht', 'Wochenbericht', 1, '<p>drei</p>', 'react');
  const alle = bib.liste(speicher);
  assert.equal(alle.length, 3);
  assert.ok(alle.some((z) => z.chat_titel === 'Bericht'), 'Chattitel fehlt');
  assert.equal(bib.liste(speicher, { q: 'wochen' }).length, 1);
  assert.equal(bib.liste(speicher, { q: 'Bericht' }).length, 1);
  assert.equal(bib.liste(speicher, { q: 'kasse' }).length, 2);
  assert.equal(bib.liste(speicher, { chat: c2.id }).length, 1);
  assert.equal(bib.liste(speicher, { voll: true })[0].code !== undefined, true);
}

// B5: Stern und Titel ändern sich, Sterne stehen oben, Löschen räumt die Zeile weg.
{
  const z = bib.liste(speicher, { chat: c2.id })[0];
  const geaendert = bib.aendern(speicher, z.id, { stern: true, titel: 'Wochenbericht neu' });
  assert.equal(geaendert?.stern, 1);
  assert.equal(geaendert?.titel, 'Wochenbericht neu');
  assert.equal(bib.liste(speicher)[0].titel, 'Wochenbericht neu', 'gemerkte Vorschau steht nicht oben');
  assert.equal(bib.loeschen(speicher, z.id), true);
  assert.equal(bib.holen(speicher, z.id), undefined);
  assert.equal(bib.loeschen(speicher, z.id), false);
}

// B6: Der Fingerabdruck unterscheidet Texte und bleibt bei gleichem Text gleich.
{
  assert.equal(bib.fingerabdruck('abc'), bib.fingerabdruck('abc'));
  assert.notEqual(bib.fingerabdruck('abc'), bib.fingerabdruck('abd'));
  assert.equal(web.kurz('abc'), web.kurz('abc'));
  assert.notEqual(web.kurz('abc'), web.kurz('abd'));
}

// B7: Die Oberfläche fasst Fassungen desselben Titels aus demselben Chat zusammen; gemerkte zuerst.
{
  const zeilen = [
    { id: '1', chat_id: 'a', project_id: null, key: 'kasse', titel: 'Kasse', faellung: 2, art: 'html', ts: 200, stern: 0, hash: '', chat_titel: 'Chat A' },
    { id: '2', chat_id: 'a', project_id: null, key: 'kasse', titel: 'Kasse', faellung: 1, art: 'html', ts: 100, stern: 1, hash: '', chat_titel: 'Chat A' },
    { id: '3', chat_id: 'b', project_id: null, key: 'kasse', titel: 'Kasse', faellung: 1, art: 'react', ts: 300, stern: 0, hash: '', chat_titel: 'Chat B' },
  ];
  const g = web.gruppiere(zeilen);
  assert.equal(g.length, 2, 'gleicher Titel in verschiedenen Chats bleibt getrennt');
  assert.equal(g[0].chat_id, 'a', 'gemerkte Vorschau steht nicht oben');
  assert.deepEqual(g[0].zeilen.map((z) => z.faellung), [1, 2]);
}

// B8: „Wann" liest sich als kurze Zeitangabe, nicht als Zahlenwüste.
{
  const jetzt = Date.UTC(2026, 0, 2, 12, 0, 0);
  assert.equal(web.wann(jetzt - 5000, jetzt), 'gerade eben');
  assert.equal(web.wann(jetzt - 5 * 60000, jetzt), 'vor 5 Min.');
  assert.equal(web.wann(jetzt - 3 * 3600000, jetzt), 'vor 3 Std.');
  assert.match(web.wann(jetzt - 26 * 3600000, jetzt), /\d{2}\.\d{2}/);
}

fs.rmSync(ordner, { recursive: true, force: true });
console.log('artefaktbibliothek.test.mjs: alle Prüfungen bestanden');
