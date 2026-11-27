// Kleiner Zähler in der Kopfzeile: wie viele Vorhaben und Chats gerade arbeiten (Schritt S8).
// Er ist absichtlich unsichtbar, wenn nichts läuft, und öffnet beim Klick den Reiter Lauf,
// damit man auch bei geschlossener rechter Leiste sieht, dass etwas arbeitet.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Zaehl = { anzahl: number; wartet: number };

export function LaufZaehler({ onOpen }: { onOpen: () => void }) {
  const [z, setZ] = useState<Zaehl>({ anzahl: 0, wartet: 0 });
  useEffect(() => {
    let weg = false;
    const f = () => api('/api/lauf').then((r: any) => {
      if (weg) return;
      const vorhaben = r.vorhaben || []; const chats = r.chats || [];
      setZ({ anzahl: vorhaben.length + chats.length, wartet: vorhaben.filter((v: any) => v.zustand === 'wartet').length + chats.filter((c: any) => c.wartetAufDich).length });
    }).catch(() => { /* Anzeige nur */ });
    f(); const iv = setInterval(f, 8000); return () => { weg = true; clearInterval(iv); };
  }, []);
  if (!z.anzahl) return null;
  const farbe = z.wartet ? 'var(--warn)' : 'var(--acc)';
  return (
    <button onClick={onOpen} title={z.wartet ? z.wartet + ' davon warten auf dich' : 'Es arbeitet gerade etwas. Klick öffnet den Reiter Lauf.'} style={css('display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;border:1px solid ' + farbe + ';background:transparent;color:' + farbe + ';font-size:12px;cursor:pointer')}>
      <span style={css('width:7px;height:7px;border-radius:50%;background:' + farbe + ';animation:gdp 1.2s infinite ease-in-out')} />
      {z.anzahl === 1 ? '1 arbeitet' : z.anzahl + ' arbeiten'}
    </button>
  );
}
