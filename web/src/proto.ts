// @ts-nocheck
/* Logik des Entwurfs (Main.dc.html), unverändert übernommen. Dient als Grundlage, die echten Daten werden schrittweise angeschlossen. */
import { useEffect, useRef, useState, createElement } from 'react'; import { LaufZaehler } from './LaufZaehler'; import { groessenPatch, schmalBei } from './workspaceKlein';

export class Proto {
  state: any = {};
  props: any = {};
  _l: (() => void) | null = null;
  setState(o: any) {
    const patch = typeof o === 'function' ? o(this.state) : o;
    this.state = { ...this.state, ...patch };
    this._l && this._l();
  }
}

export class Component extends Proto {
  constructor(props) {
    super(props);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => { const st = this.state; if (st) this.setState(groessenPatch(window.innerWidth, st, (x: any) => this.maxAct(x))); });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('mousedown', (e) => {
        const st = this.state;
        if (!st || (!st.menu && !st.pmenu && !st.modelOpen && !st.modeOpen && !st.extOpen)) return;
        if (e.target && e.target.closest && e.target.closest('[role=menu],[role=listbox],[aria-haspopup],.more')) return;
        this.setState({ menu: null, pmenu: null, modelOpen: false, modeOpen: false, extOpen: false });
      }, true);
      document.addEventListener('keydown', (e) => {
        const st = this.state;
        if (e.key === 'Escape' && st && st.docOpen) { this.schliesseLeser(); return; }
        if (e.key === 'Escape' && st && (st.menu || st.pmenu || st.modelOpen || st.modeOpen || st.extOpen || st.koordKopfOpen || st.automodusOpen)) this.setState({ menu: null, pmenu: null, modelOpen: false, modeOpen: false, extOpen: false, koordKopfOpen: false, automodusOpen: false, koordSchnitt: null });
      });
      // Verweise (Dateipfade und «Nr. N») öffnen den Leser als eigenen Seitenbereich
      window.addEventListener('webui-verweis', (e: any) => {
        const d = (e && e.detail) || {};
        this.oeffneLeser(d.art === 'doc' ? 'doc' : 'karte', String(d.wert || ''), String(d.projekt || ''));
      });
    }
    this.state = {
      tab: 'chat', chat: 'c1', open: { p1: true, p2: false, p3: false },
      menu: null, archiveOpen: false, thinkingOn: (() => { try { return localStorage.getItem('gw.thinkingOn') !== '0'; } catch { return true; } })(), bundleOn: true,
      thinkOpen: false, toolOpen: false, perm: 'open', editing: false,
      copied: false, retried: false, rec: false, modal: false,
      useRecipe: true, dashProj: 'p1',
      projModal: false, projStep: 'form', projMode: 'new', projName: '',
      gitInit: true, setupAgents: true, projRecipe: true,
      projDone: false, looseNew: false,
      actOpen: false, actFilter: 'alle', actSel: null,
      vw: typeof window === 'undefined' ? 1200 : window.innerWidth,
      sbOpen: typeof window === 'undefined' ? true : window.innerWidth >= 900, sbW: 320, actW: 460, actFull: false, leftHidden: false, drag: null,
      docOpen: false, docW: 400, docSide: 'right', docArt: 'doc', docZiel: '', docProjekt: null, docSbBack: false,
      rightTab: 'act', brUrl: 'http://localhost:5173', brCtl: 'goose',
      ghStep: 'idle', model: 'm1', modelOpen: false,
      st: { c1: 'approval', c2: 'done', c3: 'error', c4: 'run', c5: 'idle', c6: 'idle', c7: 'done', c8: 'idle', c9: 'idle' },
      gone: {}, goneP: {}, confirm: null, confirmText: '', pmenu: null,
      delFolder: false, folderGone: {}, purged: {}, moved: {}, extra: [], porder: ['p1', 'p2', 'p3', 'p4'], mv: null, archP: {}, seedGone: false, arTab: 'arch', ncProj: 'p1', lc: false, lcCustom: false, lcRecipe: false, lcFolder: '',
      dnd: null, over: null, toast: null, corder: [], mvc: null, dashChat: null, tokAll: false, agAll: false, pkAll: false, logAll: false, q: '', ack: {},
      // Einstellungen des Koordinators im Chatkopf: offen oder zu, und ob der Schnitt schon scharf gestellt ist
      koordKopfOpen: false, koordSchnitt: null
    };
  }
  chatBarVals(s, set) {
    const fmt = (n) => n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + ' k' : String(n);
    const defs = [
      { id: 'm1', name: 'Großes Modell (Beispiel)', desc: 'Für Planung und schwierige Aufgaben' },
      { id: 'm2', name: 'Schnelles Modell (Beispiel)', desc: 'Für kurze Fragen und einfache Änderungen' },
      { id: 'm3', name: 'Code Modell (Beispiel)', desc: 'Für den Umsetzer' }
    ];
    const models = defs.map((m) => ({
      name: m.name, desc: m.desc, on: s.model === m.id,
      pick: set({ model: m.id, modelOpen: false }),
      style: 'display:block;width:100%;text-align:left;padding:7px 10px;border:0;border-radius:7px;cursor:pointer;color:var(--tx);background:' + (s.model === m.id ? 'var(--bg)' : 'transparent') + ';'
    }));
    const k = s.st[s.chat] || 'idle';
    const proj = {
      p1: [['Dashboard Reiter einbetten', 182400, 24100], ['git status prüfen', 8200, 1300], ['ACP Spike Auswertung', 96500, 12800]],
      p2: [['Transkript Parser', 41000, 6200]],
      p3: [['Wortstatus Datenmodell', 12300, 2100]]
    }[s.dashProj] || [];
    const sum = proj.reduce((a, r) => a + r[1] + r[2], 0) || 1;
    return {
      models, modelName: (defs.find((m) => m.id === s.model) || defs[0]).name,
      modelOpen: s.modelOpen, toggleModel: set({ modelOpen: !s.modelOpen, menu: null, pmenu: null }),
      ctxLabel: '41,2 k / 128 k', ctxBar: 'display:block;height:100%;width:32%;background:var(--acc)',
      stWork: k === 'run', stWait: k === 'approval', stErr: k === 'error', stDone: k === 'done', stIdle: k === 'idle',
      stopWork: set({ st: { ...s.st, [s.chat]: 'idle' } }),
      doSend: set({ st: { ...s.st, [s.chat]: 'run' }, ack: { ...s.ack, [s.chat]: false } }),
      retryRun: set({ st: { ...s.st, [s.chat]: 'run' }, ack: { ...s.ack, [s.chat]: false } }),
      tokTotal: fmt(proj.reduce((a, r) => a + r[1] + r[2], 0)),
      tokIn: fmt(proj.reduce((a, r) => a + r[1], 0)),
      tokOut: fmt(proj.reduce((a, r) => a + r[2], 0)),
      tokRows: proj.map((r) => ({
        name: r[0], total: fmt(r[1] + r[2]), in: fmt(r[1]), out: fmt(r[2]),
        bar: 'display:block;height:100%;background:var(--acc);width:' + Math.round((r[1] + r[2]) / sum * 100) + '%'
      }))
    };
  }
  // Seitenverteilung: welche Werkzeuge links oder rechts stehen, und wie viel Platz der Chat behält
  railSideMap() { try { return JSON.parse(localStorage.getItem('railSide') || '{}'); } catch { return {}; } }
  sideOf(t) { const k = t === 'browser' ? 'br' : t; const m = this.state.railSide || this.railSideMap(); return m[k] === 'left' ? 'left' : 'right'; }
  leftRailPresent(st) { return !st.leftHidden; }
  maxAct(st) { const vw = typeof window === 'undefined' ? 1200 : window.innerWidth; return vw - 58 - (this.leftRailPresent(st) ? 58 : 0) - (st.sbOpen ? st.sbW + 9 : 0) - 9 - 460; }
  effAct(st) { return Math.max(300, Math.min(st.actW, Math.max(300, this.maxAct(st)))); }
  // Der Leser für Dokumente (Markdown) und Vorhabenkarten sitzt auf der Seite gegenüber dem offenen Reiter,
  // damit man Quelle und Dokument zugleich sieht. Er hat eine eigene Breite und einen eigenen Ziehgriff.
  maxDoc(st) {
    const vw = typeof window === 'undefined' ? 1200 : window.innerWidth;
    const fremd = st.actOpen ? this.effAct(st) + 9 : 0;
    return vw - 58 - (this.leftRailPresent(st) ? 58 : 0) - (st.sbOpen ? st.sbW + 9 : 0) - fremd - 9 - 300;
  }
  effDoc(st) { return Math.round(Math.max(260, Math.min(st.docW || 400, Math.max(260, this.maxDoc(st))))); }
  oeffneLeser(art, ziel, projekt) {
    const st = this.state;
    const seiteJetzt = st.actOpen ? this.sideOf(st.rightTab) : null;
    const patch: any = { docOpen: true, docArt: art, docZiel: ziel, docProjekt: projekt || null };
    // Nur beim Öffnen die Seite bestimmen: ein zweiter Verweis ersetzt das Dokument in derselben Fläche
    if (!st.docOpen) patch.docSide = seiteJetzt === 'right' ? 'left' : 'right';
    if (patch.docSide === 'left' && st.sbOpen) { patch.sbOpen = false; patch.docSbBack = true; }
    this.setState(patch);
  }
  schliesseLeser() {
    const st = this.state;
    const patch: any = { docOpen: false };
    if (st.docSbBack) { patch.sbOpen = true; patch.docSbBack = false; }
    this.setState(patch);
  }
  layoutVals(s, set) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const begin = (k, lo, hi, dir) => (e) => {
      e.preventDefault();
      const x0 = e.clientX, w0 = this.state[k];
      const move = (ev) => this.setState({ [k]: clamp(w0 + dir * (ev.clientX - x0), lo, hi) });
      const up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        this.setState({ drag: null, zugW: undefined });
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      // Alte Breite merken: während des Ziehens bleibt der Inhalt in dieser Breite stehen
      this.setState({ drag: k, zugW: k === 'sbW' ? w0 : undefined });
    };
    const keys = (k, lo, hi, dir) => (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const d = (e.key === 'ArrowRight' ? 1 : -1) * dir * 16;
      this.setState({ [k]: clamp(this.state[k] + d, lo, hi) });
    };
    const on = (t) => s.actOpen && s.rightTab === t;
    const rail = (t) => () => {
      const st = this.state; const open = !on(t); const patch: any = { actOpen: open, rightTab: t };
      // Ein Reiter auf derselben Seite übernimmt die Fläche: zwei Fenster auf einer Seite gibt es nicht
      if (st.docOpen && st.docSide === this.sideOf(t)) patch.docOpen = false;
      if (open && st.sbOpen && (this.maxAct(st) < 380 || this.sideOf(t) === 'left')) patch.sbOpen = false;
      if (open && st.rightTab !== t) patch.actFull = false;
      // Die Artefakt-Leinwand braucht die ganze Breite: rechts bleibt nur ein schmaler Streifen für den Chat.
      if (t === 'ak') patch.actFull = open;
      this.setState(patch);
    };
    const side = this.sideOf(s.rightTab); const full = !!(s.actOpen && (s.actFull || this.maxAct(s) < 300)); const leftRail = this.leftRailPresent(s);
    const schmal = schmalBei(s.vw);
    const mx = this.maxAct(s); const effW = this.effAct(s);
    const fullW = (typeof window === 'undefined' ? 1200 : window.innerWidth) - 58 - (leftRail ? 58 : 0) - (s.sbOpen ? s.sbW + 9 : 0) - 9 - 52;
    const beginAct = (e) => {
      e.preventDefault();
      const dir = side === 'left' ? 1 : -1; const x0 = e.clientX; const w0 = this.state.actFull ? fullW : this.effAct(this.state);
      let haft: number | null = null; // Stufe, an der der Trenner gerade klebt
      const move = (ev) => {
        const st = this.state; const m = this.maxAct(st); const raw = w0 + dir * (ev.clientX - x0);
        const stufen = [360, 480, 640].filter((x) => x < m - 30).concat([Math.max(300, m)]); // letzte Stufe: so breit, wie der Chat es erlaubt
        if (raw > m + 60 && st.sbOpen && !st.actFull) { this.setState({ sbOpen: false }); return; } // erst Platz schaffen: Projektleiste einklappen
        if (raw > m + 140) { if (!st.actFull) this.setState({ actFull: true }); return; } // Vollbild erst nach deutlichem Weiterziehen
        let w = clamp(raw, 300, Math.max(300, m));
        if (haft !== null && Math.abs(raw - haft) < 80) w = haft; else haft = null;
        if (haft === null) { const sn = stufen.find((x) => Math.abs(raw - x) < 50); if (sn !== undefined) { haft = sn; w = sn; } }
        this.setState({ actW: w, actFull: false });
      };
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); this.setState({ drag: null, zugW: undefined }); };
      window.addEventListener('mousemove', move); window.addEventListener('mouseup', up); this.setState({ drag: 'actW', zugW: w0 });
    };
    const cycleAct = () => {
      const st = this.state; if (st.actFull) { this.setState({ actFull: false, actW: 460 }); return; }
      const cur = this.effAct(st); const next = [360, 480, 640].find((x) => x > cur + 10 && x <= this.maxAct(st));
      if (next) this.setState({ actW: next }); else this.setState({ actFull: true });
    };
    // Leser: eigener Ziehgriff auf der Seite gegenüber dem offenen Reiter
    const dSeite = this.state.docSide === 'left' ? 'left' : 'right';
    const beginDoc = (e) => {
      e.preventDefault();
      const dir = dSeite === 'left' ? 1 : -1; const x0 = e.clientX; const w0 = this.effDoc(this.state);
      const move = (ev) => this.setState({ docW: clamp(w0 + dir * (ev.clientX - x0), 260, Math.max(260, this.maxDoc(this.state))) });
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); this.setState({ drag: null, zugW: undefined }); };
      window.addEventListener('mousemove', move); window.addEventListener('mouseup', up); this.setState({ drag: 'docW', zugW: w0 });
    };
    const cycleDoc = () => {
      const st = this.state; const m = this.maxDoc(st); const cur = this.effDoc(st);
      const next = [360, 480, 640].find((x) => x > cur + 10 && x <= m);
      this.setState({ docW: next || Math.max(260, m) });
    };
    const toggleSb = () => {
      const st = this.state;
      if (st.sbOpen) { this.setState({ sbOpen: false }); return; }
      const patch: any = { sbOpen: true };
      if (st.actOpen && this.sideOf(st.rightTab) === 'left') patch.actOpen = false; // links nur ein Fenster zugleich
      else if (st.actOpen && st.actFull) patch.actFull = false;
      else if (st.actOpen && this.maxAct({ ...st, sbOpen: true }) < 300) patch.actOpen = false;
      this.setState(patch);
    };
    // Zwei Stufen: erst nur das offene linke Fenster zu, dann die ganze Leiste weg, dann alles wieder da
    const cycleLeft = () => {
      const st = this.state; const linksAuf = st.actOpen && this.sideOf(st.rightTab) === 'left';
      if (st.leftHidden) this.setState({ leftHidden: false, sbOpen: true, actOpen: linksAuf ? false : st.actOpen });
      else if (st.sbOpen || linksAuf) this.setState({ sbOpen: false, actOpen: linksAuf ? false : st.actOpen });
      else this.setState({ leftHidden: true });
    };
    const linksOffen = !!(s.sbOpen || (s.actOpen && side === 'left'));
    const rs = (t, force?) => 'position:relative;width:44px;height:44px;border-radius:11px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;background:transparent;' + ((force === undefined ? on(t) : force) ? 'border:1px solid var(--acc);color:var(--acc);' : 'border:1px solid transparent;color:var(--mu);');
    const ln = (k) => 'width:1px;height:100%;background:' + (s.drag === k ? 'var(--acc)' : 'var(--bd)') + ';';
    return {
      tabGit: s.rightTab === 'git', railGit: rail('git'), railGitOn: on('git'), railGitStyle: rs('git'),
      ghIdle: s.ghStep === 'idle', ghConfirm: s.ghStep === 'confirm', ghDone: s.ghStep === 'done',
      ghAsk: set({ ghStep: 'confirm' }), ghCancel: set({ ghStep: 'idle' }), ghGo: set({ ghStep: 'done' }),
      ghFiles: [{ flag: 'M', name: 'server.py' }, { flag: 'M', name: 'plan_parser.py' }, { flag: 'A', name: 'static/dashboard.js' }],
      ...this.chatBarVals(s, set),
      tabAct: s.rightTab === 'act', tabBrowser: s.rightTab === 'browser', tabFiles: s.rightTab === 'files', tabPlan: s.rightTab === 'plan', railPlan: rail('plan'), railPlanOn: on('plan'), railPlanStyle: rs('plan'), tabLauf: s.rightTab === 'lauf', railLauf: rail('lauf'), railLaufOn: on('lauf'), railLaufStyle: rs('lauf'), laufZaehler: createElement(LaufZaehler, { onOpen: set({ actOpen: true, rightTab: 'lauf' }) }),
      railAct: rail('act'), railBr: rail('browser'), railFiles: rail('files'),
      railActOn: on('act'), railBrOn: on('browser'), railFilesOn: on('files'), tabArtefakt: s.rightTab === 'ak', railArtefakt: rail('ak'), railArtefaktOn: on('ak'), railArtefaktStyle: rs('ak'),
      railActStyle: rs('act'), railBrStyle: rs('browser'), railFilesStyle: rs('files'), tabNetz: s.rightTab === 'netz', railNetz: rail('netz'), railNetzOn: on('netz'), railNetzStyle: rs('netz'),
      brUrl: s.brUrl, setBrUrl: (e) => this.setState({ brUrl: e.target.value }),
      brGoose: s.brCtl === 'goose',
      ctlLabel: s.brCtl === 'goose' ? 'Goose steuert den Browser' : 'Du steuerst den Browser',
      ctlBtn: s.brCtl === 'goose' ? 'Übernehmen' : 'An Goose zurückgeben',
      toggleCtl: set({ brCtl: s.brCtl === 'goose' ? 'user' : 'goose' }),
      ctlStyle: 'flex:0 0 auto;white-space:nowrap;padding:5px 11px;border-radius:8px;cursor:pointer;font-size:12.5px;background:transparent;border:1px solid var(--bd);color:var(--tx);',
      files: ['plan/', '  state.json', '  agentlog.jsonl', '.goose-agents/', '  rolle-orchestrator.yaml', '  rolle-umsetzer.yaml', 'PLAN.md', 'server.py'].map((n) => ({ name: n.trim(), style: 'padding:3px 6px;border-radius:6px;color:' + (n.endsWith('/') ? 'var(--tx)' : 'var(--mu)') + ';padding-left:' + (6 + (n.length - n.trimStart().length) * 6) + 'px' })),
      sbOpen: s.sbOpen, toggleSb, cycleLeft, leftHidden: !!s.leftHidden, linksOffen,
      leftLabel: s.leftHidden ? 'Linke Leiste wieder einblenden' : linksOffen ? 'Linkes Fenster schließen (nochmal klicken blendet die ganze Leiste aus)' : 'Linke Leiste ausblenden', sbW: s.sbW, actW: s.actW,
      sbBtnStyle: 'width:34px;height:34px;border-radius:9px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;background:transparent;' + (linksOffen ? 'border:1px solid var(--acc);color:var(--acc);' : 'border:1px solid var(--bd);color:var(--mu);'),
      schmal,
      sbStyle: schmal
        ? 'order:1;position:fixed;left:58px;top:0;bottom:0;z-index:40;width:min(86vw,340px);box-sizing:border-box;background:var(--pan);padding:14px 12px;display:flex;flex-direction:column;gap:14px;overflow-x:hidden;overflow-y:auto;min-height:0;box-shadow:0 18px 50px rgba(0,0,0,.5)'
        : 'order:1;flex:0 0 ' + s.sbW + 'px;width:' + s.sbW + 'px;min-width:0;box-sizing:border-box;background:var(--pan);padding:14px 12px;display:flex;flex-direction:column;gap:14px;overflow-x:hidden;overflow-y:auto;align-self:stretch;min-height:0;' +
          '--sbF:' + ((s.drag === 'sbW' && s.zugW ? s.zugW : s.sbW) - 24) + 'px;',
      actStyle: 'order:' + (side === 'left' ? 3 : 7) + ';' + (s.drag === 'actW' && s.zugW ? '--zugW:' + s.zugW + 'px;' : '') + (full ? 'flex:1 1 0;width:auto;' : 'flex:0 0 ' + effW + 'px;width:' + effW + 'px;') + 'min-width:0;box-sizing:border-box;background:var(--pan);display:flex;flex-direction:column;overflow-x:hidden;overflow-y:auto;min-height:0',
      sbDown: begin('sbW', 300, 520, 1), sbKey: keys('sbW', 300, 520, 1), sbLn: ln('sbW'), sbZieht: s.drag === 'sbW',
      actDown: beginAct, actKey: (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); const d = (e.key === 'ArrowRight' ? 1 : -1) * (side === 'left' ? 1 : -1) * -1 * 16; this.setState({ actW: clamp(this.effAct(this.state) - d, 240, Math.max(240, this.maxAct(this.state))), actFull: false }); }, actLn: ln('actW'),
      actRzStyle: 'order:' + (side === 'left' ? 4 : 6) + ';position:relative;', actCycle: cycleAct, actFullOn: full,
      actCycleText: full ? (side === 'left' ? '‹' : '›') : (side === 'left' ? '›' : '‹'),      actCycleLabel: full ? 'Zurück zur normalen Breite' : 'Breiter ziehen, zuletzt Vollbild',
      actBreite: effW, actZieht: s.drag === 'actW', actVoll: full,
      // Leser als Reiter: eigene Breite, eigene Seite, Schließen stellt den Zustand von vorher wieder her
      docOpen: !!s.docOpen, docSeite: dSeite, docBreite: this.effDoc(s),
      docStyle: 'order:' + (dSeite === 'left' ? 3 : 7) + ';' + (s.drag === 'docW' && s.zugW ? '--zugW:' + s.zugW + 'px;' : '') + 'flex:0 0 ' + this.effDoc(s) + 'px;width:' + this.effDoc(s) + 'px;min-width:0;box-sizing:border-box;background:var(--pan);display:flex;flex-direction:column;overflow:hidden;min-height:0',
      docRzStyle: 'order:' + (dSeite === 'left' ? 4 : 6) + ';position:relative;',
      docDown: beginDoc, docCycle: cycleDoc, docZieht: s.drag === 'docW', docLn: ln('docW'),
      docKey: (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); const d = (e.key === 'ArrowRight' ? 1 : -1) * (dSeite === 'left' ? -1 : 1) * 16; this.setState({ docW: clamp(this.effDoc(this.state) + d, 260, Math.max(260, this.maxDoc(this.state))) }); },
      docClose: () => this.schliesseLeser(),
      docArt: s.docArt, docZiel: String(s.docZiel || ''), docProjekt: s.docProjekt,
      docTitel: s.docArt === 'karte' ? 'Nr. ' + String(s.docZiel || '').replace(/^Nr\.\s*/i, '') : String(s.docZiel || ''),
      docHinweisSeite: dSeite === 'left' ? 'links' : 'rechts',
      docCycleLabel: 'Breite des Lesers ändern',
      mainFull: full ? 'flex:0 0 52px;width:52px;min-width:0;overflow:hidden;' : '', chatRestore: () => this.setState(this.maxAct(this.state) < 300 ? { actFull: false, actOpen: false } : { actFull: false }),
      leftRailShow: leftRail || !!s.railDrag, projBtnStyle: rs('x', !!s.sbOpen)
    };
  }
  activityVals(s, set) {
    const P = 'C:\\Users\\dschu\\Downloads\\Cowork\\Code Projekte\\Gooes erweiterung\\STATUS.json';
    const shell = 'type "' + P + '"';
    const edit = 'Edit after: "agents": [ { "level": 0, "name": "Orchestrator", "task": "Fehleranalyse und…';
    const base = [
      { n: 1, kind: 'Shell', title: shell, out: 'Die Ausgabe des Befehls erscheint hier.', text: 'Jetzt prüfe ich die aktuelle STATUS.json, um sicherzugehen, dass sie korrekt ist:' },
      { n: 2, kind: 'Edit', title: edit, out: 'Der Diff der Änderung erscheint hier.', text: 'Perfect! Now I need to update the STATUS.json to reflect the current status of all packages and agents. Let me update it:' },
      { n: 3, kind: 'Shell', title: shell, out: 'Die Ausgabe des Befehls erscheint hier.', text: 'Now let me verify the final STATUS.json:' },
      { n: 4, kind: 'Edit', title: edit, out: 'Der Diff der Änderung erscheint hier.', text: 'Now let me also add the new agents (Prüfer, Eskalation) to the STATUS.json to match the new role structure:' }
    ];
    const f = s.actFilter;
    const acts = base.filter((a) => f === 'alle' || a.kind === f).map((a) => {
      const sel = s.actSel === a.n;
      return {
        n: a.n, kind: a.kind, time: '0:58', title: a.title, out: a.out, open: sel,
        toggle: set({ actSel: sel ? null : a.n }),
        boxStyle: 'border-radius:10px;' + (sel ? 'background:var(--pan2);border:1px solid var(--acc);' : 'border:1px solid transparent;')
      };
    });
    const narr = base.map((a) => ({
      text: a.text, chip: 'Schritt ' + a.n + ' · ' + a.kind,
      pick: set({ actOpen: true, rightTab: 'act', actSel: a.n, actFilter: 'alle' }),
      chipStyle: 'flex:0 0 auto;padding:2px 9px;border-radius:999px;background:transparent;cursor:pointer;font-family:\'JetBrains Mono\',monospace;font-size:11.5px;' + (s.actSel === a.n && s.actOpen ? 'border:1px solid var(--acc);color:var(--acc);' : 'border:1px solid var(--bd);color:var(--mu);')
    }));
    const chip = (id, label) => ({
      label, on: f === id, pick: set({ actFilter: id }),
      style: 'padding:4px 12px;border-radius:999px;cursor:pointer;font-size:12.5px;background:transparent;' + (f === id ? 'border:1px solid var(--acc);color:var(--acc);' : 'border:1px solid var(--bd);color:var(--mu);')
    });
    return {
      actOpen: s.actOpen, toggleAct: set({ actOpen: !s.actOpen }), closeAct: set({ actOpen: false }),
      actBtnStyle: 'display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:9px;cursor:pointer;font-size:13px;background:var(--pan);' + (s.actOpen ? 'border:1px solid var(--acc);color:var(--acc);' : 'border:1px solid var(--bd);color:var(--tx);'),
      actCount: base.length, actSummary: base.length + ' Schritte, 0:58',
      acts, narr,
      actFilters: [chip('alle', 'Alle'), chip('Shell', 'Shell'), chip('Edit', 'Edit')]
    };
  }
  projectVals(s, set) {
    const isNew = s.projMode === 'new';
    const slug = (s.projName || 'projektname').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'projektname';
    const path = 'C:\\Users\\dschu\\GooseProjekte\\' + slug;
    const done = s.projStep === 'done';
    const texts = [];
    texts.push(isNew ? 'Projektordner anlegen: ' + path : 'Ordner als Projekt verknüpfen, vorhandene Dateien bleiben unverändert');
    if (s.gitInit) texts.push(isNew ? 'git init mit .gitignore und leerem Initial Commit, damit agentctl sofort läuft' : 'git init nur, falls noch kein Repository besteht');
    if (s.setupAgents) texts.push('.goose-agents aus der zentralen Vorlage kopieren, plan/ und PLAN.md in .git/info/exclude eintragen');
    texts.push('Ersten Chat im Projekt anlegen und öffnen, ein Projekt hat immer mindestens einen Chat');
    texts.push('Projekt, Standardrezept (' + (s.projRecipe ? 'orchestrator.yaml' : 'keines') + ') und Status active in der App Datenbank speichern');
    const markBase = 'flex:0 0 auto;width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;margin-top:1px;';
    const projSteps = texts.map((t, i) => ({
      text: t,
      mark: done ? '✓' : String(i + 1),
      markStyle: markBase + (done ? 'background:var(--ok);color:var(--bg);font-weight:600;' : 'border:1px solid var(--bd);color:var(--mu);')
    }));
    const seg = (on) => 'flex:1 1 0;padding:7px 12px;border:0;border-radius:8px;cursor:pointer;font-size:13px;font-weight:500;' + (on ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');
    return {
      projModal: s.projModal,
      openProj: set({ projModal: true, projStep: 'form' }),
      closeProj: set({ projModal: false, projStep: 'form' }),
      projForm: !done, projDoneView: done,
      projTitle: done ? 'Projekt angelegt' : 'Neues Projekt',
      stepsHeading: done ? 'Erledigt' : 'Beim Anlegen passiert',
      projModeNew: isNew, projModeOpen: !isNew,
      modeNewStyle: seg(isNew), modeOpenStyle: seg(!isNew),
      setModeNew: set({ projMode: 'new' }), setModeOpen: set({ projMode: 'open' }),
      projName: s.projName, projPath: path,
      setProjName: (e) => this.setState({ projName: e.target.value }),
      gitInit: s.gitInit, toggleGit: set({ gitInit: !s.gitInit }),
      gitLabel: isNew ? 'Git Repository initialisieren (lokal)' : 'Git initialisieren, falls noch kein Repository besteht',
      setupAgents: s.setupAgents, toggleAgents: set({ setupAgents: !s.setupAgents }),
      projRecipe: s.projRecipe, toggleProjRecipe: set({ projRecipe: !s.projRecipe }),
      projSteps,
      createProj: set({ projStep: 'done' }),
      finishProj: set({ projModal: false, projStep: 'form', projDone: true, open: { ...s.open, p4: true }, tab: 'chat', chat: 'c9', menu: null, goneP: { ...s.goneP, p4: false }, gone: { ...s.gone, c9: false }, st: { ...s.st, c9: 'idle' } })
    };
  }
  renderVals() {
    const s = this.state;
    const set = (o) => () => this.setState(o);
    const dark = (this.props.theme ?? 'dark') === 'dark';
    const themeVars = dark
      ? '--bg:#0e1116;--pan:#151922;--pan2:#1d2330;--bd:#2a3140;--tx:#e8eaf0;--mu:#a3abbb;--acc:#2dd4bf;--onacc:#04201c;--warn:#f2b84b;--err:#ff8a80;--ok:#5fd39a;color-scheme:dark;scrollbar-color:var(--bd) transparent'
      : '--bg:#f4f5f8;--pan:#ffffff;--pan2:#eef0f5;--bd:#dde1ea;--tx:#161a22;--mu:#555e70;--acc:#0b7a6a;--onacc:#ffffff;--warn:#8a5a00;--err:#b3261e;--ok:#1a7f4b;color-scheme:light;scrollbar-color:var(--bd) transparent';

    const stMap = {
      run: { c: 'var(--acc)', t: 'Läuft', pulse: true },
      approval: { c: 'var(--warn)', t: 'Wartet auf Freigabe' },
      error: { c: 'var(--err)', t: 'Fehler', sq: true },
      done: { c: 'var(--ok)', t: 'Fertig' }
    };
    const dot = (k) => {
      const m = stMap[k];
      if (!m) return 'display:none';
      return 'flex:0 0 auto;width:8px;height:8px;background:' + m.c + ';border-radius:' + (m.sq ? '2px' : '50%') + ';' + (m.pulse ? 'animation:gdp 1.2s infinite ease-in-out;' : '');
    };
    const dotT = (k) => (stMap[k] ? stMap[k].t : '');
    const baseHome = { c1: 'p1', c2: 'p1', c3: 'p1', c4: 'p2', c5: 'p3', c6: 'loose', c7: 'loose', c8: 'loose', c9: 'p4' };
    const extraHome = {};
    s.extra.forEach((x) => { extraHome[x.id] = x.home; });
    const chatProj = { ...baseHome, ...extraHome, ...s.moved };
    const agg = (ids) => ['error', 'approval', 'run', 'done'].find((k) => ids.some((id) => s.st[id] === k));
    // Seitenleiste zeigt Hinweise: run und approval sind Zustände, error und done sind Ereignisse, die als gesehen markiert werden können
    const eff = (id) => { const k = s.st[id]; return (s.ack && s.ack[id] && (k === 'error' || k === 'done')) ? null : k; };
    const PRI = ['approval', 'error', 'run', 'done'];
    const LBL = { approval: 'wartet auf Freigabe', error: 'Fehler', run: 'läuft', done: 'fertig' };
    const aggVals = (ids, hide) => {
      const cnt = {};
      ids.forEach((id) => { const k = eff(id); if (k && stMap[k]) cnt[k] = (cnt[k] || 0) + 1; });
      const top = PRI.find((k) => cnt[k]);
      const n = top ? cnt[top] : 0;
      const dis = ids.filter((id) => (s.st[id] === 'error' || s.st[id] === 'done') && !(s.ack && s.ack[id]));
      return {
        dotStyle: (hide || !top) ? 'display:none' : dot(top),
        dotTitle: PRI.filter((k) => cnt[k]).map((k) => cnt[k] + ' ' + LBL[k]).join(', '),
        cnt: String(n), hasCnt: !hide && n > 1,
        canAckAll: dis.length > 0,
        ackAll: () => { const a = { ...s.ack }; dis.forEach((id) => { a[id] = true; }); this.setState({ ack: a, pmenu: null }); }
      };
    };
    const chatDefs = {
      c1: { t: 'Dashboard Reiter einbetten', p: 'Gooes erweiterung', recipe: true },
      c2: { t: 'git status prüfen', p: 'Gooes erweiterung', recipe: false },
      c3: { t: 'ACP Spike Auswertung', p: 'Gooes erweiterung', recipe: false },
      c4: { t: 'Transkript Parser', p: 'Sprachlern App', recipe: true },
      c5: { t: 'Wortstatus Datenmodell', p: 'Blubber App', recipe: false },
      c6: { t: 'Windows Pfad Frage', p: 'Lose Chats', recipe: false },
      c7: { t: 'PowerShell Autostart', p: 'Lose Chats', recipe: false },
      c8: { t: 'Neuer Chat', p: 'Lose Chats', recipe: false },
      c9: { t: 'Neuer Chat', p: s.projName.trim() || 'Neues Projekt', recipe: s.projRecipe }
    };
    const rowBase = 'display:flex;align-items:center;gap:8px;flex:1 1 0;min-width:0;box-sizing:border-box;padding:7px 34px 7px 10px;border:0;border-radius:8px;text-align:left;font-size:13.5px;cursor:pointer;';
    const rowStyle = (on) => rowBase + (on ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');
    const mk = (id, inProject, where) => {
      const d = chatDefs[id];
      const mkey = where + ':' + id;
      const active = s.tab === 'chat' && s.chat === id;
      const ek = eff(id);
      const dis = ek === 'error' || ek === 'done';
      return {
        id, title: d.t, style: rowStyle(active),
        dotStyle: dot(ek) + (dis ? ';padding:0;box-sizing:content-box;border:4px solid transparent;background-clip:padding-box;margin:-4px;cursor:pointer' : ''),
        dotTitle: dotT(ek) + (dis ? '. Klick blendet den Hinweis aus.' : ''),
        canAck: dis,
        ackDot: (e) => { if (e && e.stopPropagation) e.stopPropagation(); this.setState({ ack: { ...s.ack, [id]: true }, menu: null }); },
        noRecipe: inProject && !d.recipe,
        pick: set({ tab: 'chat', chat: id, menu: null, pmenu: null, ack: (s.st[id] === 'done' || s.st[id] === 'error') ? { ...s.ack, [id]: true } : s.ack }),
        menu: set({ menu: s.menu === mkey ? null : mkey, pmenu: null, modelOpen: false }),
        menuOpen: s.menu === mkey,
        closeMenu: set({ menu: null }),
        mv: set({ menu: null, mv: id }),
        rowStyle: 'position:relative;display:flex;align-items:center;border-radius:8px;' + (s.dnd && s.dnd.id === id ? 'opacity:.4;' : '') + (s.over === 'r:' + id ? 'background:var(--pan2);' : ''),
        dragStart: dragStart('chat', id), dragEnd,
        dragOver: over('r:' + id, () => this._dnd && this._dnd.kind === 'chat'), dragLeave: leave,
        drop: dropRow(id),
        del: () => {
          const pid = chatProj[id];
          const pr = pid && projDefs.find((p) => p.id === pid);
          if (!pr) { this.setState({ menu: null, confirmText: '', delFolder: false, confirm: { kind: 'chat', id, pid: null } }); return; }
          this.setState({ menu: null, confirmText: '', delFolder: false, confirm: { kind: pr.ids.length <= 1 ? 'lastchat' : 'chat', id, pid } });
        }
      };
    };
    const projDefs0 = [
      { id: 'p1', name: 'Gooes erweiterung', running: true, ids: ['c1', 'c2', 'c3'] },
      { id: 'p2', name: 'Sprachlern App', running: false, ids: ['c4'] },
      { id: 'p3', name: 'Blubber App', running: false, ids: ['c5'] }
    ];
    if (s.projDone) projDefs0.push({ id: 'p4', name: s.projName.trim() || 'Neues Projekt', running: false, ids: ['c9'] });
    const allIds = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9'].concat(s.extra.map((x) => x.id));
    const exists = (id) => !s.gone[id] && id !== 'c8' && (id !== 'c9' || s.projDone);
    const oidx = (id) => { const k = s.corder.indexOf(id); return k < 0 ? 1e6 : k; };
    const byOrder = (a, b) => oidx(a) - oidx(b);
    const projDefs = projDefs0
      .filter((p) => !s.goneP[p.id] && !s.archP[p.id])
      .sort((a, b) => s.porder.indexOf(a.id) - s.porder.indexOf(b.id))
      .map((p) => ({ ...p, ids: allIds.filter((id) => chatProj[id] === p.id && exists(id)).sort(byOrder) }));
    const slugOf = (n) => (n || 'projektname').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'projektname';
    const looseDefault = 'C:\\Users\\dschu\\GooseProjekte\\_lose';
    const folderOf = (pid) => {
      if (pid === 'p1') return 'C:\\Users\\dschu\\Downloads\\Cowork\\Code Projekte\\Gooes erweiterung';
      const pr = projDefs0.find((p) => p.id === pid);
      return 'C:\\Users\\dschu\\GooseProjekte\\' + slugOf(pr ? pr.name : '');
    };
    s.extra.forEach((x) => { chatDefs[x.id] = { t: x.t, p: '', recipe: x.recipe }; });
    const pnameOf = (pid) => (projDefs0.find((p) => p.id === pid) || {}).name || 'Lose Chats';
    Object.keys(chatDefs).forEach((id) => {
      const h = chatProj[id];
      chatDefs[id] = { ...chatDefs[id], p: h === 'loose' ? 'Lose Chats' : (h ? pnameOf(h) : chatDefs[id].p), recipe: s.moved[id] ? false : chatDefs[id].recipe };
    });
    const visible = (id) => exists(id) && (chatProj[id] === 'loose' || projDefs.some((p) => p.id === chatProj[id]));
    const movePr = (id, d) => () => {
      const vis = projDefs.map((p) => p.id);
      const nb = vis[vis.indexOf(id) + d];
      if (!nb) return;
      const o = s.porder.slice();
      const i = o.indexOf(id), j = o.indexOf(nb);
      o[i] = nb; o[j] = id;
      this.setState({ porder: o, pmenu: null });
    };
    const archiveP = (pid) => () => {
      const ap = { ...s.archP, [pid]: true };
      const ok = (id) => exists(id) && !(chatProj[id] !== 'loose' && (ap[chatProj[id]] || s.goneP[chatProj[id]]));
      const o = { archP: ap, pmenu: null };
      if (!ok(s.chat)) o.chat = allIds.find(ok) || 'c6';
      if (s.dashProj === pid) o.dashProj = ['p1', 'p2', 'p3'].find((id) => id !== pid && !ap[id] && !s.goneP[id]) || 'p1';
      this.setState(o);
    };
    const toast = (t) => {
      this.setState({ toast: t });
      clearTimeout(this._tt);
      this._tt = setTimeout(() => this.setState({ toast: null }), 4000);
    };
    const dragStart = (kind, id) => (e) => {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', id); } catch (x) { /* ignorieren */ }
      this._dnd = { kind, id };
      setTimeout(() => this.setState({ dnd: { kind, id } }), 0);
    };
    const dragEnd = () => { this._dnd = null; this.setState({ dnd: null, over: null }); };
    const over = (key, accept) => (e) => {
      if (!accept()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (this.state.over !== key) this.setState({ over: key });
    };
    const leave = (e) => {
      if (e.currentTarget && e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
      if (this.state.over) this.setState({ over: null });
    };
    const dropChat = (target) => (e) => {
      e.preventDefault();
      const d = this._dnd;
      this._dnd = null;
      const base = { dnd: null, over: null };
      if (!d || d.kind !== 'chat' || chatProj[d.id] === target) { this.setState(base); return; }
      this.setState(base);
      requestMove(d.id, target);
    };
    const doMove = (id, target) => {
      const hadRecipe = !!chatDefs[id].recipe;
      const title = chatDefs[id].t;
      this.setState({ moved: { ...this.state.moved, [id]: target }, mvc: null, mv: null, open: target === 'loose' ? this.state.open : { ...this.state.open, [target]: true }, corder: this.state.corder.filter((x) => x !== id) });
      toast('„' + title + '“ nach „' + (target === 'loose' ? 'Lose Chats' : pnameOf(target)) + '“ verschoben' + (hadRecipe ? ', das Rezept entfällt.' : '.'));
    };
    const requestMove = (id, target) => {
      const from = chatProj[id];
      if (from === target) return;
      const fromP = projDefs.find((p) => p.id === from);
      const title = chatDefs[id].t;
      const stt = s.st[id];
      if (fromP && fromP.ids.length <= 1) {
        toast('„' + title + '“ ist der letzte Chat in „' + fromP.name + '“ und bleibt dort. Ein Projekt braucht mindestens einen Chat.');
        return;
      }
      if (stt === 'run' || stt === 'approval') {
        toast('„' + title + '“ arbeitet gerade oder wartet auf eine Freigabe. Verschieben geht erst danach.');
        return;
      }
      const rec = !!chatDefs[id].recipe;
      if (rec && fromP && fromP.running) {
        toast('„' + title + '“ trägt den laufenden Auftrag von „' + fromP.name + '“ und bleibt dort, bis der Auftrag abgeschlossen ist.');
        return;
      }
      if (rec) { this.setState({ mvc: { id, target }, mv: null, over: null }); return; }
      doMove(id, target);
    };
    const dropRow = (rowId) => (e) => {
      const d = this._dnd;
      if (d && d.kind === 'chat' && d.id !== rowId && chatProj[d.id] === chatProj[rowId]) {
        e.preventDefault();
        this._dnd = null;
        const home = chatProj[rowId];
        const list = home === 'loose' ? allIds.filter((id) => chatProj[id] === 'loose' && exists(id)).sort(byOrder) : (projDefs.find((p) => p.id === home) || { ids: [] }).ids;
        const after = list.indexOf(d.id) < list.indexOf(rowId);
        const arr = list.filter((id) => id !== d.id);
        arr.splice(arr.indexOf(rowId) + (after ? 1 : 0), 0, d.id);
        this.setState({ dnd: null, over: null, corder: arr.concat(this.state.corder.filter((id) => arr.indexOf(id) < 0)) });
        return;
      }
      dropChat(chatProj[rowId])(e);
    };
    const dropProj = (targetId) => (e) => {
      e.preventDefault();
      const d = this._dnd;
      this._dnd = null;
      const base = { dnd: null, over: null };
      if (!d || d.kind !== 'project' || d.id === targetId) { this.setState(base); return; }
      const ids = projDefs.map((p) => p.id);
      const after = ids.indexOf(d.id) < ids.indexOf(targetId);
      const vis = ids.filter((id) => id !== d.id);
      vis.splice(vis.indexOf(targetId) + (after ? 1 : 0), 0, d.id);
      this.setState({ ...base, porder: vis.concat(this.state.porder.filter((id) => vis.indexOf(id) < 0)) });
    };
    const q = (s.q || '').trim().toLowerCase();
    const hit = (t) => !q || String(t).toLowerCase().indexOf(q) >= 0;
    const projects = projDefs.filter((p) => !q || hit(p.name) || p.ids.some((id) => hit(chatDefs[id].t))).map((p) => ({
      name: p.name, running: p.running, expanded: !!q || !!s.open[p.id],
      menuOpen: s.pmenu === p.id, menu: set({ pmenu: s.pmenu === p.id ? null : p.id, menu: null, modelOpen: false }), closePm: set({ pmenu: null }),
      delProj: set({ pmenu: null, confirmText: '', delFolder: false, confirm: { kind: 'proj', id: p.id } }),
      canUp: projDefs[0].id !== p.id, canDown: projDefs[projDefs.length - 1].id !== p.id,
      up: movePr(p.id, -1), down: movePr(p.id, 1), archive: archiveP(p.id),
      rowStyle: 'position:relative;display:flex;align-items:center;border-radius:8px;' + (s.dnd && s.dnd.kind === 'project' && s.dnd.id === p.id ? 'opacity:.4;' : '') + (s.over === 'p:' + p.id ? (s.dnd && s.dnd.kind === 'chat' ? 'outline:1px dashed var(--acc);outline-offset:-1px;background:var(--pan2);' : 'box-shadow:0 2px 0 var(--acc);') : ''),
      dragStart: dragStart('project', p.id), dragEnd,
      dragOver: over('p:' + p.id, () => !!this._dnd), dragLeave: leave,
      drop: (e) => (this._dnd && this._dnd.kind === 'chat' ? dropChat(p.id)(e) : dropProj(p.id)(e)),
      ...aggVals(p.ids, !!(q || s.open[p.id])),
      chevStyle: 'flex:0 0 auto;transition:transform .12s;' + ((q || s.open[p.id]) ? 'transform:rotate(90deg)' : ''),
      toggle: set({ open: { ...s.open, [p.id]: !s.open[p.id] } }),
      mainStyle: 'display:flex;align-items:center;gap:8px;flex:1 1 0;min-width:0;padding:7px 10px;border:0;border-radius:8px;color:var(--tx);cursor:pointer;text-align:left;font-size:13.5px;font-weight:500;background:transparent;',
      chats: p.ids.filter((id) => hit(p.name) || hit(chatDefs[id].t)).map((id) => mk(id, true, 'proj'))
    }));

    const cd = chatDefs[s.chat];
    const cur = {
      title: cd.t, project: cd.p,
      hasRecipe: cd.p !== 'Lose Chats' && cd.recipe,
      noRecipe: cd.p !== 'Lose Chats' && !cd.recipe,
      isDemo: s.chat === 'c1',
      isNew: (s.chat === 'c8' || s.chat === 'c9' || s.chat[0] === 'x') && chatProj[s.chat] === 'loose',
      isNewProj: (s.chat === 'c8' || s.chat === 'c9' || s.chat[0] === 'x') && chatProj[s.chat] !== 'loose',
      notDemo: s.chat !== 'c1' && s.chat !== 'c8' && s.chat !== 'c9' && s.chat[0] !== 'x'
    };

    const sw = (on) => 'position:relative;width:36px;height:20px;padding:0;border:0;border-radius:10px;cursor:pointer;background:' + (on ? 'var(--acc)' : 'var(--bd)') + ';';
    const knob = (on) => 'position:absolute;top:2px;width:16px;height:16px;border-radius:50%;background:' + (on ? 'var(--onacc)' : 'var(--mu)') + ';left:' + (on ? '18px' : '2px') + ';transition:left .12s';

    const tabBase = 'padding:7px 14px;border:0;border-radius:8px;cursor:pointer;font-size:13.5px;font-weight:500;';
    const tabOn = 'background:var(--acc);color:var(--onacc);';
    const tabOff = 'background:transparent;color:var(--mu);';

    const steps = [
      { cmd: 'agentctl next', out: 'STARTEN P04' },
      { cmd: 'agentctl start P04', out: 'Worktree angelegt, Branch agent/P04' },
      { cmd: 'agentctl check P04', out: 'Abnahme: Exit Code 0' },
      { cmd: 'agentctl merge P04', out: 'Merge in agent/dashboard-ui-update, Integrationsabnahme bestanden' }
    ];
    const pakete = [
      { id: 'P01', ziel: 'Analyse der aktuellen Dashboard Struktur', dep: 'keine' },
      { id: 'P02', ziel: 'UI an Agentenrollen anpassen', dep: 'P01' },
      { id: 'P03', ziel: 'server.py auf alle Projekte erweitern', dep: 'P01' },
      { id: 'P04', ziel: 'STATUS.json aller Projektordner einbinden', dep: 'P02, P03' }
    ];
    const roles = [
      { name: 'Planer', state: 'bereit · rolle-planer' },
      { name: 'Umsetzer', state: 'bereit · rolle-umsetzer' },
      { name: 'Prüfer', state: 'nicht benötigt' },
      { name: 'Eskalation', state: 'keine offene Eskalation' }
    ];
    const dashDefs = [
      { id: 'p1', name: 'Gooes erweiterung' },
      { id: 'p2', name: 'Sprachlern App' },
      { id: 'p3', name: 'Blubber App' }
    ];
    const chipBase = 'padding:5px 12px;border-radius:999px;cursor:pointer;font-size:13px;';
    const dashProjects = dashDefs.filter((d) => !s.goneP[d.id] && !s.archP[d.id]).map((d) => ({
      name: d.name, on: s.dashProj === d.id,
      style: chipBase + (s.dashProj === d.id ? 'border:1px solid var(--acc);background:transparent;color:var(--acc);' : 'border:1px solid var(--bd);background:transparent;color:var(--mu);'),
      pick: set({ dashProj: d.id })
    }));

    const order = allIds;
    const cf = s.confirm;
    let dlg = { confirmOpen: false, cfNeedsName: false, cfHasWarn: false, cfFolderOpt: false };
    if (cf) {
      const isProj = cf.kind === 'proj';
      const pid = isProj ? cf.id : cf.pid;
      const pr = projDefs0.find((p) => p.id === pid);
      const pname = pr ? pr.name : '';
      const live = pr ? allIds.filter((id) => chatProj[id] === pr.id && exists(id)) : [];
      const title = isProj ? '' : chatDefs[cf.id].t;
      const needsName = isProj || (cf.kind === 'lastchat' && s.delFolder);
      const nameOk = !needsName || s.confirmText.trim() === pname;
      const warn = [
        isProj && pr && pr.running ? 'In diesem Projekt läuft gerade ein Auftrag. Er wird abgebrochen.' : '',
        s.delFolder && cf.kind !== 'chat' ? 'Der Ordner mit allen Dateien wird dauerhaft gelöscht und lässt sich nicht wiederherstellen.' : ''
      ].filter(Boolean).join(' ');
      const apply = () => {
        const g = { ...s.gone }, gp = { ...s.goneP }, fg = { ...s.folderGone };
        if (isProj) { live.forEach((id) => { g[id] = true; }); gp[pid] = true; if (s.delFolder) fg[pid] = true; }
        else { g[cf.id] = true; if (cf.kind === 'lastchat') { gp[pid] = true; if (s.delFolder) fg[pid] = true; } }
        const ok = (id) => !g[id] && id !== 'c8' && (id !== 'c9' || s.projDone) && !(chatProj[id] && chatProj[id] !== 'loose' && (gp[chatProj[id]] || s.archP[chatProj[id]]));
        const o = { gone: g, goneP: gp, folderGone: fg, delFolder: false, confirm: null, confirmText: '', menu: null, pmenu: null };
        if (!ok(s.chat)) { o.chat = order.find(ok) || 'c6'; o.tab = 'chat'; }
        if (gp[s.dashProj]) { o.dashProj = ['p1', 'p2', 'p3'].find((id) => !gp[id]) || 'p1'; }
        this.setState(o);
      };
      dlg = {
        confirmOpen: true,
        cfTitle: isProj ? 'Projekt löschen?' : cf.kind === 'lastchat' ? 'Letzter Chat im Projekt' : 'Chat löschen?',
        cfBody: isProj
          ? '„' + pname + '“ wird mit allen ' + live.length + (live.length === 1 ? ' Chat' : ' Chats') + ' gelöscht und liegt danach 30 Tage unter Archiv, Zuletzt gelöscht.' + (s.delFolder ? '' : ' Der Ordner auf der Festplatte bleibt unberührt.')
          : cf.kind === 'lastchat'
            ? '„' + title + '“ ist der letzte Chat in „' + pname + '“. Ein Projekt braucht mindestens einen Chat, deshalb wird das Projekt mit gelöscht und liegt 30 Tage unter Archiv, Zuletzt gelöscht.' + (s.delFolder ? '' : ' Der Ordner auf der Festplatte bleibt unberührt.')
            : '„' + title + '“ wird gelöscht und liegt 30 Tage unter Archiv, Zuletzt gelöscht.',
        cfWarn: warn, cfHasWarn: !!warn,
        cfFolderOpt: cf.kind !== 'chat', cfFolderPath: folderOf(pid),
        cfNeedsName: needsName, cfNameHint: 'Zur Bestätigung den Projektnamen eingeben: ' + pname,
        cfText: s.confirmText, setCfText: (e) => this.setState({ confirmText: e.target.value }),
        cfBtn: isProj ? 'Projekt löschen' : cf.kind === 'lastchat' ? 'Chat und Projekt löschen' : 'Chat löschen',
        cfBlocked: !nameOk,
        cfBtnStyle: 'padding:8px 14px;border:0;border-radius:9px;font-size:13px;font-weight:500;' + (nameOk ? 'background:var(--err);color:var(--bg);cursor:pointer;' : 'background:var(--pan2);color:var(--mu);cursor:not-allowed;'),
        cfCancel: set({ confirm: null, confirmText: '', delFolder: false }),
        cfRun: () => { if (nameOk) apply(); }
      };
    }
    const ncP = projDefs.find((p) => p.id === s.ncProj) || projDefs[0] || { id: 'p1', name: '', running: false };
    const ncLocked = !!ncP.running;
    const blocked = s.useRecipe && ncLocked;
    const tgt = 'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:9px 12px;border:1px solid var(--bd);border-radius:10px;background:transparent;color:var(--tx);cursor:pointer;text-align:left;font-size:13.5px;';
    let mvVals = { mvOpen: false, mvBlocked: false, mvHasTargets: false };
    if (s.mv) {
      const id = s.mv;
      const from = chatProj[id];
      const fromP = projDefs.find((p) => p.id === from);
      const last = !!fromP && fromP.ids.length <= 1;
      const list = projDefs.filter((p) => p.id !== from).map((p) => ({ name: p.name, sub: 'Projekt', style: tgt, pick: () => { this.setState({ mv: null }); requestMove(id, p.id); } }));
      if (from !== 'loose') list.push({ name: 'Lose Chats', sub: 'ohne Projekt', style: tgt, pick: () => { this.setState({ mv: null }); requestMove(id, 'loose'); } });
      mvVals = {
        mvOpen: true, mvChat: chatDefs[id].t, mvBlocked: last, mvHasTargets: !last,
        mvBlockText: 'Das ist der letzte Chat in „' + (fromP ? fromP.name : '') + '“. Ein Projekt braucht mindestens einen Chat, deshalb kann er nicht verschoben werden.',
        mvTargets: last ? [] : list, mvCancel: set({ mv: null })
      };
    }
    const lcRecipeOk = s.lcCustom && !!s.lcFolder;
    const lcReady = !s.lcCustom || !!s.lcFolder;
    const lcVals = {
      lcOpen: s.lc, lcDefault: !s.lcCustom, lcCustomOn: s.lcCustom,
      setLcDefault: set({ lcCustom: false, lcRecipe: false }), setLcCustom: set({ lcCustom: true }),
      pickFolder: set({ lcFolder: 'C:\\Users\\dschu\\Downloads\\Cowork\\Code Projekte\\Neuer Ordner (Beispiel)', lcCustom: true }),
      lcFolderShown: s.lcFolder || 'Noch kein Ordner gewählt', lcFolderLocal: looseDefault,
      lcRecipe: s.lcRecipe && lcRecipeOk, lcRecipeDisabled: !lcRecipeOk, toggleLcRecipe: set({ lcRecipe: !s.lcRecipe }),
      lcRecipeNote: lcRecipeOk ? 'Der gewählte Ordner wird als repo an das Rezept übergeben. Auch hier läuft pro Ordner nur ein Auftrag.' : 'Ein Rezept braucht einen eigenen Ordner mit Git Repository. Im allgemeinen Ordner gibt es keinen Auftrag.',
      lcStartBlocked: !lcReady,
      lcStartStyle: 'padding:8px 14px;border:0;border-radius:9px;font-size:13px;font-weight:500;' + (lcReady ? 'background:var(--acc);color:var(--onacc);cursor:pointer;' : 'background:var(--pan2);color:var(--mu);cursor:not-allowed;'),
      lcStart: () => {
        if (!lcReady) return;
        const id = 'x' + (s.extra.length + 1);
        this.setState({ extra: [...s.extra, { id, t: 'Neuer Chat', home: 'loose', recipe: s.lcRecipe && lcRecipeOk, folder: s.lcCustom ? s.lcFolder : looseDefault }], lc: false, tab: 'chat', chat: id, corder: [id, ...s.corder] });
      },
      lcCancel: set({ lc: false })
    };
    const pageDefs = {
      archive: ['Archiv', ''],
      recipes: ['Rezepte', 'Rezepte verwalten: Liste, Parameter, Import und Export. Der Orchestrator ist das Standardrezept der Projekte.'],
      werkstatt: ['Werkstatt', 'Die Rezepte, mit denen alle Projekte laufen, als lebende Dateien: Fassungen, Wirkung und Zurückspringen. Dazu der Hüter und der Prüfstand.'],
      mcp: ['Erweiterungen (MCP)', 'MCP Server und Erweiterungen verwalten, auch die Browser Steuerung für den Browser im Seitenbereich.'],
      skills: ['Skills', 'Skills verwalten, die Goose in Chats und Rezepten laden darf.'],
      planner: ['Planer und Vorlagen', 'Die zentrale Vorlage für .goose-agents, die bei neuen Projekten kopiert wird, und weitere Planvorlagen.'],
      settings: ['Einstellungen', 'Basisordner, Rollen und Modelle, Schlüssel und Konten, Git, Sprache.']
    };
    const pg = pageDefs[s.tab];
    const navStyle = (t) => 'display:flex;align-items:center;gap:9px;width:100%;padding:7px 10px;border:0;border-radius:8px;cursor:pointer;text-align:left;font-size:13px;' + (s.tab === t ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');
    const arRows = (s.seedGone ? [] : [{ name: 'Tolino Dashboard', meta: 'Projekt, archiviert am 12.11.2026', restore: set({ seedGone: true }) }])
      .concat(projDefs0.filter((p) => s.archP[p.id] && !s.goneP[p.id]).map((p) => ({ name: p.name, meta: 'Projekt, archiviert', restore: set({ archP: { ...s.archP, [p.id]: false } }) })));
    const purge = (key) => set({ purged: { ...s.purged, [key]: true } }); const delRows = [];
    projDefs0.filter((p) => s.goneP[p.id] && !s.purged[p.id]).forEach((p) => {
      const mine = allIds.filter((id) => chatProj[id] === p.id && id !== 'c8' && (id !== 'c9' || s.projDone));
      const fg = !!s.folderGone[p.id];
      const g2 = { ...s.gone };
      mine.forEach((id) => { g2[id] = false; });
      delRows.push({ name: p.name, meta: 'Projekt mit ' + mine.length + (mine.length === 1 ? ' Chat' : ' Chats') + (fg ? ', Ordner gelöscht' : ''), canRestore: !fg, restore: set({ goneP: { ...s.goneP, [p.id]: false }, gone: g2 }), purge: purge(p.id) });
    });
    allIds.filter((id) => s.gone[id] && !s.purged[id] && id !== 'c8' && !(chatProj[id] !== 'loose' && s.goneP[chatProj[id]])).forEach((id) => {
      delRows.push({ name: chatDefs[id].t, meta: 'Chat in ' + chatDefs[id].p, canRestore: true, restore: set({ gone: { ...s.gone, [id]: false } }), purge: purge(id) });
    });
    const seg = (on) => 'padding:7px 14px;border:0;border-radius:8px;cursor:pointer;font-size:13px;font-weight:500;' + (on ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');
    const TOK = { c1: [176500, 30000], c2: [8200, 1300], c3: [96500, 12800], c4: [41000, 6200], c5: [12300, 2100], c6: [3100, 900], c7: [5400, 1200] };
    const tokOf = (id) => TOK[id] || [0, 0];
    const RUN = { c1: 8040, c2: 420, c3: 3300, c4: 1860, c5: 600, c6: 180, c7: 240 };
    const runOf = (id) => RUN[id] || 0;
    const fdur = (t) => { const h = Math.floor(t / 3600); const m = Math.round((t % 3600) / 60); return h ? h + ' Std ' + m + ' Min' : (m ? m + ' Min' : '0 Min'); };
    const tt = (id) => tokOf(id)[0] + tokOf(id)[1];
    const kfmt = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + ' k' : String(n));
    const PST = { done: { l: 'ERLEDIGT', c: 'var(--ok)', m: '✓' }, error: { l: 'FEHLER', c: 'var(--err)', m: '!' }, wait: { l: 'OFFEN', c: 'var(--mu)', m: '·' }, run: { l: 'LÄUFT', c: 'var(--acc)', m: '…' } };
    const AUF = {
      c1: {
        name: 'dashboard-ui-update', branch: 'agent/dashboard-ui-update', rev: '1', runs: '5, davon 0 ohne Fortschritt',
        ag: [
          { n: 'Orchestrator', st: 'wait', task: 'Alle vier Pakete abgenommen, Merge in den Hauptzweig angefragt', cmd: 'git merge agent/dashboard-ui-update (Freigabe offen)', since: 300, last: 45 },
          { n: 'Planer', st: 'idle', note: 'bereit' }, { n: 'Umsetzer', st: 'idle', note: 'bereit' }, { n: 'Prüfer', st: 'idle', note: 'nicht benötigt' }, { n: 'Eskalation', st: 'idle', note: 'keine offene Eskalation' }
        ],
        pk: [
          ['P01', 'Analyse der aktuellen Dashboard Struktur', 'keine', 'done', [26500, 4700], 0],
          ['P02', 'UI an Agentenrollen anpassen', 'P01', 'done', [49800, 8600], 0],
          ['P03', 'server.py auf alle Projekte erweitern', 'P01', 'done', [54400, 9700], 0],
          ['P04', 'STATUS.json aller Projektordner einbinden', 'P02, P03', 'done', [45800, 7000], 0]
        ]
      },
      c4: {
        name: 'transkript-parser', branch: 'agent/transkript-parser', rev: '0', runs: '3, davon 0 ohne Fortschritt',
        ag: [
          { n: 'Orchestrator', st: 'wait', task: 'Wartet auf T02 und T03, danach startet T04', cmd: 'agentctl wait', since: 192, last: 3 },
          { n: 'Umsetzer 1', st: 'run', pkg: 'T02', task: 'T02 Wortgrenzen bestimmen', cmd: 'Edit transcript/words.py', since: 192, last: 4 },
          { n: 'Umsetzer 2', st: 'run', pkg: 'T03', task: 'T03 Export in die App Datenbank', cmd: 'Shell pytest tests/test_export.py', since: 100, last: 130 },
          { n: 'Prüfer', st: 'idle', note: 'bereit, startet nach Abgabe' }, { n: 'Planer', st: 'idle', note: 'nicht benötigt' }, { n: 'Eskalation', st: 'idle', note: 'keine offene Eskalation' }
        ],
        pk: [
          ['T01', 'Untertitel Format einlesen', 'keine', 'done', [18000, 2600], 1, ''],
          ['T02', 'Wortgrenzen bestimmen', 'T01', 'run', [17200, 2900], 0, 'Umsetzer 1'],
          ['T03', 'Export in die App Datenbank', 'T01', 'run', [5800, 700], 1, 'Umsetzer 2'],
          ['T04', 'Abnahme und Integrationstest', 'T02, T03', 'wait', [0, 0], 0, '']
        ]
      }
    };
    const aufOf = (id) => {
      const a = AUF[id];
      if (!a || !chatDefs[id] || !chatDefs[id].recipe) return null;
      const done = a.pk.filter((p) => p[3] === 'done').length;
      return { a, done, total: a.pk.length };
    };
    const badgeSt = (c) => 'display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border:1px solid ' + c + ';border-radius:999px;font-size:12px;color:' + c + ';';
    const barOf = (x) => 'display:block;height:100%;background:var(--acc);width:' + Math.round(x.done / x.total * 100) + '%';
    const selChat = s.dashChat && visible(s.dashChat) ? s.dashChat : null;
    const looseIds = allIds.filter((id) => chatProj[id] === 'loose' && exists(id)).sort(byOrder);
    const poolP = projDefs.concat(looseIds.length ? [{ id: 'loose', name: 'Lose Chats', ids: looseIds }] : []);
    const selP = selChat ? null : (poolP.find((p) => p.id === s.dashProj) || poolP[0] || null);
    const dAu = selChat ? aufOf(selChat) : null;
    const dHome = selChat ? chatProj[selChat] : null;
    const pIds = selP ? selP.ids.slice().sort((a, b) => tt(b) - tt(a)) : [];
    const maxT = Math.max(1, ...pIds.map(tt));
    const pAll = pIds.reduce((a, id) => [a[0] + tokOf(id)[0], a[1] + tokOf(id)[1]], [0, 0]);
    const aufIds = pIds.filter((id) => aufOf(id));
    const aufOpen = aufIds.filter((id) => aufOf(id).done < aufOf(id).total).length;
    const chatSub = (id) => { const x = aufOf(id); return x ? 'Auftrag ' + x.a.name + ', ' + x.done + ' von ' + x.total + ' Paketen' : (chatDefs[id].recipe ? 'Rezept, noch kein Auftrag' : 'Ohne Rezept'); };
    const dcSt = selChat ? s.st[selChat] : null;
    const mmss = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const agCol = (g) => (g.st === 'run' ? 'var(--acc)' : g.st === 'wait' ? 'var(--warn)' : g.st === 'error' ? 'var(--err)' : 'var(--mu)');
    const agTxt = { run: 'arbeitet', wait: 'wartet', error: 'Fehler', idle: 'bereit' };
    const agMk = (g) => {
      const stale = g.st === 'run' && g.last >= 120;
      const orch = g.n === 'Orchestrator';
      return {
        name: g.n, stateLabel: agTxt[g.st], stateStyle: 'font-size:12px;color:' + agCol(g),
        dotStyle: 'flex:0 0 auto;width:8px;height:8px;background:' + agCol(g) + ';border-radius:' + (g.st === 'error' ? '2px' : '50%') + ';' + (g.st === 'run' ? 'animation:gdp 1.2s infinite ease-in-out;' : ''),
        task: g.task, cmd: g.cmd, cmdMark: g.st === 'run' ? '$' : '…',
        times: g.st === 'run' ? 'läuft seit ' + mmss(g.since) + ', letzte Aktivität vor ' + mmss(g.last) + (stale ? ', bitte prüfen' : '') : 'seit ' + mmss(g.since),
        timeStyle: 'margin-top:6px;font-size:12px;color:' + (stale ? 'var(--warn)' : 'var(--mu)'),
        cardStyle: 'box-sizing:border-box;padding:10px 14px;border-radius:12px;background:var(--bg);border:1px solid ' + (orch ? 'var(--acc)' : stale ? 'var(--warn)' : 'var(--bd)') + ';' + (orch ? 'grid-column:1/-1;' : '')
      };
    };
    const agList = dAu ? dAu.a.ag : [];
    const agAct = agList.filter((g) => g.st !== 'idle');
    const agCount = (k) => agAct.filter((g) => g.st === k).length;
    const agSummary = [agCount('run') ? agCount('run') + ' arbeiten' : '', agCount('wait') ? agCount('wait') + ' warten' : '', agCount('error') ? agCount('error') + ' mit Fehler' : ''].filter(Boolean).join(', ') || 'alle bereit';
    const pkRows = dAu ? dAu.a.pk.map((p) => ({ id: p[0], ziel: p[1], dep: p[2], tries: 'Versuche: ' + p[5], tok: kfmt(p[4][0] + p[4][1]), by: p[6] ? 'Agent: ' + p[6] : '', badge: PST[p[3]].l, mark: PST[p[3]].m, badgeStyle: badgeSt(PST[p[3]].c), done: p[3] === 'done' })) : [];
    const pkDone = pkRows.filter((r) => r.done).length;
    const pkShown = pkRows.length <= 6 ? pkRows : pkRows.filter((r) => !r.done).concat(s.pkAll ? pkRows.filter((r) => r.done) : []);
    const logRows = dAu ? dAu.a.pk.filter((p) => p[3] !== 'wait').slice().reverse().map((p) => ({ id: p[0], logLabel: PST[p[3]].l, logStyle: 'color:' + PST[p[3]].c, logText: p[3] === 'done' ? 'Abnahme bestanden' : p[3] === 'run' ? 'läuft, ' + p[6] : 'Abnahme fehlgeschlagen' })) : [];
    const dsBtn = (on, ind) => 'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:7px 10px 7px ' + (ind ? '26px' : '10px') + ';border:0;border-radius:8px;cursor:pointer;text-align:left;font-size:' + (ind ? '13px' : '13.5px') + ';font-weight:' + (ind ? 400 : 500) + ';color:' + (on || !ind ? 'var(--tx)' : 'var(--mu)') + ';background:' + (on ? 'var(--pan2)' : 'transparent') + ';';
    const pinH = ['c1', 'c6'].filter((id) => visible(id) && hit(chatDefs[id].t));
    const looseH = looseIds.filter((id) => hit(chatDefs[id].t));
    const dsItems = poolP.filter((p) => !q || hit(p.name) || p.ids.some((id) => aufOf(id) && hit(chatDefs[id].t))).map((p) => {
      const kids = p.ids.filter((id) => aufOf(id) && (hit(p.name) || hit(chatDefs[id].t)));
      const hid = p.ids.length - p.ids.filter((id) => aufOf(id)).length;
      const on = !selChat && !!selP && selP.id === p.id;
      return {
        name: p.name, on, style: dsBtn(on, false), dotStyle: dot(agg(p.ids.filter((id) => aufOf(id)))), dotTitle: dotT(agg(p.ids.filter((id) => aufOf(id)))),
        hidDot: dot(agg(p.ids.filter((id) => !aufOf(id)))), hidDotTitle: dotT(agg(p.ids.filter((id) => !aufOf(id)))),
        pick: set({ dashProj: p.id, dashChat: null }),
        chats: kids.map((id) => ({ title: chatDefs[id].t, on: selChat === id, style: dsBtn(selChat === id, true), dotStyle: dot(s.st[id]), dotTitle: dotT(s.st[id]), pick: set({ dashChat: id, dashProj: p.id }) })),
        hasHidden: hid > 0, hidden: '+ ' + hid + ' ohne Rezept'
      };
    });
    const dashVals = {
      dNone: !selChat && !selP, dProjView: !!selP, dChatView: !!selChat,
      wsSb: s.tab !== 'dash', dashSb: s.tab === 'dash', dsItems,
      q: s.q, hasQ: !!s.q, setQ: (e) => this.setState({ q: e.target.value }), clearQ: set({ q: '' }),
      noHits: !!q && (s.tab === 'dash' ? dsItems.length === 0 : projects.length + pinH.length + looseH.length === 0),
      showPinSec: !q || pinH.length > 0, showLooseSec: !q || looseH.length > 0,
      dHasProj: !!selChat,
      dTitle: selChat ? chatDefs[selChat].t : (selP ? selP.name : 'Nichts ausgewählt'),
      dCrumb: selChat ? (dHome === 'loose' ? 'Lose Chats' : pnameOf(dHome)) : 'Projektübersicht',
      toProject: set({ dashChat: null, dashProj: dHome || s.dashProj }),
      openChat: set({ tab: 'chat', chat: selChat }),
      dKpis: [
        { label: 'Chats', value: String(pIds.length), sub: pIds.filter((id) => s.st[id] === 'run').length + ' laufen gerade' },
        { label: 'Aufträge', value: String(aufIds.length), sub: aufIds.length ? aufOpen + ' noch offen' : 'kein Chat mit Auftrag' },
        { label: 'Tokens gesamt', value: kfmt(pAll[0] + pAll[1]), sub: 'alle Chats des Projekts' },
        { label: 'Laufzeit gesamt', value: fdur(pIds.reduce((a, id) => a + runOf(id), 0)), sub: 'Arbeitszeit aller Chats, nicht die Projektdauer' }
      ],
      dPTotal: kfmt(pAll[0] + pAll[1]), dPIn: kfmt(pAll[0]), dPOut: kfmt(pAll[1]),
      dRows: pIds.slice(0, s.tokAll ? 999 : 5).map((id) => ({
        title: chatDefs[id].t, sub: chatSub(id), dotStyle: dot(s.st[id]), dotTitle: dotT(s.st[id]),
        total: kfmt(tt(id)), dur: fdur(runOf(id)), bar: 'display:block;height:100%;background:var(--acc);width:' + Math.round(tt(id) / maxT * 100) + '%',
        pick: set({ dashChat: id })
      })),
      dMore: pIds.length > 5, dMoreLabel: s.tokAll ? 'Weniger anzeigen' : 'Alle ' + pIds.length + ' Chats anzeigen', toggleTokAll: set({ tokAll: !s.tokAll }),
      dNoAufCards: aufIds.length === 0,
      dAufCards: aufIds.map((id) => {
        const x = aufOf(id);
        const run = x.a.ag.filter((g) => g.st === 'run');
        const wt = x.a.ag.find((g) => g.st === 'wait' || g.st === 'error');
        const open = x.a.pk.filter((p) => p[3] !== 'done');
        const note = open.length > 4 ? '+ ' + (open.length - 4) + ' weitere Pakete in den Chatdetails' : (open.length === 0 ? 'Alle Pakete erledigt' : '');
        return {
          chat: chatDefs[id].t, name: x.a.name, branch: x.a.branch, progress: x.done + ' von ' + x.total + ' Paketen erledigt', bar: barOf(x), pick: set({ dashChat: id }),
          activeLine: run.length ? 'Aktiv: ' + run.map((g) => g.n + (g.pkg ? ' an ' + g.pkg : '')).join(', ') : (wt ? wt.n + (wt.st === 'error' ? ' meldet einen Fehler: ' : ' wartet: ') + wt.task : 'Kein Agent aktiv'),
          pk: open.slice(0, 4).map((p) => ({ id: p[0], ziel: p[1], badge: PST[p[3]].l, mark: PST[p[3]].m, badgeStyle: badgeSt(PST[p[3]].c) })),
          hasNote: !!note, pkNote: note
        };
      }),
      dcTotal: kfmt(selChat ? tt(selChat) : 0), dcIn: kfmt(selChat ? tokOf(selChat)[0] : 0), dcOut: kfmt(selChat ? tokOf(selChat)[1] : 0),
      dcStatus: dcSt && stMap[dcSt] ? stMap[dcSt].t : 'Bereit',
      dcDur: fdur(selChat ? runOf(selChat) : 0),
      dcHasAuf: !!dAu, dcNoAuf: !!selChat && !dAu,
      dcNoAufText: selChat && chatDefs[selChat].recipe ? 'Dieser Chat hat ein Rezept, aber noch keinen Auftrag. Sobald der Orchestrator einen Plan anlegt, erscheinen hier die Arbeitspakete.' : 'Dieser Chat läuft ohne Rezept, deshalb gibt es keine Arbeitspakete. Der Tokenverbrauch oben gilt für den ganzen Chat.',
      aufName: dAu ? dAu.a.name : '', aufBranch: dAu ? dAu.a.branch : '', aufRev: dAu ? dAu.a.rev : '', aufRuns: dAu ? dAu.a.runs : '',
      aufProgress: dAu ? dAu.done + ' von ' + dAu.total + ' Paketen erledigt' : '', aufBar: dAu ? barOf(dAu) : '',
      agSummary,
      dActive: agAct.map(agMk).slice(0, s.agAll ? 999 : 7),
      dAgMore: agAct.length > 7, dAgMoreLabel: s.agAll ? 'Weniger Agenten anzeigen' : (agAct.length - 7) + ' weitere aktive Agenten anzeigen', toggleAgAll: set({ agAll: !s.agAll }),
      dHasIdle: agList.some((g) => g.st === 'idle'),
      dIdle: agList.filter((g) => g.st === 'idle').map((g) => ({ name: g.n, note: g.note || 'bereit' })),
      dPakete: pkShown,
      dPkMore: pkRows.length > 6 && pkDone > 0, dPkMoreLabel: s.pkAll ? 'Erledigte Pakete ausblenden' : pkDone + ' erledigte Pakete anzeigen', togglePkAll: set({ pkAll: !s.pkAll }),
      dLog: logRows.slice(0, s.logAll ? 999 : 5),
      dLogMore: logRows.length > 5, dLogMoreLabel: s.logAll ? 'Weniger anzeigen' : 'Alle ' + logRows.length + ' Einträge anzeigen', toggleLogAll: set({ logAll: !s.logAll })
    };
    const curEx = s.extra.find((x) => x.id === s.chat);
    const extraVals = {
      ...mvVals, ...lcVals, ...dashVals,
      ...(s.mvc ? (() => {
        const m = s.mvc;
        const title = chatDefs[m.id].t;
        const fromName = chatProj[m.id] === 'loose' ? 'Lose Chats' : pnameOf(chatProj[m.id]);
        const toName = m.target === 'loose' ? 'Lose Chats' : pnameOf(m.target);
        return {
          mvcOpen: true,
          mvcBody: '„' + title + '“ hat ein Rezept und gehört zum Repo von „' + fromName + '“. Beim Verschieben verliert der Chat sein Rezept. Plan, Branches und Worktrees bleiben im alten Repo, an git selbst ändert sich nichts. Der Chat arbeitet danach im Ordner von „' + toName + '“ und kennt die alten Dateien nur noch aus seinem Verlauf.',
          mvcCancel: set({ mvc: null }), mvcGo: () => doMove(m.id, m.target)
        };
      })() : { mvcOpen: false }),
      toastOpen: !!s.toast, toastText: s.toast || '',
      looseStyle: 'border-radius:10px;' + (s.over === 'loose' ? 'outline:1px dashed var(--acc);outline-offset:2px;background:var(--pan2);' : ''),
      looseOver: over('loose', () => this._dnd && this._dnd.kind === 'chat'), looseLeave: leave, looseDrop: dropChat('loose'),
      delFolder: s.delFolder, toggleDelFolder: set({ delFolder: !s.delFolder }),
      ncTitle: 'Neuer Chat in ' + ncP.name, ncProj: ncP.id, ncLocked,
      ncOptions: projDefs.map((p) => ({ id: p.id, name: p.name, on: p.id === ncP.id })),
      setNcProj: (e) => this.setState({ ncProj: e.target.value }),
      ncFolder: folderOf(ncP.id),
      startNc: blocked ? () => {} : () => {
        const id = 'x' + (s.extra.length + 1);
        this.setState({ extra: [...s.extra, { id, t: 'Neuer Chat', home: ncP.id, recipe: s.useRecipe, folder: folderOf(ncP.id) }], modal: false, tab: 'chat', chat: id, open: { ...s.open, [ncP.id]: true } });
      },
      curPath: chatProj[s.chat] === 'loose' ? ((curEx && curEx.folder) || looseDefault) : folderOf(chatProj[s.chat]),
      isPage: !!pg, isArchive: s.tab === 'archive', isOtherPage: !!pg && s.tab !== 'archive',
      pageTitle: pg ? pg[0] : '', pageDesc: pg ? pg[1] : '',
      pageStyle: 'flex:1 1 0;min-height:0;overflow-y:auto;padding:24px;display:flex;flex-direction:column;gap:16px;width:100%;box-sizing:border-box;' + (s.tab === 'settings' ? '' : 'max-width:980px;'),
      backToChat: set({ tab: 'chat' }),
      goArchive: set({ tab: 'archive' }), goRecipes: set({ tab: 'recipes' }), goWerkstatt: set({ tab: 'werkstatt' }), goMcp: set({ tab: 'mcp' }), goSkills: set({ tab: 'skills' }), goPlanner: set({ tab: 'planner' }), goSettings: set({ tab: 'settings' }),
      navArchive: navStyle('archive'), navRecipes: navStyle('recipes'), navWerkstatt: navStyle('werkstatt'), navMcp: navStyle('mcp'), navSkills: navStyle('skills'), navPlanner: navStyle('planner'), navSettings: navStyle('settings'),
      arTabArch: s.arTab === 'arch', arTabDel: s.arTab === 'del',
      arArchStyle: seg(s.arTab === 'arch'), arDelStyle: seg(s.arTab === 'del'),
      arArchLabel: 'Archiviert (' + arRows.length + ')', arDelLabel: 'Zuletzt gelöscht (' + delRows.length + ')',
      setArArch: set({ arTab: 'arch' }), setArDel: set({ arTab: 'del' }),
      arRows, delRows, arEmpty: arRows.length === 0, delEmpty: delRows.length === 0
    };
    return {
      themeVars,
      isChat: s.tab === 'chat', isDash: s.tab === 'dash',
      showChat: set({ tab: 'chat' }),
      showDash: set({ tab: 'dash', dashChat: (chatProj[s.chat] === 'loose' || aufOf(s.chat)) ? s.chat : null, dashProj: chatProj[s.chat] || s.dashProj }),
      tabChatStyle: tabBase + (s.tab === 'chat' ? tabOn : tabOff),
      tabDashStyle: tabBase + (s.tab === 'dash' ? tabOn : tabOff),
      pinned: [mk('c1', true, 'pin'), mk('c6', false, 'pin')].filter((c) => visible(c.id) && hit(c.title)),
      projects, loose: allIds.filter((id) => chatProj[id] === 'loose' && exists(id)).sort(byOrder).filter((id) => hit(chatDefs[id].t)).map((id) => mk(id, false, 'loose')),
      archiveOpen: s.archiveOpen, toggleArchive: set({ archiveOpen: !s.archiveOpen }),
      cur,
      thinkingOn: s.thinkingOn, toggleThinking: set({ thinkingOn: !s.thinkingOn }),
      bundleOn: s.bundleOn, notBundled: !s.bundleOn, toggleBundle: set({ bundleOn: !s.bundleOn }),
      swThink: sw(s.thinkingOn), knobThink: knob(s.thinkingOn),
      swBundle: sw(s.bundleOn), knobBundle: knob(s.bundleOn),
      thinkOpen: s.thinkOpen, toggleThink: set({ thinkOpen: !s.thinkOpen }),
      toolOpen: s.toolOpen, toggleTool: set({ toolOpen: !s.toolOpen }),
      toolChev: 'flex:0 0 auto;color:var(--mu);transition:transform .12s;' + (s.toolOpen ? 'transform:rotate(90deg)' : ''),
      steps, pakete, roles,
      editing: s.editing, notEditing: !s.editing,
      startEdit: set({ editing: true }), cancelEdit: set({ editing: false }),
      copyLabel: s.copied ? 'Kopiert' : 'Kopieren',
      doCopy: () => { this.setState({ copied: true }); setTimeout(() => this.setState({ copied: false }), 1500); },
      doRetry: set({ retried: true }),
      retryLabel: s.retried ? 'Wird erneut gesendet' : 'Wiederholen',
      permOpen: s.perm === 'open', permDone: s.perm !== 'open',
      permText: s.perm === 'allowed' ? 'Einmal erlaubt' : s.perm === 'allowedAlways' ? 'Immer erlaubt, gilt ab jetzt in allen Chats' : s.perm === 'deniedAlways' ? 'Immer abgelehnt, gilt ab jetzt in allen Chats' : 'Abgelehnt, der Agent wurde informiert',
      allowPermAlways: set({ perm: 'allowedAlways', st: { ...s.st, c1: 'run' }, ack: { ...s.ack, c1: false } }), denyPermAlways: set({ perm: 'deniedAlways', st: { ...s.st, c1: 'idle' } }),
      allowPerm: set({ perm: 'allowed', st: { ...s.st, c1: 'run' }, ack: { ...s.ack, c1: false } }), denyPerm: set({ perm: 'denied', st: { ...s.st, c1: 'idle' } }),
      rec: s.rec, toggleRec: set({ rec: !s.rec }),
      micStyle: 'width:34px;height:34px;border-radius:9px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;' + (s.rec ? 'border:1px solid var(--acc);background:transparent;color:var(--acc);' : 'border:0;background:transparent;color:var(--mu);'),
      dashProjects, dashFull: s.dashProj === 'p1', dashEmpty: s.dashProj !== 'p1',
      modal: s.modal, openModal: set({ modal: true, useRecipe: true, ncProj: projDefs.some((p) => p.id === chatProj[s.chat]) ? chatProj[s.chat] : ((projDefs[0] || {}).id || 'p1') }), closeModal: set({ modal: false }),
      ...this.projectVals(s, set),
      ...this.activityVals(s, set),
      ...dlg,
      ...extraVals,
      ...this.layoutVals(s, set),
      newLoose: set({ lc: true, lcCustom: false, lcRecipe: false, lcFolder: '', menu: null }),
      useRecipe: s.useRecipe, noRecipeInfo: !s.useRecipe,
      toggleRecipe: set({ useRecipe: !s.useRecipe }),
      startBlocked: blocked,
      startStyle: 'padding:8px 14px;border:0;border-radius:9px;font-size:13px;font-weight:500;' + (blocked ? 'background:var(--pan2);color:var(--mu);cursor:not-allowed;' : 'background:var(--acc);color:var(--onacc);cursor:pointer;')
    };
  }
}

export function usePrototype(theme = 'dark') {
  const ref = useRef<any>(null);
  const [, bump] = useState(0);
  if (!ref.current) { ref.current = new Component({ theme }); }
  useEffect(() => { ref.current._l = () => bump((n) => n + 1); return () => { ref.current._l = null; }; }, []);
  return { model: ref.current, vals: ref.current.renderVals() };
}
