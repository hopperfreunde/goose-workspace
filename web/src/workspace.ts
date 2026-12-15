// @ts-nocheck
/* Echte Daten über die Oberfläche des Entwurfs. Der Entwurf (proto.ts) liefert alle Werte, hier werden die mit echten Daten überschrieben, die schon angeschlossen sind. */
import React, { useEffect, useRef, useState } from 'react';
import { Component } from './proto';
import { api, subscribe } from './api';
import { buildTranscript, kleineLogs } from './transcriptModel';
import { Transcript, kindOf } from './Transcript';
import { DiktatLeiste } from './Diktat';
import { diktatStarten } from './workspaceDiktat';
import { Dock, FertigBlock, KontextBalken, parseFragen } from './Dock';
import { Dialogs } from './Dialogs';
import { Pages } from './Pages';
import { GitPanel } from './GitPanel';
import { FilesPanel } from './FilesPanel';
import { PreviewPanel } from './PreviewPanel';
import { PlanPanel } from './PlanPanel';
import { LaufPanel } from './LaufPanel';
import { PlanSummary } from './PlanSummary';
import { pushUndo, setUndoNotify } from './undo';
import { hoereChatEreignisse } from './workspaceEreignisse';
import { Warteschlange } from './warteschlange';
import { lesen as uiLesen, merken as uiMerken } from './uiState';
import { ST, PRI, LBL, dot, dotT, standText, fmt, mmss, EMPTY_LIVE, RAIL, railReihenfolge, railSeiten, workVerb, workPulse, MODE, lsDenken, lsDenkenSet, denken, lsRev, lsRevSet, slug, verlaufAnchors } from './workspaceKlein';
import { werteVon } from './workspaceWerte';

