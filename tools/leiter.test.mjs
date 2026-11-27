// Prueft die Eskalationsleiter und die Messung je Rolle und Modell (S15) ohne Modellaufruf.
// Aufruf: node tools/leiter.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as L from '../server/leiter.ts';

// 1. Die Leiter steigt mit dem Versuch: 1 kostenlos, 2 mittel, 3 stark, danach bleibt die letzte Stufe.
assert.equal(L.stufeFuer(1).rolle, 'umsetzer');
assert.equal(L.stufeFuer(2).rolle, 'umsetzer-mittel');
assert.equal(L.stufeFuer(3).rolle, 'umsetzer-stark');
assert.equal(L.stufeFuer(7).rolle, 'umsetzer-stark');
assert.equal(L.alias('umsetzer-mittel'), 'rolle-umsetzer-mittel');

// 2. Fehlt eine Rolle, gilt die vorige Stufe weiter: keine Zusatzrollen heisst wie bisher.
const nurErste = (r) => r === 'umsetzer';
assert.equal(L.stufeFuer(3, nurErste).nr, 1);
const zwei = (r) => r === 'umsetzer' || r === 'umsetzer-mittel';
assert.equal(L.stufeFuer(3, zwei).nr, 2);
assert.equal(L.stufeFuer(2, zwei).nr, 2);
// Gibt es gar keine bekannte Rolle, bleibt der erste Versuch die Grundlage statt einer leeren Leiter.
assert.equal(L.stufeFuer(3, () => false).nr, 1);

// 3. Messen: Eintraege landen in plan/leiter.jsonl und kommen mit allen Feldern zurueck.
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'leiter-'));
const e = (paket, versuch, stufe, rolle, erfolg, tokens, dauerS) => ({
  at: new Date().toISOString(), paket, versuch, stufe, rolle, modell: L.alias(rolle), erfolg, tokens, dauerS, kosten: tokens > 0 ? 0.002 : 0,
});
L.merken(folder, e('P01', 1, 1, 'umsetzer', false, 120000, 300));
L.merken(folder, e('P01', 2, 2, 'umsetzer-mittel', true, 60000, 200));
L.merken(folder, e('P02', 1, 1, 'umsetzer', true, 80000, 250));
const alle = L.lies(folder);
assert.equal(alle.length, 3);
assert.equal(alle[1].erfolg, true);
assert.equal(alle[2].paket, 'P02');

// 4. Auswertung je Rolle und Modell: Runden, Erfolgsquote, Mittelwerte, Anlaeufe bis zum Erfolg.
const s = L.summe(alle);
assert.equal(s.versuche, 3); assert.equal(s.erfolge, 2); assert.equal(s.quote, 0.67);
const erste = s.zeilen.find((z) => z.rolle === 'umsetzer');
assert.equal(erste.versuche, 2); assert.equal(erste.erfolge, 1); assert.equal(erste.quote, 0.5);
assert.equal(erste.tokens, 100000); // (120000 + 80000) / 2
assert.equal(erste.dauerS, 275);
assert.equal(erste.rundenBisErfolg, 1); // der Erfolg kam im ersten Versuch
const zweite = s.zeilen.find((z) => z.rolle === 'umsetzer-mittel');
assert.equal(zweite.stufe, 2); assert.equal(zweite.quote, 1); assert.equal(zweite.rundenBisErfolg, 2);
// Sortiert nach Stufe: die kostenlose Rolle steht oben.
assert.equal(s.zeilen[0].stufe, 1);

// 5. Ohne Eintraege ist die Auswertung leer, ohne zu werfen.
const leerFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'leiter-leer-'));
assert.deepEqual(L.lies(leerFolder), []);
assert.equal(L.summe([]).versuche, 0);

// 6. Versuche sichern: agentctl muss drei Versuche zulassen, eine hoehere Einstellung bleibt stehen.
const projekt = fs.mkdtempSync(path.join(os.tmpdir(), 'leiter-config-'));
fs.mkdirSync(path.join(projekt, '.goose-agents'), { recursive: true });
fs.writeFileSync(path.join(projekt, '.goose-agents', 'config.json'), JSON.stringify({ max_versuche: 1 }), 'utf8');
assert.equal(L.versucheSichern(projekt), 3);
assert.equal(JSON.parse(fs.readFileSync(path.join(projekt, '.goose-agents', 'config.json'), 'utf8')).max_versuche, 3);
fs.writeFileSync(path.join(projekt, '.goose-agents', 'config.json'), JSON.stringify({ max_versuche: 5 }), 'utf8');
assert.equal(L.versucheSichern(projekt), 5);

// 7. Vorhandene Rollen: die LiteLLM Konfiguration nennt Aliasse mit Praefix rolle-, die Leiter rechnet mit kurzen Namen.
const conf = fs.mkdtempSync(path.join(os.tmpdir(), 'leiter-litellm-'));
fs.writeFileSync(path.join(conf, 'config.yaml'), [
  'model_list:',
  '  - model_name: rolle-umsetzer',
  '    litellm_params:',
  '      model: openrouter/meta-llama/llama-3.3-70b-instruct:free',
  '      api_key: os.environ/OPENROUTER_API_KEY',
  '  - model_name: rolle-umsetzer-mittel',
  '    litellm_params:',
  '      model: openrouter/anthropic/claude-3.5-haiku',
  '      api_key: os.environ/OPENROUTER_API_KEY',
].join('\n'), 'utf8');
const da = L.vorhanden(conf);
assert.equal(da.has('umsetzer'), true);
assert.equal(da.has('umsetzer-mittel'), true);
assert.equal(da.has('umsetzer-stark'), false);
// Ohne starke Rolle steigt der dritte Versuch nur bis zur mittleren Stufe.
assert.equal(L.stufeFuer(3, (r) => da.has(r)).nr, 2);

console.log('leiter.test.mjs: alle Pruefungen bestanden');
