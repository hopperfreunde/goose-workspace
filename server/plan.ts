// Vorhabenliste: Funktionen und Fehler eines Projekts in Bearbeitungsreihenfolge. Ablage im Projektordner unter plan/
// (vorhaben.json für Liste und Reihenfolge, plan/vorhaben/<id>.md je Vorhaben für die Dokumentation).
// Die Regeln (feste Reihenfolge der Teile, Abhängigkeiten, Statuswechsel) prüft dieser Code, nicht ein Modell.
import fs from 'node:fs';
import path from 'node:path';
import type { Draft } from './planner.ts';
import { secsOf, cleanTags, TAG_LISTE } from './planner.ts';
import { cleanPruefkarte, type Pruefkarte } from './pruefkarte.ts';
import { ladeSlices, abgeleitet, torSperre, torNachStatus, toreAufraeumen, cleanSlice, kennungenSetzen } from './slices.ts';
import type { SliceInfo, Tor, TorEintrag, Parkplatz, Abnahme } from './slices.ts';
import { clean as cleanNotizen } from './laufnotizen.ts';
import * as fassungen from './fassungen.ts';
import { setPaket } from './paketliste.ts';
import type { Laufnotiz } from './laufnotizen.ts';
export { TAG_LISTE };
import { kurzAusText } from './kurztext.ts';

export class PlanError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }

export type Art = 'feature' | 'fehler';
export type Status = 'offen' | 'bearbeitung' | 'umgesetzt' | 'fertig' | 'verworfen';
export type Schwere = 'blockiert' | 'stoert' | 'kosmetisch';
export type Item = {
  id: string; art: Art; titel: string; status: Status; bereich: string;
  kurz?: string; // Kurzzeile am Sammelkopf eines Verbunds: in einem Satz, worum es in allen Teilen zusammen geht
  leitziel?: string; // Leitziel des Verbunds (nur am Sammelkopf): das gemeinsame Ziel, auf das alle Scheiben zulaufen, siehe auftrag.ts
  eltern: string | null; teil: number | null; gruppe: boolean; // gruppe: Sammelkopf eines aufgeteilten Features, steht nicht in der Reihenfolge
  abhaengig: string[]; angeheftet: boolean; niedrig?: boolean; uebernommen?: boolean;
  eingespielt?: string | null; // Zeitpunkt der Einspielung in die laufende App (leer: vorgemerkt oder noch nicht eingespielt)
  direkt?: boolean; zweig?: string | null; commit?: string | null; // direkt: kam ohne Einschätzung direkt aus einem Chat (schon umgesetzt); zweig: Git-Zweig mit der Arbeit (leer: vorhaben/<id> oder schon im Hauptzweig); commit: Kurzkennung des Commits
  autopruefung?: { laeuft: boolean; chat: string | null; at: string } | null; // Autoüberprüfung durch ein starkes Modell (Ergebnis steht im Verlauf)
  revision?: boolean; // Revision: war schon einmal in der Abnahme und wird erneut bearbeitet; steht wieder in der Vorhabenliste und ist frei verschiebbar
  schwere: Schwere | null; // uebernommen: Zweig ist schon in den Hauptzweig gemerged; niedrig: steht dauerhaft hinter allen anderen offenen Vorhaben
 
  zu: string | null; chat: string | null; // zu: Nachbesserung zu diesem Vorhaben; chat: Chat, in dem das Vorhaben entstand (nur Ansicht, die Liste gehört dem Projekt)
  erstellt: string; geaendert: string; umgesetzt: string | null; fertig: string | null;
  profil?: string | null; profilRolle?: string | null; // Profil (quick, standard, deep, frei; leer: Vorschlag aus der Einschätzung) und bei frei die gewählte Rolle oder das Abo
  slices?: boolean; tor?: Tor | null; torLog?: TorEintrag[]; parkplatz?: Parkplatz[]; // Feature mit Slices (nur am Sammelkopf): Tor nach jedem Slice, Protokoll der Entscheidungen, Bug Parkplatz
  slice?: SliceInfo | null; // Slice Angaben des Einschätzers (Happy Path, berührte Schichten, No Gos), siehe slices.ts
  abnahme?: Abnahme[]; // vom Nutzer selbst abgehakte Abnahmekriterien (eigenes Feld; das Urteil des Prüfers steht in schaetzung bzw. im Verlauf)
  pruefung?: Pruefkarte | null; // Prüfkarte des letzten Laufs: Urteil und Belegart je Abnahmekriterium, siehe pruefkarte.ts (S10)
  nachtPause?: { at: string; grund: string } | null; // Im Nachtbetrieb liegen gelassen: wird übersprungen, bis jemand «Abarbeiten» drückt
  fassung?: number; // Zähler der gültigen Beschreibung (S13); die alten Fassungen liegen unter plan/vorhaben/<id>/f<n>.md
  vorschlag?: { grund: string; von: string; at: string } | null; // Vorschlag für die nächste Fassung (Text in plan/vorhaben/<id>/vorschlag.md)
  tags?: string[]; paket?: string | null; // Tags (Einschätzer) und Paket (Arbeitspaket, siehe Plan.pakete)
  schaetzung: any | null; // Einschätzung des Planers samt Kosten (Machbarkeit, Schritte, Spannen), siehe planner.ts
  laufnotizen?: Laufnotiz[]; // Hinweise von Chris und Rückmeldungen des Prüfers während eines Laufs, siehe laufnotizen.ts
};
export type Paket = { id: string; name: string; erstellt: string };
export type Plan = { version: 1; next: number; items: Item[]; order: string[]; pakete: Paket[]; nextPaket: number };
const PID = /^p-\d{1,6}$/;

export const MAX_ITEMS = 500;
export const MAX_DOC = 200_000;
const ART: Art[] = ['feature', 'fehler'];
const STATUS: Status[] = ['offen', 'bearbeitung', 'umgesetzt', 'fertig', 'verworfen'];
const SCHWERE: Schwere[] = ['blockiert', 'stoert', 'kosmetisch'];
const ID = /^v-\d{1,6}$/;
const CHAT = /^[\w-]{1,80}$/;
const now = () => new Date().toISOString();

const planDir = (folder: string) => path.join(folder, 'plan');
const listFile = (folder: string) => path.join(planDir(folder), 'vorhaben.json');
const docFile = (folder: string, id: string) => {
  if (!ID.test(id)) throw new PlanError(400, 'Ungültige Kennung');
  return path.join(planDir(folder), 'vorhaben', id + '.md');
};

export const emptyPlan = (): Plan => ({ version: 1, next: 1, items: [], order: [], pakete: [], nextPaket: 1 });
// Pfad der Beschreibungsdatei eines Vorhabens, für Bausteine außerhalb dieser Datei (z. B. Slices Werkbank)
export const docPfad = (folder: string, id: string) => docFile(folder, id);

