// Ausklappbarer Reiter: Schätzung des Einschätzers gegen die Messung je umgesetztem Vorhaben (Tokens, Laufzeit, Kosten).
import React, { useState } from 'react';
import { css } from './css';
import { LeiterMessung } from './LeiterMessung';

export type Messung = {
  id: string; titel: string; art: string; modus: string; at: string; unscharf: boolean; grund: string;
  schaetzung: { tokMin: number; tokMax: number; secMin: number; secMax: number; usd: number } | null;
  ist: { tok: number; usd: number; netSec: number; waitSec: number; turns: number; calls: number; quelle: string; wer?: { abo: { rolle: string; abo: string; rueckfall: boolean }[]; litellm: { rolle: string; modell: string; req: number; tok: number }[] } | null };
};

export type Dim = { n: number; estMin: number; estMax: number; ist: number; drin: number; drueber: number; drunter: number; faktor: number };
export type Summe = { n: number; unscharf: number; tok: Dim; sec: Dim; usd: Dim };

const kt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : n >= 1000 ? Math.round(n / 1000) + ' k' : String(Math.round(n)));
const sec = (n: number) => (n < 90 ? Math.round(n) + ' s' : n < 5400 ? Math.round(n / 60) + ' Min' : (n / 3600).toFixed(1).replace('.', ',') + ' Std');
const usd = (x: number) => (x <= 0 ? '0' : (x < 0.01 ? x.toFixed(4) : x.toFixed(2)).replace('.', ',') + ' USD');
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* nur Komfort */ } };

type Spanne = { min: number; max: number } | null;

// Eine Zeile als Bullet Chart: Schätzspanne als Band, gemessener Wert als Balken darüber, rechts Wert und Abweichung.
function Zeile({ label, est, ist, fmt, tip, leer, extra }: { label: string; est: Spanne; ist: number; fmt: (n: number) => string; tip: string; leer?: string; extra?: string }) {
  const scale = Math.max(est?.max || 0, ist) * 1.06 || 1;
  const pos = (v: number) => Math.max(0, Math.min(100, (v / scale) * 100));
  let ton = 'var(--acc)'; let abw = ''; let abwTon = 'var(--mu)';
  if (est && ist > 0) {
    if (ist > est.max) { const f = ist / est.max; ton = f > 3 ? 'var(--err)' : 'var(--warn)'; abwTon = ton; abw = f.toFixed(1).replace('.', ',') + '× darüber'; }
    else if (ist < est.min) { abw = (est.min / ist).toFixed(1).replace('.', ',') + '× darunter'; }
    else { ton = 'var(--ok)'; abwTon = ton; abw = 'im Rahmen'; }
  }
  const hat = ist > 0;
  return (
    <div title={tip} style={css('display:flex;flex-direction:column;gap:5px;padding:4px 0')}>
      <div style={css('display:flex;align-items:baseline;gap:8px;min-width:0;font-variant-numeric:tabular-nums')}>
        <span style={css('font-size:12px;color:var(--mu);flex:1 1 auto')}>{label}</span>
        {abw && <span style={css('font-size:11.5px;color:' + abwTon)}>{abw}</span>}
        {hat ? <span style={css('font-size:15px;font-weight:600;color:var(--tx);min-width:56px;text-align:right')}>{fmt(ist)}</span> : <span style={css('font-size:12px;color:var(--mu)')}>{leer || 'nicht gemessen'}</span>}
      </div>
      <div role="img" aria-label={tip} style={css('position:relative;height:12px;border-radius:6px;background:var(--pan2);overflow:hidden')}>
        {est && est.max > 0 && <div style={css('position:absolute;top:0;bottom:0;left:' + pos(est.min) + '%;width:' + Math.max(pos(est.max) - pos(est.min), 2.5) + '%;background:color-mix(in srgb,var(--mu) 30%,transparent);border-left:2px solid var(--mu);border-right:2px solid var(--mu);box-sizing:border-box')} />}
        {hat && <div style={css('position:absolute;top:3px;bottom:3px;left:0;width:' + Math.max(pos(ist), 1.5) + '%;border-radius:3px;background:' + ton)} />}
      </div>
      {extra && <span style={css('font-size:11.5px;color:var(--mu);line-height:1.35')}>{extra}</span>}
    </div>
  );
}

const med = (f: number) => (f > 1.1 ? f.toFixed(1).replace('.', ',') + '× mehr als geschätzt' : f > 0 && f < 0.9 ? (1 / f).toFixed(1).replace('.', ',') + '× weniger als geschätzt' : f > 0 ? 'im Median treffend' : '');
const zus = (d: Dim) => (d.n ? d.drin + ' von ' + d.n + ' im Rahmen' + (d.faktor ? ' · Median: ' + med(d.faktor) : '') : '');

