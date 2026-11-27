// Zweistufige Freigabe für Merge und Push eines Auftrags: feste Prüfungen der App, dann Prüfung durch den Orchestrator, dann eigener Knopf.
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Check = { name: string; ok: boolean | null; detail: string };
type Rel = {
  ok: boolean; checks: Check[]; base: string; branch: string; ahead: number; files: string[]; stat: string; remote: string;
  review: { pending: boolean; verdict: string | null; text: string } | null;
  merged?: { at: number; pushed: boolean; log: string; auto?: boolean };
  auto?: { merged: boolean; at: number; error?: string };
};

const box = 'border:1px solid var(--bd);border-radius:14px;background:var(--pan);padding:16px';
const btn = (primary: boolean, off: boolean) => 'padding:7px 14px;border-radius:9px;font-size:13px;cursor:' + (off ? 'default' : 'pointer') + ';' + (primary ? 'border:0;background:var(--acc);color:var(--onacc);font-weight:500;' : 'border:1px solid var(--bd);background:transparent;color:var(--tx);') + (off ? 'opacity:.45;' : '');

export function Release({ chatId, running, notify }: { chatId: string; running: boolean; notify: (m: string) => void }) {
  const [rel, setRel] = useState<Rel | null>(null);
  const [busy, setBusy] = useState('');
  const [push, setPush] = useState(false);
  const load = useCallback(() => { api('/api/chats/' + chatId + '/release').then((r) => setRel(r.release)).catch(() => {}); }, [chatId]);
  useEffect(() => { load(); }, [load]);
  // Wenn ein Lauf endet, kann der automatische Merge das Ergebnis geändert haben
  useEffect(() => { if (!running) { const t = setTimeout(load, 1500); return () => clearTimeout(t); } }, [running, load]);
  // Während die Prüfung durch den Orchestrator läuft, regelmäßig nachsehen
  useEffect(() => { if (!rel?.review?.pending) return; const t = setInterval(load, 3000); return () => clearInterval(t); }, [rel?.review?.pending, load]);
  const call = async (k: string, path: string, body?: unknown) => {
    setBusy(k);
    try { const r = await api('/api/chats/' + chatId + '/release/' + path, { body: body ?? {} }); setRel(r.release); }
    catch (e: any) { notify(e.message); load(); }
    finally { setBusy(''); }
  };
  const rv = rel?.review;
  const canReview = !!rel?.ok && !running && !rv?.pending && !rel?.merged;
  const canMerge = !!rel?.ok && rv?.verdict === 'JA' && !running && !rel?.merged;
  const mark = (ok: boolean | null) => (ok === true ? { m: '✓', c: 'var(--ok)' } : ok === false ? { m: '!', c: 'var(--err)' } : { m: '?', c: 'var(--warn)' });

  return (
    <section aria-label="Merge Freigabe" style={css(box)}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;margin-bottom:10px')}>
        <h2 style={css('margin:0;font-size:13px;font-weight:600')}>Merge Freigabe</h2>
        <span style={css('font-size:12.5px;color:var(--mu)')}>{rel ? rel.branch + ' → ' + rel.base + (rel.stat ? ', ' + rel.stat : '') : 'Normalfall: automatischer Merge nach dem Lauf. Hier nur bei Abweichungen'}</span>
      </div>
      {rel && (
        <div style={css('display:flex;flex-direction:column;gap:4px;margin-bottom:12px')}>
          {rel.checks.map((c) => { const k = mark(c.ok); return (
            <div key={c.name} style={css('display:flex;gap:8px;font-size:13px')}>
              <span style={css('flex:0 0 14px;color:' + k.c + ';font-weight:600')}>{k.m}</span>
              <span style={css('flex:1 1 0;min-width:0')}>{c.name}{c.detail ? <span style={css('color:var(--mu)')}>{' · ' + c.detail}</span> : null}</span>
            </div>); })}
          {rel.files.length > 0 && <div style={css("margin-top:6px;font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--mu);overflow-wrap:anywhere")}>{rel.files.slice(0, 30).join('  ')}{rel.files.length > 30 ? '  … +' + (rel.files.length - 30) : ''}</div>}
        </div>
      )}
      {rv && (
        <div style={css('margin-bottom:12px;padding:10px 12px;border-radius:10px;border:1px solid ' + (rv.verdict === 'JA' ? 'var(--ok)' : rv.pending ? 'var(--bd)' : 'var(--warn)'))}>
          <div style={css('font-size:13px;font-weight:500')}>{rv.pending ? 'Der Orchestrator prüft den Diff …' : rv.verdict === 'JA' ? 'Orchestrator: Freigabe erteilt' : rv.verdict === 'NEIN' ? 'Orchestrator: keine Freigabe' : 'Orchestrator: Antwort ohne eindeutige Freigabezeile'}</div>
          {!rv.pending && rv.text && <div style={css('margin-top:4px;font-size:12.5px;color:var(--mu);white-space:pre-wrap;max-height:160px;overflow-y:auto')}>{rv.text.trim().slice(-1200)}</div>}
        </div>
      )}
      {rel?.auto && !rel.merged && (
        <div style={css('margin-bottom:12px;font-size:13px;color:var(--warn)')}>{rel.auto.error ? 'Automatischer Merge fehlgeschlagen und zurückgenommen: ' + rel.auto.error : rel.ok ? 'Automatischer Merge nicht ausgeführt: der Zweig enthält nichts Neues.' : 'Automatischer Merge nicht ausgeführt, weil eine Prüfung nicht besteht (siehe Liste). Nach der Korrektur manuell prüfen und freigeben.'}</div>
      )}
      {rel?.merged && (
        <div style={css('margin-bottom:12px;font-size:13px;color:var(--ok)')}>{(rel.merged.auto ? 'Automatisch gemergt' : 'Gemergt') + (rel.merged.pushed ? ' und gepusht' : '') + ' um ' + new Date(rel.merged.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</div>
      )}
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:8px')}>
        <button disabled={!!busy} onClick={() => call('check', 'check')} style={css(btn(!rel, !!busy))}>{busy === 'check' ? 'Prüft …' : rel ? 'Erneut prüfen' : '1. Prüfen'}</button>
        <button disabled={!canReview || !!busy} onClick={() => call('review', 'review')} title={rel && !rel.ok ? 'Erst müssen alle festen Prüfungen bestehen' : ''} style={css(btn(!!rel?.ok && !rv, !canReview || !!busy))}>2. Vom Orchestrator prüfen lassen</button>
        <span style={css('flex:1 1 0')} />
        {rel?.remote && <label style={css('display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--mu)')}><input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} />danach nach {rel.remote} pushen</label>}
        <button disabled={!canMerge || !!busy} onClick={() => { if (window.confirm('Zweig ' + rel!.branch + ' jetzt in ' + rel!.base + ' mergen' + (push ? ' und pushen' : '') + '?')) call('merge', 'merge', { push }); }} style={css(btn(canMerge, !canMerge || !!busy))}>{busy === 'merge' ? 'Merge läuft …' : '3. Merge ausführen'}</button>
      </div>
    </section>
  );
}
