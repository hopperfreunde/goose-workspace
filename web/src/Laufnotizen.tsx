// Laufnotizen eines Vorhabens in der Detailansicht: Hinweise von Chris, Antworten auf Rückfragen und Rückmeldungen des Prüfers
// aus dem aktuellen Lauf. Sie speisen den Block «Nachbesserungsauftrag» der Auftragsdatei (server/laufnotizen.ts, Fahrplan S2).
import React, { useState } from 'react';
import { css } from './css';

export type Laufnotiz = { art: 'start' | 'chris' | 'antwort' | 'pruefer'; text: string; at: string };

const NAME: Record<Laufnotiz['art'], string> = { start: 'Lauf gestartet', chris: 'Hinweis von dir', antwort: 'Antwort auf Rückfrage', pruefer: 'Rückmeldung des Prüfers' };
const small = 'font-size:11px;color:var(--mu);';

export function Laufnotizen({ notizen }: { notizen?: Laufnotiz[] }) {
  const [alle, setAlle] = useState(false);
  const l = Array.isArray(notizen) ? notizen : [];
  // Standard: nur der aktuelle Lauf (ab der letzten Startmarke), auf Wunsch alle
  let ab = 0; l.forEach((n, i) => { if (n.art === 'start') ab = i; });
  const zeigen = (alle ? l : l.slice(ab)).filter((n) => alle || n.art !== 'start');
  if (!l.some((n) => n.art !== 'start')) return null;
  const zeit = (at: string) => { const d = new Date(at); return isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  return (
    <div data-laufnotizen style={css('display:flex;flex-direction:column;gap:5px')}>
      <div style={css('display:flex;gap:8px;align-items:center')}>
        <span style={css(small + 'font-size:10.5px;letter-spacing:.04em')}>LAUFNOTIZEN</span>
        {ab > 0 && <button onClick={() => setAlle(!alle)} style={css('background:none;border:0;padding:0;cursor:pointer;' + small)}>{alle ? 'nur aktueller Lauf' : 'auch frühere Läufe'}</button>}
      </div>
      {zeigen.length === 0 && <div style={css(small)}>Im aktuellen Lauf noch keine Notizen.</div>}
      {zeigen.map((n, k) => (
        <div key={k} style={css('font-size:12px;line-height:1.5;padding:5px 8px;border-radius:8px;border-left:3px solid ' + (n.art === 'pruefer' ? 'var(--warn)' : n.art === 'start' ? 'var(--bd)' : 'var(--acc)') + ';background:var(--bg)')}>
          <div style={css(small + 'font-size:10.5px')}>{NAME[n.art]}{zeit(n.at) ? ' · ' + zeit(n.at) : ''}</div>
          {n.art !== 'start' && <div style={css('white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto')}>{n.text}</div>}
        </div>
      ))}
    </div>
  );
}
