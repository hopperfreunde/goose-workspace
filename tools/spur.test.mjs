// Prüft die Trennung von Gespräch und Betrieb im Koordinator-Chat: dieselbe Marke auf beiden Seiten,
// sauberes Anhängen und Entfernen, und die Zuordnung der Verlaufsteile zu ihrer Spur.
// Aufruf: node tools/spur.test.mjs
import assert from 'node:assert/strict';
import * as chatstil from '../server/chatstil.ts';
import * as spur from '../web/src/verlaufSpur.ts';

// 1. Die Marke steht doppelt (Server und Oberfläche). Weicht sie ab, findet die Oberfläche nichts mehr.
assert.equal(chatstil.BETRIEB, spur.MARKE, 'Marke in server/chatstil.ts und web/src/verlaufSpur.ts muss gleich sein');

// 2. Anhängen ist harmlos, auch mehrfach
const text = 'Chat „Figur-Pakete“ ist fertig geworden, er hat mir gerade sein Ergebnis gemeldet.';
assert.equal(chatstil.alsBetrieb(text), spur.MARKE + ' ' + text);
assert.equal(chatstil.alsBetrieb(chatstil.alsBetrieb(text)), spur.MARKE + ' ' + text, 'zweimal anhängen ändert nichts');

// 3. Erkennen und wieder entfernen
assert.equal(spur.istBetrieb(chatstil.alsBetrieb(text)), true);
assert.equal(spur.istBetrieb(text), false);
assert.equal(spur.istBetrieb(''), false);
assert.equal(spur.ohneBetrieb(chatstil.alsBetrieb(text)), text);
assert.equal(spur.ohneBetrieb(text), text, 'ohne Marke bleibt der Text, wie er ist');
// Steht die Marke mitten im Text (Zitat), bleibt der Text unangetastet.
const zitat = 'Der Chat hat geschrieben: ' + spur.MARKE + ' etwas';
assert.equal(spur.ohneBetrieb(zitat), zitat);

// 4. Zuordnung: eine Betriebsmeldung nimmt ihre Antwort mit, bis der Nutzer wieder etwas schreibt
const items = [
  { id: 'u1', kind: 'user', text: 'Bau die Figur fertig.' },
  { id: 'a1', kind: 'agent', text: 'Mache ich.' },
  { id: 'u2', kind: 'user', text: spur.MARKE + ' Chat „Figur“ ist fertig geworden.' },
  { id: 't1', kind: 'tool', text: '' },
  { id: 'a2', kind: 'agent', text: 'Geprüft, reicht nicht.' },
  { id: 's1', kind: 'schnitt', text: '' },
  { id: 'u3', kind: 'user', text: 'Danke, dann weiter mit der Karte.' },
  { id: 'a3', kind: 'agent', text: 'Gut.' }
];
const karte = spur.spurKarte(items);
assert.deepEqual([...karte.values()], ['chat', 'chat', 'log', 'log', 'log', 'log', 'chat', 'chat']);
assert.deepEqual(spur.spurzahlen(items), { chat: 4, log: 4 });

// 5. Ein Verlauf ohne eine einzige Betriebsmeldung liegt ganz im Gespräch
const ruhig = spur.spurKarte(items.filter((i) => i.id.startsWith('u1') || i.id.startsWith('a1')));
assert.deepEqual([...ruhig.values()], ['chat', 'chat']);

console.log('spur.test: alle Prüfungen bestanden');
