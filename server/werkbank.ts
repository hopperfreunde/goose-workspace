// Slices Werkbank (Fahrplan S14): einzelne Slices verwerfen, offene umsortieren, über den Einschätzer hinzufügen,
// teilen und alte Verbünde nach Nutzerwert umschneiden. Die Regeln und die Anwendung der Vorschläge stehen hier;
// den Aufruf an den Einschätzer macht die Route (server/routen/vorhaben.ts). Vorschläge kommen als reine Daten an,
// damit derselbe Code auch ohne Modell prüfbar bleibt (tools/werkbank.test.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { PlanError, setStatus, addTalk, checkOrder, docPfad, MAX_ITEMS, type Item, type Plan } from './plan.ts';
import { kennungenSetzen } from './kriterien.ts';

const now = () => new Date().toISOString();
const clean = (v: unknown, n: number) => String(v ?? '').replace(/\r/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

export type SliceVorschlag = { titel: string; happy: string; kriterien: string[] };

export const sortiert = (p: Plan, g: Item) => p.items.filter((i) => i.eltern === g.id && !i.gruppe).sort((a, b) => (a.teil || 0) - (b.teil || 0));

function feature(p: Plan, id: string): Item {
  const g = p.items.find((x) => x.id === id);
  if (!g) throw new PlanError(404, 'Vorhaben nicht gefunden');
  if (!g.gruppe) throw new PlanError(409, 'Das ist kein Feature mit Slices');
  return g;
}

function slice(p: Plan, id: string): Item {
  const it = p.items.find((x) => x.id === id);
  if (!it) throw new PlanError(404, 'Vorhaben nicht gefunden');
  if (it.gruppe || !it.eltern) throw new PlanError(409, 'Das ist kein Slice eines Features');
  return it;
}

// Zuschnitt und Reihenfolge lassen sich nur ändern, solange kein Slice begonnen hat: sonst wären Lauf, Zweig und
// Beschreibung nicht mehr zuzuordnen. Verworfene zählen nicht mit, sie stehen ohnehin nicht mehr im Weg.
function unberuehrt(p: Plan, g: Item): Item[] {
  const k = sortiert(p, g).filter((x) => x.status !== 'verworfen');
  const los = k.find((x) => x.status !== 'offen');
  if (los) throw new PlanError(409, `Slice ${los.teil ?? '?'} ist schon ${los.status === 'bearbeitung' ? 'in Arbeit' : los.status}. Reihenfolge und Zuschnitt lassen sich nur ändern, solange kein Slice begonnen hat.`);
  return k;
}

// Die Slices stehen in der Vorhabenliste als Block. Wird der Block ersetzt, rücken die neuen Slices an dieselbe Stelle.
// Die alten bleiben als Zeile im Auftrag (sonst wäre die Reihenfolge unvollständig), verlieren aber ihre Teilnummer:
// als verworfene Slices sollen sie die Reihenfolge der neuen nicht mehr mitbestimmen.
function ersetzeImAuftrag(p: Plan, alt: string[], neu: string[]) {
  const s = new Set(alt); const pos = p.order.findIndex((x) => s.has(x));
  const bleiben = alt.filter((x) => !neu.includes(x));
  for (const id of bleiben) { const it = p.items.find((x) => x.id === id); if (it) it.teil = null; }
  const rest = p.order.filter((x) => !s.has(x));
  const at = pos < 0 ? rest.length : Math.min(pos, rest.length);
  const order = [...rest.slice(0, at), ...neu, ...bleiben, ...rest.slice(at)];
  const why = checkOrder(p, order);
  if (why) throw new PlanError(409, why);
  p.order = order;
}

// 1. Einen offenen Slice verwerfen, mit Grund. Das Tor rechnet neu: bleibt nichts Offenes übrig, schließt es (torNachStatus).
export function verwerfen(p: Plan, id: string, grund: unknown): { g: string; tor: boolean } {
  const it = slice(p, id);
  if (it.status !== 'offen') throw new PlanError(409, 'Nur ein offener Slice lässt sich verwerfen');
  const t = clean(grund, 500);
  if (!t) throw new PlanError(400, 'Bitte nenne einen Grund, damit der Schnitt nachvollziehbar bleibt');
  setStatus(p, it, 'verworfen');
  addTalk(it, 'du', 'Slice verworfen: ' + t);
  const g = feature(p, it.eltern!);
  return { g: g.id, tor: !!g.tor };
}

// 2. Reihenfolge der offenen Slices ändern. Die neue Liste muss alle offenen genau einmal enthalten.
export function reihenfolge(p: Plan, id: string, ids: unknown): string[] {
  const g = feature(p, id);
  const k = unberuehrt(p, g);
  const w = (Array.isArray(ids) ? ids : []).map(String);
  if (w.length !== k.length || new Set(w).size !== w.length || k.some((x) => !w.includes(x.id))) throw new PlanError(400, 'Die neue Reihenfolge muss alle offenen Slices genau einmal enthalten');
  w.forEach((x, n) => { p.items.find((y) => y.id === x)!.teil = n + 1; });
  ersetzeImAuftrag(p, k.map((x) => x.id), w);
  g.geaendert = now();
  return w;
}

// 3. Vorschläge des Einschätzers lesen. Fremde Formen (slices, eintraege, blanke Liste) werden zu derselben Form.
export function cleanVorschlaege(raw: unknown, max = 8): SliceVorschlag[] {
  const o: any = raw && typeof raw === 'object' ? raw : {};
  const l: any[] = Array.isArray(o.slices) ? o.slices : Array.isArray(o.eintraege) ? o.eintraege : Array.isArray(raw) ? (raw as any[]) : [];
  const out: SliceVorschlag[] = []; const seen = new Set<string>();
  for (const x of l) {
    const titel = clean(x?.titel ?? x?.title, 120); if (!titel) continue;
    const k = titel.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    const kriterien = (Array.isArray(x?.kriterien) ? x.kriterien : Array.isArray(x?.abnahmekriterien) ? x.abnahmekriterien : [])
      .map((y: unknown) => clean(y, 240).replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '')).filter(Boolean).slice(0, 6);
    out.push({ titel, happy: clean(x?.happy ?? x?.ziel, 300), kriterien });
    if (out.length >= max) break;
  }
  return out;
}

