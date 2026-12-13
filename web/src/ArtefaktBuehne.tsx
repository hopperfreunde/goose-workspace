// Die Bühne: zeigt eine oder mehrere Fassungen nebeneinander, in der gewählten Gerätegröße, mit Zoom und Verschieben.
// Die Rahmen laufen abgeschottet; angeklickt wird nicht die Seite selbst, sondern der Streifen über jedem Rahmen,
// denn ein Klick in die Seite gehört der Seite.
import React, { useEffect, useRef, useState } from 'react';
import { css } from './css';
import type { Artefakt, Fassung } from './artefaktModell';
import { GERAETE, passend, zoome, type Marker } from './artefaktLeinwand';

export type BuehneProps = {
  artefakt: Artefakt;
  seiten: Record<number, string>;
  nr: number;
  nebeneinander: boolean;
  geraet: string;
  zoom: number;
  versatz: { x: number; y: number };
  markierModus: boolean;
  marker: Marker[];
  wahlIndex: number;
  rahmen: React.MutableRefObject<(HTMLIFrameElement | null)[]>;
  onZoom: (z: number) => void;
  onVersatz: (v: { x: number; y: number }) => void;
  onWahlIndex: (i: number) => void;
  onGeraet: (k: string) => void;
  onNebeneinander: (an: boolean) => void;
  // Der Rahmen ist fertig geladen: Jetzt können Nadeln und Markiermodus nachgereicht werden.
  onBereit: (i: number) => void;
  nonce: number;
};

const geraetVon = (k: string) => GERAETE.find((g) => g.key === k) || GERAETE[2];