export function loadPlan(folder: string): Plan {
  const f = listFile(folder);
  if (!fs.existsSync(f)) return emptyPlan();
  let raw: any;
  try { raw = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { throw new PlanError(409, 'plan/vorhaben.json ist nicht lesbar (kein gültiges JSON). Bitte die Datei prüfen oder umbenennen.'); }
  if (!raw || raw.version !== 1 || !Array.isArray(raw.items) || !Array.isArray(raw.order)) throw new PlanError(409, 'plan/vorhaben.json hat ein unbekanntes Format');
  const pakete: Paket[] = (Array.isArray(raw.pakete) ? raw.pakete : []).filter((k: any) => k && PID.test(String(k.id))).map((k: any) => ({ id: String(k.id), name: String(k.name || '').slice(0, 60) || 'Paket', erstellt: String(k.erstellt || '') }));
  const items: Item[] = raw.items.filter((i: any) => i && ID.test(String(i.id))).map((i: any) => ({
    id: String(i.id), art: ART.includes(i.art) ? i.art : 'feature', titel: String(i.titel || '').slice(0, 200), status: STATUS.includes(i.status) ? i.status : 'offen',
    bereich: String(i.bereich || '').slice(0, 60), eltern: i.eltern && ID.test(String(i.eltern)) ? String(i.eltern) : null, teil: Number.isInteger(i.teil) ? i.teil : null, gruppe: !!i.gruppe,
    abhaengig: Array.isArray(i.abhaengig) ? i.abhaengig.map(String).filter((x: string) => ID.test(x)) : [], angeheftet: !!i.angeheftet, niedrig: !!i.niedrig, uebernommen: !!i.uebernommen, eingespielt: i.eingespielt ? String(i.eingespielt) : null, direkt: !!i.direkt, zweig: typeof i.zweig === 'string' && /^[\w.\/-]{1,120}$/.test(i.zweig) ? i.zweig : null, commit: typeof i.commit === 'string' && /^[0-9a-f]{7,40}$/.test(i.commit) ? i.commit : null, revision: !!i.revision, profil: ['quick', 'standard', 'deep'].includes(i.profil) ? i.profil : null, profilRolle: typeof i.profilRolle === 'string' && i.profilRolle.length <= 90 ? i.profilRolle : null,
    tags: cleanTags(i.tags), paket: typeof i.paket === 'string' && pakete.some((k) => k.id === i.paket) ? i.paket : null,
    schwere: SCHWERE.includes(i.schwere) ? i.schwere : null, zu: i.zu && ID.test(String(i.zu)) ? String(i.zu) : null, chat: i.chat && CHAT.test(String(i.chat)) ? String(i.chat) : null,
    erstellt: String(i.erstellt || ''), geaendert: String(i.geaendert || ''), umgesetzt: i.umgesetzt ? String(i.umgesetzt) : null, fertig: i.fertig ? String(i.fertig) : null, schaetzung: i.schaetzung && typeof i.schaetzung === 'object' ? i.schaetzung : null, ...ladeSlices(i),
    ...(Array.isArray(i.laufnotizen) && i.laufnotizen.length ? { laufnotizen: cleanNotizen(i.laufnotizen) } : {}),
    fassung: Math.max(1, Math.round(Number(i.fassung)) || 1),
    ...(typeof i.kurz === 'string' && i.kurz.trim() ? { kurz: i.kurz.trim().replace(/\s+/g, ' ').slice(0, 300) } : {}),
    ...(typeof i.leitziel === 'string' && i.leitziel.trim() ? { leitziel: i.leitziel.trim().replace(/\s+/g, ' ').slice(0, 600) } : {}),
    ...(i.vorschlag && typeof i.vorschlag === 'object' ? { vorschlag: { grund: String(i.vorschlag.grund ?? '').slice(0, 600), von: String(i.vorschlag.von ?? 'hand').slice(0, 20), at: String(i.vorschlag.at ?? '') } } : {}),
    ...(i.pruefung ? { pruefung: cleanPruefkarte(i.pruefung) } : {}),
    ...(i.nachtPause && typeof i.nachtPause === 'object' && i.nachtPause.at ? { nachtPause: { at: String(i.nachtPause.at), grund: String(i.nachtPause.grund ?? '').slice(0, 600) } } : {}),
  }));
  const known = new Set(items.filter((i) => !i.gruppe).map((i) => i.id));
  const order = [...new Set(raw.order.map(String))].filter((x: any) => known.has(x)) as string[];
  for (const i of items) if (!i.gruppe && !order.includes(i.id)) order.push(i.id); // verlorene Einträge hinten anhängen
  return toreAufraeumen({ version: 1, next: Math.max(Number(raw.next) || 1, 1 + Math.max(0, ...items.map((i) => Number(i.id.slice(2))))), items, order, pakete, nextPaket: Math.max(Number(raw.nextPaket) || 1, 1 + Math.max(0, ...pakete.map((k) => Number(k.id.slice(2))))) }); // alte Tore, deren Slice schon «Passt» hat, halten nichts mehr auf
}

export function savePlan(folder: string, plan: Plan) {
  fs.mkdirSync(path.join(planDir(folder), 'vorhaben'), { recursive: true });
  const f = listFile(folder); const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, f);
}

const byId = (p: Plan, id: string) => { const i = p.items.find((x) => x.id === id); if (!i) throw new PlanError(404, 'Vorhaben nicht gefunden'); return i; };
const open = (i: Item) => i.status === 'offen' || i.status === 'bearbeitung';

// Prüft eine Reihenfolge gegen die harten Regeln. Liefert den Grund der ersten Verletzung oder null.
export function checkOrder(p: Plan, order: string[]): string | null {
  const real = p.items.filter((i) => !i.gruppe).map((i) => i.id).sort();
  if (order.length !== real.length || [...order].sort().join() !== real.join()) return 'Die Reihenfolge muss genau alle Vorhaben enthalten';
  const pos = new Map(order.map((id, k) => [id, k]));
  for (const i of p.items) {
    if (i.gruppe) continue;
    if (i.eltern && i.teil != null) {
      for (const j of p.items) {
        if (j.id !== i.id && j.eltern === i.eltern && j.teil != null && j.teil > i.teil && pos.get(j.id)! < pos.get(i.id)!)
          return `Teil ${j.teil} von «${titleOf(p, i.eltern)}» darf nicht vor Teil ${i.teil} stehen. Die Reihenfolge der Teile ist fest, sonst entstehen Platzhalter und Nacharbeit.`;
      }
    }
    for (const d of i.abhaengig) {
      const dep = p.items.find((x) => x.id === d); if (!dep || dep.gruppe) continue;
      if (open(i) && open(dep) && pos.get(dep.id)! > pos.get(i.id)!) return `«${i.titel}» hängt von «${dep.titel}» ab und muss danach stehen.`;
    }
  }
  return null;
}
const titleOf = (p: Plan, id: string) => p.items.find((x) => x.id === id)?.titel || id;

// Ein Vorhaben in Bearbeitung ist gesperrt, solange sein Prozess läuft: Verschieben erst nach Abschluss oder Abbruch.
export const runningIds = (p: Plan) => p.items.filter((i) => !i.gruppe && i.status === 'bearbeitung').map((i) => i.id);

export function reorder(p: Plan, order: string[], niedrig?: { ids?: unknown; wert?: unknown }) {
  const why = checkOrder(p, order); if (why) throw new PlanError(409, why);
  // Das laufende Vorhaben bleibt, wo es steht. Sonst rückt ein anderes an die erste Stelle und die Schleife startet
  // einen zweiten Prozess, während der erste noch arbeitet.
  const alt = new Map(p.order.map((id, k) => [id, k]));
  for (const id of runningIds(p)) {
    const war = alt.get(id); if (war == null || order.indexOf(id) === war) continue;
    throw new PlanError(409, 'Nr. ' + id.slice(2) + ' wird gerade bearbeitet und ist gesperrt. Verschieben geht erst, wenn der Prozess abgeschlossen oder abgebrochen ist.');
  }
  if (niedrig && Array.isArray(niedrig.ids)) {
    const ids = new Set(niedrig.ids.map(String).filter((x) => ID.test(x)));
    for (const i of p.items) {
      if (i.gruppe) continue;
      const teilGleich = i.eltern && [...ids].some((id) => p.items.find((x) => x.id === id)?.eltern === i.eltern);
      if (ids.has(i.id) || teilGleich) i.niedrig = niedrig.wert === true;
    }
  }
  p.order = order;
}