// Gesamtkarte: Summe der Schätzspannen gegen die Summe des Gemessenen über alle verwertbaren Vorhaben, mit Trefferzahl und Median der Abweichung.
function Gesamt({ s }: { s: Summe }) {
  const sp = (d: Dim): Spanne => (d.estMax > 0 ? { min: d.estMin, max: d.estMax } : null);
  const gratis = s.usd.estMax <= 0 && s.usd.ist <= 0;
  return (
    <div style={css('grid-column:1 / -1;border:1px solid var(--acc);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;background:color-mix(in srgb,var(--acc) 6%,var(--bg))')}>
      <div style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:2px')}>
        <span style={css('font-size:13px;font-weight:600;color:var(--tx)')}>Gesamt über {s.n} {s.n === 1 ? 'Vorhaben' : 'Vorhaben'}</span>
        {s.unscharf > 0 && <span title="Unscharfe Messungen (andere Chats liefen mit, kein Eintrag im Protokoll) zählen hier nicht mit" style={css('font-size:11px;line-height:1;padding:3px 7px;border-radius:999px;border:1px solid var(--warn);color:var(--warn)')}>{s.unscharf} unscharfe nicht gezählt</span>}
      </div>
      <Zeile label="Tokens" est={sp(s.tok)} ist={s.tok.ist} fmt={kt} extra={zus(s.tok)} tip={'Tokens gesamt: geschätzt ' + kt(s.tok.estMin) + ' bis ' + kt(s.tok.estMax) + ', gemessen ' + kt(s.tok.ist)} />
      <Zeile label="Zeit" est={sp(s.sec)} ist={s.sec.ist} fmt={sec} extra={zus(s.sec)} tip={'Laufzeit gesamt: geschätzt ' + sec(s.sec.estMin) + ' bis ' + sec(s.sec.estMax) + ', gemessen ' + sec(s.sec.ist)} />
      {gratis
        ? <div style={css('display:flex;align-items:baseline;gap:8px;padding:4px 0')}><span style={css('font-size:12px;color:var(--mu);flex:1 1 auto')}>Kosten</span><span style={css('font-size:15px;font-weight:600;color:var(--ok)')}>kostenlos</span></div>
        : <Zeile label="Kosten" est={sp(s.usd)} ist={s.usd.ist} fmt={usd} extra={zus(s.usd)} tip={'Kosten gesamt: geschätzt ' + usd(s.usd.estMin) + ' bis ' + usd(s.usd.estMax) + ', gemessen ' + usd(s.usd.ist)} />}
    </div>
  );
}

const MODUS: Record<string, string> = { direkt: 'Direktlauf', ablauf: 'Ablauf', orchestrator: 'Orchestrator' };

