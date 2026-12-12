// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import { type ChildProcess } from 'node:child_process';
import { vorarbeitHinweis } from './vorarbeit.ts';
import * as usage from '../usage.ts';
import * as rollen from '../rollen.ts';
import * as ll from '../litellm.ts';
import * as plan from '../plan.ts';
import type { Rueckfrage } from '../main.ts';
import * as planner from '../planner.ts';
import crypto from 'node:crypto';
import * as ablauf from '../ablauf.ts';
import fs from 'node:fs';
import path from 'node:path';
import * as auftrag from '../auftrag.ts';
import * as pruefung from '../pruefung.ts';
import type { Haupt } from '../main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// ---------- Abarbeiten der Vorhabenliste ----------
// Das Backend treibt die Schleife: nächstes Vorhaben aus plan.nextItem, je Vorhaben eine frische Orchestratorsitzung (Rezeptchat),
// Ende eines Laufs an SIGNAL=ERFOLG und plan/state.json erkannt, dann Status «umgesetzt» und Messung in plan/lernen.jsonl.
// Zustand nur im Speicher: nach einem Neustart steht die Schleife, ein Vorhaben in Bearbeitung zeigt «unterbrochen».
export type RunCur = { schritt?: string; stille?: number; itemId: string; chatId: string; start: number; netMs: number; waitMs: number; inTok: number; outTok: number; turns: number; other: boolean; modus?: 'direkt' | 'orchestrator' | 'ablauf';
  wer?: { rolle: string; abo: string | null; rueckfall: boolean; nachZugang?: boolean; t: number }[]; procs?: Set<ChildProcess>; activeSince?: number; wait?: { kind: 'fragen' | 'eskalation' | 'halt'; text: string } | null; revision?: string; driving?: boolean; ueberwacher?: number; ueberwacherRat?: string; ueberwacherLetzte?: string; ueberwacherAktiv?: boolean; prueferAus?: { at: number; grund: string }; stilleAbbruch?: { name: string; paket?: string; at: number }; wt?: { path: string; branch: string; base: string; baseCommit: string } };
