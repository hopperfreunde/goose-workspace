// Regressionstest gegen «Fehler im Lauf» beim ersten Auftrag eines Koordinator-Chats.
// Ursache war ein Wettlauf: createChat legt die Goose-Sitzung asynchron an, der erste Auftrag ging aber
// sofort los und traf Goose mit sessionId null («invalid type: null, expected a string»).
// Aufruf aus dem Projektordner: node tools/koordstart.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const werkzeuge = fs.readFileSync('server/routen/werkzeuge.ts', 'utf8');
const main = fs.readFileSync('server/main.ts', 'utf8');

// 1. Die chat-start-Route wartet auf die Anlage-Warteschlange, bevor sie den Auftrag abschickt.
const start = werkzeuge.indexOf("parts[2] === 'chat-start'");
const ende = werkzeuge.indexOf('runPrompt(frisch', start);
assert.ok(start > 0 && ende > start, 'chat-start-Route mit runPrompt gefunden (server/routen/werkzeuge.ts)');
const block = werkzeuge.slice(start, ende);
assert.ok(/await Promise\.resolve\(haupt\.createQueue\)/.test(block),
  'chat-start wartet auf createQueue, bevor der Auftrag rausgeht');
assert.ok(/if \(!frisch\.session_id\)/.test(block),
  'chat-start meldet eine gescheiterte Anlage, statt ohne Sitzung zu starten');

// 2. runPrompt selbst lehnt einen Chat ohne Sitzung mit lesbarem Fehler ab.
assert.ok(/if \(!c\.session_id\) throw new Error\(['"]Der Chat hat noch keine Goose-Sitzung/.test(main),
  'runPrompt prüft auf fehlende session_id (server/main.ts)');

console.log('koordstart.test: alle Prüfungen bestanden');