// Bausteine des Reiters Vorhaben: aufklappbarer Text, Hinweis ueber dem Eingabefeld, wachsende Eingabe und
// der Zweig eines Vorhabens. Ausgelagert aus PlanPanel.tsx, damit die Datei unter ihrer Grenze bleibt.
// Nur verschoben, nichts umgebaut.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { btn, btnOn, field, ghost, small } from './vorhabenDaten';
import { DiktatLeiste, micLevels } from './Diktat';
import { stueckelStarten, anhaengen, type Stueckel } from './diktatStueckel';

// Erste nicht leere Zeile, fuer die gekuerzte Anzeige
export const ersteZeile = (t: string) => (t.split(/\r?\n/).find((x) => x.trim()) || '').trim();

// Text, der gekuerzt beginnt und sich per Klick voll aufklappen laesst (und wieder zu)
export function AuskText({ text, zeilen = 1, gross, eigen }: { text: string; zeilen?: number; gross?: boolean; eigen?: boolean }) {
  const [auf, setAuf] = useState(false); const ref = useRef<HTMLDivElement>(null); const [kuerzbar, setKuerzbar] = useState(true);
  useLayoutEffect(() => { const e = ref.current; if (!e || auf) return; setKuerzbar(zeilen === 1 ? (text.trim().includes('\n') || e.scrollWidth > e.clientWidth + 1) : e.scrollHeight > e.clientHeight + 1); }, [text, auf, zeilen]);
  const basis = (gross ? 'font-size:12.5px;line-height:1.5;' : '') + 'min-width:0;overflow-wrap:anywhere;';
  const zu = zeilen === 1 ? 'flex:1 1 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' : 'overflow:hidden;display:-webkit-box;-webkit-line-clamp:' + zeilen + ';-webkit-box-orient:vertical;white-space:pre-wrap;';
  const offen = (zeilen === 1 ? 'flex:1 1 0;' : '') + 'white-space:pre-wrap;';
  const kopf = zeilen === 1 && !auf ? ersteZeile(text) : text;
  const toggle = () => { if (kuerzbar || auf) setAuf(!auf); };
  return (
    <div style={css(eigen ? 'display:flex;flex-direction:column;gap:2px;' : zeilen === 1 ? 'flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px;' : 'display:flex;flex-direction:column;gap:2px;')}>
      <div ref={ref} onClick={toggle} title={kuerzbar || auf ? (auf ? 'Zuklappen' : 'Ganzen Text aufklappen') : undefined} style={css(basis + (auf ? offen : zu) + (kuerzbar || auf ? 'cursor:pointer;' : ''))}>{kopf}</div>
      {(kuerzbar || auf) && <button onClick={toggle} aria-expanded={auf} style={css('all:unset;cursor:pointer;align-self:flex-start;font-size:11px;color:var(--acc)')}>{auf ? 'Weniger anzeigen' : 'Ganzen Text zeigen'}</button>}
    </div>
  );
}
// Hinweis über dem Eingabefeld, solange Text eingegeben, aber noch nicht abgeschickt ist.
// Das x blendet ihn für genau diesen Text aus, wird das Feld geleert, verschwindet er von selbst.
export function UngesendetBanner({ text }: { text: string }) {
  const [weg, setWeg] = useState('');
  const t = text.trim();
  if (!t || weg === t) return null;
  return (
    <div role="status" aria-live="polite" style={css('display:flex;align-items:center;gap:8px;padding:3px 4px 3px 9px;border:1px solid var(--bd);border-radius:8px;background:var(--pan2,var(--pan));font-size:11.5px;animation:plIn .16s ease-out')}>
      <span aria-hidden="true">✎</span>
      <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Text ist eingegeben, aber noch nicht abgeschickt.</span>
      <button type="button" onClick={() => setWeg(t)} aria-label="Hinweis schließen" title="Hinweis schließen" style={css(ghost + 'flex:0 0 auto;padding:0 5px;font-size:12px')}>✕</button>
    </div>
  );
}
// Mehrzeilige Eingabe, die mit dem Text wächst (bis etwa 40 Prozent der Fensterhöhe) und sich von Hand vergrößern lässt
export function AutoText({ id, value, onChange, onSubmit, disabled, placeholder, kompakt, davor, danach }: { kompakt?: boolean; davor?: React.ReactNode; danach?: React.ReactNode; id: string; value: string; onChange: (v: string) => void; onSubmit: () => void; disabled: boolean; placeholder: string }) {
  const ref = useRef<HTMLTextAreaElement>(null); const manual = useRef(false);
  // Diktat: Aufnahme im Browser, stückweise Abschrift über den Server (diktatStueckel.ts), ohne Zeitgrenze.
  // Jedes Stück läuft über denselben onChange-Weg wie getippter Text; Fehler stehen sichtbar unter dem Feld.
  const valRef = useRef(value); valRef.current = value;
  const recRef = useRef<Stueckel | null>(null);
  const pegelRef = useRef<{ actx: any; timer: number } | null>(null);
  const uhrRef = useRef(0);
  const [auf, setAuf] = useState(false); const [ms, setMs] = useState(0);
  const [schreibt, setSchreibt] = useState(false); const [dErr, setDErr] = useState('');
  const pegelStoppen = () => {
    const p = pegelRef.current; pegelRef.current = null;
    if (p) { clearInterval(p.timer); try { p.actx?.close(); } catch { /* */ } }
    if (uhrRef.current) { clearInterval(uhrRef.current); uhrRef.current = 0; }
  };
  useEffect(() => () => { pegelStoppen(); recRef.current?.abbrechen(); recRef.current = null; }, []);
  const diktat = async () => {
    if (recRef.current) { beenden(); return; }
    if (schreibt) return;
    setDErr('');
    try {
      const a = await stueckelStarten({
        // Jedes erkannte Stück sofort anhängen, damit man beim Sprechen mitliest
        beiText: (t) => onChange(anhaengen(valRef.current, t)),
        beiFehler: (e) => setDErr(e.message || 'Ein Stück des Diktats ist fehlgeschlagen.')
      });
      recRef.current = a; setAuf(true); setMs(0);
      a.fertig.catch(() => { /* der Fehler kommt über beenden() beim Aufrufer an */ });
      // Pegel für die Wellenlinie: Lautstärke (Effektivwert) alle 50 ms, ohne React Zustand
      try {
        const actx = new ((window as any).AudioContext || (window as any).webkitAudioContext)();
        const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(a.stream).connect(an);
        const lv = new Float32Array(an.fftSize);
        const timer = window.setInterval(() => { an.getFloatTimeDomainData(lv); let q = 0; for (let i = 0; i < lv.length; i++) q += lv[i] * lv[i]; micLevels.cb?.(Math.sqrt(q / lv.length)); }, 50);
        pegelRef.current = { actx, timer };
      } catch { /* Aufnahme geht auch ohne Pegelanzeige */ }
      const start = Date.now();
      uhrRef.current = window.setInterval(() => setMs(Date.now() - start), 200);
    } catch (e: any) { setDErr(e?.message || 'Diktieren konnte nicht gestartet werden.'); }
  };
  const beenden = async () => {
    const a = recRef.current; if (!a) return;
    recRef.current = null; setAuf(false); pegelStoppen(); setSchreibt(true);
    try {
      a.stop();
      const r = await a.fertig;
      if (!r.stuecke && !r.fehler) setDErr('Es wurde keine Sprache erkannt. Bitte noch einmal sprechen.');
    } catch (e: any) { setDErr(e?.message || 'Die Abschrift ist fehlgeschlagen.'); }
    finally { setSchreibt(false); }
  };
  const verwerfen = () => {
    const a = recRef.current; if (!a) return;
    recRef.current = null; setAuf(false); setMs(0); pegelStoppen(); a.abbrechen();
  };
  useEffect(() => {
    const el = ref.current; if (!el || manual.current) return;
    el.style.height = 'auto'; el.style.height = Math.min(Math.max(el.scrollHeight + 2, kompakt ? 40 : 64), Math.round(window.innerHeight * 0.4)) + 'px';
  }, [value, kompakt]);
  return <div style={css('position:relative;display:flex;flex-direction:column;gap:3px')}>
    {(auf || schreibt) && <DiktatLeiste rec={auf} ms={ms} onCancel={auf ? verwerfen : () => setSchreibt(false)} onDone={beenden} />}
    <div style={css(kompakt ? 'display:flex;align-items:flex-end;gap:4px' : 'display:flex;flex-direction:column')}>
    <textarea id={id} ref={ref} value={value} disabled={disabled} placeholder={placeholder} rows={kompakt ? 1 : 3}
    onChange={(e) => onChange(e.target.value)} onMouseUp={() => { const el = ref.current; if (el && el.style.height && Math.abs(el.offsetHeight - el.scrollHeight) > 4) manual.current = el.offsetHeight > el.scrollHeight; }}
    onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSubmit(); } }}
    style={css(field + 'line-height:1.5;max-height:70vh;font-family:inherit;' + (kompakt ? 'flex:1 1 0;min-width:0;resize:none;min-height:40px;padding:9px 11px;box-sizing:border-box;' : 'resize:vertical;min-height:64px;padding-right:34px;'))} />
    {davor}
    {!(auf || schreibt) && <button type="button" onClick={diktat} disabled={disabled} aria-label="Diktieren" aria-pressed={false} title="Text diktieren: aufnehmen, sprechen, bestätigen"
      style={css((kompakt ? 'flex:0 0 auto;width:40px;height:40px;' : 'position:absolute;top:6px;right:6px;width:24px;height:24px;') + 'display:flex;align-items:center;justify-content:center;border:none;border-radius:50%;background:transparent;cursor:pointer;padding:0;color:var(--mut,inherit);')}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
    </button>}
    {danach}
    </div>
    {dErr && <div role="alert" aria-live="polite" style={css('font-size:12px;color:var(--err);line-height:1.4')}>{dErr}</div>}
  </div>;
}