export function Messungen({ rows, summe, compact = false, projectId }: { rows?: Messung[]; summe?: Summe | null; compact?: boolean; projectId?: string }) {
  const [open, setOpen] = useState(() => lsGet('webui.messungen') === '1');
  const list = rows || [];
  const leiter = projectId ? <LeiterMessung projectId={projectId} /> : null;
  if (!list.length) return leiter ? <div style={css('display:flex;flex-direction:column;gap:8px')}>{leiter}</div> : null;
  const toggle = () => { const v = !open; setOpen(v); lsSet('webui.messungen', v ? '1' : '0'); };
  const small = 'font-size:12px;color:var(--mu);line-height:1.4;';
  const chip = 'flex:0 0 auto;font-size:11px;line-height:1;padding:3px 7px;border-radius:999px;border:1px solid var(--bd);color:var(--mu);';
  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;' + (compact ? '' : 'border-top:1px solid var(--bd);padding-top:8px;'))}>
      <button onClick={toggle} title="Zeigt je Vorhaben, was der Einschätzer geschätzt hat und was der Lauf tatsächlich gebraucht hat" style={css('all:unset;cursor:pointer;display:flex;align-items:center;gap:6px;' + small)}>
        <span style={css('display:inline-block;transition:transform .12s;transform:rotate(' + (open ? '90' : '0') + 'deg)')}>▸</span>
        <span>Schätzung gegen Messung</span><span style={css('color:var(--tx)')}>{list.length}</span>
      </button>
      {projectId && <LeiterMessung projectId={projectId} />}
      {open && (
        <>
        <div style={css('display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:10px;align-items:start')}>
          {summe && summe.n > 0 && <Gesamt s={summe} />}
          {list.map((m, k) => {
            const e = m.schaetzung;
            const tokE: Spanne = e && e.tokMax > 0 ? { min: e.tokMin, max: e.tokMax } : null;
            const secE: Spanne = e && e.secMax > 0 ? { min: e.secMin, max: e.secMax } : null;
            const gratis = (e?.usd || 0) <= 0 && m.ist.usd <= 0;
            return (
              <div key={m.id + k} style={css('border:1px solid var(--bd);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;background:var(--bg)')}>
                <div style={css('display:flex;gap:8px;align-items:center;min-width:0;margin-bottom:2px')}>
                  <span style={css('font-family:ui-monospace,Consolas,monospace;font-size:12px;font-weight:600;color:var(--tx);flex:0 0 auto')}>Nr. {m.id.slice(2)}</span>
                  <span style={css('font-size:13px;color:var(--tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto;min-width:0')} title={m.titel}>{m.titel}</span>
                  <span style={css(chip)}>{MODUS[m.modus] || m.modus}</span>
                </div>
                <Zeile label="Tokens" est={tokE} ist={m.ist.tok} fmt={kt} leer="keine erfasst"
                  tip={'Tokens: geschätzt ' + (tokE ? kt(tokE.min) + ' bis ' + kt(tokE.max) : 'nicht') + ', gemessen ' + (m.ist.tok > 0 ? kt(m.ist.tok) : 'keine')} />
                <Zeile label="Zeit" est={secE} ist={m.ist.netSec} fmt={sec}
                  tip={'Laufzeit: geschätzt ' + (secE ? sec(secE.min) + ' bis ' + sec(secE.max) : 'nicht') + ', gemessen ' + sec(m.ist.netSec)} />
                {gratis
                  ? <div style={css('display:flex;align-items:baseline;gap:8px;padding:4px 0')}><span style={css('font-size:12px;color:var(--mu);flex:1 1 auto')}>Kosten</span><span style={css('font-size:15px;font-weight:600;color:var(--ok)')}>kostenlos</span></div>
                  : <Zeile label="Kosten" est={e && e.usd > 0 ? { min: e.usd * 0.7, max: e.usd * 1.3 } : null} ist={m.ist.usd} fmt={usd} tip={'Kosten: geschätzt ' + usd(e?.usd || 0) + ', gemessen ' + usd(m.ist.usd)} />}
                {m.ist.wer && (m.ist.wer.abo.length > 0 || m.ist.wer.litellm.length > 0) && (
                  <div title="Wer den Lauf tatsächlich ausgeführt hat. Abo: laut Einstellung der Rolle gestartet. LiteLLM: Modelle laut Protokoll der echten Aufrufe." style={css('display:flex;gap:6px;align-items:center;flex-wrap:wrap;' + small + 'font-size:11.5px;padding-top:2px')}>
                    <span>Gearbeitet hat</span>
                    {m.ist.wer.abo.filter((a) => a.abo).map((a, i) => <span key={'a' + i} style={css('padding:2px 7px;border-radius:999px;border:1px solid var(--acc);color:var(--tx)')}>{a.abo} (Abo, {a.rolle})</span>)}
                    {m.ist.wer.abo.some((a) => a.rueckfall) && <span style={css('padding:2px 7px;border-radius:999px;border:1px solid var(--warn);color:var(--warn)')}>Rückfall auf LiteLLM</span>}
                    {m.ist.wer.litellm.map((l, i) => <span key={'l' + i} title={l.tok + ' Tokens'} style={css('padding:2px 7px;border-radius:999px;border:1px solid var(--bd);color:var(--tx)')}>{l.modell} ({l.req}×, {l.rolle})</span>)}
                  </div>
                )}
                {(m.ist.calls > 0 || m.unscharf) && (
                  <div style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:2px;' + small + 'font-size:11.5px')}>
                    {m.ist.calls > 0 && <span>{m.ist.calls} Modellaufrufe</span>}
                    {m.unscharf && <span title={m.grund || 'unscharf'} style={css('padding:3px 7px;border-radius:999px;border:1px solid var(--warn);color:var(--warn);line-height:1')}>unscharf{m.grund ? ': ' + (/gleichzeitig/.test(m.grund) ? 'andere Chats liefen mit' : /usage/.test(m.grund) ? 'nur Hauptsitzung gezählt' : 'Zählung ungenau') : ''}</span>}
                  </div>
                )}
              </div>
            );
          })}
          </div>
          <div style={css('display:flex;gap:14px;align-items:center;flex-wrap:wrap;' + small + 'font-size:11.5px')}>
            <span style={css('display:inline-flex;align-items:center;gap:6px')}><span style={css('width:16px;height:10px;border-radius:2px;background:color-mix(in srgb,var(--mu) 30%,transparent);border-left:2px solid var(--mu);border-right:2px solid var(--mu);box-sizing:border-box')} />Schätzspanne</span>
            <span style={css('display:inline-flex;align-items:center;gap:6px')}><span style={css('width:16px;height:6px;border-radius:3px;background:var(--ok)')} />gemessen im Rahmen</span>
            <span style={css('display:inline-flex;align-items:center;gap:6px')}><span style={css('width:16px;height:6px;border-radius:3px;background:var(--warn)')} />drüber</span>
          </div>
        </>
      )}
    </div>
  );
}
