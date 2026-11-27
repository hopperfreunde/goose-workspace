import { useEffect, useMemo, useRef, useState } from 'react';
import { api, subscribe, type Chat, type Goose, type Live, type Project } from './api';
import { buildTranscript, renderMarkdown, type Tool } from './transcriptModel';

type Recipe = { id: string; title: string; description: string; parameters: any[] };
const EMPTY_LIVE: Live = { permission: null, recipeParams: null, configOptions: [], modes: null, usage: null, error: null, promptStart: 0 };
const STATUS_LABEL: Record<string, string> = { run: 'Läuft', approval: 'Wartet auf Freigabe', error: 'Fehler', done: 'Fertig' };
const PRIO = ['approval', 'error', 'run', 'done'] as const;

function Dot({ status, onClick }: { status: string; onClick?: () => void }) {
  if (!STATUS_LABEL[status]) return null;
  const clickable = !!onClick && (status === 'done' || status === 'error');
  return (
    <span className={`dot dot-${status}${clickable ? ' dot-click' : ''}`} role="img" aria-label={STATUS_LABEL[status]}
      title={STATUS_LABEL[status] + (clickable ? '. Klick blendet den Hinweis aus.' : '')}
      onClick={clickable ? (e) => { e.stopPropagation(); onClick!(); } : undefined} />
  );
}

