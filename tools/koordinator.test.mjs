// Die Grenze des Koordinators: er sieht seinen Chat und die von ihm geleiteten, sonst niemanden.
// Geprüft wird ohne Server: eine Ablage, die nur Einstellungen und Chats hält, genügt.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as koord from '../server/koordinator.ts';
import * as koordw from '../server/chatwerkzeuge/koordinator.ts';

// Kleinste Ablage, die die beiden Module brauchen: Einstellungen als Objekt, Chats als Liste.
function ablage(chats) {
  const einstellungen = new Map();
  const liste = chats.map((c) => ({ project_id: 'p1', title: 'Chat ' + c, deleted_at: null, archived: 0, ...c }));
  return {
    getSetting: (k) => (einstellungen.has(k) ? einstellungen.get(k) : null),
    setSetting: (k, v) => einstellungen.set(k, v),
    chat: (id) => liste.find((c) => c.id === id),
    project: (id) => (id === 'p1' ? { id: 'p1', name: 'Testprojekt', folder: '/tmp/gibt-es-nicht' } : undefined),
  };
}

const basis = () => ablage([
  { id: 'k1', title: 'Koordinator' },
  { id: 'a', title: 'Welle 8' },
  { id: 'b', title: 'Fremder Chat' },
]);

test('erreichbar: eigener Chat und geleitete, fremde nicht', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  koord.uebergeben(db, 'p1', 'a');
  assert.deepEqual(koordw.erreichbar(db, 'p1', 'k1').sort(), ['a', 'k1']);
  assert.equal(koordw.erreichbar(db, 'p1', 'k1').includes('b'), false);
});

test('erreichbar: geloester Chat verschwindet sofort', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  koord.uebergeben(db, 'p1', 'a');
  koord.loesen(db, 'p1', 'a');
  assert.deepEqual(koordw.erreichbar(db, 'p1', 'k1'), ['k1']);
});

test('erreichbar: ein geloeschter Chat zaehlt nicht', () => {
  const db = ablage([{ id: 'k1', title: 'Koordinator' }, { id: 'a', title: 'Weg', deleted_at: '2026-12-13T10:00:00Z' }]);
  koord.setzeChat(db, 'p1', 'k1');
  koord.uebergeben(db, 'p1', 'a');
  assert.deepEqual(koordw.erreichbar(db, 'p1', 'k1'), ['k1']);
});

test('projektVonChat: nur der Koordinator selbst', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  assert.deepEqual(koordw.projektVonChat(db, 'k1'), { projekt: 'p1', koordinator: 'k1' });
  assert.equal(koordw.projektVonChat(db, 'a'), null);
});

test('Berichte: anlegen, lesen und hoechstens dreissig behalten', () => {
  const db = basis();
  koord.berichtMerken(db, 'p1', 'frage', 'Soll Welle 9 beginnen?');
  assert.equal(koord.berichte(db, 'p1').length, 1);
  assert.equal(koord.berichte(db, 'p1')[0].art, 'frage');
  for (let i = 0; i < 40; i++) koord.berichtMerken(db, 'p1', 'bericht', 'Meldung ' + i);
  const alle = koord.berichte(db, 'p1');
  assert.equal(alle.length, 30);
  assert.equal(alle.at(-1).text, 'Meldung 39');
});

test('Stand als Text: Ziel, Gruppen und Auftraege kommen vor', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  koord.uebergeben(db, 'p1', 'a');
  const text = koordw.standText(db, 'p1', 'k1');
  assert.match(text, /Projekt: Testprojekt/);
  assert.match(text, /Ziel:/);
  assert.match(text, /Chats, die du leitest \(1\)/);
});

