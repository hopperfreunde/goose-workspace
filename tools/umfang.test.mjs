// Der Umfang einer Umsetzung: wie viele Codezeilen sie geändert hat. Aufruf: node tools/umfang.test.mjs
// Die Zahl ist das einzige Aufwandsmaß ohne Rauschen, deshalb muss sie genau zählen und die Dateien auslassen, die
// der Prüfstand selbst schreibt – sonst hinge sie an der Ausführlichkeit des Planers statt an der Arbeit.
import assert from 'node:assert/strict';
import * as umfang from '../server/pruefstand/umfang.ts';

// U1: Hinzugefügte und entfernte Zeilen zählen beide, mehrere Dateien werden summiert.
{
  const aus = ['12\t3\tsrc/warenkorb.mjs', '0\t8\tsrc/preis.mjs'].join('\n');
  assert.equal(umfang.zaehle(aus), 23, '12+3 und 0+8 ergeben 23');
}

// U2: Der Plan, die Aufgabe und die Prüfdatei sind nicht die Arbeit. Sie fließen nicht in die Zahl ein.
{
  const aus = [
    '400\t0\tplan/entwurf.json',
    '60\t0\tAUFGABE.md',
    '3\t0\tpruefen.mjs',
    '1\t0\tpruefen-p01.mjs',
    '5\t2\tsrc/kasse.mjs',
  ].join('\n');
  assert.equal(umfang.zaehle(aus), 7, 'nur die Codeänderung zählt');
}

// U3: Binärdateien und unsaubere Zeilen zählen nicht mit, statt die Summe mit NaN zu vergiften.
{
  assert.equal(umfang.zaehle('-\t-\tlogo.png\n4\t1\tsrc/a.mjs'), 5, 'die Binärzeile fällt weg');
  assert.equal(umfang.zaehle(''), 0, 'ohne Ausgabe null Zeilen');
  assert.equal(umfang.zaehle('Unsinn ohne Spalten'), 0);
}

// U4: Fehlt der Ausgangsstand, gibt es keine Zahl – nicht etwa null Zeilen, denn das sähe wie die knappste Lösung aus.
{
  const x = await umfang.miss('/tmp', '', async () => ({ code: 0, out: '3\t1\tsrc/a.mjs' }));
  assert.equal(x, undefined, 'ohne Basis keine Messung');
  const y = await umfang.miss('/tmp', 'abc', async () => ({ code: 1, out: '3\t1\tsrc/a.mjs' }));
  assert.equal(y, undefined, 'ein gescheitertes git ist keine Messung von null');
  const z = await umfang.miss('/tmp', 'abc', async () => ({ code: 0, out: '3\t1\tsrc/a.mjs' }));
  assert.equal(z, 4, 'sonst zählt die Ausgabe');
}

console.log('Umfang: alle Pruefungen bestanden');
