// Karte unter einer Antwort im Chat: hier steckt ein Artefakt (eine Vorschau), ein Klick öffnet sie im Reiter Artefakte.
// Bewusst schmal gehalten, damit die Antwort selbst die Hauptsache bleibt.
import React from 'react';
import { css } from './css';
import type { Artefakt } from './artefaktModell';

export function ArtefaktKarte({ a, onOeffnen }: { a: Artefakt; onOeffnen: () => void }) {
  const n = a.fassungen.length;
  return (
    <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 12px;border:1px solid var(--bd);border-radius:11px;background:var(--pan)')}>
      <span aria-hidden="true" style={css('flex:0 0 auto;width:30px;height:30px;border-radius:8px;background:var(--bg);border:1px solid var(--bd);display:inline-flex;align-items:center;justify-content:center;color:var(--acc)')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <line x1="3" y1="9" x2="21" y2="9" />
          <circle cx="6.5" cy="6.5" r="1" />
        </svg>
      </span>
      <span style={css('flex:1 1 140px;min-width:0')}>
        <span style={css('display:block;font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{a.titel}</span>
        <span style={css('display:block;font-size:11.5px;color:var(--mu)')}>
          {(a.art === 'react' ? 'React' : 'HTML') + (n > 1 ? ' · ' + n + ' Fassungen' : '') + ' · zum Ansehen und Ausprobieren'}
        </span>
      </span>
      <button onClick={onOeffnen} style={css('flex:0 0 auto;height:28px;padding:0 12px;border:1px solid var(--acc);border-radius:8px;background:transparent;color:var(--acc);cursor:pointer;font-size:12.5px')}>
        Vorschau öffnen
      </button>
    </div>
  );
}