function cleanTitle(t: unknown): string { const s = String(t ?? '').trim().replace(/\s+/g, ' '); if (!s) throw new PlanError(400, 'Der Titel fehlt'); return s.slice(0, 200); }
function cleanChat(t: unknown): string | null { const s = String(t ?? ''); return CHAT.test(s) ? s : null; }
// Nachbesserung: der Bezug muss ein vorhandenes, einzelnes Vorhaben sein, das nicht verworfen ist
export function cleanZu(p: Plan, t: unknown): string | null {
  if (t == null || t === '') return null;
  const id = String(t); if (!ID.test(id)) throw new PlanError(400, 'Ungültiger Bezug');
  const x = p.items.find((i) => i.id === id); if (!x || x.gruppe) throw new PlanError(400, 'Eine Nachbesserung bezieht sich auf ein einzelnes Vorhaben');
  if (x.status === 'verworfen') throw new PlanError(409, 'Nr. ' + id.slice(2) + ' ist verworfen. Stelle es wieder her oder beschreibe die Sache als neues Vorhaben.');
  return id;
}
function cleanArea(t: unknown): string { return String(t ?? '').trim().replace(/\s+/g, ' ').slice(0, 60); }

export const template = (art: Art) => art === 'fehler'
  ? '## Was passiert ist\n\n\n## Was erwartet war\n\n\n## Schritte zum Nachstellen\n\n\n## Fehlertext oder Beobachtung\n\n\n## Abnahmekriterien\n\n'
  : '## Ziel\n\n\n## Warum\n\n\n## Hinweise zur Umsetzung\n\n\n## Abnahmekriterien\n\n';

export function createItem(folder: string, p: Plan, b: any): Item {
  if (p.items.length >= MAX_ITEMS) throw new PlanError(409, 'Die Liste ist voll (höchstens ' + MAX_ITEMS + ' Einträge)');
  const art: Art = ART.includes(b?.art) ? b.art : (() => { throw new PlanError(400, 'Art muss feature oder fehler sein'); })();
  const schwere: Schwere | null = art === 'fehler' ? (SCHWERE.includes(b?.schwere) ? b.schwere : 'stoert') : null;
  const t = now(); const zu = cleanZu(p, b?.zu);
  const it: Item = { id: 'v-' + p.next++, art, titel: cleanTitle(b?.titel), status: 'offen', bereich: cleanArea(b?.bereich), eltern: null, teil: null, gruppe: false, abhaengig: [], angeheftet: false, zu, chat: cleanChat(b?.chat), umgesetzt: null, schwere, erstellt: t, geaendert: t, fertig: null, schaetzung: null };
  p.items.push(it);
  if (zu) { const at = leadAt(p, p.order); p.order.splice(at, 0, it.id); } else p.order.push(it.id);
  const text = typeof b?.beschreibung === 'string' && b.beschreibung.trim() ? String(b.beschreibung).slice(0, MAX_DOC) : template(art);
  fs.mkdirSync(path.join(planDir(folder), 'vorhaben'), { recursive: true });
  fs.writeFileSync(docFile(folder, it.id), text, 'utf8');
  return it;
}

// Direktvorhaben: Änderung, die ein Chat selbst gemacht hat, ohne Einschätzung und ohne den Vorhabenweg.
// Sie steht sofort als umgesetzt in der Abnahme und ist für den Hauptzweig vorgemerkt (oder schon eingespielt).
export function createDirekt(folder: string, p: Plan, b: any, herkunft: { zweig: string | null; chatTitel: string }): Item {
  if (p.items.length >= MAX_ITEMS) throw new PlanError(409, 'Die Liste ist voll (höchstens ' + MAX_ITEMS + ' Einträge)');
  const art: Art = b?.art === 'fehler' ? 'fehler' : 'feature';
  const commit = typeof b?.commit === 'string' && /^[0-9a-f]{7,40}$/i.test(b.commit.trim()) ? b.commit.trim().toLowerCase().slice(0, 40) : null;
  if (commit) { const da = p.items.find((i) => i.direkt && i.commit && (i.commit.startsWith(commit) || commit.startsWith(i.commit))); if (da) throw new PlanError(409, 'Zu diesem Commit gibt es schon ein Vorhaben: Nr. ' + da.id.slice(2)); }
  const t = now(); const eingespielt = b?.eingespielt === true;
  const it: Item = { id: 'v-' + p.next++, art, titel: cleanTitle(b?.titel), status: 'umgesetzt', bereich: cleanArea(b?.bereich), eltern: null, teil: null, gruppe: false, abhaengig: [], angeheftet: false, zu: null, chat: cleanChat(b?.chat), umgesetzt: t, schwere: art === 'fehler' ? 'stoert' : null, erstellt: t, geaendert: t, fertig: null, schaetzung: null, direkt: true, uebernommen: true, eingespielt: eingespielt ? t : null, zweig: herkunft.zweig, commit };
  p.items.push(it); p.order.push(it.id);
  const text = String(b?.text ?? '').trim().slice(0, 4000);
  const dateien = Array.isArray(b?.dateien) ? b.dateien.map((x: unknown) => String(x).slice(0, 200)).slice(0, 30) : [];
  const doc = ['## Direkt aus dem Chat', '', 'Dieses Vorhaben wurde nicht eingeschätzt und lief nicht über den Vorhabenweg. Ein Chat hat die Änderung selbst gemacht.', '',
    '## Was geändert wurde', '', text || '(ohne Beschreibung)', '',
    '## Herkunft', '', '- Chat: ' + (herkunft.chatTitel || 'unbekannt'), '- Zweig: ' + (herkunft.zweig || 'Hauptzweig'), '- Commit: ' + (commit || 'nicht angegeben'), '- Stand: ' + (eingespielt ? 'schon eingespielt' : 'committet, für den Hauptzweig vorgemerkt'),
    ...(dateien.length ? ['', '## Dateien', '', ...dateien.map((d: string) => '- ' + d)] : []), '', '## Abnahmekriterien', '', '- Die Änderung verhält sich wie oben beschrieben.', ''].join('\n');
  fs.mkdirSync(path.join(planDir(folder), 'vorhaben'), { recursive: true });
  fs.writeFileSync(docFile(folder, it.id), doc, 'utf8');
  return it;
}
// Git-Zweig, aus dem ein vorgemerktes Vorhaben in den Hauptzweig kommt
export const zweigVon = (it: { id: string; zweig?: string | null }) => it.zweig || 'vorhaben/' + it.id;

// Einfügestelle für Nachbesserungen und vorgezogene Einträge: direkt hinter dem laufenden Vorhaben, sonst vor dem ersten offenen
function leadAt(p: Plan, order: string[]): number {
  const st = (id: string) => p.items.find((x) => x.id === id)?.status;
  const lastRunning = order.reduce((m, id, k) => (st(id) === 'bearbeitung' ? k : m), -1);
  if (lastRunning >= 0) return lastRunning + 1;
  const first = order.findIndex((id) => st(id) === 'offen');
  return first < 0 ? order.length : first;
}

// Warum ein offenes Vorhaben nicht starten kann, obwohl seine Voraussetzungen formal entschieden sind: ein früherer Teil oder eine
// Voraussetzung wurde verworfen und fehlt damit. Null, wenn nichts im Weg steht.
export function blockReason(p: Plan, it: Item): string | null {
  if (it.gruppe || !open(it)) return null;
  if (it.eltern && it.teil != null) {
    const v = p.items.find((j) => j.eltern === it.eltern && j.teil != null && j.teil < it.teil! && j.status === 'verworfen');
    const g = p.items.find((x) => x.id === it.eltern);
    // Bei einem Feature mit Slices ist ein verworfener Slice ein normaler Schnitt, die folgenden laufen weiter (S14).
    if (v && !g?.slices) return `Teil ${v.teil} von «${titleOf(p, it.eltern)}» wurde verworfen, die Grundlage fehlt`;
  }
  const d = it.abhaengig.map((x) => p.items.find((y) => y.id === x)).find((x) => x && !x.gruppe && x.status === 'verworfen');
  if (d) return `«${d.titel}» (Nr. ${d.id.slice(2)}) wurde verworfen, die Voraussetzung fehlt`;
  return null;
}

