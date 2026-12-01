// Ablauf: woher die Rezepte und woher das Werkzeug kommt. Aufruf: node tools/ablauf.test.mjs
// Der wichtigste Punkt ist der Ort von agentctl: es rechnet sein Repository aus dem eigenen Pfad. Kam es aus der
// Werkstatt, schrieben sich state.json, Arbeitsordner und Zweige in die App statt ins Projekt (Fehler vom 1.12.).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as ablauf from '../server/ablauf.ts';

// Werkstatt und Projekt liegen in eigenen Ordnern; der echte Stand bleibt unberuehrt.
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'ablauf-werkstatt-'));
process.env.GOOSE_WERKSTATT_DATEN = daten;
const werkzeugQuelle = path.join(daten, 'rezepte', 'scripts', 'agentctl.py');
fs.mkdirSync(path.dirname(werkzeugQuelle), { recursive: true });
fs.writeFileSync(werkzeugQuelle, '# Werkzeug Stand 1\n', 'utf8');
fs.writeFileSync(path.join(daten, 'rezepte', 'config.json'), '{"max_versuche":2}\n', 'utf8');

const projekt = fs.mkdtempSync(path.join(os.tmpdir(), 'ablauf-projekt-'));
const vorlage = fs.mkdtempSync(path.join(os.tmpdir(), 'ablauf-vorlage-'));

// 1. Die Rezepte kommen aus der Werkstatt, das Werkzeug ebenfalls, solange das Projekt keines hat.
let ag = ablauf.agentsDir(projekt, vorlage);
assert.equal(ag.dir, path.join(daten, 'rezepte'), 'die Rezepte gelten fuer alle Projekte');
assert.equal(ag.agentctl, werkzeugQuelle, 'ohne eigenes Werkzeug kommt es aus der Werkstatt');

// 2. Damit agentctl im richtigen Repository rechnet, kommt es vorher ins Projekt - samt config.json.
const kopie = ablauf.werkzeugImProjekt(projekt, ag);
assert.equal(kopie, path.join(projekt, '.goose-agents', 'scripts', 'agentctl.py'), 'das Werkzeug liegt im Projekt');
assert.equal(fs.readFileSync(kopie, 'utf8'), '# Werkzeug Stand 1\n', 'es ist dasselbe Werkzeug');
assert.equal(fs.readFileSync(path.join(projekt, '.goose-agents', 'config.json'), 'utf8'), '{"max_versuche":2}\n', 'die Einstellungen kommen mit');

// 3. Ab jetzt nennt agentsDir das Werkzeug des Projekts, die Rezepte bleiben die der Werkstatt.
ag = ablauf.agentsDir(projekt, vorlage);
assert.equal(ag.agentctl, kopie, 'das Projektwerkzeug hat Vorrang');
assert.equal(ag.dir, path.join(daten, 'rezepte'), 'die Rezepte bleiben die der Werkstatt');

// 4. Gegenprobe: nur was im Projekt liegt, darf dort schreiben. Der Werkstattpfad liegt ausserhalb.
assert.equal(ablauf.werkzeugPasst(projekt, kopie), true, 'das Projektwerkzeug passt');
assert.equal(ablauf.werkzeugPasst(projekt, werkzeugQuelle), false, 'das Werkzeug der Werkstatt passt nicht');

// 5. Ein neuer Werkzeugstand wird nachgezogen, eine eigene config.json des Projekts aber nicht ueberschrieben.
fs.writeFileSync(path.join(projekt, '.goose-agents', 'config.json'), '{"max_versuche":3}\n', 'utf8');
fs.writeFileSync(werkzeugQuelle, '# Werkzeug Stand 2\n', 'utf8');
const nach = ablauf.werkzeugImProjekt(projekt, { dir: path.join(daten, 'rezepte'), agentctl: werkzeugQuelle });
assert.equal(fs.readFileSync(nach, 'utf8'), '# Werkzeug Stand 2\n', 'das Werkzeug wird nachgezogen');
assert.equal(fs.readFileSync(path.join(projekt, '.goose-agents', 'config.json'), 'utf8'), '{"max_versuche":3}\n', 'die Projekteinstellung bleibt');

// 6. Liegt kein Werkzeug mehr in der Werkstatt, greift die Reihenfolge Projekt, Goose, Vorlage.
fs.rmSync(werkzeugQuelle);
const ohne = ablauf.agentsDir(projekt, vorlage);
assert.equal(ohne.agentctl, path.join(projekt, '.goose-agents', 'scripts', 'agentctl.py'), 'dann zaehlt das Projekt');

console.log('ablauf: alle Pruefungen bestanden');
