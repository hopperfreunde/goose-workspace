// Anzeige und Bedienung des Workspace Browsers (externe Seiten). Die Seite läuft isoliert im Backend, hier kommen nur Bilder an und Eingaben gehen zurück.
import React, { useEffect, useRef, useState } from 'react';
import { css } from './css';
import { api, withToken } from './api';

type St = { laeuft: boolean; url: string; titel: string; laedt: boolean; zurueck: boolean; vor: boolean; fehler?: string; blockiert: number };
const btn = 'flex:0 0 auto;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const mod = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
const post = (sub: string, body: unknown) => api('/api/browser/' + sub, { method: 'POST', body }).catch(() => {});

export function BrowserView({ startUrl, notify }: { startUrl: string; notify: (m: string) => void }) {
  const [st, setSt] = useState<St | null>(null);
  const [verbunden, setVerbunden] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const dim = useRef({ b: 1280, h: 800 });
  const lastMove = useRef(0);
  const down = useRef(false);

  // Stream der Bilder und des Status
  useEffect(() => {
    const es = new EventSource(withToken('/api/browser/stream'));
    es.onopen = () => setVerbunden(true); es.onerror = () => setVerbunden(false);
    es.addEventListener('frame', (e: MessageEvent) => { try { const f = JSON.parse(e.data); dim.current = { b: f.b || dim.current.b, h: f.h || dim.current.h }; if (img.current) img.current.src = 'data:image/jpeg;base64,' + f.d; } catch { /* */ } });
    es.addEventListener('status', (e: MessageEvent) => { try { setSt(JSON.parse(e.data)); } catch { /* */ } });
    return () => es.close();
  }, []);

  // Zieladresse öffnen, sobald sie sich ändert
  useEffect(() => { if (startUrl) api('/api/browser/open', { method: 'POST', body: { url: startUrl } }).catch((e) => notify(e.message)); }, [startUrl]);

  // Größe des Browsers an den Platz anpassen
  useEffect(() => {
    const el = box.current; if (!el) return; let t: any;
    // Schmale Leiste: Seite in Desktopbreite rendern und verkleinert zeigen
    const send = () => { const r = el.getBoundingClientRect(); if (r.width > 100 && r.height > 100) { const b = Math.max(r.width, 1000); post('size', { b, h: r.height * (b / r.width) }); } };
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(send, 400); }); ro.observe(el); t = setTimeout(send, 600);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, []);

  // Mausrad braucht einen nicht passiven Listener, damit die Leiste nicht mitscrollt
  useEffect(() => {
    const el = box.current; if (!el) return;
    const h = (e: WheelEvent) => { e.preventDefault(); const p = pos(e); post('mouse', { art: 'wheel', x: p.x, y: p.y, dx: e.deltaX, dy: e.deltaY, mod: mod(e) }); };
    el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h);
  }, []);

  const pos = (e: { clientX: number; clientY: number }) => { const r = (img.current || box.current!).getBoundingClientRect(); return { x: ((e.clientX - r.left) * dim.current.b) / Math.max(1, r.width), y: ((e.clientY - r.top) * dim.current.h) / Math.max(1, r.height) }; };
  const taste = (e: React.MouseEvent) => (e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left');
  const onDown = (e: React.MouseEvent) => { box.current?.focus(); down.current = true; const p = pos(e); post('mouse', { art: 'down', x: p.x, y: p.y, taste: taste(e), klicks: e.detail || 1, mod: mod(e) }); };
  const onUp = (e: React.MouseEvent) => { down.current = false; const p = pos(e); post('mouse', { art: 'up', x: p.x, y: p.y, taste: taste(e), klicks: e.detail || 1, mod: mod(e) }); };
  const onMove = (e: React.MouseEvent) => { const now = performance.now(); if (now - lastMove.current < 40) return; lastMove.current = now; const p = pos(e); post('mouse', { art: 'move', x: p.x, y: p.y, mod: mod(e) }); };
  const onKey = (art: 'down' | 'up') => (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) return; // Einfügen läuft über das Paste Ereignis
    e.preventDefault(); const einzeln = e.key.length === 1 && !e.ctrlKey && !e.metaKey;
    post('key', { art, key: e.key, code: e.code, text: einzeln ? e.key : e.key === 'Enter' ? '\r' : undefined, vk: e.keyCode, mod: mod(e) });
  };
  const onPaste = (e: React.ClipboardEvent) => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); if (t) post('text', { text: t }); };

  const nav = (aktion: string) => post('nav', { aktion });
  const ib = (on: boolean) => btn + (on ? '' : 'opacity:.4;cursor:default;');
  return (
    <div style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:6px')}>
      <div style={css('display:flex;align-items:center;gap:6px')}>
        <button style={css(ib(!!st?.zurueck))} disabled={!st?.zurueck} onClick={() => nav('zurueck')} aria-label="Zurück" title="Zurück">‹</button>
        <button style={css(ib(!!st?.vor))} disabled={!st?.vor} onClick={() => nav('vor')} aria-label="Vor" title="Vor">›</button>
        <button style={css(btn)} onClick={() => nav('neu')} aria-label="Neu laden" title="Neu laden">Neu laden</button>
        <div style={css('flex:1 1 0;min-width:0;font-size:11.5px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={st?.url}>{st?.laedt ? 'Lädt … ' : ''}{st?.titel || st?.url || (verbunden ? 'Browser startet …' : 'Verbinde …')}</div>
        <button style={css(btn)} onClick={() => post('stop', {})} title="Browser beenden und Verlauf verwerfen">Beenden</button>
      </div>
      <div ref={box} tabIndex={0} role="application" aria-label="Browserfenster. Eingaben gehen an die Seite."
        onMouseDown={onDown} onMouseUp={onUp} onMouseMove={onMove} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={onKey('down')} onKeyUp={onKey('up')} onPaste={onPaste}
        style={css('flex:1 1 0;min-height:380px;position:relative;border:1px solid var(--bd);border-radius:10px;background:#fff;overflow:hidden;outline-offset:2px;cursor:default')}>
        <img ref={img} alt="" draggable={false} style={css('position:absolute;inset:0;width:100%;height:100%;object-fit:fill;user-select:none;pointer-events:none;display:' + (st?.laeuft ? 'block' : 'none'))} />
        {!st?.laeuft && <div style={css('position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:13px;color:#666')}>Browser wird gestartet …</div>}
      </div>
      <div style={css('font-size:11.5px;color:var(--mu);line-height:1.5')}>
        {st?.fehler ? 'Fehler: ' + st.fehler + '. ' : ''}Die Seite läuft isoliert im Hintergrund, nur Bilder kommen hier an. Zugriffe auf lokale und private Adressen sind gesperrt{st?.blockiert ? ' (' + st.blockiert + ' blockiert)' : ''}. Downloads und Berechtigungen sind aus. Beenden verwirft Cookies und Verlauf.
      </div>
    </div>
  );
}
