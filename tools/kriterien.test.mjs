// Fahrplan S5: Abnahmekriterien mit Kennung und gemeinsamer Leser. Aufruf: node tools/kriterien.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as K from '../server/kriterien.ts';
import * as plan from '../server/plan.ts';
import * as tor from '../server/tor.ts';
import { kriterien as webKriterien, abgehakt as webAbgehakt } from '../web/src/slicesModel.ts';
import { serverQuelle } from './serverquelle.mjs';

// K1: Neue Vorhaben aus der Einschätzung bekommen K1 bis Kn; der Einschätzer wird ausdrücklich darum gebeten
const roh = '## Ziel\nx\n\n## Abnahmekriterien\n- [Server] Route liefert die Liste\n- [Oberfläche] Liste zeigt drei Einträge\n- (optional, zählt nicht)\n\n## Sondierung\n- egal';
const mit = K.kennungenSetzen(roh);
assert.match(mit, /^- K1 \[Server\] Route liefert die Liste$/m);
assert.match(mit, /^- K2 \[Oberfläche\] Liste zeigt drei Einträge$/m);
assert.match(mit, /^- egal$/m, 'andere Abschnitte bleiben unberührt');
assert.equal(K.kennungenSetzen(mit), mit, 'zweimal setzen ändert nichts');
assert.match(fs.readFileSync(new URL('../server/planner.ts', import.meta.url), 'utf8'), /beginnt mit der Kennung K1, K2, K3/);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'krit-'));
const p = plan.loadPlan(tmp);
const [id] = plan.acceptDrafts(tmp, p, [{ art: 'feature', titel: 'Liste', bereich: 'x', beschreibung: roh, schaetzung: { machbarkeit: 'ja' }, abhaengig: [], abhaengigNeu: [] }]);
plan.savePlan(tmp, p);
const doc = plan.readDoc(tmp, id);
assert.deepEqual(K.lesen(doc).map((k) => k.id), ['K1', 'K2']);
assert.ok(K.lesen(doc).every((k) => k.mitKennung), 'das angelegte Vorhaben trägt die Kennungen in der Datei');

// K2: Prüfer, Zähler «Abnahme x/y» und Haken lesen dieselbe Anzahl
const quelle = serverQuelle();
assert.match(quelle, /kriterien\.lesen\(doc\)/, 'der Prüfer nutzt den gemeinsamen Leser');
assert.doesNotMatch(quelle, /split\(\/\^## Abnahmekriterien/, 'kein eigener Leser mehr im Prüfer');
const lang = '## Abnahmekriterien\n' + Array.from({ length: 14 }, (_, i) => '- Punkt ' + (i + 1)).join('\n');
assert.equal(K.lesen(lang).length, 14);
assert.equal(webKriterien(lang).length, 14, 'Oberfläche zählt gleich');
assert.equal(K.alsPrueferListe(K.lesen(lang)).split('\n').length, 14, 'Prüfer bekommt gleich viele');
const pl = plan.loadPlan(tmp); pl.items.find((x) => x.id === id).abnahme = [{ k: 'K1', text: 'x', at: '' }];
assert.deepEqual(tor.abnahmeStand(tmp, pl)[id], { ok: 1, von: 2 });
assert.equal(webAbgehakt(doc, pl.items.find((x) => x.id === id).abnahme).ok, 1, 'Haken in der Oberfläche gleich');

// K3: Haken an K2 bleibt nach Umformulierung
const it = pl.items.find((x) => x.id === id); it.abnahme = undefined;
tor.abnahmeSetzen(pl, id, 'Liste zeigt drei Einträge', true, 'K2');
const neu = doc.replace('Liste zeigt drei Einträge', 'Die Liste zeigt genau drei Einträge an');
fs.writeFileSync(path.join(tmp, 'plan', 'vorhaben', id + '.md'), neu);
const st = webAbgehakt(neu, it.abnahme);
assert.deepEqual(st.liste.map((k) => k.drin), [false, true], 'K2 bleibt abgehakt');
assert.deepEqual(tor.abnahmeStand(tmp, pl)[id], { ok: 1, von: 2 });
tor.abnahmeSetzen(pl, id, 'egal', false, 'K2');
assert.equal(it.abnahme, undefined, 'Haken lässt sich über die Kennung wieder entfernen');

// K4: Alte Beschreibungen ohne Kennung werden weiter gelesen, alte Haken (Textschlüssel) zählen weiter
const alt = '## Abnahmekriterien\n\n1. [UI] Karte zeigt den Zähler\n2. [Daten] Wert steht in plan.json\n';
assert.deepEqual(K.lesen(alt).map((k) => k.id + ' ' + k.text), ['K1 [UI] Karte zeigt den Zähler', 'K2 [Daten] Wert steht in plan.json']);
assert.equal(K.kennungenSetzen(alt, true), alt, 'alte Beschreibungen werden nicht umgeschrieben');
assert.equal(webAbgehakt(alt, [{ k: K.kriteriumKey('[ui] karte zeigt den zähler.'), text: '[UI] Karte zeigt den Zähler' }]).ok, 1);
// gemischt: vorhandene Kennungen bleiben, fehlende werden mit freien Nummern ergänzt
assert.deepEqual(K.lesen('## Abnahmekriterien\n- K2 b\n- a\n- K1 c\n- d').map((k) => k.id), ['K2', 'K3', 'K1', 'K4']);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('kriterien.test: alle Fälle bestanden');
