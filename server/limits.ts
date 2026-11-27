import { readEnvValue } from './litellm.ts';

// Limits je Konto: Maß, Zeitraum, Wert, Geltung, Herkunft. Anfragen pro Minute je Zugang stehen weiter in der LiteLLM Konfiguration (rpm).
export type Measure = 'req' | 'tok' | 'cost';
export type Period = 'min' | 'hour' | 'day' | 'month';
export type Origin = 'auto' | 'vorgabe' | 'eigen';
export type Limit = { id: string; measure: Measure; period: Period; value: number; scope: 'konto' | 'modell'; model?: string; origin: Origin; note?: string; at?: string; block?: boolean };
export type Live = { at: string; provider: string; usage?: number; limit?: number | null; remaining?: number | null; freeTier?: boolean; note?: string };

export const MEASURES: Measure[] = ['req', 'tok', 'cost'];
export const PERIODS: Period[] = ['min', 'hour', 'day', 'month'];

// Vorgaben aus meinem Kenntnisstand (Stand Juni 2026), NICHT gegen die Anbieterseiten geprüft. Die Anbieter ändern Grenzen häufig.
export const DEFAULTS_AT = '2026-11-20';
export const DEFAULTS: Record<string, { limits: Omit<Limit, 'id' | 'origin' | 'at'>[]; note: string }> = {
  openrouter: { note: 'Kostenlose Modelle (:free): 20 Anfragen pro Minute. Pro Tag 50 Anfragen, mit mindestens 10 Dollar gekauftem Guthaben 1000. Der Abruf stellt fest, welcher Fall gilt.', limits: [{ measure: 'req', period: 'day', value: 50, scope: 'konto' }] },
  groq: { note: 'Die Grenzen hängen am Modell und an der Organisation. Üblich im kostenlosen Tarif: 30 Anfragen pro Minute und 1000 pro Tag bei den größeren Modellen. Der Abruf liefert die echten Werte je Modell.', limits: [{ measure: 'req', period: 'day', value: 1000, scope: 'modell' }] },
  gemini: { note: 'Kostenloser Tarif, Grenzen je Modell und je Projekt: grob 10 Anfragen pro Minute und 250 pro Tag bei Flash, weniger bei Pro. Diese Zahlen ändert Google öfter.', limits: [{ measure: 'req', period: 'day', value: 250, scope: 'modell' }] },
  nvidia_nim: { note: 'Kostenloser Zugang zum Ausprobieren: etwa 40 Anfragen pro Minute je Konto, zusätzlich ein begrenztes Kontingent an Guthabenpunkten.', limits: [{ measure: 'req', period: 'min', value: 40, scope: 'konto' }] },
};

const uid = () => Math.random().toString(36).slice(2, 10);
export function cleanLimits(raw: any): Limit[] {
  if (!Array.isArray(raw)) throw new Error('Limits müssen eine Liste sein');
  if (raw.length > 40) throw new Error('Zu viele Limits');
  return raw.map((x: any) => {
    if (!MEASURES.includes(x.measure)) throw new Error('Ungültiges Maß');
    if (!PERIODS.includes(x.period)) throw new Error('Ungültiger Zeitraum');
    const value = Number(x.value); if (!(value > 0) || value > 1e12) throw new Error('Ungültiger Wert');
    const scope = x.scope === 'modell' ? 'modell' : 'konto';
    const origin: Origin = x.origin === 'auto' || x.origin === 'vorgabe' ? x.origin : 'eigen';
    const l: Limit = { id: String(x.id || uid()).slice(0, 20), measure: x.measure, period: x.period, value, scope, origin };
    if (scope === 'modell' && x.model) l.model = String(x.model).slice(0, 120);
    if (x.block === true) l.block = true;
    if (x.note) l.note = String(x.note).slice(0, 200); if (x.at) l.at = String(x.at).slice(0, 40);
    return l;
  });
}
// Ein monatliches Kostenlimit je Konto setzen. Ein bestehendes Limit gleicher Art wird ersetzt, andere bleiben.
export function setCostLimit(cur: Limit[], value: number): Limit[] {
  const rest = (Array.isArray(cur) ? cur : []).filter((l) => !(l.measure === 'cost' && l.period === 'month' && (l.scope || 'konto') === 'konto'));
  return cleanLimits([...rest, { measure: 'cost', period: 'month', value, scope: 'konto', origin: 'eigen', block: true }]);
}
const sameSlot = (a: Limit, b: Limit) => a.measure === b.measure && a.period === b.period && a.scope === b.scope && (a.model || '') === (b.model || '');
// Vorgaben ergänzen, was fehlt. Eigene und automatische Werte bleiben unberührt.
export function addDefaults(provider: string, cur: Limit[]): { limits: Limit[]; added: number; note: string } {
  const d = DEFAULTS[provider]; if (!d) return { limits: cur, added: 0, note: 'Für diesen Anbieter habe ich keine Vorgaben.' };
  const out = [...cur]; let added = 0;
  for (const x of d.limits) { const l: Limit = { ...x, id: uid(), origin: 'vorgabe', at: DEFAULTS_AT }; if (!out.some((o) => sameSlot(o, l))) { out.push(l); added++; } }
  return { limits: out, added, note: d.note };
}
// Ersetzt automatisch ermittelte Limits gleicher Art durch neue Werte, andere bleiben.
export function mergeAuto(cur: Limit[], found: Omit<Limit, 'id' | 'origin'>[], replaceAllAuto = false): Limit[] {
  const now = new Date().toISOString();
  const keep = cur.filter((c) => (replaceAllAuto ? c.origin !== 'auto' : true) && (c.origin !== 'auto' || !found.some((f) => sameSlot(c, { ...f, id: '', origin: 'auto' }))));
  const dropVorgabe = keep.filter((c) => c.origin !== 'vorgabe' || !found.some((f) => sameSlot(c, { ...f, id: '', origin: 'auto' })));
  return [...dropVorgabe, ...found.map((f) => ({ ...f, id: uid(), origin: 'auto' as Origin, at: now }))];
}

