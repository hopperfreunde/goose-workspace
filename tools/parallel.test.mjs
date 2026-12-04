// Prüft die Nebenläufigkeit ohne Modellaufruf: erst die Rechnung (server/parallel.ts), dann das Werkzeug agentctl,
// das die Zahl tatsächlich anwendet. Beides ist nachzählbar und in Sekunden geprüft – deshalb hier und nicht als
// teurer Probelauf mit echten Agenten.
// Aufruf: node tools/parallel.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as P from '../server/parallel.ts';
import * as H from '../server/hueter.ts';

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), n));

// ---------------------------------------------------------------- 1. Die Rechnung

const daten = tmp('parallel-daten-');
process.env.GOOSE_WERKSTATT_DATEN = daten;

// Ohne Messung wird nichts behauptet.
assert.equal(P.lage().length, 0);
assert.equal(P.empfehlung(3).wert, null);
assert.match(P.satz(3), /Noch keine Messung/);

// Zwei Gruppen sind kein Befund, sondern Zufall – auch bei gut aussehenden Zahlen.
const gruppe = (parallel, wandS, summeS, erledigt = parallel, konflikte = 0) => ({ projekt: 'probe', parallel, pakete: parallel, wandS, summeS, erledigt, konflikte });
P.messen(gruppe(1, 300, 300));
P.messen(gruppe(1, 300, 300));
assert.equal(P.empfehlung(1).wert, null, 'zwei Gruppen reichen nicht');

// Jetzt drei Gruppen allein und drei zu dritt: drei parallel ist dreimal so schnell je Paket.
P.messen(gruppe(1, 300, 300));
for (let i = 0; i < 3; i++) P.messen(gruppe(3, 120, 360));
const lage = P.lage();
assert.equal(lage.length, 2);
assert.equal(lage[0].parallel, 1); assert.equal(lage[0].wandSJePaket, 300);
assert.equal(lage[1].parallel, 3); assert.equal(lage[1].wandSJePaket, 40);
assert.equal(lage[1].beschleunigung, 3, 'drei Pakete gleichzeitig, einzeln dreimal so lange');
// Die Empfehlung folgt der Messung: von 1 auf 3 wechseln, auf 3 bleiben, von 3 zurück auf 1 nicht.
assert.equal(P.empfehlung(1).wert, 3);
assert.equal(P.empfehlung(3).wert, 3);
assert.match(P.satz(3), /Gemessen: 1× 300 s je Paket/);

// Ein Vorsprung von weniger als fünfzehn Prozent ist kein Grund zu wechseln: sonst springt die Zahl bei jedem Zufall.
P.messen(gruppe(1, 300, 300, 2)); // Quote 1 bei einer Gruppe, Wandzeit unverändert
P.messen(gruppe(5, 180, 900, 5));
P.messen(gruppe(5, 180, 900, 5));
P.messen(gruppe(5, 180, 900, 5));
const dreier = P.lage().find((x) => x.parallel === 3);
const fuenfer = P.lage().find((x) => x.parallel === 5);
assert.ok(fuenfer.wandSJePaket < dreier.wandSJePaket);
assert.equal(P.empfehlung(3).wert, 3, 'der Vorsprung von 5× ist zu klein, um zu wechseln');

// Fällt bei fünf gleichzeitig die Quote deutlich (mehr Pakete scheitern), ist fünf keine Empfehlung mehr,
// selbst wenn es schneller aussieht: lieber langsamer als weniger fertig.
P.messen(gruppe(5, 100, 500, 2, 2));
P.messen(gruppe(5, 100, 500, 2, 2));
P.messen(gruppe(5, 100, 500, 2, 2));
assert.ok(P.empfehlung(3).wert !== 5, 'schlechtere Quote schließt fünf aus');

// Kaputte Zeilen in der Datei dürfen die Auswertung nicht kippen.
fs.appendFileSync(path.join(daten, 'parallel.jsonl'), 'kein json\n{"parallel":"x"}\n', 'utf8');
assert.equal(P.lage().length, 3);

