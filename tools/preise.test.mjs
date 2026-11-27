// Prueft die manuellen Preise je Modell und das monatliche Kostenlimit: node tools/preise.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serverQuelle } from './serverquelle.mjs';
import os from 'node:os';
import path from 'node:path';
import { preisZahl, preisModell, setPreis, preisVon, PREIS_MAX } from '../server/litellm.ts';
import { setCostLimit } from '../server/limits.ts';
import { Db } from '../server/db.ts';

let gut = 0, schlecht = 0;
const t = (name, fn) => {
  try { fn(); gut++; console.log('ok   ' + name); }
  catch (e) { schlecht++; console.error('FAIL ' + name + ': ' + e.message); }
};
const wirft = (fn, name) => assert.throws(fn, undefined, name);

// Bildet die Reihenfolge des Endpunkts nach: erst pruefen, dann speichern.
function speichere(meta, b) {
  const model = preisModell(b.model); const pin = preisZahl(b.pin); const pout = preisZahl(b.pout);
  let limit = 0;
  if (b.limit !== undefined && b.limit !== null && b.limit !== '') limit = Number(String(b.limit).trim()) === 0 ? 0 : preisZahl(b.limit);
  setPreis(meta, b.keyEnv, model, pin, pout);
  if (limit > 0) { const a = ((meta.accounts ||= {})[b.keyEnv] ||= {}); a.limits = setCostLimit(a.limits || [], limit); }
  return meta;
}

// 1. Gueltige Preise: Zahlen und Text mit Punkt, auch klein und gross
t('positive Dezimalzahlen werden angenommen', () => {
  assert.equal(preisZahl(3), 3);
  assert.equal(preisZahl(0.5), 0.5);
  assert.equal(preisZahl('2.75'), 2.75);
  assert.equal(preisZahl(' 1 '), 1);
  assert.equal(preisZahl('0.000001'), 0.000001);
  assert.equal(preisZahl(PREIS_MAX), PREIS_MAX);
});

// 2. Alles andere wird abgelehnt
t('negative Zahlen, Null, NaN und Infinity werden abgelehnt', () => {
  for (const x of [-1, -0.5, 0, '0', NaN, Infinity, -Infinity]) wirft(() => preisZahl(x), String(x));
});

t('nicht numerische Zeichen werden abgelehnt', () => {
  for (const x of ['abc', '1,5', '1.2.3', '1e3', '12$', '', ' ', null, undefined, {}, []]) wirft(() => preisZahl(x), String(x));
});

t('Modellname muss gefuellt und kurz sein', () => {
  assert.equal(preisModell(' openai/gpt-4o '), 'openai/gpt-4o');
  for (const x of ['', '   ', null, 'a\nb', 'x'.repeat(201)]) wirft(() => preisModell(x), String(x));
});

// 3. Speichern als Override im Konto
t('setPreis legt den Override unter accounts[keyEnv].preise ab', () => {
  const meta = {};
  setPreis(meta, 'OR_KEY', 'openai/gpt-4o', 2.5, 10);
  const p = meta.accounts.OR_KEY.preise['openai/gpt-4o'];
  assert.equal(p.pin, 2.5);
  assert.equal(p.pout, 10);
  assert.equal(typeof p.at, 'string');
  assert.deepEqual(preisVon(meta, 'OR_KEY', 'openai/gpt-4o'), p);
  assert.equal(preisVon(meta, 'OR_KEY', 'anderes'), null);
  assert.equal(preisVon(meta, 'FEHLT', 'openai/gpt-4o'), null);
});

t('ein zweiter Aufruf ueberschreibt denselben Eintrag', () => {
  const meta = {};
  setPreis(meta, 'OR_KEY', 'openai/gpt-4o', 1, 2);
  setPreis(meta, 'OR_KEY', 'openai/gpt-4o', 3, 4);
  assert.deepEqual(Object.keys(meta.accounts.OR_KEY.preise), ['openai/gpt-4o']);
  assert.equal(meta.accounts.OR_KEY.preise['openai/gpt-4o'].pin, 3);
  assert.equal(meta.accounts.OR_KEY.preise['openai/gpt-4o'].pout, 4);
});

// 4. Monatliches Kostenlimit
t('setCostLimit legt genau ein Limit cost/month an', () => {
  const l = setCostLimit([], 20);
  assert.equal(l.length, 1);
  assert.equal(l[0].measure, 'cost');
  assert.equal(l[0].period, 'month');
  assert.equal(l[0].scope, 'konto');
  assert.equal(l[0].origin, 'eigen');
  assert.equal(l[0].block, true);
  assert.equal(l[0].value, 20);
});

t('setCostLimit ersetzt ein bestehendes cost/month-Limit und laesst andere stehen', () => {
  const alt = [
    { id: 'a1', measure: 'req', period: 'day', value: 50, scope: 'konto', origin: 'auto' },
    { id: 'a2', measure: 'cost', period: 'month', value: 5, scope: 'konto', origin: 'eigen' },
    { id: 'a3', measure: 'cost', period: 'day', value: 1, scope: 'konto', origin: 'eigen' },
  ];
  const l = setCostLimit(alt, 30);
  assert.equal(l.filter((x) => x.measure === 'cost' && x.period === 'month').length, 1);
  assert.equal(l.find((x) => x.measure === 'cost' && x.period === 'month').value, 30);
  assert.ok(l.some((x) => x.id === 'a1'), 'req/day bleibt');
  assert.ok(l.some((x) => x.id === 'a3'), 'cost/day bleibt');
  assert.ok(!l.some((x) => x.id === 'a2'), 'altes cost/month ist ersetzt');
});