export class Workspace extends Component {
  // Aufgeklappte Projekte und Leistenbreiten aus dem lokalen Speicher uebernehmen, damit die Ansicht ein
  // Neuladen uebersteht. Gespeichert wird nur die Ansicht, alles Inhaltliche kommt weiterhin vom Backend.
  constructor(props) {
    super(props);
    this.state = { ...this.state, ...uiLesen() };
    this._uiStand = this.uiWert();
  }
  _uiStand = '';
  uiWert() { const s = this.state || {}; return JSON.stringify([s.open || {}, s.sbW, s.actW, s.docW, !!s.actFull, !!s.leftHidden]); }
  setState(o) {
    super.setState(o);
    const jetzt = this.uiWert();
    if (jetzt !== this._uiStand) { this._uiStand = jetzt; const s = this.state || {}; uiMerken({ open: s.open || {}, sbW: s.sbW, actW: s.actW, docW: s.docW, actFull: !!s.actFull, leftHidden: !!s.leftHidden }); }
  }
  data = {
    goose: null, connected: false, projects: [], chats: {}, recipes: [], looseFolder: '',
    current: (typeof localStorage !== 'undefined' && localStorage.getItem('gw.current')) || null,
    auftraege: [], events: [], live: EMPTY_LIVE, loadingChat: false, renaming: null, picker: null, now: Date.now(), trash: { archived: [], deleted: [] }, stand: null as any, update: null as any
  };
  touch() { this._l && this._l(); }
  _undoInit = setUndoNotify((t) => this.notify(t));
  // Zähler am Reitersymbol: so viele Schritte standen beim letzten Blick in den Reiter schon da
  _actBasis: Record<string, number> = {};
  // Hinweis nach einer umkehrbaren Aktion: die Umkehr liegt auf dem Stapel, Strg+Z nimmt sie zurück
  undoable(label, msg, run) { pushUndo(label, run); this.notify(msg + ' · Strg+Z macht rückgängig'); }
  notify(t) {
    this.setState({ toast: t });
    clearTimeout(this._tt);
    this._tt = setTimeout(() => this.setState({ toast: null }), 5000);
  }
  // Laufzustand je Projekt für die Zeile Arbeitsverlauf; gebündelt, damit viele Planereignisse nicht viele Abrufe auslösen
  loadLaeufe() {
    if (this._lt) return;
    this._lt = setTimeout(() => { this._lt = null; api('/api/plan/laeufe').then((r) => { this.data.laeufe = r.laeufe || {}; this.touch(); }).catch(() => {}); }, 300);
  }
  async loadState() {
    const s = await api('/api/state');
    Object.assign(this.data, { stand: s.stand || null, update: s.update || null, goose: s.goose, projects: s.projects, recipes: s.recipes, looseFolder: s.looseFolder, baseFolder: s.baseFolder, koordinatoren: s.koordinatoren || {}, ohneFragen: !!s.ohneFragen, stups: s.stups !== false, autoMerge: s.autoMerge !== false, ueberwacher: !!s.ueberwacher, hinweise: s.unterbrochen || [], chats: Object.fromEntries(s.chats.map((c) => [c.id, c])) });
    if (this.data.current && !this.data.chats[this.data.current]) this.data.current = null;
    if (!this.data.current) { const first = Object.values(this.data.chats).sort((a, b) => a.sort - b.sort)[0]; if (first) this.data.current = first.id; }
    this.touch();
    if (this.data.current) this.loadChat(this.data.current);
  }
  async loadChat(id) {
    // Der Hinweis «Verlauf wird geladen» gehört nur dorthin, wo noch nichts zu sehen ist: beim Nachladen eines
    // offenen Chats bleibt der Verlauf stehen. Und er endet spätestens nach acht Sekunden, auch wenn das Backend
    // nicht antwortet, sonst bliebe der Chat dauerhaft im Ladezustand.
    if (this.data.current === id && !(this.data.events || []).length) { this.data.loadingChat = true; this.touch(); }
    const wache = setTimeout(() => { if (this.data.current === id) { this.data.loadingChat = false; this.touch(); } }, 8000);
    try {
      const r = await api('/api/chats/' + id);
      if (this.data.current !== id) return;
      Object.assign(this.data, { events: r.events, live: r.live });
      // Was beim Öffnen des Chats schon in der Aktivität steht, ist gesehen: sonst zeigte der Zähler
      // bei alten Chats sofort die ganze Historie an.
      this._actBasis[id] = buildTranscript(r.events).tools.length;
      this.data.chats[id] = r.chat;
      if (r.chat.status === 'done' || r.chat.status === 'error') { this._acked = id + ':' + r.chat.outcome_seq; this.ack(id); }
      this.loadExt(); this.loadSubs();
    } catch (e) { this.notify(e.message); }
    finally { clearTimeout(wache); if (this.data.current === id) { this.data.loadingChat = false; this.touch(); } }
  }
  select(id, keepFold = false) {
    const c = this.data.chats[id];
    this.data.current = id; this.data.events = []; this.data.live = EMPTY_LIVE; this.data.ext = null; this.data.subs = []; this.data.subEv = null; this.state.actAgent = null;
    try { localStorage.setItem('gw.current', id); } catch {}
    // Beim Öffnen über den Projektnamen (Hauptchat) bleibt das Projekt, wie es ist: auf und zu klappt nur der Pfeil
    const open = c && c.project_id && !c.verlauf && !keepFold ? { ...this.state.open, [c.project_id]: true } : this.state.open;
    this.setState({ tab: 'chat', menu: null, pmenu: null, actSel: null, open, ...(typeof window !== 'undefined' && window.innerWidth < 900 ? { sbOpen: false } : {}) });
    if (c && (c.status === 'done' || c.status === 'error')) this.ack(id);
    this.loadChat(id);
  }
  async loadTrash() { try { this.data.trash = await api('/api/trash'); this.touch(); } catch { /* Seite zeigt dann die alte Liste */ } }
  // S9: Beim Verschieben entscheidet der Nutzer, was mit den Commits auf dem Chatzweig geschieht.
  async doMove(id, target, zweig) {
    this.setState({ mvs: null, mvcs: null, over: null });
    const before = this.data.chats[id]; const from = before ? (before.project_id || null) : null; const title = before ? before.title : 'Chat';
    const body = { projectId: target === 'loose' ? null : target }; if (zweig) body.zweig = zweig;
    try {
      await api('/api/chats/' + id + '/move', { body });
      if (zweig) this.notify(zweig === 'uebernehmen' ? 'Chat verschoben, seine Commits stehen jetzt im Hauptzweig' : 'Chat verschoben, seine Commits bleiben im bisherigen Projekt');
      else this.undoable('Verschieben von "' + title + '"', 'Chat verschoben', () => api('/api/chats/' + id + '/move', { body: { projectId: from } }));
    }
    catch (e) {
      // Der Server fragt nach, wenn auf dem Chatzweig Commits liegen, die noch nicht im Hauptzweig sind.
      const m = String(e && e.message || '');
      const n = Number((m.match(/(\d+) Commits auf seinem Zweig/) || [])[1] || 0);
      if (n > 0) { this.setState({ mvcs: { id, target, commits: n } }); return; }
      this.notify(m);
    }
  }
  requestMove(id, target) {
    const c = this.data.chats[id];
    if (!c || (c.project_id || 'loose') === target) { this.setState({ mvs: null, over: null }); return; }
    this.doMove(id, target, '');
  }
  // Entwürfe je Chat, bleiben beim Wechseln und nach dem Neuladen erhalten
  getDraft(id) {
    if (!id) return '';
    const m = this.state.drafts || {};
    if (id in m) return m[id];
    try { return localStorage.getItem('gw.draft.' + id) || ''; } catch { return ''; }
  }
  setDraft(id, text) {
    try { if (text) localStorage.setItem('gw.draft.' + id, text); else localStorage.removeItem('gw.draft.' + id); } catch {}
    this.setState({ drafts: { ...(this.state.drafts || {}), [id]: text } });
  }
  loadSubs() {
    const id = this.data.current; if (!id) return;
    api('/api/chats/' + id + '/subagents').then((r) => { if (this.data.current === id) { this.data.subs = r.subagents; this.touch(); } }).catch(() => {});
  }
  pickAgent(sid) {
    this.data.subEv = null; this.setState({ actAgent: sid, actSel: null, actFilter: 'alle' });
    if (!sid) return;
    const id = this.data.current;
    api('/api/chats/' + id + '/subagents/' + sid).then((r) => { if (this.state.actAgent === sid) { this.data.subEv = r.events; this.touch(); } }).catch((e) => this.notify(e.message));
  }
  refreshAgent() {
    const sid = this.state.actAgent; const id = this.data.current; if (!sid || !id || this._subBusy) return;
    this._subBusy = true;
    api('/api/chats/' + id + '/subagents/' + sid).then((r) => { if (this.state.actAgent === sid && this.data.current === id) { this.data.subEv = r.events; this.touch(); } }).catch(() => {}).finally(() => { this._subBusy = false; });
  }
  loadAuftraege() {
    if (this._aufBusy) return; this._aufBusy = true;
    api('/api/auftraege').then((r) => { this.data.auftraege = r.auftraege || []; this.touch(); }).catch(() => {}).finally(() => { this._aufBusy = false; });
  }
  loadExt() {
    const id = this.data.current; const c = id && this.data.chats[id];
    if (!c || !c.session_id) return;
    api('/api/chats/' + id + '/extensions').then((r) => { if (this.data.current === id) { this.data.ext = r.extensions; this.touch(); } }).catch(() => {});
  }
  ack(id) { api('/api/chats/' + id + '/seen', { body: {} }).catch(() => {}); }
  start() {
    this.loadState().catch((e) => this.notify(e.message)); this.loadTrash(); this.loadLaeufe();
    const ab = hoereChatEreignisse(this);
    const un = subscribe((m) => {
      const d = this.data;
      if (m.type === 'hello' || m.type === 'goose') {
        d.goose = m.goose;
        if (m.goose.status === 'ready' && d.current) this.loadChat(d.current);
      } else if (m.type === 'chat') {
        d.chats[m.chat.id] = m.chat;
        if (m.chat.id === d.current) {
          d.live = m.live;
          // Ein Ereignis im offenen Chat gilt sofort als gesehen
          const key = m.chat.id + ':' + m.chat.outcome_seq;
          if ((m.chat.status === 'done' || m.chat.status === 'error') && this._acked !== key) { this._acked = key; this.ack(m.chat.id); }
        }
        // Ist der Agent wieder bereit, gehen wartende Nachrichten gleich raus; der Abhol-Takt muss nicht abgewartet werden.
        if (!m.chat.running && this.warteschlange && this.warteschlange.anzahl(m.chat.id)) { this.warteschlange.sofort(m.chat.id).catch(() => { /* der naechste Takt versucht es erneut */ }); }
      } else if (m.type === 'event') {
        if (m.chatId === d.current) d.events = [...d.events, m.ev];
      } else if (m.type === 'usage') {
        if (m.chatId === d.current) d.live = { ...d.live, usage: m.usage, kontext: m.kontext || d.live.kontext };
      } else if (m.type === 'project') {
        d.projects = [...d.projects.filter((x) => x.id !== m.project.id), m.project];
      } else if (m.type === 'plan') { window.dispatchEvent(new CustomEvent('webui-plan', { detail: m.projectId })); this.loadLaeufe(); }
      else if (m.type === 'recipes') d.recipes = m.recipes;
      else if (m.type === 'update') { d.update = m.update || null; this.touch(); }
      else if (m.type === 'subs') { if (m.chatId === d.current) this.loadSubs(); }
      else if (m.type === 'subevent') { if (m.chatId === d.current && this.state.actAgent === m.sid && d.subEv) d.subEv = [...d.subEv, m.ev]; }
      else if (m.type === 'reload-chat') { if (m.chatId === d.current) { d.events = []; this.loadChat(d.current); } }
      else if (m.type === 'reload') { this.loadState().catch(() => {}); this.loadTrash(); }
      this.touch();
    }, (ok) => { this.data.connected = ok; this.touch(); if (ok) this.loadState().catch(() => {}); });
    this._tick = setInterval(() => { const c = this.data.chats[this.data.current]; const dash = this.state.tab === 'dash'; if (dash && Date.now() - (this._aufAt || 0) > 4000) { this._aufAt = Date.now(); this.loadAuftraege(); } if (this.state.actAgent && c && Date.now() - (this._subAt || 0) > 3000 && (c.running || this._subWasRun)) { this._subAt = Date.now(); this._subWasRun = c.running; this.refreshAgent(); } if ((c && c.running) || dash) { this.data.now = Date.now(); this.touch(); } }, 1000);
    return () => { un(); clearInterval(this._tick); ab(); };
  }