// Statuswechsel mit den harten Regeln: Teil k+1 erst nach Teil k, abhängige Vorhaben erst nach ihren Voraussetzungen.
export function setStatus(p: Plan, it: Item, to: Status) {
  if (!STATUS.includes(to)) throw new PlanError(400, 'Unbekannter Status');
  if (it.gruppe) throw new PlanError(400, 'Der Status eines aufgeteilten Features ergibt sich aus seinen Teilen');
  // Zwei Stufen der Abnahme: «umgesetzt» setzt der Orchestrator, wenn der Prüfer die Abnahmekriterien bestätigt hat; «fertig» wird es
  // mit der Bestätigung durch den Nutzer (Passt) oder mit der Übernahme des Release.
  // Aus «verworfen» geht es zurück in die Abnahme: das ist der Weg, ein versehentliches Verwerfen in der Abnahme rückgängig zu machen.
  if (to === 'umgesetzt' && it.status !== 'bearbeitung' && it.status !== 'verworfen') throw new PlanError(409, 'Umgesetzt wird nur, was in Bearbeitung ist');
  if (to === 'fertig' && it.status !== 'umgesetzt') throw new PlanError(409, 'Fertig wird ein Vorhaben erst, nachdem es umgesetzt wurde');
  if (to === 'bearbeitung') { const sp = torSperre(p, it); if (sp) throw new PlanError(409, sp); }
  if (to === 'bearbeitung' || to === 'fertig') {
    if (it.eltern && it.teil != null) {
      const vor = p.items.find((j) => j.eltern === it.eltern && j.teil != null && j.teil < it.teil! && !erledigt(j.status));
      const bl = blockReason(p, it); if (bl) throw new PlanError(409, 'Blockiert: ' + bl + '. Stelle das Verworfene wieder her oder verwirf auch dieses Vorhaben.');
      if (vor) throw new PlanError(409, `Teil ${vor.teil} von «${titleOf(p, it.eltern)}» ist noch nicht fertig. Die Teile werden der Reihe nach bearbeitet.`);
    }
    const bl2 = blockReason(p, it); if (bl2) throw new PlanError(409, 'Blockiert: ' + bl2 + '. Stelle das Verworfene wieder her oder verwirf auch dieses Vorhaben.');
    const dep = it.abhaengig.map((d) => p.items.find((x) => x.id === d)).find((x) => x && !x.gruppe && !erledigt(x.status));
    if (dep) throw new PlanError(409, `«${it.titel}» hängt von «${dep.titel}» ab, das noch nicht fertig ist.`);
  }
  it.status = to; it.geaendert = now();
  if (to === 'umgesetzt') it.umgesetzt = now();
  if (to === 'fertig') it.fertig = now(); else it.fertig = null;
  if (to === 'fertig' || to === 'verworfen') it.revision = false; // erledigt oder fallengelassen: keine Revision mehr
  if (to === 'offen' || to === 'bearbeitung') { it.umgesetzt = null; it.uebernommen = false; it.eingespielt = null; }
  torNachStatus(p, it, to, it.geaendert);
}
// Umgesetzte Vorhaben halten Nachfolgende nicht auf: für Reihenfolge und Abhängigkeit zählt umgesetzt wie fertig
const erledigt = (s: Status) => s === 'fertig' || s === 'umgesetzt' || s === 'verworfen';

export function updateItem(p: Plan, it: Item, b: any) {
  if (typeof b?.titel === 'string') it.titel = cleanTitle(b.titel);
  if (typeof b?.kurz === 'string') { const k = b.kurz.trim().replace(/\s+/g, ' ').slice(0, 300); it.kurz = k || undefined; }
  if (typeof b?.leitziel === 'string') { const l = b.leitziel.trim().replace(/\s+/g, ' ').slice(0, 600); it.leitziel = l || undefined; }
  if (typeof b?.bereich === 'string') it.bereich = cleanArea(b.bereich);
  if (typeof b?.angeheftet === 'boolean') it.angeheftet = b.angeheftet;
  if (typeof b?.revision === 'boolean') it.revision = b.revision;
  if (Array.isArray(b?.tags)) it.tags = cleanTags(b.tags);
  if (b && 'paket' in b) setPaket(p, b.paket ? String(b.paket) : null, [it.id]);
  if (b && 'profil' in b) { if (b.profil === null || b.profil === '') it.profil = null; else if (['quick', 'standard', 'deep'].includes(b.profil)) it.profil = b.profil; else throw new PlanError(400, 'Unbekanntes Profil'); }
  if (b && 'profilRolle' in b) { const r = b.profilRolle; if (r === null || r === '') it.profilRolle = null; else if (typeof r === 'string' && /^(?:[a-z0-9][a-z0-9._\-\/]{0,79}|copilot:[A-Za-z0-9._\-\/ ]{1,80}|claude-[a-z]+|gemini-[a-z]+)$/.test(r)) it.profilRolle = r; else throw new PlanError(400, 'Ungültige Rolle'); }
  if (it.art === 'fehler' && b?.schwere !== undefined) { if (!SCHWERE.includes(b.schwere)) throw new PlanError(400, 'Unbekannter Schweregrad'); it.schwere = b.schwere; }
  if (Array.isArray(b?.abhaengig)) {
    const ids = [...new Set(b.abhaengig.map(String))] as string[];
    for (const d of ids) { if (!ID.test(d) || d === it.id) throw new PlanError(400, 'Ungültige Abhängigkeit'); const x = byId(p, d); if (x.gruppe) throw new PlanError(400, 'Abhängigkeiten gehen auf einzelne Vorhaben oder Teile, nicht auf Sammelköpfe'); }
    const old = it.abhaengig; it.abhaengig = ids;
    // Zyklen verbieten: Von der neuen Voraussetzung darf man nicht zu diesem Vorhaben zurückkommen
    const seen = new Set<string>(); const stack = [...ids];
    while (stack.length) { const c = stack.pop()!; if (c === it.id) { it.abhaengig = old; throw new PlanError(409, 'Diese Abhängigkeit würde einen Kreis bilden'); } if (seen.has(c)) continue; seen.add(c); stack.push(...(p.items.find((x) => x.id === c)?.abhaengig || [])); }
    const why = checkOrder(p, p.order); if (why) { it.abhaengig = old; throw new PlanError(409, why + ' Verschiebe zuerst die Vorhaben in die richtige Reihenfolge.'); }
  }
  if (typeof b?.status === 'string' && b.status !== it.status) {
    const from = it.status; setStatus(p, it, b.status as Status);
    const grund = typeof b?.grund === 'string' ? b.grund.trim().slice(0, 500) : '';
    if (b.status === 'verworfen') addTalk(it, 'du', 'Verworfen' + (grund ? ': ' + grund : ''));
    else if (b.status === 'umgesetzt') addTalk(it, 'du', 'Umgesetzt, Abnahmekriterien vom Prüfer bestätigt');
    else if (b.status === 'fertig') addTalk(it, 'du', 'Als passend bestätigt');
    else if (from === 'verworfen') addTalk(it, 'du', 'Wiederhergestellt');
  }
  // Revision bei laufender Bearbeitung: das erneut eingeschätzte Vorhaben rückt an die erste Stelle der Warteschlange,
  // damit es nicht hinter allem anderen wartet. Läuft nichts, bleibt die Reihenfolge, wie sie war.
  if (b?.revision === true && it.status === 'offen') revisionNachVorn(p, it);
  it.geaendert = now();
}

