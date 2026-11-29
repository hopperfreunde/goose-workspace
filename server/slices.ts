// Vertical Slices: reine Hilfen ohne Dateizugriff. Typen, Bereinigung der Felder und abgeleitete Anzeige (Hill Chart, Schicht Pillen).
// Konzept: plan/konzepte/vertical-slices.md. Die Regeln mit Dateizugriff (Tor) stehen in server/tor.ts.
import type { Item, Plan } from './plan.ts';

export type Schichten = { daten: boolean; logik: boolean; ui: boolean };
export type SliceInfo = { happy: string; schichten: Schichten; nogos: string[] };
export type Tor = { nach: string; seit: string };
export type TorEintrag = { art: 'weiter' | 'anpassen' | 'verwerfen'; text: string; nach: string; at: string };
export type Parkplatz = { id: string; text: string; at: string };
// Abnahme durch den Nutzer: was er selbst geprüft und abgehakt hat. Eigenes Feld, damit das Urteil des Prüfers unberührt bleibt.
export type Abnahme = { k: string; text: string; at: string };

export const MAX_TORLOG = 40;
export const MAX_PARKPLATZ = 50;
export const MAX_ABNAHME = 60;
const s = (v: unknown, n: number) => String(v ?? '').replace(/\r/g, '').trim().replace(/\s+/g, ' ').slice(0, n);

// Schlüssel und Leser der Abnahmekriterien stehen in server/kriterien.ts (gemeinsam mit der Oberfläche, Fahrplan S5).
// Schlüssel ist die Kennung K1, K2 …; bei alten Beschreibungen ohne Kennung der Text wie bisher.
import { kriteriumKey, istKennung, lesen as kriterienLesen } from './kriterien.ts';
export { kriteriumKey, kennungenSetzen, lesen as kriterienLesen, abgehakt as kriterienAbgehakt } from './kriterien.ts';

export function cleanAbnahme(raw: unknown): Abnahme[] {
  const out: Abnahme[] = []; const seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || typeof x !== 'object') continue;
    const text = s((x as any).text, 240); const gk = String((x as any).k || ''); const k = istKennung(gk) ? gk : kriteriumKey(text);
    if (!k || !text || seen.has(k)) continue;
    seen.add(k); out.push({ k, text, at: String((x as any).at || '') });
    if (out.length >= MAX_ABNAHME) break;
  }
  return out;
}

// Abnahmekriterien aus der Beschreibung als Texte ohne Kennung (gemeinsamer Leser in server/kriterien.ts)
export function kriterienAusDoc(doc: string): string[] { return kriterienLesen(doc).map((k) => k.text); }

// Schichten kommen vom Einschätzer als Objekt {daten, logik, ui} oder als Liste von Namen (Daten, Logik, UI, auch Server, Oberfläche)
export function cleanSchichten(raw: unknown): Schichten {
  if (Array.isArray(raw)) {
    const l = raw.map((x) => String(x).toLowerCase());
    return { daten: l.some((x) => /daten|datenbank|speicher/.test(x)), logik: l.some((x) => /logik|server|backend/.test(x)), ui: l.some((x) => /ui|oberfl|frontend/.test(x)) };
  }
  const o: any = raw && typeof raw === 'object' ? raw : {};
  return { daten: !!o.daten, logik: !!o.logik, ui: !!o.ui };
}

// Null, wenn nichts Brauchbares da ist: dann ist es ein Vorhaben ohne Slice Angaben (alte Darstellung)
export function cleanSlice(raw: unknown): SliceInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o: any = raw;
  const happy = s(o.happy, 300);
  const nogos = (Array.isArray(o.nogos) ? o.nogos : []).map((x: unknown) => s(x, 200)).filter(Boolean).slice(0, 12);
  const schichten = cleanSchichten(o.schichten);
  if (!happy && !nogos.length && !schichten.daten && !schichten.logik && !schichten.ui) return null;
  return { happy, schichten, nogos };
}

// Für loadPlan: alle Slice Felder eines gespeicherten Eintrags, nur gesetzte kommen mit
export function ladeSlices(i: any): Partial<Item> {
  const out: Partial<Item> = {};
  const sl = cleanSlice(i?.slice); if (sl) out.slice = sl;
  if (i?.slices) out.slices = true;
  if (i?.tor && typeof i.tor === 'object' && /^v-\d{1,6}$/.test(String(i.tor.nach))) out.tor = { nach: String(i.tor.nach), seit: String(i.tor.seit || '') };
  if (Array.isArray(i?.torLog)) out.torLog = i.torLog.filter((t: any) => t && ['weiter', 'anpassen', 'verwerfen'].includes(t.art)).map((t: any) => ({ art: t.art, text: s(t.text, 1000), nach: String(t.nach || ''), at: String(t.at || '') })).slice(-MAX_TORLOG);
  if (Array.isArray(i?.parkplatz)) out.parkplatz = i.parkplatz.filter((x: any) => x && s(x.text, 500)).map((x: any, k: number) => ({ id: /^k-\d{1,6}$/.test(String(x.id)) ? String(x.id) : 'k-' + (k + 1), text: s(x.text, 500), at: String(x.at || '') })).slice(-MAX_PARKPLATZ);
  const ab = cleanAbnahme(i?.abnahme); if (ab.length) out.abnahme = ab; // leer heißt: kein Haken gesetzt
  return out;
}

