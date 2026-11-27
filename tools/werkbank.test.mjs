// Prüft die Slices Werkbank (S14) ohne Modell: verwerfen, umsortieren, hinzufügen, teilen, umschneiden.
// Aufruf: node tools/werkbank.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as plan from '../server/plan.ts';
import * as W from '../server/werkbank.ts';

const schaetzung = { machbarkeit: 'machbar', rueckmeldung: '', schritte: [], problemrisiko: 0, kosten: null, planer: 'T', at: '' };
const slice = (happy) => ({ happy, schichten: { daten: true, logik: true, ui: true }, nogos: [] });

function bau(n = 3) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'werkbank-'));
  const p = plan.emptyPlan();
  const d = (titel, teil) => ({ tags: [], paket: null, art: 'feature', titel, beschreibung: '## Abnahmekriterien\n- [Durchstich] geht', bereich: '', schwere: null, gruppe: 'Notizen', teil, abhaengig: [], abhaengigNeu: [], aehnlich: [], schaetzung, slice: slice('Notiz ' + teil + ' geht') });
  const ids = plan.acceptDrafts(folder, p, Array.from({ length: n }, (_, i) => d('Slice ' + (i + 1), i + 1)));
  return { folder, p, g: p.items.find((i) => i.gruppe), ids };
}

// 1. Verwerfen mit Grund: Status, Grund im Gespräch, und der nächste Slice bleibt nicht gesperrt (normaler Schnitt)
{
  const { p, g, ids } = bau();
  const r = W.verwerfen(p, ids[0], 'bringt dem Nutzer nichts');
  assert.equal(r.g, g.id);
  assert.equal(p.items.find((i) => i.id === ids[0]).status, 'verworfen');
  assert.match(p.items.find((i) => i.id === ids[0]).schaetzung.diskussion.at(-1).text, /bringt dem Nutzer nichts/);
  assert.equal(plan.blockReason(p, p.items.find((i) => i.id === ids[1])), null);
  assert.throws(() => W.verwerfen(p, ids[1], '   '), /Grund/);
  assert.throws(() => W.verwerfen(p, ids[0], 'nochmal'), /offener Slice/);
}

// 2. Umsortieren offener Slices: Teilenummern und Auftrag wandern mit, nach dem Start ist gesperrt
{
  const { p, g, ids } = bau();
  const w = W.reihenfolge(p, g.id, [ids[2], ids[0], ids[1]]);
  assert.deepEqual(w, [ids[2], ids[0], ids[1]]);
  assert.equal(p.items.find((i) => i.id === ids[2]).teil, 1);
  assert.equal(p.items.find((i) => i.id === ids[0]).teil, 2);
  const pos = p.order.indexOf(g.id);
  assert.deepEqual(p.order.slice(pos + 1, pos + 4), [ids[2], ids[0], ids[1]]);
  assert.throws(() => W.reihenfolge(p, g.id, [ids[0], ids[0], ids[1]]), /genau einmal/);
  plan.setStatus(p, p.items.find((i) => i.id === ids[2]), 'bearbeitung');
  assert.throws(() => W.reihenfolge(p, g.id, [ids[1], ids[0], ids[2]]), /nur ändern, solange kein Slice begonnen hat/);
}

// 3. Vorschläge lesen: fremde Formen werden zu Titel, Happy Path und Kriterien, Doppelte fliegen raus
{
  const v = W.cleanVorschlaege({ slices: [{ titel: 'A', happy: 'x', abnahmekriterien: ['- eins', '2. zwei'] }, { title: 'a' }, { titel: 'B' }] });
  assert.deepEqual(v.map((x) => x.titel), ['A', 'B']);
  assert.deepEqual(v[0].kriterien, ['eins', 'zwei']);
  assert.deepEqual(W.cleanVorschlaege([{ titel: 'C' }, { titel: 'D' }]).map((x) => x.titel), ['C', 'D']);
  assert.deepEqual(W.cleanVorschlaege({ eintraege: [{ titel: 'E' }] }).map((x) => x.titel), ['E']);
  assert.deepEqual(W.cleanVorschlaege(null), []);
}

// 4. Hinzufügen: der neue Slice tritt hinter den Anker, die folgenden rücken nach, Beschreibung liegt bereit
{
  const { folder, p, g, ids } = bau();
  const neu = W.hinzufuegen(folder, p, g.id, { slices: [{ titel: 'Notiz teilen', happy: 'Notiz mit anderen teilen', kriterien: ['Link funktioniert'] }] }, ids[0]);
  assert.equal(neu.length, 1);
  const it = p.items.find((i) => i.id === neu[0]);
  assert.equal(it.teil, 2);
  assert.equal(p.items.find((i) => i.id === ids[1]).teil, 3);
  assert.equal(p.order.indexOf(neu[0]), p.order.indexOf(ids[0]) + 1);
  assert.match(fs.readFileSync(plan.docPfad(folder, neu[0]), 'utf8'), /Link funktioniert/);
}

// 5. Teilen: aus einem offenen Slice werden zwei, der alte bleibt als verworfen erhalten
{
  const { folder, p, g, ids } = bau();
  const neu = W.teilen(folder, p, ids[1], [{ titel: 'Notiz anlegen' }, { titel: 'Notiz speichern' }]);
  assert.equal(neu.length, 2);
  assert.equal(p.items.find((i) => i.id === ids[1]).status, 'verworfen');
  assert.deepEqual(neu.map((id) => p.items.find((i) => i.id === id).teil), [2, 3]);
  assert.equal(p.items.find((i) => i.id === ids[2]).teil, 4);
  assert.throws(() => W.teilen(folder, p, ids[1], [{ titel: 'x' }, { titel: 'y' }]), /offener Slice/);
  assert.throws(() => W.teilen(folder, p, ids[2], [{ titel: 'nur eins' }]), /genau zwei/);
}

// 6. Umschneiden: alter Verbund wird ersetzt, alle alten Slices sind verworfen, mindestens zwei neue nötig
{
  const { folder, p, g, ids } = bau();
  assert.throws(() => W.umschneiden(folder, p, g.id, [{ titel: 'nur eins' }]), /mindestens zwei/);
  const neu = W.umschneiden(folder, p, g.id, { slices: [{ titel: 'Notiz erfassen' }, { titel: 'Notiz wiederfinden' }, { titel: 'Notiz teilen' }] });
  assert.equal(neu.length, 3);
  assert.ok(ids.every((id) => p.items.find((i) => i.id === id).status === 'verworfen'));
  assert.deepEqual(neu.map((id) => p.items.find((i) => i.id === id).teil), [1, 2, 3]);
  assert.equal(p.items.find((i) => i.id === g.id).tor, null);
  const pos = p.order.indexOf(g.id);
  assert.deepEqual(p.order.slice(pos + 1, pos + 4), neu);
  plan.savePlan(folder, p);
  assert.equal(plan.loadPlan(folder).items.filter((i) => i.eltern === g.id && i.status === 'offen').length, 3);
}

console.log('werkbank.test.mjs: alle Prüfungen bestanden');