// Revision nach vorn: nur wenn gerade ein Vorhaben bearbeitet wird, sonst bleibt die Reihenfolge unverändert.
// Feste Regeln (Teile eines Features, Abhängigkeiten) gehen vor: dann rückt das Vorhaben so weit nach vorn, wie es zulässig ist.
function revisionNachVorn(p: Plan, it: Item) {
  if (it.gruppe) return;
  const laeuft = p.order.some((id) => p.items.find((x) => x.id === id)?.status === 'bearbeitung');
  if (!laeuft) return;
  const rest = p.order.filter((id) => id !== it.id);
  for (let at = 0; at <= rest.length; at++) {
    const order = [...rest.slice(0, at), it.id, ...rest.slice(at)];
    if (!checkOrder(p, order)) { p.order = order; return; }
  }
}

// Aufteilen von Hand: Aus einem Feature entstehen mindestens zwei Teile mit fester Reihenfolge. Das Original wird zum Sammelkopf,
// der erste Teil übernimmt seine Dokumentation. Nur bei unfertigen Vorhaben ohne Teile.
export function splitItem(folder: string, p: Plan, it: Item, titles: unknown): Item[] {
  if (it.gruppe || it.eltern) throw new PlanError(409, 'Dieses Vorhaben ist schon aufgeteilt oder selbst ein Teil');
  if (it.art !== 'feature') throw new PlanError(409, 'Nur Features lassen sich aufteilen');
  if (it.status !== 'offen') throw new PlanError(409, 'Nur offene Vorhaben lassen sich aufteilen');
  const ts = (Array.isArray(titles) ? titles : []).map((t) => cleanTitle(t)); if (ts.length < 2 || ts.length > 8) throw new PlanError(400, 'Ein Feature wird in 2 bis 8 Teile aufgeteilt');
  if (p.items.length + ts.length > MAX_ITEMS) throw new PlanError(409, 'Die Liste wäre zu voll');
  const t = now(); const at = p.order.indexOf(it.id);
  const parts: Item[] = ts.map((titel, k) => ({ id: 'v-' + p.next++, art: 'feature' as Art, titel, status: 'offen' as Status, bereich: it.bereich, eltern: it.id, teil: k + 1, gruppe: false, abhaengig: k === 0 ? it.abhaengig.slice() : [], angeheftet: false, zu: null, chat: null, umgesetzt: null, schwere: null, erstellt: t, geaendert: t, fertig: null, schaetzung: null }));
  const old = docFile(folder, it.id); const oldText = fs.existsSync(old) ? fs.readFileSync(old, 'utf8') : template('feature');
  fs.writeFileSync(docFile(folder, parts[0].id), oldText, 'utf8');
  for (const q of parts.slice(1)) fs.writeFileSync(docFile(folder, q.id), template('feature'), 'utf8');
  for (const other of p.items) if (other.abhaengig.includes(it.id)) other.abhaengig = other.abhaengig.map((d) => (d === it.id ? parts[parts.length - 1].id : d)); // wer vom Ganzen abhing, hängt vom letzten Teil ab
  it.gruppe = true; it.abhaengig = []; it.geaendert = t; it.kurz = it.kurz || kurzAusText(oldText); p.items.push(...parts);
  p.order.splice(at, 1, ...parts.map((q) => q.id));
  return parts;
}

// Übernimmt bestätigte Entwürfe des Planers in die Liste. Teile einer Gruppe bekommen einen Sammelkopf und feste Reihenfolge,
// blockierende Fehler kommen nach den laufenden Vorhaben nach vorn, alles andere ans Ende. Verletzt die Einordnung eine Regel,
// ordnet ein stabiles topologisches Sortieren die neuen Einträge so, dass Abhängigkeiten und Teilreihenfolge gelten.
export function acceptDrafts(folder: string, p: Plan, drafts: Draft[], opts: { zu?: unknown; chat?: unknown } = {}): string[] {
  const zu = cleanZu(p, opts.zu); const chat = cleanChat(opts.chat);
  if (!drafts.length) throw new PlanError(400, 'Keine Einträge zum Übernehmen');
  const groups = new Map<string, number>(); drafts.forEach((d) => { if (d.gruppe) groups.set(d.gruppe, (groups.get(d.gruppe) || 0) + 1); });
  const extra = drafts.length + [...groups.values()].filter((n) => n >= 2).length;
  if (p.items.length + extra > MAX_ITEMS) throw new PlanError(409, 'Die Liste wäre zu voll (höchstens ' + MAX_ITEMS + ' Einträge)');
  const t = now(); const newIds: string[] = []; const gid = new Map<string, string>(); const partNo = new Map<string, number>();
  // Kurzzeile des Verbunds: der Einschätzer schreibt sie als gruppeKurz mit, sie gilt für alle Scheiben gleich.
  const gKurz = new Map<string, string>(); drafts.forEach((d) => { if (d.gruppe && d.gruppeKurz && !gKurz.has(d.gruppe)) gKurz.set(d.gruppe, d.gruppeKurz); });
  // Leitziel des Verbunds: derselbe Text bei allen Scheiben, die erste Fassung gilt.
  const gLeit = new Map<string, string>(); drafts.forEach((d) => { if (d.gruppe && d.leitziel && !gLeit.has(d.gruppe)) gLeit.set(d.gruppe, d.leitziel); });
  const made: Item[] = drafts.map((d, k) => {
    let eltern: string | null = null; let teil: number | null = null;
    if (d.gruppe && (groups.get(d.gruppe) || 0) >= 2) {
      if (!gid.has(d.gruppe)) {
        const g: Item = { id: 'v-' + p.next++, art: 'feature', titel: cleanTitle(d.gruppe), status: 'offen', bereich: cleanArea(d.bereich), eltern: null, teil: null, gruppe: true, abhaengig: [], angeheftet: false, zu: null, chat: null, umgesetzt: null, schwere: null, erstellt: t, geaendert: t, fertig: null, schaetzung: null };
        g.kurz = gKurz.get(d.gruppe) || kurzAusText(d.beschreibung || ''); const leit = gLeit.get(d.gruppe); if (leit) g.leitziel = leit; g.chat = chat; if (drafts.some((x) => x.gruppe === d.gruppe && x.slice?.happy)) g.slices = true; p.items.push(g); gid.set(d.gruppe, g.id);
      }
      eltern = gid.get(d.gruppe)!; teil = (partNo.get(d.gruppe) || 0) + 1; partNo.set(d.gruppe, teil);
    }
    const it: Item = { id: 'v-' + p.next++, art: d.art, titel: cleanTitle(d.titel), status: 'offen', bereich: cleanArea(d.bereich), eltern, teil, gruppe: false, abhaengig: [], angeheftet: false, zu: null, chat: null, umgesetzt: null, schwere: d.art === 'fehler' ? (d.schwere || 'stoert') : null, erstellt: t, geaendert: t, fertig: null, schaetzung: d.schaetzung };
    it.zu = zu; it.chat = chat; if (d.slice) it.slice = d.slice; it.tags = cleanTags(d.tags); it.paket = d.paket && p.pakete.some((x) => x.id === d.paket) ? d.paket : null; p.items.push(it); newIds[k] = it.id;
    fs.mkdirSync(path.join(planDir(folder), 'vorhaben'), { recursive: true });
    fs.writeFileSync(docFile(folder, it.id), d.beschreibung && d.beschreibung.trim() ? kennungenSetzen(d.beschreibung.slice(0, MAX_DOC)) : template(d.art), 'utf8');
    return it;
  });
  const existing = new Set(p.items.filter((i) => !made.includes(i) && !i.gruppe).map((i) => i.id));
  made.forEach((it, k) => {
    const deps = [...drafts[k].abhaengig.filter((x) => existing.has(x)), ...drafts[k].abhaengigNeu.map((n) => newIds[n]).filter((x) => x && x !== it.id)];
    it.abhaengig = [...new Set(deps)];
  });
  // Kreise unter den neuen Einträgen auflösen: Verweise, die zurück zu sich selbst führen, entfallen
  for (const it of made) {
    const seen = new Set<string>(); const stack = [...it.abhaengig];
    while (stack.length) { const c = stack.pop()!; if (c === it.id) { it.abhaengig = []; break; } if (seen.has(c)) continue; seen.add(c); stack.push(...(p.items.find((x) => x.id === c)?.abhaengig || [])); }
  }
  // Nachbesserungen und blockierende Fehler kommen direkt hinter das laufende Vorhaben, sonst vor das erste offene
  const lead = (it: Item) => !!it.zu || (it.art === 'fehler' && it.schwere === 'blockiert');
  const base = p.order.slice();
  const lastRunning = base.reduce((m, id, k) => (p.items.find((x) => x.id === id)?.status === 'bearbeitung' ? k : m), -1);
  const firstOffen = base.findIndex((id) => p.items.find((x) => x.id === id)?.status === 'offen');
  const at = lastRunning >= 0 ? lastRunning + 1 : firstOffen < 0 ? base.length : firstOffen;
  const front = made.filter(lead).map((x) => x.id); const back = made.filter((x) => !lead(x)).map((x) => x.id);
  let order = [...base.slice(0, at), ...front, ...base.slice(at), ...back];
  if (checkOrder(p, order)) order = [...base, ...made.map((x) => x.id)];
  if (checkOrder(p, order)) { // stabile Sortierung der neuen Einträge nach Abhängigkeiten und Teilreihenfolge
    const pending = made.map((x) => x.id); const placed = new Set(base); const out = base.slice();
    const ready = (id: string) => {
      const it = p.items.find((x) => x.id === id)!;
      if (it.abhaengig.some((d) => !placed.has(d) && made.some((m) => m.id === d))) return false;
      if (it.eltern && it.teil != null && made.some((m) => m.eltern === it.eltern && m.teil != null && m.teil < it.teil! && !placed.has(m.id))) return false;
      return true;
    };
    while (pending.length) { const k = pending.findIndex(ready); const id = pending.splice(k < 0 ? 0 : k, 1)[0]; placed.add(id); out.push(id); }
    order = out;
  }
  const why = checkOrder(p, order); if (why) throw new PlanError(409, why);
  p.order = order;
  return newIds;
}

