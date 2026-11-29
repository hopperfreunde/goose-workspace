// Prüft Datenmodell, Tor und Parkplatz der Features mit Slices: node tools/slices.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as plan from '../server/plan.ts';
import * as tor from '../server/tor.ts';
import * as F from '../server/fassungen.ts';
import { hillOf, pillenOf, kriterienAusDoc, kriteriumKey } from '../server/slices.ts';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'slices-'));
const p = plan.emptyPlan();
const schaetzung = { machbarkeit: 'machbar', rueckmeldung: '', schritte: [], problemrisiko: 0, kosten: null, planer: 'T', at: '' };
const slice = (happy, daten = true, logik = true, ui = true) => ({ happy, schichten: { daten, logik, ui }, nogos: ['kein Export'] });
const d = (titel, n, extra = {}) => ({ tags: [], paket: null, art: 'feature', titel, beschreibung: '## Abnahmekriterien\n- [Durchstich] geht', bereich: '', schwere: null, gruppe: 'Notizen', teil: n, abhaengig: [], abhaengigNeu: [], aehnlich: [], schaetzung, slice: slice('Notiz anlegen und sehen'), ...extra });

// 1. Annahme: Sammelkopf trägt slices=true, Teile tragen die Slice Angaben
const ids = plan.acceptDrafts(folder, p, [d('Notiz anlegen', 1), d('Notiz bearbeiten', 2), d('Notiz löschen', 3)]);
const g = p.items.find((i) => i.gruppe);
assert.equal(g.slices, true);
assert.equal(p.items.find((i) => i.id === ids[0]).slice.happy, 'Notiz anlegen und sehen');
assert.deepEqual(p.items.find((i) => i.id === ids[0]).slice.nogos, ['kein Export']);

// 2. Speichern und Laden behält alle Felder
plan.savePlan(folder, p);
const q = plan.loadPlan(folder);
assert.equal(q.items.find((i) => i.gruppe).slices, true);
assert.equal(q.items.find((i) => i.id === ids[1]).slice.schichten.ui, true);

// 3. Tor: nach dem ersten umgesetzten Slice geht es auf und sperrt den zweiten
const [a, b, c] = ids.map((id) => q.items.find((i) => i.id === id));
plan.setStatus(q, a, 'bearbeitung');
assert.equal(q.items.find((i) => i.gruppe).tor, undefined, 'solange der Slice läuft, ist das Tor zu');
plan.setStatus(q, a, 'umgesetzt');
const gq = q.items.find((i) => i.gruppe);
assert.equal(gq.tor.nach, a.id);
assert.throws(() => plan.setStatus(q, b, 'bearbeitung'), /Tor nach Slice 1 offen/);
assert.equal(plan.nextItem(q), null, 'ein offenes Tor sperrt auch die automatische Auswahl');
assert.equal(plan.view(q).slicen[a.id].hill, 90);

// 4. Tor: Anpassen verlangt Text, legt ihn als Vorschlag an den nächsten Slice und gibt frei
assert.throws(() => tor.torEntscheiden(folder, q, gq.id, 'anpassen', ''), /beschreibe/);
const vorher = plan.readDoc(folder, b.id);
tor.torEntscheiden(folder, q, gq.id, 'anpassen', 'Der Titel darf nicht leer sein\n- K2 [Titel] Leerer Titel wird abgelehnt');
assert.equal(gq.tor, null);
assert.equal(plan.readDoc(folder, b.id), vorher, 'die gültige Beschreibung bleibt stehen');
assert.match(F.vorschlagText(folder, b.id) || '', /K2 \[Titel\] Leerer Titel wird abgelehnt/, 'die Anpassung liegt als Vorschlag bereit');
assert.match(b.vorschlag?.grund || '', /Titel darf nicht leer sein/, 'der Vorschlag nennt den Grund');
assert.equal(b.vorschlag?.von, 'tor', 'der Vorschlag weiß, dass er vom Tor kommt');
assert.equal(gq.torLog.length, 1);
plan.setStatus(q, b, 'bearbeitung');
assert.equal(plan.nextItem(q), null, 'Slice 3 wartet auf Slice 2 (Teilereihenfolge)');

// 5. Tor: Rest verwerfen setzt alle offenen Slices auf verworfen
plan.setStatus(q, b, 'umgesetzt');
assert.equal(gq.tor.nach, b.id);
const r = tor.torEntscheiden(folder, q, gq.id, 'verwerfen', 'reicht so');
assert.deepEqual(r.betroffen, [c.id]);
assert.equal(c.status, 'verworfen');
assert.equal(gq.tor, null);
assert.throws(() => tor.torEntscheiden(folder, q, gq.id, 'weiter', ''), /kein Tor/);

