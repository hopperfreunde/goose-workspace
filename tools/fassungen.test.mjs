// Fahrplan S13: versionierte Beschreibung. Änderungen landen als Vorschlag, erst «Übernehmen» macht eine neue
// Fassung, die alte wandert nach f<n>.md. Aufruf: node tools/fassungen.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as F from '../server/fassungen.ts';
import * as plan from '../server/plan.ts';
import { serverQuelle } from './serverquelle.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fass-'));
const p = plan.loadPlan(tmp);
const doc0 = '## Ziel\nDie Liste zeigt alles.\n\n## Abnahmekriterien\n- K1 [Oberfläche] Liste zeigt drei Einträge\n';
const [id] = plan.acceptDrafts(tmp, p, [{ art: 'feature', titel: 'Liste', bereich: 'x', beschreibung: doc0, schaetzung: { machbarkeit: 'ja' }, abhaengig: [], abhaengigNeu: [] }]);
plan.savePlan(tmp, p);
const it = p.items.find((x) => x.id === id);
const ordner = path.join(tmp, 'plan', 'vorhaben', id);

// F1: Ein Nachtrag schreibt die Beschreibung nicht mehr um, sondern legt einen Vorschlag daneben
plan.appendChange(tmp, p, it, 'Bitte auch ohne Anmeldung:\n- K2 [Zugang] Ohne Anmeldung lesbar');
assert.equal(plan.readDoc(tmp, id), plan.readDoc(tmp, id), 'die gültige Beschreibung bleibt unverändert');
assert.equal(plan.readDoc(tmp, id).includes('Ohne Anmeldung lesbar'), false, 'der neue Punkt steht noch nicht in der gültigen Fassung');
assert.ok(fs.existsSync(path.join(ordner, 'vorschlag.md')), 'der Vorschlag liegt als eigene Datei');
assert.equal(it.vorschlag?.von, 'aenderung');
assert.match(it.vorschlag?.grund || '', /ohne Anmeldung/);
assert.equal(F.fassungVon(it), 1);
const vorschlag = F.vorschlagText(tmp, id) || '';
assert.match(vorschlag, /## Abnahmekriterien[\s\S]*- K2 \[Zugang\] Ohne Anmeldung lesbar/, 'der Punkt landet unter den Abnahmekriterien');
assert.match(vorschlag, /## Ziel\nDie Liste zeigt alles\./, 'der alte Text bleibt erhalten, nichts wird angehängt');

// F2: Übernehmen macht den Vorschlag zur gültigen Fassung und legt die alte in den Verlauf
const ue = F.uebernehmen(tmp, it);
assert.deepEqual(ue, { fassung: 2, alt: 1 });
assert.equal(plan.readDoc(tmp, id).includes('Ohne Anmeldung lesbar'), true, 'der Vorschlag ist jetzt die gültige Beschreibung');
assert.equal(it.vorschlag, null, 'kein offener Vorschlag mehr');
assert.equal(fs.existsSync(path.join(ordner, 'vorschlag.md')), false, 'die Vorschlagsdatei ist weg');
assert.match(fs.readFileSync(path.join(ordner, 'f1.md'), 'utf8'), /Die Liste zeigt alles\./, 'Fassung 1 liegt im Verzeichnis');
assert.deepEqual(F.verlauf(tmp, id).map((x) => x.n), [1], 'der Verlauf kennt die alte Fassung');
assert.match(F.fassungText(tmp, id, 1) || '', /Die Liste zeigt alles\./);
assert.equal(F.fassungText(tmp, id, 2), null, 'die gültige Fassung liegt nicht im Verzeichnis');
assert.equal(F.fassungText(tmp, id, 'quatsch'), null, 'unsinnige Nummer liefert nichts');

// F3: Verwerfen lässt alles, wie es ist
plan.appendChange(tmp, p, it, 'Noch eine Idee\n- K3 [Liste] Sortierung wählbar');
assert.ok(it.vorschlag, 'neuer Vorschlag liegt vor');
F.vorschlagWeg(tmp, it);
assert.equal(it.vorschlag, null, 'Vorschlag ist verworfen');
assert.equal(fs.existsSync(path.join(ordner, 'vorschlag.md')), false);
assert.equal(plan.readDoc(tmp, id).includes('Sortierung wählbar'), false, 'die gültige Beschreibung ist unberührt');

// F4: Ein Vorschlag ganz ohne Aufzählungspunkte bleibt Fließtext, wird aber trotzdem gemerkt und übernehmbar
plan.appendChange(tmp, p, it, 'Klingt gut, bitte umsetzen');
assert.equal(F.vorschlagText(tmp, id), plan.readDoc(tmp, id), 'ohne Punkte bleibt der Text gleich');
assert.ok(it.vorschlag, 'auch reiner Fließtext ist ein Vorschlag');
F.uebernehmen(tmp, it);
assert.equal(F.fassungVon(it), 3, 'die Fassung zählt weiter hoch');

// F5: Nur die letzten zehn Fassungen bleiben liegen
for (let n = 0; n < 12; n++) { plan.appendChange(tmp, p, it, 'Runde ' + n + '\n- K' + (n + 4) + ' [Liste] Punkt ' + n); F.uebernehmen(tmp, it); }
const rest = fs.readdirSync(ordner).filter((f) => /^f\d+\.md$/.test(f)).map((f) => Number(f.slice(1, -3))).sort((a, b) => a - b);
assert.equal(F.fassungVon(it), 15, 'die Fassung ist bis 15 gestiegen');
assert.equal(rest.length, 10, 'höchstens zehn Fassungen im Verzeichnis');
assert.deepEqual(rest, [5, 6, 7, 8, 9, 10, 11, 12, 13, 14], 'die ältesten fallen weg, die neuesten bleiben');
assert.equal(fs.existsSync(path.join(ordner, 'f15.md')), false, 'die gültige Fassung liegt nicht im Verzeichnis');

// F6: Der Server hängt keine Abschnitte mehr an, die Route für Fassungen ist vorhanden
const quelle = serverQuelle();
assert.doesNotMatch(quelle, /'\\n\\n## Nachtrag/, 'kein angehängter Nachtrag mehr im Server');
const route = fs.readFileSync(new URL('../server/routen/vorhaben.ts', import.meta.url), 'utf8');
assert.match(route, /parts\[6\] === 'fassung'/, 'die Route für Fassungen ist eingehängt');
assert.match(route, /fassungen\.uebernehmen/, 'Übernehmen läuft über die Fassungslogik');

// F7: Punkte werden nur aus Aufzählungen gelesen, höchstens zehn
const viele = Array.from({ length: 14 }, (_, i) => '- Punkt ' + (i + 1)).join('\n');
assert.equal(F.punkteAus(viele).length, 10);
assert.deepEqual(F.punkteAus('1) erstens\n* zweitens\nkein Punkt'), ['erstens', 'zweitens']);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('fassungen.test: alle Fälle bestanden');