import { hashOf } from './usage.ts';

// Restguthaben je Anbieter über die offiziellen Abrechnungs-Endpunkte. Nicht jeder Anbieter hat einen öffentlichen Endpunkt;
// dann kommt null zurück und die Oberfläche rechnet mit den lokalen Zählern weiter (siehe server/usage.ts).
// Der Schlüssel selbst verlässt diese Datei nie: Fehlertexte und Protokolle tragen nur seinen hashOf.
export type Guthaben = { remaining: number | null; currency: string; at: string };
export type FetchLike = (url: string, init?: any) => Promise<any>;
export type GuthabenOptionen = { fetch?: FetchLike; ttlMs?: number; now?: () => number };

export const CACHE_TTL_MS = 300_000;

// Anbieter mit öffentlichem Endpunkt. Anthropic und Azure (ohne eigenen Management-Schlüssel) haben keinen.
export const UNTERSTUETZT = ['openrouter', 'openai'];
const BASES: Record<string, string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
};

type Eintrag = { wert: Guthaben; bis: number };
const cache = new Map<string, Eintrag>();

export function clearCache() { cache.clear(); }
export function cacheGroesse() { return cache.size; }
export function unterstuetzt(provider: string) { return UNTERSTUETZT.includes(String(provider || '').toLowerCase()); }

// Ein Eintrag je Anbieter, Adresse und Schlüssel. Der Schlüssel geht nur als hashOf in den Schlüssel des Zwischenspeichers ein.
const cacheKey = (provider: string, apiBase: string, key: string) => provider + '|' + (apiBase || '') + '|' + hashOf(key);

const redact = (text: string, key: string) => (key ? text.split(key).join(hashOf(key)) : text);

function fehler(status: number, key: string, zusatz = '') {
  return new Error('HTTP ' + status + (zusatz ? ' ' + zusatz : '') + ' (Schlüssel ' + hashOf(key) + ')');
}

