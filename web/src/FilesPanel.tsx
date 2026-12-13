// Reiter Dateien in der rechten Leiste: Projektordner nur lesend. Arbeitsstand oder Zweig, Baum, Vorschau mit Farben, Diff.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { highlight, colorOf } from './highlight';
import { DateiBaum, baue, MARKE, type Marke } from './DateiBaum';
import { DateiMedium } from './DateiMedium';
import { istMedien, groesseText } from './dateiArten';

type Refs = { git: boolean; head: string; base: string; integration: string; refs: string[] };
type List = { files: string[]; changes: Record<string, 'A' | 'M' | 'D' | 'R'>; truncated: boolean; repo: boolean };
type Content = { secret: boolean; binary: boolean; text: string; size: number; truncated: boolean; tooBig?: boolean };
type Diff = { secret: boolean; diff: string; note?: string; truncated?: boolean };

const mono = "font-family:'JetBrains Mono',monospace;";
const mu = 'font-size:12px;color:var(--mu);';
const PAGE = 3000;

// Gemerkte Ordner je Projekt: aufgeklappt oder zu. Liegt im Browser des Geräts,
// damit der Baum nach einem Neuladen und beim Zurückkommen so aussieht wie vorher.
const MERKER = 'dateien-offen:';
function merkerLesen(id: string): Record<string, boolean> {
  try { const r = JSON.parse(localStorage.getItem(MERKER + id) || '{}'); return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; } catch { return {}; }
}
function merkerSchreiben(id: string, o: Record<string, boolean>) { try { localStorage.setItem(MERKER + id, JSON.stringify(o)); } catch { /* Speicher voll, dann eben nicht */ } }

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
      // Aufklapp-Zustand: was der Nutzer einmal aufgeklappt hat, bleibt aufgeklappt – auch über
      // einen Wechsel des Standes, das Schließen des Reiters und einen Neustart der Seite hinweg.
      if (!still) {
        const gemerkt = projectId ? merkerLesen(projectId) : {};
        const o: Record<string, boolean> = {};
        const neu: Record<string, boolean> = {};
        Object.keys(l.changes).slice(0, 60).forEach((p) => { const s = p.split('/'); for (let i = 1; i < s.length; i++) neu[s.slice(0, i).join('/')] = true; });
        // Unbekannte Ordner: die mit Änderungen offen, alle anderen zu. Gemerkte Angaben gewinnen.
        Object.keys(neu).forEach((p) => { o[p] = gemerkt[p] === undefined ? true : gemerkt[p]; });
        Object.keys(gemerkt).forEach((p) => { o[p] = gemerkt[p]; });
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
    // Bei Bildern, Filmen, Ton und PDF gibt es nichts zu vergleichen: immer die Vorschau zeigen
    const want = istMedien(p) ? 'datei' : (v || (changed ? 'diff' : 'datei'));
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
  const tree = useMemo(() => baue(files), [files]);
  const nCh = list ? Object.keys(list.changes).length : 0;
  // Auf- und Zuklappen: Zustand im Reiter und im Browser merken
  const ordnerUmschalten = (p: string) => {
    const n = { ...open, [p]: !open[p] };
    setOpen(n);
    if (projectId) merkerSchreiben(projectId, n);
  };

  const forceOpen = !!q.trim() || onlyCh;

  if (!projectId) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Lose Chats haben kein Projekt. Der Reiter zeigt den Ordner eines Projekts.</div>;
  if (!refs) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Wird geladen …</div>;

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
    const L = list?.changes[sel] ? MARKE[list.changes[sel] as Marke] : null;
    const canDiff = !!refs.git && (ref ? ref !== refs.base : true) && !istMedien(sel);
    const medien = istMedien(sel);
    const lines = content && !content.secret && !content.binary && !content.tooBig && !medien ? highlight(content.text, sel) : null;
    const dl = diff && diff.diff ? diff.diff.split('\n') : null;
    return (
      <div style={css('display:flex;flex-direction:column;min-height:0')}>
        <div style={css('padding:10px 12px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--bd)')}>
          <div style={css('display:flex;gap:8px;align-items:center')}>
            <button onClick={() => { setSel(''); setContent(null); setDiff(null); }} style={css('padding:5px 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px;flex:0 0 auto')}>← Liste</button>
            <span title={sel} style={css(mono + 'font-size:12.5px;flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left')}><bdi>{sel}</bdi></span>
            {L && <span title={L.tip} style={css('font-size:11px;font-weight:600;color:' + L.c)}>{L.t}</span>}
            {content && content.size > 0 && <span style={css(mu + 'flex:0 0 auto;white-space:nowrap')}>{groesseText(content.size)}</span>}
            <button onClick={() => { try { navigator.clipboard.writeText(sel); notify('Pfad kopiert'); } catch { /* */ } }} title="Pfad kopieren" aria-label="Pfad kopieren" style={css('padding:5px 8px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px')}>Pfad</button>
          </div>
          {!medien && <div style={css('display:flex;gap:6px')}>
            {(['datei', 'diff'] as const).map((v) => {
              const off = v === 'diff' && !canDiff;
              return <button key={v} disabled={off} onClick={() => switchView(v)} aria-pressed={view === v} style={css('padding:4px 12px;border-radius:999px;font-size:12.5px;cursor:' + (off ? 'default' : 'pointer') + ';border:1px solid ' + (view === v ? 'var(--acc)' : 'var(--bd)') + ';background:' + (view === v ? 'var(--pan2)' : 'transparent') + ';color:' + (view === v ? 'var(--acc)' : 'var(--tx)') + (off ? ';opacity:.45' : ''))}>{v === 'datei' ? 'Datei' : 'Änderungen'}</button>;
            })}
          </div>}
        </div>
        <div className="sbscroll" style={css('overflow:auto;max-height:calc(100vh - 230px);padding:8px 0')}>
          {view === 'datei' && medien && <DateiMedium projectId={projectId} path={sel} stand={ref} groesse={content?.size} />}
          {view === 'datei' && !medien && !content && <div style={css('padding:12px;' + mu)}>Wird geladen …</div>}
          {view === 'datei' && !medien && content && content.secret && <div style={css('padding:12px;font-size:13px;color:var(--warn)')}>Diese Datei kann Schlüssel enthalten. Ihr Inhalt wird hier nie angezeigt.</div>}
          {view === 'datei' && !medien && content && content.binary && <div style={css('padding:12px;font-size:13px;color:var(--mu)')}>Binärdatei, {content.size} Byte. Keine Vorschau.</div>}
          {view === 'datei' && !medien && content && content.tooBig && <div style={css('padding:12px;font-size:13px;color:var(--mu)')}>Die Datei ist zu groß für die Vorschau.</div>}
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
        {list && (
          <DateiBaum baum={tree} offen={open} allesOffen={forceOpen} marken={(list.changes || {}) as Record<string, Marke>} sel={sel}
            onOrdner={(p) => ordnerUmschalten(p)} onDatei={openFile} />
        )}
        {list && list.truncated && <div style={css('padding:8px 6px;' + mu)}>Die Liste ist auf 6000 Dateien begrenzt.</div>}
      </div>
    </div>
  );
}
