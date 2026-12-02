// Was der Hüter von einem Fehlschlag zu lesen bekommt.
// Aufruf: node tools/belegtext.test.mjs
//
// Hintergrund: In den Belegen der Nacht stand als Begründung nur «Kommando fehlgeschlagen: node pruefen.mjs (exit 1)».
// Die Stufe («[Schwer: Warenkorb…]») und die Ursache standen im anderen Feld und wurden nicht gezeigt. Der Hüter riet
// deshalb, welche Anweisung fehlt, und schlug Nacht für Nacht dieselbe Rundungsregel vor.
import assert from 'node:assert/strict';
import { grundAusfuehrlich } from '../server/laeufer/abnahmefehler.ts';
import { belegText } from '../server/pruefstand/entwurf.ts';

// Ein Absturz im Prüfbefehl: die Ursache steht im Stapelaufruf, die letzten Zeilen sind nichtssagend.
const absturz = [
  'Kommando fehlgeschlagen: node pruefen-p01.mjs (exit 1)',
  'file:///tmp/pruefen-p01.mjs:3',
  "throw new Error('brutto ist noch nicht umgesetzt');",
  '^',
  'Error: brutto ist noch nicht umgesetzt',
  '    at brutto (file:///tmp/src/preis.mjs:3:9)',
  '    at file:///tmp/pruefen-p01.mjs:6:28',
  'Node.js v24.22.3',
].join('\n');

const a = grundAusfuehrlich(absturz);
assert.ok(a.startsWith('Kommando fehlgeschlagen'), 'der Kopf bleibt erhalten');
assert.ok(a.includes('Error: brutto ist noch nicht umgesetzt'), 'die Ursache steht drin: ' + a);
assert.ok(!a.includes('Node.js v24'), 'die Versionszeile verdrängt die Ursache nicht');

// Eine geprüfte Zusicherung: die FEHLER-Zeile ist die Ursache, nicht die letzte Zeile.
const zusicherung = [
  'Kommando fehlgeschlagen: node pruefen.mjs (exit 1)',
  "FEHLER brutto(999, 7) = 1068, erwartet 1069",
  'PRUEFUNG FEHLGESCHLAGEN: 1 von 16 Faellen',
].join('\n');
const b = grundAusfuehrlich(zusicherung);
assert.ok(b.includes('FEHLER brutto(999, 7) = 1068, erwartet 1069'), 'die Abweichung steht drin: ' + b);

// Ohne erkennbare Ursache bleibt das bisherige Verhalten: Kopf und Schluss.
const c = grundAusfuehrlich('Kommando fehlgeschlagen: node x (exit 1)\nZeile A\nZeile B\nZeile C');
assert.ok(c.includes('Zeile B') && c.includes('Zeile C'), 'der Schluss bleibt: ' + c);

// Ein Beleg nennt Stufe und Ursache; die Ausgabe des Prüfbefehls hängt dahinter.
assert.equal(
  belegText({ variante: 'Jetzige Fassung', fehler: '[Schwer: Warenkorb] agentctl meldet ESKALATION', beleg: '[code] node pruefen.mjs (exit 1)' }),
  '[Schwer: Warenkorb] agentctl meldet ESKALATION → [code] node pruefen.mjs (exit 1)',
);
assert.equal(belegText({ variante: 'v1', fehler: 'nur ein Feld' }), 'nur ein Feld');
assert.equal(belegText({ variante: 'v1' }), 'ohne Angabe');

console.log('belegtext: alle Prüfungen bestanden');
