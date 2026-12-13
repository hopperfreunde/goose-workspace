// Der Rahmen «Koordinator» in der Seitenleiste: oben der Koordinator-Chat, darunter die Chats,
// die er leitet. Ein Chat kommt per Ziehen hinein (übergeben) und per Knopf wieder heraus (lösen).
// Gezeichnet wird nur; was passiert, steht in den Feldern von k (gebaut in workspaceAbleiten.ts).
import React from 'react';
import { css } from './css';

type Zeile = { id: string; titel: string; on: boolean; pick: () => void; loesen?: () => void };

export type Rahmen = {
  projekt: string;
  koordinator: Zeile | null;
  geleitet: Zeile[];
  eintraege: number;
  offen: number;                       // offene Fragen, die der Koordinator an Chris gestellt hat
  freigabe: string | null;             // gilt 30 Minuten und nur einmal
  modus: string;                       // vorschlagen | freigabe | durcharbeiten
  freigeben: () => void;
  freigabeWeg: () => void;
  ueber: boolean;
  dragover: (e: any) => void;
  dragleave: (e: any) => void;
  drop: (e: any) => void;
};

const zeileStyle = (on: boolean) =>
  'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 8px;border:0;border-radius:7px;text-align:left;font-size:13px;cursor:pointer;' +
  (on ? 'background:var(--pan2);color:var(--tx);' : 'background:transparent;color:var(--mu);');

export function KoordinatorRahmen({ k }: { k: Rahmen | null }) {
  if (!k || !k.koordinator) return null;
  return (
    <section
      aria-label="Koordinator"
      onDragOver={k.dragover} onDragLeave={k.dragleave} onDrop={k.drop}
      style={css('display:flex;flex-direction:column;gap:3px;margin:0 2px 4px;padding:7px 7px 8px;border:1px solid ' + (k.ueber ? 'var(--acc)' : 'var(--bd)') + ';border-radius:11px;background:var(--pan);' + (k.ueber ? 'box-shadow:0 0 0 2px color-mix(in srgb,var(--acc) 22%,transparent);' : ''))}
    >
      <div style={css('display:flex;align-items:center;gap:6px;padding:0 2px 2px')}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={css('flex:0 0 auto;color:var(--acc)')}>
          <circle cx="12" cy="12" r="3" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3" />
        </svg>
        <span style={css('flex:1 1 0;min-width:0;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Koordinator</span>
        {k.eintraege > 0 && <span title="Einträge, die er führt" style={css('flex:0 0 auto;font-size:11px;color:var(--mu);font-variant-numeric:tabular-nums')}>{k.eintraege}</span>}
      </div>

      <button onClick={k.koordinator.pick} style={css(zeileStyle(k.koordinator.on) + 'font-weight:500')}>
        <span style={css('flex:0 0 7px;height:7px;border-radius:50%;background:var(--acc)')} />
        <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{k.koordinator.titel}</span>
      </button>

      <div style={css('padding:1px 9px 2px 24px;font-size:11px;color:var(--mu);line-height:1.4')} title="Umstellen im Projektmenü (Rechtsklick auf das Projekt)">
        {k.modus === 'vorschlagen' ? 'Modus: nur vorschlagen' : k.modus === 'durcharbeiten' ? 'Modus: bis zur Abnahme durcharbeiten' : 'Modus: nach Freigabe starten'}
      </div>

      {k.geleitet.map((z) => (
        <div key={z.id} style={css('display:flex;align-items:center;gap:2px;padding-left:9px;border-left:1px solid var(--bd)')}>
          <button onClick={z.pick} style={css(zeileStyle(z.on))} title={z.titel}>
            <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{z.titel}</span>
          </button>
          <button onClick={z.loesen} title="Aus dem Rahmen lösen" aria-label="Aus dem Rahmen lösen"
            style={css('flex:0 0 auto;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer;line-height:1')}>×</button>
        </div>
      ))}

      {(k.offen > 0 || k.freigabe || k.modus !== 'freigabe') && (
        <div style={css('display:flex;align-items:center;gap:6px;margin-top:3px;padding:5px 2px 0;border-top:1px solid var(--bd)')}>
          {k.freigabe ? (
            <>
              <span title="Der Koordinator darf jetzt einen Chat starten" style={css('flex:1 1 0;min-width:0;font-size:11.5px;color:var(--ok);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Freigabe gilt</span>
              <button onClick={k.freigabeWeg} title="Freigabe zurücknehmen" aria-label="Freigabe zurücknehmen"
                style={css('flex:0 0 auto;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer;line-height:1')}>×</button>
            </>
          ) : k.modus === 'durcharbeiten' ? (
            <span title="Im Modus «bis zur Abnahme durcharbeiten» startet er ohne dein Ja" style={css('flex:1 1 0;min-width:0;font-size:11.5px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Startet ohne Freigabe{k.offen > 0 ? ' · ' + k.offen + ' offen' : ''}</span>
          ) : k.modus === 'vorschlagen' ? (
            <span title="Im Modus «nur vorschlagen» startet er nichts" style={css('flex:1 1 0;min-width:0;font-size:11.5px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Startet nichts{k.offen > 0 ? ' · ' + k.offen + ' offen' : ''}</span>
          ) : (
            <>
              <span style={css('flex:1 1 0;min-width:0;font-size:11.5px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{k.offen === 1 ? 'Eine Frage offen' : k.offen + ' Fragen offen'}</span>
              <button onClick={k.freigeben} title="Der Koordinator darf danach einen Chat starten. Gilt 30 Minuten und nur einmal."
                style={css('flex:0 0 auto;height:22px;padding:0 8px;border:1px solid var(--bd);border-radius:6px;background:var(--pan2);color:var(--tx);cursor:pointer;font-size:11.5px')}>Freigeben</button>
            </>
          )}
        </div>
      )}

      {k.geleitet.length === 0 && (
        <div style={css('padding:2px 9px 1px;font-size:11.5px;color:var(--mu);line-height:1.45')}>
          Zieh einen Chat hierher, dann leitet ihn der Koordinator. Mit × löst du ihn wieder.
        </div>
      )}
    </section>
  );
}
