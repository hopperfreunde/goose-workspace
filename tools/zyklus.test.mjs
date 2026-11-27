// Prüft die Zyklusberechnung (zyklusInfo) und die Sperrlogik (computeBlocks) an Grenzfällen:
// Monatswechsel, Schaltjahr (29.02.), Reset nach 30 Tagen, rollierender Zyklus über mehrere Perioden.
// Aufruf: node --test tools/zyklus.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zyklusInfo, ZYKLUS_TAGE } from '../server/guthaben.ts';
import { computeBlocks, usageView, hashOf } from '../server/usage.ts';

const TAG = 86_400_000;
const t = (s) => Date.parse(s);

// ---------- zyklusInfo: reine Rechnung, ohne Netz und ohne Zustand ----------

test('zyklusInfo: ohne gültiges Startdatum kommt null', () => {
  const jetzt = t('2026-01-10T00:00:00Z');
  const faelle = [undefined, null, {}, { cycleStart: '' }, { cycleStart: '2026-1-1' }, { cycleStart: '01.01.2026' }, { cycleStart: '2026-13-01' }, { cycleStart: '2026-00-10' }, { cycleStart: 'heute' }];
  for (const c of faelle) assert.equal(zyklusInfo(c, jetzt), null, 'ungültig: ' + JSON.stringify(c));
});

test('zyklusInfo: Zyklusbeginn liefert 30 volle Tage bis zum Reset', () => {
  const a = zyklusInfo({ cycleStart: '2026-01-01' }, t('2026-01-01T00:00:00Z'));
  assert.equal(a.cycleStart, '2026-01-01');
  assert.equal(a.lastReset, '2026-01-01T00:00:00.000Z');
  assert.equal(a.nextReset, '2026-01-31T00:00:00.000Z');
  assert.equal(a.remainingDays, 30);
  assert.equal(a.daysInCycle, 30);
  assert.equal(ZYKLUS_TAGE, 30);
});

test('zyklusInfo: mitten im Zyklus werden die Resttage aufgerundet', () => {
  const a = zyklusInfo({ cycleStart: '2026-01-01' }, t('2026-01-15T12:00:00Z'));
  assert.equal(a.lastReset, '2026-01-01T00:00:00.000Z');
  assert.equal(a.nextReset, '2026-01-31T00:00:00.000Z');
  assert.equal(a.remainingDays, 16, '15,5 Tage werden auf 16 aufgerundet');
  const b = zyklusInfo({ cycleStart: '2026-01-01' }, t('2026-01-30T23:00:00Z'));
  assert.equal(b.remainingDays, 1, 'kurz vor dem Reset bleibt ein Tag');
});

test('zyklusInfo: Monatswechsel über den Februar hinweg', () => {
  const a = zyklusInfo({ cycleStart: '2026-01-15' }, t('2026-02-10T00:00:00Z'));
  assert.equal(a.lastReset, '2026-01-15T00:00:00.000Z');
  assert.equal(a.nextReset, '2026-02-14T00:00:00.000Z');
  assert.equal(a.remainingDays, 4);
  // Ein Zyklus, der im Januar beginnt, endet im Februar: 30 Tage ab dem 15.01. sind der 14.02.
  assert.equal(t(a.nextReset) - t(a.lastReset), 30 * TAG);
});

test('zyklusInfo: Schaltjahr, Zyklus ab dem 01.02.2024 endet am 02.03.2024', () => {
  const a = zyklusInfo({ cycleStart: '2024-02-01' }, t('2024-02-29T00:00:00Z'));
  assert.equal(a.lastReset, '2024-02-01T00:00:00.000Z');
  assert.equal(a.nextReset, '2024-03-02T00:00:00.000Z', 'der 29.02. zählt mit');
  assert.equal(a.remainingDays, 2);
  // Im Nicht-Schaltjahr endet derselbe Zyklus einen Tag früher.
  const b = zyklusInfo({ cycleStart: '2023-02-01' }, t('2023-02-28T00:00:00Z'));
  assert.equal(b.nextReset, '2023-03-03T00:00:00.000Z');
  assert.equal(b.remainingDays, 3);
});

