// Der Schnitt in einem Chat: Alles bis hierher bleibt lesbar, ans Modell geht nur das Protokoll.
// Geprüft wird ohne Server: eine Ablage im Temp-Ordner und ein paar erfundene Ereignisse genügen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as schnitt from '../server/schnitt.ts';

const ordner = () => fs.mkdtempSync(path.join(os.tmpdir(), 'schnitt-'));
const rede = (text) => ({ sessionUpdate: 'user_message_chunk', messageId: 'u' + text, content: { type: 'text', text } });
const antwort = (text) => ({ sessionUpdate: 'agent_message_chunk', messageId: 'a' + text, content: { type: 'text', text } });

test('ablegen und archiv: der alte Verlauf kommt als lesbares Stueck zurueck, mit Trennlinie', () => {
  const d = ordner();
  schnitt.init(d);
  const alt = [rede('Bau die Karten'), antwort('Ist gebaut')];
  const nr = schnitt.ablegen('c1', alt, 'Protokoll eins');
  assert.equal(nr, 1, 'die erste Ablage ist Stueck 1');

  const a = schnitt.archiv('c1');
  assert.equal(a.length, 3, 'zwei Ereignisse und die Trennlinie');
  assert.deepEqual(a.slice(0, 2).map((e) => e.content?.text), ['Bau die Karten', 'Ist gebaut']);
  assert.equal(a[0].alt, true, 'jedes alte Ereignis ist als alt markiert');
  assert.equal(a[2].sessionUpdate, '_schnitt');
  assert.equal(a[2].protokoll, 'Protokoll eins');
  assert.equal(a[2].nummer, 1);
  fs.rmSync(d, { recursive: true, force: true });
});

test('mehrere Schnitte: Stuecke in Reihenfolge, jedes mit eigener Nummer', () => {
  const d = ordner();
  schnitt.init(d);
  schnitt.ablegen('c1', [rede('eins')], 'P1');
  schnitt.ablegen('c1', [rede('zwei')], 'P2');
  assert.equal(schnitt.anzahl('c1'), 2);
  assert.equal(schnitt.letztes('c1').protokoll, 'P2', 'das letzte Stueck gilt');
  const a = schnitt.archiv('c1');
  assert.deepEqual(a.filter((e) => e.sessionUpdate === '_schnitt').map((e) => e.nummer), [1, 2]);
  assert.deepEqual(a.filter((e) => e.sessionUpdate === 'user_message_chunk').map((e) => e.content.text), ['eins', 'zwei']);
  fs.rmSync(d, { recursive: true, force: true });
});

test('ohneProtokoll: die erste Nachricht der neuen Sitzung faellt weg', () => {
  const proto = 'Übergabeprotokoll: Karten sind fertig.';
  const events = [
    { ...rede(proto.slice(0, 10)) },
    { ...rede(proto.slice(10)) },
    { ...antwort('Verstanden') },
  ];
  const rest = schnitt.ohneProtokoll(events, proto);
  assert.deepEqual(rest.map((e) => e.content.text), ['Verstanden'], 'nur das Protokoll wird entfernt');
});

test('ohneProtokoll: fremder Verlauf bleibt unangetastet', () => {
  const events = [rede('etwas anderes'), antwort('ok')];
  assert.deepEqual(schnitt.ohneProtokoll(events, 'Übergabeprotokoll'), events);
  assert.deepEqual(schnitt.ohneProtokoll(events, ''), events, 'ohne Protokoll wird nichts entfernt');
  assert.deepEqual(schnitt.ohneProtokoll([], 'egal'), []);
});

test('leerer Chat: kein Archiv, kein letztes Stueck, keine Zahl', () => {
  const d = ordner();
  schnitt.init(d);
  assert.deepEqual(schnitt.archiv('gibtsnicht'), []);
  assert.equal(schnitt.letztes('gibtsnicht'), null);
  assert.equal(schnitt.anzahl('gibtsnicht'), 0);
  fs.rmSync(d, { recursive: true, force: true });
});

test('ein kaputtes Stueck wird uebersprungen, die anderen bleiben', () => {
  const d = ordner();
  schnitt.init(d);
  schnitt.ablegen('c1', [rede('gut')], 'P1');
  fs.writeFileSync(path.join(d, 'schnitte', 'c1', '2.json'), '{kaputt', 'utf8');
  assert.equal(schnitt.anzahl('c1'), 1);
  assert.equal(schnitt.archiv('c1').filter((e) => e.sessionUpdate === 'user_message_chunk').length, 1);
  fs.rmSync(d, { recursive: true, force: true });
});
