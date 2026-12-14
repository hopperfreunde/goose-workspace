// Der Fehlerstreifen über der Bühne: was im Rahmen schiefgeht, steht hier lesbar, und ein Klick gibt ihn an den Chat.
import React from 'react';
import { css } from './css';
import { knopf } from './artefaktStil';

export type Fehler = { art: string; text: string } | null;

export function ArtefaktFehler({ fehler, titel, fassung, onAnChat, onAusblenden }: { fehler: Fehler; titel: string; fassung: number; onAnChat?: (t: string) => void; onAusblenden: () => void }) {
  if (!fehler) return null;
  return (
    <div role="alert" style={css('display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;margin:6px 10px 0;padding:6px 9px;border:1px solid var(--err);border-radius:9px;background:color-mix(in srgb, var(--err) 12%, transparent);font-size:12px')}>
      <div style={css('flex:1 1 160px;min-width:0;overflow-wrap:anywhere')}>
        <div style={css('font-weight:600;color:var(--err)')}>{fehler.art}</div>
        <div style={css('font-family:\'JetBrains Mono\',monospace;font-size:11px;margin-top:2px')}>{fehler.text}</div>
      </div>
      {onAnChat && <button onClick={() => onAnChat('Im Artefakt «' + titel + '» (Fassung v' + fassung + ') tritt ein Fehler auf: ' + fehler.text + '\n\nBitte behebe ihn und schreibe den Block mit demselben Titel erneut.')} style={css(knopf)}>An den Chat</button>}
      <button onClick={onAusblenden} aria-label="Fehler ausblenden" style={css(knopf)}>Ausblenden</button>
    </div>
  );
}