// ---------------------------------------------------------------- 1b. Sondieren

// Wer nur unter den gemessenen Zahlen wählt, bleibt für immer auf seinem ersten guten Wert stehen. Deshalb probiert
// der Hüter die nächste Stufe aus, solange sie noch nie gemessen wurde – aber erst, wenn die eigene Zahl genug
// Messungen hat, damit nicht ein einzelner Zufallslauf die Zahl nach oben treibt.
const daten2 = tmp('parallel-sondieren-');
process.env.GOOSE_WERKSTATT_DATEN = daten2;
for (let i = 0; i < 3; i++) P.messen(gruppe(1, 300, 300));
for (let i = 0; i < 4; i++) P.messen(gruppe(3, 120, 360));
assert.equal(P.empfehlung(3).wert, 5, 'die nächste Stufe wird ausprobiert');
assert.match(P.empfehlung(3).grund, /noch nie gemessen/);
assert.equal(P.empfehlung(3, 4).wert, 3, 'über die Notbremse hinaus wird nicht sondiert');
assert.equal(P.empfehlung(5).wert, null, 'die frisch gestellte Zahl wird erst gemessen, bevor es weitergeht');

// Ist die höhere Stufe gemessen und schlechter, wird sie nicht erneut angesteuert.
for (let i = 0; i < 3; i++) P.messen(gruppe(5, 450, 2250));
assert.equal(P.empfehlung(3).wert, 3, 'eine gemessene, schlechtere Stufe wird nicht wiederholt');
assert.equal(P.empfehlung(5).wert, 3, 'von oben geht es zurück zur günstigsten Zahl');

// Umgekehrt: ist die höhere Stufe gemessen und deutlich besser, gilt sie.
const daten3 = tmp('parallel-sondieren-');
process.env.GOOSE_WERKSTATT_DATEN = daten3;
for (let i = 0; i < 3; i++) P.messen(gruppe(3, 300, 900));
for (let i = 0; i < 3; i++) P.messen(gruppe(8, 400, 3200));
assert.equal(P.empfehlung(3).wert, 8, 'acht gleichzeitig kosten die Hälfte je Paket');

// ---------------------------------------------------------------- 2. Die Stellschraube

const regler = H.REGLER.find((r) => r.schluessel === 'umsetzer.parallel');
assert.ok(regler, 'die Stellschraube gibt es');
assert.equal(regler.min, 1); assert.equal(regler.max, 100, 'die Obergrenze ist nur eine Notbremse, keine Meinung'); assert.equal(regler.jetzt, 3);
assert.equal(regler.ruht, true, 'das Modell dreht sie nicht, sie wird gemessen');

// ---------------------------------------------------------------- 3. Das Werkzeug agentctl

const agentctl = path.join(process.cwd(), 'data', 'werkstatt', 'rezepte', 'scripts', 'agentctl.py');
assert.ok(fs.existsSync(agentctl), 'agentctl.py gefunden');

function repoMit(maxParallel) {
  const repo = path.join(tmp('parallel-repo-'), 'probe');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'README.md'), 'Probe\n', 'utf8');
  const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  git('init', '-q', '-b', 'master');
  git('-c', 'user.name=Probe', '-c', 'user.email=probe@localhost', 'add', '-A');
  git('-c', 'user.name=Probe', '-c', 'user.email=probe@localhost', 'commit', '-q', '-m', 'Ausgangsstand');
  const ag = path.join(repo, '.goose-agents');
  fs.mkdirSync(path.join(ag, 'scripts'), { recursive: true });
  fs.copyFileSync(agentctl, path.join(ag, 'scripts', 'agentctl.py'));
  fs.writeFileSync(path.join(ag, 'config.json'), JSON.stringify({ max_parallel: maxParallel }, null, 2), 'utf8');
  return { repo, ctl: path.join(ag, 'scripts', 'agentctl.py'), git };
}