  pick(description, start) {
    return new Promise((resolve) => { this.data.picker = { description, start: start || '', resolve }; this.touch(); });
  }
  projSteps() {
    const s = this.state; const d = this.data;
    const isNew = s.projMode === 'new';
    const done = s.projStep === 'done';
    const w = (step) => (s.projResult && s.projResult.warnings || []).find((x) => x.step === step);
    const rows = [];
    const path = isNew ? (d.baseFolder || '') + '\\' + (slug(s.projName) || 'projektname') : (s.projFolder || 'gewählter Ordner');
    rows.push({ key: 'dir', text: isNew ? 'Projektordner anlegen: ' + path : 'Ordner als Projekt verknüpfen, vorhandene Dateien bleiben unverändert' });
    if (s.gitInit) rows.push({ key: 'git', text: isNew ? 'git init mit .gitignore und leerem Initial Commit' : 'git init nur, falls noch kein Repository besteht' });
    if (s.setupAgents) rows.push({ key: 'agents', text: '.goose-agents aus der zentralen Vorlage kopieren, plan/ und PLAN.md in .git/info/exclude eintragen' });
    rows.push({ key: 'chat', text: 'Ersten Chat im Projekt anlegen und öffnen, ein Projekt hat immer mindestens einen Chat' });
    rows.push({ key: 'db', text: 'Projekt in der App Datenbank speichern' });
    const base = 'flex:0 0 auto;width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;margin-top:1px;';
    return rows.map((r, i) => {
      const warn = done && w(r.key);
      return {
        text: warn ? warn.text : r.text,
        mark: warn ? '!' : done ? '✓' : String(i + 1),
        markStyle: base + (warn ? 'background:var(--warn);color:var(--bg);font-weight:600;' : done ? 'background:var(--ok);color:var(--bg);font-weight:600;' : 'border:1px solid var(--bd);color:var(--mu);')
      };
    });
  }
  async createProject() {
    const s = this.state;
    if (this._creatingProject) return;
    if (s.projMode === 'new' ? !s.projName.trim() : !s.projFolder) { this.notify(s.projMode === 'new' ? 'Bitte einen Projektnamen eingeben' : 'Bitte einen Ordner wählen'); return; }
    this._creatingProject = true;
    try {
      const r = await api('/api/projects', { body: { mode: s.projMode, name: s.projName, folder: s.projMode === 'open' ? s.projFolder : undefined, gitInit: s.gitInit, setupAgents: s.setupAgents } });
      this.data.chats[r.chat.id] = r.chat;
      if (!this.data.projects.some((p) => p.id === r.project.id)) this.data.projects = [...this.data.projects, r.project];
      this.setState({ projStep: 'done', projResult: r, open: { ...s.open, [r.project.id]: true } });
    } catch (e) { this.notify(e.message); }
    finally { this._creatingProject = false; }
  }

  // Diktat: Aufnahme im Browser, in Stücken abgeschrieben, der Text landet fortlaufend im Eingabefeld.
  // Es gibt keine Zeitgrenze mehr; die Aufnahme wird im Hintergrund alle 30 Sekunden abgeschrieben.
  async toggleRecording() {
    if (this._rec) { this._rec.stop(); return; }
    if (this.state.transcribing) return;
    const c = this.data.chats[this.data.current]; if (!c) return;
    const chatId = c.id; this._txCancel = false;
    try {
      this._rec = await diktatStarten({
        entwerfen: () => this.getDraft(chatId) || '',
        setzen: (t) => { if (!this._txCancel) this.setDraft(chatId, t); },
        notify: (t) => this.notify(t),
        zustand: (z) => this.setState(z),
        beiEnde: () => { this._rec = null; }
      });
    } catch (e) { this.notify(e.message || 'Diktieren konnte nicht gestartet werden'); }
  }

  // Abbrechen: eine laufende Aufnahme wird verworfen, eine laufende Abschrift wird ignoriert
  cancelRecording() {
    if (!this._rec) { if (this.state.transcribing) { this._txCancel = true; this.setState({ transcribing: false }); } return; }
    this._txCancel = true; this._rec.abbrechen(); this._rec = null; this.setState({ rec: false, transcribing: false });
  }

