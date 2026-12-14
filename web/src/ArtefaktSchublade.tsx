// Auf schmalen Geräten liegt der Chat als Schublade unter der Leinwand, damit man beim Gestalten nicht
// zwischen zwei Reitern springen muss. Hier steht nur die Anzeige der letzten Nachrichten.
import React from 'react';
import { css } from './css';
import { knopf as btn } from './artefaktStil';

export type SchubladeProps = {
  stuecke: { kind?: string; text?: string }[];
  onZu: () => void;
  onZumChat?: () => void;
};

export function ArtefaktSchublade({ stuecke, onZu, onZumChat }: SchubladeProps) {
  const letzte = stuecke.filter((s) => s.text && s.kind !== 'tool').slice(-2);
  return (
    <div style={css('border-top:1px solid var(--bd);background:var(--pan);padding:8px 10px;display:flex;flex-direction:column;gap:6px;max-height:34vh;overflow:auto;z-index:7')}>
      <div style={css('display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
        <span style={css('flex:1 1 0')}>Der Chat läuft weiter, während die Leinwand offen ist.</span>
        <button onClick={onZu} style={css(btn)}>Zuklappen</button>
        {onZumChat && <button onClick={onZumChat} style={css(btn)}>Zum Chat</button>}
      </div>
      {letzte.length === 0 && <div style={css('font-size:12px;color:var(--mu)')}>Noch keine Nachrichten.</div>}
      {letzte.map((s, i) => (
        <div key={i} style={css('padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);font-size:12px;color:' + (s.kind === 'user' ? 'var(--tx)' : 'var(--mu)') + ';white-space:pre-wrap;overflow-wrap:anywhere;max-height:90px;overflow:hidden')}>
          <div style={css('font-size:10.5px;color:var(--mu);margin-bottom:2px')}>{s.kind === 'user' ? 'Du' : 'Goose'}</div>
          {String(s.text || '').replace(/```artefakt[\s\S]*?```/g, '(Vorschau, siehe Leinwand)').slice(0, 400)}
        </div>
      ))}
    </div>
  );
}
