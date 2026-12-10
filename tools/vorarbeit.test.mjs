// Prüft die Übernahme der Vorarbeit beim Neustart eines Direktlaufs: ohne Vorarbeit frisch, mit Commits und mit
// ungesicherten Änderungen fortgesetzt, mit neuem Hauptzweig eingearbeitet, bei Konflikt frisch mit Etikett.
// Aufruf: node tools/vorarbeit.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as V from '../server/laeufer/vorarbeit.ts';

const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'vorarbeit-'));
const git = (cwd, args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const haupt = {
  git: async (cwd, args) => git(cwd, args),
  raeumeArbeitsordner: async (repo, wt) => { try { git(repo, ['worktree', 'remove', '--force', wt]); } catch { /* */ } fs.rmSync(wt, { recursive: true, force: true }); git(repo, ['worktree', 'prune']); },
};
function neuesRepo(name) {
  const d = path.join(wurzel, name); fs.mkdirSync(path.join(d, 'plan', 'lauf'), { recursive: true });
  git(d, ['init', '-q', '-b', 'master']); fs.writeFileSync(path.join(d, 'a.txt'), 'a\n'); fs.writeFileSync(path.join(d, '.gitignore'), 'plan/\n');
  git(d, ['add', '-A']); git(d, ['commit', '-q', '-m', 'start']); return d;
}
const kopf = (d) => git(d, ['rev-parse', 'HEAD']).trim();
const wtVon = (d, id) => d + '.wt/' + id;
async function start(d, id) { return V.arbeitsordnerBereiten(haupt, d, wtVon(d, id), 'vorhaben/' + id, kopf(d), id); }

// 1. Ohne Vorarbeit: frischer Zweig, kein Satz, kein Hinweis.
{
  const d = neuesRepo('r1');
  assert.equal(await start(d, 'v-1'), '');
  assert.ok(fs.existsSync(wtVon(d, 'v-1')));
  assert.equal(V.vorarbeitHinweis(d, wtVon(d, 'v-1')), '');
}
// 2. Mit Commit und ungesicherter Änderung: beides bleibt erhalten, Etikett und Hinweis entstehen.
{
  const d = neuesRepo('r2'); await start(d, 'v-2'); const w = wtVon(d, 'v-2');
  fs.writeFileSync(path.join(w, 'neu1.js'), '1\n'); git(w, ['add', '-A']); git(w, ['commit', '-q', '-m', 'erster']);
  fs.writeFileSync(path.join(w, 'neu2.js'), '2\n'); // nicht committet
  const satz = await start(d, 'v-2');
  assert.match(satz, /Vorarbeit des letzten Laufs übernommen \(2 Commits, 2 Dateien/);
  assert.ok(fs.existsSync(path.join(w, 'neu1.js')) && fs.existsSync(path.join(w, 'neu2.js')), 'Dateien erhalten');
  assert.match(git(d, ['tag', '-l', 'archiv/v-2-versuch-*']), /archiv\/v-2-versuch-/);
  assert.match(V.vorarbeitHinweis(d, w), /neu1\.js/);
  // Zweimal hintereinander gestartet: bleibt stabil.
  await start(d, 'v-2'); assert.ok(fs.existsSync(path.join(w, 'neu2.js')));
}
// 3. Hauptzweig ist weitergelaufen: wird eingearbeitet, die Vorarbeit bleibt.
{
  const d = neuesRepo('r3'); await start(d, 'v-3'); const w = wtVon(d, 'v-3');
  fs.writeFileSync(path.join(w, 'neu.js'), 'x\n'); git(w, ['add', '-A']); git(w, ['commit', '-q', '-m', 'arbeit']);
  fs.writeFileSync(path.join(d, 'andere.txt'), 'm\n'); git(d, ['add', '-A']); git(d, ['commit', '-q', '-m', 'master weiter']);
  const satz = await start(d, 'v-3');
  assert.match(satz, /Hauptzweig ist eingearbeitet/);
  assert.ok(fs.existsSync(path.join(w, 'neu.js')) && fs.existsSync(path.join(w, 'andere.txt')));
}
// 4. Konflikt mit dem Hauptzweig: frischer Zweig, Vorarbeit nur als Etikett.
{
  const d = neuesRepo('r4'); await start(d, 'v-4'); const w = wtVon(d, 'v-4');
  fs.writeFileSync(path.join(w, 'a.txt'), 'zweig\n'); git(w, ['add', '-A']); git(w, ['commit', '-q', '-m', 'zweig']);
  fs.writeFileSync(path.join(d, 'a.txt'), 'master\n'); git(d, ['add', '-A']); git(d, ['commit', '-q', '-m', 'master']);
  const satz = await start(d, 'v-4');
  assert.match(satz, /nicht mit dem neuen Hauptzweig vereinen/);
  assert.equal(fs.readFileSync(path.join(w, 'a.txt'), 'utf8'), 'master\n');
  assert.match(git(d, ['tag', '-l', 'archiv/v-4-versuch-*']), /archiv\/v-4-versuch-/);
}
fs.rmSync(wurzel, { recursive: true, force: true });
console.log('Vorarbeit übernehmen: alle Prüfungen bestanden.');
