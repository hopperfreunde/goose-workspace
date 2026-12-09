// Tablet Fassung des Reiters Vorhaben: kompakter Listenkopf mit einem Dreipunktmenü. Nur Anzeige, die Regeln bleiben in PlanPanel.
import React, { useEffect, useState } from 'react';
import { css } from './css';

// Tablet quer oder hochkant. Das Handy (unter 600 Pixel) und große Bildschirme behalten die bisherige Ansicht.
export const TABLET = '(min-width:600px) and (min-height:600px) and (max-width:1180px), (min-width:600px) and (min-height:600px) and (max-height:820px) and (pointer:coarse)';
export function useTablet() {
  const [an, setAn] = useState(() => window.matchMedia(TABLET).matches);
  useEffect(() => { const m = window.matchMedia(TABLET); const h = () => setAn(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  return an;
}

// Ab 600 Pixel Breite zeigt die Vorhabenliste das kompakte Kopfmenü mit dem Dreipunktmenü, auch auf großen Bildschirmen.
// Nur das Handy behält die bisherige Ansicht.
export function useKopfMenue() {
  const Q = '(min-width:600px)';
  const [an, setAn] = useState(() => window.matchMedia(Q).matches);
  useEffect(() => { const m = window.matchMedia(Q); const h = () => setAn(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  return an;
}

export type SchalterZeile = { titel: string; sub?: string; an: boolean; um: () => void };

export function ListenKopf({ filter, aktuell, start, schalter, info, fortschritt, children }: { filter: React.ReactNode; aktuell: React.ReactNode; start: React.ReactNode; schalter: SchalterZeile[]; info: React.ReactNode; fortschritt: React.ReactNode; children?: React.ReactNode }) {
  const [auf, setAuf] = useState(false);
  return (
    <div className="pl-kopf" style={css('flex:0 0 auto;position:relative;padding:8px 12px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:7px')}>
      <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:6px')}>
        {filter}
        <span style={css('flex:1 1 0')} />
        {aktuell}
        {start}
        <button onClick={() => setAuf(!auf)} aria-expanded={auf} aria-label="Weitere Einstellungen zum Abarbeiten" style={css('width:42px;height:38px;padding:0;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:18px;cursor:pointer')}>⋯</button>
      </div>
      {fortschritt}
      {children}
      {auf && (<>
        <div onClick={() => setAuf(false)} aria-hidden="true" style={css('position:fixed;inset:0;z-index:29')} />
        <div style={css('position:absolute;top:50px;right:12px;width:min(330px,calc(100% - 24px));max-height:60dvh;overflow-y:auto;z-index:30;background:var(--pan2);border:1px solid var(--bd);border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.55);padding:4px;display:flex;flex-direction:column')}>
          {schalter.map((z, k) => (
            <button key={z.titel} role="switch" aria-checked={z.an} onClick={z.um} style={css('border:0;' + (k ? 'border-top:1px solid var(--bd);' : '') + 'background:transparent;color:var(--tx);cursor:pointer;font:inherit;display:flex;align-items:center;gap:16px;min-height:68px;width:100%;padding:12px 14px;text-align:left;font-size:13.5px')}>
              <span style={css('flex:1;display:flex;flex-direction:column;gap:3px;line-height:1.35')}>{z.titel}{z.sub && <span style={css('color:var(--mu);font-size:12px')}>{z.sub}</span>}</span>
              <span style={css('flex:0 0 auto;position:relative;width:44px;height:26px;border-radius:13px;background:' + (z.an ? 'var(--acc)' : 'var(--bd)'))}><span style={css('position:absolute;top:3px;left:' + (z.an ? '21px' : '3px') + ';width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s')} /></span>
            </button>
          ))}
          {info && <div style={css('border-top:1px solid var(--bd);padding:10px 14px;display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--mu);line-height:1.45')}>{info}</div>}
        </div>
      </>)}
    </div>
  );
}
