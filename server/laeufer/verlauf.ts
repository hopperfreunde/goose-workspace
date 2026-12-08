// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import * as bericht from '../bericht.ts';
import * as chatstil from '../chatstil.ts';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as plan from '../plan.ts';
import { type Chat } from '../db.ts';
import * as profile from '../profile.ts';
import type { Haupt } from '../main.ts';
import type { Urteil } from './urteil.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// ---------- Arbeitsverlauf: ein Chat je Projekt, in dem der Ablauf als Code seine Schritte zeigt und Rückfragen beantwortet werden ----------
// Der Chat hat keine Goose Sitzung. Ereignisse liegen in plan/lauf/verlauf.jsonl und werden wie Antworten im Chat angezeigt.
export const ablaufChats = new Map<string, string>();
 // chatId -> projectId
// Offene Rueckfrage «in welchem Projekt soll das Vorhaben arbeiten?» je Arbeitsverlauf. Wird beim Umzug eines Vorhabens
// in das Projekt mit dem Code gebraucht, wenn der Projektordner selbst keinen Code enthaelt.
export const zielFragen = new Map<string, { pid: string; itemId: string; zielPid: string; ja: string }>();
export function ablaufChat(pid: string): string {
  const old = haupt.db.getSetting('ablaufChat.' + pid); const oc = old ? haupt.db.chat(old) : null;
  if (oc && !oc.deleted_at) return oc.id;
  const p = haupt.db.project(pid)!; const c = haupt.db.addChat(pid, false, p.folder); haupt.db.setTitle(c.id, 'Arbeitsverlauf'); haupt.db.setSetting('ablaufChat.' + pid, c.id); ablaufChats.set(c.id, pid);
  haupt.L(c.id).loaded = true; haupt.broadcast({ type: 'reload' });
  setTimeout(() => post(pid, 'Hier erscheint, was die Vorhabenliste abarbeitet: je Vorhaben ein Abschnitt mit Plan, Paketen, Prüfung und Ergebnis. Rückfragen beantwortest du im Eingabefeld unten.'), 0);
  return c.id;
}
// Drei Urteile statt zwei: PASS nur mit Maschinenbeleg, UNGEPRUEFT wenn nichts bewiesen werden konnte (blockiert nicht,
// kennzeichnet aber ehrlich), FAIL wenn ein Kriterium widerlegt ist. Siehe laeufer/urteil.ts.
export type Pruefung = { urteil: Urteil; text: string; info?: bericht.PruefInfo; einwand?: boolean };
// Regler für Prüferberichte: Schalter «Regler auch für Prüferberichte» (Standard an), sonst die mittlere Stufe
export function berichtRegler() { return haupt.db.getSetting('berichtRegler') === 'off' ? { fach: 50, laenge: 50 } : chatstil.lesen(haupt.db); }
export const verlaufFile = (folder: string) => path.join(folder, 'plan', 'lauf', 'verlauf.jsonl');
// ---------- Gegliederter Arbeitsverlauf (Schritt S7) ----------
// Der Lauf schreibt weiter freien Text. Damit die Anzeige gliedern kann, bekommt jedes Ereignis zusätzlich
// ein paar Felder: Vorhaben, Phase, Paket, Status und Kennzahlen. Fehlen sie, leitet post() sie aus dem Text ab;
// alte Einträge in verlauf.jsonl ohne Felder zeigt die Oberfläche in der bisherigen Form.
export type VerlaufPhase = 'Auftrag' | 'Planung' | 'Umsetzung' | 'Prüfung' | 'Ergebnis';
export type VerlaufMeta = {
  vorhaben?: string; phase?: VerlaufPhase; paket?: string;
  status?: 'ok' | 'run' | 'wait' | 'fail' | 'info';
  kennzahlen?: [string, string][]; roh?: string; meilenstein?: boolean;
};
// Zuletzt begonnenes Vorhaben je Projekt: die Zeilen danach nennen oft nur noch die Paketkennung.
const letztes = new Map<string, { vorhaben: string; phase?: VerlaufPhase }>();

const statusVon = (z: string): VerlaufMeta['status'] => z === '✓' ? 'ok' : (z === '✕' || z === '✗') ? 'fail' : (z === '⚠' || z === '⏸' || z === '❓') ? 'wait' : (z === '…' || z === '▶') ? 'run' : 'info';

