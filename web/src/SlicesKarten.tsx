// Karten und kleine Zeilen der Slice Ansicht im Dashboard: Hill Chart Marker, Schicht Pillen, Slice Karte, Tor Zeile.
// Reine Anzeige; Daten laden und Entscheidungen senden liegt in web/src/Slices.tsx.
import { useState } from 'react';
import { css } from './css';
import { HILL_PFAD, hillPunkt, PILLE_FARBE, PILLE_TITEL, SCHICHTEN, STATUS_KURZ, type Pille } from './slicesModel';

const mono = "font-family:'JetBrains Mono',monospace;";
const karte = 'border:1px solid var(--bd);border-radius:11px;background:var(--pan);padding:9px 11px;display:flex;flex-direction:column;gap:7px;cursor:pointer;width:100%;box-sizing:border-box;color:var(--tx);';
const knopf = 'height:28px;padding:0 11px;border:1px solid var(--bd);border-radius:8px;background:var(--pan2,var(--pan));color:var(--tx);cursor:pointer;font-size:12px;';
const eingabe = 'width:100%;box-sizing:border-box;padding:6px 9px;border:1px solid var(--acc);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px;font-family:inherit;resize:vertical;';
export const chip = (c: string) => 'display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;border:1px solid ' + c + '55;color:' + c + ';font-size:10.5px;white-space:nowrap;';
const klein = 'font-size:11.5px;color:var(--mu);line-height:1.45;';

// Hill Chart: Punkt auf der Kurve statt Prozentbalken. Links die Klärung, rechts die Umsetzung.
export function Hill({ hill, farbe }: { hill: number; farbe: string }) {
  const p = hillPunkt(hill);
  return (
    <span title={'Hill Chart: ' + Math.round(hill) + ' von 100'} style={css('display:inline-flex;flex:0 0 auto')}>
      <svg width="52" height="16" viewBox="0 0 48 15" aria-hidden="true">
        <path d={HILL_PFAD} fill="none" stroke="var(--bd)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx={p.x} cy={p.y} r="2.7" fill={farbe} />
      </svg>
    </span>
  );
}

// Drei Pillen: welche Schicht diese Scheibe berührt und wie weit sie dort ist.
export function Pillen({ pillen }: { pillen: Record<'daten' | 'logik' | 'ui', Pille> }) {
  return (
    <span style={css('display:inline-flex;align-items:center;gap:4px;flex:0 0 auto')}>
      {SCHICHTEN.map((s) => {
        const z = pillen[s.k]; const aus = z === 'aus'; const f = PILLE_FARBE[z];
        return (
          <span key={s.k} title={s.t + ': ' + PILLE_TITEL[z]}
            style={css('display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:999px;font-size:10px;border:1px solid ' + (aus ? 'var(--bd)' : f + '66') + ';color:' + (aus ? 'var(--mu)' : f) + ';background:' + (aus ? 'transparent' : f + '18'))}>
            <span style={css('width:5px;height:5px;border-radius:50%;background:' + f)} />{s.t}
          </span>
        );
      })}
    </span>
  );
}

