// Dashboard: Fortschritt der Vorhaben (aus plan/vorhaben.json). In der Projektübersicht nur das gewählte Projekt, sonst alle mit Einträgen.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { Messungen, type Messung, type Summe } from './Messungen';
import { GroesseKarte } from './GroesseKarte';
import { HueterKarte } from './HueterKarte';

type Row = { id: string; name: string; total: number; fertig: number; umgesetzt?: number; bearbeitung: number; features: number; featuresFertig: number; fehlerOffen: number; usd: number; tmin: number; tmax: number; smin: number; smax: number; unk: boolean; lern?: { n: number; imBereich: number; abw?: number }; messungen?: Messung[]; summe?: Summe; lauf?: { active: boolean; cur: { itemId: string; waiting: boolean; stille?: number } | null } };
const usd = (x: number) => (x < 0.01 ? x.toFixed(4) : x.toFixed(2)).replace('.', ',') + ' USD';
const kt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : n >= 1000 ? Math.round(n / 1000) + ' k' : String(n));
const dur = (a: number, b: number) => {
  if (b <= 0) return '';
  if (b < 90) return Math.max(1, Math.round(a)) + ' bis ' + Math.round(b) + ' s';
  if (b < 5400) { const x = Math.max(1, Math.round(a / 60)), y = Math.max(1, Math.round(b / 60)); return x === y ? x + ' Min' : x + ' bis ' + y + ' Min'; }
  const f = (n: number) => (n / 3600).toFixed(1).replace('.', ','); return f(a) + ' bis ' + f(b) + ' Std';
};
const C = { done: 'var(--acc)', impl: 'color-mix(in srgb,var(--acc) 45%,transparent)', run: 'var(--warn)', open: 'var(--bd)' };
const tile = 'border:1px solid var(--bd);border-radius:10px;padding:10px 12px;background:var(--bg);display:flex;flex-direction:column;gap:3px;min-width:0;';
const lbl = 'font-size:11px;color:var(--mu);letter-spacing:.02em;';
const big = 'font-size:20px;font-weight:600;line-height:1.15;font-variant-numeric:tabular-nums;';
const sub = 'font-size:11.5px;color:var(--mu);line-height:1.4;';

