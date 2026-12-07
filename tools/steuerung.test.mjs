// Abgleich nachgeschobener Nachrichten (server/steuerung.ts): node tools/steuerung.test.mjs
// Prueft, dass die Rueckmeldung von Goose den lokalen Eintrag trifft und nicht doppelt ankommt, und dass
// gleiche Texte zu verschiedenen Zeiten nicht faelschlich zusammenfallen.
import assert from 'node:assert/strict';
import * as st from '../server/steuerung.ts';

const jetzt = Date.now();
const lokal = (text, ts, id = 'local-1') => ({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text }, messageId: id, ts });
const steerEv = (text, created, id = 'steer_9') => ({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text }, messageId: id, _meta: { goose: { created, steer: true } } });

// Die Rueckmeldung findet den lokalen Eintrag, auch mit Leerraum drumherum
const ev = [lokal('  Bitte weiter  ', jetzt)];
const treffer = st.lokaleNachricht(ev, 'Bitte weiter', jetzt + 2000);
assert.equal(treffer, ev[0]);
st.bestaetigen(treffer, 'steer_9');
assert.equal(treffer.messageId, 'local-1');
assert.equal(treffer._bestaetigt, true);
assert.equal(treffer._steuerId, 'steer_9');

// Einmal bestaetigt, wird derselbe Eintrag nicht noch einmal als Treffer gemeldet
assert.equal(st.lokaleNachricht(ev, 'Bitte weiter', jetzt + 3000), null);

// Ein zweiter gleicher Text bekommt seinen eigenen Eintrag und wird nicht vom alten geschluckt
const zwei = [lokal('weiter', jetzt, 'local-1'), lokal('weiter', jetzt + 60000, 'local-2')];
st.bestaetigen(zwei[0], 'steer_1');
assert.equal(st.lokaleNachricht(zwei, 'weiter', jetzt + 62000), zwei[1]);

// Zu weit auseinander: kein Treffer, das ist ein neuer Beitrag
const alt = [lokal('ok', jetzt)];
assert.equal(st.lokaleNachricht(alt, 'ok', jetzt + 10 * 60 * 1000), null);

// Fremde Ereignisse und leere Texte zaehlen nicht
assert.equal(st.lokaleNachricht([{ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' }, messageId: 'local-1' }], 'ok', jetzt), null);
assert.equal(st.lokaleNachricht(alt, '   ', jetzt), null);
assert.equal(st.lokaleNachricht([], 'ok', jetzt), null);

// Die Form der echten Rueckmeldung: Zeit in Sekunden, lokaler Eintrag in Millisekunden
const echt = steerEv('Weiter bitte', Math.floor(jetzt / 1000));
const gemeldet = [lokal('Weiter bitte', jetzt)];
assert.equal(st.lokaleNachricht(gemeldet, echt.content.text, echt._meta.goose.created * 1000), gemeldet[0]);

console.log('steuerung: alle Pruefungen bestanden');