// Freigabe: Chris sagt Ja, dann darf der Koordinator starten. Ein Ja, ein Start, 30 Minuten.
test('Freigabe: setzen, einmal einloesen, danach weg', () => {
  const db = basis();
  assert.equal(koord.freigabe(db, 'p1'), null);
  const at = koord.freigeben(db, 'p1');
  assert.equal(koord.freigabe(db, 'p1'), at);
  assert.equal(koord.freigabeVerbrauchen(db, 'p1'), true);
  assert.equal(koord.freigabe(db, 'p1'), null);
  assert.equal(koord.freigabeVerbrauchen(db, 'p1'), false, 'ein zweiter Start ohne neues Ja geht nicht');
});

test('Freigabe: abgelaufen gilt nicht mehr und wird weggeraeumt', () => {
  const db = basis();
  const alt = new Date(Date.now() - koord.FREIGABE_MS - 60000).toISOString();
  db.setSetting('koordinator.freigabe.p1', alt);
  assert.equal(koord.freigabe(db, 'p1'), null);
  assert.equal(db.getSetting('koordinator.freigabe.p1'), '', 'die abgelaufene wird geloescht');
});

test('Freigabe: zuruecknehmen wirkt sofort', () => {
  const db = basis();
  koord.freigeben(db, 'p1');
  koord.freigabeWeg(db, 'p1');
  assert.equal(koord.freigabe(db, 'p1'), null);
});

// Modus: wie weit der Koordinator von allein geht. Vorgabe «freigabe», im Projektmenü umstellbar.
test('modus: ohne Einstellung gilt die Freigabe', () => {
  const db = basis();
  assert.equal(koord.modus(db, 'p1'), 'freigabe');
});

test('modus: gesetzter Modus bleibt, unbekannter wird abgelehnt', () => {
  const db = basis();
  assert.deepEqual(koord.setzeModus(db, 'p1', 'durcharbeiten'), { modus: 'durcharbeiten', fehler: null });
  assert.equal(koord.modus(db, 'p1'), 'durcharbeiten');
  const r = koord.setzeModus(db, 'p1', 'irgendwas');
  assert.ok(r.fehler);
  assert.equal(r.modus, 'durcharbeiten');
});

test('modus: Beschriftung für die Oberfläche', () => {
  assert.equal(koord.modusText('vorschlagen'), 'Nur vorschlagen');
  assert.equal(koord.modusText('freigabe'), 'Nach Freigabe starten');
  assert.equal(koord.modusText('durcharbeiten'), 'Bis zur Abnahme durcharbeiten');
  assert.equal(koord.modusText('nachbessern'), 'Selbst nachbessern');
  // Die Stufe ist die einzige Einstellung: Wecken und Nachbessern folgen aus ihr.
  assert.deepEqual(['vorschlagen', 'freigabe', 'durcharbeiten', 'nachbessern'].map((m) => koord.stufe(m)), [0, 1, 2, 3]);
  assert.equal(koord.wecktSich('freigabe'), false);
  assert.equal(koord.wecktSich('durcharbeiten'), true);
  assert.equal(koord.darfNachbessern('durcharbeiten'), false);
  assert.equal(koord.darfNachbessern('nachbessern'), true);
});

test('start: vorschlagen sperrt, freigabe braucht ein Ja, durcharbeiten braucht keins', () => {
  assert.equal(koord.startErlaubt('vorschlagen', '2026-12-13T10:00:00.000Z').ok, false);
  assert.equal(koord.startErlaubt('freigabe', null).ok, false);
  assert.equal(koord.startErlaubt('freigabe', '2026-12-13T10:00:00.000Z').ok, true);
  assert.equal(koord.startErlaubt('durcharbeiten', null).ok, true);
  assert.equal(koord.startErlaubt('nachbessern', null).ok, true);
  assert.equal(koord.startErlaubt('nachbessern', null).grund, '');
  assert.match(koord.startErlaubt('freigabe', null).grund, /Freigabe/);
});

test('stand: der Modus steht im Text, den der Koordinator liest', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  koord.setzeModus(db, 'p1', 'vorschlagen');
  const t = koordw.standText(db, 'p1', 'k1');
  assert.match(t, /Autonomie: Stufe 0 von 3 — Nur vorschlagen/);
  assert.match(t, /gesperrt/);
});
