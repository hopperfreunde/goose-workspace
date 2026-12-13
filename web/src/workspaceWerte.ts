// Die Werteliste der Workspace Oberflaeche: die Zwischenwerte von ableiten() werden zu den Werten, die die Vorlage liest.
// Aus workspace.ts ausgelagert, damit die Datei unter ihrer Grenze bleibt. Nur verschoben, nichts umgebaut.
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
import { NetzPanel } from './NetzPanel';
import { DocLeser } from './DocLeser';
import { PreviewPanel } from './PreviewPanel';
import { ArtefaktPanel } from './ArtefaktPanel';
import { PlanPanel } from './PlanPanel';
import { LaufPanel } from './LaufPanel';
import { PlanSummary } from './PlanSummary';
import { Stand, DashReiter } from './Stand';
import { pushUndo } from './undo';
import { lesen as uiLesen, merken as uiMerken } from './uiState';
import { ST, PRI, LBL, dot, dotT, standText, fmt, mmss, EMPTY_LIVE, RAIL, railReihenfolge, railSeiten, workVerb, workPulse, MODE, lsDenken, lsDenkenSet, denken, lsRev, lsRevSet, slug, verlaufAnchors } from './workspaceKlein';
import { ableiten } from './workspaceAbleiten';
import { LetzteEingabe } from './LetzteEingabe';

