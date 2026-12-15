// Der Chronist verknüpft nur, was fehlt: Überschriften finden, Verweise ergänzen, Überholtes und
// Liegengebliebenes melden. Geprüft wird in einem Wegwerfordner, ohne Server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as chronist from '../server/chronist.ts';
import * as stelle from '../server/registertext.ts';
import * as zettel from '../server/zettel.ts';

function ordner(dateien) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'chronist-'));
  fs.mkdirSync(path.join(d, 'plan'), { recursive: true });
  for (const [name, text] of Object.entries(dateien)) {
    const f = path.join(d, 'plan', name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text, 'utf8');
  }
  return d;
}

const eintrag = (b) => ({
  id: 'e1', bereich: 'Technik', thema: 'Becken', titel: 'Filtern', text: '',
  zustand: 'geplant', gewicht: 'jetzt', gewichtGrund: '', ausfuehrer: null, vorhaben: null,
  schritte: [], erstellt: '2026-12-01T10:00:00.000Z', geaendert: '2026-12-01T10:00:00.000Z', ...b,
});
const reg = (eintraege) => ({ version: 1, eintraege });

test('verknuepfen: Schritt bekommt die Überschrift, die genauso heisst', () => {
  const d = ordner({ 'FAHRPLAN.md': '# Plan\n\n## Filtern einbauen\n\nText.\n\n## Wasser\n\nText.\n' });
  const r = chronist.lauf(d, reg([eintrag({ schritte: [{ id: 's1', titel: 'filtern einbauen', quelle: null, zustand: 'offen' }] })]));
  assert.equal(r.geaendert, 1);
  const q = r.reg.eintraege[0].schritte[0].quelle;
  assert.equal(q.datei, 'plan/FAHRPLAN.md');
  assert.equal(q.ueberschrift, 'Filtern einbauen');
});

test('verknuepfen: ein gesetzter Verweis bleibt unangetastet', () => {
  const d = ordner({ 'A.md': '## Filtern einbauen\n\nText.\n' });
  const eigene = { datei: 'plan/A.md', ueberschrift: 'Filtern einbauen' };
  const r = chronist.lauf(d, reg([eintrag({ schritte: [{ id: 's1', titel: 'Filtern einbauen', quelle: eigene, zustand: 'offen' }] })]));
  assert.equal(r.geaendert, 0);
  assert.deepEqual(r.reg.eintraege[0].schritte[0].quelle, eigene);
});

test('ueberholt: Verweis auf eine verschwundene Überschrift wird gemeldet', () => {
  const d = ordner({ 'A.md': '## Wasser\n\nText.\n' });
  const r = chronist.lauf(d, reg([eintrag({ schritte: [{ id: 's1', titel: 'Filtern', quelle: { datei: 'plan/A.md', ueberschrift: 'Filtern' }, zustand: 'offen' }] })]));
  const u = r.vorschlaege.filter((v) => v.art === 'ueberholt');
  assert.equal(u.length, 1);
  assert.match(u[0].text, /Filtern/);
});

test('ueberholt: erledigte Einträge werden nicht gemeldet', () => {
  const d = ordner({ 'A.md': '## Wasser\n' });
  const r = chronist.lauf(d, reg([eintrag({ zustand: 'abgenommen', schritte: [{ id: 's1', titel: 'Filtern', quelle: { datei: 'plan/A.md', ueberschrift: 'Filtern' }, zustand: 'fertig' }] })]));
  assert.equal(r.vorschlaege.filter((v) => v.art === 'ueberholt').length, 0);
});

test('wiedervorlage: offen und lange nicht bewegt', () => {
  const jetzt = Date.parse('2026-12-13T12:00:00.000Z');
  const r = chronist.wiedervorlage(reg([
    eintrag({ id: 'alt', geaendert: '2026-12-01T10:00:00.000Z' }),
    eintrag({ id: 'neu', geaendert: '2026-12-12T10:00:00.000Z' }),
    eintrag({ id: 'fertig', zustand: 'abgenommen', geaendert: '2026-11-01T10:00:00.000Z' }),
  ]), chronist.WIEDERVORLAGE_TAGE, jetzt);
  assert.deepEqual(r.map((v) => v.eintrag), ['alt']);
  assert.match(r[0].text, /12 Tagen/);
});

test('Abnahmezettel: nur laufende Aufträge, Punkte aus den offenen Schritten', () => {
  assert.equal(zettel.zettel(eintrag({ zustand: 'geplant' })), null);
  const z = zettel.zettel(eintrag({
    zustand: 'inArbeit', ausfuehrer: { art: 'chat', id: 'abc' },
    geaendert: new Date().toISOString(),
    schritte: [
      { id: 's1', titel: 'Pumpe einbauen', zustand: 'offen', quelle: { datei: 'plan/A.md', ueberschrift: 'Pumpe' } },
      { id: 's2', titel: 'Lärm messen', zustand: 'fertig', quelle: null },
    ],
  }));
  assert.deepEqual(z.punkte, ['Pumpe einbauen']);
  assert.equal(z.ort, 'Zweig chat/abc');
  assert.match(z.kopf, /Filtern/);
  assert.deepEqual(z.dateien, ['plan/A.md · Pumpe']);
});

test('unsichtbare Marke: der Absatz mit <!-- stand:w8e2 --> wird gefunden', () => {
  const doc = '# Plan\n\n## Wasser\n\n<!-- stand:w8e2 -->\nDie Pumpe läuft im Kreis.\n\nAnderer Absatz.\n';
  assert.equal(stelle.absatz(doc, 'stand:w8e2'), '<!-- stand:w8e2 -->\nDie Pumpe läuft im Kreis.');
  assert.equal(stelle.ueberschriftVon(doc, 'stand:w8e2'), 'Wasser');
  assert.equal(stelle.absatz(doc, 'stand:gibtsnicht'), '');
});
