// Feste Regel für „Auto. Zuweisen“ (Vorhaben Nr. 77): Jede Rolle bekommt genau ein Modell aus dem vorhandenen Katalog.
// Die Regel ist absichtlich im Code verankert und nicht durch den Nutzer einstellbar. Sie bewertet wie die Modellliste:
// zuerst die Anforderungen der Rolle, dann Werkzeuge, Größe und langer Kontext, bei Gleichstand das günstigere Modell.
import * as ll from './litellm.ts';

export type Kandidat = { keyEnv: string; model: string; tags: ll.Tags; preis: number; idx: number | null };
export type Zuteilung = { role: string; keyEnv: string; model: string };

// Anforderungen, ohne die ein Modell für die Rolle nicht in Frage kommt
const PFLICHT: Record<string, (t: ll.Tags) => boolean> = { vision: (t) => t.vision };
// Anforderungen, die Punkte bringen oder kosten
const PUNKT: Record<string, (t: ll.Tags) => boolean> = {
  coding: (t) => t.coding, reasoning: (t) => t.reasoning, vision: (t) => t.vision,
  tools: (t) => t.tools === true, lang: (t) => t.longCtx, gross: (t) => t.size === 'groß',
};

// Anforderungen einer Rolle: gesetzte Werte gelten, sonst aus Name und Beschreibung ableiten (gleiche Wörter wie im Reiter Rollen).
export function inferReqs(name: string, desc: string): string[] {
  const t = (name + ' ' + desc).toLowerCase().replace(/anderes modell als [^.,;]*/g, '');
  const out = new Set<string>(); const has = (rx: RegExp) => rx.test(t);
  if (has(/bild|screenshot|vision|visuell|grafik/)) out.add('vision');
  if (has(/code|test|programm|umsetz|entwickl|implement/)) { out.add('coding'); out.add('tools'); }
  if (has(/plan|eskalat|stärkst|architekt|strateg|entscheid/)) { out.add('reasoning'); out.add('gross'); }
  if (has(/prüf|review|kritik|kontroll|abnahme/)) out.add('reasoning');
  if (has(/steuer|orchestr|werkzeug|ablauf|tool/)) { out.add('tools'); out.add('reasoning'); }
  if (has(/dokument|umfangreich|kontext/)) out.add('lang');
  return [...out];
}

// Alle Modelle der verbundenen Konten, die als Chatmodell taugen. Abo Modelle fehlen hier: sie laufen über die Abo Wahl der Rolle.
export function kandidaten(v: any, meta: ll.Meta, or: { models: Record<string, ll.OrMeta> } | null): Kandidat[] {
  const orM = or?.models || {};
  const byNorm = new Map<string, ll.OrMeta>();
  for (const [id, om] of Object.entries(orM)) { const k = ll.normModel(id); const alt = byNorm.get(k); if (!alt || id.endsWith(':free')) byNorm.set(k, om); }
  const out: Kandidat[] = []; const seen = new Set<string>();
  for (const a of v.accounts || []) {
    for (const id of meta.catalog?.[a.keyEnv]?.models || []) {
      const model = ll.litellmModelId(a.provider, id);
      const key = model + '|' + a.keyEnv; if (seen.has(key)) continue; seen.add(key);
      const om = (a.provider === 'openrouter' ? orM[id] : undefined) || byNorm.get(ll.normModel(id));
      const tags = ll.modelTags(id, om); if (tags.nochat) continue;
      // Preis je Million: Eingabe plus dreifache Ausgabe, unbekannt und gratis zählen als 0
      out.push({ keyEnv: a.keyEnv, model, tags, preis: om ? om.pin + om.pout * 3 : 0, idx: om?.idx ?? null });
    }
  }
  return out;
}

function punkte(k: Kandidat, req: string[]): number {
  const t = k.tags;
  let s = (t.tools === true ? 2 : 0) + (t.size === 'groß' ? 2 : t.size === 'mittel' ? 1 : 0) + (t.longCtx ? 1 : 0) + ((k.idx ?? 0) / 20);
  for (const q of req) { const f = PUNKT[q]; if (!f) continue; if (f(t)) s += 3; else if (!(q === 'tools' && t.tools === null)) s -= 1.5; }
  return s;
}

// Passendstes Modell einer Rolle. Erfüllt keines die Pflicht, gilt die beste allgemeine Wahl, damit die Rolle nicht leer bleibt.
export function waehle(liste: Kandidat[], req: string[]): Kandidat | null {
  const offen = liste.filter((k) => !k.tags.nochat);
  const streng = offen.filter((k) => req.every((q) => !PFLICHT[q] || PFLICHT[q](k.tags)) && !(req.includes('tools') && k.tags.tools === false));
  const pool = streng.length ? streng : offen;
  if (!pool.length) return null;
  return pool.slice().sort((a, b) => punkte(b, req) - punkte(a, req) || a.preis - b.preis || a.model.localeCompare(b.model))[0];
}

// Änderungen für die Konfiguration: je Rolle das gewählte Modell zuerst hinzufügen, dann die alten Zugänge entfernen.
// So bleibt die Rolle zu keinem Zeitpunkt ohne Zugang, und ein Fehler beim Anwenden lässt die alte Konfiguration stehen.
export function ops(liste: Kandidat[], rollen: any[]): { ops: ll.Op[]; zugeteilt: Zuteilung[] } {
  const out: ll.Op[] = []; const zugeteilt: Zuteilung[] = [];
  for (const r of rollen) {
    const req: string[] = Array.isArray(r.req) ? r.req : inferReqs(r.name || '', r.desc || '');
    const k = waehle(liste, req); if (!k) continue;
    const alt: { model: string; keyEnv: string }[] = r.accesses || [];
    const trifft = (a: { model: string; keyEnv: string }) => a.model === k.model && a.keyEnv === k.keyEnv;
    if (!alt.some(trifft)) out.push({ op: 'access_add', role: r.name, model: k.model, keyEnv: k.keyEnv, order: 1 });
    for (const a of alt) if (!trifft(a)) out.push({ op: 'access_remove', role: r.name, model: a.model, keyEnv: a.keyEnv });
    zugeteilt.push({ role: r.name, keyEnv: k.keyEnv, model: k.model });
  }
  return { ops: out, zugeteilt };
}
