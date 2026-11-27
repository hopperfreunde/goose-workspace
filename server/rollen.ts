// Rollenregister: leitet für jede Rolle ab, ob sie Rezeptrolle oder freie Rolle ist. Die Einordnung folgt dem Gebrauch,
// nicht einer festen Liste: Rezeptrolle ist, was ein Rezept nennt oder was die App selbst benutzt.
import fs from 'node:fs';
import path from 'node:path';

export type Nutzung = { rezepte: string[]; app: string[] };
export type Eintrag = {
  name: string; anzeige: string; art: 'rezept' | 'frei'; rezepte: string[]; app: string[];
  loeschbar: boolean; grund: string; aboKey: string | null; abo: { id: string; name: string } | null;
  aboPos: number; // Rang des Abos zwischen den Zugängen: 0 vor allen, 1 nach dem ersten, und so fort
};

export const anzeigeName = (name: string) => name.replace(/^rolle-/, '');

// Verwendungen durch den Code der App selbst. Das ist eine Erklärung des Gebrauchs, keine Klasse: Wer diese Stellen ändert, ändert hier die Zeile.
export function appNutzung(getSetting: (k: string) => string | null | undefined): Record<string, string[]> {
  const o: Record<string, string[]> = {};
  const add = (r: string, w: string) => { (o[r] ||= []).includes(w) || o[r].push(w); };
  const planRole = getSetting('planRole') || 'rolle-planer';
  add(planRole, 'Planer der Vorhabenliste');
  add('rolle-einschaetzer', 'Einschätzer der Vorhabenliste');
  add('rolle-planer', 'Rückfall des Einschätzers');
  add(getSetting('dictCleanRole') || 'rolle-diktat', 'Diktat-Bereinigung');
  add('rolle-pruefer', 'Prüfung der Vorhaben');
  return o;
}

// Liest alle Rezeptdateien der Ordner einmal und ordnet jede goose_model Zeile ihrer Rolle zu. Kurzer Zwischenspeicher, weil die Übersicht oft geholt wird.
let cache: { key: string; at: number; map: Map<string, string[]> } | null = null;
export function scanRezepte(dirs: string[], maxAgeMs = 15000): Map<string, string[]> {
  const key = dirs.join('|');
  if (cache && cache.key === key && Date.now() - cache.at < maxAgeMs) return cache.map;
  const map = new Map<string, string[]>();
  const seen = new Set<string>();
  const walk = (d: string, depth: number) => {
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 4 && !/node_modules|^\.git$/.test(e.name)) walk(f, depth + 1); continue; }
      if (!/\.ya?ml$/.test(e.name)) continue;
      const k = path.resolve(f).toLowerCase(); if (seen.has(k)) continue; seen.add(k);
      let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
      for (const m of t.matchAll(/^\s*goose_model:\s*["']?([A-Za-z0-9][\w.\-]*)["']?\s*$/gm)) {
        const l = map.get(m[1]) || []; if (!l.includes(f)) l.push(f); map.set(m[1], l);
      }
    }
  };
  for (const d of dirs) walk(d, 0);
  cache = { key, at: Date.now(), map };
  return map;
}
export function resetCache() { cache = null; }

// Kurzname eines Rezepts für die Anzeige: Ordner und Datei
export const rezeptLabel = (f: string) => {
  const n = f.replace(/\\/g, '/'); const base = path.basename(f);
  const m = n.match(/([^/]+)\/\.goose-agents\/(?:.*\/)?[^/]+$/) || n.match(/([^/]+)\/plan\/rezepte\/[^/]+$/);
  return m ? m[1] + ': ' + base : path.basename(path.dirname(f)) + '/' + base;
};

export function register(
  names: string[],
  ctx: {
    dirs: string[]; getSetting: (k: string) => string | null | undefined;
    aboRollen: { key: string }[]; aboAuswahl: Record<string, string>; aboPos?: Record<string, number>; aboName: (id: string) => string;
  },
): Record<string, Eintrag> {
  const rez = scanRezepte(ctx.dirs); const app = appNutzung(ctx.getSetting);
  const out: Record<string, Eintrag> = {};
  for (const name of names) {
    const rezepte = [...new Set((rez.get(name) || []).map(rezeptLabel))]; const von = app[name] || [];
    const art = rezepte.length || von.length ? 'rezept' : 'frei';
    const aboKey = /^rolle-[a-z0-9][a-z0-9\-]{0,40}$/.test(name) ? name.slice(6) : null;
    const id = aboKey ? ctx.aboAuswahl[aboKey] : '';
    out[name] = {
      name, anzeige: anzeigeName(name), art, rezepte, app: von,
      loeschbar: art === 'frei',
      grund: art === 'frei' ? '' : 'Wird benutzt von ' + [...rezepte, ...von].join(', ') + '.',
      aboKey, abo: id ? { id, name: ctx.aboName(id) } : null,
      aboPos: aboKey ? Math.max(0, ctx.aboPos?.[aboKey] ?? 0) : 0,
    };
  }
  return out;
}
