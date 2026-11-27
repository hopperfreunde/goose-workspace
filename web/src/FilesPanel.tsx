// Reiter Dateien in der rechten Leiste: Projektordner nur lesend. Arbeitsstand oder Zweig, Baum, Vorschau mit Farben, Diff.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { highlight, colorOf } from './highlight';

type Refs = { git: boolean; head: string; base: string; integration: string; refs: string[] };
type List = { files: string[]; changes: Record<string, 'A' | 'M' | 'D' | 'R'>; truncated: boolean; repo: boolean };
type Content = { secret: boolean; binary: boolean; text: string; size: number; truncated: boolean; tooBig?: boolean };
type Diff = { secret: boolean; diff: string; note?: string; truncated?: boolean };
type Node = { name: string; path: string; dir: boolean; kids: Node[] };

const mono = "font-family:'JetBrains Mono',monospace;";
const mu = 'font-size:12px;color:var(--mu);';
const LETTER: Record<string, { t: string; c: string; tip: string }> = {
  A: { t: 'A', c: 'var(--ok)', tip: 'neu' }, M: { t: 'M', c: 'var(--warn)', tip: 'geändert' }, D: { t: 'D', c: 'var(--err)', tip: 'gelöscht' }, R: { t: 'R', c: 'var(--acc)', tip: 'umbenannt' }
};
const PAGE = 3000;

function buildTree(files: string[]): Node[] {
  const root: Node = { name: '', path: '', dir: true, kids: [] };
  for (const f of files) {
    let cur = root; const segs = f.split('/');
    segs.forEach((s, i) => {
      const p = segs.slice(0, i + 1).join('/'); const last = i === segs.length - 1;
      let n = cur.kids.find((k) => k.name === s && k.dir === !last);
      if (!n) { n = { name: s, path: p, dir: !last, kids: [] }; cur.kids.push(n); }
      cur = n;
    });
  }
  const sort = (n: Node) => { n.kids.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1)); n.kids.forEach(sort); };
  sort(root); return root.kids;
}

