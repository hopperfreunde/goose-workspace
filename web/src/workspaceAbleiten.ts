// Zwischenwerte der Werteliste: alles, was aus den echten Daten abgeleitet wird, bevor die Vorlage ihre Werte bekommt.
// Aus workspace.ts ausgelagert (dort steht nur noch der Aufruf), damit die Datei unter ihrer Grenze bleibt.
// Nur verschoben, nichts umgebaut: this. heisst hier v. (die Instanz wird uebergeben).
// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { api, subscribe } from './api';
import { buildTranscript, kleineLogs } from './transcriptModel';
import { Transcript, kindOf } from './Transcript';
import { DiktatLeiste, micLevels } from './Diktat';
import { Dock, FertigBlock, KontextBalken, parseFragen } from './Dock';
import { Dialogs } from './Dialogs';
import { Pages } from './Pages';
import { GitPanel } from './GitPanel';
import { FilesPanel } from './FilesPanel';
import { PreviewPanel } from './PreviewPanel';
import { PlanPanel } from './PlanPanel';
import { LaufPanel } from './LaufPanel';
import { PlanSummary } from './PlanSummary';
import { Slices, DashReiter } from './Slices';
import { pushUndo } from './undo';
import { ortAmKnopf } from './MenueFenster';
import { lesen as uiLesen, merken as uiMerken } from './uiState';
import { ST, PRI, LBL, dot, dotT, standText, fmt, mmss, EMPTY_LIVE, RAIL, railReihenfolge, railSeiten, workVerb, workPulse, MODE, lsDenken, lsDenkenSet, denken, lsRev, lsRevSet, slug, verlaufAnchors } from './workspaceKlein';