// Gegenstück zum Aufteilen: Sind alle Teile noch offen und nichts davon begonnen, wird das Feature wieder ein einziges Vorhaben mit der
// alten Nummer. Die Beschreibungen der Teile werden in Reihenfolge untereinander übernommen, die Einschätzungen zusammengezählt.
export function mergeGroup(folder: string, p: Plan, g: Item): Item {
  if (!g.gruppe) throw new PlanError(409, 'Nur ein aufgeteiltes Feature lässt sich wieder zusammenfügen');
  const kids = p.items.filter((i) => i.eltern === g.id && !i.gruppe).sort((a, b) => (a.teil || 0) - (b.teil || 0));
  if (kids.length < 2) throw new PlanError(409, 'Es gibt keine Teile zum Zusammenfügen');
  const bad = kids.find((k) => k.status !== 'offen');
  if (bad) throw new PlanError(409, `Teil ${bad.teil} ist ${bad.status === 'verworfen' ? 'verworfen' : 'schon begonnen oder erledigt'}. Zusammenfügen geht nur, solange alle Teile offen sind.`);
  const ids = new Set(kids.map((k) => k.id));
  for (const o of p.items) if (!ids.has(o.id) && o.zu && ids.has(o.zu)) throw new PlanError(409, `Nr. ${o.id.slice(2)} ist eine Nachbesserung zu einem der Teile. Verwirf sie zuerst oder lege sie neu an.`);
  const posAll = p.order.map((id, k) => (ids.has(id) ? k : -1)).filter((k) => k >= 0);
  const docs = kids.map((k) => readDoc(folder, k.id).trim()).filter(Boolean);
  const text = kids.map((k, n) => `## Teil ${k.teil}: ${k.titel}\n\n${docs[n] ? docs[n].replace(/^#{1,2} /gm, '### ') : ''}`).join('\n\n').slice(0, MAX_DOC);
  const est = kids.map((k) => k.schaetzung).filter((e) => e && e.kosten && Array.isArray(e.schritte));
  let merged: any = null;
  if (est.length) {
    const sum = (f: (k: any) => number) => est.reduce((a, e) => a + (f(e.kosten) || 0), 0);
    const order = ['machbar', 'vorbehalt', 'unklar'];
    merged = {
      machbarkeit: est.map((e) => e.machbarkeit).sort((a, b) => order.indexOf(b) - order.indexOf(a))[0] || 'unklar',
      rueckmeldung: 'Aus ' + kids.length + ' Teilen zusammengefügt, die Einschätzung ist die Summe der Teile. Beschreibe eine Änderung, damit der Planer neu schätzt.',
      schritte: est.flatMap((e) => e.schritte),
      problemrisiko: Math.max(...est.map((e) => Number(e.problemrisiko) || 0)),
      kosten: { min: sum((c) => c.min), max: sum((c) => c.max), erw: sum((c) => c.erw), tokensMin: sum((c) => c.tokensMin), tokensMax: sum((c) => c.tokensMax), secMin: sum((c) => c.secMin), secMax: sum((c) => c.secMax), unbekannt: est.some((e) => e.kosten.unbekannt), gratis: est.every((e) => e.kosten.gratis) },
      planer: est[0].planer || 'Planer', at: now(),
    };
  }
  const first = posAll[0]; const t = now();
  p.order = p.order.filter((id) => !ids.has(id)); p.order.splice(first, 0, g.id);
  for (const o of p.items) if (ids.has(o.id) === false) o.abhaengig = [...new Set(o.abhaengig.map((d) => (ids.has(d) ? g.id : d)))].filter((d) => d !== o.id);
  g.abhaengig = [...new Set(kids[0].abhaengig)]; g.gruppe = false; g.status = 'offen'; g.schaetzung = merged; g.geaendert = t;
  const bereich = kids.find((k) => k.bereich)?.bereich; if (bereich && !g.bereich) g.bereich = bereich;
  p.items = p.items.filter((i) => !ids.has(i.id));
  fs.mkdirSync(path.join(planDir(folder), 'vorhaben'), { recursive: true });
  fs.writeFileSync(docFile(folder, g.id), text || template('feature'), 'utf8');
  for (const k of kids) { try { fs.rmSync(docFile(folder, k.id), { force: true }); } catch { /* Datei schon weg */ } }
  const why = checkOrder(p, p.order); if (why) throw new PlanError(409, why);
  return g;
}

