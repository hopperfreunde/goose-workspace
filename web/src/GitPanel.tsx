// Reiter Git und GitHub in der rechten Leiste: echter Stand des Projektordners, Abgleich, Pull, Push.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { Release } from './Release';
import { GitLogbuch } from './GitLogbuch';

type G = { isRepo: boolean; branch?: string; remote?: string; remoteUrl?: string; upstream?: string; ahead?: number; behind?: number; changed?: { flag: string; name: string }[]; last?: string };
const btn = (primary: boolean, off: boolean) => 'padding:8px 14px;border-radius:9px;font-size:13px;cursor:' + (off ? 'default' : 'pointer') + ';' + (primary ? 'border:0;background:var(--acc);color:var(--onacc);font-weight:500;' : 'border:1px solid var(--bd);background:transparent;color:var(--tx);') + (off ? 'opacity:.45;' : '');
const mono = "font-family:'JetBrains Mono',monospace;overflow-wrap:anywhere;";

// S9: Die Merge Freigabe des offenen Chats gehoert zum Reiter Git, nicht mehr ins Dashboard.
export function GitPanel({ projectId, chatId, notify, openDash }: { projectId: string | null; chatId?: string | null; notify: (m: string) => void; openDash: () => void }) {
  const [g, setG] = useState<G | null>(null);
  const [busy, setBusy] = useState('');
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState('');
  // S11: zwei Seiten, «Zustand» wie bisher und «Logbuch» als Verlauf mit Spuren
  const [seite, setSeite] = useState<'zustand' | 'logbuch'>('zustand');
  // Der Elternbereich übergibt bei jedem Neuzeichnen eine neue notify Funktion. Stünde sie in den
  // Abhängigkeiten der Ladefunktion, leerte sich der Reiter bei jedem Takt eines laufenden Chats und
  // flackerte. Der Verweis hält immer die aktuelle Funktion, ohne dass die Abhängigkeiten wechseln.
  const melde = useRef(notify); melde.current = notify;
  const leiste = (
    <div style={css('display:flex;gap:4px;padding:12px 16px 0')}>
      {([['zustand', 'Zustand'], ['logbuch', 'Logbuch']] as const).map(([k, t]) => (
        <button key={k} onClick={() => setSeite(k)} aria-pressed={seite === k} style={css('padding:5px 11px;border:1px solid ' + (seite === k ? 'var(--acc)' : 'var(--bd)') + ';border-radius:999px;background:' + (seite === k ? 'var(--acc)' : 'transparent') + ';color:' + (seite === k ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;font-weight:500')}>{t}</button>
      ))}
    </div>
  );
  const load = useCallback((still = false) => { if (!projectId) return; return api('/api/projects/' + projectId + '/git').then((r) => setG(r.git)).catch((e) => { if (!still) melde.current(e.message); }); }, [projectId]);
  // Beim Projektwechsel leeren, danach nur still nachladen: der Inhalt bleibt stehen, bis neue Daten da sind.
  useEffect(() => { setG(null); setMsg(''); setAsk(false); }, [projectId]);
  // Der stille Takt meldet keinen Fehler, sonst käme bei einem kaputten Repository alle fünf Sekunden ein Hinweis.
  useEffect(() => { load(); const iv = setInterval(() => { if (!document.hidden) load(true); }, 5000); return () => clearInterval(iv); }, [load]);
  const op = async (k: string) => {
    setBusy(k); setMsg('');
    try { const r = await api('/api/projects/' + projectId + '/git/' + k, { body: {} }); setG(r.git); setMsg(k === 'fetch' ? 'Abgleich mit GitHub abgeschlossen' : k === 'pull' ? 'Pull abgeschlossen' : 'Gepusht'); }
    catch (e: any) { notify(e.message); load(); }
    finally { setBusy(''); setAsk(false); }
  };
  if (!projectId) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Lose Chats haben kein Projekt und damit kein git Repository.</div>;
  if (seite === 'logbuch') return <div style={css('display:flex;flex-direction:column;min-height:0')}>{leiste}<div style={css('padding:12px 16px 0;flex:1 1 auto;min-height:0;overflow:auto')}><GitLogbuch key={projectId} projectId={projectId} notify={notify} /></div></div>;
  if (!g) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Wird geladen …</div>;
  if (!g.isRepo) return <div style={css('padding:14px 16px;font-size:13px;color:var(--mu)')}>Der Projektordner ist kein git Repository.</div>;
  const dirty = (g.changed || []).length;
  const canPush = !!g.remote && !busy && (!g.upstream || (g.ahead || 0) > 0);
  const canPull = !!g.remote && !!g.upstream && !busy && (g.behind || 0) > 0;
  const lab = (t: string) => <div style={css('color:var(--mu);margin-top:6px')}>{t}</div>;
  return (
    <div style={css('display:flex;flex-direction:column;min-height:0')}>
      {leiste}
      <div style={css('padding:14px 16px;display:flex;flex-direction:column;gap:14px')}>
      <div style={css('display:flex;flex-direction:column;gap:2px;font-size:12.5px')}>
        <div style={css('color:var(--mu)')}>Zweig</div>
        <div style={css(mono)}>{g.branch}</div>
        {lab('Remote')}
        <div style={css(mono)}>{g.remote ? g.remote + ', ' + (g.remoteUrl || '') : 'keines eingerichtet'}</div>
        {g.remote && lab('Stand gegenüber GitHub')}
        {g.remote && <div>{!g.upstream ? 'Der Zweig ist noch nicht auf GitHub' : (g.ahead || 0) + ' Commits noch nicht auf GitHub, ' + (g.behind || 0) + ' neue auf GitHub noch nicht lokal'}</div>}
        {g.last && lab('Letzter Commit')}
        {g.last && <div style={css(mono)}>{g.last}</div>}
      </div>
      <div>
        <div style={css('font-size:12.5px;color:var(--mu);margin-bottom:6px')}>{dirty ? dirty + ' geänderte Dateien, noch nicht committet' : 'Keine ungesicherten Änderungen'}</div>
        <div style={css(mono + 'display:flex;flex-direction:column;gap:2px;font-size:12.5px')}>
          {(g.changed || []).slice(0, 15).map((f) => <div key={f.name}><span style={css('color:var(--acc)')}>{f.flag}</span> {f.name}</div>)}
          {dirty > 15 && <div style={css('color:var(--mu)')}>… und {dirty - 15} weitere</div>}
        </div>
      </div>
      {g.remote && (
        <div style={css('display:flex;flex-wrap:wrap;gap:8px')}>
          <button disabled={!!busy} onClick={() => op('fetch')} style={css(btn(false, !!busy))}>{busy === 'fetch' ? 'Gleicht ab …' : 'Abgleichen'}</button>
          <button disabled={!canPull} onClick={() => op('pull')} title={!canPull ? 'Es gibt nichts zu holen' : 'Holt neue Commits von GitHub, nur ohne Merge'} style={css(btn(false, !canPull))}>{busy === 'pull' ? 'Holt …' : 'Pull'}</button>
          <button disabled={!canPush} onClick={() => setAsk(true)} title={!canPush ? 'Es gibt nichts zu pushen' : ''} style={css(btn(canPush, !canPush))}>Push</button>
        </div>
      )}
      {ask && (
        <div style={css('border:1px solid var(--warn);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;font-size:13px')}>
          <div style={css('font-weight:500')}>Das geht an GitHub</div>
          <div style={css(mono + 'font-size:12px')}>git push {g.upstream ? '' : '-u '}{g.remote} {g.branch}</div>
          <div style={css('color:var(--mu);font-size:12.5px')}>Geprüft: keine versionierten Schlüssel oder .env Dateien. plan/ und PLAN.md bleiben draußen, wenn sie in .git/info/exclude stehen.</div>
          <div style={css('display:flex;gap:8px')}>
            <button onClick={() => op('push')} disabled={!!busy} style={css(btn(true, !!busy))}>{busy === 'push' ? 'Pusht …' : 'Pushen'}</button>
            <button onClick={() => setAsk(false)} style={css(btn(false, false))}>Abbrechen</button>
          </div>
        </div>
      )}
      {msg && <div style={css('font-size:13px;color:var(--ok)')}>{msg}</div>}
      {chatId && (
        <div>
          <div style={css('font-size:12px;color:var(--mu);margin-bottom:6px')}>Merge Freigabe für den offenen Chat</div>
          <Release chatId={chatId} running={false} notify={notify} />
        </div>
      )}
      <div style={css('border-top:1px solid var(--bd);padding-top:10px;font-size:12px;color:var(--mu);display:flex;flex-direction:column;gap:8px')}>
        <div>Der Merge des Agentenzweigs in den Hauptzweig geschieht lokal und automatisch, sobald ein Lauf alle Prüfungen besteht. Was dabei auffällt, steht im Dashboard.</div>
        <div><button onClick={openDash} style={css('padding:6px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px')}>Merge Stand im Dashboard</button></div>
        <div>Ohne Remote oder ohne Anmeldung scheitert Push und Pull mit einer Meldung. Die App speichert kein Token, die Anmeldung liegt beim Git Credential Manager oder bei gh.</div>
      </div>
      </div>
    </div>
  );
}