// Wer im aktuellen Schritt arbeitet: Abo (dann dürfen für die Rolle keine LiteLLM Aufrufe erscheinen) oder LiteLLM mit dem zuletzt benutzten Modell laut Protokoll
export function werLiveRoh(c: RunCur): { text: string; art: 'abo' | 'litellm'; warn: string; ausweich: boolean; info: string; anbieter: string; modell?: string; kh?: string } | null {
  const e = c.wer && c.wer[c.wer.length - 1]; if (!e) return null;
  const seit = usage.seit(haupt.llDir(), e.t - 1000); const g = seit['rolle-' + e.rolle] || (seit[e.rolle] as any) || null;
  const kurz = (x: string) => x.replace(/^.*\//, '');
  if (e.abo) { const mod = e.abo.replace(/^.*, /, ''); const anbieter = e.abo.split(', ')[0]; if (e.nachZugang) return { text: mod.charAt(0).toUpperCase() + mod.slice(1), art: 'abo' as const, ausweich: true, info: e.abo + ', über dein Abo. Die Zugänge der Rolle hatten keinen Erfolg, deshalb hat das Abo übernommen.', warn: '', anbieter }; return { text: mod.charAt(0).toUpperCase() + mod.slice(1), art: 'abo', ausweich: false, info: e.abo + ', über dein Abo. Die genaue Versionsnummer meldet das Abo nicht.', warn: g ? 'Für diese Rolle erscheinen LiteLLM Aufrufe (' + g.req + ', Modell ' + g.modell + '), das Abo arbeitet vermutlich nicht allein.' : '', anbieter }; }
  let ausweich = e.rueckfall; let info = (e.rueckfall ? 'Rückfall: das Abo war nicht erreichbar. ' : '') + 'über LiteLLM, Rolle ' + rollen.anzeigeName('rolle-' + e.rolle) + '.';
  let anbieter = 'LiteLLM';
  if (g) {
    try {
      const v: any = ll.configView(haupt.llDir(), haupt.llMeta()); const r = v.ok && v.roles.find((x: any) => x.name === 'rolle-' + e.rolle);
      const kh = new Map<string, string>(); for (const n of ll.envNames(haupt.llDir())) { try { const k = ll.readEnvValue(haupt.llDir(), n); if (k) kh.set(usage.hashOf(k), n); } catch { /* */ } }
      const env = kh.get(g.kh) || ''; const acc: any[] = r?.accesses || [];
      const orders = [...new Set(acc.map((a: any, i: number) => a.order ?? i + 1))].sort((a: any, b: any) => a - b);
      const hit = acc.find((a: any) => usage.sameModel(a.model, g.modell) && (!env || a.keyEnv === env)) || acc.find((a: any) => usage.sameModel(a.model, g.modell));
      if (hit) { const n = orders.indexOf(hit.order ?? acc.indexOf(hit) + 1) + 1; if (n > 1) ausweich = true; info += n === 1 ? ' Hauptzugang (Stufe 1 von ' + orders.length + ').' : ' Ausweichzugang (Stufe ' + n + ' von ' + orders.length + ').'; anbieter = hit.providerLabel || ll.providerLabel(ll.providerOf(hit.model, hit.host)); }
    } catch { /* ohne Stufe */ }
    info += ' ' + g.req + ' Aufrufe in diesem Schritt.';
  }
  return { text: g ? kurz(g.modell) : '…', art: 'litellm', warn: '', ausweich, info, anbieter, modell: g ? String(g.modell) : '', kh: g ? String(g.kh || '') : '' };
}
// Anbieter eines Modells fuer den Reiter Lauf: Name des Anbieters und ob er lokal laeuft. Schluessel werden dabei nie gelesen oder ausgegeben.
export const LOKALE_ANBIETER = new Set(['ollama', 'hosted_vllm', 'vllm', 'lm_studio', 'llamacpp', 'sglang', 'local']);
export const lokalerHost = (h: string) => /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(h);
export function anbieterVon(modell: string, kh?: string, cfg?: any): { anbieter: string; lokal: boolean } {
  const ausModell = () => { const p = String(modell || '').split('/')[0]; return { anbieter: p ? ll.providerLabel(p) : '', lokal: LOKALE_ANBIETER.has(p) }; };
  if (!modell) return { anbieter: '', lokal: false };
  try {
    const v: any = cfg || ll.configView(haupt.llDir(), haupt.llMeta());
    const env = kh ? ll.envNames(haupt.llDir()).find((n) => { try { const k = ll.readEnvValue(haupt.llDir(), n); return !!k && usage.hashOf(k) === kh; } catch { return false; } }) || '' : '';
    const e = (v.entries || []).find((x: any) => usage.sameModel(x.model, modell) && (!env || x.keyEnv === env)) || (v.entries || []).find((x: any) => usage.sameModel(x.model, modell));
    if (!e) return ausModell();
    const acc = (v.accounts || []).find((a: any) => a.keyEnv === e.keyEnv);
    const p = ll.providerOf(String(e.model), String(e.host || ''));
    return { anbieter: acc?.providerLabel || ll.providerLabel(p), lokal: LOKALE_ANBIETER.has(p) || lokalerHost(String(e.host || '')) };
  } catch { return ausModell(); }
}
// Wer im aktuellen Schritt arbeitet, ergaenzt um den Anbieter und ob er lokal laeuft: Abo, lokales Modell oder Zugang mit Schluessel
export function werLive(c: RunCur): { text: string; art: 'abo' | 'litellm'; warn: string; ausweich: boolean; info: string; anbieter: string; lokal: boolean } | null {
  const w = werLiveRoh(c); if (!w) return null;
  if (w.art === 'abo') return { ...w, lokal: false };
  const a = w.modell ? anbieterVon(w.modell, w.kh) : { anbieter: '', lokal: false };
  const name = w.anbieter && w.anbieter !== 'LiteLLM' ? w.anbieter : (a.anbieter || 'LiteLLM');
  return { ...w, anbieter: name, lokal: a.lokal };
}
export type RunState = { active: boolean; stopAfter: boolean; stopNach: string | null; cur: RunCur | null; note: string; at: number; starting?: boolean };
export const runs = new Map<string, RunState>();
export const RS = (pid: string) => { let r = runs.get(pid); if (!r) { r = { active: false, stopAfter: false, stopNach: null, cur: null, note: '', at: 0 }; runs.set(pid, r); } return r; };
// Stopplinie: Die Abarbeitung hält an, sobald das Vorhaben «nach» erledigt ist. Ohne Angabe sitzt sie unter dem laufenden oder nächsten Vorhaben.
export const stopLinie = (pid: string): { an: boolean; nach: string | null } => { try { const j = JSON.parse(haupt.db.getSetting('planStopLinie.' + pid) || '{}'); return { an: j.an !== false, nach: typeof j.nach === 'string' && j.nach ? j.nach : null }; } catch { return { an: true, nach: null }; } };
export const setStopLinie = (pid: string, v: { an: boolean; nach: string | null }) => haupt.db.setSetting('planStopLinie.' + pid, JSON.stringify(v));
// Eine Stopplinie gehört hinter ein offenes Vorhaben. Rutscht das Ziel weg (erledigt, verworfen, verschwunden),
// fällt die Linie auf «automatisch» zurück. Früher wies der Server den Wunsch dann mit einer Fehlermeldung ab;
// der Schalter war im ganzen Projekt nicht mehr bedienbar, auch das Abschalten nicht.
export const linieWaehlen = (items: plan.Item[], v: { an?: unknown; nach?: unknown }): { an: boolean; nach: string | null } => {
  const nach = v.nach ? String(v.nach) : null;
  const passt = !!nach && items.some((x) => x.id === nach && !x.gruppe && (x.status === 'offen' || x.status === 'bearbeitung'));
  return { an: v.an !== false, nach: passt ? nach : null };
};
export const stopZiel = (pid: string): string | null => {
  const p = haupt.db.project(pid); if (!p) return null; const sl = stopLinie(pid); if (!sl.an) return null;
  const pl = plan.loadPlan(p.folder); const offen = (x: plan.Item) => !x.gruppe && (x.status === 'offen' || x.status === 'bearbeitung');
  const cand = sl.nach ? pl.items.find((x) => x.id === sl.nach && offen(x)) : null; if (cand) return cand.id;
  const lauf = pl.items.find((x) => x.status === 'bearbeitung' && !x.gruppe); return lauf?.id || plan.nextItem(pl)?.id || null;
};
export const setNote = (pid: string, note: string) => { const r = RS(pid); r.note = note; r.at = Date.now(); haupt.broadcast({ type: 'plan', projectId: pid }); };
// Rückfragen des Planers für Laien: ein Modell übersetzt sie in Alltagssprache mit wenigen klaren Antworten und einer Empfehlung. Schlägt das fehl, bleibt der Rohtext.
export async function fragenErklaeren(folder: string, itemId: string, fragen: string[]): Promise<Rueckfrage | null> {
  try {
    const cx = await haupt.plannerContext(); const ri = haupt.einschaetzerRolle(cx.roles); if (!ri) return null;
    const it = plan.loadPlan(folder).items.find((x) => x.id === itemId);
    const msgs = [
      { role: 'system', content: 'Du übersetzt technische Rückfragen eines Planungsagenten für einen Menschen ohne Fachwissen. Antworte ausschließlich mit JSON: {"fragen":[{"frage":"...","warum":"...","optionen":[{"text":"...","empfohlen":true oder false}]}]}. Regeln: Alltagssprache, keine Dateinamen, Funktionsnamen oder Fachbegriffe, wenn sie sich vermeiden lassen. "frage" ist ein einzelner verständlicher Satz. "warum" ist ein Satz und sagt, was die Antwort für das Ergebnis ändert. Gib 2 bis 3 klare, sich ausschließende Antworten, genau eine davon mit empfohlen true (die einfachere und sicherere). Keine Option für "etwas anderes", die Oberfläche bietet ein Freitextfeld. Fasse Fragen zusammen, die dasselbe meinen. Höchstens 3 Fragen.' },
      { role: 'user', content: 'Vorhaben: ' + (it?.titel || itemId) + '\n\nFragen des Planers:\n' + fragen.map((q, i) => (i + 1) + '. ' + q).join('\n') },
    ];
    const j = planner.extractJson(await haupt.plannerChat(cx.key, ri.name, msgs));
    const fs_ = (Array.isArray(j?.fragen) ? j.fragen : []).slice(0, 3).map((f: any, i: number) => {
      const os = (Array.isArray(f?.optionen) ? f.optionen : []).map((o: any) => ({ text: String(o?.text || '').trim().slice(0, 300), empfohlen: o?.empfohlen === true })).filter((o: any) => o.text).slice(0, 4);
      let seen = false; const optionen = os.map((o: any, k: number) => { const e = o.empfohlen && !seen; if (e) seen = true; return { id: 'o' + (k + 1), text: o.text, empfohlen: e }; });
      return { id: 'q' + (i + 1), frage: String(f?.frage || '').trim().slice(0, 400), warum: String(f?.warum || '').trim().slice(0, 400), optionen };
    }).filter((f: any) => f.frage && f.optionen.length >= 2);
    return fs_.length ? { id: crypto.randomUUID(), fragen: fs_ } : null;
  } catch { return null; }
}
// Stillewächter für Goose Kindprozesse: Aktivität = neuer LiteLLM Eintrag oder geänderte Datei im Worktree. Ein laufender Modellaufruf steht erst nach seinem Ende im Protokoll,
// deshalb bedeutet lange Stille: Aufruf hängt oder das Modell läuft in eine Endlosschleife. Nach 4 Minuten Warnung, nach 8 Minuten wird der Schritt beendet.
export const STILLE_WARN = 240;
 export const STILLE_KILL = 480;
export function waechter(pid: string, c: RunCur, wtPath: string, label: string, bremse?: () => string | null): ablauf.Watch {
  const t0 = Date.now(); c.schritt = label; c.stille = 0;
  return {
    quietKillMs: STILLE_KILL * 1000,
    // Schleifenbremse (Meta-Harness, Aufgabe 8): Sie meldet im Takt dieses Wächters einen Grund, dann endet der Schritt.
    ...(bremse ? { abbruch: bremse } : {}),
    last: async () => {
      let last = Math.max(t0, usage.lastTs(haupt.llDir(), t0 - 2000));
      try { const st = await haupt.git(wtPath, ['status', '--porcelain', '-z', '--untracked-files=all']); for (const e of st.split('\0')) { const f = e.slice(3).trim(); if (!f) continue; try { last = Math.max(last, fs.statSync(path.join(wtPath, f)).mtimeMs); } catch { /* gelöscht */ } } } catch { /* kein Worktree */ }
      return last;
    },
    onTick: (q) => { const was = c.stille || 0; c.stille = q; if ((q >= STILLE_WARN) !== (was >= STILLE_WARN) || q >= STILLE_WARN) { setNote(pid, q >= STILLE_WARN ? '⚠ ' + label + ': seit ' + Math.round(q / 60) + ' Min keine Aktivität, Abbruch bei ' + Math.round(STILLE_KILL / 60) + ' Min' : 'Arbeitet an ' + label); } else haupt.broadcast({ type: 'plan', projectId: pid }); },
  };
}
export function lastTurnText(chatId: string): string {
  const ev = haupt.L(chatId).events; const parts: string[] = [];
  for (let i = ev.length - 1; i >= 0; i--) { const e = ev[i]; if (e.sessionUpdate === 'user_message_chunk') break; if (e.sessionUpdate === 'agent_message_chunk' && e.content?.type === 'text') parts.unshift(e.content.text); }
  return parts.join('');
}
export const direktInfo = (folder: string, wtPath: string): auftrag.DirektInfo => ({ arbeitsordner: wtPath, schutz: pruefung.schutzHinweis(folder) + vorarbeitHinweis(folder, wtPath) });
