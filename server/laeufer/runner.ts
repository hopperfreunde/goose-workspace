// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import { RS, stopLinie, stopZiel, werLive, runs, setNote, setStopLinie, lastTurnText, type RunCur, direktInfo, waechter, STILLE_KILL, fragenErklaeren } from './zustand.ts';
import * as plan from '../plan.ts';
import path from 'node:path';
import fs from 'node:fs';
import { ablaufChat, post, zielFragen, steuerung, type Pruefung } from './verlauf.ts';
import * as ablauf from '../ablauf.ts';
import * as profile from '../profile.ts';
import { type Chat } from '../db.ts';
import * as auftrag from '../auftrag.ts';
import { verify, berichtPosten, measure } from './pruefen.ts';
import * as ziel from '../ziel.ts';
import crypto from 'node:crypto';
import * as kontext from '../kontext.ts';
import * as planregeln from '../planregeln.ts';
import * as pruefung from '../pruefung.ts';
import * as projektstand from '../projektstand.ts';
import * as zugang from '../zugang.ts';
import * as rollen from '../rollen.ts';
import * as leiter from '../leiter.ts';
import * as eingabe from './eingabe.ts';
import { artVon, grundVon, type Art } from './abnahmefehler.ts';
import * as pruefbefehl from './pruefbefehl.ts';
import * as torwaechter from './torwaechter.ts';
import type { Haupt } from '../main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Ohne Rückfragen: der Agent entscheidet alles selbst. Der frühere Schalter «Rückfragen als Karte» (karten) gilt weiter.
const ohneFragen = () => { const n = haupt.db.getSetting('ohneRueckfragen'); return n !== null ? n === 'on' : haupt.db.getSetting('karten') === 'off'; };
// Zusammengeführt wird nach einem fertigen Lauf, wenn «Lokal automatisch mergen» an ist (Einstellungen, Git und Merge;
// derselbe Schalter steht auch im Automodus Menü). Der frühere Automodus hatte das zusätzlich gesperrt.
const mergeErlaubt = () => haupt.db.getSetting('autoMerge') !== 'off';
const mergeAus = () => 'automatischer Merge aus';

// Der Auftragstext kommt aus einem gemeinsamen Baustein (server/auftrag.ts): Beschreibung, Slice Kontext,
// Einschaetzung, Schutzhinweis und Gedaechtniszeile sind damit in Ablauf und Direktlauf gleich.

