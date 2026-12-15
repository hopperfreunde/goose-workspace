// Zeigt, welche Chats einen offenen Arbeitszweig haben, und startet auf Wunsch den Änderungsserver
// (das ist genau der Knopf «Testen» im Feld «Goose ist fertig»).
// Aufruf:  node zweig.mjs                      -> alle Chats der letzten Zeit durchsehen
//          node zweig.mjs <chatId>
//          node zweig.mjs <chatId> --testen     -> Änderungsserver starten, URL ausgeben
//          node zweig.mjs <chatId> --beenden    -> Änderungsserver beenden
import { DatabaseSync } from 'node:sqlite';

const BASIS = process.env.WEBUI_BASIS || 'http://127.0.0.1:4777';
const DB = process.env.WEBUI_DB || '<App-Ordner>\\app\\data\\app.db';

const db = new DatabaseSync(DB, { readOnly: true });
const token = String(db.prepare("select value from settings where key = 'appToken'").get()?.value || '');
if (!token) { console.error('Kein appToken in ' + DB); process.exit(1); }
const kopf = { 'x-token': token, origin: BASIS, 'content-type': 'application/json' };

const args = process.argv.slice(2);
const testen = args.includes('--testen');
const beenden = args.includes('--beenden');
const nurId = args.find((a) => !a.startsWith('--'));

const alle = db.prepare("select id, title as titel, session_id, folder, created from chats where deleted_at is null order by created desc limit 60").all();
const liste = nurId ? alle.filter((c) => c.id === nurId) : alle;
if (!liste.length) { console.error('Chat nicht gefunden: ' + nurId); process.exit(1); }

const offen = [];
for (const c of liste) {
  let z;
  try {
    const r = await fetch(BASIS + '/api/chats/' + c.id + '/zweig', { headers: kopf });
    if (!r.ok) continue;
    z = await r.json();
  } catch (e) {
    console.error('App nicht erreichbar unter ' + BASIS + ' – läuft sie?');
    process.exit(1);
  }
  const feld = z.da && z.offen;
  if (nurId || feld) console.log((feld ? 'FELD AN  ' : 'aus      ') + c.titel + '  ' + c.id + '  ' + JSON.stringify(z));
  if (feld) offen.push({ ...c, z });
}

if (!offen.length) {
  console.log('Kein Chat mit offenem Arbeitszweig. Dann bleibt das Feld «Goose ist fertig» aus: es hängt an einem Chat mit eigenem Zweig und noch nicht übernommenen Änderungen.');
  process.exit(0);
}
const ziel = nurId ? offen[0] : offen[0];
console.log('\nFeld «Goose ist fertig» gehört zu: ' + ziel.titel + ' (' + ziel.id + '), ' + (ziel.z.anzahl || 0) + ' Datei(en) geändert.');
console.log('Ist das Feld weggeklickt oder durch eine neue Nachricht verschwunden: im Chat die Seite neu laden (Strg+R), dann kommt es zurück, solange der Zweig offen ist.');

if (testen) {
  const t = await fetch(BASIS + '/api/chats/' + ziel.id + '/zweig/vorschau', { method: 'POST', headers: kopf, body: '{}' });
  const j = await t.json().catch(() => ({}));
  console.log(t.ok ? 'Änderungsserver läuft: ' + j.url : 'Starten fehlgeschlagen: HTTP ' + t.status + ' ' + JSON.stringify(j));
}
if (beenden) {
  const t = await fetch(BASIS + '/api/chats/' + ziel.id + '/zweig/vorschau', { method: 'DELETE', headers: kopf, body: '{}' });
  console.log(t.ok ? 'Änderungsserver beendet' : 'Beenden fehlgeschlagen: HTTP ' + t.status);
}
