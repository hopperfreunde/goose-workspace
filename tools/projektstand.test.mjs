// Test für S3 (Projektversion über Tags): node --test tools/projektstand.test.mjs
// Prüft in einem Wegwerf-Repository: Zählung beginnt bei 1, steigt um eins ab dem höchsten Stand,
// Nachricht nennt die Vorhaben, keine Doppelvergabe auf demselben Commit, und die Installation bleibt unberührt.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serverQuelle } from './serverquelle.mjs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as ps from '../server/projektstand.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'projektstand-'));
const g = (args) => execFileSync('git', ['-C', tmp, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
const git = async (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim();
const commit = (n) => { fs.writeFileSync(path.join(tmp, 'f.txt'), String(n)); g(['add', '-A']); g(['commit', '-q', '-m', 'c' + n]); };

// reine Zählung
assert.equal(ps.naechste([]), 1);
assert.equal(ps.naechste(['stand-2', 'stand-10', 'v1.2', 'workspace-v0.064', 'stand-x']), 11);
assert.match(ps.nachricht(3, ['v-67', 'v-70'], 'Einspielen'), /Projekt Stand 3: Nr\. 67, Nr\. 70/);

// Kriterium 2: Projekt ohne Tags beginnt bei 1
g(['init', '-q']); commit(1);
assert.equal(ps.aktuell(tmp), 0);
assert.equal(await ps.setzen(git, tmp, ['v-1'], 'Standard'), 1);
assert.equal(g(['tag', '--list', 'stand-*']), 'stand-1');
assert.match(g(['tag', '-n9', '--list', 'stand-1']), /Nr\. 1/);
assert.equal(g(['cat-file', '-t', 'stand-1']), 'tag', 'Tag muss annotiert sein');

// derselbe Commit bekommt keinen zweiten Stand
assert.equal(await ps.setzen(git, tmp, ['v-1'], 'Standard'), 1);
assert.equal(g(['tag', '--list', 'stand-*']).split(/\r?\n/).length, 1);

// Kriterium 1: höchster vorhandener Stand plus eins, auch bei Lücken
commit(2); g(['tag', '-a', 'stand-7', '-m', 'von Hand']);
commit(3);
assert.equal(await ps.setzen(git, tmp, ['v-2'], 'Einspielen'), 8);
assert.equal(ps.aktuell(tmp), 8);

// Kriterium 4: main.ts schreibt stand.json nirgends, nur der Einspieler tut das. Ausnahme mit Grund:
// update.ts legt stand.json im Quellordner eines neuen Pakets an (Beschreibung des neuen Stands), nie in der
// laufenden Installation. Geprüft wird deshalb die Regel, nicht ein Wort im Gesamttext.
const main = serverQuelle();
assert.doesNotMatch(fs.readFileSync(new URL('../server/main.ts', import.meta.url), 'utf8'), /writeFileSync\([^)]*stand\.json/);
const schreiber = main.match(/writeFileSync\([^;\n]*stand\.json/g) || [];
assert.equal(schreiber.length, 1, 'genau eine Stelle schreibt stand.json, gefunden: ' + schreiber.length);
assert.match(schreiber[0], /quelle/, 'und zwar in den Quellordner des Pakets, nicht in die laufende Installation');
const ein = fs.readFileSync(new URL('./einspielen.mjs', import.meta.url), 'utf8');
assert.match(ein, /'workspace-v0\.' \+ String\(nummer\)\.padStart\(3, '0'\)/);

// alle Übernahmestellen setzen einen Stand
assert.ok((main.match(/projektstand\.setzen\(/g) || []).length >= 5, 'jede Übernahmestelle setzt einen Stand');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('projektstand.test: alle Prüfungen bestanden');
