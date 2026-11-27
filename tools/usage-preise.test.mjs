// Prueft die lokale Kostenschaetzung mit eigenen Preisen: node tools/usage-preise.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { usageView, computeBlocks, hashOf } from '../server/usage.ts';
import { preisVon, setPreis } from '../server/litellm.ts';

const KEY = 'sk-or-v1-preis-test-1234567890';
const HASH = hashOf(KEY);
const MODELL = 'openrouter/anthropic/claude-3.5-sonnet';
const ANDERES = 'openrouter/meta/llama-3.1-8b';
const PREIS = { pin: 3, pout: 15 };

const dir = path.join('.runtime', 'usage-preise-' + process.pid);
const datei = path.join(dir, 'webui_usage', 'usage.jsonl');
const t = (sek) => new Date(Date.now() - sek * 1000).toISOString();
const zeilen = [
  { t: t(30), ok: true, group: 'rolle-umsetzer', model: MODELL, kh: HASH, pt: 1000, ct: 500, cost: 0.0123 },
  { t: t(20), ok: true, group: 'rolle-umsetzer', model: MODELL, kh: HASH, pt: 2000, ct: 1000, cost: 0.0246 },
  { t: t(10), ok: true, group: 'rolle-planer', model: ANDERES, kh: HASH, pt: 1000, ct: 1000, cost: 0.0005 },
];
fs.mkdirSync(path.dirname(datei), { recursive: true });
fs.writeFileSync(path.join(dir, '.env'), 'OPENROUTER_API_KEY=' + KEY + '\n', 'utf8');
fs.writeFileSync(datei, zeilen.map((z) => JSON.stringify(z)).join('\n') + '\n', 'utf8');

const nah = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-9, (text || '') + ': ' + a + ' sollte ' + b + ' sein');

try {
  // 1. Ohne eigenen Preis bleibt die Angabe aus usage.jsonl massgeblich
  const ohne = usageView(dir, {});
  const m0 = ohne.accounts.OPENROUTER_API_KEY.models[MODELL];
  nah(m0.month.cost, 0.0369, 'ohne Override gilt r.cost');
  nah(ohne.accounts.OPENROUTER_API_KEY.models[ANDERES].month.cost, 0.0005);
  assert.equal(m0.month.req, 2);
  assert.equal(m0.month.tok, 4500);

  // 2. Mit eigenem Preis rechnet die App aus pt/ct: 1000*3/1e6 + 500*15/1e6 = 0.0105, zusammen 0.0315
  const mit = usageView(dir, {}, { OPENROUTER_API_KEY: { [MODELL]: PREIS } });
  const m1 = mit.accounts.OPENROUTER_API_KEY.models[MODELL];
  nah(m1.month.cost, 0.0315, 'Monat mit Override');
  nah(m1.day.cost, 0.0315, 'Tag mit Override');
  nah(m1.hour.cost, 0.0315, 'Stunde mit Override');
  nah(m1.min.cost, 0.0315, 'Minute mit Override');
  assert.equal(m1.month.tok, m0.month.tok, 'die Tokens bleiben gleich');
  assert.equal(m1.month.req, m0.month.req);
  // Modelle ohne eigenen Preis bleiben bitgleich
  nah(mit.accounts.OPENROUTER_API_KEY.models[ANDERES].month.cost, 0.0005, 'anderes Modell ohne Override');
  // Ein Override fuer ein anderes Konto wirkt nicht
  const fremd = usageView(dir, {}, { GROQ_API_KEY: { [MODELL]: PREIS } });
  nah(fremd.accounts.OPENROUTER_API_KEY.models[MODELL].month.cost, 0.0369, 'Override eines anderen Kontos zaehlt nicht');

  // 3. spentSince (Guthaben-Verbrauch) rechnet ebenfalls mit dem eigenen Preis
  const since = new Date(Date.now() - 3600 * 1000).toISOString();
  const credits = { OPENROUTER_API_KEY: { since } };
  nah(usageView(dir, credits).accounts.OPENROUTER_API_KEY.spentSince, 0.0374, 'spentSince ohne Override');
  nah(usageView(dir, credits, { OPENROUTER_API_KEY: { [MODELL]: PREIS } }).accounts.OPENROUTER_API_KEY.spentSince, 0.032, 'spentSince mit Override');

  // 4. Die Sperrlogik nutzt denselben Verbrauch: 0.0315 liegt unter 0.035, ohne eigenen Preis 0.0374 darueber
  const konto = (preise) => ({ accounts: { OPENROUTER_API_KEY: { billing: 'guthaben', credit: { amount: 0.035, currency: 'USD', expires: '', since }, ...(preise ? { preise } : {}) } } });
  const mitPreis = computeBlocks(dir, konto({ [MODELL]: PREIS }), usageView(dir, credits, { OPENROUTER_API_KEY: { [MODELL]: PREIS } }));
  assert.equal(mitPreis.length, 0, 'mit eigenem Preis ist das Guthaben noch nicht aufgebraucht');
  const ohnePreis = computeBlocks(dir, konto(null), usageView(dir, credits));
  assert.equal(ohnePreis.length, 1, 'ohne eigenen Preis greift die Schaetzung aus usage.jsonl');
  assert.equal(ohnePreis[0].env, 'OPENROUTER_API_KEY');

  // 5. Der Preis eines Modells wird als Override gespeichert und wieder gefunden
  const meta = {};
  const e = setPreis(meta, 'OPENROUTER_API_KEY', MODELL, 3, 15);
  assert.equal(e.pin, 3);
  assert.equal(e.pout, 15);
  assert.equal(preisVon(meta, 'OPENROUTER_API_KEY', MODELL).pin, 3);
  assert.equal(preisVon(meta, 'OPENROUTER_API_KEY', MODELL).pout, 15);
  assert.equal(preisVon(meta, 'OPENROUTER_API_KEY', ANDERES), null, 'ohne Eintrag kein Preis');
  assert.equal(preisVon(meta, 'GROQ_API_KEY', MODELL), null, 'je Konto getrennt');

  // 6. main.ts reicht die gespeicherten Preise an die Kostenschaetzung weiter,
  //    damit die Dollar-Betraege nach dem Speichern sofort neu rechnen.
  const mainQuelle = fs.readFileSync(new URL('../server/main.ts', import.meta.url), 'utf8');
  assert.match(mainQuelle, /const preiseOf = \(meta: ll\.Meta\)/, 'preiseOf liest die Preise aus llMeta');
  assert.match(mainQuelle, /usage\.usageView\(llDir\(\), creditsOf\(meta\), preiseOf\(meta\)\)/, 'llView rechnet mit eigenen Preisen');
  assert.match(mainQuelle, /usage\.usageView\(llDir\(\), credits, preiseOf\(meta\)\)/, 'die Sperrlogik rechnet mit eigenen Preisen');
} finally {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
}

console.log('usage-preise.test.mjs: alles in Ordnung');
