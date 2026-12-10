// Prüft, dass dem Überwacher die Prüfbefehle als getrennte, nummerierte Befehle gezeigt werden und nicht mit einem
// Trennzeichen wie «;;», das er für einen Syntaxfehler der Prüfung hielt. Ohne Modellaufruf.
// Aufruf: node tools/ueberwachertext.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as U from '../server/laeufer/ueberwacher.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'ueberwachertext-'));
fs.mkdirSync(path.join(ordner, 'plan'), { recursive: true });
fs.writeFileSync(path.join(ordner, 'plan', 'pruefung.json'), JSON.stringify({ kommandos: ['sh a.sh', 'sh b.sh'], timeoutSec: 300 }));
const text = U.pruefungText(ordner);
assert.ok(!text.includes(';;'), 'kein Trennzeichen ;; in der Anzeige');
assert.match(text, /2 getrennten Befehlen/);
assert.match(text, /Befehl 1: sh a\.sh\nBefehl 2: sh b\.sh/);
assert.match(text, /300 s/);
fs.rmSync(ordner, { recursive: true, force: true });
console.log('ok ueberwachertext');