// 6. Letzter Slice umgesetzt: kein Tor mehr
const p2 = plan.emptyPlan();
const i2 = plan.acceptDrafts(folder, p2, [d('A', 1, { gruppe: 'Zwei' }), d('B', 2, { gruppe: 'Zwei' })]).map((id) => p2.items.find((i) => i.id === id));
plan.setStatus(p2, i2[0], 'bearbeitung'); plan.setStatus(p2, i2[0], 'umgesetzt');
tor.torEntscheiden(folder, p2, i2[0].eltern, 'weiter', '');
plan.setStatus(p2, i2[1], 'bearbeitung'); plan.setStatus(p2, i2[1], 'umgesetzt');
assert.equal(p2.items.find((i) => i.gruppe).tor ?? null, null, 'nach dem letzten Slice gibt es nichts mehr zu entscheiden');

// 6b. «Passt» am Slice ist die Entscheidung am Tor: das Tor schließt, der nächste Slice ist startbar
const p4 = plan.emptyPlan();
const i4 = plan.acceptDrafts(folder, p4, [d('P', 1, { gruppe: 'Passt' }), d('Q', 2, { gruppe: 'Passt' })]).map((id) => p4.items.find((i) => i.id === id));
const g4 = p4.items.find((i) => i.gruppe);
plan.setStatus(p4, i4[0], 'bearbeitung'); plan.setStatus(p4, i4[0], 'umgesetzt');
assert.equal(g4.tor.nach, i4[0].id, 'nach dem ersten Slice ist das Tor offen');
plan.setStatus(p4, i4[0], 'fertig');
assert.equal(g4.tor ?? null, null, 'mit «Passt» schließt das Tor');
assert.equal(g4.torLog.length, 1, 'die Entscheidung steht im Protokoll');
assert.equal(g4.torLog[0].art, 'weiter');
assert.equal(plan.nextItem(p4).id, i4[1].id, 'der nächste Slice ist startbar');
plan.setStatus(p4, i4[1], 'bearbeitung');
// Alte Tore aus früheren Ständen: der Slice ist fertig, das Tor steht noch offen -> beim Laden still geschlossen
const p5 = plan.emptyPlan();
const i5 = plan.acceptDrafts(folder, p5, [d('R', 1, { gruppe: 'Altlast' }), d('S', 2, { gruppe: 'Altlast' })]).map((id) => p5.items.find((i) => i.id === id));
const g5 = p5.items.find((i) => i.gruppe);
plan.setStatus(p5, i5[0], 'bearbeitung'); plan.setStatus(p5, i5[0], 'umgesetzt');
g5.tor = { nach: i5[0].id, seit: '2026-01-01T00:00:00.000Z' }; i5[0].status = 'fertig';
plan.savePlan(folder, p5);
const q5 = plan.loadPlan(folder);
assert.equal(q5.items.find((i) => i.gruppe).tor ?? null, null, 'ein erledigtes Tor wird beim Laden geschlossen');
assert.equal(plan.nextItem(q5).id, i5[1].id, 'der blockierte Slice läuft danach weiter');

// 7. Alte Verbünde ohne slices bekommen nie ein Tor
const p3 = plan.emptyPlan();
const i3 = plan.acceptDrafts(folder, p3, [d('X', 1, { gruppe: 'Alt', slice: null }), d('Y', 2, { gruppe: 'Alt', slice: null })]).map((id) => p3.items.find((i) => i.id === id));
assert.equal(p3.items.find((i) => i.gruppe).slices, undefined);
plan.setStatus(p3, i3[0], 'bearbeitung'); plan.setStatus(p3, i3[0], 'umgesetzt');
assert.equal(p3.items.find((i) => i.gruppe).tor ?? null, null);
plan.setStatus(p3, i3[1], 'bearbeitung');

// 8. Parkplatz
const gid = gq.id;
const k1 = tor.parkplatzAdd(q, gid, '  Button zu klein ');
tor.parkplatzAdd(q, gid, 'Suche fehlt');
assert.equal(gq.parkplatz.length, 2);
assert.match(tor.parkplatzText(q, gid), /1\. Button zu klein\n2\. Suche fehlt/);
tor.parkplatzDel(q, gid, k1);
assert.equal(gq.parkplatz.length, 1);
assert.throws(() => tor.parkplatzAdd(q, gid, ' '), /Text fehlt/);

// 9. Hill und Pillen
const einzel = { status: 'offen', schaetzung: { machbarkeit: 'unklar' }, slice: slice('x', true, false, true) };
assert.equal(hillOf(einzel), 10);
assert.deepEqual(pillenOf({ ...einzel, status: 'bearbeitung' }), { daten: 'laeuft', logik: 'aus', ui: 'laeuft' });
assert.equal(hillOf({ ...einzel, status: 'fertig' }), 100);

