// Wiedervorlage über der Liste: offene Punkte, an denen sich lange nichts bewegt hat, und Verweise,
// die ins Leere zeigen. Der Chronist schlägt vor, Chris entscheidet; ein Klick öffnet den Eintrag.
import React from 'react';
import { css } from './css';
import type { Vorschlag } from './standDaten';

type Props = { liste: Vorschlag[]; aufEintrag: (id: string) => void };

const ART: Record<string, string> = { wiedervorlage: 'liegt', ueberholt: 'überholt', verknuepfen: 'verknüpft' };

export function StandWiedervorlage({ liste, aufEintrag }: Props) {
  if (!liste.length) return null;
  const zeige = liste.slice(0, 4);
  const rest = liste.length - zeige.length;
  return (
    <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap;border:1px solid var(--bd);border-radius:10px;padding:7px 10px')}>
      <span style={css('font-size:11.5px;font-weight:600;color:var(--warn);flex:0 0 auto')} title="Der Chronist hat diese Punkte gefunden. Er verschiebt nichts; du entscheidest.">
        Wiedervorlage · {liste.length}
      </span>
      {zeige.map((x) => (
        <button key={x.art + x.eintrag + x.titel} onClick={() => aufEintrag(x.eintrag)}
          title={x.text + ' — Klick öffnet den Eintrag'}
          style={css('max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;height:24px;padding:0 9px;border:1px solid var(--bd);border-radius:999px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:11.5px')}>
          <span style={css('color:var(--mu)')}>{ART[x.art] || x.art} · </span>{x.titel}
        </button>
      ))}
      {rest > 0 && <span style={css('font-size:11.5px;color:var(--mu)')}>+{rest} weitere</span>}
    </div>
  );
}