// ---------- abgeleitete Anzeige (wird nicht gespeichert) ----------
export type Pille = 'aus' | 'offen' | 'laeuft' | 'fertig';
export type Abgeleitet = { hill: number; pillen: { daten: Pille; logik: Pille; ui: Pille } };

// Hill Chart: links Klärung (Machbarkeit unklar oder mit Vorbehalt), rechts reine Umsetzung. Prozent der Kurvenlänge, kein Fortschrittsbalken.
export function hillOf(it: Item): number {
  if (it.status === 'verworfen') return 0;
  if (it.status === 'fertig') return 100;
  if (it.status === 'umgesetzt') return 90;
  if (it.status === 'bearbeitung') return 65;
  const m = it.schaetzung?.machbarkeit;
  return m === 'unklar' ? 10 : m === 'vorbehalt' ? 25 : 35;
}

export function pillenOf(it: Item): Abgeleitet['pillen'] {
  const st: Pille = it.status === 'fertig' || it.status === 'umgesetzt' ? 'fertig' : it.status === 'bearbeitung' ? 'laeuft' : 'offen';
  const f = (an: boolean): Pille => (an ? st : 'aus');
  const sc = it.slice?.schichten;
  return sc ? { daten: f(sc.daten), logik: f(sc.logik), ui: f(sc.ui) } : { daten: 'aus', logik: 'aus', ui: 'aus' };
}

export function abgeleitet(p: Plan): Record<string, Abgeleitet> {
  const out: Record<string, Abgeleitet> = {};
  for (const i of p.items) if (!i.gruppe) out[i.id] = { hill: hillOf(i), pillen: pillenOf(i) };
  return out;
}

// Teile eines Features mit Slices in Reihenfolge
export const kinder = (p: Plan, g: Item) => p.items.filter((i) => i.eltern === g.id && !i.gruppe).sort((a, b) => (a.teil || 0) - (b.teil || 0));

// Ein Tor gehört zu dem Slice, nach dem es sich öffnet. Hat der Nutzer genau diesen Slice mit «Passt» bestätigt,
// ist am Tor nichts mehr zu entscheiden; ein solches Tor hält nichts mehr auf.
export function torErledigt(p: Plan, g: Item): boolean {
  if (!g.tor) return false;
  const k = p.items.find((x) => x.id === g.tor!.nach);
  return !!k && k.status === 'fertig';
}

// Offenes Tor des Features, zu dem dieser Slice gehört (sonst null). Ein offenes Tor sperrt den Start weiterer Slices dieses Features.
export function torSperre(p: Plan, it: Item): string | null {
  if (it.gruppe || !it.eltern) return null;
  const g = p.items.find((x) => x.id === it.eltern);
  if (!g || !g.gruppe || !g.slices || !g.tor || torErledigt(p, g)) return null;
  const nach = p.items.find((x) => x.id === g.tor!.nach);
  return `Am Feature «${g.titel}» ist das Tor nach Slice ${nach?.teil ?? '?'} offen. Entscheide zuerst: weiter, anpassen oder den Rest verwerfen.`;
}

// Nach einem Statuswechsel: Tor öffnen, wenn ein Slice umgesetzt wurde und noch offene folgen; Tor schließen, wenn es nichts mehr zu entscheiden gibt
export function torNachStatus(p: Plan, it: Item, to: string, now: string) {
  if (it.gruppe || !it.eltern || !p.items.includes(it)) return; // Probeläufe an Kopien ändern nichts
  const g = p.items.find((x) => x.id === it.eltern);
  if (!g || !g.gruppe || !g.slices) return;
  const rest = kinder(p, g).filter((k) => k.status === 'offen');
  if (to === 'umgesetzt' && rest.length) { g.tor = { nach: it.id, seit: now }; g.geaendert = now; return; }
  // «Passt» am Slice ist die Entscheidung am Tor: der Nutzer hat den Slice abgenommen, der nächste ist frei.
  // Ohne diesen Weg bliebe das Tor offen, obwohl nichts mehr zu entscheiden ist, und der nächste Slice wäre nie startbar.
  if (to === 'fertig' && g.tor && g.tor.nach === it.id) { torSchliessen(g, it.id, now, 'Mit «Passt» bestätigt, der nächste Slice ist frei'); return; }
  if (g.tor && (!rest.length || (g.tor.nach === it.id && to !== 'umgesetzt' && to !== 'fertig'))) { g.tor = null; g.geaendert = now; }
}

// Tor schließen und die Entscheidung ins Protokoll schreiben; «Weiter» am Tor und «Passt» am Slice laufen hier zusammen.
function torSchliessen(g: Item, nach: string, at: string, text: string) {
  const log = Array.isArray(g.torLog) ? g.torLog : [];
  log.push({ art: 'weiter', text, nach, at }); g.torLog = log.slice(-MAX_TORLOG);
  g.tor = null; g.geaendert = at;
}

// Alte Tore aus der Zeit vor dieser Regel aufräumen: liegt der Slice schon auf «fertig», wird das Tor beim Laden still geschlossen,
// damit Liste und Lauf dasselbe zeigen. Gespeichert wird das mit dem nächsten Schreibvorgang.
export function toreAufraeumen(p: Plan): Plan {
  for (const g of p.items) if (g.gruppe && torErledigt(p, g)) { g.tor = null; }
  return p;
}