// Wohin eine Zeile gehört. Reihenfolge zählt: «Maschinelle Prüfung» vor dem allgemeinen Wort «Paket».
function phaseVon(t: string, alt?: VerlaufPhase): VerlaufPhase | undefined {
  if (/Maschinelle Prüfung|Prüfer|Abnahmekriteri/i.test(t)) return 'Prüfung';
  if (/Alle Pakete erledigt|zusammenfassung|Profil .*ein Agent/i.test(t)) return 'Ergebnis';
  if (/wird umgesetzt|Integrationszweig übernommen|blockiert|ließ sich nicht starten|Eskalation/i.test(t)) return 'Umsetzung';
  if (/Planer|Plan mit|Planung|Paket(e)? ohne Codeänderung|Import scheiterte/i.test(t)) return 'Planung';
  return alt;
}

// Technische Angaben stehen im Text oft als JSON. Daraus werden Kapseln; der rohe Text bleibt für «Details».
const LABEL: Record<string, string> = { branch: 'Zweig', zweig: 'Zweig', base: 'Basis', basis: 'Basis', commit: 'Commit', commits: 'Commits', dateien: 'Dateien', files: 'Dateien', geaendert: 'Geändert', lines: 'Zeilen', zeilen: 'Zeilen', tests: 'Tests', urteil: 'Urteil', dauer: 'Dauer', tokens: 'Tokens' };
function kennzahlenVon(text: string): { kennzahlen?: [string, string][]; roh?: string } {
  const i = text.indexOf('{'); const j = text.lastIndexOf('}'); if (i < 0 || j <= i) return {};
  const roh = text.slice(i, j + 1); let o: any; try { o = JSON.parse(roh); } catch { return {}; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const k: [string, string][] = [];
  for (const [key, val] of Object.entries(o)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) continue;
    let w = Array.isArray(val) ? (val.length <= 3 ? val.map(String).join(', ') : val.length + ' Stück') : String(val ?? '');
    if (w.length > 70) w = w.slice(0, 67) + '…';
    k.push([LABEL[key.toLowerCase()] || key, w]);
  }
  return k.length ? { kennzahlen: k, roh } : { roh };
}

// Leitet die Felder aus dem Text ab und merkt sich das Vorhaben für die folgenden Zeilen.
export function deuten(pid: string, text: string): VerlaufMeta {
  const z = (text.trim()[0] || '');
  const meta: VerlaufMeta = { status: statusVon(z) };
  const kopf = /Nr\.\s*(\d{1,4})\s*·\s*([^\n]+)/.exec(text);
  if (kopf) { const v = 'Nr. ' + kopf[1] + ' · ' + kopf[2].trim().replace(/\s+/g, ' '); letztes.set(pid, { vorhaben: v }); meta.vorhaben = v; meta.phase = 'Auftrag'; }
  const vor = letztes.get(pid); if (!meta.vorhaben && vor) meta.vorhaben = vor.vorhaben;
  const phase = phaseVon(text, meta.phase || vor?.phase);
  if (phase) meta.phase = phase;
  if (vor && meta.phase) vor.phase = meta.phase;
  const pak = /^[^\w\s]+\s+(?:[^ ]+\s)?((?:P|PK)\d{1,3})\b/.exec(text); if (pak) meta.paket = pak[1];
  Object.assign(meta, kennzahlenVon(text));
  meta.meilenstein = meta.status !== 'run' || z === '▶';
  return meta;
}