export function ArtefaktBuehne(p: BuehneProps) {
  const flaeche = useRef<HTMLDivElement>(null);
  const [hand, setHand] = useState(false);
  const g = geraetVon(p.geraet);
  // Welche Fassungen stehen auf der Bühne? Bei «nebeneinander» alle bis zur gewählten, sonst nur die gewählte.
  const zeigen: Fassung[] = p.nebeneinander ? p.artefakt.fassungen : p.artefakt.fassungen.filter((f) => f.nr === p.nr);

  // Beim ersten Zeigen und bei jedem Wechsel von Gerät oder Anzahl: so groß machen, dass alles zu sehen ist.
  const anzahl = zeigen.length;
  useEffect(() => {
    const el = flaeche.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const z = passend(r.width, r.height, g.breite, Math.min(g.hoehe, r.height - 40), anzahl);
    p.onZoom(z);
    // Mittig ausrichten: der Inhalt wird von der Mitte aus verschoben.
    p.onVersatz({ x: 0, y: 0 });
    setHand(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.geraet, anzahl, p.nebeneinander]);

  const ziehen = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const ziel = e.target as HTMLElement;
    if (ziel.closest('[data-rahmen]') && !hand) return; // im Rahmen gehört der Klick der Seite
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY;
    const v0 = { ...p.versatz };
    const move = (ev: PointerEvent) => p.onVersatz({ x: v0.x + (ev.clientX - x0), y: v0.y + (ev.clientY - y0) });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const rad = (e: React.WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey || e.altKey)) return; // ohne Taste bleibt das Blättern in der Seite möglich
    e.preventDefault();
    p.onZoom(zoome(p.zoom, e.deltaY < 0 ? 1.1 : 1 / 1.1));
  };

  const knopf = 'height:26px;padding:0 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
  const chip = (an: boolean) => 'height:26px;padding:0 9px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:7px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;';

  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0')}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--bd);background:var(--pan)')}>
        {GERAETE.map((x) => (
          <button key={x.key} onClick={() => p.onGeraet(x.key)} aria-pressed={x.key === p.geraet} title={x.name + ' · ' + x.breite + ' px breit'}
            style={css(chip(x.key === p.geraet))}>{x.name}</button>
        ))}
        <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
        <button onClick={() => p.onZoom(zoome(p.zoom, 1 / 1.15))} aria-label="Kleiner" title="Kleiner (oder Strg und Mausrad)" style={css(knopf)}>−</button>
        <button onClick={() => p.onZoom(1)} title="Originalgröße" style={css(knopf + 'min-width:48px;')}>{Math.round(p.zoom * 100)} %</button>
        <button onClick={() => p.onZoom(zoome(p.zoom, 1.15))} aria-label="Größer" title="Größer (oder Strg und Mausrad)" style={css(knopf)}>+</button>
        <button onClick={() => { const r = flaeche.current?.getBoundingClientRect(); if (!r) return; p.onZoom(passend(r.width, r.height, g.breite, Math.min(g.hoehe, r.height - 40), anzahl)); p.onVersatz({ x: 0, y: 0 }); }}
          title="Alles ins Bild holen" style={css(knopf)}>Passend</button>
        <button onClick={() => setHand((h) => !h)} aria-pressed={hand} title="Mit der Hand verschieben: dann nimmt die Fläche die Maus auf, statt die Seite zu bedienen" style={css(chip(hand))}>Hand</button>
        {p.artefakt.fassungen.length > 1 && (
          <button onClick={() => p.onNebeneinander(!p.nebeneinander)} aria-pressed={p.nebeneinander}
            title="Alle Fassungen nebeneinander zeigen und vergleichen" style={css(chip(p.nebeneinander))}>Nebeneinander</button>
        )}
      </div>

      <div ref={flaeche} onPointerDown={ziehen} onWheel={rad}
        style={css('position:relative;flex:1 1 0;min-height:0;overflow:hidden;cursor:' + (hand ? 'grab' : 'default') + ';background:radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--mu) 22%, transparent) 1px, transparent 0) 0 0/18px 18px, var(--bg)')}>
        {hand && <div style={css('position:absolute;inset:0;z-index:3;cursor:grab')} title="Ziehen zum Verschieben" />}
        <div style={css('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) translate(' + p.versatz.x + 'px,' + p.versatz.y + 'px) scale(' + p.zoom + ');transform-origin:center center;display:flex;align-items:flex-start;gap:20px;will-change:transform')}>
          {zeigen.map((f, i) => (
            <div key={f.nr + ':' + p.nonce} style={css('flex:0 0 auto;display:flex;flex-direction:column;gap:6px')}>
              <button data-rahmen onClick={() => p.onWahlIndex(i)} title="Diese Fassung bedienen: Markierungen und Werkzeuge wirken auf sie"
                style={css('display:flex;align-items:center;gap:6px;align-self:flex-start;padding:3px 9px;border:1px solid ' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--bd)') + ';border-radius:999px;background:var(--pan);color:' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--mu)') + ';cursor:pointer;font-size:12px')}>
                <span style={css('width:6px;height:6px;border-radius:50%;background:' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--bd)'))} aria-hidden="true" />
                {'v' + f.nr + (f.nr === p.artefakt.fassungen.length ? ' · neueste' : '')}
              </button>
              <div data-rahmen style={css('position:relative;width:' + g.breite + 'px;height:' + g.hoehe + 'px;background:#fff;border:1px solid ' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--bd)') + ';border-radius:12px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.28)')}>
                <iframe ref={(el) => { p.rahmen.current[i] = el; }} title={'Vorschau v' + f.nr + ' · ' + p.artefakt.titel}
                  srcDoc={p.seiten[f.nr] || ''} onLoad={() => p.onBereit(i)} sandbox="allow-scripts allow-modals allow-forms allow-popups" referrerPolicy="no-referrer"
                  style={css('width:100%;height:100%;border:0;display:block;background:#fff')} />
                {p.markierModus && <div style={css('position:absolute;inset:0;pointer-events:none;border:2px dashed var(--acc);border-radius:12px')} />}
              </div>
            </div>
          ))}
        </div>
        {p.markierModus && <div style={css('position:absolute;left:10px;bottom:10px;z-index:4;padding:5px 10px;border-radius:999px;background:var(--acc);color:var(--onacc);font-size:12px;pointer-events:none')}>Markieren: klicke in die Vorschau auf das Element, um das es geht</div>}
      </div>
    </div>
  );
}