test('zyklusInfo: Start am 29.02. eines Schaltjahres', () => {
  const a = zyklusInfo({ cycleStart: '2024-02-29' }, t('2024-03-29T00:00:00Z'));
  assert.equal(a.lastReset, '2024-02-29T00:00:00.000Z');
  assert.equal(a.nextReset, '2024-03-30T00:00:00.000Z');
  assert.equal(a.remainingDays, 1);
  const b = zyklusInfo({ cycleStart: '2024-02-29' }, t('2024-03-30T00:00:00Z'));
  assert.equal(b.lastReset, '2024-03-30T00:00:00.000Z', 'am Reset-Tag beginnt der neue Zyklus');
  assert.equal(b.nextReset, '2024-04-29T00:00:00.000Z');
  assert.equal(b.remainingDays, 30);
});

test('zyklusInfo: Reset nach genau 30 Tagen, eine Millisekunde vorher noch nicht', () => {
  const start = '2026-01-15';
  const vorher = zyklusInfo({ cycleStart: start }, t('2026-02-13T23:59:59.999Z'));
  assert.equal(vorher.lastReset, '2026-01-15T00:00:00.000Z');
  assert.equal(vorher.remainingDays, 1);
  const genau = zyklusInfo({ cycleStart: start }, t('2026-02-14T00:00:00Z'));
  assert.equal(genau.lastReset, '2026-02-14T00:00:00.000Z');
  assert.equal(genau.nextReset, '2026-03-16T00:00:00.000Z');
  assert.equal(genau.remainingDays, 30, 'nach dem Reset stehen wieder volle 30 Tage');
});

test('zyklusInfo: rollierender Zyklus über mehrere Perioden', () => {
  const a = zyklusInfo({ cycleStart: '2026-01-01' }, t('2026-04-15T00:00:00Z'));
  assert.equal(a.lastReset, '2026-04-01T00:00:00.000Z', 'drei volle Perioden sind vergangen');
  assert.equal(a.nextReset, '2026-05-01T00:00:00.000Z');
  assert.equal(a.remainingDays, 16);
  // Über ein ganzes Jahr hinweg bleibt die Rechnung stabil.
  const b = zyklusInfo({ cycleStart: '2025-01-01' }, t('2026-01-01T00:00:00Z'));
  assert.equal(b.lastReset, '2025-12-27T00:00:00.000Z');
  assert.equal(b.nextReset, '2026-01-26T00:00:00.000Z');
  assert.equal(b.remainingDays, 25);
  // Jeder Reset liegt genau 30 Tage nach dem vorigen.
  assert.equal(t(b.nextReset) - t(b.lastReset), 30 * TAG);
});

test('zyklusInfo: liegt der Start in der Zukunft, bleibt der erste Zyklus stehen', () => {
  const a = zyklusInfo({ cycleStart: '2026-06-01' }, t('2026-05-20T00:00:00Z'));
  assert.equal(a.lastReset, '2026-06-01T00:00:00.000Z');
  assert.equal(a.nextReset, '2026-07-01T00:00:00.000Z');
  assert.equal(a.remainingDays, 42, 'nie negativ, hier die Tage bis zum ersten Reset');
});

test('zyklusInfo: nimmt Zeitstempel, Date und Funktion als Jetzt', () => {
  const ms = t('2026-01-11T00:00:00Z');
  const a = zyklusInfo({ cycleStart: '2026-01-01' }, ms);
  const b = zyklusInfo({ cycleStart: '2026-01-01' }, new Date(ms));
  const c = zyklusInfo({ cycleStart: '2026-01-01' }, () => ms);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(a.remainingDays, 20);
  // Ohne brauchbares Jetzt fällt die Rechnung auf die aktuelle Uhr zurück.
  const echteNow = Date.now;
  Date.now = () => ms;
  try {
    assert.deepEqual(zyklusInfo({ cycleStart: '2026-01-01' }, NaN), a);
    assert.deepEqual(zyklusInfo({ cycleStart: '2026-01-01' }), a);
  } finally { Date.now = echteNow; }
});

