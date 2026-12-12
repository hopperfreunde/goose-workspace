// Anbindung der Gates an den Lauf (Meta-Harness, Aufgabe 8). Zwei Beweise fehlten noch:
// 1. Der Beobachter liest den Ereignispuffer und meldet bei fünf gleichen Fehlschlägen einen Abbruch — bei
//    ausgeschaltetem Gate tut er nichts.
// 2. Der Stillewächter kann einen Lauf mit Grund beenden; der Grund kommt als `abbruch` aus dem Kindprozess zurück.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Schleifenwache } from '../laeufer/gates/verdrahtung.ts';
import { Ereignisbeobachter } from '../laeufer/gates/beobachter.ts';
import { exec } from '../ablauf.ts';

const aufruf = (befehl: string, fehler = true) => ({
  sessionUpdate: 'tool_call_update',
  status: fehler ? 'failed' : 'completed',
  title: 'developer__shell',
  rawInput: { command: befehl },
  content: [{ type: 'text', text: fehler ? 'Fehler' : 'ok' }],
});

test('Beobachter aus: der Ereignispuffer wird nicht ausgewertet', () => {
  const b = new Ereignisbeobachter(new Schleifenwache(false));
  const events = Array.from({ length: 5 }, () => aufruf('cat a.ts'));
  const r = b.verarbeite(events);
  assert.equal(r.abbruch, null);
  assert.deepEqual(r.warnungen, []);
});

test('Beobachter an: fünf gleiche Fehlschläge beenden den Schritt', () => {
  const b = new Ereignisbeobachter(new Schleifenwache(true));
  const events = Array.from({ length: 5 }, () => aufruf('cat a.ts'));
  const r = b.verarbeite(events);
  assert.ok(r.abbruch, 'der fünfte gleiche Aufruf liefert einen Abbruchgrund');
  assert.equal(r.warnungen.length, 1, 'die Warnung beim dritten Aufruf wird festgehalten');
});

test('Beobachter zählt nur das Neue: derselbe Puffer zweimal ergibt keinen zweiten Befund', () => {
  const b = new Ereignisbeobachter(new Schleifenwache(true));
  const events = Array.from({ length: 3 }, () => aufruf('cat a.ts'));
  assert.equal(b.verarbeite(events).warnungen.length, 1);
  const zweite = b.verarbeite(events);
  assert.equal(zweite.warnungen.length, 0);
  assert.equal(zweite.abbruch, null);
});

test('Beobachter: laufende Aufrufe zählen nicht mit', () => {
  const b = new Ereignisbeobachter(new Schleifenwache(true));
  const laufend = Array.from({ length: 6 }, () => ({ ...aufruf('cat a.ts'), status: 'in_progress' }));
  const r = b.verarbeite(laufend);
  assert.equal(r.abbruch, null);
  assert.deepEqual(r.warnungen, []);
});

test('Stillewächter beendet den Lauf mit Grund, wenn die Schleifenbremse abbricht', async () => {
  const start = Date.now();
  // Der Wächter fragt alle 10 Sekunden. Der Kindprozess läuft 60 Sekunden, die Stillegrenze liegt bei 120 Sekunden:
  // beendet wird er also nur wegen der Schleifenbremse, nicht wegen Stille.
  const res = await exec(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], process.cwd(), 120000, {}, undefined, {
    quietKillMs: 120000,
    last: () => Date.now(),
    abbruch: () => 'schleife: gleicher Aufruf fünfmal',
  });
  assert.equal(res.abbruch, 'schleife: gleicher Aufruf fünfmal');
  assert.equal(res.stalled, true);
  assert.equal(res.timedOut, false);
  assert.ok(Date.now() - start < 40000, 'der Lauf endet nach dem ersten Wächtertakt, nicht nach der Stillegrenze');
});
