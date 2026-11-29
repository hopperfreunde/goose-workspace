// Test für die Regel vor dem Zusammenführen in den Hauptzweig: node --test tools/einspielen.test.mjs
// Prüft in Wegwerf-Repositories, dass ungesicherte Änderungen im Projektordner nur dann blockieren,
// wenn wirklich etwas zusammengeführt werden muss. Liegt der Stand schon im Hauptzweig, wird nur vermerkt.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as einspielenplan from '../server/einspielenplan.ts';

const git = async (cwd, args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'einspielen-'));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  g('init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'eins\n');
  g('add', '-A'); g('commit', '-q', '-m', 'Basis');
  return { dir, g };
}
const planMit = (...ids) => ({ version: 1, next: 9, order: [], items: ids.map((id) => ({ id, art: 'feature', titel: 'T' + id, status: 'umgesetzt', uebernommen: true, eingespielt: null })) });
const schmutz = (dir) => fs.writeFileSync(path.join(dir, 'a.txt'), 'fremde Arbeit\n');

// 1) Stand liegt schon im Hauptzweig, im Ordner liegt fremde Arbeit: es gibt nichts zu mergen, also blockiert nichts
{
  const { dir, g } = repo();
  g('checkout', '-q', '-b', 'vorhaben/v-8');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'v-8\n'); g('add', '-A'); g('commit', '-q', '-m', 'v-8');
  g('checkout', '-q', 'master'); g('merge', '-q', '--no-ff', 'vorhaben/v-8', '-m', 'Merge');
  schmutz(dir);
  const v = await einspielenplan.vorbereiten(git, dir, planMit('v-8'));
  assert.deepEqual(v.zu.map((z) => z.id), ['v-8']);
  assert.equal(v.zu[0].ahead, 0, 'kein neuer Commit im Zweig');
  assert.equal(v.merge, false, 'ohne neues Material kein Merge und damit keine Blockade');
  assert.match(await einspielenplan.ungesichert(git, dir), /a\.txt/, 'die fremde Arbeit wird gesehen');
}

// 2) Es gibt wirklich etwas zusammenzuführen: dann ist die fremde Arbeit im Weg (der Aufrufer meldet sie)
{
  const { dir, g } = repo();
  g('checkout', '-q', '-b', 'vorhaben/v-8');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'v-8\n'); g('add', '-A'); g('commit', '-q', '-m', 'v-8');
  g('checkout', '-q', 'master');
  schmutz(dir);
  const v = await einspielenplan.vorbereiten(git, dir, planMit('v-8'));
  assert.equal(v.zu[0].ahead, 1);
  assert.equal(v.merge, true, 'hier muss gemergt werden');
  assert.match(await einspielenplan.ungesichert(git, dir), /a\.txt/);
}

// 3) Sauberer Ordner, Zweig mit neuem Stand: es wird etwas zu tun sein, und plan/ zählt nicht als Schmutz
{
  const { dir, g } = repo();
  g('checkout', '-q', '-b', 'vorhaben/v-8');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'v-8\n'); g('add', '-A'); g('commit', '-q', '-m', 'v-8');
  g('checkout', '-q', 'master');
  fs.mkdirSync(path.join(dir, 'plan'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plan', 'vorhaben.json'), '{}');
  assert.equal(await einspielenplan.ungesichert(git, dir), '', 'plan/ ist ausgenommen');
  const v = await einspielenplan.vorbereiten(git, dir, planMit('v-8'));
  assert.equal(v.merge, true);
}

// 4) Kein Zweig und der Commit steckt nicht im Hauptzweig: das wird gemeldet, nicht stillschweigend vermerkt
{
  const { dir, g } = repo();
  g('checkout', '-q', '-b', 'anderswo');
  fs.writeFileSync(path.join(dir, 'c.txt'), 'x\n'); g('add', '-A'); g('commit', '-q', '-m', 'x');
  const weg = g('rev-parse', 'HEAD'); g('checkout', '-q', 'master'); g('branch', '-D', 'anderswo');
  const pl = planMit('v-8'); pl.items[0].commit = weg;
  const v = await einspielenplan.vorbereiten(git, dir, pl);
  assert.equal(v.fehlt.length, 1);
  assert.match(v.fehlt[0], /Nr\. 8 hat keinen Zweig/);
}

console.log('einspielen: alle Prüfungen bestanden');
