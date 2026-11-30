// Prüft die Gliederung des Arbeitsverlaufs (Schritt S7): node tools/verlauf.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deuten } from '../server/laeufer/verlauf.ts';

const pid = 'probe-' + Math.random().toString(36).slice(2);

// 1. Kopfzeile beginnt das Vorhaben und öffnet die Phase Auftrag
const kopf = deuten(pid, '▶ Nr. 67 · Backup einrichten\nAblauf startet.');
assert.equal(kopf.vorhaben, 'Nr. 67 · Backup einrichten');
assert.equal(kopf.phase, 'Auftrag');
assert.equal(kopf.status, 'run');

// 2. Paketzeilen tragen Kennung, Phase Umsetzung und gelten nicht als Meilenstein
const paket = deuten(pid, '… P03 wird umgesetzt.');
assert.equal(paket.paket, 'P03');
assert.equal(paket.phase, 'Umsetzung');
assert.equal(paket.meilenstein, false);
assert.equal(deuten(pid, '✓ P03 erledigt und in den Integrationszweig übernommen.').meilenstein, true);

// 3. Fehler und Fragen bleiben Meilensteine, damit «nur Meilensteine» sie stehen lässt
assert.equal(deuten(pid, '✕ P04 blockiert: Typprüfung fehlgeschlagen').status, 'fail');
assert.equal(deuten(pid, '⚠ Eskalation, ein Paket ist zweimal gescheitert').meilenstein, true);

// 4. Abschlusszeile: Phase Ergebnis, technische Angaben als Kapseln, roher Text für Details
const ab = deuten(pid, '✓ Alle Pakete erledigt. {"branch":"agent/ab-1","commits":3,"dateien":["a.ts","b.ts"]}');
assert.equal(ab.phase, 'Ergebnis');
assert.equal(ab.status, 'ok');
assert.equal(ab.roh, '{"branch":"agent/ab-1","commits":3,"dateien":["a.ts","b.ts"]}');
assert.deepEqual(ab.kennzahlen, [['Zweig', 'agent/ab-1'], ['Commits', '3'], ['Dateien', 'a.ts, b.ts']]);

// 5. Prüfzeilen landen in der Phase Prüfung, nicht in der Umsetzung
assert.equal(deuten(pid, '… Maschinelle Prüfung (Typprüfung und Build).').phase, 'Prüfung');
assert.equal(deuten(pid, '… Prüfer kontrolliert die Abnahmekriterien.').phase, 'Prüfung');

// 6. Alter Freitext ohne Kennzeichen wird nicht als Fehler gedeutet
const alt = deuten('alt-' + pid, 'Guten Tag, hier ist der alte Eintrag ohne Kennzeichen.');
assert.equal(alt.status, 'info');
assert.equal(alt.vorhaben, undefined);
assert.equal(alt.roh, undefined);

// 7. Kaputtes JSON bleibt Text, die Ableitung stürzt nicht ab
const kaputt = deuten(pid, '✓ Fertig {"branch": ');
assert.equal(kaputt.roh, undefined);
assert.equal(kaputt.status, 'ok');

// 8. Die Anzeige bringt Kopfkarte, Phasen und den Schalter «nur Meilensteine» mit
const quelle = fs.readFileSync(new URL('../web/src/VerlaufGliederung.tsx', import.meta.url), 'utf8');
for (const teil of ["'Auftrag', 'Planung', 'Umsetzung', 'Prüfung', 'Ergebnis'", 'Kopfkarte', 'nur Meilensteine', 'Details', 'Kapseln']) {
  assert.ok(quelle.includes(teil), 'VerlaufGliederung enthält ' + teil);
}
// 9. Der Arbeitsverlauf schaltet die gegliederte Anzeige ein, frühere Läufe behalten die alte Form
// Die Anzeigewerte liegen seit dem Umbau in workspaceWerte.ts (S7 prüfte noch workspace.ts).
const ww = fs.readFileSync(new URL('../web/src/workspaceWerte.ts', import.meta.url), 'utf8');
assert.ok(/verlaufAnsicht: !!\(cur && cur\.verlauf\)/.test(ww), 'workspace setzt verlaufAnsicht');

console.log('verlauf.test: alle Fälle bestanden');