function Card({ r, onOpen }: { r: Row; onOpen?: (id: string) => void }) {
  const impl = r.umgesetzt || 0; const run = r.bearbeitung || 0; const open = Math.max(0, r.total - r.fertig - impl - run);
  const pct = r.total ? Math.round((r.fertig / r.total) * 100) : 0;
  const seg = (n: number) => (r.total ? (n / r.total) * 100 : 0) + '%';
  const st = r.lauf?.cur && (r.lauf.cur.stille || 0) >= 240 ? { t: 'Hängt vermutlich · Nr. ' + r.lauf.cur.itemId.slice(2), c: 'var(--err)' } : r.lauf?.cur ? (r.lauf.cur.waiting ? { t: 'Wartet auf dich · Nr. ' + r.lauf.cur.itemId.slice(2), c: 'var(--warn)' } : { t: 'Arbeitet an Nr. ' + r.lauf.cur.itemId.slice(2), c: 'var(--acc)' }) : { t: 'Ruht', c: 'var(--mu)' };
  const legend: [string, number, string][] = [['fertig', r.fertig, C.done], ['umgesetzt', impl, C.impl], ['in Arbeit', run, C.run], ['offen', open, C.open]];
  const hit = r.lern && r.lern.n > 0 ? Math.round(r.lern.imBereich * 100) : null;
  return (
    <div style={css('border:1px solid var(--bd);border-radius:14px;padding:16px;background:var(--pan);display:flex;flex-direction:column;gap:14px')}>
      <div style={css('display:flex;align-items:center;gap:10px;flex-wrap:wrap')}>
        <div style={css('display:flex;flex-direction:column;min-width:0;flex:1 1 160px')}>
          <span style={css('font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{r.name}</span>
          <span style={css(sub)}>Vorhabenliste</span>
        </div>
        <span style={css('display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid var(--bd);font-size:12px;color:' + st.c)}>
          <span style={css('width:7px;height:7px;border-radius:50%;background:' + st.c + (r.lauf?.cur && !r.lauf.cur.waiting ? ';animation:gdp 1.4s infinite' : ''))} />{st.t}
        </span>
        {onOpen && <button onClick={() => onOpen(r.id)} style={css('height:28px;padding:0 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px')}>Öffnen</button>}
      </div>

      <div style={css('display:flex;align-items:flex-end;gap:14px')}>
        <div style={css('flex:0 0 auto;display:flex;flex-direction:column')}>
          <span style={css('font-size:30px;font-weight:650;line-height:1;font-variant-numeric:tabular-nums')}>{pct}<span style={css('font-size:16px;color:var(--mu);font-weight:500')}> %</span></span>
          <span style={css(sub)}>fertig</span>
        </div>
        <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:7px;padding-bottom:2px')}>
          <div role="img" aria-label={legend.map(([t, n]) => n + ' ' + t).join(', ')} style={css('height:10px;border-radius:5px;background:var(--bd);overflow:hidden;display:flex;gap:2px')}>
            {legend.filter(([, n]) => n > 0).map(([t, n, c]) => <div key={t} title={n + ' ' + t} style={css('height:100%;width:' + seg(n) + ';background:' + c + ';' + (t === 'in Arbeit' ? 'background-image:repeating-linear-gradient(45deg,transparent 0 4px,rgba(255,255,255,.18) 4px 8px);' : ''))} />)}
          </div>
          <div style={css('display:flex;flex-wrap:wrap;gap:4px 12px')}>
            {legend.map(([t, n, c]) => <span key={t} style={css(sub + 'display:inline-flex;align-items:center;gap:5px;' + (n ? 'color:var(--tx);' : ''))}><span style={css('width:8px;height:8px;border-radius:2px;background:' + c)} />{n} {t}</span>)}
          </div>
        </div>
      </div>

      <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px')}>
        <div style={css(tile)}><span style={css(lbl)}>Features</span><span style={css(big)}>{r.featuresFertig}<span style={css('font-size:13px;color:var(--mu);font-weight:500')}> / {r.features}</span></span><span style={css(sub)}>fertig</span></div>
        <div style={css(tile)}><span style={css(lbl)}>Fehler</span><span style={css(big + (r.fehlerOffen ? 'color:var(--err);' : ''))}>{r.fehlerOffen}</span><span style={css(sub)}>offen</span></div>
        <div style={css(tile)}><span style={css(lbl)}>Wartet auf Passt</span><span style={css(big)}>{impl}</span><span style={css(sub)}>umgesetzt, noch nicht abgenommen</span></div>
        <div style={css(tile)}><span style={css(lbl)}>Rest geschätzt</span>
          {r.tmax > 0 ? <><span style={css(big + 'font-size:16px;')}>{kt(r.tmin)} bis {kt(r.tmax)}</span><span style={css(sub)}>Tokens{dur(r.smin, r.smax) ? ' · ' + dur(r.smin, r.smax) : ''}{r.usd > 0 ? ' · ≈ ' + usd(r.usd) : ''}{r.unk ? ' · Preise teils unbekannt' : ''}</span></> : <span style={css(sub)}>keine Schätzung</span>}
        </div>
      </div>

      <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;' + sub)} title="Anteil der umgesetzten Vorhaben, deren gemessene Tokens in der angezeigten Spanne lagen">
        <span style={css('flex:1 1 120px;min-width:0')}>Treffsicherheit der Schätzungen</span>
        <div style={css('flex:1 1 60px;min-width:40px;height:4px;border-radius:2px;background:var(--bd);overflow:hidden')}><div style={css('height:100%;width:' + (hit ?? 0) + '%;background:' + (hit == null ? 'transparent' : hit >= 60 ? 'var(--ok)' : hit >= 30 ? 'var(--warn)' : 'var(--err)'))} /></div>
        <span style={css('flex:0 0 auto;color:var(--tx)')}>{hit == null ? 'noch keine Messung' : hit + ' %'}</span>
        {r.lern && r.lern.n > 0 && <span style={css('flex:0 0 auto')}>aus {r.lern.n} {r.lern.n === 1 ? 'Messung' : 'Messungen'}</span>}
      </div>
      <Messungen rows={r.messungen} summe={r.summe} compact projectId={r.id} />
      <GroesseKarte projectId={r.id} />
      <HueterKarte projectId={r.id} />
    </div>
  );
}

export function PlanSummary({ projectId, onOpen }: { projectId?: string | null; onOpen?: (id: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let on = true;
    const load = () => api('/api/plan/summary').then((r: any) => { if (on) setRows(r.projects || []); }).catch(() => {});
    load(); const t = setInterval(load, 10000);
    return () => { on = false; clearInterval(t); };
  }, []);
  const shown = projectId ? rows.filter((r) => r.id === projectId) : rows;
  if (!shown.length) return null;
  return (
    <div style={css('width:100%;align-self:stretch;box-sizing:border-box;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,' + (projectId ? '420px' : '360px') + '),1fr));gap:12px')}>
      {shown.map((r) => <Card key={r.id} r={r} onOpen={onOpen} />)}
    </div>
  );
}
