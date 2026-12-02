// Die Aufwandsachse: Tokens und Zeit sind die zweite Dimension neben der Trefferquote.
// Aufruf: node tools/aufwand.test.mjs
// Zwei Richtungen derselben Grenze: teuer ist ein Veto, deutlich billiger bei gleicher Trefferlage ein Grund zur
// Übernahme. Ohne Messwerte (kein Protokoll) entscheidet allein die Trefferquote – kein Veto aus dem Nichts.
import assert from 'node:assert/strict';
import * as aufwand from '../server/pruefstand/aufwand.ts';

// A1: Gleicher Aufwand ist kein Veto.
{
  const v = aufwand.pruefe({ tokens: 1000, dauer: 1000 }, { tokens: 1000, dauer: 1000 });
  assert.equal(v.veto, false);
  assert.equal(v.faktor, 1);
}

// A2: Ein Drittel teurer ist noch erlaubt, das Doppelte nicht. Die Grenze liegt bewusst zwischen beidem.
{
  assert.equal(aufwand.pruefe({ tokens: 1000, dauer: 1000 }, { tokens: 1300, dauer: 1300 }).veto, false, '30 Prozent teurer geht noch');
  const v = aufwand.pruefe({ tokens: 1000, dauer: 1000 }, { tokens: 2000, dauer: 2000 });
  assert.equal(v.veto, true);
  assert.match(v.grund, /2-Fache|das 2-Fache/);
}

// A3: Jedes Maß zählt gleich; fehlt eines, zählt das andere. Ohne jedes Maß gibt es kein Veto.
{
  const nurZeit = aufwand.pruefe({ dauer: 100 }, { dauer: 200 });
  assert.equal(nurZeit.veto, true, 'die Zeit allein genügt für ein Veto');
  assert.equal(aufwand.pruefe({}, {}).veto, false, 'ohne Messwerte kein Veto');
  assert.equal(aufwand.faktor({ tokens: 0, dauer: 0 }, { tokens: 500, dauer: 500 }), null);
}

// A4: Gleiche Trefferlage, aber ein Viertel billiger – das ist eine Übernahme wert.
{
  const s = aufwand.sparsamer({ tokens: 1000, dauer: 1000 }, { tokens: 750, dauer: 750 });
  assert.equal(s.sparsam, true);
  assert.match(s.grund, /0,75-Fache/);
}

// A5: Ein paar Prozent sind Messtoleranz, kein Fortschritt.
{
  assert.equal(aufwand.sparsamer({ tokens: 1000, dauer: 1000 }, { tokens: 950, dauer: 950 }).sparsam, false);
}

// A6: Teurer ist nie «sparsam», auch wenn es zufällig unter der Grenze läge – die Grenze gilt nur nach unten.
{
  assert.equal(aufwand.sparsamer({ tokens: 1000, dauer: 1000 }, { tokens: 1200, dauer: 1200 }).sparsam, false);
  assert.equal(aufwand.sparsamer({ tokens: 1000, dauer: 1000 }, {}).sparsam, false, 'ohne Messwerte kein Urteil');
}

// A7: aus() liest die Maße eines Laufs, ohne zu werfen, wenn sie fehlen.
{
  assert.deepEqual(aufwand.aus({ tokens: 12, dauer: 34 }), { tokens: 12, dauer: 34 });
  assert.deepEqual(aufwand.aus({}), { tokens: 0, dauer: 0 });
}

console.log('Aufwand: alle Prüfungen bestanden.');
