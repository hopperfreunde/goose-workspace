// LiteLLM Konfiguration lesen und Rollen neu zuordnen. Schlüssel werden nie gelesen oder ausgegeben, nur kopiert.
// Die Datei wird zeilenweise bearbeitet, damit Kommentare und Reihenfolge erhalten bleiben.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

export type Entry = { name: string; start: number; end: number; model: string; host: string; rpm: string; keyEnv: string; order: number | null; apiBase: string };
const DEFAULT_DIR = process.platform === 'win32' ? 'C:\\Users\\dschu\\Downloads\\Cowork\\litellm-librechat' : (process.env.HOME || '') + '/litellm';
export const LITELLM_URL = 'http://127.0.0.1:4000';

export function parseConfig(text: string) {
  const lines = text.split(/\r?\n/);
  const entries: Entry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^  - model_name:\s*([^\s#]+)/);
    if (!m) continue;
    let end = i + 1;
    while (end < lines.length && /^ {4,}\S/.test(lines[end])) end++;
    const body = lines.slice(i + 1, end);
    const get = (k: string) => (body.find((l) => new RegExp('^\\s+' + k + ':').test(l)) || '').replace(/^\s+[a-z_]+:\s*/, '').trim();
    const apiBase = get('api_base');
    let host = ''; try { host = apiBase ? new URL(apiBase).host : ''; } catch { host = apiBase; }
    const ak = get('api_key'); const ke = ak.match(/^os\.environ\/(\S+)/);
    entries.push({ name: m[1], start: i, end, model: get('model'), host, rpm: get('rpm'), keyEnv: ke ? ke[1] : ak ? '(direkt eingetragen)' : '', order: /^-?\d+$/.test(get('order')) ? Number(get('order')) : null, apiBase });
    i = end - 1;
  }
  const fallbacks: Record<string, string[]> = {};
  for (const l of lines) {
    const m = l.match(/^\s+-\s*\{\s*"([^"]+)"\s*:\s*\[([^\]]*)\]/);
    if (m) fallbacks[m[1]] = m[2].split(',').map((x) => x.replace(/["'\s]/g, '')).filter(Boolean);
  }
  return { lines, entries, fallbacks };
}

export function envNames(dir: string): string[] {
  try { return fs.readFileSync(path.join(dir, '.env'), 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z][A-Z0-9_]*)\s*=/)?.[1] || '').filter((n) => /KEY|TOKEN/.test(n) && !/MASTER|SECRET|JWT|CREDS|MEILI|SESSION/.test(n)); } catch { return []; }
}
export function viewFromText(text: string, dir: string, meta: Meta = {}) {
  const { entries, fallbacks } = parseConfig(text);
  // Zuordnungsziele: jede verschiedene Parameterkombination (Modell, Host), mit den Einträgen, die sie schon nutzen
  const targets: { model: string; host: string; rpm: string; sample: string; names: string[] }[] = [];
  for (const e of entries) {
    const t = targets.find((x) => x.model === e.model && x.host === e.host);
    if (t) t.names.push(e.name); else targets.push({ model: e.model, host: e.host, rpm: e.rpm, sample: e.name, names: [e.name] });
  }
  const usedIn: Record<string, string[]> = {};
  for (const [k, chain] of Object.entries(fallbacks)) for (const c of chain) (usedIn[c] ||= []).push(k);
  return { ok: true, dir, envNames: envNames(dir), ...overview(text, dir, meta), entries: entries.map((e) => ({ name: e.name, model: e.model, host: e.host, rpm: e.rpm, keyEnv: e.keyEnv, fallbacks: fallbacks[e.name] || [], usedIn: usedIn[e.name] || [] })), targets };
}
export function configView(dir: string, meta: Meta = {}) {
  const file = path.join(dir, 'litellm_config.yaml');
  if (!fs.existsSync(file)) return { ok: false, dir, error: 'litellm_config.yaml nicht gefunden' };
  return viewFromText(fs.readFileSync(file, 'utf8'), dir, meta);
}


// ---------- Rollen, Zugänge, Konten ----------
export type Billing = 'frei' | 'abo' | 'guthaben' | 'guthaben-monatlich' | 'bezahlt';
// cycleStart ist der Beginn des Abrechnungszyklus als JJJJ-MM-TT (UTC) und nur bei guthaben-monatlich gesetzt.
export type Credit = { amount: number; currency: string; expires: string; since?: string; cycleStart?: string };
// Automatisch abgefragtes Restguthaben eines Kontos. geschaetzt steht für die lokale Rechnung aus credit und spentSince.
// Das Feld live im Konto trägt je nach Herkunft diese Form oder die der Limitabfrage (siehe server/limits.ts).
export type GuthabenLive = { at: string; provider: string; remaining: number | null; currency: string; geschaetzt?: boolean };
export const BILLINGS: Billing[] = ['frei', 'abo', 'guthaben', 'guthaben-monatlich', 'bezahlt'];
export function billingOf(m: { billing?: Billing; paid?: boolean } | undefined): Billing { return m?.billing && BILLINGS.includes(m.billing) ? m.billing : m?.paid ? 'bezahlt' : 'frei'; }
export const REQ_KEYS = ['coding', 'reasoning', 'vision', 'tools', 'lang', 'gross'];
export type Meta = { favs?: string[]; roleReq?: Record<string, string[]>; newRoles?: string[]; roles?: Record<string, string>; accounts?: Record<string, { label?: string; paid?: boolean; billing?: Billing; credit?: Credit; limitKind?: string; provider?: string; apiBase?: string; rpm?: number; limits?: any[]; live?: any; preise?: Record<string, Preis> }>; catalog?: Record<string, { at: string; models: string[]; error?: string; tried?: string; neu?: Record<string, string> }> };
// Preise je Modell in Dollar pro 1 Mio. Tokens, von Hand eingetragen. Sie ueberschreiben die Angaben des Katalogs.
export type Preis = { pin: number; pout: number; at?: string };
export const PREIS_MAX = 1e9;
// Nur positive endliche Dezimalzahlen: Zahlen und Text mit Punkt als Trennzeichen. Alles andere wird abgelehnt.
export function preisZahl(raw: any): number {
  let n: number;
  if (typeof raw === 'number') n = raw;
  else {
    const s = String(raw ?? '').trim();
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('Preis muss eine positive Dezimalzahl sein');
    n = Number(s);
  }
  if (!Number.isFinite(n) || n <= 0) throw new Error('Preis muss eine positive Dezimalzahl sein');
  if (n > PREIS_MAX) throw new Error('Preis ist zu hoch');
  return n;
}
// Modellname pruefen: nicht leer, ohne Steuerzeichen, hoechstens 200 Zeichen.
export function preisModell(raw: any): string {
  const m = String(raw ?? '').trim();
  if (!m || m.length > 200 || /[\r\n\t]/.test(m)) throw new Error('Ungueltiger Modellname');
  return m;
}
// Traegt den Preis eines Modells als Override im Konto ein. Die Angabe gilt je 1 Mio. Tokens.
export function setPreis(meta: Meta, keyEnv: string, model: string, pin: number, pout: number): Preis {
  const a = ((meta.accounts ||= {})[keyEnv] ||= {});
  const p = (a.preise ||= {});
  const e: Preis = { pin, pout, at: new Date().toISOString() };
  p[model] = e;
  return e;
}
// Der von Hand eingetragene Preis eines Modells, sonst null.
export function preisVon(meta: Meta, keyEnv: string, model: string): Preis | null {
  const p = meta.accounts?.[keyEnv]?.preise?.[model];
  return p && Number.isFinite(p.pin) && Number.isFinite(p.pout) ? p : null;
}
const KNOWN_HOSTS: Record<string, string> = { 'tudagpt2.hrz.tu-darmstadt.de': 'TU Darmstadt' };
const PROVIDER_LABELS: Record<string, string> = { groq: 'Groq', openrouter: 'OpenRouter', gemini: 'Google Gemini', nvidia_nim: 'NVIDIA NIM', openai: 'OpenAI', anthropic: 'Anthropic', azure: 'Azure OpenAI', ollama: 'Ollama', hosted_vllm: 'vLLM', vllm: 'vLLM', lm_studio: 'LM Studio', llamacpp: 'llama.cpp', mistral: 'Mistral', deepseek: 'DeepSeek', xai: 'xAI', cohere: 'Cohere' };
export const ROLE_DEFAULT: Record<string, string> = {
  'rolle-orchestrator': 'Steuert den Ablauf und ruft Werkzeuge auf.', 'rolle-planer': 'Planer und Eskalation, das stärkste Modell.', 'rolle-pruefer': 'Prüfer, bewusst ein anderes Modell als der Planer.',
  'rolle-umsetzer': 'Schreibt Code und Tests.', 'rolle-einschaetzer': 'Einschätzer der Vorhabenliste: teilt Notizen in Vorhaben und schätzt Aufwand. Ohne Belegung springt rolle-planer ein.', 'rolle-diktat': 'Räumt diktierten Text auf (Füllwörter, Satzzeichen). Schnelles Modell, nur wenige Sekunden Zeit.', 'rolle-vision': 'Bildmodell für Screenshots.', 'rolle-vision-gemini': 'Ausweichstufe des Bildmodells (alter Aufbau).' };
export function providerOf(model: string, host: string) { const pre = model.split('/')[0]; return pre === 'openai' && host ? 'host:' + host : pre; }
export function providerLabel(id: string) { return id.startsWith('host:') ? (KNOWN_HOSTS[id.slice(5)] || id.slice(5)) : (PROVIDER_LABELS[id] || id); }
export const ROLE_RX = /^rolle-[a-z0-9][a-z0-9-]{0,40}$/;
export function overview(text: string, dir: string, meta: Meta) {
  const { entries, fallbacks } = parseConfig(text);
  const rolesOf = (env: string) => [...new Set(entries.filter((e) => e.keyEnv === env && ROLE_RX.test(e.name)).map((e) => e.name))];
  const accMap = new Map<string, any>();
  const note = (env: string, provider: string, apiBase: string, host: string, rpm: number) => {
    if (!env || env.startsWith('(')) return;
    const m = meta.accounts?.[env] || {};
    const a = accMap.get(env) || { keyEnv: env, provider, providerLabel: providerLabel(provider), host, apiBase, label: m.label || env, limitKind: m.limitKind || 'unbekannt', billing: billingOf(m), paid: ['guthaben', 'bezahlt'].includes(billingOf(m)), credit: m.credit || null, rpm: 0, used: 0 };
    a.rpm = Math.max(a.rpm, rpm || 0); a.used++; accMap.set(env, a);
  };
  for (const e of entries) note(e.keyEnv, providerOf(e.model, e.host), e.apiBase, e.host, Number(e.rpm) || 0);
  for (const n of envNames(dir)) if (!accMap.has(n)) { const m = meta.accounts?.[n] || {}; const prov = m.provider || 'unbekannt'; let host = ''; try { host = m.apiBase ? new URL(m.apiBase).host : ''; } catch { /* */ } accMap.set(n, { keyEnv: n, provider: prov, providerLabel: providerLabel(prov), host, apiBase: m.apiBase || '', label: m.label || n, limitKind: m.limitKind || 'unbekannt', billing: billingOf(m), paid: ['guthaben', 'bezahlt'].includes(billingOf(m)), credit: m.credit || null, rpm: 0, used: 0 }); }
  for (const a of accMap.values()) { a.rpm = meta.accounts?.[a.keyEnv]?.rpm ?? a.rpm; a.roles = rolesOf(a.keyEnv); a.legacyUses = entries.filter((e) => e.keyEnv === a.keyEnv && !ROLE_RX.test(e.name)).length; const c = meta.catalog?.[a.keyEnv]; a.limits = meta.accounts?.[a.keyEnv]?.limits || []; a.live = meta.accounts?.[a.keyEnv]?.live || null; a.catalogAt = c?.at || ''; a.catalogCount = c?.models.length || 0; a.catalogError = c?.error || ''; }
  const accounts = [...accMap.values()].sort((x, y) => x.providerLabel.localeCompare(y.providerLabel) || x.keyEnv.localeCompare(y.keyEnv));
  const provMap = new Map<string, any>();
  for (const a of accounts) { const g = provMap.get(a.provider) || { id: a.provider, label: a.providerLabel, accounts: [], rpmSum: 0 }; g.accounts.push(a.keyEnv); g.rpmSum += a.rpm; provMap.set(a.provider, g); }
  const names = [...new Set(entries.filter((e) => ROLE_RX.test(e.name)).map((e) => e.name))];
  const roles = names.map((name) => {
    const acc = entries.map((e, i) => ({ e, i })).filter((x) => x.e.name === name)
      .sort((a, b) => (a.e.order ?? 1e9) - (b.e.order ?? 1e9) || a.i - b.i)
      .map(({ e }) => ({ model: e.model, keyEnv: e.keyEnv, accountLabel: accMap.get(e.keyEnv)?.label || e.keyEnv, provider: providerOf(e.model, e.host), providerLabel: providerLabel(providerOf(e.model, e.host)), host: e.host, order: e.order, rpm: e.rpm }));
    return { name, desc: meta.roles?.[name] ?? ROLE_DEFAULT[name] ?? '', req: meta.roleReq?.[name] ?? null, empty: false, accesses: acc, mixed: new Set(acc.map((a) => a.model)).size > 1, chain: fallbacks[name] || [] };
  });
  for (const name of meta.newRoles || []) if (ROLE_RX.test(name) && !names.includes(name)) roles.push({ name, desc: meta.roles?.[name] ?? '', req: meta.roleReq?.[name] ?? null, empty: true, accesses: [], mixed: false, chain: [] });
  const legacy = [...new Set(entries.filter((e) => !ROLE_RX.test(e.name)).map((e) => e.name))];
  return { roles, accounts, providers: [...provMap.values()], legacy };
}

export type Op =
  | { op: 'add'; name: string; model: string; apiBase?: string; keyEnv?: string; rpm?: number }
  | { op: 'remove'; name: string }
  | { op: 'fallbacks'; name: string; chain: string[] }
  | { op: 'reassign'; role: string; from: string }
  | { op: 'access_add'; role: string; model: string; keyEnv: string; apiBase?: string; rpm?: number; order?: number }
  | { op: 'access_remove'; role: string; model: string; keyEnv: string }
  | { op: 'access_order'; role: string; list: { model: string; keyEnv: string; order: number }[] }
  | { op: 'role_remove'; name: string }
  | { op: 'chain_to_accesses'; role: string };

const NAME = /^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$/;
function hasCycle(fb: Record<string, string[]>, start: string) {
  const seen = new Set<string>(); const stack = [...(fb[start] || [])];
  while (stack.length) { const n = stack.pop()!; if (n === start) return true; if (seen.has(n)) continue; seen.add(n); stack.push(...(fb[n] || [])); }
  return false;
}

function ensureOrders(text: string, role: string): string {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const p = parseConfig(text); const mine = p.entries.filter((e) => e.name === role);
  if (mine.every((e) => e.order !== null)) return text;
  let next = Math.max(0, ...mine.map((e) => e.order ?? 0));
  const orders = new Map<number, number>();
  for (const e of mine) if (e.order === null) orders.set(e.start, ++next);
  const lines = [...p.lines];
  for (const e of [...mine].sort((a, b) => b.start - a.start)) if (e.order === null) lines.splice(e.end, 0, '      order: ' + orders.get(e.start));
  return lines.join(nl);
}
// Wendet Änderungen der Reihe nach auf den Text an und prüft das Ergebnis. Wirft bei jedem Fehler, dann bleibt alles unverändert.
export function applyOps(text: string, ops: Op[], dir: string): string {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  let cur = text;
  for (const o of ops) {
    if (o.op === 'reassign') { cur = reassign(cur, o.role, o.from); continue; }
    if (o.op === 'access_add') {
      cur = ensureOrders(cur, o.role);
      const p = parseConfig(cur);
      if (!ROLE_RX.test(o.role || '')) throw new Error('Ungültiger Rollenname. Erlaubt sind kleine Buchstaben, Ziffern und Striche, mit dem Präfix rolle-, zum Beispiel rolle-tester.');
      if (!/^[A-Za-z0-9][\w.\-\/:@]{1,200}$/.test(o.model || '')) throw new Error('Ungültige Modellkennung');
      if (!envNames(dir).includes(o.keyEnv)) throw new Error('Die Schlüsselvariable ' + o.keyEnv + ' steht nicht in der .env');
      if (p.entries.some((e) => e.name === o.role && e.model === o.model && e.keyEnv === o.keyEnv)) throw new Error('Diesen Zugang gibt es in ' + o.role + ' schon');
      const same = p.entries.filter((e) => e.name === o.role);
      const known = p.entries.find((e) => e.keyEnv === o.keyEnv && e.apiBase);
      const base = normBase(o.apiBase || (o.model.startsWith('openai/') ? known?.apiBase : '') || '');
      if (base && !/^https?:\/\/[^\s"']+$/.test(base)) throw new Error('Ungültige Adresse');
      const rpm = o.rpm ?? (Number(p.entries.filter((e) => e.keyEnv === o.keyEnv).map((e) => e.rpm).filter(Boolean).sort((a, b) => Number(b) - Number(a))[0]) || undefined);
      const order = o.order ?? (same.length ? Math.max(0, ...same.map((e) => e.order ?? 0)) + 1 : 1);
      const ent = ['  - model_name: ' + o.role, '    litellm_params:', '      model: ' + o.model];
      if (base) ent.push('      api_base: ' + base);
      ent.push('      api_key: os.environ/' + o.keyEnv);
      if (rpm) ent.push('      rpm: ' + rpm);
      ent.push('      order: ' + order);
      const last = same.length ? same[same.length - 1] : p.entries[p.entries.length - 1];
      const at = last ? last.end : p.lines.findIndex((l) => /^model_list:/.test(l)) + 1;
      const head = same.length ? [] : ['', '  # Rolle ' + o.role + ', angelegt in der Goose Weboberfläche'];
      cur = [...p.lines.slice(0, at), ...head, ...ent, ...p.lines.slice(at)].join(nl);
      continue;
    }
    if (o.op === 'access_remove') {
      const p = parseConfig(cur);
      const e = p.entries.find((x) => x.name === o.role && x.model === o.model && x.keyEnv === o.keyEnv);
      if (!e) throw new Error('Zugang nicht gefunden');
      let a = e.start; while (a > 0 && /^\s{2}#/.test(p.lines[a - 1])) a--;
      // Die Leerzeile nach dem Eintrag gehört nur dann zu ihm, wenn auch davor eine steht. Sonst trennt sie den Rest der Rolle vom Nächsten und bleibt.
      const prev = a > 0 ? p.lines[a - 1] : '';
      let b = e.end; if (b < p.lines.length && p.lines[b].trim() === '' && (prev.trim() === '' || /^model_list:/.test(prev))) b++;
      cur = [...p.lines.slice(0, a), ...p.lines.slice(b)].join(nl);
      // Letzter Zugang entfernt: erlaubt, die Rolle bleibt als Entwurf bestehen. Ihre eigene Ausweichkette entfällt, andere Ketten dürfen sie nicht mehr enthalten.
      const p1 = parseConfig(cur);
      if (!p1.entries.some((x) => x.name === o.role)) {
        const users = Object.entries(p1.fallbacks).filter(([k, c]) => c.includes(o.role) && k !== o.role).map(([k]) => k);
        if (users.length) throw new Error(o.role + ' steht noch in der Ausweichkette von ' + users.join(', ') + '. Der letzte Zugang lässt sich erst danach entfernen.');
        const rx0 = new RegExp('^\\s+-\\s*\\{\\s*"' + o.role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*:');
        cur = p1.lines.filter((l) => !rx0.test(l)).join(nl);
      }
      continue;
    }
    if (o.op === 'access_order') {
      const p = parseConfig(cur);
      const lines = [...p.lines];
      // von hinten nach vorn, damit Zeilennummern gültig bleiben
      const todo = o.list.map((x) => ({ x, e: p.entries.find((e) => e.name === o.role && e.model === x.model && e.keyEnv === x.keyEnv) })).sort((a, b) => (b.e?.start ?? 0) - (a.e?.start ?? 0));
      for (const t of todo) {
        if (!t.e) throw new Error('Zugang nicht gefunden: ' + t.x.model);
        if (!Number.isInteger(t.x.order) || t.x.order < 1 || t.x.order > 99) throw new Error('Ungültige Stufe');
        const body = lines.slice(t.e.start + 1, t.e.end);
        const oi = body.findIndex((l) => /^\s+order:/.test(l));
        if (oi >= 0) lines[t.e.start + 1 + oi] = '      order: ' + t.x.order;
        else lines.splice(t.e.end, 0, '      order: ' + t.x.order);
      }
      cur = lines.join(nl);
      continue;
    }
    if (o.op === 'role_remove') {
      const p0 = parseConfig(cur);
      if (!p0.entries.some((e) => e.name === o.name)) throw new Error('Rolle nicht gefunden: ' + o.name);
      const users = Object.entries(p0.fallbacks).filter(([k, c]) => c.includes(o.name) && k !== o.name).map(([k]) => k);
      if (users.length) throw new Error(o.name + ' steht noch in der Ausweichkette von ' + users.join(', ') + '.');
      for (;;) {
        const p = parseConfig(cur); const e = p.entries.find((x) => x.name === o.name); if (!e) break;
        let a = e.start; while (a > 0 && /^\s{2}#/.test(p.lines[a - 1])) a--;
        let b = e.end; if (b < p.lines.length && p.lines[b].trim() === '') b++;
        cur = [...p.lines.slice(0, a), ...p.lines.slice(b)].join(nl);
      }
      const p2 = parseConfig(cur); const rx = new RegExp('^\\s+-\\s*\\{\\s*"' + o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*:');
      cur = p2.lines.filter((l) => !rx.test(l)).join(nl);
      continue;
    }
    if (o.op === 'chain_to_accesses') {
      cur = ensureOrders(cur, o.role);
      const p = parseConfig(cur);
      const chain = p.fallbacks[o.role] || [];
      if (!chain.length) throw new Error(o.role + ' hat keine Ausweichkette');
      const mine = p.entries.filter((e) => e.name === o.role);
      if (!mine.length) throw new Error('Rolle nicht gefunden: ' + o.role);
      const lines = [...p.lines];
      const rx = new RegExp('^\\s+-\\s*\\{\\s*"' + o.role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*:');
      const added: string[] = [];
      let order = Math.max(1, ...mine.map((e) => e.order ?? 0));
      for (const c of chain) {
        const src = p.entries.find((e) => e.name === c); if (!src) throw new Error('Ausweichmodell nicht gefunden: ' + c);
        if (p.entries.some((e) => e.name === o.role && e.model === src.model && e.keyEnv === src.keyEnv)) continue;
        order++;
        added.push('', '  # Aus der früheren Ausweichkette übernommen (' + c + ')', '  - model_name: ' + o.role, '    litellm_params:', '      model: ' + src.model);
        if (src.apiBase) added.push('      api_base: ' + src.apiBase);
        if (src.keyEnv && !src.keyEnv.startsWith('(')) added.push('      api_key: os.environ/' + src.keyEnv);
        if (src.rpm) added.push('      rpm: ' + src.rpm);
        added.push('      order: ' + order);
      }
      // order für den ersten Eintrag setzen, falls noch keiner da ist
      const keep = lines.filter((l) => !rx.test(l));
      const shift = lines.slice(0, mine[mine.length - 1].end).filter((l) => rx.test(l)).length;
      const at = mine[mine.length - 1].end - shift;
      cur = [...keep.slice(0, at), ...added, ...keep.slice(at)].join(nl);
      continue;
    }
    const p = parseConfig(cur);
    if (o.op === 'add') {
      if (!NAME.test(o.name || '')) throw new Error('Ungültiger Aliasname: ' + o.name + '. Erlaubt sind Buchstaben, Ziffern, Punkt, Strich und Unterstrich.');
      if (p.entries.some((e) => e.name === o.name)) throw new Error('Der Alias ' + o.name + ' gibt es schon');
      if (!/^[A-Za-z0-9][\w.\-\/:@]{1,200}$/.test(o.model || '')) throw new Error('Ungültige Modellkennung. Beispiel: groq/openai/gpt-oss-120b oder openai/gwdg/qwen3-coder-next');
      if (o.apiBase && !/^https?:\/\/[^\s"']+$/.test(o.apiBase)) throw new Error('Ungültige Adresse');
      if (o.keyEnv && !envNames(dir).includes(o.keyEnv)) throw new Error('Die Schlüsselvariable ' + o.keyEnv + ' steht nicht in der .env');
      if (o.rpm !== undefined && !(Number.isInteger(o.rpm) && o.rpm > 0 && o.rpm < 100000)) throw new Error('Ungültiges Anfragelimit');
      const ent = ['  - model_name: ' + o.name, '    litellm_params:', '      model: ' + o.model];
      if (o.apiBase) ent.push('      api_base: ' + normBase(o.apiBase));
      if (o.keyEnv) ent.push('      api_key: os.environ/' + o.keyEnv);
      if (o.rpm) ent.push('      rpm: ' + o.rpm);
      const last = p.entries[p.entries.length - 1];
      const at = last ? last.end : p.lines.findIndex((l) => /^model_list:/.test(l)) + 1;
      cur = [...p.lines.slice(0, at), '', '  # Angelegt in der Goose Weboberfläche', ...ent, ...p.lines.slice(at)].join(nl);
    } else if (o.op === 'remove') {
      const e = p.entries.find((x) => x.name === o.name); if (!e) throw new Error('Eintrag nicht gefunden: ' + o.name);
      const users = Object.entries(p.fallbacks).filter(([k, c]) => c.includes(o.name) && k !== o.name).map(([k]) => k);
      if (users.length) throw new Error(o.name + ' steht noch in der Ausweichkette von ' + users.join(', ') + '. Dort zuerst entfernen.');
      let a = e.start; while (a > 0 && /^\s{2}#/.test(p.lines[a - 1])) a--;
      let b = e.end; if (b < p.lines.length && p.lines[b].trim() === '') b++;
      const kept = [...p.lines.slice(0, a), ...p.lines.slice(b)].filter((l) => !new RegExp('^\\s+-\\s*\\{\\s*"' + o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*:').test(l));
      cur = kept.join(nl);
    } else if (o.op === 'fallbacks') {
      if (!p.entries.some((x) => x.name === o.name)) throw new Error('Eintrag nicht gefunden: ' + o.name);
      const chain = o.chain || [];
      if (new Set(chain).size !== chain.length) throw new Error('Die Ausweichkette von ' + o.name + ' enthält ein Modell doppelt');
      for (const c of chain) { if (c === o.name) throw new Error(o.name + ' kann nicht sein eigenes Ausweichmodell sein'); if (!p.entries.some((x) => x.name === c)) throw new Error('Ausweichmodell nicht gefunden: ' + c); }
      const rx = new RegExp('^\\s+-\\s*\\{\\s*"' + o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*:');
      const line = '    - {"' + o.name + '": [' + chain.map((c) => '"' + c + '"').join(', ') + ']}';
      const i = p.lines.findIndex((l) => rx.test(l));
      let lines = [...p.lines];
      if (i >= 0) { if (chain.length) lines[i] = line; else lines.splice(i, 1); }
      else if (chain.length) { const f = lines.findIndex((l) => /^\s+fallbacks:\s*$/.test(l)); if (f < 0) throw new Error('In router_settings fehlt der Abschnitt fallbacks'); let j = f + 1; while (j < lines.length && /^\s+-\s*\{/.test(lines[j])) j++; lines.splice(j, 0, line); }
      cur = lines.join(nl);
      const q = parseConfig(cur); if (hasCycle(q.fallbacks, o.name)) throw new Error('Die Ausweichkette von ' + o.name + ' führt im Kreis');
    }
  }
  // Gesamtprüfung
  const f = parseConfig(cur); const names = [...new Set(f.entries.map((e) => e.name))];
  const ids = f.entries.map((e) => e.name + '|' + e.model + '|' + e.keyEnv + '|' + e.apiBase);
  const dup = ids.find((n, i) => ids.indexOf(n) !== i); if (dup) throw new Error('Doppelter Zugang: ' + dup.split('|').slice(0, 3).join(' / '));
  for (const [k, c] of Object.entries(f.fallbacks)) { if (!names.includes(k)) throw new Error('Ausweichkette für unbekannten Eintrag ' + k); for (const m of c) if (!names.includes(m)) throw new Error('Ausweichmodell nicht gefunden: ' + m); }
  return cur;
}

export function recipeUsers(name: string, dirs: string[]): string[] {
  const out: string[] = [];
  const walk = (d: string, depth: number) => { let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) { const f = path.join(d, e.name); if (e.isDirectory()) { if (depth < 4 && !/node_modules|\.git$/.test(e.name)) walk(f, depth + 1); } else if (/\.ya?ml$/.test(e.name)) { try { if (new RegExp('goose_model:\\s*["\']?' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '["\']?\\s*$', 'm').test(fs.readFileSync(f, 'utf8'))) out.push(f); } catch { /* */ } } } };
  for (const d of dirs) walk(d, 0);
  return out;
}

// Der Rolleneintrag übernimmt alle Parameterzeilen des Quelleintrags (Modell, Adresse, Schlüsselverweis, Limit).
export function reassign(text: string, role: string, from: string) {
  const p = parseConfig(text);
  const r = p.entries.find((e) => e.name === role); const s = p.entries.find((e) => e.name === from);
  if (!r) throw new Error('Eintrag nicht gefunden: ' + role);
  if (!s) throw new Error('Quelle nicht gefunden: ' + from);
  if (r.name === s.name) throw new Error('Quelle und Ziel sind derselbe Eintrag');
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const out = [...p.lines.slice(0, r.start + 1), ...p.lines.slice(s.start + 1, s.end), ...p.lines.slice(r.end)];
  return out.join(nl);
}

function exec(cmd: string, args: string[], timeout: number, cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => execFile(cmd, args, { timeout, cwd, windowsHide: true }, (e, out, err) => (e ? reject(new Error((err || e.message).toString().trim())) : resolve(out.toString().trim()))));
}
async function healthy(timeoutMs: number) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try { const r = await fetch(LITELLM_URL + '/health/liveliness', { signal: AbortSignal.timeout(3000) }); if (r.ok) return true; } catch { /* noch nicht oben */ }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}
export async function restart() { await exec('docker', ['restart', 'litellm'], 90000); return healthy(90000); }
export const defaultDir = DEFAULT_DIR;

// Schreibt die neue Konfiguration mit Sicherung, startet LiteLLM neu und nimmt bei Fehlschlag alles zurück.
export async function applyConfig(dir: string, newText: string) {
  const file = path.join(dir, 'litellm_config.yaml');
  const old = fs.readFileSync(file, 'utf8');
  const bak = file + '.bak_webui_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  fs.writeFileSync(bak, old);
  fs.writeFileSync(file, newText); // an Ort und Stelle, damit die Einbindung im Container dieselbe Datei sieht
  let ok = false; let err = '';
  try { ok = await restart(); } catch (e: any) { err = e.message; }
  if (ok) return { ok: true, backup: path.basename(bak) };
  fs.writeFileSync(file, old);
  let back = false; try { back = await restart(); } catch { /* */ }
  return { ok: false, rolledBack: back, backup: path.basename(bak), error: (err || 'LiteLLM wurde nach dem Neustart nicht gesund') + (back ? '. Die alte Konfiguration ist wiederhergestellt.' : '. Auch die alte Konfiguration startete nicht, bitte docker logs litellm ansehen.') };
}

// ---------- Schlüssel (.env) und Modellkatalog ----------
const ENV_NAME = /^[A-Z][A-Z0-9_]{2,60}$/;
export function validEnvName(n: string) { return ENV_NAME.test(n) && /KEY|TOKEN/.test(n) && !/MASTER|SECRET|JWT|CREDS|MEILI|SESSION/.test(n); }
function envFile(dir: string) { return path.join(dir, '.env'); }
export function readEnvValue(dir: string, name: string): string {
  const l = fs.readFileSync(envFile(dir), 'utf8').split(/\r?\n/).find((x) => new RegExp('^\\s*' + name + '\\s*=').test(x));
  return (l || '').replace(/^[^=]*=/, '').trim().replace(/^["']|["']$/g, '');
}
export function masterKey(dir: string): string { return readEnvValue(dir, 'LITELLM_MASTER_KEY'); }
// Schreibt oder ersetzt eine Variable. Gibt den alten Dateitext zurück.
export function setEnvVar(dir: string, name: string, value: string): string {
  if (!validEnvName(name)) throw new Error('Ungültiger Variablenname. Er muss in Großbuchstaben mit Unterstrichen stehen und KEY oder TOKEN enthalten, zum Beispiel GROQ_API_KEY_2.');
  if (!value || /[\r\n"'\s]/.test(value) || value.length > 400) throw new Error('Der Schlüssel darf keine Leerzeichen, Zeilenumbrüche oder Anführungszeichen enthalten.');
  const old = fs.readFileSync(envFile(dir), 'utf8');
  const nl = old.includes('\r\n') ? '\r\n' : '\n';
  const lines = old.split(/\r?\n/); const rx = new RegExp('^\\s*' + name + '\\s*=');
  const i = lines.findIndex((l) => rx.test(l));
  if (i >= 0) lines[i] = name + '=' + value;
  else { while (lines.length && lines[lines.length - 1] === '') lines.pop(); lines.push(name + '=' + value, ''); }
  fs.writeFileSync(envFile(dir), lines.join(nl));
  return old;
}
export function removeEnvVar(dir: string, name: string): string {
  if (!validEnvName(name)) throw new Error('Ungültiger Variablenname');
  const old = fs.readFileSync(envFile(dir), 'utf8'); const nl = old.includes('\r\n') ? '\r\n' : '\n'; const rx = new RegExp('^\\s*' + name + '\\s*=');
  fs.writeFileSync(envFile(dir), old.split(/\r?\n/).filter((l) => !rx.test(l)).join(nl));
  return old;
}
// Neue Variablen aus der .env sieht der Container nur nach dem Neuerstellen, ein Neustart reicht nicht.
export async function recreate(dir: string) { await exec('docker', ['compose', 'up', '-d', '--force-recreate', '--no-deps', 'litellm'], 180000, dir); return healthy(120000); }
export async function applyEnv(dir: string, change: () => string) {
  const bak = envFile(dir) + '.bak_webui_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const old = change(); fs.writeFileSync(bak, old);
  let ok = false; let err = '';
  try { ok = await recreate(dir); } catch (e: any) { err = e.message; }
  if (ok) return { ok: true, backup: path.basename(bak) };
  fs.writeFileSync(envFile(dir), old);
  let back = false; try { back = await recreate(dir); } catch { /* */ }
  return { ok: false, rolledBack: back, backup: path.basename(bak), error: (err || 'LiteLLM wurde nach dem Neuerstellen nicht gesund') + (back ? '. Die alte .env ist wiederhergestellt.' : '. Auch die alte .env startete nicht, bitte docker logs litellm ansehen.') };
}

const CATALOG_URL: Record<string, string> = { groq: 'https://api.groq.com/openai/v1/models', openrouter: 'https://openrouter.ai/api/v1/models', gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/models', nvidia_nim: 'https://integrate.api.nvidia.com/v1/models', anthropic: 'https://api.anthropic.com/v1/models' };
// Anthropic nimmt den Schlüssel im Kopf x-api-key und verlangt eine Versionsangabe, alle anderen Anbieter erwarten Bearer.
export const kopfFuer = (provider: string, key: string): Record<string, string> => provider === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { authorization: 'Bearer ' + key };
// Fragt die Modellliste eines Kontos beim Anbieter ab. Der Schlüssel verlässt nur diesen Prozess Richtung Anbieter.
// Azure OpenAI: die Adresse der Ressource wird für LiteLLM zur v1 Schnittstelle, der Modellname ist der Name der Bereitstellung.
export const azureHost = (apiBase: string): string => { try { const h = new URL(apiBase).host; return /\.openai\.azure\.com$|\.cognitiveservices\.azure\.com$/.test(h) ? h : ''; } catch { return ''; } };
export const normBase = (apiBase: string): string => { const h = azureHost(apiBase); return h && !/\/openai\/v1\/?$/.test(apiBase) ? 'https://' + h + '/openai/v1/' : apiBase; };
export async function fetchCatalog(dir: string, env: string, provider: string, apiBase: string): Promise<string[]> {
  const key = readEnvValue(dir, env); if (!key) throw new Error('Der Schlüssel ' + env + ' ist in der .env leer');
  const az = azureHost(apiBase);
  if (az) {
    // Nutzbar ist nur, was bereitgestellt wurde. Die Liste der Basismodelle (/openai/models) zeigt, was die Region anbietet, nicht was läuft.
    try {
      const r = await fetch('https://' + az + '/openai/deployments?api-version=2022-12-01', { headers: { 'api-key': key }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status + (r.status === 401 || r.status === 403 ? ' (Schlüssel abgelehnt)' : ''));
      const j: any = await r.json(); const ids = (j.data || []).filter((d: any) => !d.status || d.status === 'succeeded').map((d: any) => String(d.id || '')).filter(Boolean) as string[];
      if (!ids.length) throw new Error('Keine Bereitstellung gefunden. In Azure AI Foundry unter Bereitstellungen ein Modell bereitstellen, danach hier aktualisieren.');
      return [...new Set(ids)].sort();
    } catch (e: any) { throw new Error(e.name === 'TimeoutError' ? 'Zeitüberschreitung bei Azure' : e.message + (e.cause ? ' (' + (e.cause.code || e.cause.message || e.cause) + ')' : '')); }
  }
  const urls = provider.startsWith('host:') ? [apiBase.replace(/\/$/, '') + '/models', apiBase.replace(/\/$/, '') + '/v1/models'] : [CATALOG_URL[provider]];
  if (!urls[0]) throw new Error('Für den Anbieter ' + provider + ' kenne ich keine Modellliste');
  let last = '';
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: kopfFuer(provider, key), signal: AbortSignal.timeout(20000) });
      if (!r.ok) { last = 'HTTP ' + r.status + (r.status === 401 || r.status === 403 ? ' (Schlüssel abgelehnt)' : ''); continue; }
      const j: any = await r.json(); const arr: any[] = Array.isArray(j) ? j : j.data || j.models || [];
      const ids = arr.map((x) => (typeof x === 'string' ? x : x.id || x.name || '')).map((x: string) => x.replace(/^models\//, '')).filter(Boolean);
      if (ids.length) return [...new Set(ids)].sort();
      last = 'Antwort ohne Modelle';
    } catch (e: any) { last = e.name === 'TimeoutError' ? 'Zeitüberschreitung (bei der Hochschule fehlt eventuell das VPN)' : e.message; }
  }
  throw new Error(last || 'Keine Antwort');
}
// Prüft einen Schlüssel beim Anbieter, ohne ihn zu speichern. Liefert die Zahl der sichtbaren Modelle.
// Ein abgelehnter Schlüssel (HTTP 401 oder 403) führt zu einem Fehler, den die Oberfläche anzeigt.
export async function testKey(provider: string, apiBase: string, key: string): Promise<number> {
  if (!key) throw new Error('Der Schlüssel ist leer');
  const urls = provider.startsWith('host:') ? [apiBase.replace(/\/$/, '') + '/models', apiBase.replace(/\/$/, '') + '/v1/models'] : [CATALOG_URL[provider]];
  if (!urls[0]) throw new Error('Für den Anbieter ' + provider + ' kenne ich keine Modellliste');
  let last = '';
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: kopfFuer(provider, key), signal: AbortSignal.timeout(20000) });
      if (!r.ok) { last = 'HTTP ' + r.status + (r.status === 401 || r.status === 403 ? ' (Schlüssel abgelehnt)' : ''); continue; }
      const j: any = await r.json(); const arr: any[] = Array.isArray(j) ? j : j.data || j.models || [];
      const ids = arr.map((x) => (typeof x === 'string' ? x : x.id || x.name || '')).filter(Boolean);
      if (ids.length) return ids.length;
      last = 'Antwort ohne Modelle';
    } catch (e: any) { last = e.name === 'TimeoutError' ? 'Zeitüberschreitung' : e.message; }
  }
  throw new Error(last || 'Keine Antwort');
}
export function litellmModelId(provider: string, id: string) { return provider.startsWith('host:') ? 'openai/' + id : provider + '/' + id; }


// ---------- Modellmerkmale ----------
// Quelle a: OpenRouter (öffentliche Liste, kein Schlüssel nötig). Quelle b: Regeln aus dem Modellnamen. Eigene Angaben (c) folgen später.
export type OrMeta = { name: string; ctx: number; pin: number; pout: number; tools: boolean; reasoning: boolean; vision: boolean; textOut: boolean; created: number; expires: string; idx: number | null; desc: string };
export async function fetchOrMeta(): Promise<{ at: string; models: Record<string, OrMeta> }> {
  const r = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('OpenRouter antwortet mit HTTP ' + r.status);
  const j: any = await r.json(); const out: Record<string, OrMeta> = {};
  for (const m of j.data || []) {
    if (!m || typeof m.id !== 'string') continue;
    const sp: string[] = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
    const arch = m.architecture || {};
    const idx = m.benchmarks?.artificial_analysis?.intelligence_index;
    out[m.id] = {
      name: String(m.name || m.id), ctx: Number(m.context_length) || 0, pin: Number(m.pricing?.prompt) || 0, pout: Number(m.pricing?.completion) || 0,
      tools: sp.includes('tools'), reasoning: sp.includes('reasoning') || sp.includes('include_reasoning') || !!m.reasoning,
      vision: Array.isArray(arch.input_modalities) && arch.input_modalities.includes('image'),
      textOut: !Array.isArray(arch.output_modalities) || arch.output_modalities.includes('text'),
      created: Number(m.created) || 0, expires: typeof m.expiration_date === 'string' ? m.expiration_date : '', idx: typeof idx === 'number' ? idx : null,
      desc: String(m.description || '').replace(/\s+/g, ' ').slice(0, 220)
    };
  }
  return { at: new Date().toISOString(), models: out };
}
export const normModel = (id: string) => id.toLowerCase().replace(/^models\//, '').replace(/:(free|nitro|floor|extended|thinking)$/, '').split('/').pop()!.replace(/[^a-z0-9]/g, '');
const RX_NOCHAT = /embed|whisper|tts|guard|safeguard|moderation|rerank|transcri|orpheus|playai|imagen|veo|diffusion|flux/i;
const RX_CODE = /coder|codestral|devstral|starcoder|\bcode/i;
const RX_VISION = /(^|[-_/])vl([-_.\d]|$)|vision|omni|pixtral|llava/i;
const RX_REASON = /(^|[-_/])r1([-_.]|$)|thinking|reasoning|qwq|gpt-oss|magistral|(^|[-_/])o[134]([-_]|$)/i;
export type Tags = { coding: boolean; reasoning: boolean; vision: boolean; tools: boolean | null; nochat: boolean; sizeB: number | null; size: '' | 'groß' | 'mittel' | 'klein'; ctx: number; longCtx: boolean };
export function modelTags(id: string, meta?: OrMeta): Tags {
  const sz = id.toLowerCase().match(/(\d+(?:\.\d+)?)b(?![a-z])/); const sizeB = sz ? Number(sz[1]) : null;
  return {
    coding: RX_CODE.test(id), reasoning: !!meta?.reasoning || RX_REASON.test(id), vision: !!meta?.vision || RX_VISION.test(id),
    tools: meta ? meta.tools : null, nochat: RX_NOCHAT.test(id) || (!!meta && !meta.textOut),
    sizeB, size: sizeB === null ? '' : sizeB >= 100 ? 'groß' : sizeB >= 20 ? 'mittel' : 'klein', ctx: meta?.ctx || 0, longCtx: (meta?.ctx || 0) >= 128000
  };
}
