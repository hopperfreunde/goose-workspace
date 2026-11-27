// Eskalationsleiter je Rolle und Modell (S15): welche Stufe wie oft erfolgreich war, mit Tokens und Dauer je Runde.
// Die Zahlen kommen aus plan/leiter.jsonl des Projekts; ohne Eintraege bleibt die Karte weg.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Zeile = { rolle: string; modell: string; stufe: number; versuche: number; erfolge: number; quote: number; tokens: number; dauerS: number; rundenBisErfolg: number | null };
type Summe = { zeilen: Zeile[]; versuche: number; erfolge: number; quote: number };
type Antwort = { summe: Summe; eintraege: { at: string; paket: string; versuch: number; stufe: number; rolle: string; modell: string; erfolg: boolean; tokens: number; dauerS: number }[] };

const kt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : n >= 1000 ? Math.round(n / 1000) + ' k' : String(Math.round(n)));
const sec = (n: number) => (n < 90 ? Math.round(n) + ' s' : n < 5400 ? Math.round(n / 60) + ' Min' : (n / 3600).toFixed(1).replace('.', ',') + ' Std');
const quote = (x: number) => Math.round(x * 100) + ' %';
const kurz = (m: string) => String(m || '').replace(/^rolle-/, '');
const STUFE: Record<number, string> = { 1: 'kostenlos', 2: 'mittel', 3: 'stark' };
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* nur Komfort */ } };

export function LeiterMessung({ projectId }: { projectId: string }) {
  const [d, setD] = useState<Antwort | null>(null);
  const [open, setOpen] = useState(() => lsGet('webui.leiter') === '1');
  useEffect(() => {
    let an = true;
    const laden = () => api<Antwort>('/api/leiter/' + encodeURIComponent(projectId)).then((r) => { if (an) setD(r); }).catch(() => {});
    laden(); const t = setInterval(laden, 30000);
    return () => { an = false; clearInterval(t); };
  }, [projectId]);
  const s = d?.summe;
  if (!s || !s.zeilen.length) return null;
  const umschalten = () => { const v = !open; setOpen(v); lsSet('webui.leiter', v ? '1' : '0'); };
  const klein = 'font-size:12px;color:var(--mu);line-height:1.4;';
  const zelle = 'padding:5px 8px;font-size:12px;border-top:1px solid var(--bd);font-variant-numeric:tabular-nums;';
  const letzte = (d?.eintraege || []).slice(0, 12);
  return (
    <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:8px')}>
      <button onClick={umschalten} title="Zeigt, wie oft jede Stufe der Eskalationsleiter erfolgreich war, mit Tokens, Dauer und Kosten je Runde" style={css('all:unset;cursor:pointer;display:flex;align-items:center;gap:6px;' + klein)}>
        <span style={css('display:inline-block;transition:transform .12s;transform:rotate(' + (open ? '90' : '0') + 'deg)')}>▸</span>
        <span>Eskalationsleiter je Rolle und Modell</span>
        <span style={css('color:var(--tx)')}>{s.versuche}</span>
        <span>{s.erfolge} erfolgreich, {quote(s.quote)}</span>
      </button>
      {open && (
        <>
          <div style={css('overflow-x:auto')}>
            <table style={css('border-collapse:collapse;width:100%;min-width:440px')}>
              <thead>
                <tr>{['Stufe', 'Rolle', 'Modell', 'Runden', 'Erfolge', 'Quote', 'Tokens je Runde', 'Dauer je Runde', 'Anläufe bis Erfolg'].map((h) => (
                  <th key={h} style={css('text-align:left;padding:4px 8px;font-size:11px;font-weight:600;color:var(--mu);white-space:nowrap')}>{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {s.zeilen.map((z, i) => (
                  <tr key={z.rolle + z.modell + i}>
                    <td style={css(zelle)}>{z.stufe} <span style={css('color:var(--mu)')}>{STUFE[z.stufe] || ''}</span></td>
                    <td style={css(zelle)}>{z.rolle}</td>
                    <td style={css(zelle)} title={z.modell}>{kurz(z.modell)}</td>
                    <td style={css(zelle)}>{z.versuche}</td>
                    <td style={css(zelle)}>{z.erfolge}</td>
                    <td style={css(zelle + 'color:' + (z.quote >= 0.6 ? 'var(--ok)' : z.quote >= 0.3 ? 'var(--warn)' : 'var(--err)'))}>{quote(z.quote)}</td>
                    <td style={css(zelle)}>{z.tokens ? kt(z.tokens) : '—'}</td>
                    <td style={css(zelle)}>{z.dauerS ? sec(z.dauerS) : '—'}</td>
                    <td style={css(zelle)}>{z.rundenBisErfolg != null ? String(z.rundenBisErfolg).replace('.', ',') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {letzte.length > 0 && (
            <div style={css(klein)}>
              <div style={css('margin-bottom:2px')}>Letzte Runden</div>
              <div style={css('display:flex;flex-direction:column;gap:1px')}>
                {letzte.map((e, i) => (
                  <div key={i} style={css('display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;font-size:11.5px')}>
                    <span style={css('color:var(--tx)')}>{e.paket}</span>
                    <span>Versuch {e.versuch}, Stufe {e.stufe}</span>
                    <span style={css('color:' + (e.erfolg ? 'var(--ok)' : 'var(--err)'))}>{e.erfolg ? 'erledigt' : 'gescheitert'}</span>
                    <span>{e.modell ? kurz(e.modell) : e.rolle}</span>
                    {e.tokens > 0 && <span>{kt(e.tokens)}</span>}
                    {e.dauerS > 0 && <span>{sec(e.dauerS)}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