export function FilesPanel({ projectId, notify }: { projectId: string | null; notify: (m: string) => void }) {
  const [refs, setRefs] = useState<Refs | null>(null);
  const [ref, setRef] = useState('');
  const [list, setList] = useState<List | null>(null);
  const [q, setQ] = useState('');
  const [onlyCh, setOnlyCh] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [sel, setSel] = useState('');
  const [view, setView] = useState<'datei' | 'diff'>('datei');
  const [content, setContent] = useState<Content | null>(null);
  const [diff, setDiff] = useState<Diff | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(PAGE);
  // Wie im Git Reiter: die notify Funktion ist bei jedem Neuzeichnen neu und darf die Ladefunktion
  // nicht auslösen. Sonst würde der Reiter bei jedem Takt eines laufenden Chats neu geladen.
  const melde = useRef(notify); melde.current = notify;
  const standRef = useRef('');
  const base = '/api/projects/' + projectId + '/files/';
  const qs = (extra = '') => '?ref=' + encodeURIComponent(ref) + extra;

  const loadList = useCallback(async (r: string, still = false) => {
    if (!projectId) return;
    if (!still) setBusy(true);
    try {
      const l: List = await api(base + 'list?ref=' + encodeURIComponent(r));
      setList(l);
      // Beim stillen Nachladen bleiben die Ordner so aufgeklappt, wie der Nutzer sie gelassen hat
      if (!still) {
        const o: Record<string, boolean> = {}; // Ordner mit Änderungen zuerst offen
        Object.keys(l.changes).slice(0, 60).forEach((p) => { const s = p.split('/'); for (let i = 1; i < s.length; i++) o[s.slice(0, i).join('/')] = true; });
        setOpen(o);
      }
    } catch (e: any) { if (!still) { melde.current(e.message); setList(null); } } // ein stiller Takt meldet keinen Fehler
    finally { if (!still) setBusy(false); }
  }, [projectId]);

  useEffect(() => {
    setRefs(null); setList(null); setSel(''); setRef(''); setQ(''); setOnlyCh(false);
    if (!projectId) return;
    api('/api/projects/' + projectId + '/files/refs').then((r: Refs) => { setRefs(r); loadList(''); }).catch((e) => melde.current(e.message));
  }, [projectId, loadList]);

  // Der gewählte Stand steht in einem Verweis, damit der Takt unten ihn ohne neue Abhängigkeiten liest
  standRef.current = ref;
  // Stilles Nachladen alle fünf Sekunden: neue Änderungsmarken erscheinen, ohne dass der Reiter leert
  useEffect(() => {
    if (!projectId || !refs) return;
    const iv = setInterval(() => { if (!document.hidden) void loadList(standRef.current, true); }, 5000);
    return () => clearInterval(iv);
  }, [projectId, refs, loadList]);

  const pick = (r: string) => { setRef(r); setSel(''); setContent(null); setDiff(null); loadList(r); };
  const reload = () => { loadList(ref); if (sel) openFile(sel, view); };

  const openFile = async (p: string, v?: 'datei' | 'diff') => {
    const changed = !!list?.changes[p];
    const want = v || (changed ? 'diff' : 'datei');
    setSel(p); setView(want); setContent(null); setDiff(null); setShown(PAGE);
    try {
      if (want === 'diff') setDiff(await api(base + 'diff' + qs('&path=' + encodeURIComponent(p))));
      else setContent(await api(base + 'content' + qs('&path=' + encodeURIComponent(p))));
    } catch (e: any) { notify(e.message); if (want === 'diff') setDiff({ secret: false, diff: '', note: e.message }); else setContent({ secret: false, binary: false, text: '', size: 0, truncated: false, tooBig: false }); }
  };
  const switchView = (v: 'datei' | 'diff') => { if (v === view && (v === 'diff' ? diff : content)) return; openFile(sel, v); };

  const files = useMemo(() => {
    if (!list) return [];
    const ql = q.trim().toLowerCase();
    return list.files.filter((f) => (!ql || f.toLowerCase().includes(ql)) && (!onlyCh || list.changes[f]));
  }, [list, q, onlyCh]);
  const tree = useMemo(() => buildTree(files), [files]);
  const nCh = list ? Object.keys(list.changes).length : 0;
  const forceOpen = !!q.trim() || onlyCh;
  const dirHasCh = (p: string) => !!list && Object.keys(list.changes).some((c) => c.startsWith(p + '/'));

  if (!projectId) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Lose Chats haben kein Projekt. Der Reiter zeigt den Ordner eines Projekts.</div>;
  if (!refs) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Wird geladen …</div>;

  const row = (n: Node, depth: number): React.ReactNode => {
    const pad = 'padding:3px 6px 3px ' + (6 + depth * 14) + 'px;';
    if (n.dir) {
      const isOpen = forceOpen || !!open[n.path];
      return (
        <React.Fragment key={n.path}>
          <div role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [n.path]: !open[n.path] })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen({ ...open, [n.path]: !open[n.path] }); } }}
            style={css(pad + 'cursor:pointer;border-radius:6px;display:flex;align-items:center;gap:6px;' + mono + 'font-size:12.5px')}>
            <span style={css('width:10px;color:var(--mu)')}>{isOpen ? '▾' : '▸'}</span>
            <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{n.name}</span>
            {dirHasCh(n.path) && <span title="enthält Änderungen" style={css('width:6px;height:6px;border-radius:50%;background:var(--warn);flex:0 0 auto')} />}
          </div>
          {isOpen && n.kids.map((k) => row(k, depth + 1))}
        </React.Fragment>
      );
    }
    const ch = list?.changes[n.path]; const L = ch ? LETTER[ch] : null; const on = sel === n.path;
    return (
      <div key={n.path} role="button" tabIndex={0} onClick={() => openFile(n.path)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFile(n.path); } }}
        style={css(pad + 'cursor:pointer;border-radius:6px;display:flex;align-items:center;gap:6px;' + mono + 'font-size:12.5px;' + (on ? 'background:var(--pan2);' : ''))}>
        <span style={css('width:10px')} />
        <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (ch === 'D' ? 'text-decoration:line-through;color:var(--mu);' : ''))}>{n.name}</span>
        {L && <span title={L.tip} style={css('flex:0 0 auto;font-size:11px;font-weight:600;color:' + L.c)}>{L.t}</span>}
      </div>
    );
  };

  const head = (
    <div style={css('padding:10px 12px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--bd)')}>
      <div style={css('display:flex;gap:6px;align-items:center')}>
        <select aria-label="Stand wählen" value={ref} onChange={(e) => pick(e.target.value)} style={css('flex:1 1 0;min-width:0;padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);font-size:12.5px')}>
          <option value="">Arbeitsstand im Ordner{refs.git && refs.head ? ' (' + refs.head + ')' : ''}</option>
          {refs.refs.map((r) => <option key={r} value={r}>{r}{r === refs.base ? ' (Basis)' : r === refs.integration ? ' (Agentenzweig)' : ''}</option>)}
        </select>
        <button onClick={reload} disabled={busy} title="Neu laden" aria-label="Neu laden" style={css('padding:6px 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px')}>{busy ? '…' : '↻'}</button>
      </div>
      <div style={css(mu)}>
        {ref ? 'Letzter Commit des Zweigs. Markiert ist, was sich gegenüber ' + (refs.base || 'dem Basiszweig') + ' ändert. Nicht gesicherte Arbeit in Arbeitsordnern der Agenten sieht man hier nicht.' : refs.git ? 'Dateien auf der Platte. Markiert ist, was sich gegenüber dem letzten Commit ändert.' : 'Kein git Repository, deshalb keine Änderungsmarken.'}
      </div>
    </div>
  );

  // Vorschau einer Datei
  if (sel) {
    const L = list?.changes[sel] ? LETTER[list.changes[sel]] : null;
    const canDiff = !!refs.git && (ref ? ref !== refs.base : true);
    const lines = content && !content.secret && !content.binary && !content.tooBig ? highlight(content.text, sel) : null;
    const dl = diff && diff.diff ? diff.diff.split('\n') : null;
    return (
      <div style={css('display:flex;flex-direction:column;min-height:0')}>
        <div style={css('padding:10px 12px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--bd)')}>
          <div style={css('display:flex;gap:8px;align-items:center')}>
            <button onClick={() => { setSel(''); setContent(null); setDiff(null); }} style={css('padding:5px 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px;flex:0 0 auto')}>← Liste</button>
            <span title={sel} style={css(mono + 'font-size:12.5px;flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left')}><bdi>{sel}</bdi></span>
            {L && <span title={L.tip} style={css('font-size:11px;font-weight:600;color:' + L.c)}>{L.t}</span>}
            <button onClick={() => { try { navigator.clipboard.writeText(sel); notify('Pfad kopiert'); } catch { /* */ } }} title="Pfad kopieren" aria-label="Pfad kopieren" style={css('padding:5px 8px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px')}>Pfad</button>
          </div>
          <div style={css('display:flex;gap:6px')}>
            {(['datei', 'diff'] as const).map((v) => {
              const off = v === 'diff' && !canDiff;
              return <button key={v} disabled={off} onClick={() => switchView(v)} aria-pressed={view === v} style={css('padding:4px 12px;border-radius:999px;font-size:12.5px;cursor:' + (off ? 'default' : 'pointer') + ';border:1px solid ' + (view === v ? 'var(--acc)' : 'var(--bd)') + ';background:' + (view === v ? 'var(--pan2)' : 'transparent') + ';color:' + (view === v ? 'var(--acc)' : 'var(--tx)') + (off ? ';opacity:.45' : ''))}>{v === 'datei' ? 'Datei' : 'Änderungen'}</button>;
            })}
          </div>
        </div>
        <div className="sbscroll" style={css('overflow:auto;max-height:calc(100vh - 230px);padding:8px 0')}>
          {view === 'datei' && !content && <div style={css('padding:12px;' + mu)}>Wird geladen …</div>}
          {view === 'datei' && content && content.secret && <div style={css('padding:12px;font-size:13px;color:var(--warn)')}>Diese Datei kann Schlüssel enthalten. Ihr Inhalt wird hier nie angezeigt.</div>}
          {view === 'datei' && content && content.binary && <div style={css('padding:12px;font-size:13px;color:var(--mu)')}>Binärdatei, {content.size} Byte. Keine Vorschau.</div>}
          {view === 'datei' && content && content.tooBig && <div style={css('padding:12px;font-size:13px;color:var(--mu)')}>Die Datei ist zu groß für die Vorschau.</div>}
          {view === 'datei' && lines && (
            <div style={css(mono + 'font-size:12px;line-height:1.5')}>
              {lines.slice(0, shown).map((toks, i) => (
                <div key={i} style={css('display:flex')}>
                  <span style={css('flex:0 0 44px;text-align:right;padding-right:10px;color:var(--mu);user-select:none')}>{i + 1}</span>
                  <span style={css('white-space:pre;padding-right:12px')}>{toks.length ? toks.map((k, j) => <span key={j} style={k.c ? css('color:' + colorOf(k.c)) : undefined}>{k.t}</span>) : ' '}</span>
                </div>
              ))}
              {lines.length > shown && <div style={css('padding:8px 12px')}><button onClick={() => setShown(shown + PAGE)} style={css('padding:5px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px')}>Weitere Zeilen anzeigen ({lines.length - shown} übrig)</button></div>}
              {content && content.truncated && <div style={css('padding:8px 12px;' + mu)}>Gekürzt: nur die ersten 300 KB werden gezeigt.</div>}
            </div>
          )}
          {view === 'diff' && !diff && <div style={css('padding:12px;' + mu)}>Wird geladen …</div>}
          {view === 'diff' && diff && diff.secret && <div style={css('padding:12px;font-size:13px;color:var(--warn)')}>Diese Datei kann Schlüssel enthalten. Ihre Änderungen werden hier nie angezeigt.</div>}
          {view === 'diff' && diff && !diff.secret && !dl && <div style={css('padding:12px;font-size:13px;color:var(--mu)')}>{diff.note || 'Keine Änderungen.'}</div>}
          {view === 'diff' && dl && (
            <div style={css(mono + 'font-size:12px;line-height:1.5')}>
              {dl.slice(0, shown).map((l, i) => {
                const k = l.startsWith('@@') ? 'var(--acc)' : l.startsWith('+++') || l.startsWith('---') || l.startsWith('diff ') || l.startsWith('index ') ? 'var(--mu)' : l.startsWith('+') ? 'var(--ok)' : l.startsWith('-') ? 'var(--err)' : '';
                return <div key={i} style={css('white-space:pre;padding:0 12px;' + (k ? 'color:' + k + ';' : '') + (l.startsWith('+') && !l.startsWith('+++') ? 'background:rgba(60,160,90,.10);' : l.startsWith('-') && !l.startsWith('---') ? 'background:rgba(200,70,70,.10);' : ''))}>{l || ' '}</div>;
              })}
              {dl.length > shown && <div style={css('padding:8px 12px')}><button onClick={() => setShown(shown + PAGE)} style={css('padding:5px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px')}>Weitere Zeilen anzeigen</button></div>}
              {diff && diff.truncated && <div style={css('padding:8px 12px;' + mu)}>Gekürzt: nur die ersten 300 KB der Änderungen.</div>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={css('display:flex;flex-direction:column;min-height:0')}>
      {head}
      <div style={css('padding:8px 12px;display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--bd)')}>
        <input aria-label="Dateien suchen" placeholder="Dateien suchen" value={q} onChange={(e) => setQ(e.target.value)} style={css('flex:1 1 0;min-width:0;padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);font-size:12.5px')} />
        {nCh > 0 && <label style={css('display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--mu);white-space:nowrap;cursor:pointer')}><input type="checkbox" checked={onlyCh} onChange={(e) => setOnlyCh(e.target.checked)} />nur geänderte ({nCh})</label>}
      </div>
      <div className="sbscroll" style={css('overflow:auto;max-height:calc(100vh - 250px);padding:6px 6px')}>
        {!list && <div style={css('padding:8px 6px;' + mu)}>Wird geladen …</div>}
        {list && files.length === 0 && <div style={css('padding:8px 6px;' + mu)}>{list.files.length ? 'Nichts gefunden.' : 'Keine Dateien.'}</div>}
        {list && tree.map((n) => row(n, 0))}
        {list && list.truncated && <div style={css('padding:8px 6px;' + mu)}>Die Liste ist auf 6000 Dateien begrenzt.</div>}
      </div>
    </div>
  );
}