export const runner = {
  view(pid: string) {
    const r = RS(pid); const c = r.cur;
    const vid = haupt.db.getSetting('ablaufChat.' + pid); const verlauf = vid && haupt.db.chat(vid) && !haupt.db.chat(vid)!.deleted_at ? vid : null;
    return { verlauf, active: r.active, stopAfter: r.stopAfter, stopLinie: { ...stopLinie(pid), ziel: stopZiel(pid) }, note: r.note, at: r.at, stopOnDev: haupt.db.getSetting('planStopOnDev') === 'on', devFactor: Number(haupt.db.getSetting('planDevFactor')) || 1.5,
      cur: c && (c.modus === 'ablauf' || (c.modus === 'direkt' && !!c.procs)) ? { itemId: c.itemId, chatId: c.chatId, start: c.start, netMs: c.netMs + (c.activeSince ? Date.now() - c.activeSince : 0), turns: c.turns, waiting: !!c.wait || !c.driving, schritt: c.schritt, stille: c.stille, wer: werLive(c) } : c && { itemId: c.itemId, chatId: c.chatId, start: c.start, netMs: c.netMs + (haupt.L(c.chatId).prompting ? Date.now() - haupt.L(c.chatId).promptStart - haupt.L(c.chatId).waitMs - (haupt.L(c.chatId).waitSince ? Date.now() - haupt.L(c.chatId).waitSince : 0) : 0), turns: c.turns, waiting: !haupt.L(c.chatId).prompting, schritt: c.schritt, stille: c.stille } };
  },
  isRunChat(chatId: string) { for (const r of runs.values()) if (r.cur?.chatId === chatId) return true; return false; },
  // Laufen während eines Laufs andere Chats, ist die Messung über LiteLLM nicht mehr eindeutig diesem Vorhaben zuzuordnen
  notePrompt(chatId: string) { for (const [pid, r] of runs) { if (!r.cur) continue; if (r.cur.chatId !== chatId) r.cur.other = true; else if (r.cur.turns > 0) setNote(pid, 'Arbeitet weiter an Nr. ' + r.cur.itemId.slice(2)); } },
  async start(pid: string) {
    const r = RS(pid);
    // Ein Klick auf «Abarbeiten» darf nie ins Leere laufen. Steht noch ein Lauf im Speicher, dessen Vorhaben gar nicht mehr
    // in Bearbeitung ist (etwa nach einem Absturz oder weil der Lauf woanders beendet wurde), ist der Lauf verwaist: er wird
    // geräumt, sonst bliebe jeder weitere Klick folgenlos und ohne Meldung.
    if (r.cur) {
      const c0 = r.cur; const p0 = haupt.db.project(pid);
      let it0: plan.Item | null = null;
      try { it0 = p0 ? plan.loadPlan(p0.folder).items.find((x) => x.id === c0.itemId) || null : null; } catch { /* unlesbare Liste: Lauf bleibt stehen */ }
      if (!it0 || it0.status !== 'bearbeitung') { r.cur = null; r.active = false; }
    }
    // Läuft wirklich noch etwas, sagt der Klick das deutlich, statt still nichts zu tun.
    if (r.cur) {
      r.active = true; r.stopAfter = false;
      setNote(pid, 'Nr. ' + String(r.cur.itemId).slice(2) + ' läuft bereits. Mit «Sofort anhalten» beendest du den Lauf und startest danach neu.');
      haupt.broadcast({ type: 'plan', projectId: pid }); return;
    }
    r.active = true; r.stopAfter = false; r.stopNach = stopZiel(pid);
    if (this.adopt(pid)) { this.evaluate(pid); return; }
    await this.next(pid);
  },
  // Nach einem Neustart des Backends: ein Vorhaben in Bearbeitung mit seinem Lauf (Rezeptchat «Nr. N · …») wieder aufnehmen.
  // Laufzeit und Tokens der Hauptsitzung kommen aus der Datenbank, der Beginn aus dem Anlegen des Chats.
  // Echter Beginn eines Laufs für die Messung nach einem Neustart: letzter Starteintrag im Protokoll des Vorhabens, sonst jetzt
  startVon(it: plan.Item, prefix: string): { start: number; echt: boolean } {
    const d: any[] = Array.isArray(it.schaetzung?.diskussion) ? it.schaetzung.diskussion : [];
    for (let i = d.length - 1; i >= 0; i--) { if (d[i]?.wer === 'du' && String(d[i].text || '').startsWith(prefix)) { const t = Date.parse(d[i].at); if (t > 0 && t <= Date.now()) return { start: t, echt: true }; } }
    return { start: Date.now(), echt: false };
  },
  adopt(pid: string): boolean {
    const r = RS(pid); const p = haupt.db.project(pid); if (!p || r.cur) return false;
    const pl = plan.loadPlan(p.folder); const it = pl.items.find((x) => x.status === 'bearbeitung' && !x.gruppe); if (!it) return false;
    const chat = haupt.db.chatsOfProject(pid).filter((c) => !c.deleted_at && c.session_id && c.title.startsWith('Nr. ' + it.id.slice(2) + ' ·')).pop();
    if (!chat) { // Ablauf als Code: aus state.json fortsetzen (A next sagt, was zu tun ist)
      const wtPath = p.folder.replace(/[\\/]+$/, '') + '.wt' + path.sep + it.id;
      if (fs.existsSync(wtPath) && fs.existsSync(path.join(p.folder, 'plan', 'lauf', it.id + '-direkt.md'))) { // Direktlauf wieder aufnehmen
        const sv = this.startVon(it, 'Direktlauf gestartet');
        r.cur = { itemId: it.id, chatId: ablaufChat(pid), start: sv.start, netMs: 0, waitMs: 0, inTok: 0, outTok: 0, turns: 0, other: !sv.echt, modus: 'direkt', procs: new Set(), wait: null, wt: { path: wtPath, branch: 'vorhaben/' + it.id, base: '', baseCommit: '' } };
        (r.cur as any).task = path.join(p.folder, 'plan', 'lauf', it.id + '-direkt.md'); (r.cur as any).needRun = false;
        post(pid, '↻ Direktlauf Nr. ' + it.id.slice(2) + ' nach Neustart wieder aufgenommen.'); setNote(pid, 'Direktlauf Nr. ' + it.id.slice(2) + ' wieder aufgenommen'); return true;
      }
      const st = haupt.readJsonSafe(path.join(p.folder, 'plan', 'state.json')); if (!st || st.auftrag !== it.id) return false;
      const sv = this.startVon(it, 'Ablauf gestartet');
      r.cur = { itemId: it.id, chatId: ablaufChat(pid), start: sv.start, netMs: 0, waitMs: 0, inTok: 0, outTok: 0, turns: 0, other: !sv.echt, modus: 'ablauf', procs: new Set(), wait: null };
      post(pid, '↻ Ablauf Nr. ' + it.id.slice(2) + ' nach Neustart wieder aufgenommen.' + (sv.echt ? ' Tokens und Kosten zählen ab dem echten Start.' : ' Laufzeit davor ist nicht gezählt.')); setNote(pid, 'Ablauf Nr. ' + it.id.slice(2) + ' wieder aufgenommen'); return true;
    }
    if (!chat.recipe) { // Direktlauf: Worktree und Zweig aus dem Ordner der Sitzung ableiten
      const r0 = RS(pid); r0.cur = { itemId: it.id, chatId: chat.id, start: Date.parse(chat.created.includes('T') ? chat.created : chat.created.replace(' ', 'T') + 'Z') || Date.now(), netMs: chat.run_ms || 0, waitMs: 0, inTok: chat.tok_in || 0, outTok: chat.tok_out || 0, turns: 1, other: false, modus: 'direkt', wt: { path: chat.folder, branch: 'vorhaben/' + it.id, base: '', baseCommit: '' } };
      setNote(pid, 'Direktlauf Nr. ' + it.id.slice(2) + ' wieder aufgenommen'); (r0.cur as any).needBase = true; return true;
    }
    const start = Date.parse(chat.created.includes('T') ? chat.created : chat.created.replace(' ', 'T') + 'Z') || Date.now();
    r.cur = { itemId: it.id, chatId: chat.id, start, netMs: chat.run_ms || 0, waitMs: 0, inTok: chat.tok_in || 0, outTok: chat.tok_out || 0, turns: 1, other: false, modus: 'orchestrator' };
    setNote(pid, 'Lauf Nr. ' + it.id.slice(2) + ' wieder aufgenommen');
    return true;
  },
  recheck(pid: string) { this.aktionWeg(pid); const r = RS(pid); if (!r.cur && !this.adopt(pid)) return; if (r.cur) { (r.cur as any).verified = false; this.evaluate(pid); } },
  stop(pid: string, now: boolean) {
    const r = RS(pid);
    if (!now) { r.stopAfter = true; setNote(pid, r.cur ? 'Hält nach dem laufenden Vorhaben an' : 'Angehalten'); if (!r.cur) r.active = false; return; }
    r.active = false; r.stopAfter = false; r.stopNach = null;
    { const ac = ablaufChat(pid); const l = haupt.L(ac); zielFragen.delete(ac); if (l.rueckfrage) { l.rueckfrage = null; haupt.pushChat(ac); } if (l.aktion) { l.aktion = null; haupt.pushChat(ac); } }
    const c = r.cur; if (!c) { setNote(pid, 'Angehalten'); return; }
    const chat = haupt.db.chat(c.chatId); if (chat?.session_id && haupt.L(c.chatId).prompting) { try { haupt.goose.cancel(chat.session_id); } catch { /* schon beendet */ } }
    if (c.procs) for (const pr of c.procs) ablauf.kill(pr);
    if (c.modus === 'ablauf') { this.pause(c); post(pid, '■ Sofort angehalten, Nr. ' + c.itemId.slice(2) + ' ist wieder offen.'); }
    const p = haupt.db.project(pid); r.cur = null;
    if (p) { const pl = plan.loadPlan(p.folder); const it = pl.items.find((x) => x.id === c.itemId); if (it && it.status === 'bearbeitung') { plan.setStatus(pl, it, 'offen'); plan.addTalk(it, 'du', 'Lauf abgebrochen, wieder offen'); plan.savePlan(p.folder, pl); } }
    setNote(pid, 'Sofort angehalten, Nr. ' + c.itemId.slice(2) + ' ist wieder offen');
  },
  // Nur ein Start gleichzeitig: ein Lauf trägt sich erst als laufend ein, nachdem er Worktree und Sitzung vorbereitet hat.
  // Ohne Wächter könnten zwei Anläufe kurz hintereinander (etwa nach dem Verschieben der Liste) zwei Prozesse starten.
  async next(pid: string) {
    const r = RS(pid); if (r.starting) return;
    r.starting = true;
    try { await this.nextInner(pid); } finally { r.starting = false; }
  },
  async nextInner(pid: string) {
    const r = RS(pid); const p = haupt.db.project(pid); if (!p || !r.active || r.cur) return;
    if (r.stopAfter) { r.active = false; r.stopAfter = false; setNote(pid, 'Angehalten wie gewünscht'); return; }
    if (r.stopNach) { // Stopplinie: ist das Vorhaben darüber erledigt, ist hier Schluss; danach sitzt die Linie wieder an ihrem Standardplatz
      const z = plan.loadPlan(p.folder).items.find((x) => x.id === r.stopNach);
      if (!z || (z.status !== 'offen' && z.status !== 'bearbeitung')) { r.active = false; r.stopNach = null; setStopLinie(pid, { an: true, nach: null }); setNote(pid, 'Angehalten an der Stopplinie'); return; }
    }
    const pl = plan.loadPlan(p.folder); let n = plan.nextItem(pl);
    // Offenes Tor nach einem Slice: Mit Rückfragen bleibt es eine Sicherheitsfrage an den Nutzer. Läuft der Betrieb
    // ohne Rückfragen (etwa über Nacht), entscheidet der Lauf selbst «weiter» und protokolliert es am Feature.
    if (!n && ohneFragen()) n = torwaechter.naechsterOhneTor(p.folder, pl, (t) => post(pid, t));
    // Niedrige Priorität: Ist in der normalen Reihe nichts mehr offen, rückt das erste Vorhaben der niedrigen Priorität nach,
    // damit die Abarbeitung nicht vor einer leeren Reihe steht. Teile eines Features kommen gemeinsam mit, sonst zerbricht der Block.
    if (n) {
      const low = plan.lowIds(pl); const vor = pl.items.find((i) => i.id === n.id);
      const normalOffen = pl.items.some((i) => !i.gruppe && (i.status === 'offen' || i.status === 'bearbeitung') && !low.has(i.id));
      if (vor && !normalOffen && low.has(vor.id)) {
        for (const i of pl.items) if (!i.gruppe && (i.id === vor.id || (!!vor.eltern && i.eltern === vor.eltern))) i.niedrig = false;
        plan.savePlan(p.folder, pl);
        const teile = pl.items.filter((i) => !i.gruppe && !!vor.eltern && i.eltern === vor.eltern && (i.status === 'offen' || i.status === 'bearbeitung')).length; const mit = Math.max(0, teile - 1);
        post(pid, '↑ Nr. ' + vor.id.slice(2) + ' rückt aus der niedrigen Priorität in die Reihe' + (mit ? ' (mit ' + mit + (mit === 1 ? ' weiterem Teil' : ' weiteren Teilen') + ' desselben Features)' : '') + ', weil sonst nichts Offenes mehr wartet.');
      }
    }
    if (!n) {
      r.active = false;
      // Ein Start, der nichts tut, muss den Grund nennen: gerade auch bei Teilen eines Verbunds, die auf einen frueheren Teil warten.
      const off = pl.items.filter((i) => !i.gruppe && i.status === 'offen');
      const warum = (i: plan.Item) => { try { plan.setStatus(pl, { ...i }, 'bearbeitung'); return ''; } catch (e: any) { return String(e?.message || e); } };
      const haengt = pl.items.filter((i) => !i.gruppe && i.status === 'bearbeitung');
      const gruende = off.slice(0, 3).map((i) => { const w = warum(i); return w ? 'Nr. ' + i.id.slice(2) + ': ' + w : ''; }).filter(Boolean);
      setNote(pid, off.length || haengt.length
        ? 'Nichts startbar. ' + (gruende.join('; ') || 'Nr. ' + haengt[0].id.slice(2) + ' steht auf Bearbeitung, obwohl kein Lauf dazu arbeitet. Rechtsklick: zurueck auf offen.')
        : 'Fertig: nichts mehr offen');
      return;
    }
    const it = pl.items.find((x) => x.id === n.id)!;
    // Ohne Git-Repository kann kein Lauf starten: Arbeitsordner, Zweige, Prüfung und Merge hängen daran. Statt mit einer
    // Git-Fehlermeldung abzubrechen, richtet die App den Ordner einmal selbst ein und arbeitet danach normal weiter.
    { const fehler = await this.repoBereit(pid, p); if (fehler) { r.active = false; setNote(pid, fehler); post(pid, '✕ ' + fehler); return; } }
    if (profile.wegVon(profile.effektiv(it)) === 'direkt') return this.startDirect(pid, p, pl, it, n);
    // Je Repository führt plan/state.json genau einen Auftrag. Ein abgeschlossener früherer Auftrag wird archiviert, damit der neue Lauf
    // nicht den alten fortsetzt; ein unfertiger fremder Auftrag hält die Schleife an.
    const stFile = path.join(p.folder, 'plan', 'state.json');
    if (fs.existsSync(stFile)) {
      const st = haupt.readJsonSafe(stFile); const pk = Array.isArray(st?.pakete) ? st.pakete : [];
      const done = pk.every((x: any) => String(x.status).toUpperCase() === 'ERLEDIGT');
      // Ein fremder Auftrag haelt den Lauf nur auf, solange sein Vorhaben wirklich auf Bearbeitung steht. Nach einem Absturz
      // oder "Sofort anhalten" bleibt die state.json liegen, waehrend das Vorhaben wieder offen ist; sie sperrte sonst
      // jeden weiteren Start im ganzen Projekt, auch den einzelner Vorhaben und den von Verbund-Teilen.
      const altIt = st && st.auftrag ? pl.items.find((x) => x.id === String(st.auftrag)) : undefined;
      const lebt = !!altIt && altIt.status === 'bearbeitung';
      if (st && st.auftrag !== it.id && !done && lebt) { r.active = false; setNote(pid, 'Nr. ' + String(st.auftrag).slice(2) + ' steht noch auf Bearbeitung, dazu liegt ein Auftrag in plan/state.json. Beende ihn oder setze ihn zurück, dann starte erneut.'); return; }
      if (st && st.auftrag !== it.id && !done) post(pid, 'Alter Auftrag ' + String(st.auftrag) + ' war abgebrochen (Nr. ' + String(st.auftrag).slice(2) + ' steht auf ' + (altIt ? altIt.status : 'unbekannt') + '), er wird weggeräumt.');
      if (st && st.auftrag !== it.id) {
        const arch = path.join(p.folder, 'plan', 'archiv'); fs.mkdirSync(arch, { recursive: true });
        const tag = String(st.auftrag || 'auftrag').replace(/[^\w-]+/g, '_') + '-' + Date.now();
        // Den Integrationsworktree des alten Auftrags entfernen, sonst scheitert agentctl init beim neuen (Ordner existiert schon)
        if (st.integrations_worktree) { try { await haupt.git(p.folder, ['worktree', 'remove', '--force', String(st.integrations_worktree)], 60000); } catch { /* schon weg */ } }
        // Auch die Arbeitsordner der einzelnen Pakete des alten Auftrags wegraeumen, sonst scheitert der neue Lauf daran.
        for (const px of pk) { if (px && px.worktree) { try { await haupt.git(p.folder, ['worktree', 'remove', '--force', String(px.worktree)], 60000); } catch { /* schon weg */ } } }
        try { await haupt.git(p.folder, ['worktree', 'prune']); } catch { /* */ }
        fs.renameSync(stFile, path.join(arch, tag + '-state.json'));
        const pm = path.join(p.folder, 'PLAN.md'); if (fs.existsSync(pm)) fs.renameSync(pm, path.join(arch, tag + '-PLAN.md'));
      }
    }
    if (steuerung() === 'ablauf') return this.startAblauf(pid, p, pl, it, n);
    let chat: Chat;
    try {
      plan.setStatus(pl, it, 'bearbeitung'); plan.addTalk(it, 'du', 'Lauf gestartet' + (n.vorgezogen ? ' (vorgezogen: ' + n.grund + ')' : '')); plan.savePlan(p.folder, pl);
      chat = haupt.createChat(pid, true); haupt.db.setTitle(chat.id, 'Nr. ' + it.id.slice(2) + ' · ' + it.titel);
      // Goose setzt Rezeptparameter in das YAML des Rezepts ein; mehrzeiliger Text mit Doppelpunkten zerbricht es.
      // Deshalb steht der Auftrag in einer Datei, der Parameter verweist nur einzeilig darauf.
      const rel = 'plan/lauf/' + it.id + '.md'; const af = auftrag.erneuern(p.folder, it.id, 'orchestrator', { start: true, pl });
      const text = af ? fs.readFileSync(af, 'utf8').trim() : 'Bearbeite das Vorhaben ' + it.id + ', der Auftrag steht in ' + rel;
      (haupt.L(chat.id) as any).autoParams = { repo: p.folder, auftrag: 'Bearbeite das Vorhaben ' + it.id + ' aus der Vorhabenliste, der vollständige Auftrag steht in der Datei ' + rel, kurzname: it.id };
      r.cur = { itemId: it.id, chatId: chat.id, start: Date.now(), netMs: 0, waitMs: 0, inTok: 0, outTok: 0, turns: 0, other: false, modus: 'orchestrator' };
      setNote(pid, (n.vorgezogen ? n.grund + '. ' : '') + 'Arbeitet an Nr. ' + it.id.slice(2) + ' mit dem Orchestrator');
      await haupt.createQueue;
      const cc = haupt.db.chat(chat.id); if (!cc?.session_id) throw new Error(haupt.L(chat.id).error || 'Sitzung konnte nicht angelegt werden');
      haupt.db.setTitle(chat.id, 'Nr. ' + it.id.slice(2) + ' · ' + it.titel); haupt.pushChat(chat.id); // das Rezept setzt beim Anlegen seinen eigenen Titel
      // Das Rezept sendet seinen Startprompt mit dem Auftrag als Parameter selbst. Hat es keinen, sendet die Schleife den Auftrag.
      setTimeout(() => { const c2 = haupt.db.chat(chat.id); const l2 = haupt.L(chat.id); if (c2?.session_id && !l2.prompting && !l2.events.some((e) => e.sessionUpdate === 'user_message_chunk')) haupt.runPrompt(c2, text).catch(() => {}); }, 2500);
    } catch (e: any) {
      r.active = false; const c = r.cur; r.cur = null;
      if (c) { haupt.db.softDeleteChat(c.chatId); haupt.broadcast({ type: 'reload' }); } // fehlgeschlagener Lauf hinterlässt keinen leeren Chat
      const pl2 = plan.loadPlan(p.folder); const it2 = pl2.items.find((x) => x.id === it.id);
      if (it2 && it2.status === 'bearbeitung') { plan.setStatus(pl2, it2, 'offen'); plan.savePlan(p.folder, pl2); }
      setNote(pid, 'Start fehlgeschlagen: ' + String(e?.message || e).slice(0, 300) + (c ? '' : ''));
    }
  },
  afterPrompt(chatId: string, res: { netMs: number; waitMs: number; inTok: number; outTok: number; ok: boolean }) {
    for (const [pid, r] of runs) {
      const c = r.cur; if (!c || c.chatId !== chatId) continue;
      c.netMs += res.netMs; c.waitMs += res.waitMs; c.inTok += res.inTok; c.outTok += res.outTok; c.turns++;
      if (!res.ok) { setNote(pid, 'Lauf abgebrochen. Nr. ' + c.itemId.slice(2) + ' bleibt in Bearbeitung; im Lauf weiterschreiben oder sofort anhalten.'); return; }
      this.evaluate(pid);
      return;
    }
  },
  // Stand des laufenden Vorhabens auswerten: nach jedem Prompt des Laufs, nach «Erneut prüfen» und nach dem Wiederaufnehmen
  evaluate(pid: string) {
    const r = RS(pid); const c = r.cur; const p = haupt.db.project(pid); if (!c || !p) return;
    if (c.modus === 'ablauf') { if (!c.driving) this.drive(pid).catch((e) => this.halt(pid, String(e?.message || e))); return; }
    if (c.modus === 'direkt') { if (!c.driving) { (c as any).needRun = false; this.driveDirect(pid).catch((e) => this.halt(pid, String(e?.message || e))); } return; }
    {
      const chatId = c.chatId;
      const txt = lastTurnText(chatId); const sig = [...txt.matchAll(/SIGNAL=(ERFOLG|BLOCKIERT|PASS|FAIL)/g)].pop()?.[1] || '';
      const st = haupt.readJsonSafe(path.join(p.folder, 'plan', 'state.json'));
      const mine = st && (st.auftrag === c.itemId || st.vorhaben === c.itemId); /* agentctl init --auftrag <kurzname>, kurzname ist die Kennung */ const offen = mine && Array.isArray(st.pakete) ? st.pakete.filter((x: any) => String(x.status).toUpperCase() !== 'ERLEDIGT') : [];
      // Maßgeblich ist plan/state.json (alle Pakete erledigt, die Abnahmekommandos liefen über agentctl), das Signal ist nur Rückfall,
      // falls das Rezept keinen Auftrag mit dieser Kennung führt. Danach prüft der Prüfer die Abnahmekriterien gegen den Diff.
      const pkAll = mine && Array.isArray(st.pakete) ? st.pakete : [];
      const ok = mine ? pkAll.length > 0 && offen.length === 0 : sig === 'ERFOLG';
      if (!ok) {
        const why = mine && pkAll.length && offen.length ? 'hat noch ' + offen.length + ' offene Pakete' : sig === 'BLOCKIERT' ? 'braucht eine Entscheidung von dir' : 'ist noch nicht abgeschlossen';
        setNote(pid, 'Wartet auf dich: Lauf Nr. ' + c.itemId.slice(2) + ' ' + why + '. Antworte im Lauf, danach wird erneut ausgewertet.');
        return;
      }
      if (!(c as any).verified) {
        (c as any).verified = true; setNote(pid, 'Prüfer kontrolliert die Abnahmekriterien von Nr. ' + c.itemId.slice(2));
        verify(p, c, mine ? st : null).then((v) => {
          if (r.cur !== c) return;
          if (v.urteil === 'FAIL') {
            const pl0 = plan.loadPlan(p.folder); const it0 = pl0.items.find((x) => x.id === c.itemId); if (it0) { plan.addTalk(it0, 'planer', 'Prüfer: Abnahmekriterien nicht erfüllt. ' + v.text); plan.savePlan(p.folder, pl0); }
            (c as any).verified = false;
            setNote(pid, 'Wartet auf dich: Der Prüfer sieht Abnahmekriterien von Nr. ' + c.itemId.slice(2) + ' nicht erfüllt.');
            this.aktionZeigen(pid, 'Prüfung nicht bestanden', v.text);
            return;
          }
          berichtPosten(pid, p.folder, c.itemId, v, String((mine ? st : null)?.basis_commit || ''), String((mine ? st : null)?.integrations_branch || ''), 'Nr. ' + c.itemId.slice(2) + ' umgesetzt.').catch(() => {}).finally(() => this.finish(pid, c, v.text));
        }).catch((e) => { (c as any).verified = false; setNote(pid, 'Prüfung der Abnahmekriterien fehlgeschlagen: ' + String(e?.message || e).slice(0, 200) + '. Antworte im Lauf oder halte an.'); });
        return;
      }
      return;
    }
  },
  finish(pid: string, c: RunCur, pruefung: string) {
    const r = RS(pid); const p = haupt.db.project(pid); if (!p || r.cur !== c) return;
    {
      // Umgesetzt: Status setzen, messen, weiter
      const pl = plan.loadPlan(p.folder); const it = pl.items.find((x) => x.id === c.itemId);
      if (it && it.status === 'bearbeitung') { plan.setStatus(pl, it, 'umgesetzt'); plan.addTalk(it, 'du', 'Umgesetzt, Abnahmekriterien vom Prüfer bestätigt'); if (pruefung) plan.addTalk(it, 'planer', 'Prüfer: ' + pruefung); plan.savePlan(p.folder, pl); }
      const m = measure(p.folder, c, it || null);
      r.cur = null;
      const dev = m.schaetzung && !m.unscharf ? Math.max(m.ist.tok / Math.max(1, m.schaetzung.tokErw), m.ist.netSec / Math.max(1, (m.schaetzung.secMin + m.schaetzung.secMax) / 2)) : 0;
      const fac = Number(haupt.db.getSetting('planDevFactor')) || 1.5;
      const devTxt = dev > fac ? ' Abweichung: ' + dev.toFixed(1).replace('.', ',') + 'fach über der Schätzung.' : '';
      if (dev > fac && haupt.db.getSetting('planStopOnDev') === 'on') { r.active = false; setNote(pid, 'Nr. ' + c.itemId.slice(2) + ' umgesetzt.' + devTxt + ' Angehalten, weil «Bei Abweichung anhalten» an ist.'); return; }
      setNote(pid, 'Nr. ' + c.itemId.slice(2) + ' umgesetzt.' + devTxt);
      if (r.active) setTimeout(() => { this.next(pid).catch(() => {}); }, 1500);
    }
  },


  // ---------- Ablauf als Code: die Schrittfolge aus orchestrator.yaml, ausgeführt vom Backend ----------
  async startAblauf(pid: string, p: { folder: string; name: string }, pl: plan.Plan, it: plan.Item, n: { vorgezogen: boolean; grund: string }) {
    const r = RS(pid);
    const ag = ablauf.agentsDir(p.folder, haupt.templatePath());
    if (!ag) { r.active = false; setNote(pid, 'Keine Agentenbausteine gefunden (agentctl.py). Erwartet in .goose-agents des Projekts oder im Goose Rezeptordner agentensystem_v2.'); return; }
    // Preflight: ein Ablauf im Ordner ohne Code erfindet Dateien, statt vorhandene zu aendern.
    const eng = await ablauf.exec('git', ['-c', 'core.quotepath=off', 'ls-files', '--', 'server', 'web/src', 'tools'], p.folder, 20000, {});
    let anzahl = ziel.zaehle(eng.out);
    if (!anzahl) { const weit = await ablauf.exec('git', ['-c', 'core.quotepath=off', 'ls-files'], p.folder, 20000, {}); anzahl = ziel.zaehle(weit.out, false); }
    if (!anzahl) { r.active = false; this.keinCode(pid, p, it); return; }
    plan.setStatus(pl, it, 'bearbeitung'); plan.addTalk(it, 'du', 'Ablauf gestartet' + (n.vorgezogen ? ' (vorgezogen: ' + n.grund + ')' : '')); plan.savePlan(p.folder, pl);
    auftrag.erneuern(p.folder, it.id, 'ablauf', { start: true, pl });
    r.cur = { itemId: it.id, chatId: ablaufChat(pid), start: Date.now(), netMs: 0, waitMs: 0, inTok: 0, outTok: 0, turns: 0, other: false, modus: 'ablauf', procs: new Set(), wait: null };
    post(pid, `▶ Nr. ${it.id.slice(2)} · ${it.titel}\nAblauf startet${n.vorgezogen ? ' (vorgezogen: ' + n.grund + ')' : ''}. Bausteine aus ${ag.dir}.`);
    setNote(pid, 'Arbeitet an Nr. ' + it.id.slice(2));
    this.drive(pid).catch((e) => this.halt(pid, 'Fehler im Ablauf: ' + String(e?.message || e).slice(0, 300)));
  },
  // Der Projektordner hat keinen Code. Gibt es ein Projekt mit passendem Code, gehoert das Vorhaben dorthin: dann fragt
  // der Ablauf im Arbeitsverlauf nach, statt den Planer in eine leere Werkstatt zu schicken.
  keinCode(pid: string, p: { folder: string; name: string }, it: plan.Item) {
    const text = it.titel + '\n' + (plan.readDoc(p.folder, it.id) || '');
    const wahl = ziel.kandidaten(haupt.db.projects(), pid).filter((x) => ziel.passt(text, x))[0];
    if (wahl && ohneFragen()) {
      // Keine Rückfragen erwünscht: die empfohlene Antwort gilt, das Vorhaben wandert in das Projekt mit dem Code.
      post(pid, 'ℹ In diesem Projektordner liegt kein Code. Weil ohne Rückfragen durchgelaufen wird, übernehme ich Nr. ' + it.id.slice(2) + ' nach «' + wahl.name + '»; gestartet wird dort von dir.');
      const chatId = ablaufChat(pid);
      zielFragen.set(chatId, { pid, itemId: it.id, zielPid: wahl.id, ja: 'Ja' });
      this.zielAntwort(chatId, 'Ja');
      return;
    }
    if (!wahl) {
      setNote(pid, 'Kein Code im Projektordner: unter server/, web/src/ und tools/ liegt keine versionierte Datei.');
      post(pid, '⚠ Ablauf nicht gestartet: In diesem Projektordner liegt kein Code (gefunden: keine einzige Quelldatei). Ein Planer würde hier Dateien erfinden, statt vorhandene zu ändern.\n\nLege das Vorhaben in dem Projekt an, das den echten Code enthält.');
      return;
    }
    const chatId = ablaufChat(pid);
    const ja = 'Ja, nach «' + wahl.name + '» übernehmen und dort arbeiten';
    zielFragen.set(chatId, { pid, itemId: it.id, zielPid: wahl.id, ja });
    haupt.L(chatId).rueckfrage = { id: 'ziel-' + crypto.randomUUID(), fragen: [{
      id: 'q1',
      frage: 'Das Vorhaben Nr. ' + it.id.slice(2) + ' gehört in das Projekt «' + wahl.name + '». Soll ich es dorthin übernehmen?',
      warum: 'Im Ordner dieses Projekts («' + path.basename(p.folder) + '») liegt keine einzige Quelldatei, ein Planer würde dort Dateien erfinden. ' + ziel.warum(wahl),
      optionen: [{ id: 'o1', text: ja, empfohlen: true }, { id: 'o2', text: 'Nein, hier abbrechen', empfohlen: false }],
    }] };
    haupt.pushChat(chatId);
    post(pid, '⚠ Nr. ' + it.id.slice(2) + ' kann hier nicht arbeiten: in diesem Projektordner liegt kein Code. Gefunden habe ich «' + wahl.name + '», die Karte unten fragt dich, ob das Vorhaben dorthin soll.');
    setNote(pid, 'Wartet auf dich: Nr. ' + it.id.slice(2) + ' gehört nach «' + wahl.name + '».');
  },
  // Antwort darauf: Das Vorhaben wandert in die Vorhabenliste des Projekts mit dem Code, im alten Projekt bleibt ein
  // Verweis stehen. Gestartet wird dort vom Nutzer, damit nicht unbemerkt ein zweiter Ablauf anläuft.
  zielAntwort(chatId: string, text: string) {
    const f = zielFragen.get(chatId); if (!f) return;
    zielFragen.delete(chatId);
    const von = haupt.db.project(f.pid); const nach = haupt.db.project(f.zielPid);
    if (!von || !nach) { post(f.pid, 'Das Zielprojekt gibt es nicht mehr, es wurde nichts übernommen.'); return; }
    if (!text.trim().toLowerCase().startsWith('ja')) {
      post(f.pid, 'In Ordnung, nichts übernommen. Nr. ' + f.itemId.slice(2) + ' bleibt in diesem Projekt und startet hier nicht, solange kein Code da ist.');
      setNote(f.pid, 'Bereit');
      return;
    }
    const pl = plan.loadPlan(von.folder); const it = pl.items.find((x) => x.id === f.itemId);
    if (!it) { post(f.pid, 'Das Vorhaben gibt es nicht mehr, es wurde nichts übernommen.'); return; }
    const zp = plan.loadPlan(nach.folder);
    const dok = plan.readDoc(von.folder, it.id) || '';
    const neu = plan.createItem(nach.folder, zp, { art: it.art, titel: it.titel, bereich: it.bereich, schwere: it.schwere || undefined, beschreibung: dok.trimEnd() + '\n\n---\n\nÜbernommen aus dem Projekt «' + von.name + '», weil dort kein Code liegt.\n' });
    neu.schaetzung = it.schaetzung || null; neu.profil = it.profil || null; neu.tags = it.tags || [];
    plan.addTalk(neu, 'du', 'Aus dem Projekt «' + von.name + '» übernommen, weil dort kein Code liegt');
    plan.savePlan(nach.folder, zp);
    plan.setStatus(pl, it, 'verworfen'); plan.addTalk(it, 'du', 'Verschoben in das Projekt «' + nach.name + '» als Nr. ' + neu.id.slice(2)); plan.savePlan(von.folder, pl);
    post(f.pid, '✓ Nr. ' + it.id.slice(2) + ' ist nach «' + nach.name + '» übernommen und hier als verschoben vermerkt. Dort ist es Nr. ' + neu.id.slice(2) + '. Starte die Abarbeitung in «' + nach.name + '».');
    post(nach.id, '➜ Nr. ' + neu.id.slice(2) + ' · ' + neu.titel + '\nAus dem Projekt «' + von.name + '» übernommen, weil dort kein Code liegt.');
    setNote(f.pid, 'Nr. ' + it.id.slice(2) + ' nach «' + nach.name + '» übernommen');
  },
  // Grafische Rückfrage im Arbeitsverlauf: eine Karte mit Knöpfen statt einer Aufforderung zum Tippen.
  aktionZeigen(pid: string, titel: string, text: string) {
    // Immer als Karte: sie zeigt auch dann, wie es weitergeht, wenn der Lauf von selbst weitermacht.
    const ac = ablaufChat(pid); const l = haupt.L(ac);
    l.aktion = { id: 'ak-' + crypto.randomUUID(), titel, text: text.slice(0, 1500), frei: true, platzhalter: 'Oder hier schreiben, wie es weitergehen soll',
      optionen: [{ id: 'weiter', text: 'Weitermachen', empfohlen: true }, { id: 'neu', text: 'Neu bewerten' }, { id: 'anhalten', text: 'Anhalten' }] };
    haupt.pushChat(ac);
  },
  // Ohne Rückfragen: den angehaltenen Lauf von selbst wieder aufnehmen, ohne eine Nutzernachricht zu erfinden.
  selbstWeiter(pid: string, c: RunCur) {
    if (!c.wait) return;
    this.aktionWeg(pid);
    if (c.modus === 'direkt') {
      c.wait = null; (c as any).needRun = true;
      setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
      this.driveDirect(pid).catch((e) => this.halt(pid, String(e?.message || e).slice(0, 300)));
      return;
    }
    c.wait = null;
    setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
    this.drive(pid).catch((e) => this.halt(pid, String(e?.message || e).slice(0, 300)));
  },
  aktionWeg(pid: string) { const ac = ablaufChat(pid); const l = haupt.L(ac); if (l.aktion) { l.aktion = null; haupt.pushChat(ac); } },
  halt(pid: string, why: string) {
    const r = RS(pid); const c = r.cur; if (c) { this.pause(c); c.wait = { kind: 'halt', text: why }; }
    // Ohne Rückfragen läuft der Lauf weiter, statt auf den Nutzer zu warten: höchstens zweimal je Lauf,
    // damit ein wiederholter Fehler nicht endlos Tokens kostet.
    const selbst = !!c && ohneFragen() && Number((c as any).selbstHalt || 0) < 2;
    if (c && selbst) (c as any).selbstHalt = Number((c as any).selbstHalt || 0) + 1;
    { const ac = ablaufChat(pid); const l = haupt.L(ac); zielFragen.delete(ac); if (l.rueckfrage) { l.rueckfrage = null; haupt.pushChat(ac); } if (l.aktion) { l.aktion = null; haupt.pushChat(ac); } }
    post(pid, '⏸ ' + why + ('\n\nWähle unten, wie es weitergehen soll, oder schreib es hier im Eingabefeld.'));
    setNote(pid, 'Wartet auf dich: ' + why.slice(0, 200));
    this.aktionZeigen(pid, 'Der Lauf wartet auf dich', why);
    if (c && selbst) {
      const cc = c;
      post(pid, '↻ Weil ohne Rückfragen durchgelaufen wird, mache ich von selbst weiter (Versuch ' + (c as any).selbstHalt + ' von 2). Bleibt es dabei, halte ich an und warte auf dich.');
      setTimeout(() => { if (RS(pid).cur === cc) this.selbstWeiter(pid, cc); }, 3000);
    }
  },
  pause(c: RunCur) { if (c.activeSince) { c.netMs += Date.now() - c.activeSince; c.activeSince = undefined; } const l = haupt.L(c.chatId); if (l.prompting) { l.prompting = false; haupt.pushChat(c.chatId); } },
  resume(c: RunCur) { if (!c.activeSince) c.activeSince = Date.now(); const l = haupt.L(c.chatId); if (!l.prompting) { l.prompting = true; haupt.pushChat(c.chatId); } },
  // Eine Eingabe im Arbeitsverlauf. Neben der Verarbeitung hält sie fest, an welches Vorhaben die Nachricht
  // geheftet wurde und wie sie aufgenommen wurde: daraus entsteht die Leiste über dem Eingabefeld (nur Anzeige,
  // der gegliederte Verlauf bleibt, wie er ist). Ein ausdrücklicher Verweis wie «Ich beziehe mich auf Nummer 6»
  // heftet die Nachricht an dieses Vorhaben, auch wenn gerade ein anderes läuft.
  answer(pid: string, text: string) {
    this.aktionWeg(pid);
    const ac = ablaufChat(pid);
    const r = RS(pid); const c = r.cur; const p = haupt.db.project(pid);
    const pl = (() => { try { return p ? plan.loadPlan(p.folder) : null; } catch { return null; } })();
    const lbl = (id: string) => { const it = pl ? pl.items.find((x) => x.id === id) : null; return it ? eingabe.titelVon(it) : 'Nr. ' + id.slice(2); };
    const merken = (vorhaben: string | null, status: 'aufgenommen' | 'notiert' | 'antwort' | 'revision' | 'wartet', hinweis: string) => {
      haupt.L(ac).letzteEingabe = { text: String(text).slice(0, 4000), ts: Date.now(), vorhaben, status, hinweis };
      haupt.pushChat(ac);
    };
    const nr = eingabe.verweisNummer(text);
    const ziel = eingabe.itemZu(pl, nr);
    const zusatz = nr !== null && pl && !ziel ? ' Den Verweis auf Nr. ' + nr + ' gibt es in der Vorhabenliste nicht.' : '';
    post(pid, text, 'user');
    // Ausdrücklicher Verweis auf ein anderes Vorhaben: als Notiz dort ablegen, statt den laufenden Lauf zu stören.
    if (ziel && (!c || c.itemId !== ziel.id)) {
      if (p && pl) { plan.addTalk(ziel, 'du', text); try { plan.savePlan(p.folder, pl); } catch { /* die Liste bleibt, wie sie ist */ } }
      merken(eingabe.titelVon(ziel), 'notiert', 'Ausdrücklich an dieses Vorhaben geheftet; gilt, sobald es bearbeitet wird. Im Verlauf steht die Nachricht wie sonst.');
      return;
    }
    if (c && c.modus === 'direkt' && p) {
      if (c.driving) post(pid, 'Der Direktlauf arbeitet gerade. Deine Nachricht gilt für die nächste Runde.');
      // Hinweis als Laufnotiz am Vorhaben; die Auftragsdatei wird daraus frisch erzeugt, nie fortgeschrieben
      if (text.trim().length > 3 && c.wt) auftrag.erneuern(p.folder, c.itemId, 'direkt', { notiz: { art: 'chris', text }, direkt: direktInfo(p.folder, c.wt.path) });
      if (!c.driving) {
        c.wait = null; (c as any).needRun = true; setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
        merken(lbl(c.itemId), 'aufgenommen', 'Liegt als Hinweis am Vorhaben und geht in die nächste Runde des Direktlaufs.');
        this.driveDirect(pid).catch((e) => this.halt(pid, String(e?.message || e)));
      } else merken(lbl(c.itemId), 'notiert', 'Der Direktlauf arbeitet noch; die Nachricht liegt als Hinweis am Vorhaben für die nächste Runde.');
      return;
    }
    if (!c || c.modus !== 'ablauf' || !p) {
      if (!c && this.adopt(pid) && RS(pid).cur?.modus === 'ablauf') {
        merken(lbl(RS(pid).cur!.itemId), 'aufgenommen', 'Der Lauf wurde damit aufgenommen und arbeitet los.');
        this.drive(pid).catch((e) => this.halt(pid, String(e?.message || e))); return;
      }
      post(pid, 'Gerade läuft kein Ablauf. Starte die Abarbeitung in der Vorhabenliste.');
      merken(null, 'wartet', 'Kein Lauf offen: die Nachricht steht nur im Verlauf und wird nicht verarbeitet.' + zusatz);
      return;
    }
    if (c.driving) {
      post(pid, 'Der Ablauf arbeitet gerade. Deine Nachricht ist notiert und gilt für die nächste Rückfrage.');
      c.revision = text;
      merken(lbl(c.itemId), 'notiert', 'Der Ablauf arbeitet gerade; die Nachricht ist notiert und gilt für die nächste Rückfrage.' + zusatz);
      return;
    }
    const w = c.wait; c.wait = null;
    if (w?.kind === 'fragen') { auftrag.erneuern(p.folder, c.itemId, 'ablauf', { notiz: { art: 'antwort', text } }); merken(lbl(c.itemId), 'antwort', 'Als Antwort auf die Rückfrage des Planers übernommen.' + zusatz); }
    else if (w?.kind === 'eskalation') { c.revision = text; merken(lbl(c.itemId), 'revision', 'Als Entscheidung übernommen; der Planer überarbeitet den Plan damit.' + zusatz); }
    else if (text.trim().length > 3) { auftrag.erneuern(p.folder, c.itemId, 'ablauf', { notiz: { art: 'chris', text } }); merken(lbl(c.itemId), 'notiert', 'Als Hinweis an das laufende Vorhaben geheftet.' + zusatz); }
    else merken(lbl(c.itemId), 'aufgenommen', 'Der Lauf setzt damit seine Arbeit fort.' + zusatz);
    setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
    this.drive(pid).catch((e) => this.halt(pid, 'Fehler im Ablauf: ' + String(e?.message || e).slice(0, 300)));
  },
  async drive(pid: string) {
    const r = RS(pid); const c = r.cur; const p = haupt.db.project(pid); if (!c || !p || c.modus !== 'ablauf' || c.driving) return;
    const ag = ablauf.agentsDir(p.folder, haupt.templatePath()); if (!ag) return this.halt(pid, 'agentctl.py nicht gefunden');
    c.driving = true; this.resume(c);
    const repo = p.folder; const id = c.itemId; const outDir = path.join(repo, 'plan', 'rezepte'); const logF = path.join(repo, 'plan', 'lauf', id + '.log');
    // Eskalationsleiter (S15): welche Rollen es gibt, und genug Versuche, damit die dritte Stufe eine Chance bekommt.
    const da = leiter.vorhanden(haupt.llDir());
    try { leiter.versucheSichern(repo); } catch { /* Einstellung bleibt, wie sie ist */ }
    const log = (s: string) => { try { fs.appendFileSync(logF, '[' + new Date().toISOString() + '] ' + s + '\n', 'utf8'); } catch { /* */ } };
    const A = async (...args: string[]) => { const x = await ablauf.exec('python', [ag.agentctl, ...args], repo, 15 * 60000, {}, c.procs); log('A ' + args.join(' ') + ' -> ' + x.code + '\n' + x.out + x.err); return x; };
    // R fuehrt ein Rezept aus. rolle und modell erlauben eine andere Stufe der Eskalationsleiter: die Rolle bestimmt
    // Abo und Zugangskette, modell den LiteLLM Alias, den das Rezept anspricht (S15).
    const R = async (name: string, params: Record<string, string>, min: number, opts?: { vorspann?: string; maxTurns?: number; rolle?: string; modell?: string }) => {
      const t0 = Date.now(); const wtp = params.worktree || repo; const x = await haupt.lauf(opts?.rolle || name, (zug) => ablauf.runRecipe(haupt.GOOSE_BIN, ag.dir, name, params, repo, outDir, min * 60000, c.procs!, waechter(pid, c, wtp, 'Nr. ' + id.slice(2) + ' · ' + name + (params.paket_id ? ' ' + params.paket_id : '')), { ...opts, zugang: zug }), (t) => post(pid, t), (e) => { (c.wer ||= []).push(e); });
      log('Rezept ' + name + ' ' + JSON.stringify(params) + ' -> ' + x.res.code + (x.res.timedOut ? ' (Zeitgrenze)' : '') + '\n' + x.res.out.slice(-4000) + x.res.err.slice(-2000));
      c.schritt = undefined; c.stille = undefined;
      if (!x.json) post(pid, `⚠ ${name} lieferte kein auswertbares Ergebnis${x.res.stalled ? ' (beendet: ' + Math.round(STILLE_KILL / 60) + ' Min ohne Aktivität, vermutlich hängender oder endlos laufender Modellaufruf)' : x.res.timedOut ? ' (Zeitgrenze erreicht)' : ''} nach ${Math.round((Date.now() - t0) / 1000)} s.`);
      return x.json;
    };
    const gone = () => r.cur !== c; // sofort angehalten
    const auftragLesen = () => { try { return fs.readFileSync(path.join(repo, 'plan', 'lauf', id + '.md'), 'utf8'); } catch { return ''; } };
    // Prüfbefehl berichtigen statt dreimal scheitern: ein Pfad im Plan ist nicht die Arbeit
    // des Pakets. Siehe pruefbefehl.ts; der Umsetzer verliert dabei keinen Versuch.
    const rette = pruefbefehl.rettung({ pid, A, post, weg: gone });
    try {
      // Schritt 1: Auftrag anlegen oder fortsetzen
      let st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
      if (!st || st.auftrag !== id) {
        // Reste eines abgebrochenen Laufs wegraeumen: agentctl init scheitert, wenn sein Zweig noch existiert oder der
        // Integrationsordner liegen geblieben ist. Ohne state.json ist kein Fortschritt verzeichnet, deshalb wird der
        // alte Zweig nur zur Seite gelegt, nichts geht verloren, und der Ordner wird frei gemacht.
        const slug = haupt.slugOf(id).slice(0, 40) || 'auftrag'; const alterZweig = 'agent/' + slug;
        let hatZweig = false; try { await haupt.git(repo, ['rev-parse', '--verify', '--quiet', alterZweig], 30000); hatZweig = true; } catch { /* kein Zweig */ }
        if (hatZweig) {
          try { await haupt.raeumeArbeitsordner(repo, path.join(repo.replace(/[\\/]+$/, '') + '.wt', '_integration')); } catch { /* schon frei */ }
          const neuName = alterZweig + '-alt-' + Date.now();
          try { await haupt.git(repo, ['branch', '-m', alterZweig, neuName], 60000); post(pid, 'Alter Zweig ' + alterZweig + ' aus einem abgebrochenen Lauf zur Seite gelegt als ' + neuName + '.'); }
          catch (e: any) { return this.halt(pid, 'Alter Zweig ' + alterZweig + ' liess sich nicht zur Seite legen: ' + String(e.message).slice(0, 200)); }
        }
        const x = await A('init', '--auftrag', id); if (gone()) return;
        if (x.code !== 0) return this.halt(pid, 'agentctl init scheiterte: ' + (x.err || x.out).trim().split(/\r?\n/).slice(-2).join(' ').slice(0, 300));
        post(pid, '✓ Auftrag ' + id + ' angelegt, Zweig agent/' + id + '.');
        st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
      }
      // Schritt 2: Planung, wenn noch keine Pakete da sind oder eine Revision ansteht
      const needPlan = !Array.isArray(st?.pakete) || st.pakete.length === 0;
      if (needPlan || c.revision) {
        const rev = c.revision || ''; c.revision = undefined;
        post(pid, needPlan ? '… Planer zerlegt das Vorhaben in Pakete.' : '… Planer überarbeitet den Plan nach deiner Entscheidung.');
        if (needPlan) { try { fs.rmSync(path.join(repo, 'plan', 'entwurf.json'), { force: true }); } catch { /* */ } } // kein alter Entwurf aus einem früheren Auftrag
        const auftragTxt = 'Vorhaben ' + id + ', der vollständige Auftrag steht in der Datei plan/lauf/' + id + '.md. Entscheide technische Einzelheiten und kleine Widersprüche selbst im Sinne der Überschrift des Vorhabens und halte sie als Annahmen im Plan fest. Stelle nur dann Rückfragen, wenn die Antwort das für den Nutzer sichtbare Ergebnis, die Kosten oder die Sicherheit wesentlich ändert. Formuliere jede Rückfrage in einfachem Deutsch ohne Fachwissen.';
        const planOpts = { vorspann: (await kontext.fuerPlaner(repo, auftragLesen() + '\n' + rev)) + '\n\n' + planregeln.REGEL, maxTurns: 14 }; log('Kontext Planer: ' + planOpts.vorspann.length + ' Zeichen');
        let pj = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: rev }, 15, planOpts); if (gone()) return;
        const qs = (x: any) => (Array.isArray(x?.offene_fragen) ? x.offene_fragen.map((q: any) => String(q).trim()).filter((q: string) => q.includes('?')) : []);
        // Ein Planer, der ohne Pakete und ohne echte Frage endet, hat nur angekündigt statt geplant: einmal mit Nachdruck wiederholen
        if (!pj || (!(Number(pj.anzahl_pakete) > 0) && !qs(pj).length)) {
          post(pid, '⚠ Der Planer endete ohne Plan, zweiter Versuch.');
          pj = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: (rev ? rev + ' ' : '') + 'Der erste Versuch endete ohne Plan. Lies plan/lauf/' + id + '.md und den nötigen Code, schreibe plan/entwurf.json vollständig und gib erst danach das Ergebnis zurück.' }, 15, planOpts); if (gone()) return;
          if (!pj || (!(Number(pj.anzahl_pakete) > 0) && !qs(pj).length)) return this.halt(pid, 'Der Planer hat auch im zweiten Versuch keinen Plan geliefert');
        }
        const fr = qs(pj);
        if (fr.length && ohneFragen()) {
          // Keine Rückfragen erwünscht: der Planer bekommt seine eigenen Fragen zurück und muss sie selbst entscheiden.
          post(pid, 'ℹ Der Planer hatte ' + fr.length + (fr.length === 1 ? ' Rückfrage' : ' Rückfragen') + '. Weil ohne Rückfragen durchgelaufen wird, entscheidet er selbst.');
          const pj2 = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: (rev ? rev + ' ' : '') + 'Du hattest diese Fragen gestellt: ' + fr.map((q: any) => String(q)).join(' | ') + '. Entscheide sie selbst nach bestem Wissen, triff eine klare Annahme, schreibe die Annahme kurz in den Plan und liefere den vollständigen Plan ohne weitere Fragen.' }, 15, planOpts);
          if (gone()) return;
          if (pj2) pj = pj2;
          if (qs(pj).length) post(pid, 'ℹ Der Planer hat trotz Aufforderung weiter gefragt. Der Ablauf arbeitet mit seinen Annahmen weiter.');
        } else if (fr.length) { this.pause(c); c.wait = { kind: 'fragen', text: fr.join('\n') }; const rf = await fragenErklaeren(repo, id, fr); if (gone()) return; if (rf) { haupt.L(c.chatId).rueckfrage = rf; haupt.pushChat(c.chatId); post(pid, '❓ Der Planer hat ' + (rf.fragen.length === 1 ? 'eine Frage' : rf.fragen.length + ' Fragen') + ' an dich. Du findest sie als Karte unten, einfach anklicken.'); } else post(pid, '❓ Der Planer braucht Antworten, bevor er weiterplant:\n\n' + fr.map((q: any) => '- ' + String(q)).join('\n') + '\n\nAntworte hier im Eingabefeld.'); setNote(pid, 'Wartet auf dich: Rückfragen des Planers zu Nr. ' + id.slice(2)); return; }
        // Reine Prüfpakete entfernen, bevor agentctl importiert (Prüfung macht der Prüfer nach dem Ablauf)
        const saeubern = (f: string) => { const x = planregeln.bereinigeDatei(path.join(repo, f)); if (x.entfernt.length && !x.fehler) post(pid, 'ℹ Pakete ohne Codeänderung aus dem Plan entfernt (die Prüfung übernimmt der Prüfer): ' + x.entfernt.map((q) => q.id).join(', ') + '.'); return x.fehler; };
        let file = String(pj.datei || 'plan/entwurf.json');
        const nurPruef = saeubern(file);
        if (nurPruef) {
          post(pid, '⚠ Der Plan enthielt nur Prüfpakete, der Planer plant einmal neu.');
          pj = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: (rev ? rev + ' ' : '') + nurPruef + ' ' + planregeln.REGEL }, 15, planOpts); if (gone()) return;
          file = String(pj?.datei || file);
          if (saeubern(file)) return this.halt(pid, 'Der Planer hat auch im zweiten Versuch nur Prüfpakete geplant');
        }
        let imp = await A('import', file, ...(needPlan ? [] : ['--revision'])); if (gone()) return;
        if (imp.code !== 0) {
          post(pid, '⚠ Import scheiterte, der Planer bekommt die Fehlermeldung einmal zur Korrektur.');
          pj = await R('planer', { repo, auftrag: 'Vorhaben ' + id + ', der vollständige Auftrag steht in der Datei plan/lauf/' + id + '.md', revision_hinweis: 'Der Import scheiterte: ' + (imp.err || imp.out).trim().slice(-600) }, 15, planOpts); if (gone()) return;
          if (saeubern(String(pj?.datei || file))) return this.halt(pid, 'Der korrigierte Plan enthält nur Prüfpakete');
          imp = await A('import', String(pj?.datei || file), ...(needPlan ? [] : ['--revision'])); if (gone()) return;
          if (imp.code !== 0) return this.halt(pid, 'Der Plan ließ sich nicht importieren: ' + (imp.err || imp.out).trim().split(/\r?\n/).slice(-2).join(' ').slice(0, 300));
        }
        st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
        post(pid, '✓ Plan mit ' + (st?.pakete?.length || pj?.anzahl_pakete || '?') + ' Paketen:\n' + (st?.pakete || []).map((x: any) => '- ' + x.id + ': ' + String(x.ziel || '').slice(0, 140)).join('\n'));
      }
      // Schritt 3 und 4: Schleife über A next
      const step4 = async (pk: string, um: any) => {
        if (um?.status === 'BLOCKIERT') { await A('fail', pk, '--grund', 'blockiert: ' + String(um.hinweis || '').slice(0, 200)); post(pid, '✕ ' + pk + ' blockiert: ' + String(um.hinweis || '').slice(0, 200)); return; }
        { const wtp = repo.replace(/[\\/]+$/, '') + '.wt' + path.sep + pk; if (fs.existsSync(wtp)) { try { const eol = await pruefung.zeilenenden(wtp, 'HEAD'); if (eol.length) { log('Zeilenenden angeglichen: ' + eol.join(', ')); post(pid, 'ℹ Zeilenenden angeglichen in: ' + eol.join(', ')); } } catch { /* nur Komfort */ } } }
        let ch = await A('check', pk); if (gone()) return;
        if (/ERGEBNIS=FAIL/.test(ch.out)) {
          const art = artVon(ch.out); const grund = grundVon(ch.out);
          if (art !== 'code') {
            // Fehlendes Werkzeug oder falscher Ordner: die Arbeit des Pakets ist daran nicht schuld.
            const rr = await rette.check(pk, art as Art, grund); if (gone()) return;
            if (!rr.ok) { await A('fail', pk, '--grund', ('[' + art + '] ' + grund).slice(0, 200), '--art', art); post(pid, '✕ ' + pk + ' Abnahme nicht möglich: ' + grund.slice(0, 200)); return; }
            ch = { ...ch, out: rr.out };
          } else {
            await A('fail', pk, '--grund', grund.slice(0, 200), '--art', 'code');
            post(pid, '✕ ' + pk + ' Abnahmekommandos fehlgeschlagen: ' + grund.slice(0, 200)); return;
          }
        }
        if (/PRUEFER=JA/.test(ch.out)) {
          const pr = await R('pruefer', { repo, paket_id: pk }, 10); if (gone()) return;
          if (pr?.urteil === 'FAIL') { const g = (pr.gruende || []).join('; ').slice(0, 300); await A('fail', pk, '--grund', 'Pruefer: ' + g, '--art', 'code'); post(pid, '✕ ' + pk + ' Prüfer: ' + g); return; }
        }
        const mg = await A('merge', pk); if (gone()) return;
        post(pid, mg.code === 0 ? '✓ ' + pk + ' erledigt und in den Integrationszweig übernommen.' : '⚠ ' + pk + ' Merge: ' + (mg.err || mg.out).trim().split(/\r?\n/).slice(-1)[0]);
      };
      for (let guard = 0; guard < 60; guard++) {
        const nx = ablauf.lastJsonLine((await A('next')).out); if (gone()) return;
        const akt = String(nx?.aktion || '');
        if (akt === 'STARTEN') {
          const ids: string[] = nx.pakete || []; const runs: Promise<void>[] = [];
          for (const pk of ids) {
            let sx = ablauf.lastJsonLine((await A('start', pk)).out); if (gone()) return;
            if (!sx?.worktree && sx?.nicht_gestartet) {
              // Der Plan nennt einen Pfad, den es im Arbeitsordner nicht gibt, oder ein fehlendes Werkzeug.
              sx = await rette.start(pk, String(sx.art || 'abnahme') as Art, String(sx.grund || '')); if (gone()) return;
            }
            if (!sx?.worktree) { post(pid, '⚠ ' + pk + ' ließ sich nicht starten' + (sx?.grund ? ': ' + String(sx.grund).slice(0, 200) : '') + '.'); continue; }
            post(pid, '… ' + pk + ' wird umgesetzt' + (sx.versuch > 1 ? ' (Versuch ' + sx.versuch + ')' : '') + '.');
            const paketX = (haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'))?.pakete || []).find((x: any) => x.id === pk);
            const uOpts = { vorspann: await kontext.fuerUmsetzer(String(sx.worktree), paketX, auftragLesen()), maxTurns: 20 }; log('Kontext Umsetzer ' + pk + ': ' + uOpts.vorspann.length + ' Zeichen');
            // Eskalationsleiter (S15): Der wievielte Versuch entscheidet die Stufe. Fehlt die Rolle einer Stufe, bleibt es
            // bei der vorigen, damit ein Projekt ohne Zusatzrollen sich verhaelt wie bisher.
            const stufe = leiter.stufeFuer(Number(sx.versuch) || 1, (r) => da.has(r));
            if (stufe.nr > 1) post(pid, '🔺 ' + pk + ': Der vorige Versuch ist gescheitert, jetzt arbeitet Stufe ' + stufe.nr + ' (' + stufe.name + ', ' + rollen.anzeigeName(leiter.alias(stufe.rolle)) + ').');
            const tU = Date.now();
            runs.push(R('umsetzer', { repo, paket_id: pk, worktree: String(sx.worktree) }, 20, { ...uOpts, rolle: stufe.rolle, modell: leiter.alias(stufe.rolle) }).then((um) => {
              // Messung je Stufe: Tokens aus dem LiteLLM Protokoll im Zeitfenster dieses Versuchs, Dauer von der Uhr.
              leiter.messe(repo, haupt.llDir(), { paket: pk, versuch: Number(sx.versuch) || 1, stufe, seit: tU, erfolg: String(um?.status || '').toUpperCase() === 'ERLEDIGT' });
              return gone() ? undefined : step4(pk, um);
            }));
          }
          await Promise.all(runs); if (gone()) return; continue;
        }
        if (akt === 'WARTEN') { for (const pk of nx.in_arbeit || []) { await step4(pk, null); if (gone()) return; } continue; }
        if (akt === 'ESKALATION') {
          const parts: string[] = [];
          for (const pk of nx.pakete || []) { const e = await R('eskalation', { repo, paket_id: pk }, 10); if (gone()) return; parts.push(`**${pk}** (${e?.kategorie || '?'}): ${e?.begruendung || ''}\nVorschlag: ${e?.vorschlag || ''}\nFrage: ${e?.frage_an_nutzer || ''}`); }
          if (ohneFragen()) {
            // Ohne Rückfragen entscheidet der Planer die Eskalation selbst; höchstens zweimal, danach wird angehalten.
            (c as any).selbstEskalation = Number((c as any).selbstEskalation || 0) + 1;
            if ((c as any).selbstEskalation <= 2) {
              post(pid, '↻ Eskalation, ein Paket ist zweimal gescheitert:\n\n' + parts.join('\n\n') + '\n\nWeil ohne Rückfragen durchgelaufen wird, entscheidet der Planer das selbst und plant die Nachbesserung (Runde ' + (c as any).selbstEskalation + ' von 2).');
              c.revision = 'Die Umsetzung ist zweimal gescheitert. ' + parts.map((x) => x.replace(/\n/g, ' ')).join(' | ') + ' Entscheide das selbst, ohne Rückfrage: ändere den Plan so, dass der nächste Versuch gelingt, und schreibe die Annahme kurz in den Plan.';
              (c as any).nachbessern = true;
              return;
            }
            return this.halt(pid, 'Auch nach zwei selbst entschiedenen Eskalationen kommt Nr. ' + id.slice(2) + ' nicht durch: ' + parts.join(' ').slice(0, 300));
          }
          this.pause(c); c.wait = { kind: 'eskalation', text: parts.join('\n\n') };
          post(pid, '⚠ Eskalation, ein Paket ist zweimal gescheitert:\n\n' + parts.join('\n\n') + '\n\nSchreib hier deine Entscheidung. Der Planer überarbeitet den Plan danach.');
          setNote(pid, 'Wartet auf dich: Eskalation in Nr. ' + id.slice(2)); this.aktionZeigen(pid, 'Eskalation: ein Paket ist zweimal gescheitert', parts.join('\n\n')); return;
        }
        if (akt === 'FERTIG') break;
        return this.halt(pid, 'agentctl meldet ' + (akt || 'nichts') + (nx?.grund ? ': ' + nx.grund : ''));
      }
      // Schritt 6: Abschluss ohne Push, dann Abnahmekriterien prüfen und zusammenführen
      const ab = await A('abschluss'); if (gone()) return;
      post(pid, '✓ Alle Pakete erledigt. ' + ab.out.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300));
      st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
      post(pid, '… Maschinelle Prüfung (Typprüfung und Build).'); setNote(pid, 'Maschinelle Prüfung von Nr. ' + id.slice(2));
      let v: Pruefung;
      try { v = await verify(p, c, st, undefined, false, () => { post(pid, '… Prüfer kontrolliert die Abnahmekriterien des Vorhabens.'); setNote(pid, 'Prüfer kontrolliert die Abnahmekriterien von Nr. ' + id.slice(2)); }); } catch (e: any) { return this.halt(pid, 'Prüfung der Abnahmekriterien fehlgeschlagen: ' + String(e?.message || e).slice(0, 200)); }
      if (gone()) return;
      if (v.urteil === 'FAIL') {
        const pl0 = plan.loadPlan(repo); const it0 = pl0.items.find((x) => x.id === id);
        if (it0) { plan.addTalk(it0, 'planer', 'Prüfer: Abnahmekriterien nicht erfüllt. ' + v.text); plan.savePlan(repo, pl0); }
        const gross = /Zeilen, erlaubt/.test(v.text);
        if (gross) {
          (c as any).groesseRunden = Number((c as any).groesseRunden || 0) + 1;
          if ((c as any).groesseRunden <= 2) {
            post(pid, '⚠ Der Größenhelfer greift: ' + v.text.slice(0, 400) + '\n\nDer Planer bessert von selbst nach, ohne Rückfrage (Runde ' + (c as any).groesseRunden + ' von 2).');
            c.revision = 'Der Größenwächter meldet zu große Dateien: ' + v.text + ' Teile die betroffenen Dateien in kleinere Dateien nach Themen auf, nur verschieben, keine neuen Funktionen und keine Umbenennungen von außen genutzter Namen. Danach liegt jede Datei unter der erlaubten Zeilenzahl, Typprüfung und Build laufen.';
            (c as any).nachbessern = true;
            return;
          }
          return this.halt(pid, 'Der Größenhelfer kommt auch nach zwei Nachbesserungen nicht durch: ' + v.text.slice(0, 300));
        }
        c.revision = 'Der Prüfer sieht Abnahmekriterien nicht erfüllt: ' + v.text;
        return this.halt(pid, 'Der Prüfer sieht Abnahmekriterien nicht erfüllt: ' + v.text.slice(0, 300) + '. Antworte mit «weiter», dann plant der Planer die Nachbesserung.');
      }
      let merged = '';
      const br = String(st?.integrations_branch || 'agent/' + id); const base = String(st?.basis_branch || 'master');
      const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
      try {
        const head = (await haupt.git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); const dirty = (await haupt.git(repo, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
        if (head === base && !dirty && mergeErlaubt()) { await haupt.git(repo, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + br + ' (Goose Weboberfläche)', br], 120000); const sn = await projektstand.setzen(haupt.git, repo, [id], 'Deep Architecture'); merged = ' In ' + base + ' zusammengeführt' + (sn ? ', Projekt Stand ' + sn : '') + '.'; }
        else merged = ' Zweig ' + br + ' wartet auf Übernahme (' + (head !== base ? 'anderer Zweig ausgecheckt' : dirty ? 'ungesicherte Änderungen' : mergeAus()) + ').';
      } catch (e: any) { try { await haupt.git(repo, ['merge', '--abort']); } catch { /* */ } merged = ' Merge fehlgeschlagen: ' + String(e.message).slice(0, 120); }
      this.pause(c);
      await berichtPosten(pid, repo, id, v, String(st?.basis_commit || ''), br, 'Nr. ' + id.slice(2) + ' umgesetzt.' + merged);
      this.finish(pid, c, v.text + '.' + merged);
    } finally { c.driving = false; if (r.cur === c && !c.wait) { /* läuft weiter oder wurde beendet */ } if (r.cur !== c) this.pause(c); if ((c as any).nachbessern && r.cur === c) { (c as any).nachbessern = false; setTimeout(() => this.drive(pid).catch((e) => this.halt(pid, String(e?.message || e))), 50); } }
  },
  // Direktlauf: kleine, sichere Vorhaben ohne Orchestrator. Eine einzelne Sitzung arbeitet in einem eigenen Worktree auf dem Zweig
  // vorhaben/v-N, das Backend committet, lässt die Abnahmekriterien prüfen und führt den Zweig in den Basiszweig zusammen.
  // Spart die Grundlast von Orchestrator und Planer (gemessen rund 300 k Tokens je Vorhaben).
  async startDirect(pid: string, p: { folder: string; name: string }, pl: plan.Plan, it: plan.Item, n: { vorgezogen: boolean; grund: string }) {
    const r = RS(pid);
    try {
      const base = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
      const baseCommit = (await haupt.git(p.folder, ['rev-parse', 'HEAD'])).trim();
      const branch = 'vorhaben/' + it.id; const wtPath = p.folder.replace(/[\\/]+$/, '') + '.wt' + path.sep + it.id;
      await haupt.raeumeArbeitsordner(p.folder, wtPath); // alten Arbeitsordner samt Resten des letzten Laufs entfernen
      try { await haupt.git(p.folder, ['branch', '-D', branch]); } catch { /* gab es nicht */ }
      await haupt.git(p.folder, ['-c', 'core.autocrlf=false', 'worktree', 'add', '-b', branch, wtPath, baseCommit], 60000);
      plan.setStatus(pl, it, 'bearbeitung'); plan.addTalk(it, 'du', 'Direktlauf gestartet (ohne Planer)' + (n.vorgezogen ? ', vorgezogen: ' + n.grund : '')); plan.savePlan(p.folder, pl);
      // Auftrag als Datei im nicht versionierten plan/ des Projekts, damit er nicht im Arbeitszweig landet
      // Derselbe Auftrag wie im Ablauf (Slice Block, Einschätzung), dazu Beschreibung, Arbeitsordner und Schutzhinweis
      const task = auftrag.erneuern(p.folder, it.id, 'direkt', { start: true, pl, direkt: direktInfo(p.folder, wtPath) }) || auftrag.dateiVon(p.folder, it.id, 'direkt');
      r.cur = { itemId: it.id, chatId: ablaufChat(pid), start: Date.now(), netMs: 0, waitMs: 0, inTok: 0, outTok: 0, turns: 0, other: false, modus: 'direkt', procs: new Set(), wait: null, wt: { path: wtPath, branch, base, baseCommit } };
      (r.cur as any).task = task;
      post(pid, `▶ Nr. ${it.id.slice(2)} · ${it.titel}\nProfil ${profile.PROFILE.find((x) => x.id === profile.effektiv(it))!.name}, ein Agent${n.vorgezogen ? ' (vorgezogen: ' + n.grund + ')' : ''}, Arbeitszweig ${branch}.`);
      setNote(pid, 'Arbeitet an Nr. ' + it.id.slice(2) + ' im Direktlauf');
      this.driveDirect(pid).catch((e) => this.halt(pid, 'Fehler im Direktlauf: ' + String(e?.message || e).slice(0, 300)));
    } catch (e: any) {
      r.active = false; r.cur = null;
      const pl2 = plan.loadPlan(p.folder); const it2 = pl2.items.find((x) => x.id === it.id); if (it2 && it2.status === 'bearbeitung') { plan.setStatus(pl2, it2, 'offen'); plan.savePlan(p.folder, pl2); }
      setNote(pid, 'Direktlauf konnte nicht starten: ' + String(e?.message || e).slice(0, 300));
    }
  },
  // Direktlauf: eine Umsetzung als Kindprozess im Arbeitszweig, dann Commit, Prüfung der Abnahmekriterien gegen den Diff,
  // bei FAIL einmal automatisch nachbessern, bei PASS zusammenführen. Alles erscheint im Arbeitsverlauf.
  async driveDirect(pid: string) {
    const r = RS(pid); const c = r.cur; const p = haupt.db.project(pid); if (!c || !p || c.modus !== 'direkt' || c.driving) return;
    const wt = c.wt!; const task = (c as any).task || path.join(p.folder, 'plan', 'lauf', c.itemId + '-direkt.md'); const id = c.itemId;
    const gone = () => r.cur !== c;
    c.driving = true; this.resume(c);
    try {
      if (!wt.baseCommit) { wt.base = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); wt.baseCommit = (await haupt.git(p.folder, ['merge-base', wt.base, wt.branch])).trim(); }
      const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
      for (let round = 0; round < 3; round++) {
        if ((c as any).needRun !== false) {
          post(pid, round === 0 && !(c as any).retried ? '… Umsetzung läuft.' : '… Nachbesserung läuft.');
          const pl1 = plan.loadPlan(p.folder); const it1 = pl1.items.find((x) => x.id === id); const pid1 = it1 ? profile.effektiv(it1) : 'quick';
          const pf1 = profile.PROFILE.find((x) => x.id === pid1)!; const an = profile.grenzen(pid1);
          // Teilrezept laut Hauptrezept; die Rolle steht als goose_model im Rezept. Jede Rolle kann ein Abo mit Vorrang haben (Schlüssel = Rollenname ohne rolle-).
          const dir = profile.ordner(p.folder, haupt.templatePath()); const rolleAlias = profile.rolleIn(dir, pf1.datei);
          const aboKey = /^rolle-[a-z0-9][a-z0-9\-]{0,40}$/.test(rolleAlias) ? rolleAlias.slice(6) : pid1; const aboStd = zugang.fuer(aboKey, zugang.parse(haupt.db.getSetting('zugang')));
          const aboPos = zugang.posOf(zugang.parsePos(haupt.db.getSetting('zugangPos')), aboKey, 99);
          post(pid, '… Teilrezept ' + pf1.name + ' mit ' + (aboStd ? (aboPos > 0 ? 'Zugängen zuerst, Abo ' + aboStd.model + ' als Rückfall, ' : 'Abo ' + aboStd.model + ', Rückfall ') : '') + rollen.anzeigeName(rolleAlias) + '.');
          auftrag.erneuern(p.folder, id, 'direkt', { direkt: direktInfo(p.folder, wt.path) }); // jeder Durchgang bekommt den Auftrag frisch aus dem aktuellen Stand
          let tText = ''; try { tText = fs.readFileSync(task, 'utf8'); } catch { /* */ }
          const dOpts = { vorspann: await kontext.fuerDirekt(wt.path, tText), maxTurns: an.maxTurns };
          const ausfuehren = (zug: { provider: string; model: string } | null) => ablauf.runRecipe(haupt.GOOSE_BIN, dir, pf1.datei, { auftrag: task }, wt.path, path.join(p.folder, 'plan', 'rezepte'), an.timeoutMin * 60000, c.procs!, waechter(pid, c, wt.path, 'Nr. ' + c.itemId.slice(2) + ' · Direktlauf'), { ...dOpts, zugang: zug });
          const x = await haupt.lauf(aboKey, ausfuehren, (t) => post(pid, t), (e) => { (c.wer ||= []).push(e); });
          c.schritt = undefined; c.stille = undefined;
          try { fs.appendFileSync(path.join(p.folder, 'plan', 'lauf', id + '.log'), '[' + new Date().toISOString() + '] Direktlauf -> ' + x.res.code + '\n' + x.res.out.slice(-4000) + x.res.err.slice(-2000) + '\n', 'utf8'); } catch { /* */ }
          if (gone()) return;
          if (x.json?.status === 'BLOCKIERT') { (c as any).needRun = true; return this.halt(pid, 'Die Umsetzung meldet blockiert: ' + String(x.json.zusammenfassung || '').slice(0, 300)); }
          if (x.json?.zusammenfassung) post(pid, '✓ ' + String(x.json.zusammenfassung).slice(0, 500));
        }
        (c as any).needRun = true;
        await haupt.git(wt.path, ['add', '-A']); const stx = (await haupt.git(wt.path, ['status', '--porcelain'])).trim();
        if (stx) await haupt.git(wt.path, [...ident, 'commit', '-m', 'Nr. ' + id.slice(2) + ' (Direktlauf)'], 60000);
        const ahead = Number((await haupt.git(p.folder, ['rev-list', '--count', wt.baseCommit + '..' + wt.branch])).trim()) || 0;
        if (!ahead) return this.halt(pid, 'Der Direktlauf hat nichts geändert');
        const mitPruefer = (() => { const it = plan.loadPlan(p.folder).items.find((x) => x.id === id); return !!profile.PROFILE.find((x) => x.id === (it ? profile.effektiv(it) : 'quick'))?.pruefer; })();
        post(pid, '… Maschinelle Prüfung (Typprüfung und Build).'); setNote(pid, 'Maschinelle Prüfung von Nr. ' + id.slice(2));
        const vorPr = () => { post(pid, '… Prüfer kontrolliert die Abnahmekriterien.'); setNote(pid, 'Prüfer kontrolliert die Abnahmekriterien von Nr. ' + id.slice(2)); };
        let v: Pruefung;
        try { v = await verify(p, c, { basis_commit: wt.baseCommit, integrations_branch: wt.branch }, wt.path, !mitPruefer, vorPr); } catch (e: any) { (c as any).needRun = false; return this.halt(pid, 'Prüfung der Abnahmekriterien fehlgeschlagen: ' + String(e?.message || e).slice(0, 200)); }
        if (gone()) return;
        if (v.urteil === 'FAIL') {
          const pl0 = plan.loadPlan(p.folder); const it0 = pl0.items.find((x) => x.id === id); if (it0) { plan.addTalk(it0, 'planer', 'Prüfer: Abnahmekriterien nicht erfüllt. ' + v.text); plan.savePlan(p.folder, pl0); }
          post(pid, '✕ Prüfer: ' + v.text.slice(0, 500));
          auftrag.erneuern(p.folder, id, 'direkt', { notiz: { art: 'pruefer', text: v.text }, direkt: direktInfo(p.folder, wt.path) }); // ersetzt im Nachbesserungsauftrag jede ältere Rückmeldung
          const gross = /Zeilen, erlaubt/.test(v.text);
          if (gross) {
            (c as any).groesseRunden = Number((c as any).groesseRunden || 0) + 1;
            if ((c as any).groesseRunden <= 2 && round < 2) {
              post(pid, '⚠ Der Größenhelfer greift: ' + v.text.slice(0, 400) + '\n\nDer Lauf bessert von selbst nach, ohne Rückfrage (Runde ' + (c as any).groesseRunden + ' von 2).');
              (c as any).retried = true; (c as any).needRun = true; continue;
            }
            return this.halt(pid, 'Der Größenhelfer kommt auch nach zwei Nachbesserungen nicht durch: ' + v.text.slice(0, 300));
          }
          if (!(c as any).retried) { (c as any).retried = true; continue; }
          return this.halt(pid, 'Der Prüfer sieht Abnahmekriterien auch nach einer Nachbesserung nicht erfüllt');
        }
        let merged = '';
        try {
          const head = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); const dirty = (await haupt.git(p.folder, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
          if (head === wt.base && !dirty && mergeErlaubt()) { await haupt.git(p.folder, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + wt.branch + ' (Goose Weboberfläche)', wt.branch], 120000); const sn = await projektstand.setzen(haupt.git, p.folder, [id], 'Standard'); merged = ' In ' + wt.base + ' zusammengeführt' + (sn ? ', Projekt Stand ' + sn : '') + '.'; }
          else merged = ' Zweig ' + wt.branch + ' wartet auf Übernahme (' + (head !== wt.base ? 'anderer Zweig ausgecheckt' : dirty ? 'ungesicherte Änderungen im Projektordner' : mergeAus()) + ').';
        } catch (e: any) { try { await haupt.git(p.folder, ['merge', '--abort']); } catch { /* */ } merged = ' Merge fehlgeschlagen, Zweig ' + wt.branch + ' bleibt liegen: ' + String(e.message).slice(0, 120); }
        if (merged.startsWith(' In ')) { try { await haupt.git(p.folder, ['worktree', 'remove', '--force', wt.path], 60000); } catch { /* */ } }
        this.pause(c);
        await berichtPosten(pid, p.folder, id, v, wt.baseCommit, wt.branch, 'Nr. ' + id.slice(2) + ' umgesetzt.' + merged);
        this.finish(pid, c, v.text + '.' + merged);
        return;
      }
    } finally { c.driving = false; if (r.cur !== c || c.wait) this.pause(c); }
  },
  // Ein Lauf braucht ein Git-Repository. Fehlt es, legt die App es hier einmal selbst an: init, eine .gitignore,
  // plan/ in .git/info/exclude und der aktuelle Stand als erster Commit. Sonst bliebe der Klick auf «Abarbeiten» mit
  // einer Git-Fehlermeldung stehen, die niemandem sagt, was zu tun ist.
  async repoBereit(pid: string, p: { folder: string; name: string }): Promise<string> {
    const folder = p.folder;
    const hatRepo = fs.existsSync(path.join(folder, '.git'));
    let hatCommit = false;
    if (hatRepo) {
      try { await haupt.git(folder, ['rev-parse', '--verify', '--quiet', 'HEAD']); hatCommit = true; } catch { /* leeres Repository */ }
      if (hatCommit) return '';
    }
    try {
      if (!hatRepo) await haupt.git(folder, ['init'], 60000);
      const gi = path.join(folder, '.gitignore');
      if (!fs.existsSync(gi)) fs.writeFileSync(gi, 'node_modules/\n.env\nThumbs.db\n.DS_Store\n__pycache__/\n*.pyc\n.venv/\n*.log\n');
      // plan/ gehört der App, nicht dem Projektstand: so blockiert es keine Merges und keine Prüfung.
      const ex = path.join(folder, '.git', 'info', 'exclude');
      fs.mkdirSync(path.dirname(ex), { recursive: true });
      const cur = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
      const fehlt = ['plan/', 'PLAN.md'].filter((l) => !cur.split(/\r?\n/).includes(l));
      if (fehlt.length) fs.appendFileSync(ex, (cur && !cur.endsWith('\n') ? '\n' : '') + fehlt.join('\n') + '\n');
      const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
      await haupt.git(folder, ['add', '-A'], 120000);
      await haupt.git(folder, [...ident, 'commit', '--allow-empty', '-m', 'Ausgangsstand (von der Goose Weboberfläche angelegt)'], 120000);
      post(pid, (hatRepo ? '↻ Der Projektordner hatte ein Git-Repository ohne Commit. ' : '↻ Der Projektordner war noch kein Git-Repository. ') + 'Ich habe eins angelegt und den aktuellen Stand als Ausgangspunkt gesichert (plan/ bleibt außen vor). Der Lauf geht weiter.');
      return '';
    } catch (e: any) {
      return 'Der Projektordner ist kein Git-Repository, und es ließ sich keins anlegen: ' + String(e?.message || e).trim().split(/\r?\n/).pop()!.slice(0, 200) + ' Ein Lauf braucht eins, weil jedes Vorhaben in einem eigenen Arbeitszweig läuft.';
    }
  },
};