async function ruf(f: FetchLike, url: string, key: string) {
  try {
    return await f(url, { headers: { authorization: 'Bearer ' + key, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  } catch (e: any) {
    const text = redact(String(e?.message ?? e), key);
    throw new Error('Abruf fehlgeschlagen: ' + text + ' (Schlüssel ' + hashOf(key) + ')');
  }
}

// OpenRouter: Auskunft zum eigenen Schlüssel, kostet keine Anfrage. limit_remaining ist das Restguthaben in Dollar.
async function holeOpenRouter(base: string, key: string, f: FetchLike): Promise<{ remaining: number | null; currency: string }> {
  const r = await ruf(f, base + '/auth/key', key);
  if (!r.ok) throw fehler(r.status, key, r.status === 401 ? '(Schlüssel abgelehnt)' : '');
  const j: any = (await r.json())?.data || {};
  let rest: number | null = null;
  if (typeof j.limit_remaining === 'number') rest = j.limit_remaining;
  else if (typeof j.limit === 'number' && typeof j.usage === 'number') rest = j.limit - j.usage;
  return { remaining: rest, currency: 'USD' };
}

// OpenAI: Guthaben der Abrechnung. total_available ist der freie Rest, sonst aus gewährt und verbraucht gerechnet.
async function holeOpenAI(base: string, key: string, f: FetchLike): Promise<{ remaining: number | null; currency: string }> {
  const r = await ruf(f, base + '/dashboard/billing/credit_grants', key);
  if (!r.ok) throw fehler(r.status, key, r.status === 401 ? '(Schlüssel abgelehnt)' : r.status === 404 ? '(Abrechnung für diesen Schlüssel nicht freigegeben)' : '');
  const j: any = await r.json();
  let rest: number | null = null;
  if (typeof j?.total_available === 'number') rest = j.total_available;
  else if (typeof j?.total_granted === 'number' && typeof j?.total_used === 'number') rest = j.total_granted - j.total_used;
  return { remaining: rest, currency: 'USD' };
}

// Lokale Schätzung, wenn der Anbieter keinen Abruf erlaubt oder der Abruf scheitert: Startbetrag des Guthabens
// abzüglich der seit dem Start gezählten Kosten (spentSince aus usage.usageView). Nie negativ, nie ein Fehler.
export function schaetzung(credit: { amount?: number; currency?: string; since?: string } | null | undefined, spentSince: number | null | undefined): Guthaben | null {
  const betrag = Number(credit?.amount);
  if (!credit || !(betrag >= 0)) return null;
  const rest = Math.max(0, betrag - (Number(spentSince) || 0));
  return { remaining: Math.round(rest * 1e6) / 1e6, currency: credit.currency || 'USD', at: credit.since || '' };
}

// Einheitlicher Einstieg. Innerhalb der Gültigkeit (Vorgabe 300 Sekunden) kommt der Wert aus dem Zwischenspeicher,
// dann läuft kein neuer HTTP-Abruf. Nicht unterstützte Anbieter liefern null, ohne das Netz zu berühren.
export async function fetchBalance(provider: string, apiBase: string, key: string, opt: GuthabenOptionen = {}): Promise<Guthaben | null> {
  const p = String(provider || '').toLowerCase();
  if (!UNTERSTUETZT.includes(p)) return null;
  if (!key) throw new Error('Kein Schlüssel übergeben (' + p + ')');
  const now = opt.now ?? Date.now;
  const ttl = opt.ttlMs ?? CACHE_TTL_MS;
  const k = cacheKey(p, apiBase, key);
  const hit = cache.get(k);
  if (hit && now() < hit.bis) return { ...hit.wert };
  const f = opt.fetch ?? (fetch as FetchLike);
  const base = (apiBase || BASES[p]).replace(/\/+$/, '');
  const teil = p === 'openrouter' ? await holeOpenRouter(base, key, f) : await holeOpenAI(base, key, f);
  const wert: Guthaben = { remaining: teil.remaining, currency: teil.currency, at: new Date(now()).toISOString() };
  cache.set(k, { wert, bis: now() + ttl });
  return { ...wert };
}

// ---------- Monatliches Guthaben: rollierender Zyklus ----------
// Der Zyklus beginnt am gespeicherten Startdatum (JJJJ-MM-TT, UTC-Mitternacht) und wiederholt sich alle 30 Tage.
// Alles reine Rechnung, ohne Netz und ohne Zustand: dieselbe Eingabe ergibt immer dasselbe Ergebnis.
export const ZYKLUS_TAGE = 30;
const TAG_MS = 86_400_000;

export type Zyklus = { cycleStart: string; lastReset: string; nextReset: string; remainingDays: number; daysInCycle: number };

function zeitpunkt(now?: number | Date | (() => number)): number {
  const v = typeof now === 'function' ? now() : now;
  if (v instanceof Date) return v.getTime();
  const n = Number(v);
  return Number.isFinite(n) ? n : Date.now();
}

// nextReset ist der nächste Zurücksetzen-Zeitpunkt, lastReset der letzte (beide in UTC als ISO-Text),
// remainingDays die vollen Tage bis zum nächsten Reset (aufgerundet, nie negativ).
// Ohne gültiges cycleStart kommt null zurück; der Aufrufer rechnet dann wie beim festen Guthaben.
export function zyklusInfo(credit: { cycleStart?: string } | null | undefined, now?: number | Date | (() => number)): Zyklus | null {
  const start = String(credit?.cycleStart || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const startMs = Date.parse(start + 'T00:00:00.000Z');
  if (!Number.isFinite(startMs)) return null;
  const jetzt = zeitpunkt(now);
  const zyklusMs = ZYKLUS_TAGE * TAG_MS;
  const k = Math.max(0, Math.floor((jetzt - startMs) / zyklusMs));
  const lastMs = startMs + k * zyklusMs;
  const nextMs = lastMs + zyklusMs;
  return {
    cycleStart: start,
    lastReset: new Date(lastMs).toISOString(),
    nextReset: new Date(nextMs).toISOString(),
    remainingDays: Math.max(0, Math.ceil((nextMs - jetzt) / TAG_MS)),
    daysInCycle: ZYKLUS_TAGE,
  };
}
