// Holt Bilder, die im Chat als Screenshot gesendet wurden, aus der laufenden App und legt sie als Datei ab.
// Aufruf:  node chatbild.mjs            -> neuestes Bild aller Chats
//          node chatbild.mjs <chatId>   -> nur dieser Chat
//          node chatbild.mjs --liste    -> nur anzeigen, was es gibt
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const BASIS = process.env.WEBUI_BASIS || 'http://127.0.0.1:4777';
const DB = process.env.WEBUI_DB || '<App-Ordner>\\app\\data\\app.db';
const ZIEL_ORDNER = process.env.TEMP || '.';

const db = new DatabaseSync(DB, { readOnly: true });
const token = String(db.prepare("select value from settings where key = 'appToken'").get()?.value || '');
if (!token) { console.error('Kein appToken in ' + DB); process.exit(1); }
const kopf = { 'x-token': token, origin: BASIS };

const args = process.argv.slice(2);
const nurListe = args.includes('--liste');
const nurChat = args.find((a) => !a.startsWith('--'));

const chats = nurChat
  ? [{ id: nurChat, titel: '(angegeben)' }]
  : db.prepare('select id, title as titel from chats where deleted_at is null order by created desc limit 12').all();

let best = null;
for (const c of chats) {
  let j;
  try {
    const r = await fetch(BASIS + '/api/chats/' + c.id, { headers: kopf });
    if (!r.ok) { if (nurChat) console.error('HTTP ' + r.status + ' für ' + c.id); continue; }
    j = await r.json();
  } catch (e) {
    console.error('App nicht erreichbar unter ' + BASIS + ' – läuft sie?');
    process.exit(1);
  }
  const bilder = (j.events || []).filter((e) => e.content?.type === 'image' && e.content?.data);
  if (bilder.length) console.log(c.titel + ': ' + bilder.length + ' Bild(er)');
  for (const b of bilder) {
    const daten = String(b.content.data).replace(/\s+/g, '');
    const ts = Number(b.ts) || 0;
    if (!best || ts > best.ts) best = { daten, mime: b.content.mimeType || 'image/png', ts, titel: c.titel, chat: c.id };
  }
}

if (!best) { console.log('Kein Bild gefunden. Bilder liegen nur im Arbeitsspeicher des Servers und sind nach einem Neustart weg.'); process.exit(2); }
console.log('neuestes Bild: ' + best.titel + ', ' + new Date(best.ts).toLocaleString('de-DE') + ', ' + Math.round(best.daten.length * 0.75 / 1024) + ' kb');
if (nurListe) process.exit(0);

const endung = best.mime.includes('jpeg') ? '.jpg' : best.mime.includes('webp') ? '.webp' : best.mime.includes('gif') ? '.gif' : '.png';
const stempel = new Date(best.ts).toISOString().replace(/[:.]/g, '-');
const ziel = path.join(ZIEL_ORDNER, 'chatbild-' + stempel + endung);
fs.writeFileSync(ziel, Buffer.from(best.daten, 'base64'));
console.log('geschrieben: ' + ziel);
