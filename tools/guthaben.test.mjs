// Prüft den Guthaben-Dienst und seinen Zwischenspeicher: node tools/guthaben.test.mjs
import assert from 'node:assert/strict';
import { fetchBalance, clearCache, cacheGroesse, unterstuetzt, CACHE_TTL_MS } from '../server/guthaben.ts';
import { hashOf } from '../server/usage.ts';

const KEY = 'sk-or-v1-geheim-1234567890';
const HASH = hashOf(KEY);

// Zähler hinter dem eingeschleusten fetch: belegt, wie oft wirklich das Netz bemüht wird.
let aufrufe = 0;
let letzteUrl = '';
let erwartet = KEY;
let antwort = () => new Response(JSON.stringify({ data: { limit: 20, limit_remaining: 12.5, usage: 7.5 } }), { status: 200, headers: { 'content-type': 'application/json' } });
const zaehlFetch = async (url, init) => {
  aufrufe++; letzteUrl = String(url);
  assert.equal(init?.headers?.authorization, 'Bearer ' + erwartet, 'der Schlüssel geht als Bearer-Kopfzeile hinaus');
  return antwort();
};

// Protokollausgaben mitschreiben, damit belegt ist, dass der Schlüssel nirgends auftaucht.
const ausgaben = [];
const altLog = console.log, altErr = console.error, altWarn = console.warn;
console.log = (...a) => ausgaben.push(a.join(' '));
console.error = (...a) => ausgaben.push(a.join(' '));
console.warn = (...a) => ausgaben.push(a.join(' '));

let uhr = 1_000_000;
const now = () => uhr;

