import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

const overlay = 'position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(5,7,10,.62);display:flex;align-items:flex-start;justify-content:center;padding:110px 16px;z-index:40';
const box = (w: number) => `width:100%;max-width:${w}px;box-sizing:border-box;background:var(--pan);border:1px solid var(--bd);border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.45)`;
const field = 'width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font:inherit';
const btnGhost = 'padding:8px 14px;border:1px solid var(--bd);border-radius:9px;background:transparent;cursor:pointer;font-size:13px';
const btnMain = (on: boolean) => 'padding:8px 14px;border:0;border-radius:9px;font-size:13px;font-weight:500;' + (on ? 'background:var(--acc);color:var(--onacc);cursor:pointer;' : 'background:var(--pan2);color:var(--mu);cursor:not-allowed;');

export type RecipeReq = { rid: string; parameters: { key: string; description?: string; requirement?: string; default?: string }[] };
export type DialogsProps = {
  recipe: { req: RecipeReq; projectFolder: string | null } | null;
  onRecipe: (rid: string, values: Record<string, string> | null) => void;
  rename: { title: string; text: string; kind: string } | null;
  onRename: (text: string | null) => void;
  picker: { description: string; start: string } | null;
  onPicker: (folder: string | null) => void;
};

export function Dialogs(p: DialogsProps) {
  return (
    <>
      {p.recipe && <RecipeParams key={p.recipe.req.rid} {...p.recipe} onDone={p.onRecipe} />}
      {p.picker && <FolderPicker key={p.picker.description} {...p.picker} onDone={p.onPicker} />}
      {p.rename && <Rename key={p.rename.title + p.rename.kind} {...p.rename} onDone={p.onRename} />}
    </>
  );
}

function useEsc(fn: () => void) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') fn(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [fn]);
}

function RecipeParams({ req, projectFolder, onDone }: { req: RecipeReq; projectFolder: string | null; onDone: (rid: string, v: Record<string, string> | null) => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(req.parameters.map((q) => [q.key, q.key === 'repo' && projectFolder ? projectFolder : (q.default ?? '')])));
  const missing = req.parameters.some((q) => q.requirement === 'required' && !String(vals[q.key] || '').trim());
  useEsc(() => onDone(req.rid, null));
  return (
    <div style={css(overlay)}>
      <div role="dialog" aria-modal="true" aria-labelledby="rptitle" style={css(box(560))}>
        <h2 id="rptitle" style={css('margin:0 0 4px;font-size:16px;font-weight:600')}>Parameter für das Rezept</h2>
        <p style={css('margin:0 0 14px;font-size:13px;color:var(--mu)')}>Goose fragt diese Werte ab, bevor der Auftrag startet.</p>
        <div style={css('display:flex;flex-direction:column;gap:12px')}>
          {req.parameters.map((q) => (
            <div key={q.key}>
              <label htmlFor={'rp-' + q.key} style={css('display:block;font-size:12px;color:var(--mu);margin-bottom:4px')}>{q.key}{q.requirement === 'required' ? ' *' : ''}{q.description ? ' · ' + q.description : ''}</label>
              {q.key === 'auftrag'
                ? <textarea id={'rp-' + q.key} rows={4} value={vals[q.key]} onChange={(e) => setVals({ ...vals, [q.key]: e.target.value })} style={css(field + ';resize:vertical')} />
                : <input id={'rp-' + q.key} value={vals[q.key]} onChange={(e) => setVals({ ...vals, [q.key]: e.target.value })} style={css(field)} />}
            </div>
          ))}
        </div>
        <div style={css('display:flex;justify-content:flex-end;gap:8px;margin-top:18px')}>
          <button onClick={() => onDone(req.rid, null)} style={css(btnGhost)}>Abbrechen</button>
          <button disabled={missing} onClick={() => onDone(req.rid, vals)} style={css(btnMain(!missing))}>Rezept starten</button>
        </div>
      </div>
    </div>
  );
}

function Rename({ title, text, kind, onDone }: { title: string; text: string; kind: string; onDone: (t: string | null) => void }) {
  const [v, setV] = useState(text);
  useEsc(() => onDone(null));
  const ok = !!v.trim() && v.trim() !== text;
  return (
    <div style={css(overlay)} onMouseDown={(e) => { if (e.target === e.currentTarget) onDone(null); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="rntitle" style={css(box(460))}>
        <h2 id="rntitle" style={css('margin:0 0 12px;font-size:16px;font-weight:600')}>{kind === 'project' ? 'Projekt umbenennen' : 'Chat umbenennen'}</h2>
        <label htmlFor="rnfield" style={css('display:block;font-size:12px;color:var(--mu);margin-bottom:4px')}>Neuer Name für „{title}“</label>
        <input id="rnfield" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) onDone(v.trim()); }} style={css(field)} />
        <div style={css('display:flex;justify-content:flex-end;gap:8px;margin-top:18px')}>
          <button onClick={() => onDone(null)} style={css(btnGhost)}>Abbrechen</button>
          <button disabled={!ok} onClick={() => onDone(v.trim())} style={css(btnMain(ok))}>Umbenennen</button>
        </div>
      </div>
    </div>
  );
}