// 5. Ungueltige Eingaben speichern nichts
t('ungueltige Preise lassen das Modell unveraendert', () => {
  for (const b of [
    { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: -1, pout: 2 },
    { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 1, pout: 'abc' },
    { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 0, pout: 2 },
    { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 1, pout: Infinity },
    { keyEnv: 'OR_KEY', model: '', pin: 1, pout: 2 },
    { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 1, pout: 2, limit: -5 },
  ]) {
    const meta = {};
    wirft(() => speichere(meta, b), JSON.stringify(b));
    assert.deepEqual(meta, {}, 'nichts gespeichert');
  }
});

t('limit 0 legt kein Limit an, der Preis wird trotzdem gespeichert', () => {
  const meta = speichere({}, { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 1, pout: 2, limit: 0 });
  assert.equal(meta.accounts.OR_KEY.preise['openai/gpt-4o'].pin, 1);
  assert.equal(meta.accounts.OR_KEY.limits, undefined);
});

t('limit groesser 0 wird als Kostenlimit mitgespeichert', () => {
  const meta = speichere({}, { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 1, pout: 2, limit: 15 });
  assert.equal(meta.accounts.OR_KEY.limits.length, 1);
  assert.equal(meta.accounts.OR_KEY.limits[0].measure, 'cost');
  assert.equal(meta.accounts.OR_KEY.limits[0].value, 15);
});

// 6. Nach erneutem Laden aus der Datenbank liegen die Werte unveraendert vor
t('Preise und Limit ueberstehen das Speichern in data/app.db', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preise-'));
  const datei = path.join(dir, 'app.db');
  try {
    const meta = speichere({}, { keyEnv: 'OR_KEY', model: 'openai/gpt-4o', pin: 2.5, pout: 10, limit: 25 });
    const db1 = new Db(datei);
    db1.setSetting('llMeta', JSON.stringify(meta));
    db1.db.close();
    const db2 = new Db(datei);
    const wieder = JSON.parse(db2.getSetting('llMeta') || '{}');
    db2.db.close();
    assert.deepEqual(wieder.accounts.OR_KEY.preise, meta.accounts.OR_KEY.preise);
    assert.equal(wieder.accounts.OR_KEY.preise['openai/gpt-4o'].pin, 2.5);
    assert.equal(wieder.accounts.OR_KEY.preise['openai/gpt-4o'].pout, 10);
    assert.equal(wieder.accounts.OR_KEY.limits[0].value, 25);
    assert.equal(wieder.accounts.OR_KEY.limits[0].origin, 'eigen');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// 7. Der Endpunkt ist in main.ts verdrahtet und antwortet mit dem llView
t('main.ts bietet PUT /api/llm/price und antwortet mit llView', () => {
  const quelle = serverQuelle().replace(/\bhaupt\./g, ''); // seit S4 in server/routen/anbieter.ts mit Zugriff über haupt.
  assert.match(quelle, /url\.pathname === '\/api\/llm\/price' && m === 'PUT'/);
  assert.match(quelle, /ll\.setPreis\(meta, env, model, pin, pout\)/);
  assert.match(quelle, /lim\.setCostLimit\(a\.limits \|\| \[\], limit\)/);
  assert.match(quelle, /llSaveMeta\(meta\); syncBlocks\(\); return json\(res, 200, await llView\(false\)\)/);
  assert.match(quelle, /catch \(e: any\) \{ throw httpError\(400, e\.message\); \}/);
});

// 8. Die Oberflaeche: Badge an der Kostenzeile, drei Felder, Fehlermeldung, Schliessen
t('SettingsExtra.tsx oeffnet das Preisfenster am Badge der Kostenzeile', () => {
  const quelle = fs.readFileSync(new URL('../web/src/SettingsExtra.tsx', import.meta.url), 'utf8');
  // Der Badge heisst "eigene Angabe" und haengt an der Zeile Kosten pro Monat
  assert.match(quelle, /eigen: \['eigene Angabe'/);
  assert.match(quelle, /l\.measure === 'cost' && l\.period === 'month'\s*\?\s*<PreisBadge/);
  assert.match(quelle, /function PreisBadge\(/);
  // Drei Felder: Input-Preis, Output-Preis, optionales Monatslimit
  assert.match(quelle, /function PreisPanel\(/);
  assert.match(quelle, /aria-label="Input-Preis in Dollar je 1 Mio\. Tokens"/);
  assert.match(quelle, /aria-label="Output-Preis in Dollar je 1 Mio\. Tokens"/);
  assert.match(quelle, /aria-label="Monatliches Limit in Dollar"/);
  // Speichern laedt neu, damit die Dollar-Betraege sofort mit den eigenen Preisen rechnen
  assert.match(quelle, /await api\('\/api\/llm\/price', \{ method: 'PUT'/);
  assert.match(quelle, /await reload\(\); notify\(/);
  // Ungueltige Eingaben: Meldung im Panel, der Endpunkt wird nicht aufgerufen
  assert.match(quelle, /role="alert"/);
  assert.match(quelle, /if \(!zahl\(pin\)\) \{ setFehler\(/);
  assert.match(quelle, /if \(!zahl\(pout\)\) \{ setFehler\(/);
  // Schliessen bei Klick daneben und mit Escape
  assert.match(quelle, /!wrap\.current\.contains\(e\.target as Node\)/);
  assert.match(quelle, /e\.key === 'Escape'/);
});

console.log(schlecht ? `\n${schlecht} Test(s) fehlgeschlagen, ${gut} bestanden` : `\nalle ${gut} Tests bestanden`);
if (schlecht) process.exitCode = 1;
