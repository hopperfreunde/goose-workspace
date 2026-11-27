// Auswahl des Zielprojekts beim Verschieben eines Vorhabens (Rechtsklick in der offenen Liste).
// Reine Bedienung: die Arbeit macht der Server unter /plan/verschieben, siehe server/verschieben.ts.
import React, { useState } from 'react';
import { api } from './api';
import { css } from './css';

export type KleinesProjekt = { id: string; name: string };
const knopf = 'border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);font-size:12px;padding:6px 10px;cursor:pointer';
const knopfAn = 'border:1px solid var(--acc);border-radius:7px;background:var(--acc);color:#0b0b0b;font-size:12px;font-weight:600;padding:6px 10px;cursor:pointer';

export function VerschiebenDialog({ base, ids, titel, verbund, projekte, eigenId, notify, onClose, onFertig }: {
  base: string; ids: string[]; titel: string; verbund: string | null;
  projekte: KleinesProjekt[]; eigenId: string;
  notify: (m: string) => void; onClose: () => void; onFertig: () => void;
}) {
  const [busy, setBusy] = useState('');
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');
  const ziele = projekte.filter((p) => p.id !== eigenId && p.name.toLowerCase().includes(suche.trim().toLowerCase()));
  const geh = async (p: KleinesProjekt) => {
    if (busy) return; setBusy(p.id); setFehler('');
    try {
      const r = await api(base + '/verschieben', { method: 'POST', body: { ziel: p.id, ids } });
      const n = Array.isArray(r?.verschoben) ? r.verschoben.length : ids.length;
      notify(n <= 1 ? 'Nr. ' + String((r?.verschoben?.[0]?.neu || '').slice(2)) + ' ist jetzt in «' + p.name + '»' : n + ' Vorhaben sind jetzt in «' + p.name + '»');
      onFertig();
    } catch (e: any) { setFehler(e.message); setBusy(''); }
  };
  return (
    <div style={css('position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="In ein anderes Projekt verschieben" style={css('width:min(420px,100%);max-height:82vh;overflow:auto;border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px;display:flex;flex-direction:column;gap:9px;box-shadow:0 12px 40px rgba(0,0,0,.4)')}>
        <div style={css('font-size:14px;font-weight:600')}>In ein anderes Projekt verschieben</div>
        <div style={css('font-size:12.5px;line-height:1.5')}>{titel}</div>
        <div style={css('font-size:11.5px;line-height:1.5;color:var(--mu)')}>
          {verbund
            ? 'Der Verbund «' + verbund + '» wandert als Ganzes mit allen Teilen. Im anderen Projekt bekommt alles neue Nummern, die Beschreibung geht mit.'
            : 'Das Vorhaben verliert seine Nummer und bekommt im anderen Projekt eine neue. Die Beschreibung geht mit.'}
        </div>
        {projekte.filter((p) => p.id !== eigenId).length > 8 && (
          <input autoFocus value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Projekt suchen" style={css('border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);font-size:12.5px;padding:6px 8px;font-family:inherit')} />
        )}
        <div style={css('display:flex;flex-direction:column;gap:4px')}>
          {ziele.map((p) => (
            <button key={p.id} onClick={() => geh(p)} disabled={!!busy} style={css((busy === p.id ? knopfAn : knopf) + ';text-align:left;' + (busy && busy !== p.id ? 'opacity:.5;cursor:default;' : ''))}>
              {busy === p.id ? 'Wird verschoben …' : p.name}
            </button>
          ))}
          {ziele.length === 0 && <div style={css('font-size:12px;color:var(--mu)')}>Kein anderes Projekt gefunden.</div>}
        </div>
        {fehler && <div role="status" style={css('font-size:12px;line-height:1.5;color:var(--err)')}>{fehler}</div>}
        <div style={css('display:flex;justify-content:flex-end')}>
          <button onClick={onClose} style={css(knopf)}>Abbrechen</button>
        </div>
      </div>
    </div>
  );
}