// Eine Slice Karte: Titel nach Nutzerwert, Happy Path, Schichten, Hill Marker, Status.
export function SliceKarte({ it, ab, stand, aktiv, onPeek }: { it: any; ab?: any; stand?: { ok: number; von: number }; aktiv: boolean; onPeek: () => void }) {
  const st = STATUS_KURZ[it.status] || STATUS_KURZ.offen;
  const happy = it.slice?.happy || '';
  const tot = it.status === 'verworfen';
  const peek = (e: any) => { if (e && e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; if (e && e.type === 'keydown') e.preventDefault(); onPeek(); };
  return (
    <div role="button" tabIndex={0} onClick={peek} onKeyDown={peek} aria-pressed={aktiv} aria-label={'Slice ' + (it.teil ?? '') + ' öffnen: ' + it.titel}
      style={css(karte + 'border-color:' + (aktiv ? 'var(--acc)' : 'var(--bd)') + ';' + (aktiv ? 'background:color-mix(in srgb,var(--acc) 10%,var(--pan));' : '') + (tot ? 'opacity:.55;' : ''))}>
      <div style={css('display:flex;align-items:center;gap:8px;min-width:0')}>
        <span style={css(mono + 'font-size:10.5px;color:var(--mu);flex:0 0 auto')}>{it.teil ? 'Slice ' + it.teil : 'Nr. ' + it.id.slice(2)}</span>
        <span style={css('flex:1 1 0;min-width:0;font-weight:600;font-size:13px;overflow-wrap:anywhere;' + (tot ? 'text-decoration:line-through;' : ''))}>{it.titel}</span>
        <span style={css(chip(st.c) + 'flex:0 0 auto')}><span style={css('width:5px;height:5px;border-radius:50%;background:' + st.c)} />{st.t}</span>
      </div>
      {happy && <div style={css(klein + 'overflow-wrap:anywhere')}>{happy}</div>}
      <div style={css('display:flex;align-items:center;gap:10px;flex-wrap:wrap')}>
        {ab ? <Pillen pillen={ab.pillen} /> : <span style={css('font-size:10.5px;color:var(--mu)')}>Schichten nicht angegeben</span>}
        {stand && stand.von > 0 && (
          <span title="Von dir selbst abgehakte Abnahmekriterien (unabhängig vom Urteil des Prüfers)" style={css(chip(stand.ok === stand.von ? 'var(--ok)' : 'var(--mu)') + 'flex:0 0 auto')}>
            {stand.ok === stand.von ? '✓ ' : ''}Abnahme {stand.ok}/{stand.von}
          </span>
        )}
        <span style={css('flex:1 1 0')} />
        {ab && <Hill hill={ab.hill} farbe={st.c} />}
      </div>
    </div>
  );
}

const seit = (iso?: string) => {
  const d = new Date(String(iso || '')); if (isNaN(d.getTime())) return '';
  const h = Math.floor((Date.now() - d.getTime()) / 3600000);
  return h < 1 ? 'seit wenigen Minuten' : h < 24 ? 'seit ' + h + ' Stunden' : 'seit ' + Math.floor(h / 24) + ' Tagen';
};

// Tor nach einem Slice: weiter, anpassen (Text an den nächsten Slice) oder den Rest verwerfen.
export function TorZeile({ nach, seitAm, stand, busy, onEntscheiden, onPeek }: { nach?: number; seitAm?: string; stand?: { ok: number; von: number }; busy: boolean; onEntscheiden: (art: 'weiter' | 'anpassen' | 'verwerfen', text?: string) => void; onPeek?: () => void }) {
  const [text, setText] = useState(''); const [offen, setOffen] = useState(false); const [sure, setSure] = useState(false);
  const wn = 'padding:0 12px;';
  return (
    <div role="group" aria-label={'Tor nach Slice ' + (nach ?? '?')}
      style={css('border:1px solid var(--warn);border-radius:11px;background:color-mix(in srgb,var(--warn) 12%,var(--pan));padding:10px 12px;display:flex;flex-direction:column;gap:8px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:12px;font-weight:700;color:var(--warn)')}>Tor nach Slice {nach ?? '?'}</span>
        <span style={css('font-size:11.5px;color:var(--mu)')}>{seit(String(seitAm || ''))}</span>
      </div>
      <div style={css(klein + 'color:var(--tx)')}>Der nächste Slice startet erst nach deiner Entscheidung. Andere Vorhaben laufen weiter.</div>
      {stand && stand.von > 0 && (
        <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:' + (stand.ok === stand.von ? 'var(--ok)' : 'var(--mu)'))}>
          <span>{stand.ok === stand.von ? '✓ Alle ' + stand.von + ' Abnahmekriterien hast du selbst abgehakt.' : 'Von dir abgehakt: ' + stand.ok + ' von ' + stand.von + '. Das hält dich nicht auf.'}</span>
          {onPeek && <button onClick={onPeek} style={css(knopf + 'height:24px;font-size:11.5px;padding:0 9px')}>Kriterien ansehen</button>}
        </div>
      )}
      <div style={css('display:flex;gap:7px;flex-wrap:wrap')}>
        <button disabled={busy} onClick={() => onEntscheiden('weiter')} style={css(knopf + wn + 'border-color:var(--ok);color:var(--ok)')}>Weiter</button>
        <button disabled={busy} onClick={() => setOffen(!offen)} aria-expanded={offen} style={css(knopf + wn)}>Anpassen</button>
        <button disabled={busy} onClick={() => { if (sure) { setSure(false); onEntscheiden('verwerfen'); } else { setSure(true); setTimeout(() => setSure(false), 4000); } }}
          style={css(knopf + wn + 'border-color:var(--err);color:var(--err)')}>{sure ? 'Rest wirklich verwerfen?' : 'Rest verwerfen'}</button>
      </div>
      {offen && (
        <div style={css('display:flex;flex-direction:column;gap:6px')}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={3000} aria-label="Was soll der nächste Slice anders machen?"
            placeholder="Was soll der nächste Slice anders machen?" style={css(eingabe)} />
          <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
            <button disabled={busy || !text.trim()} onClick={() => { onEntscheiden('anpassen', text.trim()); setText(''); setOffen(false); }}
              style={css(knopf + wn + 'border-color:var(--acc);color:var(--acc)' + (text.trim() ? '' : ';opacity:.45;cursor:default'))}>Übernehmen und weiter</button>
            <span style={css('font-size:11px;color:var(--mu)')}>Der Text wird an den nächsten Slice in seiner Beschreibung angehängt.</span>
          </div>
        </div>
      )}
    </div>
  );
}

// Kopf eines Features mit Slices: Titel, Fortschritt, aufklappen.
export function FeatureKopf({ g, offen, onToggle }: { g: any; offen: boolean; onToggle: () => void }) {
  const n = g.total || 0; const fertig = (g.done || 0) + (g.impl || 0);
  const st = STATUS_KURZ[g.status] || STATUS_KURZ.offen;
  return (
    <button onClick={onToggle} aria-expanded={offen} style={css('text-align:left;width:100%;box-sizing:border-box;cursor:pointer;color:var(--tx);border:1px solid var(--bd);border-radius:12px;background:var(--pan2,var(--pan));padding:9px 11px;display:flex;align-items:center;gap:9px;font-size:13px')}>
      <span style={css('font-size:10.5px;color:var(--mu);flex:0 0 auto')}>{offen ? '▾' : '▸'}</span>
      <span style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px')}>
        <span style={css('font-weight:700;overflow-wrap:anywhere')}>{g.titel}</span>
        {g.kurz && <span style={css('font-size:11px;color:var(--mu);line-height:1.35;overflow-wrap:anywhere')}>{g.kurz}</span>}
        {offen && g.leitziel && <span style={css('font-size:11px;color:var(--mu);line-height:1.4;overflow-wrap:anywhere;opacity:.85')}><b style={css('font-weight:600')}>Leitziel:</b> {g.leitziel}</span>}
        <span style={css('font-size:11px;color:var(--mu)')}>Feature mit Slices · {fertig} von {n} erreicht{g.tor ? ' · Tor offen' : ''}</span>
      </span>
      <span style={css(chip(st.c) + 'flex:0 0 auto')}>{st.t}</span>
    </button>
  );
}