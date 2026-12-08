// Karte eines Vorschlags des Einschätzers (aus PlanPanel ausgelagert, unverändert).
import React, { useState } from 'react';
import { css } from './css';
import { Dot, MACH, btnOn, effort, field, ghost, kt, nrOf, price, small, type Estimate, type Item } from './vorhabenDaten';

export type Draft = { tags?: string[]; paket?: string | null; art: 'feature' | 'fehler'; titel: string; beschreibung: string; bereich: string; schwere: Item['schwere']; gruppe: string | null; teil: number | null; gruppeKurz?: string | null; leitziel?: string | null; abhaengig: string[]; abhaengigNeu: number[]; aehnlich?: string[]; schaetzung: Estimate; uid?: string; zu?: string | null };

export function DraftCard({ d, k, onEdit, onDrop, onTake, onDiscuss, imVerbund, pakete, tagListe, alle }: { d: Draft; k: number; onEdit: (k: number, p: Partial<Draft>) => void; onDrop: (k: number) => void; onTake: (k: number) => void; onDiscuss: (k: number, text: string) => Promise<string>; imVerbund: boolean; pakete: any[]; tagListe: string[]; alle: Item[] }) {
  const [open, setOpen] = useState(false); const e = d.schaetzung;
  const [reden, setReden] = useState(false); const [txt, setTxt] = useState(''); const [denkt, setDenkt] = useState(false); const [antwort, setAntwort] = useState(''); const [dErr2, setDErr2] = useState('');
  const senden = async () => { const x = txt.trim(); if (!x || denkt) return; setDenkt(true); setDErr2(''); try { const a = await onDiscuss(k, x); if (a) setAntwort(a); setTxt(''); } catch (err: any) { setDErr2(err.message || 'Der Einschätzer hat nicht geantwortet'); } setDenkt(false); };
  return (
    <div style={css('border:1px solid var(--bd);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;background:var(--pan)')}>
      <div style={css('display:flex;align-items:center;gap:6px')}>
        <div role="group" aria-label="Art" style={css('flex:0 0 auto;display:flex;gap:2px;padding:2px;border-radius:6px;background:var(--bg)')}>
          {(['feature', 'fehler'] as const).map((x) => <button key={x} aria-pressed={d.art === x} onClick={() => onEdit(k, { art: x })} style={css('border:0;cursor:pointer;font-size:11px;padding:2px 7px;border-radius:5px;' + (d.art === x ? 'background:var(--acc);color:var(--onacc);' : 'background:transparent;color:var(--mu);'))}>{x === 'feature' ? 'Feature' : 'Fehler'}</button>)}
        </div>
        <span style={css('flex:1 1 0')} />
        <button onClick={() => onTake(k)} title={imVerbund ? 'Diesen Teil aus dem Verbund herauslösen und einzeln übernehmen' : 'Nur diesen Eintrag übernehmen; die übrigen bleiben als Vorschlag'} style={css(ghost + 'flex:0 0 auto;color:var(--acc);font-weight:600;padding:0 5px')}>Übernehmen</button>
        <button onClick={() => onDrop(k)} title="Diesen Eintrag nicht übernehmen" style={css(ghost)}>✕</button>
      </div>
      <input aria-label="Titel" value={d.titel} maxLength={200} onChange={(ev) => onEdit(k, { titel: ev.target.value })} style={css(field + 'font-weight:600;border-color:transparent;background:transparent;padding:2px 0;font-size:13px;')} />
      <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap;' + small + 'font-size:11px')}>
        <Dot m={e.machbarkeit} /><span style={css('color:' + MACH[e.machbarkeit].c)}>{MACH[e.machbarkeit].t}</span>
        <span>{effort(e.kosten)}</span>{!e.kosten.gratis && <span>{price(e.kosten)}</span>}
        {d.gruppe && d.teil != null && <span>Teil {d.teil} · {d.gruppe}</span>}
      </div>
      {d.gruppeKurz && d.teil === 1 && <div style={css('font-size:11px;color:var(--mu);line-height:1.35;overflow-wrap:anywhere')}>{d.gruppeKurz}</div>}
      {(d.tags || []).length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px')}>
          <span style={css(small + 'font-size:11px')}>Tags vom Einschätzer</span>
          {(d.tags || []).map((t) => (
            <span key={t} style={css('display:inline-flex;align-items:center;gap:3px;padding:0 4px 0 6px;border-radius:5px;background:color-mix(in srgb,var(--acc) 16%,transparent);color:var(--acc);font-weight:600')}>
              {t}{!tagListe.includes(t) && <span title="Neuer Tag, steht noch nicht in der Liste" style={css('font-weight:400;opacity:.8')}>(neu)</span>}
              <button onClick={() => onEdit(k, { tags: (d.tags || []).filter((x) => x !== t) })} aria-label={'Tag ' + t + ' entfernen'} style={css('border:0;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-size:11px')}>✕</button>
            </span>
          ))}
        </div>
      )}
      {(d.aehnlich || []).length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:var(--warn);line-height:1.4')}>
          <span style={css('font-weight:600')}>Ähnlich zu</span>
          {(d.aehnlich || []).map((id) => { const it = alle.find((x) => x.id === id); return (
            <span key={id} title={it ? it.titel : id} style={css('padding:0 5px;border-radius:5px;border:1px solid color-mix(in srgb,var(--warn) 55%,var(--bd));background:color-mix(in srgb,var(--warn) 12%,transparent)')}>Nr. {nrOf(id)}{it ? ' · ' + it.titel : ''}</span>
          ); })}
          <span style={css(small + 'font-size:11px')}>bitte prüfen, ob das schon gemeint ist</span>
        </div>
      )}
      {(d.abhaengig || []).length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:var(--acc);line-height:1.4')}>
          <span style={css('font-weight:600')}>Setzt voraus</span>
          {(d.abhaengig || []).map((id) => { const it = alle.find((x) => x.id === id); return (
            <span key={id} title={it ? it.titel : id} style={css('display:inline-flex;align-items:center;gap:3px;padding:0 4px 0 6px;border-radius:5px;border:1px solid color-mix(in srgb,var(--acc) 55%,var(--bd));background:color-mix(in srgb,var(--acc) 12%,transparent)')}>Nr. {nrOf(id)}{it ? ' · ' + it.titel : ''}
              <button onClick={() => onEdit(k, { abhaengig: (d.abhaengig || []).filter((x) => x !== id) })} aria-label={'Voraussetzung Nr. ' + nrOf(id) + ' entfernen'} title="Keine Voraussetzung: das Vorhaben wird dann weder mitgezogen noch blockiert" style={css('border:0;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-size:11px')}>✕</button>
            </span>
          ); })}
          <span style={css(small + 'font-size:11px')}>ohne diese nicht startbar</span>
        </div>
      )}
      {pakete.length > 0 && (
        <div style={css('display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px')}>
          <span style={css(small + 'font-size:11px')}>Passt zu einem Paket?</span>
          {pakete.map((p) => <button key={p.id} aria-pressed={d.paket === p.id} onClick={() => onEdit(k, { paket: d.paket === p.id ? null : p.id })} style={css('cursor:pointer;padding:1px 8px;border-radius:7px;font-size:11px;border:1px solid ' + (d.paket === p.id ? 'var(--acc)' : 'var(--bd)') + ';background:' + (d.paket === p.id ? 'color-mix(in srgb,var(--acc) 16%,transparent)' : 'transparent') + ';color:' + (d.paket === p.id ? 'var(--acc)' : 'var(--mu)'))}>▣ {p.name}</button>)}
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-expanded={open} style={css(ghost + 'align-self:flex-start;padding-left:0')}>{open ? 'Weniger ▴' : 'Rückmeldung und Schritte ▾'}</button>
      {open && (
        <div style={css('display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:1.5')}>
          {e.rueckmeldung && <div>{e.rueckmeldung}</div>}
          <div style={css(small + 'font-size:11px;display:flex;flex-direction:column;gap:2px')}>
            {e.schritte.map((s, i) => <div key={i}>{i + 1}. {s.titel} ({s.rolle}): {kt(s.ein[0] + s.aus[0])} bis {kt(s.ein[1] + s.aus[1])} Tokens</div>)}
            <div>Problemrisiko {Math.round(e.problemrisiko * 100)} %</div>
          </div>
        </div>
      )}
      <button onClick={() => setReden(!reden)} aria-expanded={reden} style={css(ghost + 'align-self:flex-start;padding-left:0')}>{reden ? 'Gespräch schließen' : 'Mit dem Einschätzer besprechen'}</button>
      {reden && (
        <div style={css('display:flex;flex-direction:column;gap:5px;border-top:1px solid var(--bd);padding-top:6px')}>
          <div style={css('font-size:11.5px;line-height:1.45;color:var(--mu)')}>Es geht nur um diesen Vorschlag. Die anderen bleiben, wie sie sind.</div>
          <textarea aria-label="An den Einschätzer" value={txt} onChange={(ev) => setTxt(ev.target.value)} rows={2} placeholder="Frage, Einwand oder ein anderer Ansatz zu genau diesem Vorschlag" style={css(field + 'resize:vertical;font-size:12px;min-height:46px')} />
          <div style={css('display:flex;gap:6px;flex-wrap:wrap;align-items:center')}>
            <button onClick={senden} disabled={!txt.trim() || denkt} style={css(btnOn + 'height:26px;' + (!txt.trim() || denkt ? 'opacity:.5;cursor:default;' : ''))}>{denkt ? 'Denkt nach …' : 'Senden'}</button>
            {denkt && <span style={css('display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mu)')}>Der Einschätzer arbeitet <span style={css('width:7px;height:7px;border-radius:50%;background:var(--acc);animation:plBlink 1s ease-in-out infinite')} /></span>}
          </div>
          {antwort && <div role="status" style={css('font-size:12px;line-height:1.5;color:var(--tx)')}>{antwort}</div>}
          {dErr2 && <div role="alert" style={css('font-size:12px;color:var(--err);line-height:1.4')}>{dErr2}</div>}
        </div>
      )}
    </div>
  );
}