// Übernahme des Release in main: alles, was umgesetzt ist, gilt als vom Nutzer abgenommen
export function releaseAll(p: Plan): string[] {
  const done: string[] = [];
  for (const i of p.items) if (!i.gruppe && i.status === 'umgesetzt') { setStatus(p, i, 'fertig'); addTalk(i, 'du', 'Mit der Übernahme in main als fertig abgenommen'); done.push(i.id); }
  return done;
}
// ---------- Abnahme: vormerken, gemeinsam einspielen, pruefen ----------
// Vorgemerkt heisst: der Zweig ist geprueft und soll beim naechsten Einspielen in den Hauptzweig.
// Zusammengefuehrt wird erst beim Einspielen, damit mehrere Vorhaben in einem Zug hineinkommen.
export function vormerken(p: Plan, it: Item, an: boolean) {
  if (it.gruppe) throw new PlanError(400, 'Ein aufgeteiltes Feature wird ueber seine Teile vorgemerkt');
  if (an && it.status !== 'umgesetzt') throw new PlanError(409, 'Vormerken laesst sich nur, was umgesetzt ist und auf die Abnahme wartet');
  if (it.eingespielt) throw new PlanError(409, 'Nr. ' + it.id.slice(2) + ' ist schon eingespielt. Es wartet nur noch auf dein «Passt».');
  it.uebernommen = !!an; it.geaendert = now();
}
// Alle Vorhaben, die fuer den Hauptzweig vorgemerkt sind und noch nicht in der laufenden App sind
export const vorgemerkt = (p: Plan) => p.items.filter((i) => !i.gruppe && i.status === 'umgesetzt' && i.uebernommen && !i.eingespielt).map((i) => i.id);
// Alle Vorhaben, die eingespielt sind und auf das «Passt» des Nutzers warten
export const eingespielte = (p: Plan) => p.items.filter((i) => !i.gruppe && i.status === 'umgesetzt' && !!i.eingespielt).map((i) => i.id);
// Nach dem Einspielen bleibt ein Vorhaben umgesetzt, bis der Nutzer «Passt» sagt; erst dann ist es fertig.
export function alsEingespielt(p: Plan, ids: string[], text = 'In die laufende App eingespielt') {
  const t = now(); let n = 0;
  for (const id of ids) { const it = p.items.find((x) => x.id === id); if (!it || it.gruppe) continue; it.uebernommen = true; it.eingespielt = t; it.geaendert = t; addTalk(it, 'du', text); n++; }
  return n;
}
// Ein Teil loest sich aus seinem Verbund und steht danach als eigenes Vorhaben in der Liste. Bleibt nur ein Teil uebrig,
// wird der Verbund aufgeloest: der uebrige Teil erbt Nummer und Verweise des Sammelkopfs.
export function loeseAusVerbund(folder: string, p: Plan, it: Item): Item {
  if (it.gruppe) throw new PlanError(400, 'Ein Sammelkopf laesst sich nicht herausloesen, nur einzelne Teile');
  if (!it.eltern) throw new PlanError(409, 'Dieses Vorhaben gehoert zu keinem Verbund');
  const g = p.items.find((x) => x.id === it.eltern);
  if (!g || !g.gruppe) throw new PlanError(409, 'Der Verbund zu diesem Vorhaben fehlt');
  const kids = p.items.filter((x) => x.eltern === g.id && !x.gruppe).sort((a, b) => (a.teil || 0) - (b.teil || 0));
  if (kids.length < 2) throw new PlanError(409, 'In diesem Verbund ist kein zweites Vorhaben, aus dem es sich loesen koennte');
  const t = now(); const titel = g.titel;
  it.eltern = null; it.teil = null; it.geaendert = t;
  const rest = kids.filter((k) => k.id !== it.id);
  if (rest.length === 1) {
    const r = rest[0]; r.eltern = null; r.teil = null; r.geaendert = t;
    for (const o of p.items) if (o.id !== g.id) o.abhaengig = [...new Set(o.abhaengig.map((d) => (d === g.id ? r.id : d)))].filter((d) => d !== o.id);
    p.items = p.items.filter((x) => x.id !== g.id); p.order = p.order.filter((x) => x !== g.id);
    try { fs.rmSync(docFile(folder, g.id), { force: true }); } catch { /* Datei schon weg */ }
    if (p.order.indexOf(r.id) < 0) p.order.push(r.id);
  } else {
    rest.forEach((k, n) => { if (k.teil !== n + 1) { k.teil = n + 1; k.geaendert = t; } });
  }
  const why = checkOrder(p, p.order); if (why) throw new PlanError(409, why);
  addTalk(it, 'du', 'Aus dem Verbund «' + titel + '» geloest, steht jetzt als eigenes Vorhaben');
  return it;
}

export { setPaket, createPaket, renamePaket, deletePaket, paketEinreihen } from './paketliste.ts';

// Niedrige Priorität: solche offenen Vorhaben stehen dauerhaft hinter allen anderen offenen und kommen erst dran, wenn sonst nichts mehr startbar ist.
// Was von einem niedrigen abhängt oder als späterer Teil desselben Features folgt, rutscht mit, weil die Reihenfolge fest ist.
export function lowIds(p: Plan): Set<string> {
  const low = new Set<string>(p.items.filter((i) => !i.gruppe && i.niedrig && open(i)).map((i) => i.id));
  for (let again = true; again;) {
    again = false;
    for (const i of p.items) {
      if (i.gruppe || !open(i) || low.has(i.id)) continue;
      const dep = i.abhaengig.some((d) => low.has(d));
      const spaeter = !!i.eltern && i.teil != null && p.items.some((j) => j.id !== i.id && j.eltern === i.eltern && j.teil != null && j.teil < i.teil! && low.has(j.id));
      if (dep || spaeter) { low.add(i.id); again = true; }
    }
  }
  return low;
}
export function prioOrder(p: Plan): string[] { const low = lowIds(p); return [...p.order.filter((id) => !low.has(id)), ...p.order.filter((id) => low.has(id))]; }

// Das nächste Vorhaben für den Orchestrator: das erste offene in der Reihenfolge, das nicht blockiert ist. Ein Fehler mit Schweregrad
// «blockiert» weiter hinten wird vorgezogen, und das steht dann sichtbar im Ergebnis, damit die Abweichung von der Liste nachvollziehbar ist.
export function nextItem(p: Plan): { id: string; vorgezogen: boolean; grund: string } | null {
  const byI = new Map(p.items.map((i) => [i.id, i]));
  const ready = prioOrder(p).map((id) => byI.get(id)!).filter((i) => i && i.status === 'offen' && !i.nachtPause && !blockReason(p, i));
  const canStart = (i: Item) => { try { setStatus(p, { ...i }, 'bearbeitung'); return true; } catch { return false; } }; // Probelauf an einer Kopie, die Liste bleibt unverändert
  const first = ready.find(canStart); if (!first) return null;
  if (!(first.art === 'fehler' && first.schwere === 'blockiert')) {
    const urgent = ready.find((i) => i.art === 'fehler' && i.schwere === 'blockiert' && canStart(i));
    if (urgent) return { id: urgent.id, vorgezogen: true, grund: `Nr. ${urgent.id.slice(2)} blockiert die Arbeit und wird vor Nr. ${first.id.slice(2)} bearbeitet` };
  }
  return { id: first.id, vorgezogen: false, grund: '' };
}

export function groupState(p: Plan, g: Item) {
  const kids = p.items.filter((i) => i.eltern === g.id && !i.gruppe).sort((a, b) => (a.teil || 0) - (b.teil || 0));
  const done = kids.filter((k) => k.status === 'fertig').length; const impl = kids.filter((k) => k.status === 'umgesetzt').length; const dropped = kids.filter((k) => k.status === 'verworfen').length;
  const status: Status = done + impl + dropped === kids.length ? (done + impl ? (impl ? 'umgesetzt' : 'fertig') : 'verworfen') : kids.some((k) => k.status === 'bearbeitung') || done + impl ? 'bearbeitung' : 'offen';
  return { total: kids.length, done, impl, status };
}

// Kurzzeile eines Verbunds aus seiner Dokumentation, solange niemand eine eigene Kurzzeile eingetragen hat.
function kurzVonDoc(folder: string | undefined, id: string): string {
  if (!folder) return '';
  try { return kurzAusText(readDoc(folder, id)); } catch { return ''; }
}

export function readDoc(folder: string, id: string): string {
  const f = docFile(folder, id); if (!fs.existsSync(f)) return '';
  return fs.readFileSync(f, 'utf8').replace(/^﻿/, '');
}
export function writeDoc(folder: string, p: Plan, id: string, text: unknown) {
  const it = byId(p, id);
  if (it.status === 'fertig' || it.status === 'umgesetzt') throw new PlanError(409, 'Umgesetzte und fertige Vorhaben sind gesperrt. Eine Änderung beschreibst du als Nachbesserung, das ist ein neuer Eintrag mit Bezug.');
  if (typeof text !== 'string') throw new PlanError(400, 'Text fehlt');
  if (Buffer.byteLength(text, 'utf8') > MAX_DOC) throw new PlanError(413, 'Die Dokumentation ist zu lang (höchstens ' + MAX_DOC / 1000 + ' KB)');
  // Von Hand geschriebene Beschreibung ist eine neue Fassung: die alte wandert ins Verzeichnis (S13)
  fassungen.archivieren(folder, it);
  fs.mkdirSync(path.join(planDir(folder), "vorhaben"), { recursive: true });
  fs.writeFileSync(docFile(folder, id), text, 'utf8');
  it.fassung = fassungen.fassungVon(it) + 1;
  if (it.vorschlag) fassungen.vorschlagWeg(folder, it);
  it.geaendert = now();
}