function docFuer(v: SliceVorschlag, herkunft: string): string {
  const ks = v.kriterien.length ? v.kriterien : ['Der Slice verhält sich wie im Happy Path beschrieben.'];
  return kennungenSetzen(['## Ziel', '', v.happy || v.titel, '', '## Herkunft', '', herkunft, '', '## Abnahmekriterien', '', ...ks.map((k) => '- ' + k), ''].join('\n'));
}

function neuerSlice(folder: string, p: Plan, g: Item, v: SliceVorschlag, teil: number, herkunft: string): Item {
  if (p.items.length >= MAX_ITEMS) throw new PlanError(409, 'Die Liste ist voll (höchstens ' + MAX_ITEMS + ' Einträge)');
  const t = now();
  const it: Item = { id: 'v-' + p.next++, art: 'feature', titel: v.titel, status: 'offen', bereich: g.bereich, eltern: g.id, teil, gruppe: false, abhaengig: [], angeheftet: false, zu: null, chat: g.chat ?? null, umgesetzt: null, schwere: null, erstellt: t, geaendert: t, fertig: null, schaetzung: null, slice: { happy: v.happy || v.titel, schichten: { daten: false, logik: false, ui: false }, nogos: [] } };
  p.items.push(it);
  fs.mkdirSync(path.join(folder, 'plan', 'vorhaben'), { recursive: true });
  fs.writeFileSync(docPfad(folder, it.id), docFuer(v, herkunft), 'utf8');
  return it;
}

// 4. Umschneiden: der Verbund bekommt einen neuen Zuschnitt nach Nutzerwert. Die alten Slices bleiben als verworfen
// erhalten (ausgeblendet), ihre Beschreibungen bleiben auf der Platte nachlesbar.
export function umschneiden(folder: string, p: Plan, id: string, vorschlaege: unknown): string[] {
  const g = feature(p, id);
  const v = cleanVorschlaege(vorschlaege, 8);
  if (v.length < 2) throw new PlanError(400, 'Ein neuer Zuschnitt braucht mindestens zwei Slices');
  const k = unberuehrt(p, g);
  const alt = k.map((x) => x.id);
  for (const it of [...k].reverse()) { setStatus(p, it, 'verworfen'); addTalk(it, 'du', 'Umgeschnitten: der Verbund wird nach Nutzerwert neu geschnitten'); }
  const neu = v.map((x, n) => neuerSlice(folder, p, g, x, n + 1, 'Neu geschnitten aus «' + g.titel + '» (Nr. ' + g.id.slice(2) + ')').id);
  g.slices = true; g.tor = null; g.geaendert = now();
  ersetzeImAuftrag(p, alt, neu);
  return neu;
}

