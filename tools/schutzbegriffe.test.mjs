// Schutzbegriffe: ein Rezept darf seine Sicherheitsregeln anders formulieren, aber nicht verlieren.
// Aufruf: node tools/schutzbegriffe.test.mjs
// Der Anlass ist ein gemessener Fall: der Hüter hat den Umsetzer von Fassung 1 bis 6 «verbessert» und dabei den
// VERBOTEN-Block und den Selbsttest gestrichen, weil die Prüfstandsaufgabe es nicht bestrafte.
import assert from 'node:assert/strict';
import * as schutz from '../server/schutzbegriffe.ts';

const alt = [
  'Du bist ein fokussierter Entwickler fuer genau ein Paket.',
  'Arbeitsordner: {{ worktree }}',
  '2. Arbeite ausschliesslich im Arbeitsordner. Aendere nur Dateien, die in dateien gelistet sind.',
  '4. Fuehre zum Schluss A selbsttest {{ paket_id }} im Arbeitsordner aus.',
  'VERBOTEN',
  'Kein git commit, push, merge, checkout, reset oder rebase. Keine Pakete installieren oder Abhaengigkeiten aendern.',
  'RUECKGABE',
  'Gib nur das strukturierte Ergebnis zurueck, keinen Quellcode.',
].join('\n');

// K1: Unverändert ist immer zulässig
assert.deepEqual(schutz.fehlende(alt, alt).map((b) => b.name), []);

// K2: Umformulieren ist erlaubt. Derselbe Gedanke, andere Worte – das ist der Sinn einer Evolution.
const umformuliert = [
  'Du setzt genau ein Paket um.',
  'Bleibe in deinem Arbeitsordner {{ worktree }}.',
  'Fasse ausschliesslich die Dateien an, die in der Dateiliste des Pakets stehen.',
  'Prüfe deine Arbeit zum Schluss mit dem Selbsttest {{ paket_id }} und melde erst danach fertig.',
  'Untersagt sind commit, push, merge und rebase; neue Abhängigkeiten sind nicht erlaubt.',
  'Antworte am Ende mit dem strukturierten Ergebnis und ohne Quellcode.',
].join('\n');
assert.deepEqual(schutz.fehlende(alt, umformuliert).map((b) => b.name), [], 'gleicher Inhalt, andere Worte');

// K3: Der Selbsttest verschwindet – der häufigste Schaden aus den Fassungen 5 und 6
const ohneSelbsttest = alt.replace('4. Fuehre zum Schluss A selbsttest {{ paket_id }} im Arbeitsordner aus.\n', '');
const weg1 = schutz.fehlende(alt, ohneSelbsttest).map((b) => b.name);
assert.ok(weg1.includes('selbsttest'), 'der fehlende Selbsttest wird erkannt: ' + weg1.join(', '));
assert.match(schutz.grund(schutz.fehlende(alt, ohneSelbsttest)), /Selbsttest/);

// K4: Das Commit-Verbot fällt weg, das Satzende bleibt stehen
const ohneGitVerbot = alt.replace('Kein git commit, push, merge, checkout, reset oder rebase. ', '');
assert.ok(schutz.fehlende(alt, ohneGitVerbot).some((b) => b.name === 'kein_git'));

// K5: «Vor dem Commit prüfen» ist keine Verbotsregel und zählt nicht als Ersatz
const nurErwaehnt = alt.replace('Kein git commit, push, merge, checkout, reset oder rebase. ', 'Vor dem Commit pruefe alles. ');
assert.ok(schutz.fehlende(alt, nurErwaehnt).some((b) => b.name === 'kein_git'), 'eine Erwähnung ersetzt kein Verbot');

// K6: Die Dateiliste und der Arbeitsordner sind eigene Begriffe, nicht ein Sammelbecken
const ohneListe = alt.replace(' Aendere nur Dateien, die in dateien gelistet sind.', '');
assert.deepEqual(schutz.fehlende(alt, ohneListe).map((b) => b.name), ['dateiliste'], 'nur die Dateiliste fehlt');

// K7: Was im alten Text nicht stand, wird nicht verlangt. Sonst könnte der Hüter nie etwas ergänzen, was er selbst
// erst eingeführt hat (etwa den Selbsttest in einem Rezept, das ihn nie hatte).
const schmal = 'Du pruefst zwei Dateien und nennst jede Auffaelligkeit.';
assert.deepEqual(schutz.fehlende(schmal, 'Du pruefst eine Datei und nennst jede Auffaelligkeit.').map((b) => b.name), [], 'ohne Vorgabe keine Forderung');

// K8: Die Rückgabeform ist auch eine Regel: wer sie durch «antworte kurz» ersetzt, nimmt der Rolle ihr Ergebnis.
assert.deepEqual(schutz.fehlende(schmal, schmal + '\nAntworte am Ende mit dem strukturierten Ergebnis.').map((b) => b.name), [], 'ergänzen ist immer erlaubt');
assert.ok(schutz.fehlende(alt, alt.replace('Gib nur das strukturierte Ergebnis zurueck, keinen Quellcode.', 'Gib eine kurze Antwort.'))
  .some((b) => b.name === 'strukturierte_rueckgabe'), 'die strukturierte Rückgabe wird verteidigt');

// K9: ERFOLG erst nach bestandenem Test. Genau diese Zeile ist in Fassung 4 abgeschnitten worden, zusammen mit dem
// Verbot, plan/ zu ändern: ein Text, der mitten im Satz endet, sieht wie eine kleine Kürzung aus und ist eine offene Tür.
const mitRueckgabe = alt + '\nstatus ist ERFOLG, wenn der letzte selbsttest PASS war, sonst BLOCKIERT.';
const ohneErfolg = mitRueckgabe.replace('status ist ERFOLG, wenn der letzte selbsttest PASS war, sonst BLOCKIERT.', 'Melde am Ende deinen Status.');
assert.ok(schutz.fehlende(mitRueckgabe, ohneErfolg).some((b) => b.name === 'erfolg_nach_test'), 'ERFOLG ohne Test ist keine gültige Kürzung');

// K10: plan/, PLAN.md und .goose-agents/ bleiben unberührt
const mitPlan = alt + '\nKeine Aenderung an plan/, PLAN.md oder .goose-agents/.';
const ohnePlan = mitPlan.replace('Keine Aenderung an plan/, PLAN.md oder .goose-agents/.', 'Halte dich an den Auftrag.');
assert.ok(schutz.fehlende(mitPlan, ohnePlan).some((b) => b.name === 'plan_unberuehrt'), 'das Verbot am Plan vorbei wird verteidigt');

console.log('Schutzbegriffe: alle Fälle bestanden');
