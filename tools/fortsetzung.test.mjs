// Fortsetzen statt von vorne. Aufruf: node tools/fortsetzung.test.mjs
// Der wichtigste Punkt: Ein angefangener Lauf behält seine Kennung, und was darin schon durchgemessen ist, wird im
// nächsten Leerlauf nicht noch einmal gespielt. Daran ist die Messung bis zum 2. Dezember gescheitert: 43 von 53
// Läufen brachen ab, und jeder neue Anlauf begann wieder bei der jetzigen Fassung.
import assert from 'node:assert/strict';
import * as fortsetzung from '../server/pruefstand/fortsetzung.ts';

const r = (lauf, teilweise) => ({ variante: 'x', slug: 'v1', ok: true, punkte: 100, dauer: 1, versuche: 1, pakete: 1, lauf, teilweise });

// K1: Nur eine vollständige Messung aus demselben Lauf zählt als fertig
assert.equal(fortsetzung.istFertig([r('L1', false)], 'L1'), true);
assert.equal(fortsetzung.istFertig([r('L1', true)], 'L1'), false, 'ein Teillauf ersetzt den Durchgang nicht');
assert.equal(fortsetzung.istFertig([r('L2', false)], 'L1'), false, 'eine fremde Kennung zählt nicht');
assert.equal(fortsetzung.istFertig([], 'L1'), false);
assert.equal(fortsetzung.istFertig([r('L1', false)], undefined), false, 'ohne Kennung keine Fortsetzung');

// K2: Fertig ist, was in diesem Lauf schon durch die ganze Architektur lief
const m = new Map([
  ['ist', [r('L1', false)]],
  ['v1', [r('L1', true), r('L1', false)]],
  ['v2', [r('L0', false)]],
]);
const f = fortsetzung.fertige(m, 'L1');
assert.deepEqual([...f].sort(), ['ist', 'v1'], 'nur die Fassungen aus diesem Lauf');
assert.equal(f.has('v2'), false, 'eine alte Messung ist kein Ersatz für diesen Lauf');

// K3: Ohne Kennung ist nichts fertig – ein neuer Lauf beginnt bei der jetzigen Fassung
assert.equal(fortsetzung.fertige(m, undefined).size, 0);

// K4: Ein gemerkter Lauf wird unter seiner Kennung fortgesetzt
assert.equal(fortsetzung.kennung({ lauf: 'L7', basis: 'b1' }, 'b1'), 'L7');

// K5: Ändert sich die Fassung, beginnt ein neuer Lauf – sonst würden zwei Rezeptstände gepaart
const neu = fortsetzung.kennung({ lauf: 'L7', basis: 'b1' }, 'b2', new Date('2026-12-02T10:00:00Z'));
assert.notEqual(neu, 'L7');
assert.equal(neu, '2026-12-02T10-00-00-000Z');

// K6: Ohne Gemerktes beginnt ein neuer Lauf
assert.equal(fortsetzung.kennung(null, 'b1', new Date('2026-12-02T10:00:00Z')), '2026-12-02T10-00-00-000Z');

console.log('fortsetzung: alle Prüfungen bestanden');