// 10. Abnahme durch den Nutzer: Haken landen im eigenen Feld, das Urteil des Prüfers bleibt unberührt
const doc10 = '## Abnahmekriterien\n\n- [UI] Karte zeigt den Zähler\n- [Daten] Wert steht in plan.json\n\n## Grenzen\n- kein Export';
assert.deepEqual(kriterienAusDoc(doc10), ['[UI] Karte zeigt den Zähler', '[Daten] Wert steht in plan.json']);
assert.equal(kriteriumKey('  [UI]  Karte zeigt den Zähler. '), kriteriumKey('[ui] Karte zeigt den Zähler'));
assert.equal(kriterienAusDoc('## Ziel\n- nichts').length, 0, 'ohne Abschnitt gibt es keine Kriterien');

const s1 = q.items.find((i) => i.id === ids[0]);
assert.throws(() => tor.abnahmeSetzen(q, s1.id, '   ', true), /Kriterium fehlt/);
assert.throws(() => tor.abnahmeSetzen(q, gq.id, '[Durchstich] geht', true), /an den Slices/);
let set = tor.abnahmeSetzen(q, s1.id, '[durchstich]  geht', true);
assert.equal(set.anzahl, 1);
assert.equal(s1.abnahme.length, 1);
assert.equal(s1.abnahme[0].k, kriteriumKey('[Durchstich] geht'));
const st1 = tor.abnahmeStand(folder, q);
assert.deepEqual(st1[s1.id], { ok: 1, von: 1 }, 'ein Kriterium in der Beschreibung, eines abgehakt');
assert.deepEqual(st1[c.id], { ok: 0, von: 1 }, 'verworfener Slice behält seinen Stand');

// Der Haken überlebt Speichern und Laden
plan.savePlan(folder, q);
const q2 = plan.loadPlan(folder);
assert.equal(q2.items.find((i) => i.id === s1.id).abnahme[0].k, kriteriumKey('[Durchstich] geht'));

// Haken wieder entfernen: Feld ist dann leer und verschwindet aus der Datei
tor.abnahmeSetzen(q, s1.id, '[Durchstich] geht', false);
assert.equal(s1.abnahme, undefined);
assert.deepEqual(tor.abnahmeStand(folder, q)[s1.id], { ok: 0, von: 1 });

// Ohne Rückfragen: Ist der nächste Slice nur durch ein offenes Tor aufgehalten, entscheidet der Lauf selbst «weiter».
// Der Fall wird an einer frischen Kopie geprüft, damit die Zusicherungen oben unberührt bleiben.
const t2 = plan.emptyPlan();
const ids2 = plan.acceptDrafts(folder, t2, [d('Notiz anlegen', 1), d('Notiz bearbeiten', 2)]);
const [x, y] = ids2.map((id) => t2.items.find((i) => i.id === id));
const g2 = t2.items.find((i) => i.gruppe);
plan.setStatus(t2, x, 'bearbeitung'); plan.setStatus(t2, x, 'umgesetzt');
assert.equal(t2.items.find((i) => i.id === g2.id).tor.nach, x.id, 'Tor ist nach dem umgesetzten Slice offen');
assert.equal(plan.nextItem(t2), null, 'mit Rückfragen bleibt der nächste Slice gesperrt');
assert.deepEqual(tor.toreWeiterOhneFragen(folder, t2), ['«' + g2.titel + '»']);
assert.ok(!t2.items.find((i) => i.id === g2.id).tor, 'das Tor ist danach zu');
assert.equal(t2.items.find((i) => i.id === g2.id).torLog.at(-1).art, 'weiter', 'die Entscheidung steht im Protokoll');
assert.equal(plan.nextItem(t2).id, y.id, 'ohne Rückfragen ist der nächste Slice sofort startbar');
// Das Tor bleibt geschlossen, auch nach dem Speichern: die Entscheidung ist dauerhaft, nicht nur im Speicher.
plan.savePlan(folder, t2);
{ const t3 = plan.loadPlan(folder);
  assert.ok(!t3.items.find((i) => i.id === g2.id).tor);
  assert.equal(plan.nextItem(t3).id, y.id); }
// Ein Tor ohne durchgelaufenen Slice davor ist keine Bremse dieses Laufs und wird nicht angefasst.
const tOhne = plan.emptyPlan();
const idsOhne = plan.acceptDrafts(folder, tOhne, [d('Notiz anlegen', 1), d('Notiz bearbeiten', 2)]);
const gOhne = tOhne.items.find((i) => i.gruppe); gOhne.tor = { nach: idsOhne[0], seit: '' };
assert.deepEqual(tor.toreWeiterOhneFragen(folder, tOhne), [], 'ohne umgesetzten Slice bleibt das Tor stehen');

fs.rmSync(folder, { recursive: true, force: true });
console.log('slices.test.mjs: alles in Ordnung');