// 5. Slice hinzufügen: der neue Slice tritt hinter den gewählten Anker (sonst ans Ende), die folgenden rücken nach.
export function hinzufuegen(folder: string, p: Plan, id: string, vorschlaege: unknown, nach?: unknown): string[] {
  const g = feature(p, id);
  const v = cleanVorschlaege(vorschlaege, 3);
  if (!v.length) throw new PlanError(400, 'Es fehlt ein Vorschlag für den neuen Slice');
  const k = unberuehrt(p, g);
  const anker = nach ? k.find((x) => x.id === String(nach)) : k[k.length - 1];
  if (nach && !anker) throw new PlanError(404, 'Der Slice, hinter dem eingefügt werden soll, ist nicht offen');
  const bei = anker?.teil ?? k.length;
  for (const it of k) if ((it.teil || 0) > bei) it.teil = (it.teil || 0) + v.length;
  const neu = v.map((x, n) => neuerSlice(folder, p, g, x, bei + 1 + n, 'Neu aufgenommen zu «' + g.titel + '» (Nr. ' + g.id.slice(2) + ')').id);
  const pos = anker ? p.order.indexOf(anker.id) + 1 : p.order.length;
  const order = [...p.order.slice(0, pos), ...neu, ...p.order.slice(pos)];
  const why = checkOrder(p, order); if (why) throw new PlanError(409, why);
  p.order = order; g.geaendert = now();
  return neu;
}

// 6. Teilen: aus einem offenen Slice werden zwei dünnere. Der alte bleibt als verworfen erhalten, die folgenden rücken nach.
export function teilen(folder: string, p: Plan, id: string, vorschlaege: unknown): string[] {
  const it = slice(p, id);
  if (it.status !== 'offen') throw new PlanError(409, 'Nur ein offener Slice lässt sich teilen');
  const g = feature(p, it.eltern!);
  unberuehrt(p, g);
  const v = cleanVorschlaege(vorschlaege, 2);
  if (v.length !== 2) throw new PlanError(400, 'Ein geteilter Slice ergibt genau zwei Slices');
  const teil = it.teil || 1;
  for (const s of sortiert(p, g)) if (s.id !== it.id && (s.teil || 0) > teil) s.teil = (s.teil || 0) + 1;
  const neu = v.map((x, n) => neuerSlice(folder, p, g, x, teil + n, 'Geteilt aus Slice ' + teil + ' «' + it.titel + '»').id);
  setStatus(p, it, 'verworfen');
  addTalk(it, 'du', 'Geteilt in zwei Slices: ' + v.map((x) => '«' + x.titel + '»').join(' und '));
  ersetzeImAuftrag(p, [it.id], neu);
  g.geaendert = now();
  return neu;
}

// ---------- Anfragen an den Einschätzer ----------
const REGELN = 'Du zerlegst ein Softwarevorhaben in dünne senkrechte Slices: jeder Slice geht durch alle Schichten (Oberfläche, Logik, Daten) und bringt dem Nutzer für sich etwas. Sortiere nach Nutzerwert: was dem Nutzer zuerst nützt, steht vorn. Antworte ausschließlich mit JSON der Form {"slices":[{"titel":"…","happy":"…","kriterien":["…"]}],"hinweis":"…"}. Titel kurz und konkret (höchstens 70 Zeichen), happy ein Satz aus Nutzersicht, ein bis vier prüfbare Kriterien je Slice.';

const kinderText = (kinder: Item[]) => kinder.length ? kinder.map((k, n) => (n + 1) + '. ' + k.titel + ' (' + k.status + ')').join('\n') : '(noch keine)';

export function msgsUmschneiden(g: Item, kinder: Item[], doc: string) {
  return [
    { role: 'system', content: REGELN },
    { role: 'user', content: 'Schneide das Feature «' + g.titel + '» nach Nutzerwert in 2 bis 8 Slices. Bisher gehörten dazu diese Vorhaben:\n' + kinderText(kinder) + '\n\nBeschreibung des Verbunds:\n' + String(doc || '(leer)').slice(0, 6000) + '\n\nJeder Slice muss für sich lauffähig und prüfbar sein.' },
  ];
}

export function msgsHinzufuegen(g: Item, kinder: Item[], doc: string, nach: Item | null, wunsch: string) {
  return [
    { role: 'system', content: REGELN },
    { role: 'user', content: 'Zum Feature «' + g.titel + '» kommt genau ein weiterer Slice dazu. Bisherige Slices:\n' + kinderText(kinder) + (nach ? '\n\nDer neue Slice kommt direkt hinter Slice ' + (nach.teil ?? '?') + ' «' + nach.titel + '».' : '\n\nDer neue Slice kommt an das Ende.') + (wunsch ? '\n\nWunsch des Nutzers: ' + wunsch : '') + '\n\nBeschreibung des Verbunds:\n' + String(doc || '(leer)').slice(0, 4000) + '\n\nAntworte mit genau einem Slice in "slices".' },
  ];
}

export function msgsTeilen(it: Item, doc: string) {
  return [
    { role: 'system', content: REGELN },
    { role: 'user', content: 'Teile den Slice «' + it.titel + '» in genau zwei dünnere Slices, die zusammen dasselbe leisten, aber einzeln prüfbar sind. Der erste kommt zuerst.\n\nBeschreibung des Slices:\n' + String(doc || '(leer)').slice(0, 4000) + '\n\nAntworte mit genau zwei Slices in "slices".' },
  ];
}
