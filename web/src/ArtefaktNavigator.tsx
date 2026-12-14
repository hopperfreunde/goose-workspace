// Der Navigator: eine kleine Übersichtskarte der Bühne, oben links. Sie zeigt, wo die Fassungen liegen und
// welcher Ausschnitt gerade zu sehen ist. Ein Klick oder Zug auf die Karte schiebt die Ansicht dorthin.
// Gerechnet wird in artefaktAnsicht.ts; hier ist nur die Anzeige.
import React, { useRef, useState } from 'react';
import { css } from './css';
import { imInhalt, karteMasse, sichtFenster, versatzFuerPunkt, inhaltMasse, type Versatz } from './artefaktAnsicht';

export type NavigatorProps = {
  anzahl: number;
  breite: number;
  hoehe: number;
  luecke?: number;
  platte: { w: number; h: number };
  zoom: number;
  versatz: Versatz;
  onVersatz: (v: Versatz) => void;
};

const KARTE = { w: 156, h: 108 };

export function ArtefaktNavigator(p: NavigatorProps) {
  const [offen, setOffen] = useState(true);
  const karte = useRef<HTMLDivElement>(null);
  const luecke = p.luecke == null ? 20 : p.luecke;
  const inhalt = inhaltMasse(p.anzahl, p.breite, p.hoehe, luecke);
  const k = karteMasse(inhalt, KARTE);
  const mw = Math.max(12, Math.round(inhalt.w * k));
  const mh = Math.max(12, Math.round(inhalt.h * k));
  const f = imInhalt(sichtFenster({ platte: p.platte, inhalt, zoom: p.zoom, versatz: p.versatz }), inhalt);
  // Bei kleinem Maßstab ist die sichtbare Fläche nur ein Punkt; dann bleibt ein kleiner Rahmen stehen.
  const sicht = { x: f.x * k, y: f.y * k, w: Math.max(6, f.w * k), h: Math.max(6, f.h * k) };

  const springe = (clientX: number, clientY: number) => {
    const r = karte.current?.getBoundingClientRect(); if (!r) return;
    const punkt = {
      x: Math.min(inhalt.w, Math.max(0, (clientX - r.left) / k)),
      y: Math.min(inhalt.h, Math.max(0, (clientY - r.top) / k)),
    };
    p.onVersatz(versatzFuerPunkt({ inhalt, zoom: p.zoom, punkt }));
  };
  const runter = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    springe(e.clientX, e.clientY);
    const move = (ev: PointerEvent) => springe(ev.clientX, ev.clientY);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  if (!offen) {
    return (
      <button onClick={() => setOffen(true)} title="Übersichtskarte einblenden"
        style={css('position:absolute;left:10px;top:10px;z-index:5;height:24px;padding:0 8px;border:1px solid var(--bd);border-radius:7px;background:var(--pan);color:var(--mu);cursor:pointer;font-size:11px')}>
        Übersicht
      </button>
    );
  }

  return (
    <div style={css('position:absolute;left:10px;top:10px;z-index:5;padding:6px;border:1px solid var(--bd);border-radius:10px;background:color-mix(in srgb, var(--pan) 90%, transparent);box-shadow:0 8px 20px rgba(0,0,0,.25)')}>
      <div style={css('display:flex;align-items:center;gap:6px;margin-bottom:4px')}>
        <span style={css('flex:1 1 0;font-size:10.5px;letter-spacing:.03em;text-transform:uppercase;color:var(--mu)')}>Übersicht</span>
        <button onClick={() => setOffen(false)} aria-label="Übersichtskarte ausblenden" title="Ausblenden"
          style={css('width:16px;height:16px;border:0;border-radius:4px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px;line-height:1')}>×</button>
      </div>
      <div ref={karte} onPointerDown={runter} title="Klicken oder ziehen, um die Ansicht zu verschieben"
        style={css('position:relative;width:' + mw + 'px;height:' + mh + 'px;background:var(--bg);border:1px solid var(--bd);border-radius:6px;overflow:hidden;cursor:pointer;touch-action:none')}>
        {Array.from({ length: Math.max(1, Math.round(p.anzahl)) }, (_, i) => (
          <div key={i} aria-hidden="true" style={css('position:absolute;top:0;bottom:0;left:' + Math.round(i * (p.breite + luecke) * k) + 'px;width:' + Math.round(p.breite * k) + 'px;background:color-mix(in srgb, var(--tx) 8%, transparent);border-right:1px solid color-mix(in srgb, var(--bd) 70%, transparent)')} />
        ))}
        <div aria-hidden="true" style={css('position:absolute;left:' + Math.round(sicht.x) + 'px;top:' + Math.round(sicht.y) + 'px;width:' + Math.round(sicht.w) + 'px;height:' + Math.round(sicht.h) + 'px;border:1.5px solid var(--acc);border-radius:3px;background:color-mix(in srgb, var(--acc) 12%, transparent);pointer-events:none')} />
      </div>
    </div>
  );
}
