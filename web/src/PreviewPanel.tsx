// Reiter Vorschau in der rechten Leiste: Entwicklungsseite des Projekts in einem Rahmen. Modus Web; Modus Android folgt später.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { BrowserView } from './BrowserView';

type Probe = { ok: boolean; status?: number; ms?: number; error?: string };
const mono = "font-family:'JetBrains Mono',monospace;";
const btn = 'flex:0 0 auto;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';

const COMMON = ['google.com', 'github.com', 'youtube.com', 'stackoverflow.com', 'developer.mozilla.org', 'npmjs.com', 'wikipedia.org', 'reddit.com', 'localhost:5173', 'localhost:3000', 'localhost:8080', '127.0.0.1:5173'];
const HIST = 'webui.preview.history';
const bare = (x: string) => x.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
// Adressen, die die App selbst liefert (/ansichten/...), gelten als lokal: sie erscheinen im Rahmen und auf jedem Geraet.
const isRelativ = (x: string) => /^\/(?!\/)/.test(String(x || '').trim());
const istEigenerName = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost');
const isLocalUrl = (x: string) => { if (isRelativ(x)) return true; try { const uu = new URL(x); if (uu.port === '4790') return false; return istEigenerName(uu.hostname.toLowerCase()); } catch { return false; } };
// Am Handy zeigt 127.0.0.1 auf das Handy selbst, nicht auf den Rechner. Deshalb wird eine lokale Adresse
// auf den Namen umgeschrieben, unter dem diese Oberfläche gerade geöffnet ist. Am Rechner ändert sich nichts.
function geraeteAdresse(u: string): string {
  if (!u || isRelativ(u) || typeof window === 'undefined') return u;
  try {
    const x = new URL(u);
    const hier = window.location.hostname;
    if (!istEigenerName(x.hostname.toLowerCase()) || !hier || istEigenerName(hier)) return u;
    x.hostname = hier;
    return x.toString();
  } catch { return u; }
}
function readHist(): string[] { try { const v = JSON.parse(localStorage.getItem(HIST) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 30) : []; } catch { return []; } }
function pushHist(u: string) { try { const b = bare(u).replace(/\/$/, ''); localStorage.setItem(HIST, JSON.stringify([b, ...readHist().filter((x) => x !== b)].slice(0, 30))); } catch { /* Speicher nicht verfügbar */ } }