function fmtTok(n: number) { return n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + ' k' : String(n); }
function fmtDur(ms: number) { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

export default function App() {
  const [goose, setGoose] = useState<Goose | null>(null);
  const [connected, setConnected] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [chats, setChats] = useState<Record<string, Chat>>({});
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [looseFolder, setLooseFolder] = useState('');
  const [current, setCurrent] = useState<string | null>(() => localStorage.getItem('gw.current'));
  const [events, setEvents] = useState<any[]>([]);
  const [liveState, setLiveState] = useState<Live>(EMPTY_LIVE);
  const [open, setOpen] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('gw.open') || '{}'); } catch { return {}; } });
  const [dialog, setDialog] = useState<null | { kind: 'project' } | { kind: 'chat'; projectId: string }>(null);
  const [toast, setToast] = useState('');
  const [actOpen, setActOpen] = useState(true);
  const [actSel, setActSel] = useState<string | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;

  const notify = (t: string) => { setToast(t); setTimeout(() => setToast(''), 5000); };

  const loadState = async () => {
    const s = await api('/api/state');
    setGoose(s.goose); setProjects(s.projects); setRecipes(s.recipes); setLooseFolder(s.looseFolder);
    setChats(Object.fromEntries(s.chats.map((c: Chat) => [c.id, c])));
  };
  const loadChat = async (id: string) => {
    try {
      const r = await api(`/api/chats/${id}`);
      if (currentRef.current !== id) return;
      setEvents(r.events); setLiveState(r.live);
      setChats((m) => ({ ...m, [id]: r.chat }));
    } catch (e: any) { notify(e.message); }
  };

  useEffect(() => {
    loadState().catch((e) => notify(e.message));
    return subscribe((m) => {
      if (m.type === 'hello' || m.type === 'goose') {
        setGoose(m.goose);
        if (m.goose.status === 'ready' && currentRef.current) loadChat(currentRef.current);
      } else if (m.type === 'chat') {
        setChats((x) => ({ ...x, [m.chat.id]: m.chat }));
        if (m.chat.id === currentRef.current) setLiveState(m.live);
      } else if (m.type === 'event') {
        if (m.chatId === currentRef.current) setEvents((e) => [...e, m.ev]);
      } else if (m.type === 'usage') {
        if (m.chatId === currentRef.current) setLiveState((l) => ({ ...l, usage: m.usage }));
      } else if (m.type === 'project') {
        setProjects((p) => [...p.filter((x) => x.id !== m.project.id), m.project]);
      } else if (m.type === 'recipes') setRecipes(m.recipes);
    }, (ok) => { setConnected(ok); if (ok) loadState().catch(() => {}); });
  }, []);

  useEffect(() => {
    if (current) localStorage.setItem('gw.current', current); else localStorage.removeItem('gw.current');
    setEvents([]); setLiveState(EMPTY_LIVE); setActSel(null);
    if (current) loadChat(current);
  }, [current]);
  useEffect(() => { localStorage.setItem('gw.open', JSON.stringify(open)); }, [open]);

  // Ereignisse des offenen Chats gelten als gesehen
  const cur = current ? chats[current] : null;
  useEffect(() => { if (cur && (cur.status === 'done' || cur.status === 'error')) api(`/api/chats/${cur.id}/seen`, { body: {} }).catch(() => {}); }, [cur?.id, cur?.status]);

  const ack = (id: string) => api(`/api/chats/${id}/seen`, { body: {} }).catch(() => {});
  const chatList = useMemo(() => Object.values(chats).sort((a, b) => a.sort - b.sort), [chats]);
  const sortedProjects = useMemo(() => [...projects].sort((a, b) => a.sort - b.sort), [projects]);

  const newChat = async (projectId: string | null, recipe: boolean) => {
    try {
      const r = await api('/api/chats', { body: { projectId, recipe } });
      setChats((m) => ({ ...m, [r.chat.id]: r.chat }));
      if (projectId) setOpen((o) => ({ ...o, [projectId]: true }));
      setCurrent(r.chat.id);
      setDialog(null);
    } catch (e: any) { notify(e.message); }
  };

  const projDot = (ids: Chat[]) => {
    const cnt: Record<string, number> = {};
    ids.forEach((c) => { if (STATUS_LABEL[c.status]) cnt[c.status] = (cnt[c.status] || 0) + 1; });
    const top = PRIO.find((k) => cnt[k]);
    const title = PRIO.filter((k) => cnt[k]).map((k) => `${cnt[k]} ${STATUS_LABEL[k].toLowerCase()}`).join(', ');
    return { top, n: top ? cnt[top] : 0, title };
  };

  const row = (c: Chat, pin = false) => (
    <button key={(pin ? 'pin:' : '') + c.id} className={`row${c.id === current ? ' on' : ''}`} onClick={() => setCurrent(c.id)}>
      {pin && <span className="pin" aria-hidden="true">📌</span>}
      <span className="t">{c.title}</span>
      <Dot status={c.status} onClick={() => ack(c.id)} />
      {!!c.project_id && !c.recipe && <span className="norecipe" title="Dieser Chat läuft ohne Projekt-Rezept"><s>Rezept</s></span>}
    </button>
  );

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><span className="logo">G</span>Goose Workspace</div>
        <div className="grow" />
        <div className={`conn conn-${goose?.status || 'down'}`} title={goose?.error || goose?.bin}>
          <span className="cdot" />
          {!connected ? 'Backend nicht erreichbar' : goose?.status === 'ready' ? `Goose ${goose.version} verbunden` : goose?.status === 'starting' ? 'Goose startet' : 'Goose nicht verbunden, Neustart läuft'}
          {goose?.mismatch && <span className="warn"> · getestet mit {goose.tested}</span>}
        </div>
      </header>

      <div className="body">
        <aside className="side">
          <div className="sidebtns">
            <button onClick={() => setDialog({ kind: 'project' })}>+ Projekt hinzufügen</button>
            <button onClick={() => newChat(null, false)}>+ Loser Chat</button>
          </div>
          <div className="lists">
            {chatList.some((c) => c.pinned) && (
              <section><h2>Angepinnt</h2>{chatList.filter((c) => c.pinned).map((c) => row(c, true))}</section>
            )}
            <section>
              <h2>Projekte</h2>
              {sortedProjects.length === 0 && <div className="empty">Noch kein Projekt. Füge einen vorhandenen Ordner als Projekt hinzu.</div>}
              {sortedProjects.map((p) => {
                const kids = chatList.filter((c) => c.project_id === p.id);
                const d = projDot(kids);
                const isOpen = !!open[p.id];
                return (
                  <div key={p.id}>
                    <div className="prow">
                      <button className="row proj" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [p.id]: !isOpen }))} title={p.folder}>
                        <span className={`chev${isOpen ? ' open' : ''}`}>›</span>
                        <span className="t">{p.name}</span>
                        {!isOpen && d.top && <><Dot status={d.top} />{d.n > 1 && <span className="cnt" title={d.title}>{d.n}</span>}</>}
                      </button>
                      <button className="plus" title="Neuer Chat im Projekt" onClick={() => setDialog({ kind: 'chat', projectId: p.id })}>+</button>
                    </div>
                    {isOpen && <div className="kids">{kids.length ? kids.map((c) => row(c)) : <div className="empty">Noch kein Chat.</div>}</div>}
                  </div>
                );
              })}
            </section>
            <section>
              <h2>Lose Chats</h2>
              {chatList.filter((c) => !c.project_id).map((c) => row(c))}
            </section>
          </div>
        </aside>

        <main className="main">
          {cur ? (
            <ChatPane key={cur.id} chat={cur} project={projects.find((p) => p.id === cur.project_id) || null} events={events} live={liveState}
              recipes={recipes} gooseReady={goose?.status === 'ready'} notify={notify}
              onPickTool={(id) => { setActOpen(true); setActSel(id); }} />
          ) : (
            <div className="placeholder">
              <h1>Willkommen</h1>
              <p>Wähle links einen Chat, starte einen losen Chat oder füge einen Projektordner hinzu.</p>
              <p className="mu">Lose Chats arbeiten in {looseFolder}.</p>
            </div>
          )}
        </main>

        {cur && (
          actOpen ? <Activity events={events} sel={actSel} onSel={setActSel} onClose={() => setActOpen(false)} />
            : <button className="actopen" onClick={() => setActOpen(true)} title="Aktivität einblenden">Aktivität</button>
        )}
      </div>

      {dialog?.kind === 'project' && <ProjectDialog onClose={() => setDialog(null)} notify={notify} onDone={(p) => { setProjects((x) => [...x.filter((y) => y.id !== p.id), p]); setOpen((o) => ({ ...o, [p.id]: true })); setDialog(null); }} />}
      {dialog?.kind === 'chat' && (
        <NewChatDialog project={projects.find((p) => p.id === dialog.projectId)!} recipe={recipes.find((r) => r.id === projects.find((p) => p.id === dialog.projectId)?.recipe_id) || recipes.find((r) => /orchestrator/i.test(r.title)) || null}
          busy={chatList.find((c) => c.project_id === dialog.projectId && c.recipe && (c.running || c.status === 'approval' || c.creating)) || null}
          onClose={() => setDialog(null)} onStart={(recipe) => newChat(dialog.projectId, recipe)} />
      )}
      {cur && liveState.recipeParams && <RecipeParamsDialog chat={cur} project={projects.find((p) => p.id === cur.project_id) || null} req={liveState.recipeParams} notify={notify} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function ChatPane({ chat, project, events, live, gooseReady, notify, onPickTool }: {
  chat: Chat; project: Project | null; events: any[]; live: Live; recipes: Recipe[]; gooseReady: boolean; notify: (t: string) => void; onPickTool: (id: string) => void;
}) {
  const { items } = useMemo(() => buildTranscript(events), [events]);
  const [text, setText] = useState('');
  const [extOpen, setExtOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [items, live.permission]);
  useEffect(() => { if (!chat.running) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [chat.running]);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    stick.current = true;
    try { const r = await api(`/api/chats/${chat.id}/prompt`, { body: { text: t } }); if (r.steered) notify('Nachricht in den laufenden Durchgang eingefügt'); }
    catch (e: any) { setText(t); notify(e.message); }
  };
  const cancel = () => api(`/api/chats/${chat.id}/cancel`, { body: {} }).catch((e) => notify(e.message));
  const answer = (optionId: string) => api(`/api/chats/${chat.id}/permission`, { body: { rid: live.permission!.rid, optionId } }).catch((e) => notify(e.message));
  const model = live.configOptions.find((o) => o.id === 'model');
  const thinking = live.configOptions.find((o) => o.id === 'thinking_effort');
  const setConfig = (configId: string, value: string) => api(`/api/chats/${chat.id}/config`, { body: { configId, value } }).catch((e) => notify(e.message));
  const setMode = (modeId: string) => api(`/api/chats/${chat.id}/mode`, { body: { modeId } }).catch((e) => notify(e.message));
  const pct = live.usage && live.usage.size ? Math.min(100, Math.round((live.usage.used / live.usage.size) * 100)) : 0;
  const optLabel: Record<string, string> = { allow_once: 'Einmal erlauben', reject_once: 'Ablehnen', allow_always: 'Immer erlauben', reject_always: 'Immer ablehnen' };

  return (
    <div className="chat">
      <div className="chead">
        <div className="ctitle">
          <div className="mu small">{project ? project.name : 'Loser Chat'}</div>
          <h1>{chat.title}</h1>
        </div>
        {chat.recipe ? <span className="badge">Rezept</span> : project ? <span className="badge dashed"><s>Rezept</s> Ohne Rezept</span> : null}
        <div className="grow" />
        {thinking && thinking.options.length > 1 && (
          <label className="mu small">Denkaufwand <select value={thinking.currentValue} onChange={(e) => setConfig('thinking_effort', e.target.value)}>{thinking.options.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}</select></label>
        )}
        <span className="mu small" title={chat.folder}>{fmtTok(chat.tok_in + chat.tok_out)} Tokens</span>
      </div>

      <div className="hist" ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        <div className="histin">
          {chat.creating && <div className="note">Chat wird angelegt …</div>}
          {live.error && <div className="err" role="alert">{live.error}</div>}
          {!chat.creating && items.length === 0 && !live.error && <div className="note">Noch keine Nachrichten. Goose arbeitet in <code>{chat.folder}</code>.</div>}
          {items.map((it) => {
            if (it.kind === 'user') return <div key={it.id} className="msg user"><Copy text={it.text} />{it.text}</div>;
            if (it.kind === 'agent') return <div key={it.id} className="msg agent">{renderMarkdown(it.text).map((b, i) => b.type === 'code' ? <pre key={i}>{b.value}</pre> : <span key={i}>{b.value}</span>)}</div>;
            if (it.kind === 'tool') return (
              <button key={it.id} className={`step st-${it.status}`} onClick={() => onPickTool(it.id)}>
                <span className="n">{it.n}</span><span className="t">{it.title}</span><span className="s">{it.status === 'completed' ? '✓' : it.status === 'failed' ? '✕' : '…'}</span>
              </button>
            );
            return <div key={it.id} className="err">{it.text}</div>;
          })}
          {live.permission && (
            <div className="perm">
              <div className="ph">🔒 Freigabe angefragt</div>
              <div className="pcmd">{live.permission.toolCall?.title}</div>
              {live.permission.toolCall?.rawInput && <pre className="pin">{JSON.stringify(live.permission.toolCall.rawInput, null, 2)}</pre>}
              <div className="pbtns">
                {['allow_once', 'reject_once'].filter((k) => live.permission!.options.some((o) => o.optionId === k)).map((k) => (
                  <button key={k} className={k === 'allow_once' ? 'primary' : ''} onClick={() => answer(k)}>{optLabel[k]}</button>
                ))}
                <span className="grow" />
                {['allow_always', 'reject_always'].filter((k) => live.permission!.options.some((o) => o.optionId === k)).map((k) => (
                  <button key={k} className="link" title="Gilt danach für dieses Werkzeug in allen Chats und wird in Goose gespeichert" onClick={() => answer(k)}>{optLabel[k]}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="composer">
        <div className="statusline" aria-live="polite">
          {chat.status === 'approval' ? <><span className="dot dot-approval" />Wartet auf deine Entscheidung</>
            : chat.running ? <><span className="gd" /><span className="gd" /><span className="gd" />Goose arbeitet{live.promptStart ? ` seit ${fmtDur(now - live.promptStart)}` : ''}<button className="small" onClick={cancel}>Stopp</button></>
              : chat.status === 'error' ? <><span className="dot dot-error" />Fehler</>
                : chat.status === 'done' ? <><span className="dot dot-done" />Fertig</> : <>Bereit</>}
        </div>
        <div className="box">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} disabled={!gooseReady || chat.creating}
            placeholder={chat.running ? 'Ergänzung zum laufenden Durchgang' : 'Nachricht an Goose'}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <div className="tools">
            {model && (
              <select aria-label="Modell" value={model.currentValue} disabled={chat.running} onChange={(e) => setConfig('model', e.target.value)}>
                {model.options.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}
              </select>
            )}
            {live.modes && (
              <select aria-label="Modus" value={live.modes.currentModeId} onChange={(e) => setMode(e.target.value)} title="Pauschal erlaubte Werkzeuge aus permission.yaml fragen in keinem Modus nach">
                {live.modes.availableModes.map((m) => <option key={m.id} value={m.id}>{({ auto: 'Automatisch', approve: 'Immer fragen', smart_approve: 'Bei Bedarf fragen' } as any)[m.id] || m.name}</option>)}
              </select>
            )}
            <div className="extwrap">
              <button className="small" aria-haspopup="dialog" aria-expanded={extOpen} disabled={!chat.session_id || !gooseReady} onClick={() => setExtOpen(!extOpen)}>Erweiterungen</button>
              {extOpen && <Extensions chatId={chat.id} running={chat.running} notify={notify} onClose={() => setExtOpen(false)} />}
            </div>
            <div className="grow" />
            {live.usage && <div className="ctx" title="Kontextfenster dieses Chats"><span className="bar"><span style={{ width: pct + '%' }} /></span>{fmtTok(live.usage.used)} / {fmtTok(live.usage.size)}</div>}
            {chat.running && <button className="small" onClick={cancel}>Stopp</button>}
            <button className="send" onClick={send} disabled={!text.trim() || !gooseReady || chat.creating} aria-label="Senden">↑</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return <button className="copy" onClick={() => navigator.clipboard.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>{ok ? 'Kopiert' : 'Kopieren'}</button>;
}

function Extensions({ chatId, running, notify, onClose }: { chatId: string; running: boolean; notify: (t: string) => void; onClose: () => void }) {
  const [list, setList] = useState<{ key: string; name: string; description: string; active: boolean }[] | null>(null);
  const [busy, setBusy] = useState('');
  const load = () => api(`/api/chats/${chatId}/extensions`).then((r) => setList(r.extensions)).catch((e) => notify(e.message));
  useEffect(() => { load(); }, [chatId]);
  const toggle = async (key: string, active: boolean) => {
    setBusy(key);
    try { await api(`/api/chats/${chatId}/extensions`, { body: { key, active } }); await load(); } catch (e: any) { notify(e.message); } finally { setBusy(''); }
  };
  return (
    <div className="extpop" role="dialog" aria-label="Erweiterungen dieses Chats">
      <div className="eh"><b>Erweiterungen dieses Chats</b><button className="link" onClick={onClose}>Schließen</button></div>
      <div className="mu small">Gilt nur für diesen Chat. Jede aktive Erweiterung kostet bei jeder Anfrage Tokens für ihre Werkzeugbeschreibungen.{running ? ' Während eines Laufs gesperrt.' : ''}</div>
      {!list ? <div className="mu">Lädt …</div> : list.map((e) => (
        <label key={e.key} className="erow" title={e.description}>
          <input type="checkbox" checked={e.active} disabled={running || !!busy} onChange={(ev) => toggle(e.key, ev.target.checked)} />
          <span>{e.name}</span>{busy === e.key && <span className="mu small"> …</span>}
        </label>
      ))}
    </div>
  );
}

function Activity({ events, sel, onSel, onClose }: { events: any[]; sel: string | null; onSel: (id: string | null) => void; onClose: () => void }) {
  const { tools } = useMemo(() => buildTranscript(events), [events]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sel) ref.current?.querySelector(`[data-id="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  return (
    <aside className="act" ref={ref}>
      <div className="ah"><h2>Aktivität</h2><span className="mu small">{tools.length} Schritte</span><div className="grow" /><button className="link" onClick={onClose}>Ausblenden</button></div>
      {tools.length === 0 && <div className="mu small">Noch keine Werkzeugaufrufe.</div>}
      {tools.map((t: Tool) => (
        <div key={t.id} data-id={t.id} className={`card st-${t.status}${sel === t.id ? ' sel' : ''}`}>
          <button className="cardh" onClick={() => onSel(sel === t.id ? null : t.id)}>
            <span className="n">{t.n}</span><span className="t">{t.title}</span><span className="s">{t.status === 'completed' ? '✓' : t.status === 'failed' ? '✕' : '…'}</span>
          </button>
          {sel === t.id && (
            <div className="cardb">
              {t.input && <pre>{typeof t.input === 'string' ? t.input : JSON.stringify(t.input, null, 2)}</pre>}
              {(t.output || t.live) && <pre className="out">{(t.output || t.live).slice(-8000)}</pre>}
            </div>
          )}
        </div>
      ))}
    </aside>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose?: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{children}</div>
    </div>
  );
}

function ProjectDialog({ onClose, onDone, notify }: { onClose: () => void; onDone: (p: Project) => void; notify: (t: string) => void }) {
  const [folder, setFolder] = useState('');
  const [name, setName] = useState('');
  const auto = folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';
  const go = async () => {
    try { const r = await api('/api/projects', { body: { folder, name: name || auto } }); onDone(r.project); } catch (e: any) { notify(e.message); }
  };
  return (
    <Modal title="Projekt hinzufügen" onClose={onClose}>
      <label className="fl">Ordner (vollständiger Pfad)<input autoFocus value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="C:\Users\…\Code Projekte\Mein Projekt" /></label>
      <label className="fl">Projektname<input value={name} onChange={(e) => setName(e.target.value)} placeholder={auto || 'Name'} /></label>
      <p className="mu small">Vorhandene Dateien und ein vorhandenes Git Repository bleiben unangetastet. Das Anlegen neuer Ordner und die Ordnerauswahl kommen in Scheibe 2.</p>
      <div className="mbtns"><button onClick={onClose}>Abbrechen</button><button className="primary" disabled={!folder.trim()} onClick={go}>Hinzufügen</button></div>
    </Modal>
  );
}

function NewChatDialog({ project, recipe, busy, onClose, onStart }: { project: Project; recipe: Recipe | null; busy: Chat | null; onClose: () => void; onStart: (recipe: boolean) => void }) {
  const [useRecipe, setUseRecipe] = useState(!!recipe && !busy);
  const locked = useRecipe && !!busy;
  return (
    <Modal title={`Neuer Chat in ${project.name}`} onClose={onClose}>
      <div className="mu small">Der Chat arbeitet in <code>{project.folder}</code></div>
      <label className="cb"><input type="checkbox" checked={useRecipe} disabled={!recipe} onChange={(e) => setUseRecipe(e.target.checked)} /> Projekt-Rezept verwenden{recipe ? ` (${recipe.title})` : ' (kein Orchestrator in der Rezeptbibliothek)'}</label>
      {locked && <div className="lock">🔒 In diesem Projekt läuft bereits ein Auftrag im Chat „{busy!.title}“. Ein zweiter Rezeptchat ist gesperrt, weil plan/state.json nur einen Auftrag führt.</div>}
      {useRecipe && !locked && <p className="mu small">Nach dem Start fragt Goose die Parameter des Rezepts ab.</p>}
      {!useRecipe && <p className="mu small">Der Chat startet als normaler Goose Chat und erhält das Kennzeichen „Ohne Rezept“.</p>}
      <div className="mbtns"><button onClick={onClose}>Abbrechen</button><button className="primary" disabled={locked} onClick={() => onStart(useRecipe)}>Chat starten</button></div>
    </Modal>
  );
}

function RecipeParamsDialog({ chat, project, req, notify }: { chat: Chat; project: Project | null; req: NonNullable<Live['recipeParams']>; notify: (t: string) => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(req.parameters.map((p) => [p.key, p.key === 'repo' && project ? project.folder : (p.default ?? '')])));
  const missing = req.parameters.some((p) => p.requirement === 'required' && !String(vals[p.key] || '').trim());
  const send = (cancel: boolean) => api(`/api/chats/${chat.id}/recipe-params`, { body: cancel ? { rid: req.rid, cancel: true } : { rid: req.rid, values: vals } }).catch((e) => notify(e.message));
  return (
    <Modal title="Parameter für das Rezept">
      {req.parameters.map((p) => (
        <label key={p.key} className="fl">{p.key}{p.requirement === 'required' ? ' *' : ''}{p.description && <span className="mu small"> {p.description}</span>}
          {p.key === 'auftrag'
            ? <textarea rows={4} value={vals[p.key]} onChange={(e) => setVals({ ...vals, [p.key]: e.target.value })} />
            : <input value={vals[p.key]} onChange={(e) => setVals({ ...vals, [p.key]: e.target.value })} />}
        </label>
      ))}
      <div className="mbtns"><button onClick={() => send(true)}>Abbrechen</button><button className="primary" disabled={missing} onClick={() => send(false)}>Rezept starten</button></div>
    </Modal>
  );
}
