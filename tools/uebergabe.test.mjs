// Das Übergabeprotokoll beim Schnitt: Der neue Koordinator muss alles Wichtige in einem Blatt finden,
// der alte Chat bleibt lesbar. Geprüft wird ohne Server mit einer kleinen Ablage.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as koord from '../server/koordinator.ts';
import * as uebergabe from '../server/uebergabe.ts';

function projekt(folder) {
  const einstellungen = new Map();
  const chats = [
    { id: 'k1', project_id: 'p1', title: 'Koordinator: Testprojekt', deleted_at: null, archived: 0, outcome: null },
    { id: 'a', project_id: 'p1', title: 'Welle 8: Karten', deleted_at: null, archived: 0, outcome: 'done' },
    { id: 'b', project_id: 'p1', title: 'Noch in Arbeit', deleted_at: null, archived: 0, outcome: null },
  ];
  const db = {
    getSetting: (k) => (einstellungen.has(k) ? einstellungen.get(k) : null),
    setSetting: (k, v) => einstellungen.set(k, v),
    chat: (id) => chats.find((c) => c.id === id),
  };
  const p = { id: 'p1', name: 'Testprojekt', folder };
  return { db, p, chats };
}

test('Protokoll enthält Ziel, Register, geleitete Chats und Regeln', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uebergabe-'));
  fs.mkdirSync(path.join(folder, 'plan'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'plan', 'ziel.md'), '# Ziel\nEine Karten-App für Kinder.\n');
  fs.writeFileSync(path.join(folder, 'plan', 'entscheidungen.md'), '## 2026-12-13 · Karten zuerst\nWeil ohne Karten nichts geht.\n');
  fs.writeFileSync(path.join(folder, 'plan', 'register.json'), JSON.stringify({
    eintraege: [
      { id: 'e1', thema: 'Karten', titel: 'Karten zeichnen', zustand: 'laeuft' },
      { id: 'e2', thema: 'Karten', titel: 'Karten prüfen', zustand: 'wartet' },
    ],
  }));
  const { db, p } = projekt(folder);
  koord.setzeChat(db, 'p1', 'k1');
  koord.uebergeben(db, 'p1', 'a');
  koord.uebergeben(db, 'p1', 'b');
  koord.setzeModus(db, 'p1', 'nachbessern');
  koord.berichtMerken(db, 'p1', 'frage', 'Sollen die Karten bunt sein?');

  const t = uebergabe.protokoll(db, p, 'k1');
  assert.match(t, /# Übergabeprotokoll Koordinator/);
  assert.match(t, /Projekt: Testprojekt/);
  assert.match(t, /Eine Karten-App für Kinder/, 'Das Ziel steht im Protokoll');
  assert.match(t, /Autonomie: Stufe 3 von 3 — Selbst nachbessern/);
  assert.match(t, /Welle 8: Karten — fertig/, 'Der Ausgang des geleiteten Chats steht dabei');
  assert.match(t, /Noch in Arbeit — offen oder in Arbeit/);
  assert.match(t, /Sollen die Karten bunt sein\?/, 'Offene Fragen kommen mit');
  assert.match(t, /Weil ohne Karten nichts geht/, 'Die letzte Entscheidung kommt mit');
  assert.match(t, /Höchstens drei Chats gleichzeitig/, 'Die Grenzen stehen im Protokoll');
  assert.match(t, /Du kennst seinen Verlauf nicht/, 'Der neue Koordinator weiß, dass er den alten Verlauf nicht hat');
  assert.equal(t.includes('Fremder Chat'), false, 'Fremde Chats kommen nicht mit');
  fs.rmSync(folder, { recursive: true, force: true });
});

test('Protokoll kommt auch ohne plan-Ordner zurecht', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uebergabe-leer-'));
  const { db, p } = projekt(folder);
  koord.setzeChat(db, 'p1', 'k1');
  const t = uebergabe.protokoll(db, p, 'k1');
  assert.match(t, /noch kein Ziel/);
  assert.match(t, /Geleitete Chats \(0\)/);
  fs.rmSync(folder, { recursive: true, force: true });
});

test('Ablegen schreibt die Datei ins Projekt', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uebergabe-datei-'));
  const { p } = projekt(folder);
  const rel = uebergabe.ablegen(p, '# Protokoll');
  assert.equal(rel, 'plan/uebergabe-koordinator.md');
  assert.equal(fs.readFileSync(path.join(folder, 'plan', 'uebergabe-koordinator.md'), 'utf8').trim(), '# Protokoll');
  fs.rmSync(folder, { recursive: true, force: true });
});
