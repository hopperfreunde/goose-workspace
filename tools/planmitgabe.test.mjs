// Prüft die Weitergabe der Plandokumente (server/planmitgabe.ts): was erlaubt ist, was abgelehnt wird
// und dass ein zu großer Stapel gekürzt wird. Reine Dateiarbeit in einem Wegwerfordner, in Sekunden geprüft.
// Aufruf: node tools/planmitgabe.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as pm from '../server/planmitgabe.ts';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'planmitgabe-'));
fs.mkdirSync(path.join(ordner, 'plan', 'konzepte'), { recursive: true });
fs.writeFileSync(path.join(ordner, 'plan', 'ziel.md'), '# Ziel\n\nDas Projekt soll laufen.\n');
fs.writeFileSync(path.join(ordner, 'plan', 'konzepte', 'architektur.md'), '# Architektur\n\nKleine Dateien.\n');
fs.writeFileSync(path.join(ordner, 'plan', 'gross.md'), '# Groß\n\n' + 'x'.repeat(30000));
fs.writeFileSync(path.join(ordner, 'plan', 'register.json'), '{}');
fs.writeFileSync(path.join(ordner, 'geheim.md'), '# Geheim\n');

// 1. Nur plan/ und nur .md. Ausbrüche aus dem Ordner werden abgelehnt.
assert.equal(pm.pruefe('plan/ziel.md'), 'plan/ziel.md');
assert.equal(pm.pruefe('plan/konzepte/architektur.md'), 'plan/konzepte/architektur.md');
assert.equal(pm.pruefe('geheim.md'), null, 'Datei außerhalb von plan/ darf nicht durch');
assert.equal(pm.pruefe('plan/../geheim.md'), null, 'Ausbruch mit .. darf nicht durch');
assert.equal(pm.pruefe('/etc/passwd'), null);
assert.equal(pm.pruefe('plan/register.json'), null, 'Nur Markdown');

// 2. Die Liste zeigt nur Markdown unter plan/, mit Titel und Länge.
const liste = pm.dateien(ordner);
assert.deepEqual(liste.map((d) => d.pfad).sort(), ['plan/gross.md', 'plan/konzepte/architektur.md', 'plan/ziel.md']);
assert.equal(liste.find((d) => d.pfad === 'plan/ziel.md').titel, 'Ziel');
assert.equal(liste.find((d) => d.pfad === 'plan/gross.md').zeichen, 30008);

// 3. Lesen liefert den Wortlaut, gekappt auf 8000 Zeichen (ein Auftrag ist kein Nachlagewerk); Unbekanntes meldet einen Fehler statt zu werfen.
const g = pm.lies(ordner, 'plan/ziel.md');
assert.equal(g.fehler, null); assert.match(g.text, /Das Projekt soll laufen/);
assert.equal(pm.lies(ordner, 'plan/gross.md').text.length, 8000);
assert.match(pm.lies(ordner, 'plan/gibt-es-nicht.md').fehler, /gibt es im Projekt nicht/);
assert.match(pm.lies(ordner, '../../etc/passwd').fehler, /Nur Dateien unter plan/);

// 4. Mitgeben: nur Gültiges, gekürzt bei zu viel Text, Abgelehntes wird benannt.
const m1 = pm.mitgeben(ordner, ['plan/ziel.md', 'geheim.md', 'plan/register.json']);
assert.deepEqual(m1.genommen, ['plan/ziel.md']);
assert.deepEqual(m1.abgelehnt, ['geheim.md', 'plan/register.json']);
assert.match(m1.text, /--- plan\/ziel\.md ---/);
assert.equal(m1.gekuerzt, false);

// Kleine Dateien kommen vollständig mit, solange der Deckel reicht.
const m2 = pm.mitgeben(ordner, ['plan/ziel.md', 'plan/konzepte/architektur.md']);
assert.deepEqual(m2.genommen, ['plan/ziel.md', 'plan/konzepte/architektur.md'], 'Beide kleinen Dateien passen');
assert.equal(m2.gekuerzt, false);

// Eine große Datei füllt den Deckel allein: der Stapel wird gekürzt und die zweite Datei fällt weg,
// statt den Auftrag mit 30.000 Zeichen zu verstopfen.
const m3 = pm.mitgeben(ordner, ['plan/gross.md', 'plan/ziel.md']);
assert.deepEqual(m3.genommen, ['plan/gross.md'], 'Nur was in den Deckel passt');
assert.equal(m3.gekuerzt, true, 'Ein zu großer Stapel wird gekürzt');
assert.ok(m3.text.length <= 8200, 'Der Stapel bleibt im Rahmen von 8000 Zeichen');

// 5. Ohne Wunschliste oder mit Unsinn bleibt der Block leer, statt den Auftrag zu verstopfen.
assert.equal(pm.mitgeben(ordner, undefined).text, '');
assert.equal(pm.mitgeben(ordner, ['nonsens']).text, '');

fs.rmSync(ordner, { recursive: true, force: true });
console.log('planmitgabe: ok');
