// Die Trennlinie im Verlauf: der alte Abschnitt bleibt stehen, der Schnitt steht dazwischen.
// Geprüft wird nur der Aufbau des Verlaufs, ohne Server und ohne Browser.
import assert from 'node:assert/strict';
import { buildTranscript } from '../web/src/transcriptModel.ts';

const rede = (text, alt) => ({ sessionUpdate: 'user_message_chunk', messageId: 'u' + text, alt, content: { type: 'text', text } });
const antwort = (text, alt) => ({ sessionUpdate: 'agent_message_chunk', messageId: 'a' + text, alt, content: { type: 'text', text } });

const events = [
  rede('Bau die Karten', true),
  antwort('Ist gebaut', true),
  { sessionUpdate: '_schnitt', alt: true, ts: Date.parse('2026-12-14T10:00:00Z'), nummer: 1, protokoll: '# Übergabeprotokoll', text: 'Schnitt 14.12.2026' },
  rede('Mach weiter mit dem Deck', false),
  antwort('Mache ich', false),
];

const { items } = buildTranscript(events);
assert.deepEqual(items.map((i) => i.kind), ['user', 'agent', 'schnitt', 'user', 'agent'], 'der Schnitt steht zwischen alt und neu');

const schnitt = items[2];
assert.equal(schnitt.text, 'Schnitt 14.12.2026');
assert.equal(schnitt.protokoll, '# Übergabeprotokoll', 'das Protokoll haengt an der Linie');
assert.equal(schnitt.nummer, 1);

// Der alte Abschnitt bleibt lesbar: seine Nachrichten sind noch im Verlauf.
assert.equal(items[0].text, 'Bau die Karten');

// Ohne Protokoll bleibt die Linie stehen, nur der Knopf entfaellt dann.
const ohne = buildTranscript([{ sessionUpdate: '_schnitt', text: 'Schnitt', nummer: 2 }]).items;
assert.equal(ohne.length, 1);
assert.equal(ohne[0].kind, 'schnitt');
assert.equal(ohne[0].protokoll, '');
assert.equal(ohne[0].nummer, 2);

console.log('schnitt-ui.test: alle Pruefungen bestanden');