// Ergebnis eines Vorhabens im eigenen Zweig: was darin steckt, Vorschau der Änderung in einer zweiten Kopie der App, und Übernahme nur dieses einen Vorhabens
type ZweigInfo = { branch: string; da: boolean; basis?: string; ahead?: number; commits?: string[]; dateien?: string[]; konflikt?: string; vorschau?: { url: string } | null };
export function ZweigBox({ base, id, nr, umgesetzt, notify, onDone }: { base: string; id: string; nr: string; umgesetzt: boolean; notify: (m: string) => void; onDone: (r: any) => void }) {
  const [z, setZ] = useState<ZweigInfo | null>(null); const [busy, setBusy] = useState(''); const [sure, setSure] = useState(false);
  const load = useCallback(() => api(base + '/items/' + id + '/zweig').then((r: any) => setZ(r)).catch(() => setZ(null)), [base, id]);
  useEffect(() => { setZ(null); setSure(false); load(); }, [load]);
  if (!z || !z.da) return null;
  const run = async (what: string, f: () => Promise<any>) => { setBusy(what); try { await f(); } catch (e: any) { notify(e.message); } setBusy(''); load(); };
  const vorschau = () => run('v', async () => { const r = await api(base + '/items/' + id + '/vorschau', { method: 'POST', body: {} }); window.dispatchEvent(new CustomEvent('webui-aenderung', { detail: { projectId: base.split('/')[3], url: r.url } })); });
  const stop = () => run('s', () => api(base + '/items/' + id + '/vorschau', { method: 'DELETE', body: {} }));
  const merge = () => run('m', async () => { const r = await api(base + '/items/' + id + '/vormerken', { method: 'POST', body: { an: true } }); onDone(r); notify('Nr. ' + nr + ' ist für den Hauptzweig vorgemerkt. Zusammengeführt und eingespielt wird im Reiter Abnahme.'); });
  return (
    <div style={css('display:flex;flex-direction:column;gap:6px;padding:9px 10px;border:1px solid var(--acc);border-radius:8px;font-size:12px')}>
      <div style={{ fontWeight: 600 }}>Ergebnis dieses Vorhabens liegt im Zweig {z.branch}</div>
      {z.ahead ? (<>
        <div style={css(small)}>Übernommen wird nur Nr. {nr}, nichts anderes: {z.ahead} {z.ahead === 1 ? 'Commit' : 'Commits'}, {(z.dateien || []).length} {(z.dateien || []).length === 1 ? 'Datei' : 'Dateien'} gegenüber {z.basis}.</div>
        {(z.commits || []).length > 0 && <div style={css(small + 'overflow-wrap:anywhere')}>Commits: {(z.commits || []).join(' · ')}</div>}
        <div style={css(small + 'overflow-wrap:anywhere;font-family:\'JetBrains Mono\',monospace')}>{(z.dateien || []).join(', ')}</div>
        <div style={css('color:' + (z.konflikt ? 'var(--err)' : 'var(--ok)'))}>{z.konflikt ? '✕ Konflikt mit ' + z.basis + ': ' + z.konflikt : '✓ Lässt sich ohne Konflikt zusammenführen'}</div>
      </>) : <div style={css(small)}>Der Zweig enthält nichts, was nicht schon in {z.basis} steht.</div>}
      <div style={css('display:flex;flex-wrap:wrap;gap:6px;align-items:center')}>
        {z.ahead ? (z.vorschau
          ? <><button onClick={() => window.dispatchEvent(new CustomEvent('webui-aenderung', { detail: { projectId: base.split('/')[3], url: z.vorschau!.url } }))} style={css(btn)}>Im Browser öffnen</button><button disabled={!!busy} onClick={stop} style={css(btn)}>Änderungsserver beenden</button></>
          : <button disabled={!!busy} onClick={vorschau} title="Startet den Code dieses Zweigs im Änderungsserver (Port 4790), mit einer Kopie deiner Daten. Der Änderungsserver zeigt immer genau ein Vorhaben, ein neuer Start ersetzt das bisherige. Er läuft weiter, wenn du die Hauptanwendung neu einspielst." style={css(btn)}>{busy === 'v' ? 'Startet (Build läuft) …' : 'Im Änderungsserver testen'}</button>) : null}
        {umgesetzt && <button disabled={!!busy || !!z.konflikt} onClick={() => { if (sure) { setSure(false); merge(); } else { setSure(true); setTimeout(() => setSure(false), 4000); } }} title={'Merkt ' + z.branch + ' für den Hauptzweig vor; zusammengeführt wird beim Einspielen im Reiter Abnahme.'} style={css(btnOn + (z.konflikt ? 'opacity:.45;' : ''))}>{busy === 'm' ? 'Merkt vor …' : sure ? 'Wirklich nur Nr. ' + nr + ' vormerken?' : 'Nur Nr. ' + nr + ' vormerken'}</button>}
      </div>
      {z.vorschau && <div style={css(small)}>Der Änderungsserver zeigt dieses Vorhaben unter {z.vorschau.url}. Nur testen: er teilt Projektordner und LiteLLM mit der Hauptanwendung, darin keine Läufe starten.</div>}
    </div>
  );
}
// Eine Zeile unter einem umgesetzten Vorhaben: Umfang, Konfliktstatus und, bei Konflikt, das Einarbeiten des Hauptzweigs
export function ZweigZeile({ base, id, notify }: { base: string; id: string; notify: (m: string) => void }) {
  const [z, setZ] = useState<ZweigInfo | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(base + '/items/' + id + '/zweig').then((r: any) => setZ(r)).catch(() => setZ(null)), [base, id]);
  useEffect(() => { load(); }, [load]);
  if (!z || !z.da) return null;
  const einarbeiten = async () => { setBusy(true); try { await api(base + '/items/' + id + '/basis', { method: 'POST', body: {} }); notify('Hauptzweig eingearbeitet. Bitte noch einmal testen.'); } catch (e: any) { notify(e.message); } setBusy(false); load(); };
  return (
    <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;padding:0 4px 3px 4px;font-size:11.5px;' + 'color:var(--mu)')}>
      <span>{z.ahead ? z.ahead + (z.ahead === 1 ? ' Commit' : ' Commits') + ' · ' + (z.dateien || []).length + ((z.dateien || []).length === 1 ? ' Datei' : ' Dateien') : 'nichts Neues gegenüber ' + z.basis}</span>
      {(z.ahead || 0) > 0 && <span style={css('color:' + (z.konflikt ? 'var(--err)' : 'var(--ok)'))} title={z.konflikt || ''}>{z.konflikt ? '✕ Konflikt mit ' + z.basis : '✓ lässt sich sauber übernehmen'}</span>}
      {z.konflikt && <button disabled={busy} onClick={einarbeiten} title={'Führt ' + z.basis + ' in den Zweig dieses Vorhabens zusammen. Bei Konflikt bleibt der Zweig unverändert.'} style={css(ghost + 'padding:0 4px;color:var(--acc);text-decoration:underline')}>{busy ? 'Arbeitet ein …' : 'Hauptzweig einarbeiten'}</button>}
    </div>
  );
}
