import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { envNames, readEnvValue } from './litellm.ts';
import { zyklusInfo } from './guthaben.ts';

// Liest das Protokoll, das usage_logger.py in LiteLLM schreibt (webui_usage/usage.jsonl), und rechnet Zeitfenster je Konto und Modell aus.
// Fenster in UTC: Minute und Stunde gleitend, Tag und Monat ab Mitternacht UTC (so setzen die meisten Anbieter ihre Kontingente zurück, nicht je Anbieter geprüft).
export type Cnt = { req: number; err: number; tok: number; cost: number };
export type Win = { min: Cnt; hour: Cnt; day: Cnt; month: Cnt };
const z = (): Cnt => ({ req: 0, err: 0, tok: 0, cost: 0 });
const zw = (): Win => ({ min: z(), hour: z(), day: z(), month: z() });
type Row = { t: string; ok: boolean; group?: string; model?: string; kh?: string; pt?: number; ct?: number; cost?: number; status?: number };
let cache: { key: string; rows: Row[] } = { key: '', rows: [] };

export function usageFile(dir: string) { return path.join(dir, 'webui_usage', 'usage.jsonl'); }
function readRows(dir: string): { rows: Row[]; bytes: number; exists: boolean } {
  const f = usageFile(dir);
  if (!fs.existsSync(f)) return { rows: [], bytes: 0, exists: false };
  const st = fs.statSync(f); const key = st.size + ':' + st.mtimeMs;
  if (cache.key !== key) {
    const rows: Row[] = [];
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l.trim()) continue; try { const r = JSON.parse(l); if (r && r.t && r.kh) rows.push(r); /* Zeilen ohne Schlüssel (Anmeldefehler, abgewiesen wegen Sperre) sind keine Anbieteraufrufe und zählen nicht */ } catch { /* halbe Zeile beim Schreiben */ } }
    cache = { key, rows };
  }
  return { rows: cache.rows, bytes: st.size, exists: true };
}
export const hashOf = (k: string) => crypto.createHash('sha256').update(k).digest('hex').slice(0, 10);

// Von Hand eingetragene Preise je Konto und Modell, in Dollar pro 1 Mio. Tokens (siehe litellm.Preis).
export type Preise = Record<string, Record<string, { pin: number; pout: number }> | undefined>;
// Kosten eines Aufrufs: mit eigenem Preis aus pt/ct gerechnet, sonst die Angabe aus usage.jsonl.
function kosten(r: Row, preis: { pin: number; pout: number } | undefined): number {
  if (!preis) return r.cost || 0;
  return (r.pt || 0) * preis.pin / 1e6 + (r.ct || 0) * preis.pout / 1e6;
}

export function usageView(dir: string, credits: Record<string, { since?: string } | undefined>, preise: Preise = {}) {
  const { rows, bytes, exists } = readRows(dir);
  const khMap = new Map<string, string>();
  for (const n of envNames(dir)) { try { const v = readEnvValue(dir, n); if (v) khMap.set(hashOf(v), n); } catch { /* */ } }
  const now = Date.now(); const d = new Date(now);
  const t0 = { min: now - 60000, hour: now - 3600000, day: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), month: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) };
  const accounts: Record<string, { total: Win; models: Record<string, Win>; last: { t: string; model: string; group: string; ok: boolean } | null; spentSince: number | null }> = {};
  const groups: Record<string, { t: string; env: string; model: string; ok: boolean }> = {};
  for (const r of rows) {
    const env = (r.kh && khMap.get(r.kh)) || '(unbekannt)';
    const a = (accounts[env] ||= { total: zw(), models: {}, last: null, spentSince: null });
    const mw = (a.models[r.model || '?'] ||= zw()); const ts = Date.parse(r.t);
    const tok = (r.pt || 0) + (r.ct || 0); const cost = kosten(r, r.model ? preise[env]?.[r.model] : undefined);
    for (const k of ['min', 'hour', 'day', 'month'] as const) if (ts >= t0[k]) for (const w of [a.total[k], mw[k]]) { w.req++; if (!r.ok) w.err++; w.tok += tok; w.cost += cost; }
    if (!a.last || ts > Date.parse(a.last.t)) a.last = { t: r.t, model: r.model || '?', group: r.group || '?', ok: r.ok };
    const since = credits[env]?.since; if (since && ts >= Date.parse(since)) a.spentSince = (a.spentSince || 0) + cost;
    if (r.group && (!groups[r.group] || ts > Date.parse(groups[r.group].t))) groups[r.group] = { t: r.t, env, model: r.model || '?', ok: r.ok };
  }
  return { exists, rows: rows.length, bytes, since: rows.reduce((m: string | null, r) => (!m || r.t < m ? r.t : m), null as string | null), now: new Date(now).toISOString(), accounts, groups };
}

