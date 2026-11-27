// Reiter Vorhaben in der rechten Leiste: Funktionen und Fehler des Projekts in Bearbeitungsreihenfolge.
// Drei Ansichten: Liste (Zeitleiste), Detail eines Vorhabens mit schmaler Zeitleiste rechts, Vorschlag des Planers.
// Es gibt nur ein Eingabefeld unten; die Kontextleiste darüber zeigt, wohin die Nachricht geht.
// Daten und Regeln liegen im Backend (plan.ts, planner.ts); hier nur Anzeige und Bedienung.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Messung, type Summe } from './Messungen';
import { css } from './css';
import { ProfilWahl, type ProfilId } from './ProfilWahl';
import { api } from './api';
import { mische, entferne, naechsteRunde, normiere } from './entwuerfe';
import { ContextMenu, anchorOf, type MenuAt, type MenuEntry } from './ContextMenu';
import { pushUndo } from './undo';
import { Organisator } from './Organisator';
import { PruefKarte } from './PruefKarte';
import { Laufnotizen, type Laufnotiz } from './Laufnotizen';
import { Vorhabenkarte, type KarteModus } from './Vorhabenkarte';
import { ArtIcon, Dot, MACH, SCHWERE, STATUS, btn, btnOn, dur, dur1, effort, field, gcol, ghost, isOpenS, kurzAusDoc, kt, mono, nrOf, price, small, usd, type Costs, type Estimate, type Group, type Ist, type Item, type Status, type Step, type Talk } from './vorhabenDaten';
import { VerbundText } from './VerbundText';
import { AutoText, AuskText, UngesendetBanner, ZweigBox, ZweigZeile, ersteZeile } from './planTeile';
import { DATEI_ANNAHME, MAX_DATEIEN, dateienHinzunehmen, zumSenden, type DateiAnhang } from './einschaetzerDateien';
import { VerschiebenDialog, type KleinesProjekt } from './PlanVerschieben';
import { Detail, type Act } from './planDetail';

type Vertraeglich = { ok: boolean; gruende: string[]; eintraege: { id: string; nr: number; branch: string; da: boolean; dateien: string[] }[] };
type Auftrag = { id: number; text: string; anhaenge?: DateiAnhang[]; ziel: 'neu' | 'item' | 'nachfolger' | 'revision'; itemId: string | null; art: 'frage' | 'aenderung' | 'einschaetzung' | 'unzufrieden'; chat: string | null };

type Draft = { tags?: string[]; paket?: string | null; art: 'feature' | 'fehler'; titel: string; beschreibung: string; bereich: string; schwere: Item['schwere']; gruppe: string | null; teil: number | null; gruppeKurz?: string | null; abhaengig: string[]; abhaengigNeu: number[]; aehnlich?: string[]; schaetzung: Estimate; uid?: string; zu?: string | null };
type Drafts = { drafts: Draft[]; hinweis: string; text: string; planer: { rolle: string; modell: string }; zu?: string | null };
type Lauf = { verlauf?: string | null; active: boolean; stopAfter: boolean; stopLinie?: { an: boolean; nach: string | null; ziel: string | null }; note: string; at: number; stopOnDev: boolean; devFactor: number; cur: { itemId: string; chatId: string; start: number; netMs: number; turns: number; waiting: boolean; schritt?: string; stille?: number; wer?: { text: string; art: string; warn: string; ausweich: boolean; info: string } | null } | null };
type Lern = { n: number; imBereich: number; abw: number; trend: { vorher: number; nachher: number } | null };
type View = { pakete?: any[]; tagListe?: string[]; niedrig?: string[]; messungen?: Messung[]; summe?: Summe; items: Item[]; groups: Group[]; blocked: Record<string, string>; exists: boolean; next: { id: string; vorgezogen: boolean; grund: string } | null; lauf: Lauf; lern: Lern; ideen?: { id: string; text: string; chat: string | null; erstellt: string }[]; selbst?: { live: string; zweig: string; sauber: boolean; laeuft: boolean; letzte: { ok: boolean; grund: string; ende: string; sek: number } | null; aenderung?: { url: string; id: string; branch: string; seit: number } | null } | null };
type Dlg = { ids: string[]; cascade: string[]; title: string; reason: string };

const DK = 'webui.plan.drafts.';
const textDrafts = new Map<string, string>();
// Warteschlange des Einschaetzers je Projekt. Sie liegt ausserhalb der Komponente, weil das Panel bei jedem
// Projektwechsel neu eingehangen wird (key 'plan-<projektId>' in workspace.ts): der laufende Auftrag und sein
// Ergebnis bleiben so erhalten, statt beim Wechsel aus der Anzeige zu verschwinden.
type ReiheStand = { reihe: Auftrag[]; busy: boolean; nr: number; cErr: string; ctl: AbortController | null; ergebnis: { drafts: any; hinweis: string; text: string; planer?: any; zu: string | null } | null };
const reihen = new Map<string, ReiheStand>();
const reiheHoerer = new Set<() => void>();
const reiheVon = (pid: string): ReiheStand => { let s = reihen.get(pid); if (!s) { s = { reihe: [], busy: false, nr: 0, cErr: '', ctl: null, ergebnis: null }; reihen.set(pid, s); } return s; };
const reiheMelden = () => { reiheHoerer.forEach((f) => f()); };
const STYLE = `@keyframes plIn{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
@keyframes plInR{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
@keyframes plRail{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
@keyframes plFlash{0%{box-shadow:0 0 0 2px var(--acc)}100%{box-shadow:0 0 0 0 transparent}}
@keyframes plBlink{0%,100%{opacity:.18}50%{opacity:1}}
.pl-row{transition:border-color .12s,opacity .12s,background .12s}.pl-row:hover{border-color:var(--acc)!important}
.pl-dot{transition:transform .12s}.pl-dot:hover{transform:scale(1.15)}
.pl-menu button:hover{background:var(--bg)}`;
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* Speicher nicht verfügbar */ } };

