// Prüfbefehl retten: ein Pfad im Plan kostet keinen Umsetzerschritt.
// Aufruf: node tools/pruefbefehl.test.mjs
import assert from 'node:assert/strict';
import * as P from '../server/laeufer/pruefbefehl.ts';
import { artVon, grundVon, erklaerung, hinweiseVon, istAbnahmeOderUmgebung } from '../server/laeufer/abnahmefehler.ts';

// artVon liest die Fehlerart, die agentctl ausgibt; fehlt sie, ist es ein Codefehler.
assert.equal(artVon('ERGEBNIS=FAIL\nFEHLERART=abnahme\ncd: kein solcher Ordner'), 'abnahme');
assert.equal(artVon('ERGEBNIS=FAIL\nFEHLERART=umgebung\npython: not found'), 'umgebung');
assert.equal(artVon('ERGEBNIS=FAIL\nDie Arbeit ist falsch'), 'code');
assert.ok(istAbnahmeOderUmgebung('FEHLERART=umgebung'));
assert.ok(!istAbnahmeOderUmgebung('FEHLERART=code'));

// grundVon lässt die Schlüsselzeilen weg, damit der Umsetzer nur den Grund sieht.
assert.equal(grundVon('ERGEBNIS=FAIL\nFEHLERART=abnahme\n\n  cd: kein solcher Ordner  \nmehr'), 'cd: kein solcher Ordner');
assert.equal(grundVon(''), 'Abnahme fehlgeschlagen');
assert.match(erklaerung('abnahme', 'cd tests'), /passt nicht zum Arbeitsordner/);
assert.match(erklaerung('umgebung', 'python3 fehlt'), /Werkzeug/);

// hinweiseVon sammelt, was agentctl am Befehl geändert hat.
assert.equal(hinweiseVon('GEAENDERT=ja\nHINWEIS=a -> b\nHINWEIS=c -> d\nABNAHME=cd b'), 'a -> b; c -> d');

// Der Ablauf: erster check scheitert mit abnahme, der Befehl lässt sich berichtigen, der zweite läuft.
function lauf(antworten) {
  const plan = [...antworten];
  const texte = [];
  const A = async (...args) => {
    const schluessel = args.join(' ');
    const treffer = plan.find((x) => x.passt(schluessel));
    if (treffer) { plan.splice(plan.indexOf(treffer), 1); return { out: treffer.out }; }
    throw new Error('unerwarteter Aufruf: ' + schluessel);
  };
  const u = { pid: 'chat1', A, post: (_pid, t) => texte.push(t), weg: () => false };
  return { u, texte };
}

{
  const { u, texte } = lauf([
    { passt: (k) => k.startsWith('befehl-reparieren P01'), out: 'GEAENDERT=ja\nHINWEIS=cd tests -> cd src/tests\nABNAHME=cd src/tests && python3 test_x.py' },
    { passt: (k) => k.startsWith('check P01'), out: 'ERGEBNIS=PASS\nPRUEFER=NEIN' },
  ]);
  const r = await P.rettung(u).check('P01', 'abnahme', 'cd tests: kein solcher Ordner');
  assert.equal(r.ok, true);
  assert.match(texte.join(' '), /berichtigt/);
}

{
  // Nicht zu retten: überspringen, danach meldet check PASS mit Hinweis auf den Prüfer.
  const { u, texte } = lauf([
    { passt: (k) => k.startsWith('befehl-reparieren P01'), out: 'GEAENDERT=nein' },
    { passt: (k) => k.startsWith('befehl-ueberspringen P01'), out: '{"abnahme_aus": true}' },
    { passt: (k) => k.startsWith('check P01'), out: 'ERGEBNIS=PASS\nHINWEIS=Abnahmekommando als unbrauchbar vermerkt' },
  ]);
  const r = await P.rettung(u).check('P01', 'umgebung', 'python3: not found');
  assert.equal(r.ok, true);
  assert.match(texte.join(' '), /übersprungen/);
}

{
  // Vor dem Start: der Start scheitert zweimal mit «nicht_gestartet», dazwischen wird übersprungen.
  const { u } = lauf([
    { passt: (k) => k.startsWith('befehl-reparieren P03'), out: 'GEAENDERT=nein' },
    { passt: (k) => k === 'start P03', out: '{"nicht_gestartet": "P03", "art": "abnahme", "grund": "cd gibtesnicht"}' },
    { passt: (k) => k.startsWith('befehl-ueberspringen P03'), out: '{"abnahme_aus": true}' },
    { passt: (k) => k === 'start P03', out: '{"id": "P03", "worktree": "/tmp/w/P03", "versuch": 1}' },
  ]);
  const sx = await P.rettung(u).start('P03', 'abnahme', 'cd gibtesnicht');
  assert.equal(sx.worktree, '/tmp/w/P03');
}

{
  // Ein angehaltener Lauf bricht ab, ohne weitere Befehle abzusetzen.
  let aufrufe = 0;
  const u = { pid: 'chat1', A: async () => { aufrufe++; return { out: '' }; }, post: () => {}, weg: () => true };
  const r = await P.rettung(u).check('P01', 'abnahme', 'x');
  assert.equal(r.ok, false);
  assert.equal(aufrufe, 1);
}

console.log('Prüfbefehl: BESTANDEN');