const paketEintrag = (n, dateien) => ({ id: 'P' + String(n).padStart(2, '0'), ziel: 'Paket ' + n, dateien, abnahme: ['echo ok'], risiko: 'niedrig' });

// P01 und P02 arbeiten an derselben Datei, P03 bis P07 jede für sich: sieben Startanwärter, ein Paar im Streit.
function siebenPakete(r) {
  const entwurf = [paketEintrag(1, ['src/gemeinsam.txt']), paketEintrag(2, ['src/gemeinsam.txt'])];
  for (let n = 3; n <= 7; n++) entwurf.push(paketEintrag(n, ['src/datei' + n + '.txt']));
  fs.mkdirSync(path.join(r.repo, 'plan'), { recursive: true });
  fs.writeFileSync(path.join(r.repo, 'plan', 'entwurf.json'), JSON.stringify({ pakete: entwurf }, null, 2), 'utf8');
}

function agentctl_(r, args, env = {}) {
  const roh = execFileSync('python3', [r.ctl, ...args], { cwd: r.repo, encoding: 'utf8', env: { ...process.env, GOOSE_MAX_PARALLEL: '', ...env } });
  return JSON.parse(roh.trim().split(/\r?\n/).filter(Boolean).pop());
}

const a = repoMit(3);
assert.equal(agentctl_(a, ['init', '--auftrag', 'probe']).ok, true);
siebenPakete(a);
assert.equal(agentctl_(a, ['import', 'plan/entwurf.json']).ok, true);

// Ohne Umgebung gilt die Datei des Projekts.
const drei = agentctl_(a, ['next']);
assert.equal(drei.aktion, 'STARTEN');
assert.equal(drei.parallel, 3, 'die config.json des Projekts gilt');
assert.equal(drei.pakete.length, 3);
assert.ok(!drei.pakete.includes('P02'), 'P02 arbeitet an derselben Datei wie P01 und startet nicht mit');

// Einer, fünf, zu viel, zu wenig: die Zahl wird angewendet und bleibt in ihren Grenzen.
assert.equal(agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '1' }).pakete.length, 1);
const fuenf = agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '5' });
assert.equal(fuenf.parallel, 5); assert.equal(fuenf.pakete.length, 5);
assert.equal(agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '9' }).parallel, 9, 'neun ist erlaubt, wenn auch nur sieben Pakete warten');
assert.equal(agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '100' }).parallel, 100, 'auch hundert werden nicht gekappt');
assert.equal(agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '0' }).parallel, 1, 'null wird auf eins angehoben');
assert.equal(agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: 'drei' }).parallel, 3, 'Unfug in der Umgebung ändert nichts');

// Fünf erreichen eine siebte Anforderung nicht: nur vier, wenn eine der fünf im Streit liegt.
const vier = agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '4' });
assert.equal(vier.pakete.length, 4);

// Die Zahl der wartenden Pakete ist die natürliche Grenze: mehr Agenten als Pakete gibt es nicht.
const hundert = agentctl_(a, ['next'], { GOOSE_MAX_PARALLEL: '100' });
assert.equal(hundert.parallel, 100);
assert.equal(hundert.pakete.length, 6, 'sechs startbare Pakete, unabhängig von hundert erlaubten');

// Eine Datei mit kaputtem JSON darf den Lauf nicht verhindern; es gilt der Standard (drei).
const b = repoMit(3);
fs.writeFileSync(path.join(b.repo, '.goose-agents', 'config.json'), '{kaputt', 'utf8');
assert.equal(agentctl_(b, ['init', '--auftrag', 'probe']).ok, true);
siebenPakete(b);
assert.equal(agentctl_(b, ['import', 'plan/entwurf.json']).ok, true);
assert.equal(agentctl_(b, ['next']).parallel, 3);

console.log('Nebenläufigkeit: alle Prüfungen bestanden.');