  // Anhänge je Chat (nur im Speicher): Bilder aus der Zwischenablage oder per Büroklammer, Textdateien ebenso
  fileToAnhang(f: File): Promise<any> {
    return new Promise((resolve, reject) => {
      const nm = f.name && f.name !== 'image.png' ? f.name : 'Einfügung ' + new Date().toLocaleTimeString('de-DE') + '.png';
      if (f.size > 12_000_000) return reject(new Error('«' + nm + '» ist größer als 12 MB'));
      const rd = new FileReader();
      rd.onerror = () => reject(new Error('«' + nm + '» ließ sich nicht lesen'));
      rd.onload = () => {
        const url = String(rd.result); const mime = (f.type || '').toLowerCase();
        if (!mime.startsWith('image/')) return resolve({ name: nm, mime, data: url.split(',')[1] || '', url: '' });
        const img = new Image();
        img.onerror = () => resolve({ name: nm, mime, data: url.split(',')[1] || '', url });
        img.onload = () => {
          const m = Math.max(img.width, img.height); const gross = f.size > 3_000_000 || m > 2200;
          if (!gross || mime === 'image/gif') return resolve({ name: nm, mime, data: url.split(',')[1] || '', url });
          // Große Bilder verkleinern: längste Kante höchstens 2200 Pixel, als JPEG
          const k = Math.min(1, 2200 / m); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          const cx = cv.getContext('2d'); if (!cx) return resolve({ name: nm, mime, data: url.split(',')[1] || '', url });
          cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
          const out = cv.toDataURL('image/jpeg', 0.9); resolve({ name: nm.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', data: out.split(',')[1] || '', url: out });
        };
        img.src = url;
      };
      rd.readAsDataURL(f);
    });
  }
  async addFiles(files: File[]) {
    const d = this.data; const c = d.chats[d.current]; if (!c || !files.length) return;
    const vorhanden = (this.state.anh || {})[c.id] || []; const neu: any[] = [];
    for (const f of files) {
      if (vorhanden.length + neu.length >= 6) { this.notify('Höchstens 6 Anhänge je Nachricht'); break; }
      try { neu.push(await this.fileToAnhang(f)); } catch (e: any) { this.notify(e.message); }
    }
    if (neu.length) this.setState({ anh: { ...(this.state.anh || {}), [c.id]: [...((this.state.anh || {})[c.id] || []), ...neu] } });
  }
  pickFiles() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = 'image/*,text/*,.md,.json,.csv,.log,.ts,.tsx,.js,.py,.yml,.yaml';
    inp.onchange = () => { this.addFiles(Array.from(inp.files || [])); };
    inp.click();
  }

  async send(sofort = false) {
    const d = this.data; const c = d.chats[d.current];
    const text = (this.getDraft(c && c.id) || '').trim();
    const anh = (c && (this.state.anh || {})[c.id]) || [];
    if (!c || (!text && !anh.length)) return;
    // Der Arbeitsverlauf ist eine Leseansicht; schreiben nur, solange ein Lauf offen ist
    if (c.verlauf && !((d.laeufe || {})[c.project_id] || {}).zustand) {
      // S9: Statt eines Hinweises ein Knopf. Der Arbeitsverlauf bleibt Leseansicht, das Gespräch läuft im neuen Chat.
      this.notify('Gerade läuft kein Vorhaben. Der Arbeitsverlauf bleibt Leseansicht, darum öffnet sich der Dialog für einen neuen Chat in diesem Projekt.');
      this.setState({ modal: true, ncProj: c.project_id || s.ncProj });
      return;
    }
    // Die Eingabe bleibt während des Laufs offen: Die Nachricht gilt für den laufenden Durchgang und steht so lange
    // im Verlauf als «wartet auf Verarbeitung», bis Goose sie aufgegriffen hat (erkennbar an der neuen Nutzernachricht).
    const ab = buildTranscript(d.events).items.filter((i) => i.kind === 'user').length;
    // Wartekarte und Warteschlange tragen dieselbe Kennung. Nur damit laesst sich genau diese Nachricht
    // spaeter sofort senden oder loeschen, ohne eine andere zu treffen.
    const wq = this.wqStart();
    // Auch eine Nachricht mit nur einem Bild braucht Text: der Server macht daraus «Siehe Anhang.».
    // Damit steht sie in der Warteschlange vollstaendig und laesst sich auch nach einem Neuladen zustellen.
    const n = wq.hinzufuegen(c.id, text || (anh.length ? 'Siehe Anhang.' : ''), anh);
    const eintrag = { id: n.id, text: n.text, ts: n.ts, ab, lief: !!c.running };
    this.setState({ wartet: { ...(this.state.wartet || {}), [c.id]: [...((this.state.wartet || {})[c.id] || []), eintrag] } });
    this.setDraft(c.id, ''); if (anh.length) this.setState({ anh: { ...(this.state.anh || {}), [c.id]: [] } });
    try {
      const gleich = sofort || !c.running; /* Arbeitet der Agent noch nicht, geht die Nachricht gleich an ihn und loest ihn aus; nur bei laufendem Durchgang wartet sie */
      const zugestellt = gleich ? await wq.sofort(c.id) : false;
      if (gleich) this.notify(zugestellt ? 'Zugestellt' : 'Zustellung läuft, die Nachricht bleibt in der Warteschlange');
      else this.notify('In der Warteschlange (' + wq.anzahl(c.id) + ' wartend). Zustellung beim nächsten Abholen, Shift+Enter stellt sofort zu');
    } catch (e: any) {
      // Nicht zustellbar heisst nicht verloren: die Nachricht bleibt in der Warteschlange stehen.
      this.notify('Nicht zugestellt, die Nachricht bleibt in der Warteschlange: ' + (e && e.message ? e.message : 'unbekannter Fehler'));
    }
  }

  // Eine wartende Nachricht von Hand sofort zustellen (Knopf «Direkt senden» im Verlauf), ohne auf den
  // Abhol-Takt zu warten. Der Server gibt sie innerhalb von 30 Sekunden in den laufenden Durchgang oder
  // startet damit einen neuen; laeuft ein Werkzeug, bleibt sie in der Warteschlange.
  async wartenSofort(id: string) {
    const d = this.data; const c = d.chats[d.current]; if (!c) return;
    const wq = this.wqStart();
    // Die Nachricht kann aus dieser Sitzung stammen (Karte im Zustand) oder aus einer frueheren, dann steht sie nur
    // noch in der Warteschlange. Beides muss sich sofort senden lassen.
    const queued = wq.liste(c.id).find((n) => n.id === id);
    const karte = ((this.state.wartet || {})[c.id] || []).find((x) => x.id === id);
    const text = String((queued && queued.text) || (karte && karte.text) || '').trim();
    const hatAnhang = !!(queued && queued.anhaenge && queued.anhaenge.length);
    if (!text && !hatAnhang) return;
    const grund = karte || { id, text, ts: (queued && queued.ts) || Date.now(), ab: 0 };
    // Der Takt stellt dieselbe Nachricht vielleicht gerade zu. Dann nicht ein zweites Mal schicken.
    if (wq.laeuftGerade(id)) { this.notify('Diese Nachricht wird gerade zugestellt, bitte einen Moment'); return; }
    const setze = (weg: string) => this.setState({ wartet: { ...(this.state.wartet || {}), [c.id]: [...((this.state.wartet || {})[c.id] || []).filter((x) => x.id !== id), { ...grund, weg }] } });
    // Erst belegen, dann senden. Die Nachricht wird aus der Warteschlange erst entfernt, wenn die Zustellung
    // wirklich geklappt hat; der Takt laesst sie waehrenddessen in Ruhe.
    wq.belegen(id);
    try {
      // Mit Anhang geht derselbe Weg wie beim Abholen, damit das Bild mitkommt und nicht verloren geht.
      const r = hatAnhang
        ? await api('/api/chats/' + c.id + '/prompt', { body: { text, anhaenge: queued!.anhaenge!.map((a: any) => ({ name: a.name, mime: a.mime, data: a.data })) } })
        : await api('/api/chats/' + c.id + '/direkt', { body: { text } });
      const weg = String(r.weg || (r.steered ? 'eingefuegt' : 'durchgang'));
      setze(weg);
      this.notify(r.meldung || (weg === 'spaeter' ? 'Die Nachricht bleibt in der Warteschlange' : 'Gesendet'));
      if (weg === 'spaeter') wq.freigeben(id); else wq.entfernen(c.id, id);
    } catch (e: any) {
      wq.freigeben(id);
      this.notify('Nicht zugestellt, die Nachricht bleibt in der Warteschlange: ' + (e && e.message ? e.message : 'unbekannter Fehler'));
    }
  }

  // Den laufenden Schritt abbrechen, damit der Agent diese Nachricht sofort liest. Der Server haelt den Durchgang
  // an, wartet, bis er wirklich zu Ende ist, und gibt die Nachricht dann mit einem kurzen Hinweis hinein. Der Agent
  // entscheidet selbst, ob er sie nur zur Kenntnis nimmt, seine Aufgabe aendert oder sofort antwortet.
  async wartenUnterbrechen(id: string) {
    const d = this.data; const c = d.chats[d.current]; if (!c) return;
    const wq = this.wqStart();
    const queued = wq.liste(c.id).find((n) => n.id === id);
    const karte = ((this.state.wartet || {})[c.id] || []).find((x) => x.id === id);
    const text = String((queued && queued.text) || (karte && karte.text) || '').trim();
    if (!text) return;
    if (!window.confirm('Der laufende Schritt wird abgebrochen, damit der Agent deine Nachricht sofort liest.\n\nEin halb fertiger Bau oder Schreibvorgang kann dabei abbrechen. Fortfahren?')) return;
    const grund = karte || { id, text, ts: (queued && queued.ts) || Date.now(), ab: 0 };
    if (wq.laeuftGerade(id)) { this.notify('Diese Nachricht wird gerade zugestellt, bitte einen Moment'); return; }
    const setze = (weg: string) => this.setState({ wartet: { ...(this.state.wartet || {}), [c.id]: [...((this.state.wartet || {})[c.id] || []).filter((x) => x.id !== id), { ...grund, weg }] } });
    // Auch hier gilt: erst belegen, dann senden, und erst nach der Zusage aus der Warteschlange nehmen.
    wq.belegen(id);
    this.notify('Wird unterbrochen …');
    try {
      const r = await api('/api/chats/' + c.id + '/direkt', { body: { text, unterbrechen: true } });
      const weg = String(r.weg || 'durchgang');
      setze(weg);
      this.notify(r.meldung || 'Unterbrochen');
      if (weg === 'spaeter') wq.freigeben(id); else wq.entfernen(c.id, id);
    } catch (e: any) {
      wq.freigeben(id);
      this.notify('Nicht zugestellt, die Nachricht bleibt in der Warteschlange: ' + (e && e.message ? e.message : 'unbekannter Fehler'));
    }
  }

  // Eine wartende Nachricht loeschen: sie wird nie gesendet, weder beim naechsten Abholen noch sonst.
  wartenLoeschen(id: string) {
    const d = this.data; const c = d.chats[d.current]; if (!c) return;
    this.wqStart().entfernen(c.id, id);
    this.setState({ wartet: { ...(this.state.wartet || {}), [c.id]: ((this.state.wartet || {})[c.id] || []).filter((w) => w.id !== id) } });
    this.notify('Nachricht aus der Warteschlange gelöscht');
  }

  // Warteschlange anlegen und das Polling starten. Auch ohne neue Nachricht werden damit gespeicherte
  // Nachrichten beim naechsten Takt abgeholt, etwa nach einem Neuladen der Seite.
  wqStart() {
    if (!this.warteschlange) this.warteschlange = new Warteschlange(
      (chatId, n) => api('/api/chats/' + chatId + '/prompt', { body: { text: n.text, anhaenge: n.anhaenge && n.anhaenge.length ? n.anhaenge.map((a: any) => ({ name: a.name, mime: a.mime, data: a.data })) : undefined } })
        .then((res) => { if (res && res.steered) this.notify('Nachricht in den laufenden Durchgang eingefügt, sie wartet auf Verarbeitung'); return res; }),
      (t) => this.notify(t),
      () => this.setState({ wqRev: Date.now() }));
    this.warteschlange.start();
    // Gespeicherte Nachrichten aus einer frueheren Sitzung stehen jetzt in der Warteschlange und sollen sofort
    // als Karte im Verlauf erscheinen, damit sie sich senden oder loeschen lassen.
    this.setState({ wqRev: Date.now() });
    return this.warteschlange;
  }

  // Agenten-Dashboard aus echten Daten: Chats und Verbrauch aus der App Datenbank, Auftraege aus plan/state.json und agentlog.jsonl.
  dashReal() {
    const d = this.data; const s = this.state;
    const set = (o) => () => this.setState(o);
    const now = d.now || Date.now();
    const chats = Object.values(d.chats);
    const projects = [...d.projects].sort((a, b) => a.sort - b.sort);
    const q = (s.q || '').trim().toLowerCase();
    const hit = (x) => !q || String(x).toLowerCase().indexOf(q) >= 0;
    const tt = (c) => (c.tok_in || 0) + (c.tok_out || 0);
    const fdur = (ms) => { const t = Math.round((ms || 0) / 1000); const h = Math.floor(t / 3600); const m = Math.round((t % 3600) / 60); return h ? h + ' Std ' + m + ' Min' : (m ? m + ' Min' : (t ? t + ' s' : '0 Min')); };
    const ago = (iso) => { const ms = now - new Date(iso).getTime(); return isNaN(ms) ? '' : mmss(ms); };
    const hhmm = (iso) => { const x = new Date(iso); return isNaN(x.getTime()) ? '' : x.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
    const aufByChat = {};
    (d.auftraege || []).forEach((a) => { if (a.chatId && a.state) aufByChat[a.chatId] = a; });
    const PST = { done: { l: 'ERLEDIGT', c: 'var(--ok)', m: '✓' }, error: { l: 'FEHLER', c: 'var(--err)', m: '!' }, esc: { l: 'ESKALIERT', c: 'var(--warn)', m: '!' }, wait: { l: 'OFFEN', c: 'var(--mu)', m: '·' }, run: { l: 'LÄUFT', c: 'var(--acc)', m: '…' } };
    const badgeSt = (c) => 'display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border:1px solid ' + c + ';border-radius:999px;font-size:12px;color:' + c + ';';
    // Auftrag eines Chats auswerten
    const model = (c) => {
      const a = aufByChat[c.id]; if (!a) return null;
      const st = a.state; const log = a.log || [];
      const pk = st.pakete || [];
      const live = c.status === 'run' || c.status === 'approval';
      // Laeuft ein Paket? Letzter start ohne spaeteres check/merge/fail/abbruch
      const open = {};
      log.forEach((e) => { const b = e.befehl || e.ereignis; if (!e.paket) return; if (b === 'start' || b === 'gestartet') open[e.paket] = e; else if (['merge', 'fail', 'abbruch', 'eskalation', 'ergebnis'].includes(b)) delete open[e.paket]; });
      const lastOf = (id) => { for (let i = log.length - 1; i >= 0; i--) if (log[i].paket === id) return log[i]; return null; };
      const pst = (p) => {
        const v = String(p.status || '').toUpperCase();
        if (v === 'ERLEDIGT') return 'done';
        if (v === 'ESKALIERT') return 'esc';
        if (v === 'BLOCKIERT') return 'error';
        if (v === 'IN_ARBEIT' || open[p.id]) return live ? 'run' : 'error';
        return 'wait';
      };
      const done = pk.filter((p) => pst(p) === 'done').length;
      const last = log[log.length - 1];
      const ag = [];
      const orchSt = c.status === 'approval' ? 'wait' : c.status === 'run' ? 'run' : c.status === 'error' ? 'error' : 'idle';
      const lastTxt = last ? ((last.befehl || last.ereignis) + (last.paket ? ' ' + last.paket : '') + ': ' + (last.ergebnis || last.text || '')) : 'Noch kein Eintrag im Verlauf';
      ag.push({ n: 'Orchestrator', st: orchSt === 'idle' && done < pk.length && pk.length ? 'wait' : orchSt, task: c.status === 'approval' ? 'Wartet auf eine Freigabe im Chat' : (done === pk.length && pk.length ? 'Alle ' + pk.length + ' Pakete erledigt' : lastTxt), cmd: last ? 'agentctl ' + (last.befehl || last.ereignis) + (last.paket ? ' ' + last.paket : '') : '', since: last ? last.zeit : null, idleNote: done === pk.length ? 'Auftrag abgeschlossen' : 'Chat läuft nicht' });
      pk.filter((p) => pst(p) === 'run' || (pst(p) === 'error' && open[p.id])).forEach((p) => {
        const l = lastOf(p.id); const stt = open[p.id];
        ag.push({ n: 'Umsetzer ' + p.id, st: live ? 'run' : 'error', pkg: p.id, task: live ? p.id + ' ' + p.ziel : 'Unterbrochen: ' + p.id + ' war in Arbeit, der Chat läuft nicht mehr', cmd: l ? 'agentctl ' + (l.befehl || l.ereignis) + ' ' + p.id + (l.ergebnis ? ' → ' + l.ergebnis : '') : '', since: stt ? stt.zeit : null, last: l ? l.zeit : null });
      });
      pk.filter((p) => pst(p) === 'esc').forEach((p) => ag.push({ n: 'Eskalation ' + p.id, st: 'wait', task: p.id + ' ist eskaliert' + (p.letzter_fehler ? ': ' + p.letzter_fehler : '') + '. Der Orchestrator braucht deine Entscheidung im Chat.', cmd: '', since: (lastOf(p.id) || {}).zeit }));
      if (!ag.some((g) => g.n.startsWith('Umsetzer'))) ag.push({ n: 'Umsetzer', st: 'idle', note: done === pk.length ? 'alle Pakete erledigt' : 'bereit' });
      ag.push({ n: 'Planer', st: 'idle', note: 'Revisionen bisher: ' + (st.revisionen ?? 0) });
      ag.push({ n: 'Prüfer', st: 'idle', note: 'aus dem Verlauf nicht ablesbar' });
      return { a, st, log, pk, pst, done, total: pk.length, ag, live, chat: c };
    };
    const barOf = (x) => 'display:block;height:100%;background:var(--acc);width:' + (x.total ? Math.round(x.done / x.total * 100) : 0) + '%';
    const loose = chats.filter((c) => !c.project_id);
    const pool = projects.map((p) => ({ id: p.id, name: p.name, list: chats.filter((c) => c.project_id === p.id) })).concat(loose.length ? [{ id: 'loose', name: 'Lose Chats', list: loose }] : []);
    const selChat = s.dashChat && d.chats[s.dashChat] ? d.chats[s.dashChat] : null;
    const selP = selChat ? null : (pool.find((p) => p.id === s.dashProj) || pool[0] || null);
    const X = selChat ? model(selChat) : null;
    const agCol = (g) => (g.st === 'run' ? 'var(--acc)' : g.st === 'wait' ? 'var(--warn)' : g.st === 'error' ? 'var(--err)' : 'var(--mu)');
    const agTxt = { run: 'arbeitet', wait: 'wartet', error: 'Fehler', idle: 'bereit' };
    const agMk = (g) => {
      const lastMs = g.last ? now - new Date(g.last).getTime() : 0;
      const stale = g.st === 'run' && lastMs > 10 * 60 * 1000;
      const orch = g.n === 'Orchestrator';
      return {
        name: g.n, stateLabel: agTxt[g.st], stateStyle: 'font-size:12px;color:' + agCol(g),
        dotStyle: 'flex:0 0 auto;width:8px;height:8px;background:' + agCol(g) + ';border-radius:' + (g.st === 'error' ? '2px' : '50%') + ';' + (g.st === 'run' ? 'animation:gdp 1.2s infinite ease-in-out;' : ''),
        task: g.task, cmd: g.cmd || '', cmdMark: g.cmd ? (g.st === 'run' ? '$' : '…') : '',
        times: g.since ? (g.st === 'run' ? 'läuft seit ' + ago(g.since) + (g.last ? ', letzter Eintrag vor ' + ago(g.last) : '') + (stale ? ', bitte prüfen' : '') : 'letzter Eintrag um ' + hhmm(g.since)) : '',
        timeStyle: 'margin-top:6px;font-size:12px;color:' + (stale ? 'var(--warn)' : 'var(--mu)'),
        cardStyle: 'box-sizing:border-box;padding:10px 14px;border-radius:12px;background:var(--bg);border:1px solid ' + (orch ? 'var(--acc)' : stale ? 'var(--warn)' : 'var(--bd)') + ';' + (orch ? 'grid-column:1/-1;' : '')
      };
    };
    const agList = X ? X.ag : [];
    const agAct = agList.filter((g) => g.st !== 'idle');
    const agCount = (k) => agAct.filter((g) => g.st === k).length;
    const agSummary = [agCount('run') ? agCount('run') + ' arbeiten' : '', agCount('wait') ? agCount('wait') + ' warten' : '', agCount('error') ? agCount('error') + ' mit Fehler' : ''].filter(Boolean).join(', ') || 'alle bereit';
    const pkRows = X ? X.pk.map((p) => { const k = X.pst(p); return { id: p.id, ziel: p.ziel || '', dep: (p.abhaengig_von || []).join(', ') || 'keine', tries: 'Versuche: ' + (p.versuche ?? 0), tok: 'nicht erfasst', by: k === 'run' ? 'Agent: Umsetzer ' + p.id : (p.letzter_fehler && k !== 'done' ? 'Fehler: ' + p.letzter_fehler : ''), badge: PST[k].l, mark: PST[k].m, badgeStyle: badgeSt(PST[k].c), done: k === 'done' }; }) : [];
    const pkDone = pkRows.filter((r) => r.done).length;
    const pkShown = pkRows.length <= 6 ? pkRows : pkRows.filter((r) => !r.done).concat(s.pkAll ? pkRows.filter((r) => r.done) : []);
    const LOGL = { init: ['START', 'var(--mu)'], import: ['PLAN', 'var(--mu)'], start: ['LÄUFT', 'var(--acc)'], check: ['PRÜFUNG', 'var(--mu)'], merge: ['ERLEDIGT', 'var(--ok)'], fail: ['FEHLER', 'var(--err)'], eskalation: ['ESKALIERT', 'var(--warn)'], abschluss: ['ABSCHLUSS', 'var(--ok)'] };
    const logRows = X ? X.log.slice().reverse().map((e) => { const b = e.befehl || e.ereignis || ''; const L = LOGL[b] || [b.toUpperCase(), 'var(--mu)']; const fail = b === 'check' && /FAIL/i.test(e.ergebnis || ''); return { id: hhmm(e.zeit) + (e.paket ? ' ' + e.paket : ''), logLabel: fail ? 'FEHLER' : L[0], logStyle: 'color:' + (fail ? 'var(--err)' : L[1]), logText: e.ergebnis || e.text || '' }; }) : [];
    const pList = selP ? selP.list.slice().sort((a, b) => tt(b) - tt(a)) : [];
    const maxT = Math.max(1, ...pList.map(tt));
    const pIn = pList.reduce((x, c) => x + (c.tok_in || 0), 0); const pOut = pList.reduce((x, c) => x + (c.tok_out || 0), 0);
    const aufList = pList.filter((c) => aufByChat[c.id]);
    const aufOpen = aufList.filter((c) => { const x = model(c); return x.done < x.total; }).length;
    const chatSub = (c) => { const x = model(c); return x ? 'Auftrag ' + (x.st.slug || x.st.auftrag) + ', ' + x.done + ' von ' + x.total + ' Paketen' : 'Gespräch ohne Auftrag'; };
    const dsBtn = (on, ind) => 'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:7px 10px 7px ' + (ind ? '26px' : '10px') + ';border:0;border-radius:8px;cursor:pointer;text-align:left;font-size:' + (ind ? '13px' : '13.5px') + ';font-weight:' + (ind ? 400 : 500) + ';color:' + (on || !ind ? 'var(--tx)' : 'var(--mu)') + ';background:' + (on ? 'var(--pan2)' : 'transparent') + ';';
    const agg = (list) => { const k = PRI.find((x) => list.some((c) => c.status === x)); return k || null; };
    const dsItems = pool.filter((p) => !q || hit(p.name) || p.list.some((c) => hit(c.title))).map((p) => {
      const withA = p.list.filter((c) => aufByChat[c.id] && (hit(p.name) || hit(c.title)));
      const without = p.list.filter((c) => !aufByChat[c.id]);
      const on = !selChat && !!selP && selP.id === p.id;
      return {
        name: p.name, on, style: dsBtn(on, false), dotStyle: dot(agg(withA)), dotTitle: dotT(agg(withA)),
        hidDot: dot(agg(without)), hidDotTitle: dotT(agg(without)),
        pick: set({ dashProj: p.id, dashChat: null }),
        chats: withA.filter((c) => !c.lauf && !c.verlauf).map((c) => ({ title: c.title, on: !!selChat && selChat.id === c.id, style: dsBtn(!!selChat && selChat.id === c.id, true), dotStyle: dot(c.status), dotTitle: dotT(c.status), pick: set({ dashChat: c.id, dashProj: p.id }) })),
        hasHidden: without.length > 0, hidden: '+ ' + without.length + ' ohne Auftrag'
      };
    });
    const homeOf = (c) => (c.project_id ? (d.projects.find((p) => p.id === c.project_id) || {}).name : 'Lose Chats');
    return {
      dNone: !selChat && !selP, dProjView: !!selP, dChatView: !!selChat, dsItems,
      noHits: !!q && (s.tab === 'dash' ? dsItems.length === 0 : false),
      dHasProj: !!selChat,
      dTitle: selChat ? selChat.title : (selP ? selP.name : 'Nichts ausgewählt'),
      dCrumb: selChat ? homeOf(selChat) : 'Projektübersicht' + (selP ? standText(selP) : ''),
      toProject: set({ dashChat: null, dashProj: selChat ? (selChat.project_id || 'loose') : s.dashProj }),
      openChat: () => { if (selChat) { this.select(selChat.id); } },
      dKpis: [
        { label: 'Chats', value: String(pList.length), sub: pList.filter((c) => c.status === 'run').length + ' laufen gerade' },
        { label: 'Aufträge', value: String(aufList.length), sub: aufList.length ? aufOpen + ' noch offen' : 'kein Chat mit Auftrag' },
        { label: 'Tokens gesamt', value: fmt(pIn + pOut), sub: 'alle Chats, nur Hauptsitzungen' },
        { label: 'Laufzeit gesamt', value: fdur(pList.reduce((x, c) => x + (c.run_ms || 0), 0)), sub: 'Arbeitszeit aller Chats, nicht die Projektdauer' }
      ],
      dPTotal: fmt(pIn + pOut), dPIn: fmt(pIn), dPOut: fmt(pOut),
      dRows: pList.slice(0, s.tokAll ? 999 : 5).map((c) => ({
        title: c.title, sub: chatSub(c), dotStyle: dot(c.status), dotTitle: dotT(c.status),
        total: fmt(tt(c)), dur: fdur(c.run_ms), bar: 'display:block;height:100%;background:var(--acc);width:' + Math.round(tt(c) / maxT * 100) + '%',
        pick: set({ dashChat: c.id })
      })),
      dMore: pList.length > 5, dMoreLabel: s.tokAll ? 'Weniger anzeigen' : 'Alle ' + pList.length + ' Chats anzeigen',
      dNoAufCards: aufList.length === 0,
      dAufCards: aufList.map((c) => {
        const x = model(c);
        const run = x.ag.filter((g) => g.st === 'run' && g.n !== 'Orchestrator');
        const wt = x.ag.find((g) => g.st === 'wait' || g.st === 'error');
        const open = x.pk.filter((p) => x.pst(p) !== 'done');
        const note = open.length > 4 ? '+ ' + (open.length - 4) + ' weitere Pakete in den Chatdetails' : (open.length === 0 ? 'Alle Pakete erledigt' : '');
        return {
          chat: c.title, name: x.st.slug || x.st.auftrag || 'Auftrag', branch: x.st.integrations_branch || '', progress: x.done + ' von ' + x.total + ' Paketen erledigt', bar: barOf(x), pick: set({ dashChat: c.id }),
          activeLine: run.length ? 'Aktiv: ' + run.map((g) => g.n).join(', ') : (wt ? wt.n + (wt.st === 'error' ? ': ' : ' wartet: ') + wt.task : 'Kein Agent aktiv'),
          pk: open.slice(0, 4).map((p) => { const k = x.pst(p); return { id: p.id, ziel: p.ziel, badge: PST[k].l, mark: PST[k].m, badgeStyle: badgeSt(PST[k].c) }; }),
          hasNote: !!note, pkNote: note
        };
      }),
      dcTotal: fmt(selChat ? tt(selChat) : 0), dcIn: fmt(selChat ? selChat.tok_in || 0 : 0), dcOut: fmt(selChat ? selChat.tok_out || 0 : 0),
      dcStatus: selChat && ST[selChat.status] ? ST[selChat.status].t : 'Bereit',
      dcDur: fdur(selChat ? selChat.run_ms : 0),
      dcHasAuf: !!X, dcNoAuf: !!selChat && !X,
      dcNoAufText: 'Für diesen Chat gibt es keine Arbeitspakete. Der Tokenverbrauch oben gilt für den ganzen Chat.',
      aufName: X ? (X.st.slug || X.st.auftrag) : '', aufBranch: X ? X.st.integrations_branch || '' : '', aufRev: X ? String(X.st.revisionen ?? 0) : '',
      aufRuns: X ? (X.st.umsetzer_laeufe ?? 0) + ', davon ' + (X.st.laeufe_seit_fortschritt ?? 0) + ' ohne Fortschritt' : '',
      aufProgress: X ? X.done + ' von ' + X.total + ' Paketen erledigt' : '', aufBar: X ? barOf(X) : '',
      agSummary,
      dActive: agAct.map(agMk).slice(0, s.agAll ? 999 : 7),
      dAgMore: agAct.length > 7, dAgMoreLabel: s.agAll ? 'Weniger Agenten anzeigen' : (agAct.length - 7) + ' weitere aktive Agenten anzeigen',
      dHasIdle: agList.some((g) => g.st === 'idle'),
      dIdle: agList.filter((g) => g.st === 'idle').map((g) => ({ name: g.n, note: g.note || g.idleNote || 'bereit' })),
      dPakete: pkShown,
      dPkMore: pkRows.length > 6 && pkDone > 0, dPkMoreLabel: s.pkAll ? 'Erledigte Pakete ausblenden' : pkDone + ' erledigte Pakete anzeigen',
      dLog: logRows.slice(0, s.logAll ? 999 : 5),
      dLogMore: logRows.length > 5, dLogMoreLabel: s.logAll ? 'Weniger anzeigen' : 'Alle ' + logRows.length + ' Einträge anzeigen'
    };
  }

  realVals() { return werteVon(this); }

  renderVals() {
    return { ...super.renderVals(), ...this.realVals() };
  }
}

export function useWorkspace() {
  const ref = useRef(null);
  const [, bump] = useState(0);
  if (!ref.current) ref.current = new Workspace({ theme: 'dark' });
  useEffect(() => {
    const w = ref.current;
    w._l = () => bump((n) => n + 1);
    const stop = w.start();
    w.wqStart();
    return () => { w._l = null; stop(); };
  }, []);
  return ref.current.renderVals();
}