export function removeItem(folder: string, p: Plan, it: Item) {
  // Nur Einträge ohne Bezug löschen; sonst verwerfen. Verhindert hängende Verweise.
  const used = p.items.some((x) => x.id !== it.id && (x.abhaengig.includes(it.id) || x.eltern === it.id));
  if (used) throw new PlanError(409, 'Andere Vorhaben beziehen sich darauf. Setze es stattdessen auf «verworfen».');
  p.items = p.items.filter((x) => x.id !== it.id); p.order = p.order.filter((x) => x !== it.id);
  try { fs.rmSync(docFile(folder, it.id), { force: true }); } catch { /* Datei schon weg */ }
}

export function view(p: Plan, folder?: string) {
  const groups = p.items.filter((i) => i.gruppe).map((g) => ({ ...g, ...groupState(p, g), kurz: g.kurz || kurzVonDoc(folder, g.id) }));
  const byIdMap = new Map(p.items.map((i) => [i.id, i]));
  const ordered = prioOrder(p).map((id) => byIdMap.get(id)!).filter(Boolean);
  // Ältere Einschätzungen ohne Dauer bekommen sie aus den gespeicherten Schritten nachgerechnet
  for (const i of ordered) { const e = i.schaetzung; if (e?.kosten && e.kosten.secMax == null && Array.isArray(e.schritte)) { const [a, b] = secsOf(e.schritte, Number(e.problemrisiko) || 0); e.kosten.secMin = a; e.kosten.secMax = b; } }
  const blocked: Record<string, string> = {};
  for (const i of ordered) { const r = blockReason(p, i); if (r) blocked[i.id] = r; }
  const pos = new Map(p.order.map((id, k) => [id, k]));
  const pakete = p.pakete.map((k) => {
    const its = p.items.filter((i) => !i.gruppe && i.paket === k.id).sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
    const zaehlt = its.filter((i) => i.status !== 'verworfen');
    return { ...k, ids: its.map((i) => i.id), total: zaehlt.length, done: zaehlt.filter((i) => i.status === 'umgesetzt' || i.status === 'fertig').length, offen: its.filter((i) => i.status === 'offen').length };
  });
  return { items: ordered, groups, blocked, next: nextItem(p), niedrig: [...lowIds(p)], pakete, tagListe: TAG_LISTE, slicen: abgeleitet(p) };
}

// Kennzahlen für das Dashboard: Fortschritt der Vorhaben eines Projekts
export function summary(p: Plan) {
  const its = p.items.filter((i) => !i.gruppe && i.status !== 'verworfen');
  const feat = its.filter((i) => i.art === 'feature'); const open = its.filter((i) => i.status === 'offen' || i.status === 'bearbeitung');
  const est = open.reduce((a, i) => { const k = i.schaetzung?.kosten; if (k && k.secMax == null && Array.isArray(i.schaetzung.schritte)) { const [x, y] = secsOf(i.schaetzung.schritte, Number(i.schaetzung.problemrisiko) || 0); k.secMin = x; k.secMax = y; } return k ? { usd: a.usd + (k.erw || 0), tmin: a.tmin + (k.tokensMin || 0), tmax: a.tmax + (k.tokensMax || 0), smin: a.smin + (k.secMin || 0), smax: a.smax + (k.secMax || 0), unk: a.unk || !!k.unbekannt } : a; }, { usd: 0, tmin: 0, tmax: 0, smin: 0, smax: 0, unk: false });
  return { total: its.length, fertig: its.filter((i) => i.status === 'fertig').length, umgesetzt: its.filter((i) => i.status === 'umgesetzt').length, bearbeitung: its.filter((i) => i.status === 'bearbeitung').length, features: feat.length, featuresFertig: feat.filter((i) => i.status === 'fertig').length, fehlerOffen: open.filter((i) => i.art === 'fehler').length, ...est };
}

// Änderung an einem offenen Vorhaben nachtragen: seit S13 nicht mehr als angehängter Abschnitt, sondern als Vorschlag
// für die nächste Fassung. Punkte aus dem Text werden mit der Übernahme zu Abnahmekriterien.
export function appendChange(folder: string, p: Plan, it: Item, text: string) {
  if (it.gruppe) throw new PlanError(400, 'Ein aufgeteiltes Feature ändert man an seinen Teilen');
  assertChangeable(it);
  const { neu } = fassungen.einarbeiten(readDoc(folder, it.id), text);
  if (Buffer.byteLength(neu, 'utf8') > MAX_DOC) throw new PlanError(413, 'Die Dokumentation ist zu lang');
  fassungen.vorschlagMerken(folder, it, neu, { grund: text, von: 'aenderung' }); it.geaendert = now();
}
// Revision aus der Abnahme: erst nach dem Text des Nutzers kommt das Vorhaben zurück in die Liste; die Änderung an der Beschreibung liegt bis zur Übernahme als Vorschlag bereit.
export function revisionEinreichen(folder: string, p: Plan, it: Item, text: string, art: 'einschaetzung' | 'unzufrieden') {
  if (it.gruppe) throw new PlanError(400, 'Ein aufgeteiltes Feature ändert man an seinen Teilen');
  if (it.status !== 'umgesetzt') throw new PlanError(409, 'Eine Revision gibt es nur für Vorhaben in der Abnahme (umgesetzt)');
  const { neu } = fassungen.einarbeiten(readDoc(folder, it.id), text);
  if (Buffer.byteLength(neu, 'utf8') > MAX_DOC) throw new PlanError(413, 'Die Dokumentation ist zu lang');
  const artText = art === 'einschaetzung' ? 'Neue Einschätzung: ' : 'Unzufrieden mit der Abnahme: ';
  fassungen.vorschlagMerken(folder, it, neu, { grund: artText + text, von: 'revision' });
  addTalk(it, 'du', (art === 'einschaetzung' ? 'Revision, neue Einschätzung: ' : 'Revision, unzufrieden mit der Abnahme: ') + text);
  setStatus(p, it, 'offen'); it.revision = true; revisionNachVorn(p, it); it.geaendert = now();
}
export function addTalk(it: Item, wer: 'du' | 'planer', text: string) {
  if (!it.schaetzung) it.schaetzung = {};
  const t = Array.isArray(it.schaetzung.diskussion) ? it.schaetzung.diskussion : [];
  t.push({ wer, text: text.slice(0, 3000), at: now() }); it.schaetzung.diskussion = t.slice(-30);
}
export function assertChangeable(it: Item) {
  if (it.gruppe) throw new PlanError(400, 'Ein aufgeteiltes Feature ändert man an seinen Teilen');
  if (it.status === 'umgesetzt' || it.status === 'fertig' || it.status === 'verworfen') throw new PlanError(409, it.status === 'umgesetzt' ? 'Dieses Vorhaben ist in der Abnahme. Beschreibe die Revision (Knopf «Revision» oder «✗ Nicht erfüllt»), dann kommt es zurück in die Vorhabenliste.' : 'Dieses Vorhaben ist ' + (it.status === 'verworfen' ? 'verworfen' : 'fertig und gesperrt') + '. Beschreibe die Änderung als ' + (it.status === 'verworfen' ? 'neuen Eintrag' : 'Nachbesserung, das ist ein neuer Eintrag mit Bezug') + '.');
}
