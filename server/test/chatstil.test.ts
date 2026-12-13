// Stilhinweis im Verlauf: Der Hinweis besteht aus zwei Bloecken (Stil und Umgang). Beide muessen
// aus dem angezeigten Text verschwinden, auch nach dem Neuladen aus Goose, sonst steht der Infotext
// nach «Wiederholen» sichtbar in allen vorherigen Nachrichten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ohneHinweis, anhaengen } from '../chatstil.ts';
import { buildTranscript } from '../../web/src/transcriptModel.ts';

const db = { getSetting: () => null };

test('anhaengen erzeugt zwei Bloecke', () => {
  const text = anhaengen('weiter', db);
  assert.equal((text.match(/<chatstil>/g) || []).length, 2);
});

test('ohneHinweis entfernt beide Bloecke', () => {
  assert.equal(ohneHinweis(anhaengen('weiter', db)), 'weiter');
});

test('ohneHinweis entfernt auch einen Block ohne Schlussmarke', () => {
  assert.equal(ohneHinweis('weiter <chatstil> offener Rest'), 'weiter');
});

test('Verlauf zeigt die Nutzernachricht ohne Stilhinweis', () => {
  const text = anhaengen('Antworte nur mit dem Wort: eins', db);
  const ev = { sessionUpdate: 'user_message_chunk', messageId: 'm1', content: { type: 'text', text } };
  const items = buildTranscript([ev]).items.filter((i) => i.kind === 'user');
  assert.equal(items.length, 1);
  assert.equal(items[0].text, 'Antworte nur mit dem Wort: eins');
});
