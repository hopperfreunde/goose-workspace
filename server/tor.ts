// Tor nach jedem Slice, Bug Parkplatz und Abnahme durch den Nutzer. Regeln mit Dateizugriff; die reinen Hilfen stehen in server/slices.ts.
// Konzept: plan/konzepte/vertical-slices.md, Abschnitt 2 (Tor), 5 (Parkplatz, Abnahme) und 3 (Feld abnahme).
import type { Item, Plan } from './plan.ts';
import { PlanError, readDoc, addTalk, setStatus, savePlan } from './plan.ts';
import * as fassungen from './fassungen.ts';
import { kinder, cleanAbnahme, kriteriumKey, kriterienLesen, kriterienAbgehakt, MAX_TORLOG, MAX_PARKPLATZ } from './slices.ts';
import { istKennung } from './kriterien.ts';

const now = () => new Date().toISOString();
const clean = (t: unknown, n: number) => String(t ?? '').replace(/\r/g, '').trim().slice(0, n);

function featureOf(p: Plan, id: string): Item {
  const g = p.items.find((x) => x.id === id);
  if (!g) throw new PlanError(404, 'Vorhaben nicht gefunden');
  if (!g.gruppe || !g.slices) throw new PlanError(409, 'Das ist kein Feature mit Slices');
  return g;
}

// Entscheidung am Tor: weiter, anpassen (Text an den nächsten Slice) oder verwerfen (alle noch offenen Slices)
export function torEntscheiden(folder: string, p: Plan, id: string, art: unknown, text: unknown): { art: string; betroffen: string[] } {
  const g = featureOf(p, id);
  if (!g.tor) throw new PlanError(409, 'An diesem Feature ist kein Tor offen');
  const a = String(art);
  if (a !== 'weiter' && a !== 'anpassen' && a !== 'verwerfen') throw new PlanError(400, 'Unbekannte Entscheidung (weiter, anpassen oder verwerfen)');
  const t = clean(text, 3000); const nach = g.tor.nach;
  const offen = kinder(p, g).filter((k) => k.status === 'offen');
  const betroffen: string[] = [];
  if (a === 'anpassen') {
    if (!t) throw new PlanError(400, 'Bitte beschreibe, was am nächsten Slice anders sein soll');
    const next = offen[0]; if (!next) throw new PlanError(409, 'Es gibt keinen offenen Slice mehr zum Anpassen');
    // Seit S13 keine angehängten Abschnitte mehr: die Anpassung liegt als Vorschlag bereit, bis der Nutzer sie übernimmt
    const { neu } = fassungen.einarbeiten(readDoc(folder, next.id), t);
    fassungen.vorschlagMerken(folder, next, neu, { grund: 'Anpassung nach dem Tor: ' + t, von: 'tor' });
    addTalk(next, 'du', 'Am Tor angepasst, als Vorschlag für die nächste Fassung: ' + t); betroffen.push(next.id);
  }
  if (a === 'verwerfen') {
    for (const k of [...offen].reverse()) { setStatus(p, k, 'verworfen'); addTalk(k, 'du', 'Am Tor verworfen' + (t ? ': ' + t : '')); betroffen.push(k.id); }
  }
  const log = Array.isArray(g.torLog) ? g.torLog : [];
  log.push({ art: a, text: t, nach, at: now() }); g.torLog = log.slice(-MAX_TORLOG);
  g.tor = null; g.geaendert = now();
  return { art: a, betroffen };
}

// Ohne Rückfragen: Ist der nächste Slice nur durch ein offenes Tor aufgehalten, entscheidet der Lauf selbst «weiter»
// und schreibt es ins Protokoll des Features. Mit Rückfragen bleibt das Tor eine Sicherheitsfrage an den Nutzer.
// Ein Tor zählt nur dann als Bremse, wenn der Slice davor wirklich durch ist; sonst liegt der Halt woanders.
export function toreWeiterOhneFragen(folder: string, p: Plan): string[] {
  const out: string[] = [];
  for (const g of p.items) {
    if (!g.gruppe || !g.slices || !g.tor) continue;
    const nach = p.items.find((x) => x.id === g.tor!.nach);
    const durch = !!nach && (nach.status === 'umgesetzt' || nach.status === 'fertig' || nach.status === 'verworfen');
    if (!durch) continue;
    try { torEntscheiden(folder, p, g.id, 'weiter', 'Ohne Rückfragen: automatisch weiter'); out.push('«' + g.titel + '»'); } catch { /* Tor inzwischen geschlossen */ }
  }
  if (out.length) savePlan(folder, p);
  return out;
}