type FsView = { path: string; parent: string | null; roots: string[]; home: string; sep: string; entries: { name: string }[] };

function FolderPicker({ description, start, onDone }: { description: string; start: string; onDone: (f: string | null) => void }) {
  const [view, setView] = useState<FsView | null>(null);
  const [typed, setTyped] = useState(start);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  useEsc(() => onDone(null));
  const go = (p: string, fallbackHome = false) => {
    setBusy(true);
    api<FsView>('/api/fs?path=' + encodeURIComponent(p))
      .then((v) => { setView(v); setTyped(v.path); setErr(''); })
      .catch((e) => { if (fallbackHome) go(''); else setErr(e.message); })
      .finally(() => setBusy(false));
  };
  useEffect(() => { go(start, true); }, []);
  const join = (name: string) => (view ? (view.path.endsWith(view.sep) ? view.path + name : view.path + view.sep + name) : name);
  const mk = () => {
    if (!view || !newName.trim()) return;
    api<FsView>('/api/fs/mkdir', { body: { parent: view.path, name: newName } })
      .then((v) => { setView(v); setTyped(v.path); setCreating(false); setNewName(''); setErr(''); })
      .catch((e) => setErr(e.message));
  };
  const row = 'display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:7px 10px;border:0;border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px';
  return (
    <div style={css(overlay)} onMouseDown={(e) => { if (e.target === e.currentTarget) onDone(null); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="fptitle" style={css(box(620))}>
        <h2 id="fptitle" style={css('margin:0 0 12px;font-size:16px;font-weight:600')}>{description}</h2>
        {view && view.roots.length > 1 && (
          <div style={css('display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px')} aria-label="Laufwerke">
            {view.roots.map((r) => <button key={r} onClick={() => go(r)} style={css(btnGhost + ';padding:4px 10px;font-size:12px')}>{r}</button>)}
          </div>
        )}
        <div style={css('display:flex;gap:8px;margin-bottom:8px')}>
          <button onClick={() => view && view.parent && go(view.parent)} disabled={!view || !view.parent} aria-label="Eine Ebene höher" style={css(btnGhost + ';padding:6px 10px')}>↑</button>
          <button onClick={() => view && go(view.home)} aria-label="Persönlicher Ordner" style={css(btnGhost + ';padding:6px 10px')}>Home</button>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(typed); }} aria-label="Pfad" spellCheck={false} style={css(field + ";font-family:'JetBrains Mono',monospace;font-size:12.5px")} />
        </div>
        <div role="listbox" aria-label="Ordner" style={css('height:300px;overflow-y:auto;border:1px solid var(--bd);border-radius:9px;background:var(--bg);padding:4px;opacity:' + (busy ? '.6' : '1'))}>
          {view && view.entries.length === 0 && <div style={css('padding:12px;font-size:13px;color:var(--mu)')}>Keine Unterordner</div>}
          {view && view.entries.map((e) => (
            <button key={e.name} role="option" aria-selected={false} onClick={() => go(join(e.name))} className="nav" style={css(row)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={css('flex:0 0 auto;color:var(--mu)')}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
              <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{e.name}</span>
            </button>
          ))}
        </div>
        {err && <div role="alert" style={css('margin-top:8px;font-size:12.5px;color:var(--err)')}>{err}</div>}
        {creating && (
          <div style={css('display:flex;gap:8px;margin-top:10px')}>
            <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') mk(); }} placeholder="Name des neuen Ordners" aria-label="Name des neuen Ordners" style={css(field)} />
            <button onClick={mk} disabled={!newName.trim()} style={css(btnMain(!!newName.trim()))}>Anlegen</button>
            <button onClick={() => { setCreating(false); setNewName(''); }} style={css(btnGhost)}>Abbrechen</button>
          </div>
        )}
        <div style={css('display:flex;justify-content:space-between;gap:8px;margin-top:16px')}>
          <button onClick={() => setCreating(true)} disabled={!view} style={css(btnGhost)}>Neuer Ordner</button>
          <div style={css('display:flex;gap:8px')}>
            <button onClick={() => onDone(null)} style={css(btnGhost)}>Abbrechen</button>
            <button onClick={() => view && onDone(view.path)} disabled={!view} style={css(btnMain(!!view))}>Diesen Ordner wählen</button>
          </div>
        </div>
      </div>
    </div>
  );
}