export function PreviewPanel({ projectId, notify }: { projectId: string | null; notify: (m: string) => void }) {
  const [url, setUrl] = useState('');
  const [saved, setSaved] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [checking, setChecking] = useState(false);
  const [force, setForce] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [mode, setMode] = useState<'web' | 'android'>('web');
  const timer = useRef<any>(null);
  const inp = useRef<HTMLInputElement>(null);
  const del = useRef(false);
  const base = '/api/projects/' + projectId + '/preview';

  const check = useCallback(async (u: string) => {
    if (!projectId) return;
    setChecking(true);
    try { const r: Probe = await api(base + '/check?url=' + encodeURIComponent(u)); setProbe(r); if (r.ok) setNonce((n) => n + 1); }
    catch (e: any) { setProbe({ ok: false, error: e.message }); }
    finally { setChecking(false); }
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    api(base).then((r: { url: string; saved: boolean }) => { setUrl(r.url); setSaved(r.url); setIsSaved(r.saved); if (isRelativ(r.url)) setProbe({ ok: true, status: 200, ms: 0 }); else if (isLocalUrl(r.url)) check(r.url); }).catch((e) => notify(e.message));
  }, [projectId]);

  // Der Änderungsserver (Port 4790) setzt die Adresse von außen; er läuft im eingebauten Browser, nicht im Rahmen
  useEffect(() => {
    const h = (e: Event) => { if ((e as CustomEvent).detail !== projectId) return; api(base).then((r: { url: string; saved: boolean }) => { setUrl(r.url); setSaved(r.url); setIsSaved(r.saved); setMode('web'); setNonce((n) => n + 1); }).catch((x) => notify(x.message)); };
    window.addEventListener('webui-vorschau', h); return () => window.removeEventListener('webui-vorschau', h);
  }, [projectId]);

  // Solange die Seite nicht antwortet, alle 4 Sekunden erneut prüfen: ein Entwicklungsserver, der gerade startet, erscheint dann von selbst.
  useEffect(() => {
    clearTimeout(timer.current);
    if (projectId && saved && isLocalUrl(saved) && probe && !probe.ok && !checking && mode === 'web') timer.current = setTimeout(() => check(saved), 4000);
    return () => clearTimeout(timer.current);
  }, [probe, checking, saved, mode, projectId]);

  // Vervollständigung wie im Browser: erster Treffer aus Verlauf, dieser Projektadresse und gängigen Seiten; der ergänzte Rest ist markiert, Tab oder Pfeil rechts übernimmt, Entf verwirft.
  const onType = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value; setUrl(v);
    if (del.current || !v || /\s/.test(v) || /^[a-z]+:\/\//i.test(v) && v.length < 9) return;
    const q = bare(v); if (q.length < 1) return;
    const hit = [...readHist(), saved && bare(saved).replace(/\/$/, ''), ...COMMON].filter(Boolean).find((c) => c!.startsWith(q) && c!.length > q.length) as string | undefined;
    if (!hit) return;
    const withScheme = /^https?:\/\//i.test(v); const prefix = withScheme ? v.slice(0, v.indexOf('//') + 2) : '';
    const typedBare = v.slice(prefix.length); const rest = hit.slice(typedBare.length - (typedBare.toLowerCase().startsWith('www.') ? 4 : 0));
    const full = v + rest; setUrl(full);
    requestAnimationFrame(() => { try { inp.current?.setSelectionRange(v.length, full.length); } catch { /* Auswahl nicht möglich */ } });
  };

  const save = async () => {
    try { const r = await api(base, { method: 'PUT', body: { url } }); pushHist(r.url); setUrl(r.url); setSaved(r.url); setIsSaved(true); setForce(false); if (isRelativ(r.url)) setProbe({ ok: true, status: 200, ms: 0 }); else if (isLocalUrl(r.url)) check(r.url); else setProbe(null); }
    catch (e: any) { notify(e.message); }
  };

  if (!projectId) return <div style={css('padding:16px;' + 'font-size:13px;color:var(--mu)')}>Die Vorschau gehört zu einem Projekt. In losen Chats gibt es sie nicht.</div>;

  const dirty = url.trim() !== saved;
  const external = !!saved && !isLocalUrl(saved);
  const show = mode === 'web' && saved && !external && (probe?.ok || force);
  // Adresse, die der Rahmen und der Knopf Öffnen benutzen: am Handy auf den Rechner umgeschrieben.
  const ziel = geraeteAdresse(saved);
  const umgeschrieben = !!saved && ziel !== saved;
  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0')}>
      <div style={css('display:flex;gap:6px;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
        <button onClick={() => setMode('web')} aria-pressed={mode === 'web'} style={css(btn + (mode === 'web' ? 'background:var(--acc);color:#04201c;border-color:var(--acc);' : ''))}>Web</button>
        <button onClick={() => setMode('android')} aria-pressed={mode === 'android'} style={css(btn + (mode === 'android' ? 'background:var(--acc);color:#04201c;border-color:var(--acc);' : ''))}>Android</button>
      </div>
      {mode === 'android' ? (
        <div style={css('padding:16px;font-size:13px;color:var(--mu);line-height:1.5')}>Der Modus Android ist noch nicht gebaut. Er kommt nach dem Architekturentwurf für Android, weil Emulator und Bildübertragung vorher entschieden werden müssen.</div>
      ) : (<>
        <div style={css('display:flex;align-items:center;gap:4px;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
          <button className="ib" aria-label="Neu laden" title="Neu laden" onClick={() => (probe?.ok || force ? setNonce((n) => n + 1) : check(saved || url))}
            style={css('flex:0 0 auto;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--mu);cursor:pointer;display:inline-flex;align-items:center;justify-content:center')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7" /><polyline points="20 4 20 11 13 11" /></svg>
          </button>
          <label htmlFor="brurl" style={css('position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)')}>Adresse</label>
          <input id="brurl" ref={inp} value={url} onChange={onType} autoComplete="off" spellCheck={false}
            onKeyDown={(e) => { del.current = e.key === 'Backspace' || e.key === 'Delete'; if (e.key === 'Enter') save(); if ((e.key === 'Tab' || e.key === 'ArrowRight') && inp.current && inp.current.selectionStart !== inp.current.selectionEnd && inp.current.selectionEnd === url.length) { e.preventDefault(); inp.current.setSelectionRange(url.length, url.length); } }}
            style={css('flex:1 1 0;min-width:0;box-sizing:border-box;padding:6px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);' + mono + 'font-size:12px')} />
          {dirty && <button onClick={save} style={css(btn)}>Speichern</button>}
          {saved && <a href={ziel} target="_blank" rel="noreferrer" style={css(btn + 'display:inline-flex;align-items:center;text-decoration:none;')} title="In neuem Tab öffnen">Öffnen</a>}
        </div>
        <div style={css('padding:6px 12px;font-size:12px;color:var(--mu)')}>
          {isRelativ(saved) ? 'Seite aus der App selbst. Sie erscheint in jedem Browser, auch am Handy, und übersteht einen Neubau.' : external ? 'Externe Adresse: läuft im isolierten Workspace Browser.' : checking ? 'Prüfe Erreichbarkeit …' : probe?.ok ? 'Erreichbar (HTTP ' + probe.status + ', ' + probe.ms + ' ms). Änderungen am Code erscheinen bei Vite oder Next von selbst, sonst Neu laden.' : probe ? 'Nicht erreichbar: ' + (probe.error || 'keine Antwort') + '. Ich prüfe weiter alle 4 Sekunden.' : ''}
          {umgeschrieben ? ' Am Handy auf ' + ziel + ' umgeschrieben, weil 127.0.0.1 dort das Gerät selbst meint; der Entwicklungsserver muss dafür im Netz erreichbar sein.' : ''}
          {!external && !isSaved && saved ? ' Adresse ist aus package.json geraten, mit Speichern festlegen.' : ''}
        </div>
        <div style={css('flex:1 1 0;min-height:0;padding:0 12px 12px;display:flex;flex-direction:column;gap:8px')}>
          {show ? (
            <iframe key={ziel + nonce} src={ziel} title="Vorschau" referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
              style={css('flex:1 1 0;min-height:420px;border:1px solid var(--bd);border-radius:10px;background:#fff')} />
          ) : external ? (
            <BrowserView startUrl={saved} notify={notify} />
          ) : (
            <div style={css('flex:1 1 0;min-height:200px;border:1px dashed var(--bd);border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;text-align:center;font-size:13px;color:var(--mu)')}>
              <div>Unter dieser Adresse läuft gerade nichts. Starte den Entwicklungsserver des Projekts (zum Beispiel npm run dev) oder trage die richtige Adresse ein.</div>
              <button onClick={() => setForce(true)} style={css(btn)}>Rahmen trotzdem laden</button>
            </div>
          )}
          {show && <div style={css('font-size:11.5px;color:var(--mu)')}>Bleibt der Rahmen leer, verbietet die Seite die Einbettung. Das lässt sich von hier aus nicht erkennen; dann über Öffnen in einem eigenen Tab ansehen.</div>}
        </div>
      </>)}
    </div>
  );
}