// ---------- Sperrliste für den Callback in LiteLLM ----------
export type Block = { kh: string; env: string; model?: string; until?: string; reason: string };
const measureOf = (l: any, w: Cnt) => (l.measure === 'req' ? w.req : l.measure === 'tok' ? w.tok : w.cost);
const nm = (s: any) => String(s || '').toLowerCase().replace(/^models\//, '');
export const sameModel = (a: any, b: any) => { const x = nm(a), y = nm(b); return !!x && !!y && (x === y || x.endsWith('/' + y) || y.endsWith('/' + x)); };
function windowEnd(period: string, now: number): string {
  const d = new Date(now);
  if (period === 'day') return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
  if (period === 'month') return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
  return new Date(now + (period === 'hour' ? 3900000 : 90000)).toISOString(); // gleitende Fenster: Eintrag verfällt bald, die App erneuert ihn
}
// Verbrauch eines Kontos ab einem Zeitpunkt (ms), gerechnet aus dem Protokoll. Grundlage für den Zyklus beim monatlichen Guthaben:
// nach jedem Reset zählt nur, was seither ausgegeben wurde, der Verbrauch beginnt also wieder bei 0.
function spentSinceTs(dir: string, kh: string, fromMs: number, preise?: Record<string, { pin: number; pout: number }>): number {
  const { rows } = readRows(dir); let sum = 0;
  for (const r of rows) { if (r.kh !== kh) continue; const ts = Date.parse(r.t); if (Number.isFinite(ts) && ts >= fromMs) sum += kosten(r, r.model && preise ? preise[r.model] : undefined); }
  return sum;
}
// Gesperrt wird nur, was Geld kostet (Guthaben aufgebraucht, Kostenlimit erreicht) oder wo Chris "bei Erreichen sperren" gewählt hat.
export function computeBlocks(dir: string, meta: { accounts?: Record<string, any> }, uv: ReturnType<typeof usageView>): Block[] {
  const out: Block[] = []; const now = Date.now();
  for (const [env, m] of Object.entries(meta.accounts || {})) {
    let key = ''; try { key = readEnvValue(dir, env); } catch { /* */ } if (!key) continue; const kh = hashOf(key);
    const a = uv.accounts[env]; if (!a) continue;
    const c = m.credit; const pr = m.preise as Record<string, { pin: number; pout: number }> | undefined;
    if (m.billing === 'guthaben' && c && c.amount > 0 && c.currency === 'USD' && (a.spentSince || 0) >= c.amount) out.push({ kh, env, reason: 'Guthaben laut Schätzung aufgebraucht' });
    // Monatliches Guthaben: der Zyklus beginnt am Startdatum und wiederholt sich alle 30 Tage. Gezählt wird nur der Verbrauch
    // seit dem letzten Reset; nach Ablauf der 30 Tage steht das Guthaben wieder voll zur Verfügung. Ohne gültiges Startdatum
    // bleibt es beim festen Guthaben (Verbrauch seit dem Eintragen des Betrags).
    if (m.billing === 'guthaben-monatlich' && c && c.currency === 'USD') {
      const zy = zyklusInfo(c, now);
      const verbraucht = zy ? spentSinceTs(dir, kh, Date.parse(zy.lastReset), pr) : (a.spentSince || 0);
      if (c.amount > 0 && verbraucht >= c.amount) out.push({ kh, env, reason: 'Guthaben laut Schätzung aufgebraucht' });
    }
    for (const l of (m.limits || []) as any[]) {
      if (!(l.block === true || (l.measure === 'cost' && l.block !== false))) continue;
      const until = windowEnd(l.period, now); const w = (x: Win) => x[l.period as 'min'];
      const why = 'Limit erreicht: ' + l.value + ' ' + (l.measure === 'req' ? 'Anfragen' : l.measure === 'tok' ? 'Tokens' : 'Dollar') + ' ' + ({ min: 'pro Minute', hour: 'pro Stunde', day: 'pro Tag', month: 'pro Monat' } as any)[l.period];
      if (l.scope === 'konto') { if (measureOf(l, w(a.total)) >= l.value) out.push({ kh, env, until, reason: why }); continue; }
      for (const [model, mw] of Object.entries(a.models)) if ((!l.model || sameModel(model, l.model)) && measureOf(l, w(mw)) >= l.value) out.push({ kh, env, model, until, reason: why });
    }
  }
  return out;
}
let lastBlocks = '';
export function writeBlocks(dir: string, blocks: Block[]): boolean {
  const body = JSON.stringify({ blocked: blocks.map(({ kh, model, until, reason, env }) => ({ kh, model, until, reason, env })) });
  const cmp = JSON.stringify(blocks.map((b) => [b.kh, b.model || '', b.reason]));
  const f = path.join(dir, 'webui_usage', 'blocked.json');
  if (cmp === lastBlocks && fs.existsSync(f)) { // Ablauf erneuern, damit gleitende Fenster nicht auslaufen
    if (!blocks.some((b) => b.until && Date.parse(b.until) - Date.now() < 60000)) return false;
  }
  if (!fs.existsSync(path.dirname(f))) return false; // Protokollordner fehlt: LiteLLM noch nicht umgestellt
  const tmp = f + '.tmp'; fs.writeFileSync(tmp, body, 'utf8'); fs.renameSync(tmp, f); lastBlocks = cmp; return true;
}

// ---------- Rotation ----------
// Über der Grenze wird usage.jsonl umbenannt (der Container legt beim nächsten Schreiben eine neue an, appendet pro Aufruf)
// und alles ab Monatsanfang beziehungsweise frühestem Guthabenstart zurückgeschrieben, damit Monatsfenster und Guthaben stimmen.
// Die Reihenfolge der Zeilen ist für die Auswertung unerheblich. Die letzten drei Archive bleiben liegen.
export const ROTATE_BYTES = 20 * 1024 * 1024;
export function rotateUsage(dir: string, credits: Record<string, { since?: string } | undefined>, limit = ROTATE_BYTES): boolean {
  const f = usageFile(dir);
  if (!fs.existsSync(f) || fs.statSync(f).size < limit) return false;
  const d = new Date(); let cut = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  for (const c of Object.values(credits)) { const t = c?.since ? Date.parse(c.since) : NaN; if (!isNaN(t) && t < cut) cut = t; }
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const arch = path.join(path.dirname(f), `usage.archiv.${stamp}.jsonl`);
  try { fs.renameSync(f, arch); } catch { return false; } // unter Windows kurz belegt: nächster Durchlauf
  const keep: string[] = [];
  for (const l of fs.readFileSync(arch, 'utf8').split('\n')) {
    if (!l.trim()) continue;
    try { const r = JSON.parse(l); if (r && r.t && Date.parse(r.t) >= cut) keep.push(l); } catch { /* halbe Zeile */ }
  }
  if (keep.length) fs.appendFileSync(f, keep.join('\n') + '\n', 'utf8');
  const olds = fs.readdirSync(path.dirname(f)).filter(n => /^usage\.archiv\.\d+\.jsonl$/.test(n)).sort();
  for (const n of olds.slice(0, Math.max(0, olds.length - 3))) { try { fs.unlinkSync(path.join(path.dirname(f), n)); } catch { /* */ } }
  cache = { key: '', rows: [] };
  return true;
}

// Verbrauch in einem Zeitfenster (für die Messung eines Orchestratorlaufs). Alles, was in dieser Zeit über LiteLLM lief, je Rollenalias.
// skip: Aufrufe, die nicht zum Lauf gehören (zum Beispiel Planeranfragen des Nutzers währenddessen), werden nicht gezählt, aber getrennt ausgewiesen.
export function sumWindow(dir: string, from: number, to: number, skip?: (ts: number, group: string) => boolean) {
  const { rows } = readRows(dir);
  const out = { req: 0, pt: 0, ct: 0, tok: 0, cost: 0, roles: {} as Record<string, { tok: number; cost: number }>, modelle: {} as Record<string, { rolle: string; modell: string; req: number; tok: number }>, skipped: { req: 0, tok: 0 } };
  for (const r of rows) {
    const ts = Date.parse(r.t); if (!(ts >= from && ts <= to)) continue;
    if (skip && skip(ts, String(r.group || r.model || '?'))) { out.skipped.req++; out.skipped.tok += (r.pt || 0) + (r.ct || 0); continue; }
    const tok = (r.pt || 0) + (r.ct || 0); out.req++; out.pt += r.pt || 0; out.ct += r.ct || 0; out.tok += tok; out.cost += r.cost || 0;
    const g = (out.roles[r.group || r.model || '?'] ||= { tok: 0, cost: 0 }); g.tok += tok; g.cost += r.cost || 0;
    const mk = String(r.group || '?') + '|' + String(r.model || '?'); const mm = (out.modelle[mk] ||= { rolle: String(r.group || '?'), modell: String(r.model || '?'), req: 0, tok: 0 }); mm.req++; mm.tok += tok;
  }
  return out;
}

// Zeitpunkt (ms) des letzten Eintrags ab einem Zeitpunkt, 0 wenn keiner. Dient dem Stillewächter: ein Aufruf erscheint erst nach seinem Ende.
export function lastTs(dir: string, from: number): number {
  const { rows } = readRows(dir); let m = 0;
  for (let i = rows.length - 1; i >= 0 && i >= rows.length - 400; i--) { const ts = Date.parse(rows[i].t); if (ts >= from && ts > m) m = ts; }
  return m;
}

// Aufrufe ab einem Zeitpunkt je Rolle (Gruppe): Anzahl und zuletzt benutztes Modell. Zeigt, ob ein Schritt wirklich über LiteLLM lief.
export function seit(dir: string, from: number): Record<string, { req: number; modell: string; ok: boolean; kh: string }> {
  const { rows } = readRows(dir); const out: Record<string, { req: number; modell: string; ok: boolean; ts: number; kh: string }> = {};
  for (let i = rows.length - 1; i >= 0 && i >= rows.length - 600; i--) {
    const r = rows[i]; const ts = Date.parse(r.t); if (!(ts >= from)) continue;
    const g = String(r.group || r.model || '?'); const o = (out[g] ||= { req: 0, modell: String(r.model || '?'), ok: r.ok, ts, kh: String(r.kh || '') });
    o.req++; if (ts > o.ts) { o.ts = ts; o.modell = String(r.model || '?'); o.ok = r.ok; o.kh = String(r.kh || ''); }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { req: v.req, modell: v.modell, ok: v.ok, kh: v.kh }]));
}