// Parkplatz: spontane Abweichungen sammeln; der Nutzer reicht sie später gesammelt an den Einschätzer weiter.
// Seit S10 hängt er an jedem Vorhaben, nicht mehr nur am Feature mit Slices. Ist das Vorhaben ein Teil eines
// Features, landet der Eintrag am Sammelkopf, damit er dort neben den anderen Slices steht.
function parkplatzZiel(p: Plan, id: string): Item {
  const it = p.items.find((x) => x.id === id);
  if (!it) throw new PlanError(404, 'Vorhaben nicht gefunden');
  if (it.eltern && !it.gruppe) { const g = p.items.find((x) => x.id === it.eltern); if (g) return g; }
  return it;
}
export function parkplatzAdd(p: Plan, id: string, text: unknown): string {
  const g = parkplatzZiel(p, id);
  const t = clean(text, 500); if (!t) throw new PlanError(400, 'Der Text fehlt');
  const l = Array.isArray(g.parkplatz) ? g.parkplatz : [];
  if (l.length >= MAX_PARKPLATZ) throw new PlanError(409, 'Der Parkplatz ist voll (höchstens ' + MAX_PARKPLATZ + ' Einträge)');
  const nr = 1 + Math.max(0, ...l.map((x) => Number(x.id.slice(2)) || 0));
  l.push({ id: 'k-' + nr, text: t, at: now() }); g.parkplatz = l; g.geaendert = now();
  return 'k-' + nr;
}
export function parkplatzDel(p: Plan, id: string, kid: unknown) {
  const g = parkplatzZiel(p, id);
  g.parkplatz = (g.parkplatz || []).filter((x) => x.id !== String(kid)); g.geaendert = now();
}
// Text für den Einschätzer: alle geparkten Punkte als eine Beschreibung
export function parkplatzText(p: Plan, id: string): string {
  const g = parkplatzZiel(p, id);
  const l = g.parkplatz || []; if (!l.length) throw new PlanError(409, 'Der Parkplatz ist leer');
  const was = g.gruppe && g.slices ? 'Zum Feature «' + g.titel + '»' : 'Zu «' + g.titel + '»';
  return was + ' sind beim Testen diese Abweichungen aufgefallen. Schlage daraus neue Vorhaben vor, jedes als Nachbesserung mit Bezug auf Nr. ' + g.id.slice(2) + ':\n' + l.map((x, k) => `${k + 1}. ${x.text}`).join('\n');
}

// ---------- Abnahme durch den Nutzer ----------
// Der Nutzer hakt in der Live Spec selbst ab, welche Abnahmekriterien er geprüft hat. Das landet im eigenen Feld abnahme,
// damit das Urteil des Prüfers (aus der Beschreibung und dem Diff) davon unberührt bleibt. Kein Statuswechsel, keine Sperre.
// kennung: K1, K2 … aus dem gemeinsamen Leser; dann bleibt der Haken bei umformuliertem Text. Ohne Kennung zählt der Text (alte Beschreibungen).
export function abnahmeSetzen(p: Plan, id: string, text: unknown, an: boolean, kennung?: unknown): { k: string; an: boolean; anzahl: number } {
  const it = p.items.find((x) => x.id === id);
  if (!it) throw new PlanError(404, 'Vorhaben nicht gefunden');
  if (it.gruppe) throw new PlanError(409, 'Ein Feature mit Slices hat keine eigenen Abnahmekriterien. Hake an den Slices ab.');
  const t = clean(text, 240); const k = istKennung(kennung) ? String(kennung) : kriteriumKey(t);
  if (!k || !t) throw new PlanError(400, 'Das Kriterium fehlt');
  const tk = kriteriumKey(t); const l = cleanAbnahme(it.abnahme).filter((x) => x.k !== k && x.k !== tk);
  if (an) l.push({ k, text: t, at: now() });
  it.abnahme = l.length ? l : undefined; it.geaendert = now();
  return { k, an, anzahl: l.length };
}

// Stand je Vorhaben: wie viele Kriterien es gibt und wie viele der Nutzer abgehakt hat. Gelesen werden nur Vorhaben, bei
// denen der Stand zählt (Slices eines Features und alles mit gesetztem Haken), damit die Liste nicht alle Beschreibungen liest.
export function abnahmeStand(folder: string, p: Plan): Record<string, { ok: number; von: number }> {
  const out: Record<string, { ok: number; von: number }> = {};
  const mitSlices = new Set(p.items.filter((g) => g.gruppe && g.slices).map((g) => g.id));
  let gelesen = 0;
  for (const it of p.items) {
    if (it.gruppe) continue;
    const zaehlt = mitSlices.has(String(it.eltern || '')) || !!(it.abnahme && it.abnahme.length);
    if (!zaehlt || gelesen >= 80) continue;
    let doc = ''; try { doc = readDoc(folder, it.id); } catch { continue; }
    gelesen++;
    const ks = kriterienLesen(doc);
    if (!ks.length) continue;
    out[it.id] = { ok: kriterienAbgehakt(ks, it.abnahme).ok, von: ks.length };
  }
  return out;
}