// ---------- computeBlocks: Sperrlogik mit manipuliertem Datum ----------

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zyklus-test-'));
const echteNow = Date.now;
// usage.ts merkt sich die gelesene Datei über Größe und Änderungszeit. Damit sich zwei Ordner nicht
// denselben Eintrag teilen, bekommt jeder Ordner Zeilen unterschiedlicher Länge (eigener Modellname).
function ordner(name, envName, key) {
  const d = path.join(tmp, name);
  fs.mkdirSync(path.join(d, 'webui_usage'), { recursive: true });
  fs.writeFileSync(path.join(d, '.env'), envName + '=' + key + '\n', 'utf8');
  return d;
}
function zeilen(d, rows) {
  fs.writeFileSync(path.join(d, 'webui_usage', 'usage.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
}
// Führt fn mit festgehaltener Uhr aus, damit computeBlocks und usageView dasselbe "jetzt" sehen.
function mitDatum(iso, fn) {
  const fest = t(iso);
  Date.now = () => fest;
  try { return fn(); } finally { Date.now = echteNow; }
}
const zeile = (kh, iso, cost, model, extra = {}) => ({ t: iso, ok: true, group: 'rolle-a', model, kh, pt: 100, ct: 100, cost, ...extra });

test('computeBlocks: monatliches Guthaben zählt nur den Verbrauch seit dem letzten Reset', () => {
  const key = 'sk-or-v1-zyklus-monatlich-1';
  const kh = hashOf(key);
  const d = ordner('monatlich', 'OPENROUTER_API_KEY', key);
  const meta = { accounts: { OPENROUTER_API_KEY: { billing: 'guthaben-monatlich', credit: { amount: 10, currency: 'USD', expires: '', cycleStart: '2026-01-01' } } } };
  // 6 Dollar im Dezember (vor dem Zyklus), 5 Dollar im Januar (im Zyklus)
  zeilen(d, [zeile(kh, '2025-12-20T10:00:00.000Z', 6, 'modell-monatlich-a'), zeile(kh, '2026-01-05T10:00:00.000Z', 5, 'modell-monatlich-a')]);

  const januar = mitDatum('2026-01-10T12:00:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(januar.length, 0, 'nur 5 der 10 Dollar sind im laufenden Zyklus verbraucht');

  // Am 31.01. beginnt der zweite Zyklus: der Verbrauch steht wieder bei 0.
  const reset = mitDatum('2026-01-31T00:00:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(reset.length, 0, 'nach dem Reset ist das Guthaben wieder voll');

  // Neuer Verbrauch im zweiten Zyklus füllt das Guthaben auf.
  zeilen(d, [zeile(kh, '2025-12-20T10:00:00.000Z', 6, 'modell-monatlich-a'), zeile(kh, '2026-01-05T10:00:00.000Z', 5, 'modell-monatlich-a'), zeile(kh, '2026-02-02T10:00:00.000Z', 10, 'modell-monatlich-a')]);
  const februar = mitDatum('2026-02-10T12:00:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(februar.length, 1, 'im zweiten Zyklus sind 10 Dollar verbraucht');
  assert.equal(februar[0].env, 'OPENROUTER_API_KEY');
  assert.equal(februar[0].kh, kh);
  assert.equal(februar[0].reason, 'Guthaben laut Schätzung aufgebraucht');
  assert.equal(februar[0].until, undefined, 'ein Guthaben hat kein Ablaufdatum');

  // Dritter Zyklus ab dem 02.03.: die Sperre fällt wieder weg.
  const maerz = mitDatum('2026-03-05T12:00:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(maerz.length, 0, 'der rollierende Zyklus hebt die Sperre nach 30 Tagen auf');
});

test('computeBlocks: monatliches Guthaben greift nur bei Dollar und positivem Betrag', () => {
  const key = 'sk-or-v1-zyklus-monatlich-2';
  const kh = hashOf(key);
  const d = ordner('monatlich-grenzen', 'OPENROUTER_API_KEY', key);
  zeilen(d, [zeile(kh, '2026-01-05T10:00:00.000Z', 50, 'modell-monatlich-bb')]);
  const bauen = (credit) => ({ accounts: { OPENROUTER_API_KEY: { billing: 'guthaben-monatlich', credit } } });
  const lauf = (credit) => mitDatum('2026-01-10T12:00:00Z', () => computeBlocks(d, bauen(credit), usageView(d, {})));
  assert.equal(lauf({ amount: 10, currency: 'EUR', expires: '', cycleStart: '2026-01-01' }).length, 0, 'fremde Währung wird nicht gesperrt');
  assert.equal(lauf({ amount: 0, currency: 'USD', expires: '', cycleStart: '2026-01-01' }).length, 0, 'ohne Betrag keine Sperre');
  assert.equal(lauf({ amount: 10, currency: 'USD', expires: '', cycleStart: '2026-01-01' }).length, 1, '10 von 10 Dollar verbraucht');
  // Ohne gültiges Startdatum bleibt es beim festen Guthaben (Verbrauch seit dem Eintragen).
  const ohneStart = mitDatum('2026-01-10T12:00:00Z', () => computeBlocks(d, bauen({ amount: 10, currency: 'USD', expires: '' }), usageView(d, { OPENROUTER_API_KEY: { since: '2026-01-01T00:00:00.000Z' } })));
  assert.equal(ohneStart.length, 1, 'Rückfall auf den festen Verbrauch seit since');
});

test('computeBlocks: festes Guthaben sperrt ab dem Verbrauch seit dem Eintragen', () => {
  const key = 'sk-openai-zyklus-fest-3';
  const kh = hashOf(key);
  const d = ordner('fest', 'OPENAI_API_KEY', key);
  zeilen(d, [zeile(kh, '2025-12-01T10:00:00.000Z', 3, 'modell-fest-ccc'), zeile(kh, '2026-01-05T10:00:00.000Z', 4, 'modell-fest-ccc'), zeile(kh, '2026-01-06T10:00:00.000Z', 7, 'modell-fest-ccc')]);
  const credits = { OPENAI_API_KEY: { since: '2026-01-01T00:00:00.000Z' } };
  const bauen = (amount) => ({ accounts: { OPENAI_API_KEY: { billing: 'guthaben', credit: { amount, currency: 'USD', expires: '', since: '2026-01-01T00:00:00.000Z' } } } });
  const lauf = (amount) => mitDatum('2026-01-10T12:00:00Z', () => computeBlocks(d, bauen(amount), usageView(d, credits)));
  assert.equal(lauf(20).length, 0, '11 von 20 Dollar reichen nicht');
  const knapp = lauf(11);
  assert.equal(knapp.length, 1, '11 von 11 Dollar sind aufgebraucht');
  assert.equal(knapp[0].reason, 'Guthaben laut Schätzung aufgebraucht');
  assert.equal(lauf(10).length, 1, 'die 3 Dollar aus dem Dezember zählen nicht mit');
});

test('computeBlocks: Tagesfenster beginnt um Mitternacht UTC, auch über den Monatswechsel', () => {
  const key = 'gsk-zyklus-tag-4';
  const kh = hashOf(key);
  const d = ordner('tag', 'GROQ_API_KEY', key);
  zeilen(d, [
    zeile(kh, '2026-02-28T23:00:00.000Z', 100, 'modell-tag-dddd'),
    zeile(kh, '2026-03-01T01:00:00.000Z', 6, 'modell-tag-dddd'),
  ]);
  const meta = { accounts: { GROQ_API_KEY: { limits: [{ measure: 'cost', period: 'day', value: 5, block: true, scope: 'konto' }] } } };
  const februar = mitDatum('2026-02-28T23:30:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(februar.length, 1, 'am 28.02. zählt der Verbrauch des Tages');
  assert.equal(februar[0].until, '2026-03-01T00:00:00.000Z', 'das Tagesfenster endet um Mitternacht UTC');
  assert.equal(februar[0].reason, 'Limit erreicht: 5 Dollar pro Tag');
  const maerz = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(maerz.length, 1, 'am 01.03. zählt nur der neue Tag');
  assert.equal(maerz[0].until, '2026-03-02T00:00:00.000Z');
  // Ohne den Verbrauch des neuen Tages bleibt es ruhig.
  const ruhig = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, { accounts: { GROQ_API_KEY: { limits: [{ measure: 'cost', period: 'day', value: 50, block: true, scope: 'konto' }] } } }, usageView(d, {})));
  assert.equal(ruhig.length, 0, '6 Dollar liegen unter der Grenze von 50');
});

test('computeBlocks: Monatsfenster setzt am Monatsersten zurück', () => {
  const key = 'gsk-zyklus-monat-5';
  const kh = hashOf(key);
  const d = ordner('monat', 'GROQ_API_KEY', key);
  zeilen(d, [
    zeile(kh, '2026-02-28T23:00:00.000Z', 100, 'modell-monat-eeeee'),
    zeile(kh, '2026-03-01T01:00:00.000Z', 6, 'modell-monat-eeeee'),
  ]);
  const meta = { accounts: { GROQ_API_KEY: { limits: [{ measure: 'cost', period: 'month', value: 50, block: true, scope: 'konto' }] } } };
  const februar = mitDatum('2026-02-28T23:30:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(februar.length, 1, 'im Februar sind 100 Dollar verbraucht');
  assert.equal(februar[0].until, '2026-03-01T00:00:00.000Z');
  assert.equal(februar[0].reason, 'Limit erreicht: 50 Dollar pro Monat');
  const maerz = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, meta, usageView(d, {})));
  assert.equal(maerz.length, 0, 'der Februar-Verbrauch zählt im März nicht mehr');
});

test('computeBlocks: Limit je Modell und je Messgröße', () => {
  const key = 'gsk-zyklus-modell-6';
  const kh = hashOf(key);
  const d = ordner('modell', 'GROQ_API_KEY', key);
  zeilen(d, [
    zeile(kh, '2026-03-01T01:00:00.000Z', 6, 'llama-3.1-70b', { pt: 600, ct: 500 }),
    zeile(kh, '2026-03-01T02:00:00.000Z', 1, 'mixtral-8x7b', { pt: 10, ct: 10 }),
  ]);
  const bauen = (limit) => ({ accounts: { GROQ_API_KEY: { limits: [limit] } } });
  const lauf = (limit) => mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, bauen(limit), usageView(d, {})));
  const modell = lauf({ measure: 'cost', period: 'month', value: 5, block: true, scope: 'model', model: 'llama-3.1-70b' });
  assert.equal(modell.length, 1, 'nur das teure Modell wird gesperrt');
  assert.equal(modell[0].model, 'llama-3.1-70b');
  assert.equal(lauf({ measure: 'cost', period: 'month', value: 5, block: true, scope: 'model', model: 'mixtral-8x7b' }).length, 0, 'das günstige Modell bleibt frei');
  const tokens = lauf({ measure: 'tok', period: 'day', value: 1000, block: true, scope: 'konto' });
  assert.equal(tokens.length, 1, '1100 Tokens überschreiten 1000');
  assert.equal(tokens[0].reason, 'Limit erreicht: 1000 Tokens pro Tag');
  assert.equal(lauf({ measure: 'req', period: 'day', value: 5, block: true, scope: 'konto' }).length, 0, 'zwei Anfragen liegen unter fünf');
  assert.equal(lauf({ measure: 'req', period: 'day', value: 2, block: true, scope: 'konto' }).length, 1, 'zwei Anfragen erreichen die Grenze');
  // Ausdrücklich abgeschaltete Sperre und reine Kostenlimits ohne block:false
  assert.equal(lauf({ measure: 'cost', period: 'day', value: 1, block: false, scope: 'konto' }).length, 0, 'block:false sperrt nicht');
  assert.equal(lauf({ measure: 'cost', period: 'day', value: 1, scope: 'konto' }).length, 1, 'Kostenlimits sperren ohne eigenes block-Feld');
  assert.equal(lauf({ measure: 'tok', period: 'day', value: 1, scope: 'konto' }).length, 0, 'Tokenlimits sperren nur mit block:true');
});

test('computeBlocks: Konten ohne Schlüssel oder ohne Verbrauch werden übergangen', () => {
  const key = 'gsk-zyklus-leer-7';
  const kh = hashOf(key);
  const d = ordner('leer', 'GROQ_API_KEY', key);
  zeilen(d, [zeile(kh, '2026-03-01T01:00:00.000Z', 100, 'modell-leer-ffffff')]);
  const limit = { measure: 'cost', period: 'day', value: 5, block: true, scope: 'konto' };
  const ohneSchluessel = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, { accounts: { FEHLT_API_KEY: { limits: [limit] } } }, usageView(d, {})));
  assert.equal(ohneSchluessel.length, 0, 'ohne Eintrag in der .env gibt es keinen Schlüssel und keine Sperre');
  const ohneVerbrauch = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, { accounts: { ANDERER_API_KEY: { limits: [limit] } } }, usageView(d, {})));
  assert.equal(ohneVerbrauch.length, 0, 'ein Konto ohne Zeilen im Protokoll wird übergangen');
  const ohneMeta = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, {}, usageView(d, {})));
  assert.equal(ohneMeta.length, 0, 'ohne Konten in den Einstellungen wird nichts gesperrt');
});