// OpenRouter: Auskunft zum eigenen Schlüssel, kostet keine Anfrage. Der Zugang ist im Auskunftsfeld als kostenlos gekennzeichnet, solange nie Guthaben gekauft wurde.
export async function fetchOpenRouter(dir: string, env: string): Promise<{ live: Live; found: Omit<Limit, 'id' | 'origin'>[] }> {
  const key = readEnvValue(dir, env); if (!key) throw new Error('Der Schlüssel ' + env + ' ist in der .env leer');
  const r = await fetch('https://openrouter.ai/api/v1/auth/key', { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status + (r.status === 401 ? ' (Schlüssel abgelehnt)' : ''));
  const j: any = (await r.json()).data || {};
  const free = j.is_free_tier === true;
  const found: Omit<Limit, 'id' | 'origin'>[] = [
    { measure: 'req', period: 'min', value: 20, scope: 'konto', note: 'Für :free Modelle laut Dokumentation' },
    { measure: 'req', period: 'day', value: free ? 50 : 1000, scope: 'konto', note: free ? 'Kostenloser Zugang, nie Guthaben gekauft' : 'Guthaben gekauft, 1000 pro Tag für :free Modelle' },
  ];
  if (typeof j.limit === 'number' && j.limit > 0) found.push({ measure: 'cost', period: 'month', value: j.limit, scope: 'konto', note: 'Ausgabengrenze am Schlüssel (Dollar), Zeitraum laut Anbieter prüfen' });
  return { live: { at: new Date().toISOString(), provider: 'openrouter', usage: typeof j.usage === 'number' ? j.usage : undefined, limit: typeof j.limit === 'number' && j.limit > 0 ? j.limit : null, remaining: typeof j.limit === 'number' && j.limit > 0 && typeof j.limit_remaining === 'number' ? j.limit_remaining : null, freeTier: free}, found };
}

// Groq: Die Grenzen stehen in den Antwortkopfzeilen jeder Anfrage. Ein einziger Aufruf mit einem Token Antwort liefert sie für dieses Modell.
export async function fetchGroq(dir: string, env: string, model: string): Promise<{ live: Live; found: Omit<Limit, 'id' | 'origin'>[] }> {
  const key = readEnvValue(dir, env); if (!key) throw new Error('Der Schlüssel ' + env + ' ist in der .env leer');
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }), signal: AbortSignal.timeout(25000) });
  const h = (n: string) => { const v = r.headers.get(n); return v === null ? NaN : Number(v); };
  const rpd = h('x-ratelimit-limit-requests'), tpm = h('x-ratelimit-limit-tokens'), rest = h('x-ratelimit-remaining-requests');
  if (!r.ok && !(r.status === 429 && (rpd || tpm))) throw new Error('HTTP ' + r.status + (r.status === 401 ? ' (Schlüssel abgelehnt)' : r.status === 404 ? ' (Modell für dieses Konto nicht verfügbar)' : ''));
  const found: Omit<Limit, 'id' | 'origin'>[] = [];
  if (rpd > 0) found.push({ measure: 'req', period: 'day', value: rpd, scope: 'modell', model, note: 'Aus den Antwortkopfzeilen' });
  if (tpm > 0) found.push({ measure: 'tok', period: 'min', value: tpm, scope: 'modell', model, note: 'Aus den Antwortkopfzeilen' });
  if (!found.length) throw new Error('Die Antwort enthielt keine Angaben zu Grenzen');
  return { live: { at: new Date().toISOString(), provider: 'groq', limit: rpd > 0 ? rpd : null, remaining: Number.isFinite(rest) ? rest : null, note: 'Modell ' + model + ', Rest der Anfragen heute' }, found };
}
