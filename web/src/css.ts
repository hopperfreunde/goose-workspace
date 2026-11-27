import type { CSSProperties } from 'react';

const cache = new Map<string, CSSProperties>();

// Wandelt einen CSS Text aus dem Entwurf in ein React Stilobjekt um.
export function css(text: unknown): CSSProperties {
  if (typeof text !== 'string' || !text) return {};
  const hit = cache.get(text);
  if (hit) return hit;
  const out: Record<string, string> = {};
  let depth = 0, cur = '', quote = '';
  const parts: string[] = [];
  for (const ch of text) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const i = p.indexOf(':');
    if (i < 0) continue;
    const k = p.slice(0, i).trim();
    const val = p.slice(i + 1).trim().replace(/\s*!important$/, '');
    if (!k) continue;
    const key = k.startsWith('--') ? k : k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[key] = val;
  }
  const res = out as CSSProperties;
  if (cache.size > 2000) cache.clear();
  cache.set(text, res);
  return res;
}