try {
  // 1. OpenRouter liefert Restguthaben, Währung und Zeitpunkt
  clearCache();
  const a = await fetchBalance('openrouter', '', KEY, { fetch: zaehlFetch, now });
  assert.equal(a.remaining, 12.5);
  assert.equal(a.currency, 'USD');
  assert.equal(a.at, new Date(uhr).toISOString());
  assert.equal(aufrufe, 1);
  assert.match(letzteUrl, /^https:\/\/openrouter\.ai\/api\/v1\/auth\/key$/);

  // 2. Innerhalb von 300 Sekunden kein neuer Abruf
  uhr += 299_000;
  const b = await fetchBalance('openrouter', '', KEY, { fetch: zaehlFetch, now });
  assert.equal(b.remaining, 12.5);
  assert.equal(aufrufe, 1, 'aus dem Zwischenspeicher, kein zweiter HTTP-Abruf');
  assert.equal(CACHE_TTL_MS, 300_000);

  // 3. Nach Ablauf der Gültigkeit wird wieder abgerufen
  uhr += 2_000;
  antwort = () => new Response(JSON.stringify({ data: { limit: 20, limit_remaining: 3, usage: 17 } }), { status: 200 });
  const c = await fetchBalance('openrouter', '', KEY, { fetch: zaehlFetch, now });
  assert.equal(c.remaining, 3);
  assert.equal(aufrufe, 2, 'nach 301 Sekunden wird neu abgerufen');

  // 4. Ein anderer Schlüssel hat einen eigenen Eintrag
  const KEY2 = 'sk-or-v1-zweiter-0987654321';
  erwartet = KEY2;
  await fetchBalance('openrouter', '', KEY2, { fetch: zaehlFetch, now });
  assert.equal(aufrufe, 3);
  assert.equal(cacheGroesse(), 2);

  // 5. OpenAI rechnet aus gewährt und verbraucht, wenn total_available fehlt
  clearCache();
  erwartet = KEY;
  antwort = () => new Response(JSON.stringify({ total_granted: 18, total_used: 4.25 }), { status: 200 });
  const d = await fetchBalance('openai', '', KEY, { fetch: zaehlFetch, now });
  assert.equal(d.remaining, 13.75);
  assert.equal(d.currency, 'USD');
  assert.match(letzteUrl, /\/v1\/dashboard\/billing\/credit_grants$/);
  antwort = () => new Response(JSON.stringify({ total_available: 9.5 }), { status: 200 });
  clearCache();
  const e = await fetchBalance('openai', '', KEY, { fetch: zaehlFetch, now });
  assert.equal(e.remaining, 9.5);

  // 6. Nicht unterstützte Anbieter liefern null, ohne das Netz zu berühren
  const vorher = aufrufe;
  assert.equal(await fetchBalance('anthropic', '', KEY, { fetch: zaehlFetch, now }), null);
  assert.equal(await fetchBalance('azure', 'https://x.openai.azure.com', KEY, { fetch: zaehlFetch, now }), null);
  assert.equal(await fetchBalance('irgendwas', '', KEY, { fetch: zaehlFetch, now }), null);
  assert.equal(aufrufe, vorher, 'für Anthropic und Azure gibt es keinen Abruf');
  assert.equal(unterstuetzt('OpenRouter'), true);
  assert.equal(unterstuetzt('anthropic'), false);

  // 7. Fehlertext trägt nur den hashOf, nie den Schlüssel
  clearCache();
  antwort = () => new Response('nope', { status: 401 });
  let gefangen = null;
  try { await fetchBalance('openrouter', '', KEY, { fetch: zaehlFetch, now }); } catch (err) { gefangen = err; }
  assert.ok(gefangen instanceof Error, 'ein abgelehnter Schlüssel wirft');
  assert.match(gefangen.message, /HTTP 401/);
  assert.ok(gefangen.message.includes(HASH), 'der Fehlertext nennt den hashOf');
  assert.ok(!gefangen.message.includes(KEY), 'der Fehlertext enthält den Schlüssel nicht');
  assert.equal(cacheGroesse(), 0, 'ein abgelehnter Abruf legt keinen Eintrag im Zwischenspeicher an');

  // 7b. Rate-Limit (HTTP 429) wird als Fehler gemeldet, ohne den Schlüssel zu verraten
  clearCache();
  antwort = () => new Response('rate limited', { status: 429, headers: { 'retry-after': '30' } });
  let limit = null;
  try { await fetchBalance('openrouter', '', KEY, { fetch: zaehlFetch, now }); } catch (err) { limit = err; }
  assert.ok(limit instanceof Error, 'ein Rate-Limit wirft');
  assert.match(limit.message, /HTTP 429/);
  assert.ok(limit.message.includes(HASH), 'auch beim Rate-Limit steht der hashOf im Text');
  assert.ok(!limit.message.includes(KEY), 'auch beim Rate-Limit bleibt der Schlüssel draußen');
  assert.equal(cacheGroesse(), 0, 'ein Rate-Limit wird nicht zwischengespeichert');
  // Nach dem Rate-Limit gelingt der nächste Abruf wieder, sobald der Anbieter antwortet
  antwort = () => new Response(JSON.stringify({ data: { limit: 20, limit_remaining: 11 } }), { status: 200 });
  const nachLimit = await fetchBalance('openrouter', '', KEY, { fetch: zaehlFetch, now });
  assert.equal(nachLimit.remaining, 11, 'nach dem Rate-Limit wird erneut abgerufen');
  assert.equal(cacheGroesse(), 1);

  // 8. Auch ein Netzfehler mit Schlüssel im Text wird entschärft
  clearCache();
  const kaputt = async (url) => { throw new Error('connect ECONNREFUSED ' + url + ' key=' + KEY); };
  let netzfehler = null;
  try { await fetchBalance('openai', '', KEY, { fetch: kaputt, now }); } catch (err) { netzfehler = err; }
  assert.ok(netzfehler instanceof Error);
  assert.ok(!netzfehler.message.includes(KEY), 'der Schlüssel wird im Fehlertext ersetzt');
  assert.ok(netzfehler.message.includes(HASH));
  assert.match(netzfehler.message, /Abruf fehlgeschlagen/);
  assert.equal(cacheGroesse(), 0, 'ein Netzfehler legt keinen Eintrag im Zwischenspeicher an');

  // 9. Ohne Schlüssel kein Abruf
  await assert.rejects(() => fetchBalance('openrouter', '', '', { fetch: zaehlFetch, now }), /Kein Schlüssel/);

  // 10. Keine Ausgabe enthält den Schlüssel
  assert.ok(!ausgaben.join('\n').includes(KEY), 'kein Protokoll enthält den Schlüssel');
} finally {
  console.log = altLog; console.error = altErr; console.warn = altWarn;
  clearCache();
}

console.log('guthaben.test.mjs: alles in Ordnung');