export function ableiten(v: any) {
  const d = v.data; const s = v.state;
  // Koordinatoren früh holen: die Projektzeilen weiter unten fragen sie schon ab.
  const koordinatoren = d.koordinatoren || {};
  // Chats im Rahmen des Koordinators verschwinden aus ihren normalen Listen – auch oben schon gefiltert.
  const imRahmen = (chatId) => Object.keys(koordinatoren).some((pid) => {
    const x = koordinatoren[pid] || {};
    return x.chat === chatId || (x.geleitet || []).indexOf(chatId) >= 0;
  });
  const set = (o) => () => v.setState(o);
  const noop = () => {};
  const cur = d.current ? d.chats[d.current] : null;
  const curLive = d.live;
  const chats = Object.values(d.chats).sort((a, b) => a.sort - b.sort);
  const projects = [...d.projects].sort((a, b) => a.sort - b.sort);
  const projOf = (id) => d.projects.find((p) => p.id === id);
  const q = (s.q || '').trim().toLowerCase();
  const hit = (t) => !q || String(t).toLowerCase().indexOf(q) >= 0;
  const rowBase = 'display:flex;align-items:center;gap:8px;flex:1 1 0;min-width:0;box-sizing:border-box;padding:7px 34px 7px 10px;border:0;border-radius:8px;text-align:left;font-size:13.5px;cursor:pointer;';
  const rowStyle = (on) => rowBase + (on ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');

  // Ziehen und Ablegen
  const dragStart = (kind, id) => (e) => {
    v._dnd = { kind, id };
    try { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } catch {}
    setTimeout(() => v.setState({ dnd: { kind, id } }), 0);
  };
  const dragEnd = () => { v._dnd = null; v.setState({ dnd: null, over: null }); };
  const over = (key, ok) => (e) => {
    if (!v._dnd || !ok()) return;
    e.preventDefault(); e.stopPropagation();
    if (v.state.over !== key) v.setState({ over: key });
  };
  const leave = () => { if (v.state.over) v.setState({ over: null }); };
  const finish = () => { v._dnd = null; v.setState({ dnd: null, over: null }); };
  const reorder = (ids, id, beforeId, url) => {
    const list = ids.filter((x) => x !== id);
    const at = beforeId ? list.indexOf(beforeId) : -1;
    list.splice(at < 0 ? list.length : at, 0, id);
    const old = ids.slice();
    api(url, { body: { ids: list } }).then(() => pushUndo('Verschieben in der Seitenleiste', () => api(url, { body: { ids: old } }))).catch((e) => v.notify(e.message));
  };
  const dropOnChat = (target) => (e) => {
    e.preventDefault(); e.stopPropagation();
    const dn = v._dnd; finish();
    if (!dn || dn.kind !== 'chat' || dn.id === target.id) return;
    const moved = d.chats[dn.id];
    if (!moved) return;
    if ((moved.project_id || null) !== (target.project_id || null)) { v.requestMove(dn.id, target.project_id || 'loose'); return; }
    const siblings = chats.filter((x) => (x.project_id || null) === (target.project_id || null)).map((x) => x.id);
    reorder(siblings, dn.id, target.id, '/api/chats/order');
  };
  const dropOnProject = (pid) => (e) => {
    e.preventDefault(); e.stopPropagation();
    const dn = v._dnd; finish();
    if (!dn) return;
    if (dn.kind === 'chat') { v.requestMove(dn.id, pid); return; }
    if (dn.id === pid) return;
    reorder(projects.map((x) => x.id), dn.id, pid, '/api/projects/order');
  };
  // Nur ganz nach oben oder ganz nach unten; dazwischen sortiert man per Ziehen
  const moveProject = (id, dir) => () => {
    const ids = projects.map((x) => x.id); v.setState({ pmenu: null });
    if (ids.indexOf(id) < 0) return;
    const rest = ids.filter((x) => x !== id);
    api('/api/projects/order', { body: { ids: dir < 0 ? [id, ...rest] : [...rest, id] } }).then(() => pushUndo('Verschieben des Projekts', () => api('/api/projects/order', { body: { ids } }))).catch((e) => v.notify(e.message));
  };

  // Stufe als Zahl, damit der Tooltip dasselbe sagt wie das Menü.
  const koordStufe = (mm: string) => mm === 'vorschlagen' ? 0 : mm === 'freigabe' ? 1 : mm === 'durcharbeiten' ? 2 : 3;
  const mk = (c, inProject, where) => {
    const mkey = where + ':' + c.id;
    const active = s.tab === 'chat' && d.current === c.id;
    const dis = c.status === 'error' || c.status === 'done';
    // Vom Koordinator geleitet? Dann lässt sich die Leitung im Chatmenü wieder lösen.
    const geleitet = !!c.project_id && ((koordinatoren[c.project_id] || {}).geleitet || []).includes(c.id);
    return {
      id: c.id, title: c.title, isPin: !!c.pinned, style: rowStyle(active),
      dotStyle: dot(c.status) + (dis ? ';padding:0;box-sizing:content-box;border:4px solid transparent;background-clip:padding-box;margin:-4px;cursor:pointer' : ''),
      dotTitle: dotT(c.status) + (dis ? '. Klick blendet den Hinweis aus.' : ''),
      canAck: dis,
      ackDot: (e) => { if (e && e.stopPropagation) e.stopPropagation(); v.ack(c.id); v.setState({ menu: null }); },
      pick: () => v.select(c.id),
      // Das Menü merkt sich beim Öffnen, wo es aufgehen soll; gezeichnet wird es als schwebende Fläche über allen Zeilen
      menu: (e) => { const el = e && e.currentTarget ? e.currentTarget : null; v.setState({ menu: s.menu === mkey ? null : mkey, menuAt: el ? ortAmKnopf(el) : null, pmenu: null, modelOpen: false }); },
      ctx: (e) => { if (e && e.preventDefault) { e.preventDefault(); e.stopPropagation(); } v.setState({ menu: mkey, menuAt: e && typeof e.clientX === 'number' ? { x: e.clientX, y: e.clientY } : null, pmenu: null, modelOpen: false }); },
      menuOpen: s.menu === mkey, closeMenu: set({ menu: null }),
      pin: () => { v.setState({ menu: null }); const was = !!c.pinned; api('/api/chats/' + c.id, { method: 'PATCH', body: { pinned: !was } }).then(() => pushUndo(was ? 'Pin lösen' : 'Anpinnen', () => api('/api/chats/' + c.id, { method: 'PATCH', body: { pinned: was } }))).catch((e) => v.notify(e.message)); },
      pinLabel: c.pinned ? 'Pin lösen' : 'Anpinnen',
      geleitet,
      koordLoesen: () => {
        v.setState({ menu: null });
        api('/api/projects/' + c.project_id + '/koordinator/' + c.id, { method: 'DELETE' })
          .then(() => v.loadState()).then(() => v.notify('Der Koordinator leitet „' + c.title + '“ nicht mehr'))
          .catch((e) => v.notify(e.message));
      },
      rename: () => { v.setState({ menu: null }); d.renaming = { kind: 'chat', id: c.id, title: c.title, text: c.title }; v.touch(); },
      mv: set({ menu: null, mvs: c.id }),
      del: () => {
        const pr = c.project_id ? d.projects.find((x) => x.id === c.project_id) : null;
        const n = pr ? chats.filter((x) => x.project_id === pr.id).length : 0;
        v.setState({ menu: null, cfmText: '', cfmFolder: false, cfm: { kind: !pr ? 'chat' : n <= 1 ? 'lastchat' : 'chat', id: c.id, pid: pr ? pr.id : null } });
      },
      rowStyle: 'position:relative;display:flex;align-items:center;border-radius:8px;' + (s.dnd && s.dnd.id === c.id ? 'opacity:.4;' : '') + (s.over === 'r:' + c.id ? 'background:var(--pan2);' : ''),
      dragStart: dragStart('chat', c.id), dragEnd,
      dragOver: where === 'pin' ? noop : over('r:' + c.id, () => v._dnd && v._dnd.kind === 'chat' && v._dnd.id !== c.id), dragLeave: leave,
      drop: where === 'pin' ? noop : dropOnChat(c)
    };
  };

  const aggVals = (list, hide) => {
    const cnt = {};
    list.forEach((c) => { if (ST[c.status]) cnt[c.status] = (cnt[c.status] || 0) + 1; });
    const top = PRI.find((k) => cnt[k]);
    const n = top ? cnt[top] : 0;
    const dis = list.filter((c) => c.status === 'error' || c.status === 'done');
    return {
      dotStyle: (hide || !top) ? 'display:none' : dot(top),
      dotTitle: PRI.filter((k) => cnt[k]).map((k) => cnt[k] + ' ' + LBL[k]).join(', '),
      cnt: String(n), hasCnt: !hide && n > 1, canAckAll: dis.length > 0,
      ackAll: () => { dis.forEach((c) => v.ack(c.id)); v.setState({ pmenu: null }); }
    };
  };

  const projItems = projects.map((p) => {
    const list = chats.filter((c) => c.project_id === p.id);
    return { p, list };
  }).filter(({ p, list }) => !q || hit(p.name) || list.some((c) => hit(c.title))).map(({ p, list }) => {
    const open = !!q || !!s.open[p.id];
    const running = list.some((c) => c.status === 'run' || c.status === 'approval');
    const isVerlauf = !!cur && !!cur.verlauf && cur.project_id === p.id;
    // Hauptchat: der zuerst angelegte eigene Chat des Projekts (ohne Arbeitsverlauf und frühere Läufe)
    const own = list.filter((c) => !c.verlauf && !c.lauf).sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')));
    const main = own[0] || null;
    const here = s.tab === 'chat' && !!cur && cur.project_id === p.id && !isVerlauf && (!open || (main && cur.id === main.id));
    // Der Koordinator ist selten der Hauptchat: für die Markierung zählt nur, ob er gerade offen ist.
    const hierProjekt = s.tab === 'chat' && !!cur && cur.project_id === p.id;
    const koordHier = hierProjekt && !!koordinatoren[p.id] && d.current === koordinatoren[p.id].chat;
    const lz = (d.laeufe || {})[p.id] || { zustand: 'ruht', nr: null, note: '' };
    const vCol = lz.zustand === 'wartet' ? 'var(--warn)' : lz.zustand === 'arbeitet' ? 'var(--acc)' : 'transparent';
    return {
      name: p.name, running,
      expanded: open, menuOpen: s.pmenu === p.id,
      // Auch das Projektmenü schwebt über allen Zeilen
      menu: (e) => { const el = e && e.currentTarget ? e.currentTarget : null; v.setState({ pmenu: s.pmenu === p.id ? null : p.id, menuAt: el ? ortAmKnopf(el) : null, menu: null, modelOpen: false }); }, closePm: set({ pmenu: null }),
      ctx: (e) => { if (e && e.preventDefault) { e.preventDefault(); e.stopPropagation(); } v.setState({ pmenu: p.id, menuAt: e && typeof e.clientX === 'number' ? { x: e.clientX, y: e.clientY } : null, menu: null, modelOpen: false }); },
      openPlan: () => {
        // Die Vorhabenliste hängt am Projekt des aktuellen Chats: dessen jüngsten Chat öffnen, falls der aktuelle nicht im Projekt liegt
        const mine = list.filter((c) => c.project_id === p.id);
        if (!(cur && cur.project_id === p.id) && mine.length) v.select(mine[0].id);
        v.setState({ pmenu: null, menu: null, actOpen: true, rightTab: 'plan' });
      },
      rename: () => { v.setState({ pmenu: null }); d.renaming = { kind: 'project', id: p.id, title: p.name, text: p.name }; v.touch(); },
      delProj: set({ pmenu: null, cfmText: '', cfmFolder: false, cfm: { kind: 'proj', id: p.id, pid: p.id } }),
      canUp: projects[0].id !== p.id, canDown: projects[projects.length - 1].id !== p.id,
      up: moveProject(p.id, -1), down: moveProject(p.id, 1),
      archive: () => { v.setState({ pmenu: null }); api('/api/projects/' + p.id + '/archive', { body: { archive: true } }).then(() => v.undoable('Archivieren von „' + p.name + '“', '„' + p.name + '“ ist archiviert', () => api('/api/projects/' + p.id + '/archive', { body: { archive: false } }))).catch((e) => v.notify(e.message)); },
      rowStyle: 'position:relative;display:flex;align-items:center;border-radius:8px;' + (here ? 'background:var(--pan2);box-shadow:inset 3px 0 0 var(--acc);' : '') + (s.dnd && s.dnd.kind === 'project' && s.dnd.id === p.id ? 'opacity:.4;' : '') + (s.over === 'p:' + p.id ? (s.dnd && s.dnd.kind === 'chat' ? 'outline:1px dashed var(--acc);outline-offset:-1px;background:var(--pan2);' : 'box-shadow:0 2px 0 var(--acc);') : ''),
      dragStart: dragStart('project', p.id), dragEnd,
      dragOver: over('p:' + p.id, () => !!v._dnd && !(v._dnd.kind === 'project' && v._dnd.id === p.id)), dragLeave: leave,
      drop: dropOnProject(p.id),
      ...aggVals(list, open),
      chevStyle: 'flex:0 0 auto;transition:transform .12s;' + (open ? 'transform:rotate(90deg)' : ''),
      toggle: set({ open: { ...s.open, [p.id]: !s.open[p.id] } }),
      // Der Pfeil klappt auf und zu, der Name öffnet den Arbeitsverlauf des Projekts
      chev: (e) => { if (e && e.stopPropagation) e.stopPropagation(); v.setState({ open: { ...v.state.open, [p.id]: !v.state.open[p.id] } }); },
      chevKey: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); v.setState({ open: { ...v.state.open, [p.id]: !v.state.open[p.id] } }); } },
      // Der Name öffnet den Hauptchat (gibt es keinen eigenen Chat, wird einer angelegt), die Zeile darunter den Arbeitsverlauf
      openProj: () => {
        if (main) { v.select(main.id, true); v.setState({ tab: 'chat' }); return; }
        api('/api/chats', { body: { projectId: p.id, recipe: false } }).then((r) => { d.chats[r.chat.id] = r.chat; v.select(r.chat.id, true); v.setState({ tab: 'chat' }); }).catch((e) => v.notify(e.message));
      },
      openTitle: 'Hauptchat von ' + p.name + ' öffnen. Der Pfeil klappt die weiteren Chats auf und zu.',
      // Der Koordinator wird über das Projektmenü angelegt; dasselbe Menü gibt es am Handy.
      koordLabel: (koordinatoren[p.id] && koordinatoren[p.id].chat) ? 'Koordinator öffnen' : 'Koordinator erstellen',
      // Wie weit der Koordinator von allein geht. Gilt je Projekt und lässt sich jederzeit umstellen.
      koordModus: (koordinatoren[p.id] && koordinatoren[p.id].modus) || 'freigabe',
      koordModusWahl: (mm: string) => () => {
        v.setState({ pmenu: null });
        api('/api/projects/' + p.id + '/koordinator/modus', { body: { modus: mm } })
          .then((r: any) => v.loadState().then(() => v.notify('Koordinator ' + p.name + ': ' + (r && r.text ? r.text : mm))))
          .catch((e) => v.notify(e.message));
      },
      koordKlick: () => {
        v.setState({ pmenu: null });
        const k = (koordinatoren[p.id] || {}).chat;
        if (k) { if (d.chats[k]) { v.select(k); v.setState({ tab: 'chat', koordKopfOpen: true }); } return; }
        api('/api/projects/' + p.id + '/koordinator', { body: {} })
          .then((r) => v.loadState().then(() => { if (r && r.chat && r.chat.id) { v.select(r.chat.id); v.setState({ tab: 'chat', koordKopfOpen: true }); } }))
          .catch((e) => v.notify(e.message));
      },
      openVerlauf: () => { api('/api/projects/' + p.id + '/verlauf', { body: {} }).then((r) => { if (v.data.chats[r.chatId]) v.select(r.chatId); else { v.loadState().then(() => v.select(r.chatId)); } v.setState({ tab: 'chat' }); }).catch((e) => v.notify(e.message)); },
      verlaufText: lz.zustand === 'wartet' ? 'Arbeitsverlauf · Rückfrage' : lz.zustand === 'arbeitet' ? 'Arbeitsverlauf · Nr. ' + lz.nr : 'Arbeitsverlauf',
      verlaufTitle: 'Was die Vorhabenliste ohne dich abarbeitet: Schritte, Ergebnisse, Rückfragen' + (lz.note ? '\nZuletzt: ' + lz.note : ''),
      verlaufDot: 'flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:' + vCol + ';' + (lz.zustand === 'arbeitet' ? 'animation:gpulse 1.6s ease-in-out infinite;' : ''),
      // Arbeitsverlauf als erster Eintrag des Projektbaums: gleiche Führungslinie wie die Chats darunter, nur bei aktiv, wartend oder arbeitend gefüllt
      // Arbeitsverlauf und Koordinator stehen nebeneinander: zwei Karten auf einer Zeile, damit der Baum nicht
      // mit jedem Schritt in die Höhe wächst. Geöffnet wird eine von beiden; die aktive trägt die Akzentkante.
      verlaufPaar: 'display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:1px 0 4px 18px;padding:0 0 0 8px;border-left:1px solid var(--bd);',
      verlaufKurz: lz.zustand === 'wartet' ? 'Verlauf · Frage' : lz.nr ? 'Verlauf · Nr. ' + lz.nr : 'Verlauf',
      koordKurz: 'Koordinator',
      koordOffen: (koordinatoren[p.id] && koordinatoren[p.id].offen) || 0,
      koordStyle: 'display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;padding:4px 7px;border:0;border-radius:6px;cursor:pointer;text-align:left;font-size:12px;line-height:1.4;overflow:hidden;'
        + (s.over === 'k:' + p.id ? 'background:color-mix(in srgb,var(--acc) 26%,transparent);color:var(--tx);box-shadow:inset 0 0 0 1px var(--acc);'
          : koordHier ? 'background:var(--pan2);color:var(--tx);box-shadow:inset 2px 0 0 var(--acc);'
          : (koordinatoren[p.id] && koordinatoren[p.id].offen) ? 'background:color-mix(in srgb,var(--acc) 12%,transparent);color:var(--tx);'
            : 'background:transparent;color:var(--mu);'),
      koordBadge: 'flex:0 0 auto;min-width:15px;height:15px;padding:0 3px;border-radius:8px;background:var(--acc);color:var(--onacc);font-size:10px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;',
      // Ein Chat auf die Koordinator-Karte gezogen: er wird geleitet. Gibt es noch keinen Koordinator, wird er vorher angelegt.
      koordUeber: s.over === 'k:' + p.id,
      koordDragover: over('k:' + p.id, () => !!v._dnd && v._dnd.kind === 'chat' && v._dnd.id !== ((koordinatoren[p.id] || {}).chat)),
      koordDragleave: leave,
      koordDrop: (e) => {
        e.preventDefault(); e.stopPropagation();
        const dn = v._dnd; finish();
        if (!dn || dn.kind !== 'chat') return;
        const pid = p.id; const chatId = dn.id;
        const leiten = () => api('/api/projects/' + pid + '/koordinator/' + chatId, { body: {} })
          .then(() => v.loadState()).then(() => v.notify('Der Koordinator leitet diesen Chat jetzt'))
          .catch((err) => v.notify(err.message));
        if ((koordinatoren[pid] || {}).chat) { leiten(); return; }
        api('/api/projects/' + pid + '/koordinator', { body: {} })
          .then(() => v.loadState()).then(leiten).catch((err) => v.notify(err.message));
      },
      // Freigeben: Chris sagt Ja, dann darf der Koordinator Chats starten. Gilt 30 Minuten und nur einmal.
      koordFreigeben: () => { v.setState({ pmenu: null }); api('/api/projects/' + p.id + '/koordinator/freigabe', { body: {} })
        .then(() => v.loadState()).then(() => v.notify('Freigabe für ' + p.name + ': 30 Minuten, gilt für einen Start')).catch((err) => v.notify(err.message)); },
      koordFreigabeWeg: () => { v.setState({ pmenu: null }); api('/api/projects/' + p.id + '/koordinator/freigabe', { method: 'DELETE' })
        .then(() => v.loadState()).catch((err) => v.notify(err.message)); },
      koordFreigabeAn: !!(koordinatoren[p.id] && koordinatoren[p.id].freigabe),
      // Bis wann das Ja gilt: 30 Minuten nach dem Klick, damit man nicht raetseln muss, ob es noch steht.
      koordFreigabeBis: (() => {
        const t0 = koordinatoren[p.id] && koordinatoren[p.id].freigabe ? Date.parse(koordinatoren[p.id].freigabe) : 0;
        if (!t0) return '';
        const e = new Date(t0 + 30 * 60000);
        return String(e.getHours()).padStart(2, '0') + ':' + String(e.getMinutes()).padStart(2, '0');
      })(),
      koordTitle: (koordinatoren[p.id] && koordinatoren[p.id].chat)
        ? 'Koordinator: ' + (({ vorschlagen: 'Beobachten', freigabe: 'Auf Zuruf', durcharbeiten: 'Selbst starten', nachbessern: 'Nachbessern' } as any)[koordinatoren[p.id].modus || 'freigabe'] || 'Auf Zuruf')
          + (koordinatoren[p.id].freigabe ? ' · freigegeben' : '')
          + ((koordinatoren[p.id].offen || 0) > 0 ? ' · ' + koordinatoren[p.id].offen + ' offene Frage(n)' : '')
          + '. Klick öffnet ihn.'
        : 'Noch kein Koordinator. Klick legt ihn an: er liest den Stand, schlägt vor und startet Chats nach deiner Freigabe.',
      verlaufWrap: 'margin:1px 0 ' + (open ? '0' : '6px') + ' 18px;padding:0 0 0 8px;border-left:1px solid var(--bd);',
      verlaufStyle: 'display:flex;align-items:center;gap:7px;width:100%;box-sizing:border-box;padding:4px 8px;border:0;border-radius:6px;cursor:pointer;text-align:left;font-size:12px;line-height:1.4;'
        + (s.tab === 'chat' && isVerlauf ? 'background:var(--pan2);color:var(--tx);box-shadow:inset 2px 0 0 var(--acc);'
          : lz.zustand === 'wartet' ? 'background:color-mix(in srgb,var(--warn) 14%,transparent);color:var(--warn);'
            : lz.zustand === 'arbeitet' ? 'background:transparent;color:var(--tx);'
              : 'background:transparent;color:var(--mu);'),
      mainStyle: 'display:flex;align-items:center;gap:8px;flex:1 1 0;min-width:0;padding:7px 10px;border:0;border-radius:8px;color:var(--tx);cursor:pointer;text-align:left;font-size:13.5px;font-weight:500;background:transparent;',
      chats: list.filter((c) => !c.verlauf && !c.lauf && (!imRahmen(c.id) || (koordinatoren[p.id] && (koordinatoren[p.id].geleitet || []).includes(c.id))) && (hit(p.name) || hit(c.title))).map((c) => ({ ...mk(c, true, 'proj'), geleitet: !!(koordinatoren[p.id] && (koordinatoren[p.id].geleitet || []).includes(c.id)) }))
    };
  });

  // Löschen bestätigen
  const cfm = s.cfm;
  let dlg = { confirmOpen: false, cfNeedsName: false, cfHasWarn: false, cfFolderOpt: false };
  if (cfm) {
    const isProj = cfm.kind === 'proj';
    const pr0 = cfm.pid ? d.projects.find((x) => x.id === cfm.pid) : null;
    const pname = pr0 ? pr0.name : '';
    const mine = pr0 ? chats.filter((x) => x.project_id === pr0.id) : [];
    const title = isProj ? '' : (d.chats[cfm.id] ? d.chats[cfm.id].title : '');
    const withFolder = !!s.cfmFolder && cfm.kind !== 'chat';
    const needsName = isProj || (cfm.kind === 'lastchat' && withFolder);
    const nameOk = !needsName || (s.cfmText || '').trim() === pname;
    const running = mine.some((x) => x.running);
    const warn = [
      running ? 'In diesem Projekt läuft gerade ein Auftrag. Er wird abgebrochen.' : '',
      withFolder ? 'Der Ordner mit allen Dateien wird dauerhaft gelöscht und lässt sich nicht wiederherstellen.' : ''
    ].filter(Boolean).join(' ');
    const keep = withFolder ? '' : ' Der Ordner auf der Festplatte bleibt unberührt.';
    dlg = {
      confirmOpen: true,
      cfTitle: isProj ? 'Projekt löschen?' : cfm.kind === 'lastchat' ? 'Letzter Chat im Projekt' : 'Chat löschen?',
      cfBody: isProj
        ? '„' + pname + '“ wird mit allen ' + mine.length + (mine.length === 1 ? ' Chat' : ' Chats') + ' gelöscht und liegt danach 30 Tage unter Archiv, Zuletzt gelöscht.' + keep
        : cfm.kind === 'lastchat'
          ? '„' + title + '“ ist der letzte Chat in „' + pname + '“. Ein Projekt braucht mindestens einen Chat, deshalb wird das Projekt mit gelöscht und liegt 30 Tage unter Archiv, Zuletzt gelöscht.' + keep
          : '„' + title + '“ wird gelöscht und liegt 30 Tage unter Archiv, Zuletzt gelöscht.',
      cfWarn: warn, cfHasWarn: !!warn,
      cfFolderOpt: cfm.kind !== 'chat', cfFolderPath: pr0 ? pr0.folder : '',
      cfNeedsName: needsName, cfNameHint: 'Zur Bestätigung den Projektnamen eingeben: ' + pname,
      cfText: s.cfmText || '', setCfText: (e) => v.setState({ cfmText: e.target.value }),
      cfBtn: isProj ? 'Projekt löschen' : cfm.kind === 'lastchat' ? 'Chat und Projekt löschen' : 'Chat löschen',
      cfBlocked: !nameOk,
      cfBtnStyle: 'padding:8px 14px;border:0;border-radius:9px;font-size:13px;font-weight:500;' + (nameOk ? 'background:var(--err);color:var(--bg);cursor:pointer;' : 'background:var(--pan2);color:var(--mu);cursor:not-allowed;'),
      cfCancel: set({ cfm: null, cfmText: '', cfmFolder: false }),
      cfRun: () => {
        if (!nameOk) return;
        const url = isProj ? '/api/projects/' + cfm.id : '/api/chats/' + cfm.id;
        v.setState({ cfm: null, cfmText: '', cfmFolder: false });
        const nm = isProj ? ((d.projects.find((x) => x.id === cfm.id) || {}).name || 'Projekt') : ((d.chats[cfm.id] || {}).title || 'Chat');
        api(url, { method: 'DELETE', body: { deleteFolder: withFolder, confirmName: s.cfmText || '' } })
          .then(() => {
            // Mit gelöschtem Ordner gibt es nichts zurückzuholen; sonst liegt der Eintrag im Papierkorb und lässt sich wiederherstellen
            if (withFolder) { v.notify('Gelöscht, samt Ordner'); return; }
            const restore = async () => {
              if (isProj || cfm.kind === 'lastchat') await api('/api/trash/project/' + (cfm.pid || cfm.id) + '/restore', { body: {} });
              if (!isProj) await api('/api/trash/chat/' + cfm.id + '/restore', { body: {} });
            };
            v.undoable('Löschen von „' + nm + '“', isProj || cfm.kind === 'lastchat' ? 'Gelöscht, 30 Tage lang wiederherstellbar' : 'Chat gelöscht', restore);
          })
          .catch((e) => v.notify(e.message));
      }
    };
  }

  // Verschieben
  const tgt = 'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:9px 12px;border:1px solid var(--bd);border-radius:10px;background:transparent;color:var(--tx);cursor:pointer;text-align:left;font-size:13.5px;';
  let mvVals = { mvOpen: false, mvBlocked: false, mvHasTargets: false, mvcOpen: false };
  if (s.mvs && d.chats[s.mvs]) {
    const mc = d.chats[s.mvs];
    const fromP = mc.project_id ? d.projects.find((x) => x.id === mc.project_id) : null;
    const last = !!fromP && chats.filter((x) => x.project_id === fromP.id).length <= 1;
    const busy = mc.status === 'run' || mc.status === 'approval';
    const blocked = last || busy;
    const list = projects.filter((x) => x.id !== mc.project_id).map((x) => ({ name: x.name, sub: 'Projekt', style: tgt, pick: () => v.requestMove(mc.id, x.id) }));
    if (mc.project_id) list.push({ name: 'Lose Chats', sub: 'ohne Projekt', style: tgt, pick: () => v.requestMove(mc.id, 'loose') });
    mvVals = {
      mvOpen: true, mvChat: mc.title, mvBlocked: blocked, mvHasTargets: !blocked, mvcOpen: false,
      mvBlockText: busy ? 'Der Chat arbeitet gerade oder wartet auf eine Freigabe. Verschieben geht erst danach.' : 'Das ist der letzte Chat in „' + (fromP ? fromP.name : '') + '“. Ein Projekt braucht mindestens einen Chat, deshalb kann er nicht verschoben werden.',
      mvTargets: blocked ? [] : list, mvCancel: set({ mvs: null })
    };
  }
  if (s.mvcs && d.chats[s.mvcs.id]) {
    const m = s.mvcs; const mc = d.chats[m.id];
    const toName = m.target === 'loose' ? 'Lose Chats' : ((d.projects.find((x) => x.id === m.target) || {}).name || '');
    const n = m.commits || 0;
    mvVals = { ...mvVals,
      mvcOpen: true,
      mvcTitle: 'Chat hat eigene Commits',
      mvcBody: '"' + mc.title + '" hat ' + n + (n === 1 ? ' Commit' : ' Commits') + ' auf seinem Arbeitszweig, die noch nicht im Hauptzweig stehen. Beim Verschieben nach "' + toName + '" entscheidest du: übernehmen führt sie vorher in den Hauptzweig des bisherigen Projekts zusammen, liegen lassen nimmt den Chat ohne sie mit. Die Vorhaben bleiben in jedem Fall im bisherigen Projekt.',
      mvcGoLabel: 'Commits übernehmen und verschieben',
      mvcGo2Label: 'Liegen lassen und verschieben',
      mvcCancel: set({ mvcs: null }),
      mvcGo: () => v.doMove(m.id, m.target, 'uebernehmen'),
      mvcGo2: () => v.doMove(m.id, m.target, 'liegen')
    };
  }

  // Archiv und Zuletzt gelöscht
  const tr = d.trash || { archived: [], deleted: [] };
  const day = (iso) => { const t = new Date(iso); return isNaN(+t) ? '' : t.toLocaleDateString('de-CH'); };
  const left = (iso) => Math.max(0, 30 - Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
  const after = () => { v.loadState().catch(() => {}); v.loadTrash(); };
  const arRows = tr.archived.map((r) => ({
    name: r.name, meta: 'Projekt, archiviert am ' + day(r.at),
    restore: () => api('/api/projects/' + r.id + '/archive', { body: { archive: false } }).then(after).catch((e) => v.notify(e.message))
  }));
  const delRows = tr.deleted.map((r) => ({
    name: r.name,
    meta: (r.kind === 'project' ? 'Projekt mit ' + r.chats + (r.chats === 1 ? ' Chat' : ' Chats') + (r.folderGone ? ', Ordner gelöscht' : '') : 'Chat in ' + r.project) + ', noch ' + left(r.at) + ' Tage',
    canRestore: !r.folderGone,
    restore: () => api('/api/trash/' + r.kind + '/' + r.id + '/restore', { body: {} }).then(after).catch((e) => v.notify(e.message)),
    purge: () => api('/api/trash/' + r.kind + '/' + r.id, { method: 'DELETE' }).then(after).catch((e) => v.notify(e.message))
  }));
  const seg = (on) => 'padding:7px 14px;border:0;border-radius:8px;cursor:pointer;font-size:13px;font-weight:500;' + (on ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');
  const looseOver = over('loose', () => !!v._dnd && v._dnd.kind === 'chat' && !!(d.chats[v._dnd.id] || {}).project_id);


  const pinned = chats.filter((c) => c.pinned && !c.verlauf && !c.lauf && hit(c.title) && !imRahmen(c.id)).map((c) => mk(c, !!c.project_id, 'pin'));
  const loose = chats.filter((c) => !c.project_id && !c.lauf && hit(c.title) && !imRahmen(c.id)).map((c) => mk(c, false, 'loose'));
  const dash = s.tab === 'dash';
  // Reiter im Dashboard: Übersicht (wie bisher) oder Slices. Slices gehören immer zu einem Projekt,
  // nie zu einem einzelnen Chat; deshalb schaltet der Reiter auf die Projektansicht zurück.
  const sliceAktiv = dash && !s.dashChat && (s.dashReiter === 'stand' || s.dashReiter === 'slices');
  const sliceProj = s.dashProj && s.dashProj !== 'loose' ? s.dashProj : null;

  // Kopf
  const pr = cur && cur.project_id ? projOf(cur.project_id) : null;
  const curV = {
    title: cur ? cur.title : 'Kein Chat', project: pr ? pr.name + standText(pr) : 'Lose Chats',
    hasRecipe: false, noRecipe: false
  };

  // Koordinator-Einstellungen im Chatkopf: Autonomie, Freigabe und der neue Chat mit Uebergabe.
  // Sie sitzen bewusst nur hier, damit es nicht zwei Stellen fuer dieselbe Einstellung gibt.
  const kopfPid = cur && cur.project_id ? cur.project_id : null;
  const kopfKoord = kopfPid ? (koordinatoren[kopfPid] || null) : null;
  const kopfIstKoord = !!(cur && kopfKoord && kopfKoord.chat === cur.id);
  const kopfModus = (kopfKoord && kopfKoord.modus) || 'freigabe';
  const kopfKurz = { vorschlagen: 'Beobachten', freigabe: 'Auf Zuruf', durcharbeiten: 'Selbst starten', nachbessern: 'Nachbessern' };
  const kopfScharf = !!kopfPid && s.koordSchnitt === kopfPid;
  const kopfBis = (() => {
    const t0 = kopfKoord && kopfKoord.freigabe ? Date.parse(kopfKoord.freigabe) : 0;
    if (!t0) return '';
    const e = new Date(t0 + 30 * 60000);
    return String(e.getHours()).padStart(2, '0') + ':' + String(e.getMinutes()).padStart(2, '0');
  })();
  const koordKopf = {
    an: kopfIstKoord,
    offen: !!s.koordKopfOpen,
    titel: 'Koordinator: Autonomie, Freigabe, neuer Chat',
    kurz: (kopfKurz as any)[kopfModus] || 'Auf Zuruf',
    stufe: koordStufe(kopfModus),
    toggle: () => v.setState({ koordKopfOpen: !v.state.koordKopfOpen }),
    zu: () => v.setState({ koordKopfOpen: false }),
    // Kurze Namen, ein Satz als Merkhilfe. Die langen Erklaerungen stehen in der Dokumentation.
    optionen: [
      { id: 'vorschlagen', kurz: 'Beobachten', hinweis: 'Schlägt vor, startet nichts.' },
      { id: 'freigabe', kurz: 'Auf Zuruf', hinweis: 'Startet nach deiner Freigabe.' },
      { id: 'durcharbeiten', kurz: 'Selbst starten', hinweis: 'Startet selbst, wird bei fertigem Chat geweckt.' },
      { id: 'nachbessern', kurz: 'Nachbessern', hinweis: 'Darf selbst Nachbesserung verlangen.' }
    ].map((o: any) => ({ ...o, an: o.id === kopfModus, waehle: () => {
      if (!kopfPid) return;
      api('/api/projects/' + kopfPid + '/koordinator/modus', { body: { modus: o.id } })
        .then(() => v.loadState()).then(() => v.notify('Koordinator: ' + o.kurz)).catch((e) => v.notify(e.message));
    } })),
    freigabeAn: !!(kopfKoord && kopfKoord.freigabe),
    freigabeBis: kopfBis,
    freigeben: () => { if (!kopfPid) return; api('/api/projects/' + kopfPid + '/koordinator/freigabe', { body: {} })
      .then(() => v.loadState()).then(() => v.notify('Freigabe: 30 Minuten, ein Start')).catch((e) => v.notify(e.message)); },
    freigabeWeg: () => { if (!kopfPid) return; api('/api/projects/' + kopfPid + '/koordinator/freigabe', { method: 'DELETE' })
      .then(() => v.loadState()).then(() => v.notify('Freigabe zurückgenommen')).catch((e) => v.notify(e.message)); },
    // Neuer Chat erst beim zweiten Klick: der erste schärft nur, nach acht Sekunden entschärft er sich selbst.
    hinweisAktiv: (({ vorschlagen: 'Schlägt vor, startet nichts.', freigabe: 'Startet nach deiner Freigabe.', durcharbeiten: 'Startet selbst, wird bei fertigem Chat geweckt.', nachbessern: 'Darf selbst Nachbesserung verlangen.' } as any)[kopfModus] || ''),
    schnittScharf: kopfScharf,
    schnittText: kopfScharf ? 'Wirklich? Noch einmal drücken' : 'Neuer Koordinator-Chat',
    schnitt: () => {
      if (!kopfPid) return;
      if (!kopfScharf) {
        v.setState({ koordSchnitt: kopfPid });
        setTimeout(() => { if (v.state.koordSchnitt === kopfPid) v.setState({ koordSchnitt: null }); }, 8000);
        return;
      }
      v.setState({ koordSchnitt: null, koordKopfOpen: false });
      api('/api/projects/' + kopfPid + '/koordinator/schnitt', { method: 'POST' })
        .then(() => v.loadState()).then(() => v.notify('Neuer Koordinator mit Übergabeprotokoll. Der alte Chat bleibt stehen.'))
        .catch((e) => v.notify(e.message));
    },
    offeneFragen: (kopfKoord && kopfKoord.offen) || 0
  };

  // Eingabe
  const st = cur ? cur.status : 'idle';
  const modelOpt = (curLive.configOptions || []).find((o) => o.id === 'model');
  // Ohne Sitzung gibt es keine Modellwahl: der Knopf bleibt sichtbar, erklärt sich im Titel und beim Klick
  const modelHint = modelOpt ? 'Modell wählen' : cur && !cur.session_id ? 'Keine aktive Sitzung: Die Modellwahl gibt es, sobald die erste Nachricht die Sitzung startet.' : 'Modell wird geladen';
  const wahl = (value, name, desc) => ({
    name, desc, on: value === modelOpt.currentValue,
    pick: () => { v.setState({ modelOpen: false }); api('/api/chats/' + cur.id + '/config', { body: { configId: 'model', value } }).catch((e) => v.notify(e.message)); },
    style: 'display:block;width:100%;text-align:left;padding:7px 10px;border:0;border-radius:7px;cursor:pointer;color:var(--tx);background:' + (value === modelOpt.currentValue ? 'var(--bg)' : 'transparent') + ';'
  });
  const kurz = (t) => (t.length > 64 ? t.slice(0, 62) + ' …' : t);
  const rl = s.rollenListe;
  // Im Chat stehen nur freie Rollen als Stufen (schnell, mittel, stark …). Rezeptrollen gehören zu Abläufen, Bildrollen zu Erweiterungen.
  // Die Liste kommt aus dem Rollenregister, nicht aus der Liste, die Goose beim Start der Sitzung gemerkt hat.
  const FEST = ['rolle-schnell', 'rolle-mittel', 'rolle-stark'];
  const alle = (rl || []).filter((r) => !/^rolle-vision/.test(r.name));
  const stufen = FEST.map((n) => alle.find((r) => r.name === n)).filter(Boolean);
  // Eigene Auswahl: im Browser gemerkt, jede Rolle aus dem Rollenregister außer den festen Stufen und den Bildrollen
  const eigenListe = (() => { try { const j = JSON.parse(localStorage.getItem('goose.chatModelle') || '[]'); return Array.isArray(j) ? j.filter((x) => typeof x === 'string') : []; } catch { return []; } })();
  const eigenSpeichern = (l) => { try { localStorage.setItem('goose.chatModelle', JSON.stringify(l)); } catch { /* ohne Speicher gilt die Auswahl bis zum Neuladen nicht */ } v.setState({ modelExtraTick: Date.now() }); };
  const eigen = eigenListe.map((n) => alle.find((r) => r.name === n)).filter((r) => r && !FEST.includes(r.name));
  const addbar = alle.filter((r) => !FEST.includes(r.name) && !eigen.some((e) => e.name === r.name));
  const fremd = modelOpt && modelOpt.currentValue && !stufen.some((r) => r.name === modelOpt.currentValue) && !eigen.some((r) => r.name === modelOpt.currentValue);
  const models = !modelOpt ? [] : !rl || !rl.length ? modelOpt.options.map((o) => wahl(o.value, o.name, '')) : [
    ...stufen.map((r) => wahl(r.name, r.anzeige, kurz(r.desc))),
    { head: true, sep: true, name: 'Weitere Modelle', desc: '', on: false, pick: () => {}, style: '' },
    ...eigen.map((r) => ({ ...wahl(r.name, r.anzeige, kurz(r.desc)), remove: () => eigenSpeichern(eigenListe.filter((x) => x !== r.name)) })),
    ...(fremd ? [{ ...wahl(modelOpt.currentValue, String(modelOpt.currentValue).replace(/^rolle-/, ''), 'Aktuell in diesem Chat, nicht in der Auswahl'), remove: undefined }] : []),
    { add: true, open: !!s.modelAdd, name: 'Modell hinzufügen', desc: '', on: false, pick: () => v.setState({ modelAdd: !s.modelAdd }), style: '' },
    ...(s.modelAdd ? (addbar.length ? addbar.map((r) => ({ ...wahl(r.name, r.anzeige, kurz(r.desc)), indent: true, pick: () => eigenSpeichern([...eigenListe, r.name]) })) : [{ head: true, name: 'Keine weiteren Rollen vorhanden', desc: '', on: false, pick: () => {}, style: '' }]) : [])
  ];
  const usage = curLive.usage;
  const mode = curLive.modes ? (MODE[curLive.modes.currentModeId] || curLive.modes.currentModeId) : '';
  const lastUser = () => { const it = buildTranscript(d.events).items.filter((i) => i.kind === 'user'); return it.length ? it[it.length - 1].text : ''; };
  const agentSel = s.actAgent && (d.subs || []).some((x) => x.sid === s.actAgent) ? s.actAgent : null;
  const built = buildTranscript(agentSel ? (d.subEv || []) : d.events);
  const tools = built.tools;
  const thoughts = built.thoughts;
  // Zähler am Reitersymbol: offener Reiter heißt null, und beim Blick in den Reiter gilt der
  // aktuelle Stand als gesehen. Sonst zählte der Zähler die ganze Historie endlos hoch.
  const actOffen = !!(s.actOpen && s.rightTab === 'act');
  if (actOffen && cur && v._actBasis[cur.id] !== tools.length) v._actBasis[cur.id] = tools.length;
  const actNeu = actOffen || !cur ? 0 : Math.max(0, tools.length - (v._actBasis[cur.id] || 0));
  const f = s.actFilter;
  const denkAn = denken(s.thinkingOn);
  const logIds = kleineLogs(built.items);
  const logs = built.items.filter((i: any) => i.kind === 'agent' && logIds.has(i.id));
  const klarKey = (cur ? cur.id : '') + ':' + (agentSel || '');
  const klarAb = (s.actClear || {})[klarKey] || 0;
  const actRev = s.actRev === undefined ? lsRev() : s.actRev;
  const timeline = [...tools.map((t) => ({ k: 'tool', seq: t.seq, t })), ...(denkAn ? [...thoughts.map((h) => ({ k: 'think', seq: h.seq, h })), ...logs.map((l: any) => ({ k: 'log', seq: l.seq || 0, l }))] : [])].filter((x) => x.seq >= klarAb).sort((a, b) => (actRev ? b.seq - a.seq : a.seq - b.seq));
  const monoHead = "font-family:'JetBrains Mono',monospace;font-size:12px;overflow-wrap:anywhere";
  const acts = timeline.filter((x) => f === 'alle' || (x.k === 'think' || x.k === 'log' ? f === 'Denken' : kindOf(x.t) === f)).map((x) => {
    if (x.k === 'log') {
      const l = x.l; const sel = s.actSel === l.id;
      return {
        n: '·', kind: 'Meldung', time: '', title: l.text.trim().split(/\n/)[0].slice(0, 160), out: l.text.trim(), open: sel,
        toggle: set({ actSel: sel ? null : l.id }),
        dotStyle: 'flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:var(--mu);margin-top:7px;opacity:.45',
        headStyle: 'display:none',
        boxStyle: 'border-radius:10px;' + (sel ? 'background:var(--pan2);border:1px solid var(--acc);' : 'border:1px solid transparent;')
      };
    }
    if (x.k === 'think') {
      const h = x.h; const sel = s.actSel === h.id;
      const first = h.text.trim().split(/\n/)[0].slice(0, 120);
      return {
        n: '…', kind: 'Denken', time: '', title: first, out: h.text.trim(), open: sel,
        toggle: set({ actSel: sel ? null : h.id }),
        dotStyle: 'flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:var(--mu);margin-top:7px;opacity:.7',
        headStyle: 'display:none',
        boxStyle: 'border-radius:10px;' + (sel ? 'background:var(--pan2);border:1px solid var(--acc);' : 'border:1px solid transparent;')
      };
    }
    const t = x.t;
    const sel = s.actSel === t.id;
    const col = t.status === 'failed' ? 'var(--err)' : t.status === 'completed' ? 'var(--ok)' : 'var(--acc)';
    const cmd = t.input && typeof t.input === 'object' ? (t.input.command || t.input.path || JSON.stringify(t.input)) : (t.input || t.title);
    return {
      n: t.n, kind: kindOf(t), time: '', title: String(cmd || t.title).slice(0, 400),
      out: (t.output || t.live || (t.status === 'completed' ? 'Keine Ausgabe.' : 'Läuft noch …')).slice(-8000), open: sel,
      toggle: set({ actSel: sel ? null : t.id }),
      dotStyle: 'flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:' + col + ';margin-top:7px' + (t.status === 'in_progress' || t.status === 'pending' ? ';animation:gdp 1.2s infinite ease-in-out' : ''),
      headStyle: monoHead,
      boxStyle: 'border-radius:10px;' + (sel ? 'background:var(--pan2);border:1px solid var(--acc);' : 'border:1px solid transparent;')
    };
  });
  const fchip = (id, label) => ({
    label, on: f === id, pick: set({ actFilter: id }),
    style: 'padding:4px 12px;border-radius:999px;cursor:pointer;font-size:12.5px;background:transparent;' + (f === id ? 'border:1px solid var(--acc);color:var(--acc);' : 'border:1px solid var(--bd);color:var(--mu);')
  });
  const achip = (sid, label, hint) => ({
    label, hint, on: agentSel === sid, pick: () => v.pickAgent(sid),
    style: 'padding:4px 12px;border-radius:8px;cursor:pointer;font-size:12.5px;' + (agentSel === sid ? 'background:var(--pan2);border:1px solid var(--acc);color:var(--tx);' : 'background:transparent;border:1px solid var(--bd);color:var(--mu);')
  });
  const actAgents = (d.subs || []).length ? [achip(null, 'Hauptchat', 'Werkzeugaufrufe des Chats selbst'), ...d.subs.map((x, i) => achip(x.sid, (x.role && x.role !== 'Subagent' ? x.role : 'Subagent') + ' ' + (i + 1), x.title + (x.model ? ' · Modell ' + x.model : '')))] : [];
  const actFilters = [fchip('alle', 'Alle'), fchip('Shell', 'Shell'), fchip('Edit', 'Edit'), ...(denkAn && (thoughts.length || logs.length) ? [fchip('Denken', 'Denken')] : [])];

  // Neuer Chat im Projekt
  const ncId = projects.some((p) => p.id === s.ncProj) ? s.ncProj : (pr ? pr.id : (projects[0] || {}).id);
  const ncP = projects.find((p) => p.id === ncId);
  // S9: Ein neuer Chat ist immer ein normaler Chat; ein Projekt-Rezept gibt es nicht mehr.
  const useRecipe = false;
  const ncLocked = false;
  const blocked = false;
  const startNc = blocked ? noop : () => {
    api('/api/chats', { body: { projectId: ncP ? ncP.id : null, branch: !!s.ncBranch && !!ncP, title: (s.ncName || '').trim() || undefined } }).then((r) => {
      d.chats[r.chat.id] = r.chat; v.setState({ modal: false, ncName: '' }); v.select(r.chat.id);
    }).catch((e) => v.notify(e.message));
  };

  const g = d.goose;
  const gooseOk = g && g.status === 'ready';

  return { koordKopf, menuAt: s.menuAt || null, menuZu: () => v.setState({ menu: null, pmenu: null }), d, s, set, dlg, mvVals, cur, curLive, chats, projects, q, leave, finish, projItems, left, arRows, delRows, seg, looseOver, pinned, loose, dash, sliceAktiv, sliceProj, pr, curV, st, modelOpt, modelHint, alle, models, mode, lastUser, agentSel, actNeu, f, klarKey, klarAb, actRev, timeline, acts, actAgents, actFilters, ncId, ncP, useRecipe, ncLocked, blocked, startNc, g, gooseOk };
}
