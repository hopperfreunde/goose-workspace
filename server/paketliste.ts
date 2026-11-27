// Arbeitspakete eines Projekts (aus plan.ts ausgelagert, Fahrplan S13): Bündel unabhängiger Vorhaben nach Thema.
// Ein Vorhaben gehört höchstens einem Paket an; Teile eines Features wandern immer gemeinsam.
import { PlanError, checkOrder } from './plan.ts';
import type { Item, Paket, Plan } from './plan.ts';

const now = () => new Date().toISOString();
const byId = (p: Plan, id: string) => { const i = p.items.find((x) => x.id === id); if (!i) throw new PlanError(404, 'Vorhaben nicht gefunden'); return i; };
// Arbeitspakete: Bündel unabhängiger Vorhaben nach Thema. Ein Vorhaben gehört höchstens einem Paket an; Teile eines Features wandern immer gemeinsam.
const paketOf = (p: Plan, id: string) => { const k = p.pakete.find((x) => x.id === id); if (!k) throw new PlanError(404, 'Paket nicht gefunden'); return k; };
function mitTeilen(p: Plan, ids: string[]): Item[] {
  const out = new Map<string, Item>();
  for (const id of ids) {
    const i = byId(p, String(id));
    if (i.gruppe) { p.items.filter((x) => x.eltern === i.id).forEach((x) => out.set(x.id, x)); continue; }
    out.set(i.id, i); if (i.eltern) p.items.filter((x) => x.eltern === i.eltern && !x.gruppe).forEach((x) => out.set(x.id, x));
  }
  return [...out.values()];
}
const cleanPaketName = (t: unknown) => { const s = String(t ?? '').trim().replace(/\s+/g, ' ').slice(0, 60); if (!s) throw new PlanError(400, 'Das Paket braucht einen Namen'); return s; };
export function setPaket(p: Plan, paketId: string | null, ids: string[]) { if (paketId) paketOf(p, paketId); for (const i of mitTeilen(p, ids)) i.paket = paketId; }
export function createPaket(p: Plan, name: unknown, ids: unknown): Paket {
  const n = cleanPaketName(name);
  if (p.pakete.length >= 40) throw new PlanError(409, 'Mehr als 40 Pakete sind zu viel. Löse erst eines auf.');
  if (p.pakete.some((k) => k.name.toLowerCase() === n.toLowerCase())) throw new PlanError(409, 'Ein Paket «' + n + '» gibt es schon');
  const k: Paket = { id: 'p-' + p.nextPaket++, name: n, erstellt: now() }; p.pakete.push(k);
  if (Array.isArray(ids) && ids.length) setPaket(p, k.id, ids.map(String));
  return k;
}
export function renamePaket(p: Plan, id: string, name: unknown) {
  const k = paketOf(p, id); const n = cleanPaketName(name);
  if (p.pakete.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) throw new PlanError(409, 'Ein Paket «' + n + '» gibt es schon');
  k.name = n;
}
export function deletePaket(p: Plan, id: string) { paketOf(p, id); p.pakete = p.pakete.filter((x) => x.id !== id); for (const i of p.items) if (i.paket === id) i.paket = null; }
// Offene Vorhaben des Pakets als Block vor das erste noch nicht begonnene Vorhaben stellen. Ein laufendes bleibt vorn, Erledigte bleiben im Paket und zählen mit.
export function paketEinreihen(p: Plan, id: string): { ids: string[]; letzte: string } {
  paketOf(p, id);
  const blk = p.items.filter((i) => !i.gruppe && i.paket === id && i.status === 'offen');
  const ids = new Set(blk.map((i) => i.id)); if (!ids.size) throw new PlanError(409, 'Im Paket ist nichts mehr offen');
  const rest = p.order.filter((x) => !ids.has(x)); const mine = p.order.filter((x) => ids.has(x));
  const first = rest.findIndex((x) => p.items.find((i) => i.id === x)?.status === 'offen');
  const order = [...rest.slice(0, first < 0 ? rest.length : first), ...mine, ...(first < 0 ? [] : rest.slice(first))];
  const why = checkOrder(p, order); if (why) throw new PlanError(409, why + ' Stelle zuerst die Voraussetzungen davor.');
  for (const i of blk) i.niedrig = false;
  p.order = order; return { ids: mine, letzte: mine[mine.length - 1] };
}

