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

// Autonomie: eine Stufe je Projekt, ohne Zeitfenster. Vorgabe «zuruf», im Chatkopf umstellbar.
test('modus: ohne Einstellung gilt «nur auf Zuruf»', () => {
  const db = basis();
  assert.equal(koord.modus(db, 'p1'), 'zuruf');
});

test('modus: alte Werte werden uebersetzt, damit vorhandene Projekte weiterlaufen', () => {
  const db = basis();
  db.setSetting('koordinator.modus.p1', 'durcharbeiten');
  assert.equal(koord.modus(db, 'p1'), 'selbst');
  db.setSetting('koordinator.modus.p1', 'nachbessern');
  assert.equal(koord.modus(db, 'p1'), 'voll');
  db.setSetting('koordinator.modus.p1', 'freigabe');
  assert.equal(koord.modus(db, 'p1'), 'zuruf');
});

test('modus: gesetzter Modus bleibt, unbekannter wird abgelehnt', () => {
  const db = basis();
  assert.deepEqual(koord.setzeModus(db, 'p1', 'selbst'), { modus: 'selbst', fehler: null });
  assert.equal(koord.modus(db, 'p1'), 'selbst');
  const r = koord.setzeModus(db, 'p1', 'irgendwas');
  assert.ok(r.fehler);
  assert.equal(r.modus, 'selbst');
});

test('modus: Beschriftung für die Oberfläche', () => {
  assert.equal(koord.modusText('zuruf'), 'Nur auf Zuruf');
  assert.equal(koord.modusText('selbst'), 'Startet selbst');
  assert.equal(koord.modusText('voll'), 'Voll autonom');
  // Die Stufe ist die einzige Einstellung: Wecken und Nachbessern folgen aus ihr.
  assert.deepEqual(['zuruf', 'selbst', 'voll'].map((m) => koord.stufe(m)), [0, 1, 2]);
  assert.equal(koord.wecktSich('zuruf'), false);
  assert.equal(koord.wecktSich('selbst'), true);
  assert.equal(koord.darfNachbessern('selbst'), false);
  assert.equal(koord.darfNachbessern('voll'), true);
});

test('start: nur «zuruf» sperrt, die beiden oberen Stufen starten ohne Rueckfrage', () => {
  assert.equal(koord.startErlaubt('zuruf').ok, false);
  assert.equal(koord.startErlaubt('selbst').ok, true);
  assert.equal(koord.startErlaubt('voll').ok, true);
  assert.equal(koord.startErlaubt('voll').grund, '');
  assert.match(koord.startErlaubt('zuruf').grund, /Zuruf/);
});

test('stand: der Modus steht im Text, den der Koordinator liest', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  koord.setzeModus(db, 'p1', 'zuruf');
  const t = koordw.standText(db, 'p1', 'k1');
  assert.match(t, /Autonomie: Stufe 0 von 2 — Nur auf Zuruf/);
  assert.match(t, /gesperrt/);
});

test('stand: auf der hoechsten Stufe darf er nachbessern', () => {
  const db = basis();
  koord.setzeChat(db, 'p1', 'k1');
  koord.setzeModus(db, 'p1', 'voll');
  const t = koordw.standText(db, 'p1', 'k1');
  assert.match(t, /Stufe 2 von 2 — Voll autonom/);
  assert.match(t, /Nachbesserung verlangen/);
});
