// Karte für offene Entscheidungen im Arbeitsverlauf: der Lauf wartet, du drückst, wie es weitergeht.
// Statt einer Aufforderung zum Tippen gibt es Knöpfe (weitermachen, neu bewerten, anhalten) und ein Feld für eigene Worte.
import React, { useState } from 'react';
import { css } from './css';

export type Aktion = {
  id: string; titel: string; text: string;
  optionen: { id: 'weiter' | 'neu' | 'anhalten'; text: string; empfohlen?: boolean }[];
  frei?: boolean; platzhalter?: string;
};

export function AktionKarte({ ak, onSend }: { ak: Aktion; onSend: (option: string, text?: string) => Promise<void> | void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const geh = async (option: string) => {
    if (option === 'frei' && text.trim().length < 3) return;
    setBusy(option);
    try { await onSend(option === 'frei' ? 'weiter' : option, option === 'frei' ? text.trim() : undefined); } finally { setBusy(null); }
  };
  const knopf = (empfohlen: boolean) => 'padding:8px 14px;border-radius:9px;cursor:pointer;font-size:13px;font-weight:500;font-family:inherit;'
    + (empfohlen ? 'border:0;background:var(--acc);color:var(--onacc);' : 'border:1px solid var(--bd);background:transparent;color:var(--tx);');
  return (
    <div style={css('border:1px solid var(--warn);border-radius:12px;background:var(--pan);padding:14px 16px;display:flex;flex-direction:column;gap:12px')}>
      <div style={css('font-weight:600;font-size:14px')}>{ak.titel}</div>
      {ak.text && <div style={css('font-size:13px;color:var(--mu);line-height:1.45;white-space:pre-wrap;max-height:190px;overflow-y:auto')}>{ak.text}</div>}
      <div style={css('display:flex;flex-wrap:wrap;gap:8px')}>
        {ak.optionen.map((o) => (
          <button key={o.id} disabled={busy !== null} onClick={() => geh(o.id)} style={css(knopf(!!o.empfohlen) + (busy !== null ? 'opacity:.5;' : ''))}>
            {busy === o.id ? '…' : o.text}
          </button>
        ))}
      </div>
      {ak.frei && (
        <div style={css('display:flex;gap:8px;align-items:flex-end')}>
          <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={ak.platzhalter || 'Oder hier schreiben, wie es weitergehen soll'} style={css('flex:1 1 0;min-width:0;box-sizing:border-box;padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--bd);color:var(--tx);font:inherit;resize:vertical')} />
          <button disabled={busy !== null || text.trim().length < 3} onClick={() => geh('frei')} style={css(knopf(false) + 'opacity:' + (text.trim().length < 3 || busy !== null ? '.5' : '1'))}>Senden</button>
        </div>
      )}
    </div>
  );
}
