// Knopf „Auto. Zuweisen“ in den Einstellungen unter Rollen (Vorhaben Nr. 77).
// Erst kommt eine Warnung, erst nach „Zuweisen“ belegt der Server alle Rollen nach fester Regel neu und speichert das.
import React, { useState } from 'react';
import { api } from './api';
import { css } from './css';
import type { LL } from './SettingsExtra';

const BTN = 'padding:7px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px;';
const MATTE = 'position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px';
const FENSTER = 'width:min(430px,100%);border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:16px;display:flex;flex-direction:column;gap:10px';

export function AutoZuweisen({ ll, notify }: { ll: LL; notify: (t: string) => void }) {
  const [offen, setOffen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Ein Doppelklick öffnet nur einen Dialog: solange geprüft wird oder der Dialog offen ist, bewirkt der zweite Klick nichts.
  const klick = () => {
    if (offen || busy) return;
    setBusy(true);
    api('/api/llm/catalog').then((r: any) => {
      const da = (r.models || []).filter((m: any) => !m.tags?.nochat && !String(m.keyEnv || '').startsWith('ABO:'));
      if (!da.length) notify('Keine Modelle verfügbar. Lege zuerst unter Modelle einen Zugang mit Schlüssel an.');
      else setOffen(true);
    }).catch((e: any) => notify(e.message)).finally(() => setBusy(false));
  };
  const zuweisen = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r: any = await api('/api/llm/auto-zuweisen', { method: 'POST', body: {} });
      await ll.reload(); setOffen(false);
      notify('Auto. Zuweisen: ' + (r.zugeteilt?.length || 0) + ' Rollen mit einem Modell belegt.');
    } catch (e: any) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <button onClick={klick} disabled={busy} title="Belegt alle Rollen nach fester Regel mit dem passendsten Modell" style={css(BTN)}>{busy && !offen ? 'Prüfe Modelle…' : 'Auto. Zuweisen'}</button>
      {offen && (
        <div style={css(MATTE)} onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setOffen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Auto. Zuweisen" style={css(FENSTER)}>
            <div style={css('font-size:14px;font-weight:600')}>Modelle automatisch zuweisen?</div>
            <div style={css('font-size:12.5px;line-height:1.5')}>Bestehende manuelle Modellzuweisungen werden dabei überschrieben. Jede Rolle bekommt danach genau ein Modell, das nach fester Regel am besten zu ihren Anforderungen passt. Das lässt sich danach nicht in einem Schritt zurücknehmen.</div>
            <div style={css('display:flex;gap:8px;justify-content:flex-end')}>
              <button onClick={() => setOffen(false)} disabled={busy} style={css(BTN)}>Abbrechen</button>
              <button onClick={zuweisen} disabled={busy} style={css(BTN + 'border-color:var(--acc);color:var(--acc);font-weight:600')}>{busy ? 'Wird zugewiesen…' : 'Zuweisen'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
