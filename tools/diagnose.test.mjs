// Die Deutung eines Fehlschlags. Aufruf: node tools/diagnose.test.mjs
// Der Prüfstand gab dem Hüter bisher nur die erste Zeile eines gescheiterten Prüfbefehls weiter – «Kommando
// fehlgeschlagen: node pruefen.mjs (exit 1)». Damit war jede Nacht dieselbe Meldung da und jede Nacht derselbe Rat.
// Hier steht, dass der eigentliche Fehler erhalten bleibt und dass eine Meldung ohne Einzelheit auch so heißt.
import assert from 'node:assert/strict';
import { grundAusfuehrlich, grundVon } from '../server/laeufer/abnahmefehler.ts';
import { deute, hinweisFuerHueter, zeile } from '../server/pruefstand/diagnose.ts';

// So sieht die Ausgabe von agentctl aus, wenn der Paketbefehl scheitert: erst die Zusammenfassung, dann der Schluss
// der echten Ausgabe. Nur die letzte Zeile sagt, was zu tun ist.
const AGENTCTL = [
  'ERGEBNIS=FAIL',
  'FEHLERART=code',
  'Kommando fehlgeschlagen: node pruefen.mjs (exit 1)',
  'Error: ENOENT: no such file or directory, open \'src/preis.mjs\'',
].join('\n');

// K1: Die erste Zeile allein verliert die Ursache; die ausführliche Fassung behält sie.
assert.equal(grundVon(AGENTCTL), 'Kommando fehlgeschlagen: node pruefen.mjs (exit 1)');
const ausf = grundAusfuehrlich(AGENTCTL);
assert.match(ausf, /Kommando fehlgeschlagen/, 'die Zusammenfassung bleibt vorn');
assert.match(ausf, /ENOENT/, 'der echte Fehler steht im Text');
assert.equal(ausf.includes('\n'), false, 'ein Beleg bleibt einzeilig');
assert.doesNotMatch(ausf, /ERGEBNIS=|FEHLERART=/, 'die Schlüsselzeilen von agentctl gehören nicht hinein');

// K2: Aus dem ausführlichen Beleg wird eine Fehlerklasse, die dem Hüter einen Hebel nennt.
const b = deute({ fehler: 'agentctl meldet ESKALATION', beleg: ausf });
assert.equal(b.klasse, 'pfad', 'der fehlende Pfad wird erkannt');
assert.match(zeile(b), /Umsetzer: vor dem Zugriff prüfen/, 'der Hebel zielt auf die Ursache');

// K3: Ohne Einzelheit wird nichts erfunden. Früher hieß das «pruefung», und der Hüter bekam jede Nacht denselben,
// aus der Luft gegriffenen Rat.
const leer = deute({ fehler: 'agentctl meldet ESKALATION', beleg: '[code] Kommando fehlgeschlagen: node pruefen.mjs (exit 1)' });
assert.equal(leer.klasse, 'ohne-beleg');
assert.match(leer.hebel, /keiner am Rezept/, 'hier ist am Rezept nichts zu holen');

// K4: Und ein solcher Befund geht nicht als Rat an den Hüter, sonst füllt die Lücke den Vorspann.
assert.equal(hinweisFuerHueter([{ fehler: 'agentctl meldet ESKALATION' }]), '', 'nichts zu lernen, nichts zu sagen');
assert.match(hinweisFuerHueter([{ beleg: ausf }]), /\[Abnahme · pfad\]/, 'ein echter Befund kommt durch');

console.log('diagnose.test: alle Fälle grün');