export function PlanPanel({ projectId, chatId, notify, onOpenChat, onOpenDash, onOpenBrowser, runChats = {}, projekte = [] }: { projectId: string | null; chatId: string | null; notify: (m: string) => void; onOpenChat: (id: string, anchor?: string) => void; onOpenDash?: () => void; onOpenBrowser?: () => void; runChats?: Record<string, string>; projekte?: KleinesProjekt[] }) {
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState('');
  const [screen, setScreen] = useState<'list' | 'detail' | 'drafts'>('list');
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<'alle' | 'feature' | 'fehler'>('alle');
  const [hide, setHide] = useState(() => lsGet('webui.plan.hide') === '1');
  const [drag, setDrag] = useState<string[] | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [hoverG, setHoverG] = useState<string | null>(null);
  const [kurzEdit, setKurzEdit] = useState<string | null>(null); // Verbund, dessen Kurzbeschreibung gerade getippt wird: solange nicht ziehen
  // Entwurf der Eingabe überlebt das Schließen des Reiters (Speicher pro Projekt, gilt bis zum Neuladen der Seite)
  const [text, setTextRaw] = useState(() => textDrafts.get(projectId || '') ?? '');
  const [aeBusy, setAeBusy] = useState(false);
  const [startBusy, setStartBusy] = useState(false); // Abarbeiten: der Knopf ist waehrend des Starts kurz gesperrt und zeigt das an
  // Zeigt eine Adresse des Änderungsservers im eingebauten Browser: Adresse als Vorschau des Projekts setzen und den Reiter Browser öffnen
  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent).detail; if (!d || d.projectId !== projectId) return;
      api('/api/projects/' + projectId + '/preview', { method: 'PUT', body: { url: d.url } }).then(() => { window.dispatchEvent(new CustomEvent('webui-vorschau', { detail: projectId })); onOpenBrowser?.(); }).catch((x) => notify(x.message)); };
    window.addEventListener('webui-aenderung', h); return () => window.removeEventListener('webui-aenderung', h);
  }, [projectId, onOpenBrowser]);
  const setText = (v: string) => { setTextRaw(v); textDrafts.set(projectId || '', v); };
  // Angehängte Textdateien für den Einschätzer: Notizen, Logs, Messwerte, Code. Sie reisen nur zum Modell mit,
  // nicht in die Vorhabenbeschreibung (Grenzen und Kürzen: server/anhaenge.ts, anhaengeZuText).
  const [dateien, setDateien] = useState<DateiAnhang[]>([]);
  const [dHinweis, setDHinweis] = useState('');
  const [zieh, setZieh] = useState(false); // gerade werden Dateien über dem Eingabefeld gezogen
  const [kind, setKind] = useState<'frage' | 'aenderung' | 'einschaetzung' | 'unzufrieden'>('frage');
  const [revId, setRevId] = useState<string | null>(null); // Revisionsmodus: Einschätzer-Chat zu einem Vorhaben aus der Abnahme
  const [toNew, setToNew] = useState(false);
  // Laufender Auftrag und Fehlermeldung kommen aus dem projektweiten Speicher (reihen oben)
  const pid = projectId || '';
  const [busy, setBusyRaw] = useState(() => reiheVon(pid).busy);
  const [cErr, setCErrRaw] = useState(() => reiheVon(pid).cErr);
  // Nach dem Unmount (der Projektwechsel haengt das Panel neu ein) darf die weiterlaufende Einschaetzung keine lokalen
  // State-Setter mehr aufrufen: React meldet das als Konsolenfehler. Sie schreibt dann nur noch in den Speicher reihen.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const setBusy = (v: boolean) => { reiheVon(pid).busy = v; if (mounted.current) setBusyRaw(v); reiheMelden(); };
  const setCErr = (v: string) => { reiheVon(pid).cErr = v; if (mounted.current) setCErrRaw(v); reiheMelden(); };
  const [dr, setDr] = useState<Drafts | null>(null);
  const [flash, setFlash] = useState<string[]>([]);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [undo, setUndo] = useState<{ text: string; ids: string[]; back?: Record<string, string> } | null>(null);
  const [autoSplit, setAutoSplit] = useState<string | null>(null);
  const [ideeFrom, setIdeeFrom] = useState<string | null>(null);
  const [sureEin, setSureEin] = useState<'ein' | 'zurueck' | null>(null);
  const einRef = useRef(false); const [einStart, setEinStart] = useState(false); // sofort gesetzt: ein zweiter Klick wird verschluckt
  const [verlauf, setVerlauf] = useState<null | { aktuell: any; staende: any[] }>(null);
  const [sureStand, setSureStand] = useState('');
  // Abnahme: Vertraeglichkeitspruefung der vorgemerkten Vorhaben und die Warteschlange des Einschaetzers
  const [vt, setVt] = useState<Vertraeglich | null>(null);
  const [vtBusy, setVtBusy] = useState(false);
  const [reihe, setReiheRaw] = useState<Auftrag[]>(() => reiheVon(pid).reihe);
  const setReihe = (f: (r: Auftrag[]) => Auftrag[]) => { const s = reiheVon(pid); s.reihe = f(s.reihe); if (mounted.current) setReiheRaw(s.reihe); reiheMelden(); };
  const [verband, setVerband] = useState<{ uid: string; titel: string; teile: number } | null>(null);
  // Zielprojekt beim Verschieben eines Vorhabens (Rechtsklick in der offenen Liste)
  const [wegDlg, setWegDlg] = useState<{ ids: string[]; titel: string; verbund: string | null } | null>(null);
  const verlaufLaden = async () => { try { setVerlauf(await api(base + '/staende')); } catch (e: any) { notify(e.message); } };
  const [ideenOpen, setIdeenOpen] = useState(() => lsGet('webui.plan.notizheft') === '1');
  const [seite, setSeite] = useState<'vorhaben' | 'organisator' | 'einspielen'>(() => { const v = lsGet('webui.plan.seite'); return v === 'einspielen' || v === 'organisator' ? v : 'vorhaben'; });
  const toggleNotiz = () => { if (!ideen.length) return; const v = !ideenOpen; setIdeenOpen(v); lsSet('webui.plan.notizheft', v ? '1' : '0'); };
  const [sheetH, setSheetH] = useState(() => Math.max(140, Number(lsGet('webui.plan.notizhoehe')) || 300)); const rootRef = useRef<HTMLDivElement>(null);
  const [slDrag, setSlDrag] = useState(false); const [slOver, setSlOver] = useState<string | null>(null);
  const [dl, setDl] = useState<{ y: number; t: string; x: number; w: number } | null>(null);
  const [sure, setSure] = useState(false);
  const flip = useRef<Map<string, number> | null>(null);
  const listRef = useRef<HTMLDivElement>(null); const listTop = useRef<number | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  // Beim Ziehen am oberen oder unteren Rand der Liste scrollt sie mit; der Handler hört im Fang Modus mit, damit ihn kein Zeilen Handler ausbremst
  useEffect(() => {
    if (!drag && !slDrag) return; let y = -1; let raf = 0;
    const onOver = (e: DragEvent) => { y = e.clientY; };
    const tick = () => {
      const el = listRef.current;
      if (el && y >= 0) { const r = el.getBoundingClientRect(); const zone = 64; let v = 0; if (y < r.top + zone) v = -(r.top + zone - y) / 3; else if (y > r.bottom - zone) v = (y - (r.bottom - zone)) / 3; if (v) el.scrollTop += Math.max(-26, Math.min(26, v)); }
      raf = requestAnimationFrame(tick);
    };
    const onWheel = (e: WheelEvent) => { const el = listRef.current; if (el) { el.scrollTop += e.deltaY; e.preventDefault(); } };
    window.addEventListener('dragover', onOver, true); window.addEventListener('wheel', onWheel, { capture: true, passive: false }); raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener('dragover', onOver, true); window.removeEventListener('wheel', onWheel, true); cancelAnimationFrame(raf); };
  }, [!!drag, slDrag]);
  const follow = useRef(true); const [following, setFollowing] = useState(true);
  const base = '/api/projects/' + projectId + '/plan';

  // Passen die vorgemerkten Zweige konfliktfrei zusammen? Reine Auskunft, veraendert nichts.
  const vtLaden = async () => { setVtBusy(true); try { const r = await api(base + '/vertraeglich'); if (mounted.current) setVt(r); } catch (e: any) { notify(e.message); } if (mounted.current) setVtBusy(false); };
  useEffect(() => {
    if (seite !== 'einspielen' || !view) return;
    let weg = false;
    api(base + '/vertraeglich').then((r: any) => { if (!weg) setVt(r); }).catch(() => { /* nur Auskunft */ });
    return () => { weg = true; };
  }, [seite, view]);

  const load = useCallback(async () => {
    if (!projectId) return;
    try { const v = await api(base); if (mounted.current) { setView(v); setErr(''); } } catch (e: any) { if (mounted.current) setErr(e.message); }
  }, [projectId]);
  useEffect(() => {
    setView(null); setIdeeFrom(null); setSel(null); setScreen('list'); setCErr(''); setTextRaw(textDrafts.get(projectId || '') ?? ''); setToNew(false); follow.current = true; setFollowing(true); listTop.current = null; load();
    setDr(ladeDr());
  }, [projectId]);
  // Ein Projektwechsel haengt das Panel neu ein: Warteschlange und laufender Auftrag kommen aus dem Speicher zurueck.
  useEffect(() => {
    const f = () => { const s = reiheVon(pid); setReiheRaw(s.reihe); setBusyRaw(s.busy); setCErrRaw(s.cErr); };
    reiheHoerer.add(f); f();
    return () => { reiheHoerer.delete(f); };
  }, [pid]);
  // Ein fertiges Ergebnis des Einschaetzers wird nach dem Neueinhaengen hier nachgeholt.
  useEffect(() => {
    const s = reiheVon(pid);
    if (!s.ergebnis) return;
    const e = s.ergebnis; s.ergebnis = null;
    const m = mische(ladeDr()?.drafts || [], (e.drafts as Draft[]).map((d) => ({ ...d, zu: e.zu })));
    saveDr({ drafts: m.liste, hinweis: e.hinweis, text: e.text, planer: e.planer, zu: null });
    if (m.ersetzt) notify(m.ersetzt === 1 ? 'Ein Vorschlag mit gleichem Titel wurde neu eingeschätzt und ersetzt.' : m.ersetzt + ' Vorschläge mit gleichem Titel wurden neu eingeschätzt und ersetzt.');
    setScreen('drafts'); setSel(null); setToNew(false);
  }, [pid, reihe, busy]);
  useEffect(() => {
    const h = (e: Event) => { if ((e as CustomEvent).detail === projectId) load(); };
    window.addEventListener('webui-plan', h); return () => window.removeEventListener('webui-plan', h);
  }, [projectId, load]);
  // Übergabe aus dem Chat: Text in die Eingabe und sofort einschätzen lassen
  const evalRef = useRef<(t: string) => void>(() => {});
  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.projectId === projectId && d.text) evalRef.current(d.text); };
    window.addEventListener('webui-einschaetzen', h); return () => window.removeEventListener('webui-einschaetzen', h);
  }, [projectId]);
  const running = !!view?.lauf?.cur;
  useEffect(() => { if (!running) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [running, load]);
  const saveDr = (d: Drafts | null) => { setDr(d); lsSet(DK + projectId, d ? JSON.stringify(d) : null); };

  // Weiche Verschiebung: Positionen vor der Änderung merken, nach dem Neuzeichnen von der alten Stelle an die neue gleiten lassen
  const snap = () => { const m = new Map<string, number>(); listRef.current?.querySelectorAll('[data-id]').forEach((el) => m.set((el as HTMLElement).dataset.id!, el.getBoundingClientRect().top)); flip.current = m; };
  useLayoutEffect(() => {
    const m = flip.current; if (!m || screen !== 'list') return; flip.current = null;
    listRef.current?.querySelectorAll('[data-id]').forEach((el) => {
      const old = m.get((el as HTMLElement).dataset.id!); if (old == null) return; const d = old - el.getBoundingClientRect().top;
      if (Math.abs(d) > 2 && (el as HTMLElement).animate) (el as HTMLElement).animate([{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
    });
  }, [view]);
  const act: Act = async (path, method, body, okMsg) => {
    if (screen === 'list' && (path === '/order' || method === 'PATCH')) snap();
    try { const r = await api(base + path, { method, body }); if (mounted.current) { setView(r); setErr(''); } if (okMsg) notify(okMsg); return r; }
    catch (e: any) { notify(e.message); return null; }
  };

  const items = view?.items || [];
  const ideen: { id: string; text: string; chat: string | null; erstellt: string }[] = view?.ideen || [];
  // Die Liste gehört dem Projekt: eine Reihenfolge, ausgeführt vom Orchestrator des Projekts. Der Chat am Eintrag ist nur die Herkunft.
  const inScope = (_i: Item) => true;
  const fits = (i: Item) => (filter === 'alle' || i.art === filter) && inScope(i);
  const openEvery = items.filter((i) => isOpenS(i.status));
  const openAll = openEvery.filter(inScope);
  const closed = items.filter((i) => !isOpenS(i.status) && inScope(i));
  const openItems = openEvery.filter(fits);
  const closedPlain = closed.filter((i) => i.status !== 'umgesetzt');
  const lowIds = new Set<string>(view?.niedrig || []);
  const closedShown = hide ? [] : closedPlain.filter((i) => filter === 'alle' || i.art === filter);
  const timeline = [...closedShown, ...openItems];
  const groups = useMemo(() => new Map((view?.groups || []).map((g) => [g.id, g])), [view]);
  // Aktueller Eintrag: der in Bearbeitung, sonst der erste offene (innerhalb des Filters)
  const blocked = view?.blocked || {};
  const free = openItems.filter((i) => !blocked[i.id]);
  const curId = (free.find((i) => i.status === 'bearbeitung') || free[0])?.id || null;
  const selItem = sel ? items.find((i) => i.id === sel) || null : null;

  // Mitscrollen in der Liste: folgt dem aktuellen Eintrag, solange er im Blick ist. Wer wegscrollt, wird nicht zurückgeholt.
  const curEl = () => listRef.current?.querySelector('[data-cur="1"]') as HTMLElement | null;
  const scrollToCur = (smooth: boolean) => {
    const c = listRef.current; if (!c) return; const el = curEl();
    if (!el) { c.scrollTo({ top: c.scrollHeight }); return; }
    const top = el.getBoundingClientRect().top - c.getBoundingClientRect().top + c.scrollTop - 44;
    c.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  };
  useEffect(() => {
    if (screen !== 'list' || !view) return; const c = listRef.current; if (!c) return;
    if (listTop.current != null) { c.scrollTop = listTop.current; listTop.current = null; return; } // Rückkehr aus dem Detail: Stelle beibehalten
    if (follow.current) scrollToCur(false);
  }, [screen, view === null, curId, hide, filter]);
  const onListScroll = () => { const c = listRef.current; const el = curEl(); if (!c || !el) return; const r = el.getBoundingClientRect(), cr = c.getBoundingClientRect(); const vis = r.bottom > cr.top && r.top < cr.bottom; follow.current = vis; setFollowing(vis); };
  useEffect(() => { if (screen === 'detail') (railRef.current?.querySelector('[data-sel="1"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }); }, [sel, screen]);
  useEffect(() => {
    if (!flash.length) return;
    const t = setTimeout(() => (listRef.current?.querySelector('[data-id="' + flash[0] + '"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    const u = setTimeout(() => setFlash([]), 2600); return () => { clearTimeout(t); clearTimeout(u); };
  }, [flash]);

  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 9000); return () => clearTimeout(t); }, [undo]);

  const openDetail = (id: string) => {
    if (screen === 'list' && listRef.current) listTop.current = listRef.current.scrollTop;
    const it = items.find((x) => x.id === id);
    setSel(id); setScreen('detail'); setToNew(false); setCErr(''); setKind('frage'); setRevId(null); setAutoSplit(null);
    if (it && !isOpenS(it.status) && kind === 'aenderung') setKind('frage');
  };
  const openRevision = (id: string) => { openDetail(id); setRevId(id); setKind('unzufrieden'); };
  const goList = () => { setRevId(null); setScreen('list'); setSel(null); setToNew(false); setCErr(''); setAutoSplit(null); };

  // Ziel des Eingabefelds
  const target: 'neu' | 'item' | 'nachfolger' | 'revision' = screen === 'detail' && selItem && !toNew ? (revId === selItem.id && selItem.status === 'umgesetzt' ? 'revision' : isOpenS(selItem.status) ? 'item' : selItem.status === 'fertig' || selItem.status === 'umgesetzt' ? 'nachfolger' : 'neu') : 'neu';
  // Der Einschätzer arbeitet eingereichte Texte der Reihe nach ab; die Eingabe bleibt dabei frei.
  // Jeder abgeschickte Text steht als Info-Zeile über der Eingabe: erste Zeile, gekürzt bis zum blinkenden Punkt.
  const drRef = useRef<Drafts | null>(null); drRef.current = dr;
  const einreihen = (x: Omit<Auftrag, 'id'>) => {
    if (reiheVon(pid).reihe.length >= 6) { notify('Es warten schon sechs Texte. Warte kurz, bis der Einschätzer einen davon erledigt hat.'); return; }
    const s = reiheVon(pid); const id = ++s.nr;
    setReihe((r) => [...r, { ...x, id }]);
  };
  const ausReihe = (id: number) => setReihe((r) => r.filter((x) => x.id !== id));
  // Abbrechen des laufenden Auftrags: erst den eigenen Request loesen, dann den Server bitten, den Aufruf zu beenden.
  // Der Controller haengt am Projekt, deshalb bleibt ein Projektwechsel folgenlos und nur dieser Knopf bricht ab.
  const abbrechen = () => {
    const s = reiheVon(pid); const ctl = s.ctl; s.ctl = null;
    try { ctl?.abort(); } catch { /* schon beendet */ }
    api(base + '/cancel', { method: 'POST' }).catch(() => { /* es lief nichts mehr, das ist in Ordnung */ });
  };
  const evaluateText = (t: string) => {
    const s = t.trim(); if (!s) return;
    setScreen('list'); setSel(null); setToNew(false); setCErr('');
    einreihen({ text: s, ziel: 'neu', itemId: null, art: 'frage', chat: chatId });
  };
  evalRef.current = evaluateText;
  // Angehängte Dateien reisen mit diesem einen Auftrag mit und verschwinden danach wieder. Steht kein Text im Feld,
  // bekommt der Einschätzer einen Satz als Auftrag, damit klar ist, wonach er in den Dateien schauen soll.
  const submit = () => {
    const t = text.trim(); const an = dateien;
    if (!t && !an.length) return;
    einreihen({ text: t || 'Schau bitte in die angehängten Dateien und schätze ein, was daraus als Vorhaben folgt.', anhaenge: an.length ? an : undefined, ziel: target, itemId: selItem?.id || null, art: kind, chat: chatId });
    setText(''); setDateien([]); setDHinweis(''); setCErr('');
  };
  // Ein Auftrag nach dem anderen; danach rueckt der naechste nach und die Info-Zeile verschwindet.
  useEffect(() => {
    if (busy || !reihe.length) return;
    const a = reihe[0];
    const s = reiheVon(pid);
    const ctl = new AbortController(); s.ctl = ctl;
    (async () => {
      setBusy(true); setCErr('');
      try {
        if (a.ziel === 'revision' && a.itemId) {
          const r = await act('/items/' + a.itemId + '/revision', 'POST', { text: a.text, art: a.art === 'einschaetzung' ? 'einschaetzung' : 'unzufrieden', anhaenge: zumSenden(a.anhaenge || []) }, 'Nr. ' + nrOf(a.itemId) + ' ist als Revision wieder in der Vorhabenliste');
          if (!r) throw new Error('');
          if (mounted.current) { setRevId(null); setKind('frage'); }
        } else if (a.ziel === 'item' && a.itemId) {
          const r = await act('/items/' + a.itemId + '/' + (a.art === 'aenderung' ? 'change' : 'discuss'), 'POST', { text: a.text, anhaenge: zumSenden(a.anhaenge || []) }, a.art === 'aenderung' ? 'Änderung nachgetragen und neu eingeschätzt' : undefined);
          if (!r) throw new Error('');
        } else {
          const zu = a.ziel === 'nachfolger' && a.itemId ? a.itemId : null;
          const r: any = await api(base + '/evaluate', { method: 'POST', body: { text: a.text, zu, chat: a.chat, anhaenge: zumSenden(a.anhaenge || []) }, signal: ctl.signal });
          reiheVon(pid).ergebnis = { drafts: r.drafts, hinweis: r.hinweis, text: a.text, planer: r.planer, zu }; reiheMelden();
        }
      } catch (e: any) {
        // Ein ausdruecklicher Abbruch ist kein Fehler: keine Meldung, der Eintrag verschwindet still.
        if (!ctl.signal.aborted && e?.name !== 'AbortError' && e.message) setCErr(e.message);
      }
      finally { if (s.ctl === ctl) s.ctl = null; setReihe((r) => r.filter((x) => x.id !== a.id)); setBusy(false); }
    })();
  }, [reihe, busy, pid]);

  const withoutPlanner = async () => {
    const first = text.trim().split('\n')[0].slice(0, 70);
    if (await act('/items', 'POST', { art: 'feature', titel: first, beschreibung: text, chat: chatId }, 'Ohne Einschätzung angelegt')) { setText(''); setCErr(''); }
  };
  // Selbstumbau: geprüften Stand in die laufende App einspielen. Die App startet dabei neu; die Seite fragt dann ein paar Mal nach dem Ergebnis.
  const einspielen = async (rueckfall: boolean, name?: string) => {
    if (einRef.current) return;
    einRef.current = true; setEinStart(true);
    const vorher = view?.selbst?.letzte?.ende || '';
    try { await api(base + '/einspielen', { method: 'POST', body: { rueckfall, name } }); } catch (e: any) { notify(e.message); einRef.current = false; setEinStart(false); return; }
    notify(rueckfall ? 'Der gewählte Stand wird zurückgeholt. Die App startet gleich neu.' : 'Wird geprüft und eingespielt. Die App startet gleich neu.');
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try { const v: View = await api(base); setView(v); if (v.selbst && !v.selbst.laeuft && v.selbst.letzte && v.selbst.letzte.ende !== vorher) { notify((v.selbst.letzte.ok ? 'Eingespielt, die Seite lädt neu: ' : 'Nicht eingespielt: ') + v.selbst.letzte.grund); if (v.selbst.letzte.ok) setTimeout(() => window.location.reload(), 1800); return; } } catch { /* App startet gerade neu */ }
    }
    notify('Noch kein Ergebnis. Schau später in .runtime/einspielen.log.');
    einRef.current = false; setEinStart(false);
  };
  const dateienWaehlen = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = DATEI_ANNAHME;
    inp.onchange = async () => {
      const r = await dateienHinzunehmen(Array.from(inp.files || []), dateien);
      if (r.neu.length) setDateien((d) => [...d, ...r.neu].slice(0, MAX_DATEIEN));
      setDHinweis(r.fehler.join(' '));
    };
    inp.click();
  };
  // Dateien lassen sich auch direkt auf das Eingabefeld ziehen.
  const dateienAblegen = async (e: React.DragEvent) => {
    e.preventDefault(); setZieh(false);
    const files = Array.from(e.dataTransfer?.files || []); if (!files.length) return;
    const r = await dateienHinzunehmen(files, dateien);
    if (r.neu.length) setDateien((d) => [...d, ...r.neu].slice(0, MAX_DATEIEN));
    setDHinweis(r.fehler.join(' '));
  };
  const saveIdea = async () => {
    const t = text.trim(); if (!t) return;
    if (await act('/ideen', 'POST', { text: t, chat: chatId }, 'Idee gemerkt')) { setText(''); setCErr(''); setIdeeFrom(null); }
  };
  const dropIdea = async (id: string) => {
    const it = ideen.find((x) => x.id === id); if (!it) return;
    if (await act('/ideen/' + id, 'DELETE', undefined, 'Idee verworfen')) pushUndo('Verwerfen einer Idee', () => act('/ideen', 'POST', { text: it.text, chat: it.chat }));
  };
  const ideaToPlan = (id: string) => {
    const it = ideen.find((x) => x.id === id); if (!it) return;
    setText(it.text); setIdeeFrom(id); setToNew(true); setScreen('list'); setSel(null); setCErr('');
    setTimeout(() => document.getElementById('plan-in')?.focus(), 30);
  };
  // Die Liste der Vorschläge liegt im Browserspeicher und wird bei jeder Änderung frisch von dort gelesen, nie aus einem alten
  // Render-Stand. So überschreibt weder ein spät eintreffendes Ergebnis noch ein langes Gespräch am Vorschlag etwas Neueres.
  // Einträge werden über ihre feste Kennung (uid) angesprochen, nie über den Listenplatz.
  const ladeDr = (): Drafts | null => {
    try { const v = lsGet(DK + projectId); if (!v) return null; const j = JSON.parse(v) as Drafts; return { ...j, drafts: normiere(j.drafts || [], j.zu) }; } catch { return null; }
  };
  const aendereDr = (f: (liste: Draft[]) => Draft[]): number => {
    const cur = ladeDr(); if (!cur) return 0;
    const rest = f(cur.drafts);
    saveDr(rest.length ? { ...cur, zu: null, drafts: rest } : null);
    return rest.length;
  };
  const uidsVon = (ks: number[]) => ks.map((k) => dr?.drafts[k]?.uid).filter((x): x is string => !!x);
  // Übernehmen in Runden: je Runde alle Einträge mit demselben Bezug; was angelegt ist, verlässt die Liste sofort, der Rest bleibt liegen
  const nimmtRef = useRef(false);
  const nimm = async (uids: string[]) => {
    if (nimmtRef.current || !uids.length) return;
    nimmtRef.current = true;
    const angelegt: Record<string, string> = {}; const alle: string[] = [];
    try {
      for (;;) {
        const cur = ladeDr(); if (!cur) break;
        const runde = naechsteRunde(cur.drafts, uids, angelegt); if (!runde) break;
        const r: any = await act('/accept', 'POST', { entries: runde.entries, zu: runde.zu, chat: chatId });
        if (!r) break;
        runde.uids.forEach((u, i) => { if (r.created?.[i]) angelegt[u] = r.created[i]; });
        alle.push(...(r.created || []));
        const jetzt = ladeDr();
        if (jetzt) { const rest = entferne(jetzt.drafts, runde.uids, angelegt); saveDr(rest.length ? { ...jetzt, zu: null, drafts: rest } : null); }
      }
    } finally { nimmtRef.current = false; }
    if (!alle.length) return;
    notify(alle.length === 1 ? 'Eintrag übernommen' : alle.length + ' Einträge übernommen');
    setFlash(alle);
    if (!ladeDr()) {
      if (ideeFrom) { const iid = ideeFrom; setIdeeFrom(null); act('/ideen/' + iid, 'DELETE', undefined); }
      setText(''); setScreen('list'); setFilter('alle');
    }
    follow.current = false; setFollowing(false);
  };
  // Ein einzelner Eintrag: gehört er zu einem Verbund, wird er dabei herausgelöst und vorher gefragt
  const takeOne = (k: number) => {
    if (!dr) return;
    const d = dr.drafts[k]; if (!d?.uid) return;
    const teile = d.gruppe ? dr.drafts.filter((x) => x.gruppe === d.gruppe).length : 0;
    if (d.gruppe && d.teil != null && teile >= 2) setVerband({ uid: d.uid, titel: d.gruppe, teile });
    else nimm([d.uid]);
  };
  const acceptAll = () => { if (dr) nimm(uidsVon(dr.drafts.map((_d, i) => i))); };
  // Gespräch an genau einem Vorschlag: die Antwort ersetzt nur diesen Eintrag (nach Kennung), alle anderen bleiben liegen
  const besprechen = async (k: number, text: string): Promise<string> => {
    const d = dr?.drafts[k]; if (!d?.uid) return '';
    const uid = d.uid;
    const r: any = await api(base + '/drafts/discuss', { method: 'POST', body: { draft: d, text } });
    if (r && r.schaetzung) aendereDr((l) => l.map((x) => (x.uid === uid ? { ...x, schaetzung: r.schaetzung } : x)));
    return String(r?.antwort || '');
  };
  const editDraft = (k: number, patch: Partial<Draft>) => {
    const uid = dr?.drafts[k]?.uid; if (!uid) return;
    aendereDr((l) => l.map((d) => (d.uid === uid ? { ...d, ...patch, schwere: (patch.art ?? d.art) === 'fehler' ? (d.schwere ?? 'stoert') : null } : d)));
  };
  const dropDraft = (k: number) => {
    const uid = dr?.drafts[k]?.uid; if (!uid) return;
    if (!aendereDr((l) => entferne(l, [uid]))) setScreen('list');
  };

  // Verschieben: die gezogenen Vorhaben kommen vor das Ziel. Ausgefilterte und erledigte bleiben auf ihren Plätzen.
  // Gesperrt: Vorhaben in Bearbeitung. Solange ihr Prozess läuft, bleiben sie stehen, sonst startet ein zweiter Lauf.
  const laufend = new Set(items.filter((x) => x.status === 'bearbeitung').map((x) => x.id));
  const gesperrtText = 'Ein Vorhaben in Bearbeitung ist gesperrt. Verschieben geht erst, wenn der Prozess abgeschlossen oder abgebrochen ist.';
  const move = (ids0: string[], beforeId: string | null, low?: boolean, top?: boolean) => {
    if (ids0.some((id) => laufend.has(id))) { notify(gesperrtText); return; }
    // Niedrige Priorität gilt immer für das ganze Feature: alle noch offenen Teile wandern gemeinsam, in ihrer Reihenfolge
    const eltern = new Set(ids0.map((id) => items.find((x) => x.id === id)?.eltern).filter(Boolean));
    // Nur wenn sich der Niedrig-Status aendert, wandern alle offenen Teile mit: die niedrige Prioritaet gilt fuers ganze Feature.
    // Beim reinen Umsortieren bleibt es bei den gezogenen Zeilen, sonst reisst das Ziehen den ganzen Verbund mit.
    const wechsel = low !== undefined && low !== lowIds.has(ids0[0]);
    const ids = !eltern.size || !wechsel ? ids0 : openItems.filter((x) => ids0.includes(x.id) || (!!x.eltern && eltern.has(x.eltern) && !x.gruppe)).map((x) => x.id);
    // Nur die gezogenen Vorhaben wandern; Voraussetzungen bleiben liegen, wo sie stehen.
    const seq = openItems.map((i) => i.id).filter((x) => !ids.includes(x));
    // Einrastpunkt über der niedrigen Priorität: die gezogenen Vorhaben kommen vor das erste niedrige der ganzen Liste,
    // nicht nur der Ansicht, und nie hinter sich selbst, sonst landeten sie am Ende der niedrigen Liste
    const rest = top ? items.map((i) => i.id).filter((x) => !ids.includes(x)) : [];
    const ziel = top ? rest.find((id) => lowIds.has(id)) : beforeId;
    // In die niedrige Reihe ablegen heisst ans Ende der niedrigen Reihe: dort wird zuletzt gearbeitet.
    // Gibt es noch keine niedrigen, hinter das letzte offene Vorhaben; sonst ganz ans Ende.
    const lowEnde = top && low === true ? (() => {
      let letzterLow = -1, letztesOffen = -1;
      rest.forEach((id, k) => { const it = items.find((x) => x.id === id); if (!it) return; if (lowIds.has(id)) letzterLow = k; if (isOpenS(it.status)) letztesOffen = k; });
      return letzterLow >= 0 ? letzterLow + 1 : letztesOffen >= 0 ? letztesOffen + 1 : rest.length;
    })() : -1;
    // Liegt das Ziel selbst im mitreisenden Satz (etwa eine Voraussetzung), gibt es in seq keine Stelle.
    // Dann kommt der Satz vor den ersten Eintrag, der im Gesamtbild hinter dem Ziel steht; sonst landete er ganz unten.
    const idxAll = new Map(items.map((x, k) => [x.id, k]));
    let at = (() => {
      if (lowEnde >= 0) return lowEnde;
      if (!ziel) return top ? rest.length : seq.length;
      if (top) return rest.indexOf(ziel);
      if (seq.includes(ziel)) return seq.indexOf(ziel);
      if (!idxAll.has(ziel)) return seq.length;
      const b = idxAll.get(ziel)!; const k = seq.findIndex((id) => (idxAll.get(id) ?? 0) >= b);
      return k < 0 ? seq.length : k;
    })();
    // Die Trennlinie haelt beide Bereiche auseinander: normale Vorhaben bleiben darueber ("ans Ende" heisst bei ihnen
    // das Ende der normalen Reihe), niedrige rutschen nicht darunter, auch wenn "ganz nach oben" gedrueckt wird.
    if (!top) {
      const gr = seq.findIndex((id) => lowIds.has(id)); const grenze = gr < 0 ? seq.length : gr;
      if (low !== true && at > grenze) at = grenze;
      if (low !== false && at < grenze && ids0.some((id) => lowIds.has(id))) at = grenze;
    }
    if (!top) seq.splice(at < 0 ? seq.length : at, 0, ...ids);
    const shown = new Set(openItems.map((i) => i.id)); let k = 0;
    const full = top ? [...rest.slice(0, at), ...ids, ...rest.slice(at)] : items.map((i) => (shown.has(i.id) ? seq[k++] : i.id));
    const old = items.map((i) => i.id);
    // Ein laufendes Vorhaben behaelt seinen Platz. Wuerde es durch das Verschieben verrutschen, lehnt der Server ab: hier gleich abbrechen.
    const altPos = new Map(items.map((x, k) => [x.id, k])); const neuPos = new Map(full.map((x, k) => [x, k]));
    if ([...laufend].some((id) => altPos.has(id) && altPos.get(id) !== neuPos.get(id))) { notify(gesperrtText); return; }
    const lowChanged = low !== undefined && ids.some((id) => lowIds.has(id) !== low); const warLow = lowIds.has(ids[0]);
    if (full.join() !== old.join() || lowChanged) {
      // Sofort an der neuen Stelle zeigen, damit das Vorhaben nicht zurueckspringt; die Antwort des Servers bestaetigt die Reihenfolge
      snap(); const nr = ++orderNr.current; const byId = new Map(items.map((i) => [i.id, i]));
      setView((v) => (v ? { ...v, items: full.map((id) => byId.get(id)!).filter(Boolean) } : v));
      api(base + '/order', { method: 'POST', body: { order: full, niedrig: low === undefined ? undefined : { ids, wert: low } } })
        .then((r: any) => { if (nr === orderNr.current) setView(r); })
        .catch((e: any) => { notify(e.message); if (nr === orderNr.current) load(); });
      pushUndo(low ? 'Verschieben in die niedrige Priorität' : 'Verschieben in der Vorhabenliste', () => act('/order', 'POST', { order: old, niedrig: low === undefined ? undefined : { ids, wert: warLow } }));
    }
  };
  // Ganz nach oben oder unten: nach oben heißt vor das erste noch nicht begonnene Vorhaben, ein laufendes bleibt vorn
  const toEnd = (ids: string[], dir: -1 | 1) => {
    const rest = openItems.filter((x) => !ids.includes(x.id));
    if (dir < 0) { const f = rest.find((x) => x.status === 'offen'); if (f) move(ids, f.id); else move(ids, null); } else move(ids, null);
  };
  const atEnd = (ids: string[], dir: -1 | 1) => {
    const seq = openItems.map((x) => x.id); const rest = openItems.filter((x) => !ids.includes(x.id)); if (!rest.length) return true;
    if (dir > 0) return ids.every((id, k) => seq[seq.length - ids.length + k] === id);
    const f = rest.find((x) => x.status === 'offen'); const at = f ? seq.indexOf(f.id) : seq.length;
    return seq.slice(Math.max(0, at - ids.length), at).join() === ids.join() || seq.indexOf(ids[0]) < 0;
  };
  // Zulässige Ablagestellen schon beim Ziehen: ein Teil darf nicht vor seinen Vorgänger oder hinter seinen Nachfolger
  const validDrop = (targetId: string): boolean => {
    if (!drag) return false; if (drag.includes(targetId)) return false;
    const seq = openItems.map((i) => i.id).filter((x) => !drag.includes(x));
    // Ueber ein laufendes Vorhaben darf nichts rutschen: es bleibt an seinem Platz, bis der Prozess endet.
    const laufEnde = Math.max(-1, ...[...laufend].map((id) => seq.indexOf(id)));
    if (targetId === '__lowtop') return true; // Einrastpunkt ueber der niedrigen Prioritaet: immer erlaubt, setzt niedrig
    if (targetId === '__normal') return true; // zurueck aus der niedrigen Prioritaet, ganze Features wandern gemeinsam
    if (targetId === '__lowend') return true; // ans Ende der niedrigen Reihe: dort wird zuletzt gearbeitet
    if (targetId === '__normalend') return true; // ans Ende der normalen Reihe, direkt oberhalb der Trennlinie
    const j = targetId === '__end' ? seq.length : seq.indexOf(targetId); if (j < 0) return false;
    if (j <= laufEnde) return false;
    if (drag.length === 1) {
      const it = items.find((x) => x.id === drag[0]);
      // Eine offene Voraussetzung bleibt liegen, also darf das Vorhaben nicht davor rutschen. Sonst lehnt der Server ab.
      if (it && isOpenS(it.status)) for (const d of it.abhaengig) { const dep = items.find((x) => x.id === d); if (dep && isOpenS(dep.status) && !drag.includes(d)) { const dp = seq.indexOf(d); if (dp >= 0 && j <= dp) return false; } }
      if (it?.eltern && it.teil != null) {
        const sib = openItems.filter((x) => x.eltern === it.eltern && x.id !== it.id && x.teil != null);
        const lo = Math.max(-1, ...sib.filter((x) => x.teil! < it.teil!).map((x) => seq.indexOf(x.id)));
        const his = sib.filter((x) => x.teil! > it.teil!).map((x) => seq.indexOf(x.id)); const hi = his.length ? Math.min(...his) : seq.length;
        if (!(j > lo && j <= hi)) return false;
      }
    }
    return true;
  };
  const startDrag = (ids: string[], e: React.DragEvent) => { e.stopPropagation(); if (ids.some((id) => laufend.has(id))) { notify(gesperrtText); return; } setDrag(ids); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', ids.join(',')); } catch { /* Firefox verlangt Daten */ } };
  const endDrag = () => { setDrag(null); setOver(null); setDl(null); };
  const orderNr = useRef(0);
  // Einfuegeposition aus der Maushoehe: die erste offene Zeile, deren Mitte unter dem Zeiger liegt. So trifft auch die Luecke zwischen zwei Zeilen.
  const zielAusY = (y: number): string | null => {
    const el = listRef.current; if (!el) return null;
    const offen = new Set(openItems.map((i) => i.id)); let ziel: string | null = null;
    el.querySelectorAll('[data-id]').forEach((n) => {
      const id = (n as HTMLElement).dataset.id!; if (ziel != null || !offen.has(id)) return;
      const r = n.getBoundingClientRect(); if (y < r.top + r.height / 2) ziel = id;
    });
    return ziel || '__end';
  };
  const zeigLinie = (z: string) => {
    const el = listRef.current; const n = el ? (el.querySelector('[data-id="' + z + '"]') as HTMLElement | null) : null;
    if (!el || !n) { setDl(null); return; }
    const box = el.getBoundingClientRect(); const r = n.getBoundingClientRect();
    setDl({ y: r.top - 3, t: z.startsWith('__') ? 'hinter das letzte Vorhaben' : 'vor Nr. ' + nrOf(z), x: box.left, w: box.width });
  };
  const rowOver = (e: React.DragEvent) => { if (!drag || slDrag) return; const z = zielAusY(e.clientY); if (z && validDrop(z)) { e.preventDefault(); e.stopPropagation(); setOver(z); zeigLinie(z); } };
  const rowDrop = (e: React.DragEvent) => { if (!drag || slDrag) return; const z = zielAusY(e.clientY); if (z && validDrop(z)) { e.preventDefault(); e.stopPropagation(); move(drag, z === '__end' ? null : z, z === '__end' ? false : lowIds.has(z)); } endDrag(); };
  const dropProps = (targetId: string) => ({
    onDragOver: (e: React.DragEvent) => { if (slDrag) return; if (validDrop(targetId)) { e.preventDefault(); e.stopPropagation(); setOver(targetId); } },
    onDrop: (e: React.DragEvent) => { if (slDrag) return; e.preventDefault(); e.stopPropagation(); if (drag && validDrop(targetId)) { if (targetId === '__lowtop' || targetId === '__lowend') move(drag, null, true, true); else if (targetId === '__normal' || targetId === '__normalend') move(drag, null, false); else { const raus = targetId === '__end'; const wert = raus ? false : lowIds.has(targetId); move(drag, raus ? null : targetId, wert); } } endDrag(); },
  });

  // Einheiten der Liste: hintereinander liegende Teile eines Features bilden einen Block, alles andere steht einzeln
  const units = (): string[][] => {
    const out: string[][] = []; let k = 0;
    while (k < openItems.length) {
      const i = openItems[k]; let j = k;
      if (i.eltern) while (j + 1 < openItems.length && openItems[j + 1].eltern === i.eltern) j++;
      out.push(openItems.slice(k, j + 1).map((x) => x.id)); k = j + 1;
    }
    return out;
  };
  // Folgen eines Verwerfens: spätere Teile desselben Features und alles, was davon abhängt
  const cascadeOf = (ids: string[]): string[] => {
    const set = new Set(ids); let again = true;
    while (again) {
      again = false;
      for (const x of items) {
        if (x.status !== 'offen' || set.has(x.id)) continue;
        const later = !!x.eltern && x.teil != null && [...set].some((id) => { const y = items.find((z) => z.id === id); return y?.eltern === x.eltern && y.teil != null && y.teil < x.teil!; });
        if (later || x.abhaengig.some((a) => set.has(a))) { set.add(x.id); again = true; }
      }
    }
    return [...set].filter((id) => !ids.includes(id));
  };
  const askDiscard = (ids: string[], title: string) => setDlg({ ids, cascade: cascadeOf(ids), title, reason: '' });
  const doDiscard = async (ids: string[], reason: string) => {
    setDlg(null); const done: string[] = []; const back: Record<string, string> = {}; // back: Status vor dem Verwerfen, für Rückgängig
    for (const id of ids) { const it = items.find((x) => x.id === id); back[id] = it?.status || 'offen'; const r = await act('/items/' + id, 'PATCH', { status: 'verworfen', grund: reason }); if (!r) break; done.push(id); }
    if (done.length) {
      setUndo({ text: done.length === 1 ? 'Nr. ' + nrOf(done[0]) + ' verworfen' : done.length + ' Vorhaben verworfen', ids: done, back });
      pushUndo(done.length === 1 ? 'Verwerfen von Nr. ' + nrOf(done[0]) : 'Verwerfen von ' + done.length + ' Vorhaben', async () => { for (const id of [...done].reverse()) { if (!(await act('/items/' + id, 'PATCH', { status: back[id] || 'offen' }))) break; } setUndo(null); });
    }
  };
  const doUndo = async () => { if (!undo) return; const ids = [...undo.ids].reverse(); const back = undo.back || {}; setUndo(null); for (const id of ids) { if (!(await act('/items/' + id, 'PATCH', { status: back[id] || 'offen' }))) break; } };
  // Wiederherstellen führt dorthin zurück, wo es herkam: ein in der Abnahme verworfenes Vorhaben wieder in die Abnahme,
  // ein offenes wieder in die Warteschlange.
  const restore = (i: Item) => act('/items/' + i.id, 'PATCH', { status: (i as any).umgesetzt ? 'umgesetzt' : 'offen' }, 'Nr. ' + nrOf(i.id) + ' wiederhergestellt');

  // Menü eines Vorhabens: für die drei Punkte im Detail und für den Rechtsklick in der Liste und in der Zeitleiste
  const menuFor = (i: Item, block?: string[]): MenuEntry[] => {
    const isOpen = isOpenS(i.status); const e: MenuEntry[] = [];
    if (!(screen === 'detail' && sel === i.id)) e.push({ label: i.status === 'fertig' || i.status === 'umgesetzt' ? 'Öffnen, Nachbesserung beschreiben' : 'Öffnen', run: () => openDetail(i.id) });
    if (i.status === 'bearbeitung' && view?.lauf?.cur?.itemId === i.id) e.push({ label: 'Lauf öffnen', run: () => onOpenChat(view.lauf.cur!.chatId, 'Nr. ' + nrOf(i.id)) });
    else if (view?.lauf?.verlauf && (i.status === 'umgesetzt' || i.status === 'fertig' || i.status === 'bearbeitung') && !runChats[nrOf(i.id)]) e.push({ label: 'Im Arbeitsverlauf zeigen', run: () => onOpenChat(view.lauf.verlauf!, 'Nr. ' + nrOf(i.id)) });
    if (runChats[nrOf(i.id)]) e.push({ label: 'Früheren Lauf öffnen', hint: 'aus der Zeit vor dem Arbeitsverlauf', run: () => onOpenChat(runChats[nrOf(i.id)]) });
    if (i.status === 'bearbeitung' && view?.lauf?.cur?.itemId !== i.id) e.push({ label: 'Zurück auf offen', run: () => act('/items/' + i.id, 'PATCH', { status: 'offen' }, 'Nr. ' + nrOf(i.id) + ' ist wieder offen') });
    if (i.status === 'umgesetzt' && i.direkt && i.uebernommen && !i.eingespielt) e.push({ label: 'Nicht mitspielen', hint: 'Bleibt umgesetzt, geht beim Einspielen aber nicht mit', run: () => act('/items/' + i.id + '/vormerken', 'POST', { an: false }, 'Nr. ' + nrOf(i.id) + ' geht beim Einspielen nicht mit') });
    if (i.status === 'umgesetzt' && !i.uebernommen && view?.lauf?.cur?.itemId !== i.id) e.push({ label: 'Für den Hauptzweig vormerken', hint: 'Zusammengeführt wird beim Einspielen im Reiter Abnahme', run: () => act('/items/' + i.id + '/vormerken', 'POST', { an: true }, 'Nr. ' + nrOf(i.id) + ' ist für den Hauptzweig vorgemerkt') });
    if (i.status === 'umgesetzt') e.push({ label: 'Revision beschreiben …', run: () => openRevision(i.id) });
    if (i.status === 'umgesetzt') e.push({ label: 'Passt, als fertig bestätigen', run: () => act('/items/' + i.id, 'PATCH', { status: 'fertig' }, 'Nr. ' + nrOf(i.id) + ' ist fertig') });
    if (isOpen) {
      const ids = block && block.length > 1 ? block : [i.id]; const what = ids.length > 1 ? 'Ganzen Block' : 'Vorhaben';
      if (e.length) e.push({ label: '', sep: true });
      e.push({ label: what === 'Vorhaben' ? 'Ganz nach oben' : 'Ganzen Block ganz nach oben', run: () => toEnd(ids, -1), disabled: i.status === 'bearbeitung' || atEnd(ids, -1) });
      e.push({ label: what === 'Vorhaben' ? 'Ganz nach unten' : 'Ganzen Block ganz nach unten', run: () => toEnd(ids, 1), disabled: i.status === 'bearbeitung' || atEnd(ids, 1) });
      if (lowIds.has(i.id)) e.push({ label: 'Zurück in die normale Liste', hint: 'ans Ende der normalen Vorhaben', run: () => move(ids, null, false) });
      else e.push({ label: 'In die niedrige Priorität', hint: 'kommt erst, wenn alles andere erledigt ist', run: () => move(ids, null, true), disabled: i.status === 'bearbeitung' });
      // Im falschen Projekt gelandet: hier geht es hinüber. Ein Teil zieht seinen ganzen Verbund mit, damit drüben kein halber Verbund steht.
      if (projekte.some((p) => p.id !== projectId)) {
        const g = i.eltern ? groups.get(i.eltern) : i.gruppe ? groups.get(i.id) : undefined;
        e.push({ label: what === 'Vorhaben' ? 'In ein anderes Projekt verschieben …' : 'Ganzen Block in ein anderes Projekt verschieben …', hint: g ? 'ganzer Verbund' : undefined,
          run: () => setWegDlg({ ids, titel: (what === 'Vorhaben' ? 'Nr. ' + nrOf(i.id) + ' · ' : 'Alle ' + ids.length + ' Teile von ') + i.titel, verbund: g ? g.titel : null }) });
      }
      if (i.art === 'feature' && i.status === 'offen' && !i.eltern) e.push({ label: 'In Teile aufteilen …', run: () => { openDetail(i.id); setAutoSplit(i.id); } });
      if (i.eltern && groups.get(i.eltern) && items.filter((x) => x.eltern === i.eltern && !x.gruppe).every((x) => x.status === 'offen'))
        e.push({ label: 'Teile wieder zusammenfügen …', run: () => { const g = groups.get(i.eltern!)!; if (window.confirm('Die ' + g.total + ' Teile von «' + g.titel + '» werden wieder zu einem einzigen Vorhaben Nr. ' + nrOf(g.id) + '. Die Beschreibungen werden der Reihe nach übernommen, die Einschätzung ist dann die Summe der Teile.')) act('/items/' + g.id + '/merge', 'POST', {}, 'Wieder zu einem Vorhaben zusammengefügt'); } });
      if (i.art === 'fehler') for (const [k, v] of Object.entries(SCHWERE)) if (k !== i.schwere) e.push({ label: 'Schweregrad: ' + v, run: () => act('/items/' + i.id, 'PATCH', { schwere: k }) });
    }
    if (e.length) e.push({ label: '', sep: true });
    if (i.status === 'offen' || i.status === 'umgesetzt') e.push({ label: 'Verwerfen …', hint: i.status === 'umgesetzt' ? 'aus der Abnahme' : undefined, run: () => askDiscard([i.id], 'Nr. ' + nrOf(i.id) + ' · ' + i.titel) });
    if (i.status === 'offen' && block && block.length > 1) e.push({ label: 'Ganze Gruppe verwerfen …', run: () => askDiscard(block.filter((id) => items.find((x) => x.id === id)?.status === 'offen'), 'Alle ' + block.length + ' Teile von «' + (groups.get(i.eltern || '')?.titel || 'Feature') + '»') });
    if (i.status === 'verworfen') e.push({ label: 'Wiederherstellen', run: () => restore(i) });
    if (i.status !== 'fertig') e.push({ label: 'Endgültig löschen …', danger: true, run: () => { if (window.confirm('«' + i.titel + '» endgültig löschen? Besser ist «Verwerfen», das bleibt nachvollziehbar.')) act('/items/' + i.id, 'DELETE').then((r) => { if (r && sel === i.id) goList(); }); } });
    return e;
  };
  const ctxProps = (i: Item, block?: string[]) => ({
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, entries: menuFor(i, block) }); },
  });
  const keyProps = (i: Item, block?: string[]) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') openDetail(i.id);
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const a = anchorOf(e.currentTarget); setMenu({ ...a, entries: menuFor(i, block) }); }
  };

  if (!projectId) return <div style={css('padding:16px;font-size:13px;color:var(--mu)')}>Die Vorhabenliste gehört zu einem Projekt. In losen Chats gibt es sie nicht.</div>;
  if (err) return <div style={css('padding:16px;font-size:13px;color:var(--err)')}>{err}</div>;
  if (!view) return <div style={css('padding:16px;font-size:13px;color:var(--mu)')}>Lade …</div>;

  const counted = items.filter((i) => i.status !== 'verworfen' && inScope(i));
  const doneN = counted.filter((i) => i.status === 'fertig').length; const implN = counted.filter((i) => i.status === 'umgesetzt').length;
  const pct = counted.length ? Math.round((doneN / counted.length) * 100) : 0; const pctImpl = counted.length ? Math.round((implN / counted.length) * 100) : 0;
  const fixesOf = (id: string) => items.filter((x) => x.zu === id && isOpenS(x.status)).length; // offene Nachbesserungen zu einem Vorhaben
  const rest = openAll.reduce((a, i) => { const k = i.schaetzung?.kosten; if (!k) return a; return { usd: a.usd + k.erw, tmin: a.tmin + k.tokensMin, tmax: a.tmax + k.tokensMax, smin: a.smin + (k.secMin || 0), smax: a.smax + (k.secMax || 0), n: a.n + 1, unk: a.unk || k.unbekannt }; }, { usd: 0, tmin: 0, tmax: 0, smin: 0, smax: 0, n: 0, unk: false });

  // ---------- Abarbeiten ----------
  const lauf = view.lauf; const lc = lauf?.cur; const lcItem = lc ? items.find((x) => x.id === lc.itemId) : null;
  const runAct = (action: string, extra: any = {}) => act('/lauf', 'POST', { action, ...extra });
  // Abarbeiten: der Knopf bleibt während des Starts gesperrt und zeigt «startet …», damit ein Klick sichtbar etwas tut.
  // Scheitert der Start, wird die Ansicht neu geladen, damit der Grund aus dem Lauf (Notiz, Status) sofort dasteht.
  const startLauf = async () => {
    if (startBusy) return; setStartBusy(true);
    try {
      const r = await runAct('start');
      // Jeder Klick bekommt eine sichtbare Antwort: entweder welches Vorhaben jetzt läuft oder den Grund, warum nichts startet.
      if (!r) { load(); return; }
      const lc2 = r?.lauf?.cur;
      notify(lc2 ? 'Nr. ' + nrOf(lc2.itemId) + ' ist in Bearbeitung' : (r?.lauf?.note || 'Abarbeitung gestartet'));
    } finally { setStartBusy(false); }
  };
  const mins = (ms: number) => { const m = Math.round(ms / 60000); return m < 1 ? 'unter 1 Min' : m + ' Min'; };
  const sb = view?.selbst; const sbBusy = !!lc || !!sb?.laeuft || einStart;
  // Änderungsserver (Port 4790): zeigt den Code eines Vorhaben Zweigs, geöffnet im eingebauten Browser.
  const aenderungStarten = async (id: string) => {
    setAeBusy(true); notify('Änderungsserver wird gebaut und gestartet, das dauert einige Sekunden …');
    try { const r = await api(base + '/items/' + id + '/vorschau', { method: 'POST', body: {} }); window.dispatchEvent(new CustomEvent('webui-aenderung', { detail: { projectId, url: r.url } })); notify('Änderungsserver zeigt jetzt Nr. ' + nrOf(id) + ', im Reiter Browser'); }
    catch (e: any) { notify(e.message); }
    setAeBusy(false); load();
  };
  const aenderungBeenden = async (id: string) => { setAeBusy(true); try { await api(base + '/items/' + id + '/vorschau', { method: 'DELETE', body: {} }); } catch (e: any) { notify(e.message); } setAeBusy(false); load(); };
  const umgesetzt = items.filter((i) => i.status === 'umgesetzt' && inScope(i));
  // Vorgemerkt heisst: Zweig geprueft und fuer den Hauptzweig bestimmt; eingespielt heisst: steckt schon in der laufenden App.
  // Direkt aus dem Chat gemeldete Vorhaben stehen wie jedes andere umgesetzte Vorhaben unter "Umgesetzt, wartet auf dich",
  // solange sie nicht eingespielt sind. Erst das Einspielen bringt sie in die Liste "Eingespielt, noch nicht geprueft".
  // Direktvorhaben aus Chats gelten als übernommen und gehen beim Einspielen mit; sie gehören deshalb in diese Liste.
  const vorgemerktItems = umgesetzt.filter((i) => !!i.uebernommen && !i.eingespielt);
  const eingespieltItems = umgesetzt.filter((i) => !!i.eingespielt);
  const offenUmgesetzt = umgesetzt.filter((i) => !i.eingespielt && (!i.uebernommen || !!i.direkt));
  // Der Einspielknopf bleibt gesperrt, solange die Zweige der vorgemerkten Vorhaben nicht zusammenpassen; Direktvorhaben gehen mit.
  const vtSperrt = umgesetzt.some((i) => !!i.uebernommen && !i.eingespielt) && !(vt && vt.ok); const einspielGrund = !sb ? 'Nur bei einem Entwicklungsstand der Weboberfläche' : sbBusy ? 'Es wird gerade gearbeitet oder eingespielt' : !sb.sauber ? 'Im Entwicklungsstand gibt es ungesicherte Änderungen' : vtSperrt ? 'Die vorgemerkten Zweige passen nicht zusammen' : '';
  const selbstBar = sb ? (
    <div style={css('display:flex;flex-direction:column;gap:5px;padding:7px 8px;border-radius:8px;border:1px dashed var(--bd);font-size:11.5px')}>
      <div style={css('color:var(--mu);line-height:1.45')} title={'Laufende Installation: ' + sb.live}>Entwicklungsstand der Oberfläche · Zweig {sb.zweig || '?'}{sb.sauber ? '' : ' · ungesicherte Änderungen'}</div>
      {sb.letzte && <div style={css('line-height:1.45;color:' + (sb.letzte.ok ? 'var(--tx)' : 'var(--err)'))}>Zuletzt {sb.letzte.ok ? '✓' : '✕'} {new Date(sb.letzte.ende).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}: {sb.letzte.grund}</div>}
      <div style={css('display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:5px 0;border-top:1px solid var(--bd);border-bottom:1px solid var(--bd)')}>
        <span style={css('flex:1 1 auto;color:' + (sb.aenderung ? 'var(--tx)' : 'var(--mu)'))} title="Zweiter Server auf Port 4790, der den Code eines fertigen Vorhabens zeigt, getrennt von der Hauptanwendung. Er zeigt immer genau ein Vorhaben.">Änderungsserver: {sb.aenderung ? 'zeigt Nr. ' + nrOf(sb.aenderung.id) : 'aus. Zum Ansehen bei einem fertigen Vorhaben „Testen“ drücken.'}</span>
        {sb.aenderung && <><button onClick={() => window.dispatchEvent(new CustomEvent('webui-aenderung', { detail: { projectId, url: sb.aenderung!.url } }))} style={css(btn)}>Öffnen</button><button disabled={aeBusy} onClick={() => aenderungBeenden(sb.aenderung!.id)} style={css(btn)}>Beenden</button></>}
      </div>
      <div style={css('display:flex;flex-wrap:wrap;gap:6px')}>
        <button disabled={sbBusy || !sb.sauber || vtSperrt} onClick={() => { if (sureEin === 'ein') { setSureEin(null); einspielen(false); } else { setSureEin('ein'); setTimeout(() => setSureEin(null), 4000); } }}
          title="Führt alle vorgemerkten Vorhaben in einem Zug in den Hauptzweig zusammen und spielt dann ein: Prüft den Stand (Typprüfung, Build), sichert die laufende App, ersetzt sie und startet neu. Bei einem Fehlstart kehrt die App selbst zum alten Stand zurück." style={css(btn + 'height:26px;' + (sbBusy || !sb.sauber || vtSperrt ? 'opacity:.5;cursor:default;' : ''))}>{sb.laeuft || einStart ? 'Wird eingespielt …' : sureEin === 'ein' ? 'Wirklich einspielen?' : 'In die laufende App einspielen' + (vorgemerktItems.length ? ' (' + vorgemerktItems.length + ' Vorhaben)' : '')}</button>
        <button disabled={sbBusy} onClick={() => { if (verlauf) setVerlauf(null); else verlaufLaden(); }}
          title="Zeigt alle gesicherten Stände der laufenden App. Du wählst, zu welchem du zurückgehst; der heutige Stand wird vorher gesichert." style={css(ghost + (sbBusy ? 'opacity:.5;cursor:default;' : ''))}>{verlauf ? 'Versionsverlauf schließen' : 'Versionsverlauf'}</button>
      </div>
      {vtSperrt && <div role="status" style={css('font-size:11.5px;line-height:1.5;color:var(--err)')}>Erst die Verträglichkeit herstellen: {(vt && vt.gruende.join(' ')) || 'wird geprüft …'}</div>}
      {verlauf && <div style={css('display:flex;flex-direction:column;gap:4px;max-height:260px;overflow:auto')}>
        <div style={css('padding:5px 7px;border-radius:6px;background:var(--bg);line-height:1.4')}><b>Aktuell</b>{verlauf.aktuell ? ': ' + (verlauf.aktuell.betreff || 'ohne Beschreibung') + ' (' + String(verlauf.aktuell.commit || '').slice(0, 7) + '), eingespielt ' + new Date(verlauf.aktuell.eingespielt || verlauf.aktuell.zeit).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ': noch nicht erfasst, wird beim nächsten Einspielen festgehalten'}</div>
        {verlauf.staende.length === 0 && <div style={css('color:var(--mu)')}>Es gibt noch keine gesicherten Stände.</div>}
        {verlauf.staende.map((st: any) => <div key={st.name} style={css('display:flex;gap:6px;align-items:center;padding:5px 7px;border-radius:6px;border:1px solid var(--bd);line-height:1.4')}>
          <div style={css('flex:1 1 auto;min-width:0')}>
            <div>{st.stand ? st.stand.betreff + ' (' + String(st.stand.commit || '').slice(0, 7) + ')' : 'Stand ohne Beschreibung (vor Einführung des Verlaufs)'}</div>
            <div style={css('color:var(--mu)')}>{st.art === 'vor-rueckfall' ? 'gesichert vor einem Rückfall' : 'gesichert beim Einspielen'}{', ' + new Date(st.erstellt || String(st.name).replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/, 'T$1:$2:$3.$4Z')).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>
          </div>
          <button disabled={sbBusy} onClick={() => { if (sureStand === st.name) { setSureStand(''); setVerlauf(null); einspielen(true, st.name); } else { setSureStand(st.name); setTimeout(() => setSureStand(''), 5000); } }} style={css(btn + 'flex:none;')}>{sureStand === st.name ? 'Wirklich zu diesem Stand?' : 'Zu diesem Stand'}</button>
        </div>)}
      </div>}
    </div>
  ) : null;
  const laufBar = (
    <div style={css('display:flex;flex-direction:column;gap:4px;padding:6px 8px;border-radius:8px;background:var(--bg);font-size:11.5px')}>
      <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px')}>
        {lc ? (
          <>
            <span style={css('color:' + (lc.waiting ? 'var(--warn)' : 'var(--acc)') + ';flex:1 1 140px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={lcItem?.titel}>
              {lc.waiting ? '◐ wartet auf dich' : '● arbeitet'} · Nr. {nrOf(lc.itemId)} · {mins(lc.netMs)}
            </span>
            <button onClick={() => onOpenChat(lc.chatId, 'Nr. ' + nrOf(lc.itemId))} style={css(ghost + 'padding:0 4px;color:var(--acc)')}>Lauf öffnen</button>
            {lc.waiting && <button onClick={() => runAct('pruefen')} title="Stand des Laufs und die Abnahmekriterien erneut prüfen, ohne im Lauf zu schreiben" style={css(ghost + 'padding:0 4px')}>Erneut prüfen</button>}
            {!lauf.stopAfter && <button onClick={() => runAct('stop')} title="Das laufende Vorhaben wird fertig gemacht, danach startet kein neues" style={css(ghost + 'padding:0 4px')}>Danach anhalten</button>}
            {/* Zweistufig statt Bestätigungsdialog: manche Browserrahmen unterdrücken window.confirm, dann passierte nichts */}
            <button onClick={() => { if (sure) { setSure(false); runAct('stopnow'); } else { setSure(true); setTimeout(() => setSure(false), 4000); } }} title={'Bricht den Lauf ab, Nr. ' + nrOf(lc.itemId) + ' wird wieder offen'} style={css(ghost + 'padding:0 4px;color:var(--err);' + (sure ? 'font-weight:600;' : ''))}>{sure ? 'Wirklich anhalten?' : 'Sofort anhalten'}</button>
          </>
        ) : (
          <>
            <button onClick={startLauf} disabled={!openEvery.length || startBusy} aria-busy={startBusy} title="Der Orchestrator arbeitet die offenen Vorhaben der Reihe nach ab, jedes in einer frischen Sitzung" style={css(btnOn + 'height:24px;padding:0 9px;font-size:11.5px;' + (!openEvery.length || startBusy ? 'opacity:.5;cursor:default;' : ''))}>{startBusy ? '… startet' : '▶ Abarbeiten'}</button>
            {lauf?.verlauf && <button onClick={() => onOpenChat(lauf.verlauf!)} title="Öffnet den Arbeitsverlauf in der Mitte: Schritte, Ergebnisse und Rückfragen der Abarbeitung" style={css(ghost + 'padding:0 4px;color:var(--acc)')}>Arbeitsverlauf</button>}
            <label title="Anhalten, wenn ein Vorhaben deutlich mehr Tokens oder Zeit gebraucht hat als geschätzt" style={css('display:flex;align-items:center;gap:4px;color:var(--mu);cursor:pointer')}>
              <input type="checkbox" checked={!!lauf?.stopOnDev} onChange={(e) => runAct('option', { stopOnDev: e.target.checked })} />bei Abweichung über {String(lauf?.devFactor || 1.5).replace('.', ',')}fach anhalten
            </label>
          </>
        )}
      </div>
      {lauf?.stopLinie && (() => { const sl = lauf.stopLinie!; const n = sl.an && sl.ziel ? Math.max(1, openAll.findIndex((o) => o.id === sl.ziel) + 1) : 0;
        return (
        <div style={css('display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
          <span style={css('flex:1 1 0;min-width:0')}>{sl.an ? (n ? 'Läuft bis zur roten Linie: ' + n + (n === 1 ? ' Vorhaben' : ' Vorhaben') : 'Rote Linie gesetzt') : 'Ohne Stopplinie: es läuft alles durch'}</span>
          <label style={css('display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--tx)')} title="Die rote Linie in der Warteschlange zeigt, wo die Abarbeitung anhält. Du kannst sie ziehen. Ausgeschaltet läuft alles durch.">
            Stopplinie
            <button role="switch" aria-checked={sl.an} onClick={() => runAct('option', { stopLinie: { an: !sl.an, nach: sl.nach } })} style={css('width:30px;height:16px;border-radius:9px;border:0;cursor:pointer;position:relative;padding:0;background:' + (sl.an ? 'var(--err)' : 'var(--bd)'))}><span style={css('position:absolute;top:2px;width:12px;height:12px;border-radius:50%;background:#fff;' + (sl.an ? 'right:2px;' : 'left:2px;'))} /></button>
          </label>
        </div>); })()}
      {lauf?.note && <div style={css(small + 'font-size:11px;line-height:1.4')}>{lauf.note}</div>}
      {lauf?.cur?.schritt && (() => { const q = lauf.cur!.stille || 0; const c = q >= 240 ? 'var(--err)' : q >= 120 ? 'var(--warn)' : 'var(--ok)'; return (
        <div title="Zeit seit der letzten erkennbaren Aktivität: neuer Modellaufruf oder geänderte Datei im Arbeitsordner. Ein laufender Modellaufruf wird erst nach seinem Ende sichtbar, daher kann es bei langen Antworten kurz still sein. Nach 8 Minuten ohne Aktivität wird der Schritt beendet." style={css(small + 'font-size:11px;display:flex;align-items:center;gap:6px')}>
          <span style={css('width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:' + c)} />
          <span style={css('color:var(--tx)')}>{lauf.cur!.schritt}</span>
          {lauf.cur!.wer && <span title={lauf.cur!.wer.info + (lauf.cur!.wer.warn ? ' ' + lauf.cur!.wer.warn : '')} style={css('padding:1px 7px;border-radius:999px;border:1px solid ' + (lauf.cur!.wer.warn ? 'var(--err)' : lauf.cur!.wer.ausweich ? 'var(--warn)' : 'var(--bd)') + ';color:' + (lauf.cur!.wer.warn ? 'var(--err)' : 'var(--tx)'))}>{lauf.cur!.wer.text}{lauf.cur!.wer.warn ? ' ⚠' : ''}</span>}
          <span>{q < 20 ? 'gerade aktiv' : 'letzte Aktivität vor ' + (q >= 90 ? Math.round(q / 60) + ' Min' : q + ' s')}{q >= 240 ? ' · hängt vermutlich' : ''}</span>
        </div>); })()}
      {(view.lern?.n > 0 || (view.messungen || []).length > 0) && (
        <div style={css('display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 10px;' + small + 'font-size:11px')}>
          {view.lern?.n > 0 && <span title="Anteil der umgesetzten Vorhaben, deren gemessene Tokens in der geschätzten Spanne lagen">Treffsicherheit {Math.round(view.lern.imBereich * 100)} % aus {view.lern.n} Messungen{view.lern.trend ? ' · vorher ' + Math.round(view.lern.trend.vorher * 100) + ' %, zuletzt ' + Math.round(view.lern.trend.nachher * 100) + ' %' : ''}</span>}
          {onOpenDash && <button onClick={onOpenDash} title="Schätzung gegen Messung je Vorhaben und insgesamt, im Dashboard" style={css(ghost + 'padding:0;color:var(--acc);font-size:11px')}>Auswertung im Dashboard ›</button>}
        </div>
      )}
    </div>
  );

  // ---------- Liste ----------
  const row = (i: Item, inBlock = false, blockIds?: string[]) => {
    const isOpen = isOpenS(i.status); const cur = i.id === curId; const k = i.schaetzung?.kosten;
    const gc = i.eltern ? gcol(i.eltern) : null; const g = i.eltern ? groups.get(i.eltern) : null;
    const hl = !!hoverG && i.eltern === hoverG && !inBlock;
    const can = !!drag && validDrop(i.id); const dim = !!drag && !can && !drag.includes(i.id);
    const bg = cur ? 'background:color-mix(in srgb,var(--acc) 9%,var(--pan));' : 'background:var(--pan);';
    if (!isOpen) return (
      <div key={i.id} data-id={i.id} className="pl-row" role="button" tabIndex={0} onClick={() => openDetail(i.id)} onKeyDown={keyProps(i)} {...ctxProps(i)}
        style={css('display:flex;flex-wrap:wrap;align-items:center;gap:4px 7px;padding:4px 9px;border:1px solid transparent;border-radius:8px;cursor:pointer;font-size:12px;' + (i.direkt ? 'border-left:4px solid var(--acc);' : '') + (i.status === 'umgesetzt' ? '' : 'opacity:.55;'))}>
        <span style={css(mono + 'font-size:10.5px;color:var(--mu);flex:0 0 auto')}>Nr. {nrOf(i.id)}</span>
        <span title={STATUS[i.status]} style={css('flex:0 0 auto;color:' + (i.status === 'fertig' ? 'var(--ok)' : i.status === 'umgesetzt' ? 'var(--acc)' : 'var(--mu)'))}>{i.status === 'fertig' ? '✓' : i.status === 'umgesetzt' ? '◐' : '✕'}</span>
        <span style={css('flex:1 1 70px;min-width:70px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (i.status === 'fertig' ? 'text-decoration:line-through;' : ''))}>{i.titel}</span>
        {i.direkt && <span title="Direkt aus dem Chat: nicht eingeschätzt und nicht über den Vorhabenweg gelaufen. Ein Chat hat es selbst gemacht und hier gemeldet." style={css('flex:0 0 auto;font-size:10.5px;font-weight:700;color:#fff;background:var(--acc);border-radius:999px;padding:1px 8px')}>💬 aus dem Chat</span>}
        {fixesOf(i.id) > 0 && <span style={css('flex:0 0 auto;font-size:10.5px;color:var(--warn)')} title="Offene Nachbesserungen zu diesem Vorhaben">↳ {fixesOf(i.id)} Nachbesserung{fixesOf(i.id) > 1 ? 'en' : ''} offen</span>}
        {(i.status === 'umgesetzt' || i.status === 'bearbeitung') && sb && lc?.itemId !== i.id && <button disabled={aeBusy} onClick={(ev) => { ev.stopPropagation(); aenderungStarten(i.id); }} title={'Zeigt das Ergebnis von Nr. ' + nrOf(i.id) + ' im Änderungsserver (Port 4790), getrennt von der Hauptanwendung, im eingebauten Browser'} style={css(ghost + 'flex:0 0 auto;color:var(--acc);font-weight:600;padding:0 6px;border:1px solid var(--acc);border-radius:6px')}>{aeBusy ? '…' : 'Testen'}</button>}
        {i.status === 'umgesetzt' && !!i.eingespielt && <span title={'Seit ' + new Date(i.eingespielt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' in der laufenden App. Wartet auf dein «Passt». '} style={css(small + 'flex:0 0 auto;color:var(--ok)')}>✓ eingespielt</span>}
        {i.status === 'umgesetzt' && !i.eingespielt && i.uebernommen && <span title="Für den Hauptzweig vorgemerkt. Wirksam wird es beim Einspielen in die laufende App." style={css(small + 'flex:0 0 auto;color:var(--ok)')}>✓ im Hauptzweig</span>}
        {i.status === 'umgesetzt' && !i.uebernommen && <button onClick={(ev) => { ev.stopPropagation(); act('/items/' + i.id + '/vormerken', 'POST', { an: true }, 'Nr. ' + nrOf(i.id) + ' ist für den Hauptzweig vorgemerkt'); }} title={'Merkt den Zweig vorhaben/' + i.id + ' für den Hauptzweig vor. Zusammengeführt wird beim gemeinsamen Einspielen.'} style={css(ghost + 'flex:0 0 auto;color:var(--acc);padding:0 6px')}>Übernehmen</button>}
        {i.status === 'umgesetzt' && <button onClick={(ev) => { ev.stopPropagation(); openRevision(i.id); }} title="Öffnet den Einschätzer-Chat zu diesem Vorhaben. Dort gibst du eine neue Einschätzung ab oder erklärst, was an der Abnahme nicht passt; erst danach kommt es als Revision zurück in die Vorhabenliste. Dort gibt es auch die Autoüberprüfung." style={css(ghost + 'flex:0 0 auto;color:var(--warn);padding:0 6px')}>⟳ Revision</button>}
        {i.status === 'umgesetzt' && <button onClick={(ev) => { ev.stopPropagation(); act('/items/' + i.id, 'PATCH', { status: 'fertig' }, 'Nr. ' + nrOf(i.id) + ' ist fertig'); }} title="Das Ergebnis passt: als fertig bestätigen" style={css(ghost + 'flex:0 0 auto;color:var(--acc);font-weight:600;padding:0 6px')}>Passt</button>}
      </div>
    );
    return (
      <div key={i.id} data-id={i.id} data-cur={cur ? '1' : undefined} className="pl-row" role="button" tabIndex={0} draggable={!laufend.has(i.id)}
        onDragStart={(e) => startDrag([i.id], e)} onDragEnd={endDrag} onDragOver={rowOver} onDrop={rowDrop}
        onMouseEnter={() => i.eltern && setHoverG(i.eltern)} onMouseLeave={() => setHoverG(null)}
        onClick={() => openDetail(i.id)} onKeyDown={keyProps(i, blockIds)} {...ctxProps(i, blockIds)}
        style={css('padding:7px 10px;border:1px solid ' + (cur ? 'var(--acc)' : hl ? gc : 'var(--bd)') + ';border-radius:9px;cursor:pointer;display:flex;flex-direction:column;gap:3px;' + bg
          + (gc && !inBlock ? 'border-left:3px solid ' + gc + ';' : '') + (hl ? 'background:color-mix(in srgb,' + gc + ' 12%,var(--pan));border-left:3px solid ' + gc + ';' : '') + (i.revision ? 'border-left:3px solid var(--warn);' : '') + (over === i.id ? 'box-shadow:0 -3px 0 var(--acc);' : '') + (dim ? 'opacity:.3;' : '') + (flash.includes(i.id) ? 'animation:plFlash 1.2s ease-out 2;' : ''))}>
        <div style={css('display:flex;align-items:center;gap:6px;min-width:0')}>
          <Dot m={i.schaetzung?.machbarkeit} />
          <span style={css(mono + 'flex:0 0 auto;font-size:11px;font-weight:600;color:' + (cur ? 'var(--acc)' : 'var(--mu)'))}>Nr. {nrOf(i.id)}</span>
          <ArtIcon art={i.art} />
          <span style={css('flex:1 1 0;min-width:0;font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{i.titel}</span>
          {i.revision && <span style={css('flex:0 0 auto;font-size:10.5px;font-weight:600;color:var(--warn)')} title="Revision: Dieses Vorhaben war schon einmal in der Abnahme und wird erneut bearbeitet. Es steht wieder in der Vorhabenliste und laesst sich frei verschieben.">⟳ Revision</span>}
          {i.status === 'bearbeitung' && (lc?.itemId === i.id ? <span title="Der Prozess läuft. Bis zum Ende ist das Vorhaben gesperrt und lässt sich nicht verschieben." style={css('flex:0 0 auto;font-size:10.5px;color:var(--acc)')}>● läuft · 🔒 gesperrt</span> : <span title="Kein Lauf aktiv, etwa nach einem Neustart. Rechtsklick: zurück auf offen" style={css('flex:0 0 auto;font-size:10.5px;color:var(--warn)')}>◐ unterbrochen</span>)}
          {i.status === 'offen' && cur && <span style={css('flex:0 0 auto;font-size:10.5px;color:var(--acc)')}>▶ als Nächstes</span>}
        </div>
        <div style={css('display:flex;flex-wrap:wrap;gap:2px 8px;padding-left:13px;' + small + 'font-size:11px;')}>
          {k ? <span>{effort(k)}</span> : <span>ohne Einschätzung</span>}
          {k && !k.gratis && <span>{price(k)}</span>}
          {blocked[i.id] && <span style={css('color:var(--err)')} title={blocked[i.id]}>⊘ wartet auf Verworfenes</span>}
          {i.schwere === 'blockiert' && <span style={css('color:var(--err)')}>blockiert die Arbeit</span>}
          {g && i.teil != null && !inBlock && <span style={css('color:' + gc)}>▮ {g.titel} {i.teil}/{g.total}</span>}
          {i.zu && <span style={css('color:var(--warn)')} title={'Nachbesserung zu Nr. ' + nrOf(i.zu)}>↳ Nachbesserung zu Nr. {nrOf(i.zu)}</span>}
          {fixesOf(i.id) > 0 && <span style={css('color:var(--warn)')}>↳ {fixesOf(i.id)} Nachbesserung offen</span>}
          {view?.next?.vorgezogen && view.next.id === i.id && <span style={css('color:var(--err)')} title={view.next.grund}>▲ wird vorgezogen</span>}
        </div>
      </div>
    );
  };
  // Stopplinie in der Warteschlange: sitzt hinter dem Vorhaben, nach dem die Abarbeitung anhält; Ziehen auf ein anderes Vorhaben verschiebt sie
  const slZiel = lauf?.stopLinie?.an ? lauf.stopLinie.ziel : null;
  const slCount = slZiel ? Math.max(1, openAll.findIndex((o) => o.id === slZiel) + 1) : 0;
  const moveStop = (id: string) => runAct('option', { stopLinie: { an: true, nach: id } });
  const stopLine = (id: string) => (
    <div key={'sl-' + id} draggable title="Hier hält die Abarbeitung an. Ziehe die Linie hinter ein anderes Vorhaben, um sie zu verschieben."
      onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData('text/plain', 'stopline'); e.dataTransfer.effectAllowed = 'move'; setSlDrag(true); }}
      onDragEnd={() => { setSlDrag(false); setSlOver(null); }}
      style={css('display:flex;align-items:center;gap:6px;margin:4px 0 0;padding:11px 4px;cursor:grab;color:var(--err);font-size:11px')}>
      <span style={css('flex:0 0 auto;font-size:15px')}>⠿</span>
      <div style={css('flex:1 1 0;height:4px;border-radius:2px;background:var(--err)')} />
      <span style={css('flex:0 0 auto;white-space:nowrap')}>hier stoppen · {slCount} {slCount === 1 ? 'läuft' : 'laufen'} durch</span>
    </div>
  );
  const slProps = (id: string) => ({
    onDragOver: (e: React.DragEvent) => { if (!slDrag) return; e.preventDefault(); setSlOver(id); },
    onDrop: (e: React.DragEvent) => { if (!slDrag) return; e.preventDefault(); e.stopPropagation(); setSlDrag(false); setSlOver(null); moveStop(id); },
  });
  const slWrap = (id: string, node: React.ReactNode) => (
    <div key={'w-' + id} {...slProps(id)} style={css(slDrag && slOver === id ? 'border-radius:9px;box-shadow:0 0 0 2px var(--err);' : '')}>{node}{slZiel === id && stopLine(id)}</div>
  );
  // Hintereinander liegende Teile eines Features als Block mit Kopf und Verbindungslinie; den Kopf ziehen verschiebt alle Teile
  const block = (gid: string, parts: Item[]) => {
    const g = groups.get(gid); const gc = gcol(gid); const ids = parts.map((p) => p.id);
    const can = !!drag && validDrop(ids[0]); const dim = !!drag && !can && !ids.some((x) => drag.includes(x));
    return (
      <div key={'g-' + gid} draggable={kurzEdit !== gid} onDragStart={(e) => startDrag(ids, e)} onDragEnd={endDrag} onMouseEnter={() => setHoverG(gid)} onMouseLeave={() => setHoverG(null)}
        style={css('border:1px solid ' + (hoverG === gid ? gc : 'var(--bd)') + ';border-left:3px solid ' + gc + ';border-radius:10px;padding:6px 6px 6px 8px;display:flex;flex-direction:column;gap:5px;' + (dim ? 'opacity:.3;' : ''))}>
        <div {...dropProps(ids[0])} {...ctxProps(parts[0], ids)} title="Ziehen verschiebt alle Teile gemeinsam, Rechtsklick öffnet das Menü" style={css('display:flex;align-items:center;gap:6px;font-size:11.5px;cursor:grab;' + (over === ids[0] ? 'box-shadow:0 -3px 0 var(--acc);' : ''))}>
          <span style={css('color:' + gc)}>⠿</span>
          <span style={css('font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{g?.titel || 'Feature in Teilen'}</span>
          <span style={css(small + 'flex:0 0 auto')}>{g ? g.done + ' von ' + g.total + ' fertig' : ''}</span>
        </div>
        <div style={css('padding:0 2px 0 14px;min-width:0')}>
          <VerbundText kurz={g?.kurz || ''} onEdit={(an) => setKurzEdit(an ? gid : null)}
            onSave={(t) => act('/items/' + gid, 'PATCH', { kurz: t }, t ? 'Kurzbeschreibung des Verbunds gespeichert' : 'Kurzbeschreibung des Verbunds entfernt')} />
        </div>
        <div style={css('position:relative;padding-left:20px;display:flex;flex-direction:column;gap:5px')}>
          <div style={css('position:absolute;left:7px;top:12px;bottom:12px;width:2px;border-radius:1px;background:' + gc + ';opacity:.45')} />
          {parts.map((p) => (
            <div key={p.id} {...slProps(p.id)} style={css('position:relative;' + (slDrag && slOver === p.id ? 'border-radius:9px;box-shadow:0 0 0 2px var(--err);' : ''))}>
              <span style={css('position:absolute;left:-20px;top:9px;width:16px;height:16px;border-radius:50%;background:var(--pan);border:2px solid ' + gc + ';box-sizing:border-box;font-size:9px;line-height:12px;text-align:center;font-weight:700;color:' + gc)}>{p.teil}</span>
              {row(p, true, ids)}
              {slZiel === p.id && stopLine(p.id)}
            </div>
          ))}
        </div>
      </div>
    );
  };
  // Ausgeblendete offene Vorhaben (anderer Filter, anderer Chat) behalten ihre Plätze. Ein dünner Hinweis zeigt, wo sie sitzen.
  const hiddenRuns = () => {
    const shown = new Set(openItems.map((x) => x.id)); const runs = new Map<string, Item[]>(); let acc: Item[] = [];
    for (const i of openEvery) { if (shown.has(i.id)) { if (acc.length) runs.set(i.id, acc); acc = []; } else acc.push(i); }
    if (acc.length) runs.set('__end', acc);
    return runs;
  };
  const marker = (key: string, list: Item[], where: string) => {
    const f = list.filter((x) => x.art === 'fehler').length; const n = list.length;
    const what = f === n ? (n === 1 ? 'Fehler' : 'Fehler') : f === 0 ? (n === 1 ? 'Feature' : 'Features') : n === 1 ? 'Eintrag' : 'Einträge';
    return <div key={'m-' + key} title={'Ausgeblendet, stehen an diesen Plätzen:\n' + list.map((x) => 'Nr. ' + nrOf(x.id) + ' ' + x.titel).join('\n')}
      style={css('display:flex;align-items:center;gap:8px;' + small + 'font-size:10.5px;padding:0 4px;cursor:help')}><span style={css('flex:1 1 0;height:0;border-top:1px dashed var(--bd)')} /><span>{n} {what} {where} ausgeblendet</span><span style={css('flex:1 1 0;height:0;border-top:1px dashed var(--bd)')} /></div>;
  };
  // Trennlinie zwischen normaler Reihe und niedriger Priorität. Sie trennt sichtbar und bleibt ruhig.
  // Zum Ablegen erscheinen genau zwei schmale Streifen direkt an der Linie: oben ans Ende der normalen
  // Reihe, unten ans Ende der niedrigen Reihe. Es leuchtet immer nur der Streifen, über dem der Zeiger ist.
  const trennBlock = (firstId: string | null, ziehtNiedrige: boolean) => {
    const streifen = (key: string, ziel: string, text: string, oben: boolean, titel: string) => (
      <div key={key} {...dropProps(ziel)} title={titel}
        style={css('min-height:26px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:11px;line-height:1.3;'
          + (oben ? 'margin:0 0 4px;' : 'margin:4px 0 0;')
          + 'border:1px dashed ' + (over === ziel ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;'
          + (over === ziel ? 'background:color-mix(in srgb,var(--acc) 16%,transparent);color:var(--acc);font-weight:600;' : 'color:var(--mu);'))}>{text}</div>
    );
    return (
      <div key="lowdiv" style={css('margin:12px 0 2px')}>
        {drag && streifen('oben', ziehtNiedrige ? '__normal' : '__normalend',
          ziehtNiedrige ? '\u2191 zurück in die normale Reihe' : 'ans Ende \u00b7 normale Reihe', true,
          ziehtNiedrige
            ? 'Hier ablegen: das Vorhaben verliert die niedrige Priorität und reiht sich hinten in die normale Reihe ein.'
            : 'Hier ablegen: das Vorhaben reiht sich hinten in die normale Reihe ein, direkt oberhalb dieser Linie.')}
        <div title={'Alles unter dieser Linie kommt erst dran, wenn die normale Reihe erledigt ist.'
          + (firstId ? '' : ' Zurzeit ist kein Vorhaben mit niedriger Priorität offen.')}
          style={css('padding-top:6px;border-top:1px dashed var(--mu);font-size:10.5px;letter-spacing:.04em;color:var(--mu);text-align:center')}>NIEDRIGE PRIORITÄT · kommt zuletzt</div>
        {drag && streifen('unten', '__lowtop', 'ans Ende \u00b7 niedrige Priorität', false,
          'Hier ablegen: das Vorhaben bekommt die niedrige Priorität und kommt ganz ans Ende dieser Reihe, also zuletzt dran.')}
      </div>
    );
  };

  const openNodes = () => {
    const out: React.ReactNode[] = []; let k = 0; const runs = hiddenRuns();
    const grenze = openItems.findIndex((i) => lowIds.has(i.id));
    const ersteNiedrige = grenze < 0 ? null : openItems[grenze].id;
    const ziehtNiedrige = !!drag && drag.some((id) => lowIds.has(id));
    const trennlinie = () => out.push(trennBlock(ersteNiedrige, ziehtNiedrige));
    while (k < openItems.length) {
      if (k === grenze) trennlinie();
      const i = openItems[k];
      const hid = runs.get(i.id); if (hid) out.push(marker(i.id, hid, k === 0 ? 'davor' : 'dazwischen'));
      if (i.eltern) { let j = k; while (j + 1 < openItems.length && openItems[j + 1].eltern === i.eltern) j++; if (j > k) { out.push(block(i.eltern, openItems.slice(k, j + 1))); k = j + 1; continue; } }
      out.push(slWrap(i.id, row(i))); k++;
    }
    if (grenze < 0) trennlinie();
    const tail = runs.get('__end'); if (tail && openItems.length) out.push(marker('end', tail, 'danach'));
    return out;
  };
  const seiteBar = (
    <div style={css('flex:0 0 auto;padding:8px 12px 0')}>
      <div role="tablist" style={css('display:flex;gap:2px;padding:2px;border-radius:9px;background:var(--bg)')}>
        {([['vorhaben', 'Vorhaben', 0], ['organisator', 'Organisator', 0], ['einspielen', 'Prüfen', umgesetzt.length]] as any[]).map(([id, t, n]) => (
          <button key={id} role="tab" aria-selected={seite === id} onClick={() => { setSeite(id); lsSet('webui.plan.seite', id); }}
            style={css('flex:1 1 auto;min-width:0;white-space:nowrap;border:0;cursor:pointer;border-radius:7px;padding:6px 4px;font-size:12px;display:flex;align-items:center;justify-content:center;gap:4px;' + (seite === id ? 'background:var(--pan2,var(--pan));color:var(--tx);font-weight:600;' : 'background:transparent;color:var(--mu);'))}>
            {t}{n > 0 && <span style={css('flex:0 0 auto;min-width:16px;padding:0 5px;border-radius:9px;background:var(--acc);color:var(--onacc);font-size:11px;font-weight:700')}>{n}</span>}
          </button>
        ))}
      </div>
    </div>
  );
  // Erste Box: was fuer den Hauptzweig vorgemerkt ist, ob es zusammenpasst, und wie man es wieder herausnimmt
  const vormerkBox = (
    <div role="group" aria-label="Für den Hauptzweig vorgemerkt" style={css('border:1px solid var(--bd);border-top:3px solid var(--acc);border-radius:14px;padding:10px 12px;background:var(--pan2);display:flex;flex-direction:column;gap:8px')}>
      <div style={css('display:flex;align-items:baseline;gap:8px')}>
        <div style={css(small + 'flex:1 1 auto;font-size:10.5px;letter-spacing:.04em')}>FÜR DEN HAUPTZWEIG VORGEMERKT</div>
        <span style={css(small + 'flex:0 0 auto;font-size:11px')}>{vorgemerktItems.length === 1 ? 'ein Vorhaben' : vorgemerktItems.length + ' Vorhaben'}</span>
      </div>
      {vorgemerktItems.length === 0
        ? <div style={css(small + 'font-size:12.5px;line-height:1.5')}>Noch nichts vorgemerkt. Drücke bei einem umgesetzten Vorhaben auf «Übernehmen»; hier sammelt sich, was in einem Zug eingespielt wird.</div>
        : (<div style={css('display:flex;flex-direction:column;gap:4px')}>
          {vorgemerktItems.map((i) => (
            <div key={i.id} style={css('display:flex;align-items:center;gap:7px;padding:4px 6px 4px 9px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);font-size:12px')}>
              <span style={css(mono + 'flex:0 0 auto;font-size:11px;color:var(--mu)')}>Nr. {nrOf(i.id)}</span>
              <span role="button" tabIndex={0} onClick={() => openDetail(i.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(i.id); } }} title="Vorhaben öffnen"
                style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer')}>{i.titel}</span>
              <button onClick={() => act('/items/' + i.id + '/vormerken', 'POST', { an: false }, 'Nr. ' + nrOf(i.id) + ' ist wieder einzeln dran')} title="Aus dem Hauptzweig nehmen: das Vorhaben bleibt umgesetzt, wird aber nicht mit eingespielt" style={css(ghost + 'flex:0 0 auto;padding:0 4px')}>✕</button>
            </div>
          ))}
        </div>)}
      {vorgemerktItems.length > 0 && (
        <div role="status" style={css('font-size:11.5px;line-height:1.5;color:' + (vt && !vt.ok ? 'var(--err)' : vt && vt.ok ? 'var(--ok)' : 'var(--mu)'))}>
          {vtBusy || !vt ? 'Prüfe, ob die vorgemerkten Zweige zusammenpassen …' : vt.ok ? '✓ Sie lassen sich in einem Zug in den Hauptzweig zusammenführen.' : vt.gruende.join(' ') + ' Nimm ein Vorhaben heraus oder arbeite den Hauptzweig im Zweig ein.'}
        </div>
      )}
      {!sb && vorgemerktItems.length > 0 && <div style={css(small + 'font-size:11.5px;line-height:1.45')}>Eingespielt in die laufende App wird nur bei einem Entwicklungsstand der Weboberfläche.</div>}
    </div>
  );
  // Zweite Box: was schon in der laufenden App steckt und nur noch auf das Passt wartet
  const eingespieltBox = (
    <div role="group" aria-label="Eingespielt, noch nicht geprüft" style={css('border:1px solid var(--bd);border-radius:14px;padding:10px 12px;background:var(--pan2);display:flex;flex-direction:column;gap:6px')}>
      <div style={css(small + 'font-size:10.5px;letter-spacing:.04em')}>EINGESPIELT · NOCH NICHT GEPRÜFT</div>
      {eingespieltItems.length === 0
        ? <div style={css(small + 'font-size:12.5px;line-height:1.5')}>Nichts eingespielt, was noch auf dein «Passt» wartet.</div>
        : (<>
          <div style={css(small + 'font-size:12px;line-height:1.5')}>Steckt in der laufenden App. Mit «Passt» ist es fertig und verschwindet aus diesem Reiter.</div>
          {eingespieltItems.map((i) => (
            <div key={i.id} style={css('display:flex;flex-direction:column;gap:3px')}><PruefKarte base={base} item={i} notify={notify} onDone={load} onRevision={() => openRevision(i.id)} onMenu={(el) => setMenu({ ...anchorOf(el), entries: menuFor(i) })} /></div>
          ))}
        </>)}
    </div>
  );
  const einspielenSeite = (
    <div className="sbscroll" style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:12px')}>
      <div style={css('display:flex;flex-direction:column;gap:6px')}>
        <div style={css('display:flex;align-items:baseline;gap:8px')}><div style={css(small + 'flex:1 1 auto;font-size:10.5px;letter-spacing:.04em')}>UMGESETZT, WARTET AUF DICH</div><span style={css(small + 'flex:0 0 auto;font-size:10.5px;color:var(--mu)')} title="Rechtsklick auf eine Karte oder der Knopf «…» öffnet das Menü mit Revision, Verwerfen und endgültig löschen.">Rechtsklick = Menü</span></div>
        {offenUmgesetzt.length === 0 && <div style={css(small + 'font-size:12.5px;line-height:1.5')}>Nichts wartet auf deine Abnahme.</div>}
        {offenUmgesetzt.map((i) => (
          <div key={i.id} style={css('border:1px solid var(--bd);border-radius:9px;padding:5px 8px;background:var(--pan);display:flex;flex-direction:column;gap:2px')}>
            <PruefKarte base={base} item={i} notify={notify} onDone={load} onRevision={() => openRevision(i.id)} onEinspielen={einspielen ? () => einspielen(false) : undefined} einspielGrund={einspielGrund} onMenu={(el) => setMenu({ ...anchorOf(el), entries: menuFor(i) })} />
            {sb && <ZweigZeile base={base} id={i.id} notify={notify} />}
          </div>
        ))}
      </div>
      {vormerkBox}
      {selbstBar}
      {eingespieltBox}
    </div>
  );

  const FB = (id: typeof filter, t: string, n: number) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} style={css('border:0;cursor:pointer;font-size:12px;padding:4px 10px;border-radius:6px;' + (filter === id ? 'background:var(--pan);color:var(--tx);box-shadow:0 0 0 1px var(--bd);' : 'background:transparent;color:var(--mu);'))}>{t} {n}</button>;

  const listScreen = (
    <div style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column;animation:plIn .2s ease-out')}>
      {seiteBar}
      {dl && <div style={css('position:fixed;left:' + dl.x + 'px;width:' + dl.w + 'px;top:' + dl.y + 'px;height:2px;background:var(--acc);border-radius:1px;pointer-events:none;z-index:9')}><span style={css('position:absolute;right:0;top:-14px;font-size:10px;color:var(--acc);background:var(--pan);padding:0 3px;border-radius:4px')}>{dl.t}</span></div>}
      {seite === 'einspielen' ? einspielenSeite : seite === 'organisator' ? <Organisator view={view} items={items} act={act} openDetail={openDetail} notify={notify} laeuft={!!lauf?.active || !!lc} startRun={() => runAct('start')} /> : (<>
      <div className="sbscroll" style={css('flex:0 1 auto;min-height:0;max-height:46%;overflow-y:auto;padding:8px 12px 7px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:6px')}>
        <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:4px')}>
          <div role="group" aria-label="Filter" style={css('display:flex;gap:2px;padding:2px;border-radius:8px;background:var(--bg)')}>
            {FB('alle', 'Alle', openAll.length)}{FB('feature', 'Features', openAll.filter((i) => i.art === 'feature').length)}{FB('fehler', 'Fehler', openAll.filter((i) => i.art === 'fehler').length)}
          </div>
          <span style={css('flex:1 1 0')} />
          {!following && curId && <button onClick={() => { follow.current = true; setFollowing(true); scrollToCur(true); }} title="Zum aktuellen Eintrag" style={css(ghost + 'color:var(--acc)')}>▶ Aktuell</button>}
          {closedPlain.length > 0 && <button aria-pressed={hide} onClick={() => { const v = !hide; setHide(v); lsSet('webui.plan.hide', v ? '1' : '0'); }} title={hide ? 'Fertige und verworfene einblenden (' + closedPlain.length + ')' : 'Fertige und verworfene ausblenden'} style={css(ghost + (hide ? 'color:var(--acc);' : ''))}>{hide ? '◌ ' + closedPlain.length : '✓ ' + closedPlain.length}</button>}
          <span tabIndex={0} title={'Die Nummer eines Vorhabens bleibt gleich; du kannst dich im Text darauf beziehen, etwa «Nr. 3».\nZiehen verschiebt offene Vorhaben. Teile eines Features behalten ihre Reihenfolge; unzulässige Stellen sind beim Ziehen ausgegraut.\nDer Status ergibt sich aus der Arbeit der Agenten: umgesetzt, sobald der Prüfer die Abnahmekriterien bestätigt hat, fertig mit deinem Passt oder mit der Übernahme in main. Unzufrieden? Dann beschreibst du eine Nachbesserung.'} style={css(ghost + 'cursor:help')}>?</span>
        </div>
        <div style={css('display:flex;align-items:center;gap:8px;' + small)}>
          <div title="Dunkel: fertig, hell: umgesetzt und wartet auf dein Passt" style={css('flex:1 1 0;height:5px;border-radius:3px;background:var(--bd);overflow:hidden;display:flex')}><div style={css('height:100%;width:' + pct + '%;background:var(--acc)')} /><div style={css('height:100%;width:' + pctImpl + '%;background:color-mix(in srgb,var(--acc) 40%,transparent)')} /></div>
          <span>{doneN} von {counted.length} fertig{implN > 0 ? ' · ' + implN + ' umgesetzt' : ''}</span>
        </div>
        {rest.n > 0 && <div style={css(small + 'font-size:11px')}>Offen: {kt(rest.tmin)} bis {kt(rest.tmax)} Tokens{dur(rest.smin, rest.smax) ? ' · ' + dur(rest.smin, rest.smax) : ''}{rest.usd > 0 ? ' · ≈ ' + usd(rest.usd) : ''}{rest.unk ? ' · Preise teils unbekannt' : ''}</div>}
        {laufBar}
      </div>
      <div ref={listRef} onScroll={onListScroll} onDragOver={rowOver} onDrop={rowDrop} className="sbscroll" style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:6px')}>
        {dr && <button onClick={() => setScreen('drafts')} style={css(btn + 'height:auto;padding:7px 10px;text-align:left;border-color:var(--acc);color:var(--acc)')}>Vorschlag des Einschätzers wartet ({dr.drafts.length}) · ansehen</button>}
        {closedShown.length > 0 && <div style={css(small + 'font-size:10.5px;letter-spacing:.04em;margin-top:2px')}>FERTIG UND VERWORFEN</div>}
        {closedShown.map((i) => row(i))}
        {openItems.length > 0 && <div style={css(small + 'font-size:10.5px;letter-spacing:.04em;margin-top:' + (closedShown.length ? '8px' : '2px'))}>OFFEN</div>}
        {openItems.length === 0 && <div style={css(small + 'font-size:12.5px;padding:8px 2px;line-height:1.5')}>{filter !== 'alle' && openAll.length ? 'In dieser Ansicht ist nichts offen.' : 'Noch nichts Offenes. Beschreibe unten, was du haben möchtest oder was nicht funktioniert.'}</div>}
        {openNodes()}
      </div>
      </>)}
    </div>
  );

  // ---------- Detail mit Zeitleiste rechts ----------
  const rail = (
    <div ref={railRef} className="sbscroll" aria-label="Zeitleiste" style={css('flex:0 0 46px;overflow-y:auto;border-left:1px solid var(--bd);animation:plRail .25s ease-out')}>
      <div style={css('position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:10px 0')}>
        <div style={css('position:absolute;left:50%;top:14px;bottom:14px;width:2px;margin-left:-1px;background:var(--bd)')} />
        {timeline.map((i, k) => {
          const on = i.id === sel; const cur = i.id === curId; const open = isOpenS(i.status); const gc = i.eltern ? gcol(i.eltern) : null;
          const sepBefore = k > 0 && !isOpenS(timeline[k - 1].status) && open;
          return (
            <React.Fragment key={i.id}>
              {sepBefore && <div style={css('position:relative;width:14px;height:2px;background:var(--mu);opacity:.5')} />}
              <button data-sel={on ? '1' : undefined} className="pl-dot" onClick={() => openDetail(i.id)} {...ctxProps(i)} title={'Nr. ' + nrOf(i.id) + ': ' + i.titel + ' (' + STATUS[i.status] + ')'} aria-current={on ? 'true' : undefined}
                style={css('position:relative;width:28px;height:28px;border-radius:50%;cursor:pointer;padding:0;box-sizing:border-box;' + mono + 'font-size:10px;font-weight:600;'
                  + (on ? 'background:var(--acc);color:var(--onacc);border:2px solid var(--acc);'
                    : open ? 'background:var(--pan);color:var(--tx);border:2px solid ' + (cur ? 'var(--acc)' : gc || 'var(--mu)') + ';'
                      : i.status === 'umgesetzt' ? 'background:var(--bg);color:var(--acc);border:1px solid var(--acc);'
                        : 'background:var(--bg);color:var(--mu);border:1px solid var(--bd);opacity:.6;'))}>
                {i.status === 'fertig' && !on ? '✓' : i.status === 'umgesetzt' && !on ? '◐' : nrOf(i.id)}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
  // Die Laufleiste steht auch im Detail: «Abarbeiten» muss dort genauso erreichbar sein wie in der Liste,
  // gerade bei einem Vorhaben aus einem Verbund, das man zum Prüfen im Detail geöffnet hat.
  const detailScreen = selItem && (
    <div style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column')}>
      <div style={css('flex:0 0 auto;padding:6px 10px 0')}>{laufBar}</div>
      <div style={css('flex:1 1 0;min-height:0;display:flex')}>
        <Detail key={selItem.id} item={selItem} group={selItem.eltern ? groups.get(selItem.eltern) || null : null} blockedBy={blocked[selItem.id] || null} autoSplit={autoSplit === selItem.id}
          fixes={items.filter((x) => x.zu === selItem.id)} onOpen={openDetail} onRevision={() => openRevision(selItem.id)} base={base} act={act} notify={notify} onBack={goList} onMenu={(el) => setMenu({ ...anchorOf(el), x: el.getBoundingClientRect().right - 200, entries: menuFor(selItem, selItem.eltern ? units().find((u) => u.includes(selItem.id)) : undefined) })} />
        {rail}
      </div>
    </div>
  );

  // ---------- Vorschlag des Einschätzers ----------
  // Verbundene Vorschläge stehen als Block beisammen; jeder Eintrag lässt sich einzeln übernehmen
  const draftBundles = (() => {
    const out: { titel: string | null; ks: number[] }[] = [];
    if (!dr) return out;
    const m = new Map<string, number[]>();
    dr.drafts.forEach((d, k) => { if (d.gruppe && d.teil != null) m.set(d.gruppe, [...(m.get(d.gruppe) || []), k]); });
    const weg = new Set<number>();
    for (const [titel, ks] of m) if (ks.length >= 2) { out.push({ titel, ks }); ks.forEach((k) => weg.add(k)); }
    dr.drafts.forEach((_d, k) => { if (!weg.has(k)) out.push({ titel: null, ks: [k] }); });
    return out.sort((a, b) => a.ks[0] - b.ks[0]);
  })();
  const draftsScreen = dr && (
    <div className="sbscroll" style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px;animation:plInR .2s ease-out')}>
      <div><button onClick={goList} style={css(ghost + 'padding-left:0')}>‹ Liste</button></div>
      <div style={css('font-size:14px;font-weight:600')}>Vorschlag des Einschätzers</div>
      <div style={css(small)}>{dr.drafts.length} {dr.drafts.length === 1 ? 'Eintrag' : 'Einträge'} · {dr.planer.rolle} ({dr.planer.modell}). Ein Modell schätzt, der Code rechnet; die Zahlen sind Spannen.</div>
      {dr.drafts.some((d) => d.zu) && <div style={css('font-size:12px;color:var(--warn)')}>↳ Nachbesserung zu Nr. {nrOf(dr.drafts.find((d) => d.zu)?.zu || "")}: wird direkt hinter das laufende Vorhaben gesetzt.</div>}
      {dr.hinweis && <div style={css('font-size:12.5px;line-height:1.5')}>{dr.hinweis}</div>}
      {draftBundles.map((b) => b.titel ? (
        <div key={'b-' + b.titel} role="group" aria-label={'Verbund ' + b.titel} style={css('border:1px solid var(--bd);border-left:3px solid var(--acc);border-radius:12px;padding:8px 9px;display:flex;flex-direction:column;gap:6px;background:color-mix(in srgb,var(--acc) 6%,var(--pan))')}>
          <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px')}>
            <span style={css('flex:1 1 140px;min-width:0;font-size:12.5px;font-weight:600')}>▮ {b.titel}</span>
            <span style={css(small + 'flex:0 0 auto;font-size:11px')}>{b.ks.length} Teile</span>
            <button onClick={() => nimm(uidsVon(b.ks))} style={css(ghost + 'flex:0 0 auto;color:var(--acc);font-weight:600')}>Ganzen Verbund übernehmen</button>
          </div>
          <div style={css(small + 'font-size:11.5px;line-height:1.45')}>Die Teile gehören zusammen und werden gemeinsam zu einem Vorhaben mit Teilen. Einzelne Teile lassen sich herauslösen; sie stehen danach als eigenes Vorhaben in der Liste.</div>
          <div style={css('display:flex;flex-direction:column;gap:6px;padding-left:9px;border-left:2px solid color-mix(in srgb,var(--acc) 45%,var(--bd))')}>
            {b.ks.map((k) => <DraftCard key={k} d={dr.drafts[k]} k={k} onEdit={editDraft} onDrop={dropDraft} onTake={takeOne} onDiscuss={besprechen} imVerbund pakete={view?.pakete || []} tagListe={view?.tagListe || []} alle={items} />)}
          </div>
        </div>
      ) : (
        <DraftCard key={b.ks[0]} d={dr.drafts[b.ks[0]]} k={b.ks[0]} onEdit={editDraft} onDrop={dropDraft} onTake={takeOne} onDiscuss={besprechen} imVerbund={false} pakete={view?.pakete || []} tagListe={view?.tagListe || []} alle={items} />
      ))}
      <div style={css('display:flex;gap:6px;flex-wrap:wrap;margin-top:4px')}>
        <button onClick={acceptAll} style={css(btnOn + 'height:32px;')}>{dr.drafts.length === 1 ? 'Übernehmen' : 'Alle übernehmen'}</button>
        <button onClick={() => { saveDr(null); goList(); }} style={css(btn + 'height:32px;')}>Verwerfen</button>
      </div>
    </div>
  );

  // ---------- Eingabe mit Kontextleiste ----------
  const ctxStyle = 'display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;min-height:26px;padding:3px 6px 3px 9px;border-radius:7px;font-size:11.5px;border-left:3px solid var(--acc);background:color-mix(in srgb,var(--acc) 10%,transparent);';
  const ctx = target === 'revision' && selItem ? (
    <div style={css(ctxStyle + 'border-left-color:var(--warn);background:color-mix(in srgb,var(--warn) 10%,transparent);')}>
      <span style={css('flex:1 1 140px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={selItem.titel}>Revision zu <b>Nr. {nrOf(selItem.id)}</b> · {selItem.titel}</span>
      <div role="group" aria-label="Art der Revision" style={css('flex:0 0 auto;display:flex;gap:2px;padding:2px;border-radius:6px;background:var(--bg)')}>
        {(['unzufrieden', 'einschaetzung'] as const).map((x) => <button key={x} aria-pressed={kind === x} onClick={() => setKind(x)} style={css('border:0;cursor:pointer;font-size:11px;padding:2px 8px;border-radius:5px;' + (kind === x ? 'background:var(--acc);color:var(--onacc);' : 'background:transparent;color:var(--mu);'))}>{x === 'unzufrieden' ? 'Unzufrieden' : 'Neue Einschätzung'}</button>)}
      </div>
      <button disabled={!!selItem.autopruefung?.laeuft} onClick={() => act('/items/' + selItem.id + '/autopruefung', 'POST', { text: text.trim() }, 'Autoüberprüfung gestartet, das Ergebnis erscheint im Verlauf')} title="Ein starkes Modell prüft das Vorhaben im Code und, wenn möglich, in der Oberfläche und schreibt den Befund in den Verlauf. Dein Text unten fließt als Hinweis ein, wird aber nicht abgeschickt." style={css(btn + 'padding:1px 8px;font-size:11px')}>{selItem.autopruefung?.laeuft ? 'Autoüberprüfung läuft …' : 'Autoüberprüfung'}</button>
      <button onClick={() => { setRevId(null); setKind('frage'); }} title="Revision abbrechen, das Vorhaben bleibt in der Abnahme" style={css(ghost + 'padding:0 4px')}>✕</button>
    </div>
  ) : target === 'item' && selItem ? (
    <div style={css(ctxStyle)}>
      <span style={css('flex:1 1 140px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={selItem.titel}>→ <b>Nr. {nrOf(selItem.id)}</b> · {selItem.titel}</span>
      <div role="group" aria-label="Art der Nachricht" style={css('flex:0 0 auto;display:flex;gap:2px;padding:2px;border-radius:6px;background:var(--bg)')}>
        {(['frage', 'aenderung'] as const).map((x) => <button key={x} aria-pressed={kind === x} onClick={() => setKind(x)} style={css('border:0;cursor:pointer;font-size:11px;padding:2px 8px;border-radius:5px;' + (kind === x ? 'background:var(--acc);color:var(--onacc);' : 'background:transparent;color:var(--mu);'))}>{x === 'frage' ? 'Frage' : 'Änderung'}</button>)}
      </div>
      <button onClick={() => setToNew(true)} title="Stattdessen ein neues Vorhaben beschreiben" style={css(ghost + 'padding:0 4px')}>✕</button>
    </div>
  ) : target === 'nachfolger' && selItem ? (
    <div style={css(ctxStyle)}>
      <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={selItem.titel}>↳ Nachbesserung zu <b>Nr. {nrOf(selItem.id)}</b> · {selItem.titel}</span>
      <button onClick={() => setToNew(true)} title="Ohne Bezug ein neues Vorhaben beschreiben" style={css(ghost + 'padding:0 4px')}>✕</button>
    </div>
  ) : (
    <div role="button" tabIndex={0} onClick={toggleNotiz} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleNotiz(); } }} title={ideen.length ? 'Zeigt die festgehaltenen Ideen' : 'Noch keine Ideen festgehalten'} style={css(ctxStyle + (ideen.length ? 'cursor:pointer;' : ''))}>
      <span style={css('flex:1 1 0')}>✦ Notizheft{ideen.length > 0 && <span style={css('color:var(--mu);font-weight:400')}> · {ideen.length} {ideen.length === 1 ? 'Idee' : 'Ideen'}</span>}</span>
      {ideen.length > 0 && <span style={css('color:var(--acc);font-size:20px;line-height:1;padding:0 4px;font-weight:700')}>{ideenOpen ? '▾' : '▴'}</span>}
      {screen === 'detail' && selItem && toNew && <button onClick={(e) => { e.stopPropagation(); setToNew(false); }} style={css(ghost + 'padding:0 4px')}>↩ zu Nr. {nrOf(selItem.id)}</button>}
    </div>
  );
  const notizMode = target === 'neu' && screen !== 'drafts' && !ideeFrom;
  const placeholder = target === 'revision' ? (kind === 'einschaetzung' ? 'Wie schätzt du das Vorhaben jetzt ein? Was fehlt oder ist anders, als es beschrieben war?' : 'Was passt an der Umsetzung nicht? Erst mit dem Absenden kommt das Vorhaben als Revision zurück in die Vorhabenliste.') : target === 'item' ? (kind === 'frage' ? 'Frage, Argument oder anderer Ansatz. Der Einschätzer antwortet und bewertet neu, wenn es die Einschätzung ändert.' : 'Was soll sich an diesem Vorhaben ändern? Der Text wird datiert in die Beschreibung übernommen und neu geschätzt.')
    : target === 'nachfolger' ? 'Was passt nicht? Daraus entsteht eine Nachbesserung mit Bezug auf diese Nummer. Sie rückt direkt hinter das laufende Vorhaben.'
      : notizMode ? 'Notiere eine Idee oder einen Fehler. Einschätzen lassen kannst du jetzt oder später.' : 'Beschreibe, was du haben möchtest oder was nicht funktioniert. Mehrere Anliegen in einem Text sind möglich.';
  const sendLabel = target === 'revision' ? 'Als Revision einreihen' : target === 'item' ? (kind === 'frage' ? 'Fragen' : 'Änderung nachtragen') : screen === 'drafts' ? 'Neu einschätzen' : 'Einschätzen lassen';

  // Ausklappfeld wie ein Bottom Sheet: runde Ecken, am Griff nach oben und unten ziehbar, dahinter wird die Liste abgedunkelt
  const startSheetDrag = (e: React.PointerEvent) => {
    e.preventDefault(); const y0 = e.clientY; const h0 = sheetH; const maxH = Math.max(180, (rootRef.current?.clientHeight || 640) - 170); let last = h0;
    const mv = (ev: PointerEvent) => { last = Math.round(Math.min(maxH, Math.max(90, h0 + (y0 - ev.clientY)))); setSheetH(last); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (last < 120) { setSheetH(h0); toggleNotiz(); } else { setSheetH(last); lsSet('webui.plan.notizhoehe', String(last)); } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const notizSheet = notizMode && ideenOpen && ideen.length > 0 ? (
    <div style={css('flex:0 0 auto;position:relative;z-index:6;padding:0 6px')}>
      <div onClick={toggleNotiz} aria-hidden="true" title="Zuklappen" style={css('position:absolute;left:0;right:0;bottom:100%;height:100vh;background:rgba(0,0,0,.5);animation:plIn .18s ease-out')} />
      <div style={css('position:relative;height:' + sheetH + 'px;display:flex;flex-direction:column;border:1px solid var(--bd);border-bottom:0;border-radius:16px 16px 0 0;background:var(--pan);box-shadow:0 -10px 30px rgba(0,0,0,.45);overflow:hidden')}>
        <div onPointerDown={startSheetDrag} role="separator" aria-orientation="horizontal" aria-label="Höhe des Notizhefts ändern" title="Nach oben oder unten ziehen. Ganz nach unten ziehen klappt es zu."
          style={css('flex:0 0 auto;padding:9px 0 5px;cursor:ns-resize;touch-action:none;display:flex;flex-direction:column;align-items:center;gap:7px')}>
          <div style={css('width:38px;height:4px;border-radius:2px;background:var(--mu);opacity:.6')} />
          <div style={css(small + 'font-size:10.5px;letter-spacing:.04em')}>IDEEN {ideen.length} · zum Einschätzen oder Verwerfen</div>
        </div>
        <div className="sbscroll" style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:4px 10px 10px;display:flex;flex-direction:column;gap:6px')}>
          {ideen.map((x) => (
            <div key={x.id} style={css('border:1px solid var(--bd);border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;background:var(--bg);' + (ideeFrom === x.id ? 'border-color:var(--acc);' : ''))}>
              <AuskText text={x.text} zeilen={4} gross />
              <div style={css('display:flex;align-items:center;gap:6px')}>
                <span style={css(small + 'font-size:10.5px;flex:1 1 0')}>{x.erstellt ? new Date(x.erstellt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span>
                <button onClick={() => ideaToPlan(x.id)} title="Text in die Eingabe übernehmen und vom Einschätzer einschätzen lassen" style={css(btn + 'height:24px;font-size:11.5px;border-radius:8px;')}>Einschätzen lassen</button>
                <button onClick={() => dropIdea(x.id)} title="Idee verwerfen (Strg+Z macht es rückgängig)" style={css(ghost)}>Verwerfen</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  ) : null;
  return (
    <div ref={rootRef} style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column;position:relative;overflow:hidden')}>
      <style>{STYLE}</style>
      {screen === 'detail' && detailScreen ? detailScreen : screen === 'drafts' && draftsScreen ? draftsScreen : listScreen}
      {undo && (
        <div role="status" style={css('flex:0 0 auto;display:flex;align-items:center;gap:8px;margin:0 12px 6px;padding:6px 10px;border-radius:8px;background:var(--pan2,var(--pan));border:1px solid var(--bd);font-size:12px;animation:plIn .18s ease-out')}>
          <span style={css('flex:1 1 0')}>{undo.text}</span>
          <button onClick={doUndo} title="Auch mit Strg+Z" style={css(ghost + 'color:var(--acc);font-weight:600')}>Rückgängig</button>
          <button onClick={() => setUndo(null)} aria-label="Hinweis schließen" style={css(ghost)}>✕</button>
        </div>
      )}
      {menu && <ContextMenu at={menu} onClose={() => setMenu(null)} />}
      {dlg && (
        <div style={css('position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px')} onMouseDown={(e) => e.target === e.currentTarget && setDlg(null)}>
          <div role="dialog" aria-modal="true" aria-label="Verwerfen" style={css('width:min(380px,100%);border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px;display:flex;flex-direction:column;gap:9px;box-shadow:0 12px 40px rgba(0,0,0,.4)')}>
            <div style={css('font-size:14px;font-weight:600')}>Verwerfen</div>
            <div style={css('font-size:12.5px;line-height:1.5')}>{dlg.title}</div>
            {dlg.ids.some((id) => items.find((x) => x.id === id)?.status === 'umgesetzt') && <div style={css('font-size:12px;line-height:1.5;border-left:3px solid var(--warn);padding-left:9px')}>Es fällt aus der Abnahme und aus den Listen der vorgemerkten und eingespielten Vorhaben. Der Zweig bleibt erhalten, «Rückgängig» holt es in die Abnahme zurück.</div>}
            {dlg.cascade.length > 0 && (
              <div style={css('font-size:12px;line-height:1.5;border-left:3px solid var(--warn);padding-left:9px')}>
                Davon hängen {dlg.cascade.length} weitere offene Vorhaben ab, weil sie auf diesem aufbauen:
                <div style={css(small)}>{dlg.cascade.map((id) => 'Nr. ' + nrOf(id) + ' ' + (items.find((x) => x.id === id)?.titel || '')).join(' · ')}</div>
                Wenn du nur dieses verwirfst, bleiben sie offen, werden aber als blockiert markiert, bis du das Verworfene wiederherstellst.
              </div>
            )}
            <label style={css(small)} htmlFor="plan-reason">Grund (optional, steht später im Verlauf)</label>
            <textarea id="plan-reason" autoFocus value={dlg.reason} onChange={(e) => setDlg({ ...dlg, reason: e.target.value })} rows={2} style={css(field + 'font-family:inherit;resize:vertical;')} />
            <div style={css('display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end')}>
              <button onClick={() => setDlg(null)} style={css(btn)}>Abbrechen</button>
              {dlg.cascade.length > 0 && <button onClick={() => doDiscard([...dlg.ids, ...dlg.cascade], dlg.reason)} style={css(btn)}>Auch die {dlg.cascade.length} folgenden verwerfen</button>}
              <button onClick={() => doDiscard(dlg.ids, dlg.reason)} style={css(btnOn)}>{dlg.cascade.length > 0 ? 'Nur ' + (dlg.ids.length > 1 ? 'diese' : 'dieses') + ' verwerfen' : 'Verwerfen'}</button>
            </div>
          </div>
        </div>
      )}
      {wegDlg && (
        <VerschiebenDialog base={base} ids={wegDlg.ids} titel={wegDlg.titel} verbund={wegDlg.verbund} projekte={projekte} eigenId={projectId}
          notify={notify} onClose={() => setWegDlg(null)} onFertig={() => { setWegDlg(null); load(); }} />
      )}
      {verband && (
        <div style={css('position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px')} onMouseDown={(e) => e.target === e.currentTarget && setVerband(null)}>
          <div role="dialog" aria-modal="true" aria-label="Aus dem Verbund lösen" style={css('width:min(420px,100%);border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px;display:flex;flex-direction:column;gap:9px;box-shadow:0 12px 40px rgba(0,0,0,.4)')}>
            <div style={css('font-size:14px;font-weight:600')}>Verbund lösen?</div>
            <div style={css('font-size:12.5px;line-height:1.5')}>Dieser Teil gehört zum Verbund «{verband.titel}» mit {verband.teile} Teilen. Wird nur dieser Teil übernommen, löst du ihn aus dem Verbund; er steht danach als eigenes Vorhaben in der Vorhabenliste. Die übrigen Teile bleiben als Vorschlag liegen.</div>
            <div style={css('display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end')}>
              <button onClick={() => setVerband(null)} style={css(btn)}>Abbrechen</button>
              <button onClick={() => { const u = verband.uid; setVerband(null); nimm([u]); }} style={css(btnOn)}>Herauslösen und übernehmen</button>
            </div>
          </div>
        </div>
      )}
      {notizSheet}
      <div onDragOver={(e) => { if (Array.from(e.dataTransfer?.types || []).includes('Files')) { e.preventDefault(); setZieh(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setZieh(false); }} onDrop={dateienAblegen}
        style={css('flex:0 0 auto;border-top:1px solid var(--bd);padding:8px 12px 10px;background:var(--pan);display:flex;flex-direction:column;gap:6px;' + (zieh ? 'outline:2px dashed var(--acc);outline-offset:-4px;' : ''))}>
        {ctx}
        {reihe.length > 0 && (
          <div role="status" aria-label="Beim Einschätzer in Arbeit" style={css('display:flex;flex-direction:column;gap:3px')}>
            {reihe.map((a, k) => (
              <div key={a.id} style={css('display:flex;align-items:flex-start;gap:8px;padding:3px 8px;border-radius:7px;font-size:11.5px;color:var(--mu);border:1px solid color-mix(in srgb,var(--acc) 32%,var(--bd));background:color-mix(in srgb,var(--acc) 8%,transparent);animation:plIn .16s ease-out')}>
                <AuskText text={a.text} />
                {k === 0 ? <span title="Der Einschätzer arbeitet daran" style={css('flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--acc);animation:plBlink 1s ease-in-out infinite')} /> : <span style={css('flex:0 0 auto;font-size:11px')}>wartet</span>}
                {k === 0 ? <button onClick={abbrechen} title="Die laufende Einschätzung abbrechen" style={css(ghost + 'padding:0 4px;color:var(--err)')}>Abbrechen</button> : <button onClick={() => ausReihe(a.id)} title="Diesen Text zurücknehmen" style={css(ghost + 'padding:0 3px')}>✕</button>}
              </div>
            ))}
          </div>
        )}
        {cErr && (
          <div style={css('font-size:12px;color:var(--err);line-height:1.5')}>{cErr}
            {target !== 'item' && target !== 'revision' && <div><button onClick={withoutPlanner} style={css(btn + 'margin-top:4px;')}>Ohne Einschätzung als Feature anlegen</button></div>}
          </div>
        )}
        <UngesendetBanner text={text} />
        {dateien.length > 0 && (
          <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:5px;font-size:11.5px;line-height:1.4')}>
            <span style={css(small + 'font-size:11px')}>Der Einschätzer liest mit:</span>
            {dateien.map((d, i) => (
              <span key={d.name + '-' + i} title={d.name + ' · ' + d.kb + ' KB'} style={css('display:inline-flex;align-items:center;gap:3px;max-width:min(260px,100%);padding:1px 3px 1px 7px;border-radius:6px;border:1px solid color-mix(in srgb,var(--acc) 45%,var(--bd));background:color-mix(in srgb,var(--acc) 12%,transparent)')}>
                <span aria-hidden="true">📎</span>
                <span style={css('flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{d.name}</span>
                <span style={css('flex:0 0 auto;color:var(--mu);font-size:10.5px')}>{d.kb} KB</span>
                <button onClick={() => { setDateien((l) => l.filter((_, j) => j !== i)); setDHinweis(''); }} aria-label={'Anhang ' + d.name + ' entfernen'} title="Datei wieder abhängen" style={css('flex:0 0 auto;border:0;background:transparent;color:inherit;cursor:pointer;padding:0 3px;font-size:11px')}>✕</button>
              </span>
            ))}
          </div>
        )}
        {dHinweis && <div role="alert" style={css('font-size:11.5px;line-height:1.4;color:var(--warn)')}>{dHinweis}</div>}
        <label htmlFor="plan-in" style={css('position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)')}>Nachricht an den Einschätzer</label>
        <AutoText id="plan-in" value={text} onChange={setText} onSubmit={notizMode ? saveIdea : submit} disabled={false} placeholder={placeholder} />
        <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px')}>
          {notizMode && <button onClick={saveIdea} disabled={!text.trim()} title="Nur festhalten, ohne Einschätzer und ohne Kosten. Geht auch, während gearbeitet wird." style={css(btnOn + 'height:30px;' + (!text.trim() ? 'opacity:.5;cursor:default;' : ''))}>Notieren</button>}
          <button onClick={submit} disabled={!text.trim() && !dateien.length} title={notizMode ? 'Der Einschätzer prüft den Text, teilt ihn in Vorhaben auf und schätzt Aufwand und Kosten' : undefined} style={css((notizMode ? btn : btnOn) + 'height:30px;' + (!text.trim() && !dateien.length ? 'opacity:.5;cursor:default;' : ''))}>{sendLabel}</button>
          <button onClick={dateienWaehlen} title="Textdatei anhängen: Code, Log, Notizen, Messwerte. Der Einschätzer liest sie mit; Bilder und PDF gehen nicht. Höchstens 4 Dateien, zusammen 300 KB. Ziehen ins Eingabefeld geht auch." style={css(btn + 'height:30px;' + (!dateien.length ? '' : 'border-color:color-mix(in srgb,var(--acc) 55%,var(--bd));color:var(--acc);'))}>{dateien.length ? '📎 ' + dateien.length + (dateien.length === 1 ? ' Datei' : ' Dateien') : '📎 Datei anhängen'}</button>
          <span style={css(small + 'font-size:11px')}>{notizMode ? 'Strg+Enter notiert' : 'Strg+Enter sendet'}</span>
        </div>
      </div>
    </div>
  );
}


function DraftCard({ d, k, onEdit, onDrop, onTake, onDiscuss, imVerbund, pakete, tagListe, alle }: { d: Draft; k: number; onEdit: (k: number, p: Partial<Draft>) => void; onDrop: (k: number) => void; onTake: (k: number) => void; onDiscuss: (k: number, text: string) => Promise<string>; imVerbund: boolean; pakete: any[]; tagListe: string[]; alle: Item[] }) {
  const [open, setOpen] = useState(false); const e = d.schaetzung;
  const [reden, setReden] = useState(false); const [txt, setTxt] = useState(''); const [denkt, setDenkt] = useState(false); const [antwort, setAntwort] = useState(''); const [dErr2, setDErr2] = useState('');
  const senden = async () => { const x = txt.trim(); if (!x || denkt) return; setDenkt(true); setDErr2(''); try { const a = await onDiscuss(k, x); if (a) setAntwort(a); setTxt(''); } catch (err: any) { setDErr2(err.message || 'Der Einschätzer hat nicht geantwortet'); } setDenkt(false); };
  return (
    <div style={css('border:1px solid var(--bd);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;background:var(--pan)')}>
      <div style={css('display:flex;align-items:center;gap:6px')}>
        <div role="group" aria-label="Art" style={css('flex:0 0 auto;display:flex;gap:2px;padding:2px;border-radius:6px;background:var(--bg)')}>
          {(['feature', 'fehler'] as const).map((x) => <button key={x} aria-pressed={d.art === x} onClick={() => onEdit(k, { art: x })} style={css('border:0;cursor:pointer;font-size:11px;padding:2px 7px;border-radius:5px;' + (d.art === x ? 'background:var(--acc);color:var(--onacc);' : 'background:transparent;color:var(--mu);'))}>{x === 'feature' ? 'Feature' : 'Fehler'}</button>)}
        </div>
        <span style={css('flex:1 1 0')} />
        <button onClick={() => onTake(k)} title={imVerbund ? 'Diesen Teil aus dem Verbund herauslösen und einzeln übernehmen' : 'Nur diesen Eintrag übernehmen; die übrigen bleiben als Vorschlag'} style={css(ghost + 'flex:0 0 auto;color:var(--acc);font-weight:600;padding:0 5px')}>Übernehmen</button>
        <button onClick={() => onDrop(k)} title="Diesen Eintrag nicht übernehmen" style={css(ghost)}>✕</button>
      </div>
      <input aria-label="Titel" value={d.titel} maxLength={200} onChange={(ev) => onEdit(k, { titel: ev.target.value })} style={css(field + 'font-weight:600;border-color:transparent;background:transparent;padding:2px 0;font-size:13px;')} />
      <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap;' + small + 'font-size:11px')}>
        <Dot m={e.machbarkeit} /><span style={css('color:' + MACH[e.machbarkeit].c)}>{MACH[e.machbarkeit].t}</span>
        <span>{effort(e.kosten)}</span>{!e.kosten.gratis && <span>{price(e.kosten)}</span>}
        {d.gruppe && d.teil != null && <span>Teil {d.teil} · {d.gruppe}</span>}
      </div>
      {d.gruppeKurz && d.teil === 1 && <div style={css('font-size:11px;color:var(--mu);line-height:1.35;overflow-wrap:anywhere')}>{d.gruppeKurz}</div>}
      {(d.tags || []).length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px')}>
          <span style={css(small + 'font-size:11px')}>Tags vom Einschätzer</span>
          {(d.tags || []).map((t) => (
            <span key={t} style={css('display:inline-flex;align-items:center;gap:3px;padding:0 4px 0 6px;border-radius:5px;background:color-mix(in srgb,var(--acc) 16%,transparent);color:var(--acc);font-weight:600')}>
              {t}{!tagListe.includes(t) && <span title="Neuer Tag, steht noch nicht in der Liste" style={css('font-weight:400;opacity:.8')}>(neu)</span>}
              <button onClick={() => onEdit(k, { tags: (d.tags || []).filter((x) => x !== t) })} aria-label={'Tag ' + t + ' entfernen'} style={css('border:0;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-size:11px')}>✕</button>
            </span>
          ))}
        </div>
      )}
      {(d.aehnlich || []).length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:var(--warn);line-height:1.4')}>
          <span style={css('font-weight:600')}>Ähnlich zu</span>
          {(d.aehnlich || []).map((id) => { const it = alle.find((x) => x.id === id); return (
            <span key={id} title={it ? it.titel : id} style={css('padding:0 5px;border-radius:5px;border:1px solid color-mix(in srgb,var(--warn) 55%,var(--bd));background:color-mix(in srgb,var(--warn) 12%,transparent)')}>Nr. {nrOf(id)}{it ? ' · ' + it.titel : ''}</span>
          ); })}
          <span style={css(small + 'font-size:11px')}>bitte prüfen, ob das schon gemeint ist</span>
        </div>
      )}
      {(d.abhaengig || []).length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:var(--acc);line-height:1.4')}>
          <span style={css('font-weight:600')}>Setzt voraus</span>
          {(d.abhaengig || []).map((id) => { const it = alle.find((x) => x.id === id); return (
            <span key={id} title={it ? it.titel : id} style={css('display:inline-flex;align-items:center;gap:3px;padding:0 4px 0 6px;border-radius:5px;border:1px solid color-mix(in srgb,var(--acc) 55%,var(--bd));background:color-mix(in srgb,var(--acc) 12%,transparent)')}>Nr. {nrOf(id)}{it ? ' · ' + it.titel : ''}
              <button onClick={() => onEdit(k, { abhaengig: (d.abhaengig || []).filter((x) => x !== id) })} aria-label={'Voraussetzung Nr. ' + nrOf(id) + ' entfernen'} title="Keine Voraussetzung: das Vorhaben wird dann weder mitgezogen noch blockiert" style={css('border:0;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-size:11px')}>✕</button>
            </span>
          ); })}
          <span style={css(small + 'font-size:11px')}>ohne diese nicht startbar</span>
        </div>
      )}
      {pakete.length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px')}>
          <span style={css(small + 'font-size:11px')}>Passt zu einem Paket?</span>
          {pakete.map((p) => <button key={p.id} aria-pressed={d.paket === p.id} onClick={() => onEdit(k, { paket: d.paket === p.id ? null : p.id })} style={css('cursor:pointer;padding:1px 8px;border-radius:7px;font-size:11px;border:1px solid ' + (d.paket === p.id ? 'var(--acc)' : 'var(--bd)') + ';background:' + (d.paket === p.id ? 'color-mix(in srgb,var(--acc) 16%,transparent)' : 'transparent') + ';color:' + (d.paket === p.id ? 'var(--acc)' : 'var(--mu)'))}>▣ {p.name}</button>)}
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-expanded={open} style={css(ghost + 'align-self:flex-start;padding-left:0')}>{open ? 'Weniger ▴' : 'Rückmeldung und Schritte ▾'}</button>
      {open && (
        <div style={css('display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:1.5')}>
          {e.rueckmeldung && <div>{e.rueckmeldung}</div>}
          <div style={css(small + 'font-size:11px;display:flex;flex-direction:column;gap:2px')}>
            {e.schritte.map((s, i) => <div key={i}>{i + 1}. {s.titel} ({s.rolle}): {kt(s.ein[0] + s.aus[0])} bis {kt(s.ein[1] + s.aus[1])} Tokens</div>)}
            <div>Problemrisiko {Math.round(e.problemrisiko * 100)} %</div>
          </div>
        </div>
      )}
      <button onClick={() => setReden(!reden)} aria-expanded={reden} style={css(ghost + 'align-self:flex-start;padding-left:0')}>{reden ? 'Gespräch schließen' : 'Mit dem Einschätzer besprechen'}</button>
      {reden && (
        <div style={css('display:flex;flex-direction:column;gap:5px;border-top:1px solid var(--bd);padding-top:6px')}>
          <div style={css('font-size:11.5px;line-height:1.45;color:var(--mu)')}>Es geht nur um diesen Vorschlag. Die anderen bleiben, wie sie sind.</div>
          <textarea aria-label="An den Einschätzer" value={txt} onChange={(ev) => setTxt(ev.target.value)} rows={2} placeholder="Frage, Einwand oder ein anderer Ansatz zu genau diesem Vorschlag" style={css(field + 'resize:vertical;font-size:12px;min-height:46px')} />
          <div style={css('display:flex;gap:6px;flex-wrap:wrap;align-items:center')}>
            <button onClick={senden} disabled={!txt.trim() || denkt} style={css(btnOn + 'height:26px;' + (!txt.trim() || denkt ? 'opacity:.5;cursor:default;' : ''))}>{denkt ? 'Denkt nach …' : 'Senden'}</button>
            {denkt && <span style={css('display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mu)')}>Der Einschätzer arbeitet <span style={css('width:7px;height:7px;border-radius:50%;background:var(--acc);animation:plBlink 1s ease-in-out infinite')} /></span>}
          </div>
          {antwort && <div role="status" style={css('font-size:12px;line-height:1.5;color:var(--tx)')}>{antwort}</div>}
          {dErr2 && <div role="alert" style={css('font-size:12px;color:var(--err);line-height:1.4')}>{dErr2}</div>}
        </div>
      )}
    </div>
  );
}
