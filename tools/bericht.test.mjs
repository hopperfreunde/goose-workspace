// Prüft den Prüferbericht in drei Sprachstufen (server/bericht.ts) und die Profile: node tools/bericht.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serverQuelle } from './serverquelle.mjs';
import * as bericht from '../server/bericht.ts';
import * as profile from '../server/profile.ts';

// Kriterien 1 und 2: Prüfer bei Standard und Deep, nicht bei Quick Fix
const pr = (id) => profile.PROFILE.find((p) => p.id === id).pruefer;
assert.equal(pr('standard'), true); assert.equal(pr('deep'), true); assert.equal(pr('quick'), false);

const B = bericht.BEISPIEL;
const pfad = /[\w-]+\.(tsx?|mjs|json|md)\b|web\/src|`/;
const kommando = /\bnpm\b|\bgit\b|typecheck|\bnode\b/;

for (const fach of [0, 20, 50, 90, 100]) for (const laenge of [0, 50, 100]) {
  for (const d of [B, { ...B, urteil: 'FAIL', kriterien: [{ ...B.kriterien[0], erfuellt: false, grund: 'In `web/src/Vorhaben.tsx` fehlt der Filter, `npm run build` scheitert' }, ...B.kriterien.slice(1)] }, { ...B, mitPruefer: false, kriterien: [], kriterienText: ['Die Datei server/x.ts liefert 3'], nogos: [] }]) {
    const t = bericht.bauen(d, fach, laenge);
    // Kriterium 3: in jeder Stufe Urteil, «Das musst du selbst prüfen», «Bewusst nicht gebaut»
    assert.match(t, /\*\*Urteil:\*\*/, 'Urteil fehlt bei ' + fach + '/' + laenge);
    assert.ok(t.includes('Das musst du selbst prüfen'), 'Selbst prüfen fehlt bei ' + fach + '/' + laenge);
    assert.ok(t.includes('Bewusst nicht gebaut'), 'Nicht gebaut fehlt bei ' + fach + '/' + laenge);
    // Kriterium 4: bei Fachlichkeit 20 weder Dateinamen noch Kommandos
    if (fach <= 20) { assert.doesNotMatch(t, pfad, 'Dateiname bei ' + fach + ': ' + t); assert.doesNotMatch(t, kommando, 'Kommando bei ' + fach + ': ' + t); }
  }
}
// Kriterium 4: bei Fachlichkeit 90 Dateinamen und Kommandos enthalten
const f90 = bericht.bauen(B, 90, 50);
assert.match(f90, /web\/src\/Vorhaben\.tsx/); assert.match(f90, /npm run typecheck/);
assert.equal(bericht.stufeVon(20), 'einfach'); assert.equal(bericht.stufeVon(50), 'mittel'); assert.equal(bericht.stufeVon(90), 'fach');
// Entschärfen lässt normale Wörter stehen
assert.equal(bericht.entschaerfen('Typprüfung und Build liefen, die Liste ist sichtbar.'), 'Typprüfung und Build liefen, die Liste ist sichtbar.');
assert.equal(bericht.entschaerfen('Siehe server/main.ts und npm run build.'), 'Siehe eine Datei und ein Prüfbefehl.');

// Kriterium 5: Der Bericht geht nur in den Arbeitsverlauf (post), nie in Auftragsdateien oder Eingaben an Agenten
for (const f of ['server/auftrag.ts', 'server/kontext.ts', 'server/ablauf.ts', 'server/planner.ts']) {
  if (fs.existsSync(f)) assert.ok(!/bericht/i.test(fs.readFileSync(f, 'utf8').replace(/Prüfbericht \d|pruefbericht-/g, '')), f + ' nutzt den Bericht');
}
const main = serverQuelle();
const nutz = [...main.matchAll(/bericht\.bauen\([^\n]*/g)].map((m) => m[0]);
assert.ok(nutz.length >= 2, 'bericht.bauen wird nicht genutzt');
for (const z of nutz) assert.ok(/post\(pid, bericht\.bauen|text: bericht\.bauen/.test(main.slice(main.indexOf(z) - 12, main.indexOf(z) + z.length)), 'bericht.bauen außerhalb von post/Vorschau: ' + z.slice(0, 80));
console.log('bericht.test: alles grün');