// In den Verlauf schreibt nur der Ablauf. Eigene Nachrichten gehören in die Leiste über dem Eingabefeld
// (letzteEingabe) und nicht als Sprechblase in den Verlauf; darum nimmt post() keinen Nutzertext mehr an.
export function post(pid: string, text: string, felder?: VerlaufMeta) {
  const p0 = haupt.db.project(pid);
  const meta = p0 ? { ...deuten(pid, text), ...(felder || {}) } : null;
  const p = haupt.db.project(pid); if (!p) return; const chatId = ablaufChat(pid);
  const ev = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '\n\n' + text }, messageId: 'abl-' + crypto.randomUUID(), ts: Date.now(), ...(meta ? { meta } : {}), ...haupt.tokFelder(pid, 'agent') }; // Absatz davor, damit Überschriften als solche erscheinen, auch wenn die Anzeige Antworten zusammenfasst
  const l = haupt.L(chatId); l.events.push(ev); haupt.trimEvents(l.events);
  haupt.broadcast({ type: 'event', chatId, ev });
  try { fs.mkdirSync(path.dirname(verlaufFile(p.folder)), { recursive: true }); fs.appendFileSync(verlaufFile(p.folder), JSON.stringify(ev) + '\n', 'utf8'); } catch { /* Anzeige reicht */ }
}
// Die letzte eigene Nachricht liegt neben dem Verlauf: sie ist nur Anzeige über dem Eingabefeld und
// übersteht so einen Neustart, ohne dass eine Sprechblase in den Verlauf geschrieben wird.
export const eingabeFile = (folder: string) => path.join(folder, 'plan', 'lauf', 'eingabe.json');
export function setzeEingabe(pid: string, eintrag: any) {
  const p = haupt.db.project(pid); if (!p) return;
  const chatId = ablaufChat(pid); haupt.L(chatId).letzteEingabe = eintrag;
  try { fs.mkdirSync(path.dirname(eingabeFile(p.folder)), { recursive: true }); fs.writeFileSync(eingabeFile(p.folder), JSON.stringify(eintrag), 'utf8'); } catch { /* Anzeige reicht */ }
  haupt.pushChat(chatId);
}
export function loadVerlauf(chatId: string) {
  const pid = ablaufChats.get(chatId); const p = pid ? haupt.db.project(pid) : null; const l = haupt.L(chatId); if (!p || l.loaded) return;
  l.events = []; try { for (const ln of fs.readFileSync(verlaufFile(p.folder), 'utf8').split(/\r?\n/).slice(-800)) { if (ln.trim()) { try { const ev = JSON.parse(ln); if (ev.sessionUpdate === 'user_message_chunk') continue; // alte Einträge: eigene Nachrichten gehören nicht in den Verlauf
    if (ev.sessionUpdate === 'agent_message_chunk' && ev.content?.text) { let t = String(ev.content.text).replace(/^\s*### /, ''); if (!t.startsWith('\n\n')) t = '\n\n' + t; ev.content.text = t; } l.events.push(ev); } catch { /* */ } } } } catch { /* noch leer */ }
  if (!l.letzteEingabe) { try { const e = JSON.parse(fs.readFileSync(eingabeFile(p.folder), 'utf8')); if (e && String(e.text || '')) l.letzteEingabe = e; } catch { /* noch keine Nachricht */ } }
  l.loaded = true;
}
// Frühere Läufe der Vorhabenliste als eigener Chat (Orchestratorchat oder Direktlauf vor dem Arbeitsverlauf): Titel «Nr. N · …» mit Rezept oder Worktree
export const runTitles = new Map<string, { m: number; t: Set<string> }>();
export function planTitles(pid: string | null): Set<string> {
  const p = pid ? haupt.db.project(pid) : null; if (!p) return new Set();
  const f = path.join(p.folder, 'plan', 'vorhaben.json'); let m = 0; try { m = fs.statSync(f).mtimeMs; } catch { return new Set(); }
  const c = runTitles.get(p.id); if (c && c.m === m) return c.t;
  let t = new Set<string>(); try { t = new Set(plan.loadPlan(p.folder).items.map((i) => 'Nr. ' + i.id.slice(2) + ' · ' + i.titel)); } catch { /* */ }
  runTitles.set(p.id, { m, t }); return t;
}
export const isRunChat = (c: Chat) => /^Nr\. \d+ · /.test(c.title) && (!!c.recipe || /\.wt[\\/]/.test(c.folder) || planTitles(c.project_id).has(c.title));
export const steuerung = () => (haupt.db.getSetting('planSteuerung') === 'rezept' ? 'orchestrator' : 'ablauf') as 'orchestrator' | 'ablauf';
export const wegOf = (it: { schaetzung?: any; profil?: string | null }) => (profile.wegVon(profile.effektiv(it)) === 'direkt' ? 'direkt' : steuerung());
export const withWeg = (v: ReturnType<typeof plan.view>) => ({ ...v, items: v.items.map((i) => ({ ...i, weg: wegOf(i), profilEff: profile.effektiv(i), profilVorschlag: profile.vorschlag(i), profilGrund: profile.grund(i) })) });
