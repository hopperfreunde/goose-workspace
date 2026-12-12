// Die Kostenschätzung vor dem Messknopf: Tokens aus den bisherigen Läufen, Preis aus dem Verbrauchsprotokoll.
// Geprüft wird, dass sie lieber schweigt als rät, dass sie den genauesten Erfahrungswert nimmt und dass die
// Obergrenze als solche gekennzeichnet ist.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as kosten from '../pruefstand/kosten.ts';

const hist = () => ({
  bauten: [
    { klasse: 'gross', aufbau: 'solo', tokens: 90000 },
    { klasse: 'gross', aufbau: 'solo', tokens: 110000 },
    { klasse: 'gross', aufbau: 'geprueft', tokens: 400000 },
    { klasse: 'gross', aufbau: 'solo', tokens: 0 },
  ],
  aufgaben: [
    { aufgabe: 'verbund', tokens: 500000 },
    { aufgabe: 'schwer', tokens: 40000 },
  ],
});

test('Median ignoriert Nullen und nimmt bei gerader Zahl die Mitte', () => {
  assert.equal(kosten.median([3, 1, 2]), 2);
  assert.equal(kosten.median([10, 20]), 15);
  assert.equal(kosten.median([0, 0]), null);
  assert.equal(kosten.median([]), null);
});

test('Der genaueste Erfahrungswert gewinnt: erst Aufgabe und Aufbau, dann Größe, dann Aufgabe', () => {
  const h = hist();
  assert.deepEqual(kosten.proLauf({ aufgabe: 'verbund', klasse: 'gross', aufbau: 'geprueft' }, h), { tokens: 400000, wie: 'bisherigen Läufen dieser Art' });
  // Für diesen Aufbau gibt es in der Größe nichts, also die Größe über alle Aufbauten: 90000, 110000 und 400000,
  // Median 110000.
  assert.equal(kosten.proLauf({ aufgabe: 'verbund', klasse: 'gross', aufbau: 'planer' }, h).tokens, 110000);
  // Ohne Größe bleibt die Aufgabe.
  assert.equal(kosten.proLauf({ aufgabe: 'schwer' }, h).tokens, 40000);
});

test('Gibt es keine Erfahrung, wird nicht geraten', () => {
  const s = kosten.schaetze([{ aufgabe: 'x', klasse: 'gross', aufbau: 'solo' }], { bauten: [], aufgaben: [] }, { wert: 1e-5, obergrenze: false });
  assert.equal(s.tokens, null);
  assert.equal(s.kosten, null);
  assert.equal(s.laeufe, 1);
  assert.match(s.grundlage, /keine Erfahrungswerte/);
  assert.match(kosten.text(s), /keine Schätzung möglich/);
});

test('Summiert alle geplanten Läufe und rechnet den Preis mit', () => {
  const h = hist();
  const s = kosten.schaetze(
    [{ aufgabe: 'verbund', klasse: 'gross', aufbau: 'solo' }, { aufgabe: 'verbund', klasse: 'gross', aufbau: 'solo' }],
    h, { wert: 2e-6, obergrenze: false },
  );
  assert.equal(s.laeufe, 2);
  assert.equal(s.tokens, 200000);          // zweimal der Median der Solo-Läufe dieser Größe
  assert.equal(s.proLauf, 100000);
  assert.ok(Math.abs((s.kosten || 0) - 0.4) < 1e-9);
  assert.match(s.grundlage, /2 Läufe/);
  assert.match(s.grundlage, /Verbrauchsprotokoll/);
  assert.match(kosten.text(s), /etwa 0,40 Dollar/);
});

test('Ohne Verbrauchsprotokoll gilt der teuerste Preis als Obergrenze', () => {
  const obergrenze = kosten.satzObergrenze({ konto: { a: { pin: 0.5, pout: 8 }, b: { pin: 2, pout: 3 } } });
  assert.equal(obergrenze.obergrenze, true);
  assert.equal(obergrenze.wert, 8 / 1e6);
  const leer = kosten.satzObergrenze({});
  assert.equal(leer.wert, null);
  assert.equal(leer.obergrenze, false);
  const s = kosten.schaetze([{ aufgabe: 'verbund', klasse: 'gross', aufbau: 'solo' }], hist(), obergrenze);
  assert.match(kosten.text(s), /als Obergrenze/);
});

test('Mit Verbrauchsprotokoll zählt die Abrechnung, nicht die Preistabelle', () => {
  const uv: any = { accounts: { konto: { total: { month: { tok: 1000000, cost: 3 } } } } };
  const s = kosten.satz({ konto: { a: { pin: 99, pout: 99 } } }, uv);
  assert.equal(s.obergrenze, false);
  assert.equal(s.wert, 3e-6);
  // Ohne Verbrauch fällt er auf die Preistabelle zurück.
  const ohne: any = { accounts: { konto: { total: { month: { tok: 0, cost: 0 } } } } };
  assert.equal(kosten.satz({ konto: { a: { pin: 1, pout: 2 } } }, ohne).obergrenze, true);
});

test('Die Historie liest beide Ablagen und lässt Abgebrochenes weg', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kosten-'));
  fs.writeFileSync(path.join(dir, 'aufbau.jsonl'), [
    JSON.stringify({ klasse: 'gross', aufbau: 'solo', tokens: 120000 }),
    JSON.stringify({ klasse: 'gross', aufbau: 'solo', tokens: 0 }),
    'kaputte Zeile',
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'laeufe.jsonl'), [
    JSON.stringify({ ergebnisse: [{ slug: 'verbund', tokens: 300000 }, { slug: 'verbund', tokens: 50000, abgebrochen: true }] }),
    JSON.stringify({ ergebnisse: [{ slug: 'schwer', tokens: 0 }] }),
  ].join('\n') + '\n');
  const h = kosten.historie(dir);
  assert.equal(h.bauten.length, 1);
  assert.equal(h.aufgaben.length, 1);
  assert.equal(h.aufgaben[0].aufgabe, 'verbund');
  assert.equal(h.aufgaben[0].tokens, 300000);
});