test('computeBlocks: gleitende Fenster setzen ein kurzes Ablaufdatum', () => {
  const key = 'gsk-zyklus-gleitend-8';
  const kh = hashOf(key);
  const d = ordner('gleitend', 'GROQ_API_KEY', key);
  zeilen(d, [zeile(kh, '2026-03-01T09:59:30.000Z', 6, 'modell-gleitend-ggggggg')]);
  const bauen = (period) => ({ accounts: { GROQ_API_KEY: { limits: [{ measure: 'cost', period, value: 5, block: true, scope: 'konto' }] } } });
  const stunde = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, bauen('hour'), usageView(d, {})));
  assert.equal(stunde.length, 1, 'der Aufruf liegt in der letzten Stunde');
  assert.equal(stunde[0].until, new Date(t('2026-03-01T10:00:00Z') + 3_900_000).toISOString());
  const minute = mitDatum('2026-03-01T10:00:00Z', () => computeBlocks(d, bauen('min'), usageView(d, {})));
  assert.equal(minute.length, 1, 'der Aufruf liegt 30 Sekunden zurück, also in der letzten Minute');
  assert.equal(minute[0].until, new Date(t('2026-03-01T10:00:00Z') + 90_000).toISOString());
  const minuteSpaeter = mitDatum('2026-03-01T10:01:00Z', () => computeBlocks(d, bauen('min'), usageView(d, {})));
  assert.equal(minuteSpaeter.length, 0, 'nach 90 Sekunden ist das Minutenfenster leer');
  const spaeter = mitDatum('2026-03-01T11:00:00Z', () => computeBlocks(d, bauen('hour'), usageView(d, {})));
  assert.equal(spaeter.length, 0, 'nach einer Stunde ist das Fenster leer');
});

test.after(() => { Date.now = echteNow; fs.rmSync(tmp, { recursive: true, force: true }); });
