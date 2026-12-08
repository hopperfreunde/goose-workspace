// Der Prüfer erfindet nicht den Maßstab. Aufruf: node tools/pruefer-massstab.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import * as P from '../server/laeufer/pruefen.ts';
import * as W from '../server/pruefweg.ts';
import * as A from '../server/auftrag.ts';
import * as plan from '../server/plan.ts';

// Falsches Modell: die Antwort kommt aus «antwort», es geht nichts an LiteLLM
let antwort = null;
http.request = (_o, cb) => {
  const req = new EventEmitter(); req.destroy = () => {};
  req.end = () => setImmediate(() => {
    const res = new EventEmitter(); res.statusCode = 200; res.setEncoding = () => {};
    cb(res); res.emit('data', JSON.stringify({ choices: [{ message: { content: JSON.stringify(antwort) } }] })); res.emit('end'); req.emit('close');
  });
  return req;
};
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'mass-'));
const wdir = fs.mkdtempSync(path.join(os.tmpdir(), 'mass-wt-')); // ohne plan/, wie ein echter Worktree
const roh = '## Ziel\nx\n\n## Abnahmekriterien\n- K1 [Durchstich] läuft\n';
const pl = plan.loadPlan(repo);
const [id] = plan.acceptDrafts(repo, pl, [{ art: 'feature', titel: 'T', bereich: 'x', beschreibung: roh, schaetzung: { machbarkeit: 'ja' }, abhaengig: [], abhaengigNeu: [] }]);
plan.savePlan(repo, pl);
P.init({ git: async () => 'diff --git a/a.js b/a.js\n+++ b/a.js\n+x\n', plannerContext: async () => ({ key: 'k', roles: [{ name: 'rolle-pruefer' }] }), db: { getSetting: () => null } });
const lauf = () => P.verifyKriterien({ folder: repo }, { itemId: id }, { basis_commit: 'a', integrations_branch: 'b' }, wdir);
const k = (erfuellt, befehl, erwartet) => ({ kriterien: [{ id: 'K1', erfuellt, grund: 'gelesen', beleg: 'diff' }], pruefungen: befehl ? [{ id: 'K1', befehl, erwartet }] : [], urteil: erfuellt ? 'PASS' : 'FAIL' });

// 1: erfundener erwarteter Text darf nicht widerlegen
antwort = k(true, 'echo 24 Felder', '29 Felder');
let r = await lauf();
assert.equal(r.urteil, 'UNGEPRUEFT', 'erfundener Text ergibt kein FAIL'); assert.ok(!r.einwand);
// 2: bestandener Befehl des Prüfers darf weiter bestätigen
antwort = k(true, 'echo ok a.js', 'ok');
assert.equal((await lauf()).urteil, 'PASS');
// 3: Einwand ohne festen Befehl ist ungeprüft und als Einwand markiert
antwort = k(false);
r = await lauf();
assert.equal(r.urteil, 'UNGEPRUEFT'); assert.equal(r.einwand, true); assert.match(r.text, /Einwand/);
// 4: fester Befehl aus dem Hauptordner wird gefunden, obwohl der Worktree kein plan/ hat, und widerlegt
const datei = path.join(repo, 'plan', 'vorhaben', id + '-pruefen.md');
const lang = 'echo ' + 'x'.repeat(200) + ' >/dev/null; echo GRUND-DES-FEHLERS; exit 3';
fs.writeFileSync(datei, 'K1: ' + lang + '\n');
assert.equal(W.sammeln(wdir, id, repo).befehle.get('K1'), lang);
antwort = k(true);
r = await lauf();
assert.equal(r.urteil, 'FAIL');
// 5: Rückmeldung ungekürzt
assert.ok(r.text.includes(lang), 'ganzer Befehl'); assert.match(r.text, /Ausgangscode: 3/); assert.match(r.text, /Letzte Ausgabe: .*GRUND-DES-FEHLERS/);
// 6: bestandener fester Befehl schlägt den Einwand
fs.writeFileSync(datei, 'K1: test -d . && echo a.js\n');
antwort = k(false);
r = await lauf();
assert.equal(r.urteil, 'PASS'); assert.ok(!r.einwand);
// 7: der Umsetzer kennt die festen Befehle
const f = A.erneuern(repo, id, 'direkt', { start: true, direkt: { arbeitsordner: wdir, schutz: '' } });
assert.match(fs.readFileSync(f, 'utf8'), /Feste Abnahmebefehle[\s\S]*K1: test -d \. && echo a\.js/);
console.log('pruefer-massstab: alle Fälle bestanden');
process.exit(0);