export function werteVon(v: any) {
  const { koordRahmen, menuAt, menuZu, d, s, set, dlg, mvVals, cur, curLive, chats, projects, q, leave, finish, projItems, left, arRows, delRows, seg, looseOver, pinned, loose, dash, sliceAktiv, sliceProj, pr, curV, st, modelOpt, modelHint, alle, models, mode, lastUser, agentSel, actNeu, f, klarKey, klarAb, actRev, timeline, acts, actAgents, actFilters, ncId, ncP, useRecipe, ncLocked, blocked, startNc, g, gooseOk } = ableiten(v);
  const werte: any = {
    // Kopfleiste
    gooseText: !d.connected ? 'Backend nicht erreichbar' : gooseOk ? 'goose acp verbunden' : g && g.status === 'starting' ? 'Goose startet' : 'Goose nicht verbunden, Neustart läuft',
    gooseVer: (g && g.version ? 'Goose ' + g.version : 'ACP') + (d.stand && d.stand.nummer ? ' · Workspace v0.' + String(d.stand.nummer).padStart(3, '0') : ''),
    gooseDot: 'width:8px;height:8px;border-radius:50%;background:' + (gooseOk && d.connected ? 'var(--ok)' : g && g.status === 'starting' ? 'var(--warn)' : 'var(--err)'),
    // Liegt bei GitHub ein neueres Release bereit, steht das als Hinweis in der Kopfleiste. Der Klick fuehrt zu den Einstellungen.
    updateHinweis: d.update && d.update.verfuegbar && d.update.neueste ? 'Update ' + String(d.update.neueste.tag || '') + ' bereit' : '',
    updateTitel: d.update && d.update.neueste ? 'Version ' + String(d.update.neueste.tag || '') + ' ist verfügbar' + (d.update.neueste.titel ? ': ' + String(d.update.neueste.titel) : '') + '. Klick öffnet Einstellungen, Updates.' : '',
    goEinrichtung: (stab: string) => v.setState({ tab: 'settings', settingsStub: stab, settingsZ: Date.now() }),
    goUpdates: () => v.setState({ tab: 'settings', settingsStub: 'updates', settingsZ: Date.now() }),
    // Seitenleiste
    koordRahmen, pinned, projects: projItems, loose, menuAt, menuZu,
    showPinSec: !q || pinned.length > 0, showLooseSec: !q || loose.length > 0,
    noHits: !!q && (dash ? false : projItems.length + pinned.length + loose.length === 0),
    showDash: () => { const a = cur && (d.auftraege || []).find((x) => x.chatId === cur.id); v.setState({ tab: 'dash', dashChat: cur && (a || cur.recipe || !cur.project_id) ? cur.id : null, dashProj: cur ? (cur.project_id || 'loose') : s.dashProj }); v.loadAuftraege(); },
    ...v.dashReal(),
    // Im Reiter Stand treten die Übersichtskarten zurück, damit nur die Slice Liste steht. Der Reiter gehört zum Dashboard, nicht zum Chat.
    ...(sliceAktiv ? { dNone: false, dProjView: false, dChatView: false } : {}), sliceAktiv, sliceReiter: dash ? React.createElement(DashReiter, { aktiv: sliceAktiv ? 'stand' : 'uebersicht', pick: (k: string) => v.setState({ dashReiter: k, dashChat: k === 'stand' ? null : s.dashChat, ...(k === 'stand' && s.dashProj === 'loose' && cur && cur.project_id ? { dashProj: cur.project_id } : {}) }) }) : null, sliceView: sliceAktiv ? React.createElement(Stand, { key: 'stand-' + (sliceProj || 'none'), projectId: sliceProj, projects: projects.map((p) => ({ id: p.id, name: p.name })), onPick: (id: string) => v.setState({ dashProj: id }), notify: (m: string) => v.notify(m) }) : null,
    gitProj: pr ? pr.name : 'Lose Chats',
    // Die Vorhabenübersicht gehört zum Projekt: in der Projektübersicht alle Projekte, bei gewähltem Projekt nur dieses, bei einem Chat oder losen Chats gar nicht
    planSummary: s.dashChat || s.dashProj === 'loose' || sliceAktiv ? null : React.createElement(PlanSummary, { key: 'plan-summary', projectId: s.dashProj || null,
      onOpen: (pid) => api('/api/projects/' + pid + '/verlauf', { body: {} }).then((r) => { const go = () => { v.select(r.chatId); v.setState({ tab: 'chat', actOpen: true, rightTab: 'plan' }); }; if (v.data.chats[r.chatId]) go(); else v.loadState().then(go); }).catch((e) => v.notify(e.message)) }),
    laufPanel: React.createElement(LaufPanel, { key: 'lauf-' + (pr ? pr.id : 'none'), projectId: pr ? pr.id : null, looseChats: Object.values(d.chats).filter((c: any) => !c.project_id && !c.lauf && !c.verlauf && !c.deleted_at).sort((a: any, b: any) => String(b.updated || b.created || '').localeCompare(String(a.updated || a.created || ''))).slice(0, 12).map((c: any) => ({ id: c.id, titel: c.title, laeuft: c.status === 'run' })), onOpen: (id: string) => { v.select(id); v.setState({ tab: 'chat' }); },
      runChats: pr ? Object.fromEntries(Object.values(d.chats).filter((c: any) => c.lauf && c.project_id === pr.id && !c.deleted_at).sort((a: any, b: any) => String(a.created).localeCompare(String(b.created))).map((c: any) => [String(c.lauf), c.id])) : {},
      onVerlauf: (nr: string) => { if (!pr) return; api('/api/projects/' + pr.id + '/verlauf', { body: {} }).then((r: any) => { const go = () => { v.select(r.chatId); v.setState({ tab: 'chat', jump: 'Nr. ' + nr }); }; if (v.data.chats[r.chatId]) go(); else v.loadState().then(go); }).catch((e: any) => v.notify(e.message)); } }),
    planPanel: React.createElement(PlanPanel, { key: 'plan-' + (pr ? pr.id : 'none'), onClose: () => v.setState({ actOpen: false }), projectId: pr ? pr.id : null, projekte: projects.map((p: any) => ({ id: p.id, name: p.name })), onOpenBrowser: () => v.setState({ actOpen: true, rightTab: 'browser' }), onOpenDash: () => { const a = cur && (d.auftraege || []).find((x) => x.chatId === cur.id); v.setState({ tab: 'dash', dashChat: cur && (a || cur.recipe || !cur.project_id) ? cur.id : null, dashProj: cur ? (cur.project_id || 'loose') : s.dashProj }); v.loadAuftraege(); }, chatId: cur && pr && cur.project_id === pr.id ? cur.id : null, notify: (m) => v.notify(m), onOpenChat: (id, anchor) => { v.select(id); if (anchor) v.setState({ jump: anchor }); }, runChats: pr ? Object.fromEntries(Object.values(d.chats).filter((c) => c.lauf && c.project_id === pr.id && !c.deleted_at).sort((a, b) => String(a.created).localeCompare(String(b.created))).map((c) => [String(c.lauf), c.id])) : {} }),
    previewPanel: React.createElement(PreviewPanel, { key: 'prev-' + (pr ? pr.id : 'none'), projectId: pr ? pr.id : null, notify: (m) => v.notify(m) }),
    // Artefakte hängen am Chat, nicht am Projekt: sie entstehen im Gespräch und werden aus dem Verlauf gelesen.
    artefaktPanel: React.createElement(ArtefaktPanel, { key: 'ak-' + (cur ? cur.id : 'none'), chatId: cur ? cur.id : null, projektId: cur && cur.project_id ? cur.project_id : null, events: d.events, want: s.akKey || null, notify: (m) => v.notify(m), setDraft: (t) => { if (cur) v.setDraft(cur.id, t); } }),
    netzPanel: React.createElement(NetzPanel, { key: 'netz-' + (pr ? pr.id : 'none'), projectId: pr ? pr.id : null, notify: (m) => v.notify(m) }),
    // Der Leser für Dokumente und Vorhabenkarten sitzt als eigener Reiter im Seitenbereich
    docLeser: React.createElement(DocLeser, { key: 'leser-' + (s.docArt === 'karte' ? 'k' : 'd') + '-' + String(s.docZiel || ''), art: s.docArt || 'doc', ziel: String(s.docZiel || ''), projekt: s.docProjekt || null }),
    filesPanel: React.createElement(FilesPanel, { key: 'files-' + (pr ? pr.id : 'none'), projectId: pr ? pr.id : null, notify: (m) => v.notify(m) }),
    gitPanel: React.createElement(GitPanel, { key: pr ? pr.id : 'none', projectId: pr ? pr.id : null, chatId: cur && pr && cur.project_id === pr.id ? cur.id : null, notify: (m) => v.notify(m), openDash: () => { const a = cur && (d.auftraege || []).find((x) => x.chatId === cur.id); v.setState({ tab: 'dash', dashChat: cur && (a || cur.recipe || !cur.project_id) ? cur.id : null, dashProj: cur ? (cur.project_id || 'loose') : s.dashProj }); v.loadAuftraege(); } }),
    // Kopf des Chats
    cur: curV,
    // Verlauf
    transcript: React.createElement(Transcript, {
      anchors: cur && cur.verlauf ? verlaufAnchors(d.events) : null, jump: s.jump || null, onJumped: () => v.setState({ jump: null }), projektId: cur ? cur.project_id : null,
      uebergabe: cur && cur.project_id && !cur.verlauf && !cur.lauf ? {
        notieren: (t) => api('/api/projects/' + cur.project_id + '/plan/ideen', { body: { text: t.slice(0, 4000), chat: cur.id } }).then(() => { v.notify('Im Notizheft notiert'); window.dispatchEvent(new CustomEvent('webui-plan', { detail: cur.project_id })); }).catch((e) => v.notify(e.message)),
        einschaetzen: (t) => { v.setState({ actOpen: true, rightTab: 'plan' }); setTimeout(() => window.dispatchEvent(new CustomEvent('webui-einschaetzen', { detail: { projectId: cur.project_id, text: t.slice(0, 8000) } })), 150); },
      } : null,
      // Einspielen: im Projekt-Chat fest an dessen Ordner gebunden, im losen Chat wird der Entwicklungsstand gewählt
      einspielen: cur ? { projektId: cur.project_id || '', notify: (m: string) => v.notify(m) } : null,
      // Artefakt: der Chat liefert eine Vorschau, die Karte darunter öffnet sie im Reiter Artefakte
      artefakt: { open: (key: string) => v.setState({ actOpen: true, rightTab: 'ak', akKey: key }) },
      showThinking: denken(s.thinkingOn), altAnsicht: !!(cur && (cur.verlauf || cur.lauf)), verlaufAnsicht: !!(cur && cur.verlauf),
      // Ohne Goose Sitzung gibt es keinen Verlauf zu laden: dann steht dort der leere Zustand statt eines Ladehinweises
      // Abgeschickte Nachrichten, die Goose noch nicht aufgegriffen hat: Sie erscheinen unter dem Verlauf als «wartet auf Verarbeitung»
      // Wartende Nachrichten: Die Warteschlange ist hier die Wahrheit. Was dort liegt, ist noch nicht beim Agenten und
      // steht als Karte im Verlauf, und zwar jede Nachricht einzeln. Dazu kommen Karten mit dem Stand «eingefügt»
      // oder «Durchgang gestartet», die zeigen, dass eine Nachricht schon unterwegs ist.
      wartend: cur ? (() => {
        const u = buildTranscript(d.events).items.filter((i) => i.kind === 'user');
        // Abgleich über Text und Zeitstempel: Die Zahl der Nutzernachrichten sinkt, sobald der Server alte Ereignisse
        // abschneidet (Grenze 5000), und taugt dann nicht mehr. Nachträglich gefundene Nachrichten haben keinen
        // Zähler, sie werden nur über den Zeitstempel zugeordnet. Die Toleranz ist absichtlich klein (1,5 s):
        // eine wartende Nachricht gilt nur dann als gelesen, wenn der Verlaufseintrag NACH ihr entstanden ist.
        // Sonst verschluckt eine zweite gleiche Nachricht («ok», «weiter») die erste Fundstelle und die Karte
        // der noch wartenden Nachricht bliebe unsichtbar.
        const gelesen = (t: string, ts: number) => u.some((i, k) => String(i.text).trim() === String(t).trim() && ((i as any).ts ? (i as any).ts >= ts - 1500 : k >= 1e9));
        const liste: any[] = []; const ids = new Set<string>();
        for (const n of (v.warteschlange ? v.warteschlange.liste(cur.id) : [])) {
          if (gelesen(n.text, n.ts)) continue;
          ids.add(n.id); liste.push({ id: n.id, text: n.text, ts: n.ts, ab: 0 });
        }
        for (const w of ((s.wartet || {})[cur.id] || [])) {
          if (!w.weg || ids.has(w.id) || Date.now() - w.ts > 86400000) continue;
          /* Der Agent hat nach dem Abschicken wieder etwas getan: die Nachricht ist gelesen, die Karte kann weg */
          if (d.events.some((e: any) => (Number(e.ts) || 0) > w.ts && (e.sessionUpdate === 'agent_message_chunk' || e.sessionUpdate === 'tool_call'))) continue;
          if (gelesen(w.text, w.ts)) continue;
          liste.push(w);
        }
        return liste.sort((a, b) => a.ts - b.ts);
      })() : [],
      onWartenSofort: (id: string) => { void v.wartenSofort(id); },
      onWartenLoeschen: (id: string) => { v.wartenLoeschen(id); },
      onWartenUnterbrechen: (id: string) => { void v.wartenUnterbrechen(id); },
      items: buildTranscript(d.events).items, hasChat: !!cur, loading: !!d.loadingChat && !!(cur && cur.session_id), creating: !!(cur && cur.creating), isLoose: !!cur && !cur.project_id, isRecipe: false, folder: cur ? cur.folder : '',
      // Dieselbe Karte über der Eingabe auch am Ende des Verlaufs: Kleine Bildschirme zeigen sie dort im Chat, große wie bisher über der Eingabe (gesteuert in styles.css).
      unten: () => werte.dock,
      permission: curLive.permission, rueckfrage: (curLive as any).rueckfrage || null, onRueckfrage: (id: string, antworten: any[]) => api('/api/chats/' + cur.id + '/rueckfrage', { body: { id, antworten } }).then(() => undefined).catch((e) => v.notify(e.message)), error: curLive.error, running: !!(cur && cur.running), actSel: s.actSel, actOpen: s.actOpen,
      onChip: (id) => { const sb = (d.subs || []).find((x) => x.toolCallId === id); if (sb) { v.setState({ actOpen: true, rightTab: 'act' }); v.pickAgent(sb.sid); } else v.setState({ actOpen: true, rightTab: 'act', actSel: id, actFilter: 'alle', actAgent: null }); },
      onPerm: (optionId) => api('/api/chats/' + cur.id + '/permission', { body: { rid: curLive.permission.rid, optionId } }).catch((e) => v.notify(e.message)),
      // Wiederholen nach einem Fehler: dieselbe Nachricht neu ausführen, ohne sie ein zweites Mal in den Chat zu schreiben
      // Die Position wird zusätzlich von hinten gezählt (vonHinten). Vorne kürzt der Server den Verlauf bei 5000
      // Ereignissen, damit wandert eine Position von vorne; von hinten bleibt sie gleich.
      onRetry: () => { const t = lastUser(); if (!t || !cur) return; const n = buildTranscript(d.events).items.filter((i) => i.kind === 'user').length; api('/api/chats/' + cur.id + '/rewind', { body: { index: n - 1, vonHinten: 0, original: t, text: t } }).catch((e) => v.notify(e.message)); },
      onCopy: (t) => { try { navigator.clipboard.writeText(t); } catch {} },
      now: d.now,
      onRewind: (index, original, text) => {
        if (!cur) return;
        const n = buildTranscript(d.events).items.filter((i) => i.kind === 'user').length; const spaeter = n - 1 - index;
        // Liegt später noch Verlauf, darf er nie stillschweigend verschwinden: nur als Zweig, der Hauptchat bleibt unverändert
        if (spaeter > 0) {
          if (index < 1) { v.notify('Die erste Nachricht lässt sich nicht ersetzen, ohne den ganzen Verlauf zu löschen. Lege dafür einen neuen Chat an.'); return; }
          if (!window.confirm('Ab dieser Nachricht gibt es noch ' + spaeter + ' weitere Nachricht' + (spaeter > 1 ? 'en' : '') + '. Der Verlauf im Hauptchat bleibt unverändert und wird NICHT gelöscht.\n\nOK: als Zweig (neuer Chat) ab hier fortsetzen.\nAbbrechen: nichts tun.')) return;
          api('/api/chats/' + cur.id + '/branch', { body: { index, vonHinten: spaeter, original, text, run: true } })
            .then((r) => { d.chats[r.chat.id] = r.chat; v.select(r.chat.id); v.notify('Zweig angelegt, der Hauptchat ist unverändert'); })
            .catch((e) => v.notify(e.message));
          return;
        }
        api('/api/chats/' + cur.id + '/rewind', { body: { index, vonHinten: spaeter, original, text } }).catch((e) => v.notify(e.message));
      },
      onBranch: (index, original, text, run) => {
        if (!cur) return;
        const vonHinten = buildTranscript(d.events).items.filter((i) => i.kind === 'user').length - 1 - index;
        api('/api/chats/' + cur.id + '/branch', { body: { index, vonHinten, original, text, run } })
          .then((r) => { d.chats[r.chat.id] = r.chat; if (!run) v.setDraft(r.chat.id, text); v.select(r.chat.id); v.notify('Zweig angelegt'); })
          .catch((e) => v.notify(e.message));
      }
    }),
    dialogs: React.createElement(Dialogs, {
      recipe: curLive.recipeParams ? { req: curLive.recipeParams, projectFolder: pr ? pr.folder : null } : null,
      onRecipe: (rid, values) => api('/api/chats/' + cur.id + '/recipe-params', { body: values ? { rid, values } : { rid, cancel: true } }).catch((e) => v.notify(e.message)),
      rename: d.renaming ? { kind: d.renaming.kind, title: d.renaming.title, text: d.renaming.text } : null,
      picker: d.picker ? { description: d.picker.description, start: d.picker.start } : null,
      onPicker: (folder) => { const r = d.picker; d.picker = null; v.touch(); if (r) r.resolve(folder); },
      onRename: (text) => {
        const r = d.renaming; d.renaming = null; v.touch();
        if (!text || !r) return;
        const url = r.kind === 'project' ? '/api/projects/' + r.id : '/api/chats/' + r.id;
        const body = (t) => (r.kind === 'project' ? { name: t } : { title: t });
        api(url, { method: 'PATCH', body: body(text) }).then(() => { if (r.title && r.title !== text) pushUndo('Umbenennen in „' + text + '“', () => api(url, { method: 'PATCH', body: body(r.title) })); }).catch((e) => v.notify(e.message));
      }
    }),
    pageBody: React.createElement(Pages, { tab: s.tab, recipes: d.recipes, projects: projects.map((x) => ({ id: x.id, name: x.name })), projectId: pr ? pr.id : null, chatId: cur ? cur.id : null, chatReady: !!(cur && cur.session_id), notify: (t) => v.notify(t), pick: (x, st) => v.pick(x, st), gooseVersion: d.goose && d.goose.version ? 'Version ' + d.goose.version : '', stub: s.settingsStub, stubZ: s.settingsZ, onStubDone: () => v.setState({ settingsStub: '' }), onNav: (t: string) => v.setState({ tab: t }) }),
    // Eingabe
    stWork: st === 'run', stWait: st === 'approval', stErr: st === 'error', stDone: st === 'done', stIdle: st === 'idle',
    runFor: curLive.promptStart ? mmss(d.now - curLive.promptStart) : '0:00',
    ...(() => { const its = buildTranscript(d.events).items; const pu = workPulse(its, d.events, d.now); return { workVerb: workVerb(its[its.length - 1]), workHint: pu.hint, workColor: pu.tone === 'err' ? 'var(--err)' : pu.tone === 'warn' ? 'var(--warn)' : 'var(--acc)' }; })(),
    stopWork: () => cur && api('/api/chats/' + cur.id + '/cancel', { body: {} }).catch((e) => v.notify(e.message)),
    retryRun: () => { const t = lastUser(); if (!t || !cur) return; const n = buildTranscript(d.events).items.filter((i) => i.kind === 'user').length; api('/api/chats/' + cur.id + '/rewind', { body: { index: n - 1, vonHinten: 0, original: t, text: t } }).catch((e) => v.notify(e.message)); },
    doSend: () => v.send(),
    anhaenge: cur ? ((s.anh || {})[cur.id] || []).map((a, i) => ({ name: a.name, url: a.url, bild: !!a.url, remove: () => v.setState({ anh: { ...(s.anh || {}), [cur.id]: ((s.anh || {})[cur.id] || []).filter((_, k) => k !== i) } }) })) : [],
    onPaste: (e) => { const fs = Array.from(e.clipboardData?.files || []); if (fs.length) { e.preventDefault(); v.addFiles(fs); } },
    pickFiles: () => v.pickFiles(),
    ncName: s.ncName || '', setNcName: (e) => v.setState({ ncName: e.target.value }),
    // Leiste über dem Eingabefeld, nur im Arbeitsverlauf: die zuletzt geschickte eigene Nachricht mit Zeitpunkt,
    // Vorhaben und Aufnahme. Fehlt der Laufzeitzustand (etwa nach einem Neustart des Backends), stammt der Text aus
    // dem Protokoll; Zuordnung und Status kennt dann nur der Server, darum steht dort «aus dem Protokoll».
    letzteEingabeBar: (() => {
      if (!cur || !cur.verlauf) return null;
      const le = (curLive as any).letzteEingabe || null;
      let e = le ? { text: String(le.text || ''), ts: Number(le.ts) || 0, vorhaben: le.vorhaben || null, status: le.status, hinweis: le.hinweis || '' } : null;
      if (!e) {
        const u: any = buildTranscript(d.events).items.filter((i: any) => i.kind === 'user' && i.text).pop();
        if (!u) e = null;
        else e = { text: String(u.text), ts: Number(u.ts) || 0, vorhaben: null, status: 'unbekannt', hinweis: 'Aus dem Protokoll gelesen. Wie sie verarbeitet wurde, hält die App erst für Nachrichten seit dem letzten Start fest.' };
      }
      // Steckt die Nachricht noch in der Warteschlange, steht sie hier, nicht im Verlauf.
      const wq: any = ((s.wartet || {})[cur.id] || []).slice(-1)[0];
      if (wq && (!e || Number(wq.ts) > Number(e.ts))) e = { text: String(wq.text || ''), ts: Number(wq.ts) || 0, vorhaben: e ? e.vorhaben : null, status: 'unterwegs', hinweis: 'Noch in der Warteschlange. Sie wird beim nächsten Abholen an den Ablauf gegeben und erscheint danach hier mit dem Vermerk, wie sie aufgenommen wurde.' };
      if (!e) return null;
      return React.createElement(LetzteEingabe, { key: 'le-' + e.ts, eintrag: e, jetzt: d.now || Date.now() });
    })(),
    draft: cur ? v.getDraft(cur.id) : '', setDraft: (e) => { if (cur) v.setDraft(cur.id, e.target.value); },
    rec: !!s.rec, toggleRec: () => v.toggleRecording(),
    recBar: s.rec || s.transcribing ? React.createElement(DiktatLeiste, { rec: !!s.rec, ms: d.now - (s.recStart || d.now), onCancel: () => v.cancelRecording(), onDone: () => v.toggleRecording() }) : null,
    recHide: s.rec || s.transcribing ? 'display:none;' : '',
    // Symbole der rechten Leiste: Reihenfolge per Ziehen ändern, gemerkt im Browser
    railOrd: (k: string) => 'order:' + railReihenfolge(s.railOrder).indexOf(k) + ';',
    railKeys: (side: string) => { const m = s.railSide || railSeiten(); return railReihenfolge(s.railOrder).filter((x: string) => (m[x] === 'left' ? 'left' : 'right') === side); },
    railZone: (side: string) => ({
      onDragOver: (e: any) => { if (s.railDrag) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } },
      onDrop: (e: any) => {
        e.preventDefault(); const von = s.railDrag; if (!von) return;
        const m = { ...(s.railSide || railSeiten()), [von]: side }; const l = railReihenfolge(s.railOrder).filter((x: string) => x !== von); l.push(von);
        try { localStorage.setItem('railSide', JSON.stringify(m)); localStorage.setItem('railOrder', JSON.stringify(l)); } catch { /* ohne Merken */ }
        v.setState({ railSide: m, railOrder: l, railDrag: null });
      },
    }),
    railDnD: (k: string) => ({
      onDragStart: (e: any) => { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', k); } catch { /* */ } v.setState({ railDrag: k }); },
      onDragOver: (e: any) => { if (s.railDrag && s.railDrag !== k) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } },
      onDrop: (e: any) => {
        e.preventDefault(); e.stopPropagation(); const von = s.railDrag; if (!von || von === k) return;
        const m = { ...(s.railSide || railSeiten()) }; m[von] = m[k] === 'left' ? 'left' : 'right';
        const l = railReihenfolge(s.railOrder).filter((x: string) => x !== von); l.splice(l.indexOf(k) + (railReihenfolge(s.railOrder).indexOf(von) < railReihenfolge(s.railOrder).indexOf(k) ? 1 : 0), 0, von);
        try { localStorage.setItem('railOrder', JSON.stringify(l)); localStorage.setItem('railSide', JSON.stringify(m)); } catch { /* ohne Merken */ } v.setState({ railOrder: l, railSide: m, railDrag: null });
      },
      onDragEnd: () => v.setState({ railDrag: null }),
    }),
    dock: (() => {
      if (!cur) return null;
      const its = buildTranscript(d.events).items;
      // Fragen-Karte und Fertig-Block haengen an der letzten inhaltlichen Nachricht, nicht am letzten Eintrag:
      // nach der Antwort trifft oft noch ein Denk-Baustein oder ein Werkzeugschritt ein, und dann bliebe der Kasten unsichtbar.
      const li = [...its].reverse().find((x) => x.kind === 'agent' || x.kind === 'user' || x.kind === 'error');
      let frage: any = null;
      if (st !== 'run' && li && li.kind === 'agent' && !(s.frageWeg || {})[li.id]) { const fr = parseFragen(li.text); if (fr.length) frage = { id: li.id, fragen: fr }; }
      const perm = curLive.permission || null; const rf = (curLive as any).rueckfrage || null; const ak = (curLive as any).aktion || null;
      const fertig = (cur as any).eigenerZweig && st !== 'run' && !(s.fertigWeg || {})[cur.id + ':' + (li ? li.id : '')]
        ? React.createElement(FertigBlock, { chatId: cur.id, refresh: String(cur.status) + ':' + (li ? li.id : ''), notify: (m: string) => v.notify(m),
            onClose: () => v.setState({ fertigWeg: { ...(s.fertigWeg || {}), [cur.id + ':' + (li ? li.id : '')]: true } }),
            onGit: () => v.setState({ actOpen: true, rightTab: 'git' }),
            onUebernommen: (selbst: boolean) => { v.setState({ fertigWeg: { ...(s.fertigWeg || {}), [cur.id + ':' + (li ? li.id : '')]: true } }); v.notify(selbst ? 'Übernommen. Zum Einspielen den Reiter Einspielen öffnen.' : 'Übernommen.'); } })
        : null;
      // Unterbrochen: ein Neustart hat den Durchgang abgerissen. Der Chat bleibt angehalten, bis der Nutzer entscheidet.
      const un = (curLive as any).unterbrochen || null;
      const unSchluessel = un ? cur.id + ':' + un.at : '';
      const unterbrochen = un && !(s.unterbrochenWeg || {})[unSchluessel] ? { chatId: cur.id, u: un } : null;
      if (!perm && !ak && !rf && !frage && !fertig && !unterbrochen) return null;
      return React.createElement(Dock, {
        fertig,
        unterbrochen, notify: (m: string) => v.notify(m),
        onUnterbrochenWeg: () => { if (un) v.setState({ unterbrochenWeg: { ...(s.unterbrochenWeg || {}), [unSchluessel]: true } }); },
        perm, onPerm: (optionId: string) => api('/api/chats/' + cur.id + '/permission', { body: { rid: perm.rid, optionId } }).catch((e: any) => v.notify(e.message)),
        rueckfrage: rf, onRueckfrage: (id: string, antworten: any[]) => api('/api/chats/' + cur.id + '/rueckfrage', { body: { id, antworten } }).catch((e: any) => v.notify(e.message)),
        aktion: ak, onAktion: (id: string, option: string, text?: string) => api('/api/chats/' + cur.id + '/aktion', { body: { id, option, text } }).catch((e: any) => v.notify(e.message)),
        frage, onFrage: (text: string) => { v.setState({ frageWeg: { ...(s.frageWeg || {}), [frage.id]: true } }); api('/api/chats/' + cur.id + '/prompt', { body: { text } }).catch((e: any) => v.notify(e.message)); },
        onFrageWeg: (id: string) => v.setState({ frageWeg: { ...(s.frageWeg || {}), [id]: true } }),
      });
    })(),
    micStyle: 'width:34px;height:34px;border:0;border-radius:9px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;' + (s.rec ? 'background:var(--pan2);color:var(--acc);' : 'background:transparent;color:var(--mu);') + (s.transcribing ? 'opacity:.5;' : ''),
    // Enter macht eine neue Zeile, Shift+Enter (oder Strg+Enter) schickt sofort ab, auch während der Agent arbeitet
    promptKey: (e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.shiftKey || e.ctrlKey || e.metaKey)) { e.preventDefault(); v.send(true); } },
    promptPh: cur && v.warteschlange && v.warteschlange.anzahl(cur.id) ? v.warteschlange.anzahl(cur.id) + (v.warteschlange.anzahl(cur.id) === 1 ? ' Nachricht wartet' : ' Nachrichten warten') + ' auf Zustellung, Shift+Enter stellt sofort zu' : !cur ? 'Kein Chat ausgewählt' : cur.verlauf ? (((d.laeufe || {})[cur.project_id] || {}).zustand === 'wartet' ? 'Der Ablauf wartet auf deine Antwort' : 'Keine offene Rückfrage. Für Gespräche den Hauptchat öffnen.') : cur.running ? 'Ergänzung zum laufenden Durchgang' : 'Nachricht an Goose',
    models, modelName: modelOpt ? String((modelOpt.options.find((o) => o.value === modelOpt.currentValue) || {}).name || modelOpt.currentValue).replace(/^rolle-/, '') : 'Modell',
    toggleModel: () => { if (models.length === 0) { v.notify(modelHint); return; } const o = !s.modelOpen; v.setState({ modelOpen: o, modelAdd: false, menu: null, pmenu: null }); if (o) api('/api/rollen').then((r) => v.setState({ rollenListe: r.rollen })).catch(() => {}); },
    kontextBalken: curLive.kontext ? React.createElement(KontextBalken, { k: curLive.kontext }) : null,
    // Automodus ist kein eigener Schalter mehr, sondern die Summe der Punkte: alles an heißt, der Lauf kommt ohne
    // Nachfrage und ohne Unterbrechung durch, auch über Nacht. Jeder Punkt ist einzeln einstellbar.
    automodusOn: !!d.ohneFragen && d.stups !== false && d.autoMerge !== false,
    automodusOpen: !!s.automodusOpen,
    automodusTitel: 'Automodus: was einen Lauf unterbricht oder durchlaufen lässt',
    toggleAutomodusMenu: () => v.setState({ automodusOpen: !s.automodusOpen, modelOpen: false, modeOpen: false, extOpen: false, menu: null, pmenu: null }),
    automodusSchalter: [
      { id: 'ohneFragen', titel: 'Ohne Rückfragen durchlaufen', an: !!d.ohneFragen, text: 'An: der Agent entscheidet alle Fragen selbst und hält nicht an. Aus: er fragt nach, wenn die Antwort das Ergebnis, die Kosten oder die Sicherheit wesentlich ändert; die Frage erscheint im Chat und im Arbeitsverlauf immer als Karte.', aus: 'Nachfragen, wenn der Agent unsicher ist' },
      { id: 'stups', titel: 'Anstupshelfer', an: d.stups !== false, text: 'An: nach einem Verbindungsverlust oder nach dem Einspielen läuft ein unterbrochener Chat von selbst weiter. Aus: er bleibt stehen und zeigt nur einen Hinweis.', aus: 'einen Chat, der nach einem Verbindungsverlust stehen bleibt' },
      { id: 'autoMerge', titel: 'Nach dem Lauf zusammenführen', an: d.autoMerge !== false, text: 'An: ein fertiger, geprüfter Lauf wird von selbst in den Hauptzweig zusammengeführt. Eingespielt wird die App weiterhin nur auf deine Anweisung. Aus: es wird nur committet.', aus: 'einen fertigen Lauf, der auf deine Anweisung zum Zusammenführen wartet' },
      { id: 'ueberwacher', titel: 'Überwacher', an: !!d.ueberwacher, text: 'An: bleibt ein Vorhaben im Arbeitsverlauf stehen, sieht ein zweites Modell von außen auf Auftrag, Abnahmekriterien, Verlauf und Protokoll. Es fragt zuerst, ob das Vorhaben so überhaupt erfüllbar ist, und benennt dann, wo der Fehler sitzt: am Auftrag, an den Kriterien, am Umsetzer, am Prüfer oder am Zuschnitt. Danach bessert es nach, schneidet anders, schaltet den Prüfer für dieses eine Vorhaben ab oder lässt liegen. Abschalten ist für den Fall da, dass der Prüfer etwas durchsetzen will, das so nicht prüfbar ist (etwa ein Befehl, der in dieser Umgebung nicht laufen kann): die Arbeit wird dann übernommen und als ungeprüft geführt, der Lauf macht weiter. Liegen lassen heißt nicht überspringen: was darauf aufbaut, wird mit gesperrt, bis du entscheidest. Eingreifen darf es so oft, wie es eine neue Ursache mit einem neuen Beleg benennt; derselbe Rat noch einmal lässt das Vorhaben liegen. Aus: der Lauf wiederholt oder verwirft wie bisher.', aus: 'einen stockenden Lauf, den niemand von außen ansieht' },      { id: 'ueberwacher', titel: 'Überwacher', an: !!d.ueberwacher, text: 'An: bleibt ein Vorhaben im Arbeitsverlauf stehen, sieht ein zweites Modell von außen auf Auftrag, Abnahmekriterien, Verlauf und Protokoll. Es fragt zuerst, ob das Vorhaben so überhaupt erfüllbar ist, und benennt dann, wo der Fehler sitzt: am Auftrag, an den Kriterien, am Umsetzer, am Prüfer oder am Zuschnitt. Danach bessert es nach, schneidet anders, schaltet den Prüfer für dieses eine Vorhaben ab oder lässt liegen. Abschalten ist für den Fall da, dass der Prüfer etwas durchsetzen will, das so nicht prüfbar ist (etwa ein Befehl, der in dieser Umgebung nicht laufen kann): die Arbeit wird dann übernommen und als ungeprüft geführt, der Lauf macht weiter. Liegen lassen heißt nicht überspringen: was darauf aufbaut, wird mit gesperrt, bis du entscheidest. Eingreifen darf es so oft, wie es eine neue Ursache mit einem neuen Beleg benennt; derselbe Rat noch einmal lässt das Vorhaben liegen. Aus: der Lauf wiederholt oder verwirft wie bisher.', aus: 'einen stockenden Lauf, den niemand von außen ansieht' },
      { id: 'koordWache', titel: 'Koordinator anstupsen', an: !!(d as any).koordWache, text: 'An: wird ein vom Koordinator geleiteter Chat fertig, erfährt er davon und sieht nach, was daraus geworden ist – unabhängig von der Uhrzeit, auch nachts. Ob er neue Chats starten darf, entscheidet der Modus am Projekt. Aus: er sieht erst nach, wenn du mit ihm sprichst.', aus: 'einen fertigen Chat, von dem der Koordinator nichts erfährt, solange du ihn nicht ansprichst' },
    ],
    automodusStatus: (() => {
      const off = [
        !d.ohneFragen ? 'Nachfragen, wenn der Agent unsicher ist' : '',
        d.stups === false ? 'einen Chat, der nach einem Verbindungsverlust stehen bleibt' : '',
        d.autoMerge === false ? 'einen fertigen Lauf, der auf deine Anweisung zum Zusammenführen wartet' : '',
      ].filter(Boolean);
      // Der Überwacher unterbricht nichts, deshalb steht er nicht in dieser Liste. Fehlt er, sagt der Satz, was dann gilt.
      const ohneW = d.ueberwacher ? '' : ' Ohne Überwacher sieht bei einem stockenden Lauf niemand von außen hin; er wird nur wiederholt oder liegen gelassen.';
      const ohneK = (d as any).koordWache ? '' : ' Der Koordinator wird nicht angestupst: er sieht erst nach, wenn du mit ihm sprichst.';
      return (off.length === 0 ? 'Alles an: ein Lauf kommt ohne Nachfrage und ohne Unterbrechung durch, auch über Nacht.' : 'Unterbrochen wird der Lauf durch: ' + off.join('; ') + '.') + ohneW + ohneK;
    })(),
    automodusKlick: (id: string) => {
      const vorher = id === 'ohneFragen' ? !!d.ohneFragen : id === 'stups' ? d.stups !== false : id === 'ueberwacher' ? !!d.ueberwacher : id === 'koordWache' ? !!(d as any).koordWache : d.autoMerge !== false;
      const an = !vorher;
      api('/api/settings', { method: 'PUT', body: { [id]: an } })
        .then(() => { (d as any)[id] = an; v.touch(); v.notify((id === 'ohneFragen' ? (an ? 'Ohne Rückfragen ' : 'Mit Rückfragen ') : id === 'stups' ? 'Anstupshelfer ' : id === 'ueberwacher' ? 'Überwacher ' : id === 'koordWache' ? 'Koordinator anstupsen ' : 'Zusammenführen nach dem Lauf ') + (an ? 'an' : 'aus')); })
        .catch((e: any) => v.notify(e.message));
    },
    showModel: !(cur && cur.verlauf),
    modelOff: !modelOpt, modelHint,
    extText: d.ext ? 'Erweiterungen ' + d.ext.filter((x) => x.active).length + '/' + d.ext.length : 'Erweiterungen',
    extOpen: !!s.extOpen && !!cur && !!cur.session_id, toggleExt: () => { const o = !s.extOpen; v.setState({ extOpen: o, modeOpen: false, modelOpen: false, menu: null, pmenu: null }); if (o) v.loadExt(); },
    extOptions: (d.ext || []).map((x) => ({
      name: x.name, on: x.active, mark: x.active ? '●' : '○',
      pick: () => { api('/api/chats/' + cur.id + '/extensions', { body: { key: x.key, active: !x.active } }).then(() => v.loadExt()).catch((e) => v.notify(e.message)); },
      style: 'display:block;width:100%;text-align:left;padding:7px 10px;border:0;border-radius:7px;cursor:pointer;color:' + (x.active ? 'var(--tx)' : 'var(--mu)') + ';background:transparent;'
    })),
    modeText: mode ? 'Modus: ' + mode : 'Modus unbekannt',
    modeOpen: !!s.modeOpen && !!curLive.modes, toggleMode: set({ modeOpen: !s.modeOpen && !!curLive.modes, modelOpen: false, menu: null, pmenu: null }),
    modeOptions: curLive.modes ? curLive.modes.availableModes.map((m) => ({
      name: MODE[m.id] || m.name, desc: m.description || '', on: m.id === curLive.modes.currentModeId,
      pick: () => { v.setState({ modeOpen: false }); api('/api/chats/' + cur.id + '/mode', { body: { modeId: m.id } }).catch((e) => v.notify(e.message)); },
      style: 'display:block;width:100%;text-align:left;padding:7px 10px;border:0;border-radius:7px;cursor:pointer;color:var(--tx);background:' + (m.id === curLive.modes.currentModeId ? 'var(--bg)' : 'transparent') + ';'
    })) : [],
    // Aktivität
    // Der Zähler am Reitersymbol zeigt nur, was seit dem letzten Blick in den Reiter dazukam. Solange der
    // Reiter offen ist, steht er auf null, damit er nicht endlos hochläuft.
    actCount: actNeu, actSummary: timeline.filter((x) => x.k === 'tool').length + (timeline.filter((x) => x.k === 'tool').length === 1 ? ' Schritt' : ' Schritte') + (klarAb ? ' (Anzeige geleert)' : ''),
    actRev, actRevText: actRev ? 'Neueste oben, Klick: älteste oben' : 'Älteste oben, Klick: neueste oben',
    toggleActRev: () => { lsRevSet(!actRev); v.setState({ actRev: !actRev }); },
    actClear: () => v.setState({ actClear: { ...(s.actClear || {}), [klarKey]: (agentSel ? (d.subEv || []).length : d.events.length) }, actSel: null }),
    actUnclear: () => v.setState({ actClear: { ...(s.actClear || {}), [klarKey]: 0 } }), actCleared: klarAb > 0,
    acts, actFilters, actAgents, hasActAgents: actAgents.length > 0, thinkingOn: denken(s.thinkingOn), toggleThinking: () => { const an = denken(s.thinkingOn); lsDenkenSet(!an); v.setState({ thinkingOn: !an }); },
    curPath: cur ? cur.folder : '',
    // Neuer Chat im Projekt
    ncTitle: 'Neuer Chat in ' + (ncP ? ncP.name : 'Projekt'), ncProj: ncId, ncLocked,
    ncOptions: projects.map((p) => ({ id: p.id, name: p.name, on: p.id === ncId })),
    setNcProj: (e) => v.setState({ ncProj: e.target.value }),
    ncFolder: ncP ? ncP.folder : '',
    openModal: set({ modal: true, ncName: '', useRecipe: false, ncBranch: false, ncProj: pr ? pr.id : (projects[0] || {}).id }),
    useRecipe, noRecipeInfo: !useRecipe, startNc, startBlocked: blocked,
    ncBranch: !!s.ncBranch, toggleBranch: set({ ncBranch: !s.ncBranch }),
    startStyle: 'padding:8px 14px;border:0;border-radius:9px;font-size:13px;font-weight:500;' + (blocked ? 'background:var(--pan2);color:var(--mu);cursor:not-allowed;' : 'background:var(--acc);color:var(--onacc);cursor:pointer;'),
    // Neues Projekt
    projPath: (d.baseFolder || '') + '\\' + (slug(s.projName) || 'projektname'),
    projFolder: s.projFolder || 'Noch kein Ordner gewählt',
    pickProjFolder: () => v.pick('Projektordner wählen', s.projFolder || '').then((f) => { if (f) v.setState({ projFolder: f }); }),
    projSteps: v.projSteps(),
    createProj: () => v.createProject(),
    finishProj: () => { const r = s.projResult; v.setState({ projModal: false, projStep: 'form', projResult: null, projName: '', projFolder: '' }); if (r) { d.chats[r.chat.id] = r.chat; v.select(r.chat.id); } },
    closeProj: set({ projModal: false, projStep: 'form', projResult: null }),
    // Loser Chat
    pickFolder: () => v.pick('Arbeitsordner für den losen Chat wählen', s.lcFolder || '').then((f) => { if (f) v.setState({ lcFolder: f, lcCustom: true }); }),
    lcFolderLocal: d.looseFolder,
    lcStart: () => {
      const custom = s.lcCustom && s.lcFolder;
      if (s.lcCustom && !s.lcFolder) return;
      api('/api/chats', { body: { projectId: null, folder: custom ? s.lcFolder : undefined } })
        .then((r) => { d.chats[r.chat.id] = r.chat; v.setState({ lc: false }); v.select(r.chat.id); }).catch((e) => v.notify(e.message));
    },
    // Verwaltung
    ...dlg, ...mvVals,
    delFolder: !!s.cfmFolder, toggleDelFolder: set({ cfmFolder: !s.cfmFolder }),
    looseStyle: 'border-radius:10px;' + (s.over === 'loose' ? 'outline:1px dashed var(--acc);outline-offset:2px;background:var(--pan2);' : ''),
    looseOver, looseLeave: leave,
    looseDrop: (e) => { e.preventDefault(); const dn = v._dnd; finish(); if (dn && dn.kind === 'chat') v.requestMove(dn.id, 'loose'); },
    arArchStyle: seg(s.arTab === 'arch'), arDelStyle: seg(s.arTab === 'del'),
    arArchLabel: 'Archiviert (' + arRows.length + ')', arDelLabel: 'Zuletzt gelöscht (' + delRows.length + ')',
    arRows, delRows, arEmpty: arRows.length === 0, delEmpty: delRows.length === 0,
    goArchive: () => { v.setState({ tab: 'archive' }); v.loadTrash(); },
    toastOpen: !!s.toast, toastText: s.toast || ''
  };
  return werte;
}
