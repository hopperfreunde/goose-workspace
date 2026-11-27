// Karte für Rückfragen des Planers: einfache Fragen mit Auswahlknöpfen, einer Empfehlung und einem Freitextfeld.
import React, { useState } from 'react';
import { css } from './css';

export type Rueckfrage = { id: string; fragen: { id: string; frage: string; warum: string; optionen: { id: string; text: string; empfohlen: boolean }[] }[] };
type Antwort = { id: string; optionId?: string; text?: string };

export function RueckfrageKarte({ rf, onSend }: { rf: Rueckfrage; onSend: (antworten: Antwort[]) => Promise<void> | void }) {
  // Start: die empfohlene Option ist vorgewählt, ein Klick auf Senden übernimmt also die Empfehlung
  const [pick, setPick] = useState<Record<string, string>>(() => Object.fromEntries(rf.fragen.map((f) => [f.id, (f.optionen.find((o) => o.empfohlen) || f.optionen[0]).id])));
  const [free, setFree] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const ready = rf.fragen.every((f) => pick[f.id] !== 'frei' || (free[f.id] || '').trim().length > 2);
  const send = async () => {
    setBusy(true);
    try { await onSend(rf.fragen.map((f) => (pick[f.id] === 'frei' ? { id: f.id, text: (free[f.id] || '').trim() } : { id: f.id, optionId: pick[f.id] }))); } finally { setBusy(false); }
  };
  const row = (sel: boolean) => 'display:flex;align-items:flex-start;gap:9px;padding:8px 10px;border:1px solid ' + (sel ? 'var(--acc)' : 'var(--bd)') + ';border-radius:9px;cursor:pointer;background:' + (sel ? 'color-mix(in srgb,var(--acc) 10%,transparent)' : 'transparent') + ';font-size:13.5px;line-height:1.4;';
  return (
    <div style={css('border:1px solid var(--warn);border-radius:12px;background:var(--pan);padding:14px 16px;display:flex;flex-direction:column;gap:14px')}>
      <div style={css('font-weight:600;font-size:14px')}>{rf.fragen.length === 1 ? 'Der Planer braucht eine Entscheidung von dir' : 'Der Planer braucht ' + rf.fragen.length + ' Entscheidungen von dir'}</div>
      {rf.fragen.map((f) => (
        <div key={f.id} style={css('display:flex;flex-direction:column;gap:7px')}>
          <div style={css('font-size:14px;color:var(--tx)')}>{f.frage}</div>
          {f.warum && <div style={css('font-size:12px;color:var(--mu);line-height:1.4')}>{f.warum}</div>}
          {f.optionen.map((o) => (
            <label key={o.id} style={css(row(pick[f.id] === o.id))}>
              <input type="radio" name={rf.id + f.id} checked={pick[f.id] === o.id} onChange={() => setPick({ ...pick, [f.id]: o.id })} style={css('margin-top:3px')} />
              <span style={css('flex:1 1 auto')}>{o.text}</span>
              {o.empfohlen && <span style={css('flex:0 0 auto;font-size:11px;color:var(--ok);border:1px solid var(--ok);border-radius:999px;padding:0 7px')}>empfohlen</span>}
            </label>
          ))}
          <label style={css(row(pick[f.id] === 'frei'))}>
            <input type="radio" name={rf.id + f.id} checked={pick[f.id] === 'frei'} onChange={() => setPick({ ...pick, [f.id]: 'frei' })} style={css('margin-top:3px')} />
            <span style={css('flex:1 1 auto;display:flex;flex-direction:column;gap:6px')}>
              <span>Etwas anderes</span>
              {pick[f.id] === 'frei' && <textarea autoFocus rows={2} value={free[f.id] || ''} onChange={(e) => setFree({ ...free, [f.id]: e.target.value })} placeholder="Schreib in eigenen Worten, was gelten soll" style={css('width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--bd);color:var(--tx);font:inherit;resize:vertical')} />}
            </span>
          </label>
        </div>
      ))}
      <div style={css('display:flex;justify-content:flex-end')}>
        <button disabled={busy || !ready} onClick={send} style={css('padding:7px 16px;border:0;border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:13px;font-weight:500;opacity:' + (busy || !ready ? '.5' : '1'))}>{busy ? 'Wird gesendet' : 'Antwort senden'}</button>
      </div>
    </div>
  );
}
