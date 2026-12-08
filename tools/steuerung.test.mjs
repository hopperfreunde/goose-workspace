// Prueft den Abgleich nachgeschobener Nachrichten (server/steuerung.ts) ohne Goose und ohne Server:
// Goose meldet den Text samt Vorspann zurueck. Er darf den lokalen Eintrag trotzdem als dieselbe Nachricht
// erkennen, und der Vorspann darf nirgends im Verlauf stehen bleiben.
import assert from 'node:assert/strict';
import { merken, uebernehmen } from '../server/steuerung.ts';
import { vorspann } from '../server/nachschub.ts';

function umgebung() {
  const proChat = new Map();
  const gesendet = [];
  return {
    gesendet,
    u: {
      events: (id) => { if (!proChat.has(id)) proChat.set(id, []); return proChat.get(id); },
      broadcast: (n) => gesendet.push(n),
      pushChat: () => {},
      trim: () => {},
    },
  };
}

// 1. Der lokale Eintrag traegt den reinen Nutzertext.
{
  const { u, gesendet } = umgebung();
  merken(u, 'c1', 'Bitte zuerst die Tests.');
  const lokal = u.events('c1');
  assert.equal(lokal.length, 1);
  assert.equal(lokal[0].content.text, 'Bitte zuerst die Tests.');
  assert.ok(lokal[0].messageId.startsWith('local-'));
  assert.equal(gesendet.length, 1);
}

// 2. Goesses Rueckmeldung mit Vorspann gilt als dieselbe Nachricht: kein zweiter Eintrag, Vorspann weg.
{
  const { u } = umgebung();
  merken(u, 'c2', 'Bitte zuerst die Tests.');
  const rueck = {
    sessionUpdate: 'user_message_chunk',
    content: { type: 'text', text: vorspann() + 'Bitte zuerst die Tests.' },
    messageId: 'goose-77',
    _meta: { goose: { steer: true, created: Date.now() / 1000 } },
  };
  assert.equal(uebernehmen(u, 'c2', rueck), true);
  assert.equal(rueck.content.text, 'Bitte zuerst die Tests.');
  assert.equal(u.events('c2').length, 1);
  assert.equal(u.events('c2')[0]._bestaetigt, true);
}

// 3. Ohne lokalen Eintrag wird die Rueckmeldung angezeigt, aber ohne Vorspann.
{
  const { u } = umgebung();
  const rueck = {
    sessionUpdate: 'user_message_chunk',
    content: { type: 'text', text: vorspann(true) + 'Nachricht aus einem alten Lauf.' },
    messageId: 'goose-88',
    _meta: { goose: { steer: true, created: Date.now() / 1000 } },
  };
  assert.equal(uebernehmen(u, 'c3', rueck), false);
  assert.equal(rueck.content.text, 'Nachricht aus einem alten Lauf.');
}

// 4. Nachgeladene Nutzernachrichten ohne Steer-Kennzeichen werden ebenfalls gesaeubert.
{
  const { u } = umgebung();
  const alt = { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: vorspann() + 'Alter Text.' }, messageId: 'g1' };
  assert.equal(uebernehmen(u, 'c4', alt), false);
  assert.equal(alt.content.text, 'Alter Text.');
}

// 5. Normale Nutzernachrichten bleiben unveraendert.
{
  const { u } = umgebung();
  const normal = { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'Hallo zusammen.' }, messageId: 'g2' };
  assert.equal(uebernehmen(u, 'c5', normal), false);
  assert.equal(normal.content.text, 'Hallo zusammen.');
}

console.log('Steuerung: alle Pruefungen bestanden');
