// Ein einzelnes Element des Whiteboards: Zettel, Text, Rechteck, Ellipse, Pfeil, Linie oder Bereich.
// Reine Anzeige mit Auswahlrahmen und acht Griffen; das Ziehen und Skalieren rechnet ArtefaktBoard.tsx.
import React from 'react';
import { css } from './css';
import { GRIFFE, pfad, type BoardElement, type Griff } from './artefaktBoardDaten';

export type MalProps = {
  el: BoardElement;
  gewaehlt: boolean;
  bearbeitet: boolean;
  onRunter: (e: React.PointerEvent, el: BoardElement) => void;
  onDoppel: (el: BoardElement) => void;
  onText: (el: BoardElement, text: string) => void;
  onGriff: (e: React.PointerEvent, el: BoardElement, griff: Griff) => void;
  onEnde: () => void;
};

const GRIFFLAGE: Record<Griff, { left: string; top: string; cursor: string }> = {
  nw: { left: '0', top: '0', cursor: 'nwse-resize' },
  n: { left: '50%', top: '0', cursor: 'ns-resize' },
  ne: { left: '100%', top: '0', cursor: 'nesw-resize' },
  e: { left: '100%', top: '50%', cursor: 'ew-resize' },
  se: { left: '100%', top: '100%', cursor: 'nwse-resize' },
  s: { left: '50%', top: '100%', cursor: 'ns-resize' },
  sw: { left: '0', top: '100%', cursor: 'nesw-resize' },
  w: { left: '0', top: '50%', cursor: 'ew-resize' },
};

const rahmen = (el: BoardElement) => '2px solid ' + (el.farbe || '#334155');

// Die Form selbst, ohne Rahmen und Griffe.
function Inhalt({ el, bearbeitet, onText, onEnde }: { el: BoardElement; bearbeitet: boolean; onText: MalProps['onText']; onEnde: () => void }) {
  const schrift = (el.schrift || 16) + 'px';
  const text = el.text || '';

  if (el.art === 'pfeil' || el.art === 'linie') {
    const w = Math.max(1, el.w), h = Math.max(1, el.h);
    const winkel = Math.atan2(h, w);
    const farbe = el.farbe || '#0f172a';
    const kopf = el.art === 'pfeil' ? 14 : 0;
    const p1x = w - kopf * 1.6 * Math.cos(winkel - 0.42), p1y = h - kopf * 1.6 * Math.sin(winkel - 0.42);
    const p2x = w - kopf * 1.6 * Math.cos(winkel + 0.42), p2y = h - kopf * 1.6 * Math.sin(winkel + 0.42);
    return (
      <svg width={w} height={h} viewBox={'0 0 ' + w + ' ' + h} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
        <line x1={0} y1={0} x2={el.art === 'pfeil' ? p1x : w} y2={el.art === 'pfeil' ? p1y : h} stroke={farbe} strokeWidth={3} strokeLinecap="round" />
        {el.art === 'pfeil' && <polygon points={w + ',' + h + ' ' + p1x + ',' + p1y + ' ' + p2x + ',' + p2y} fill={farbe} />}
      </svg>
    );
  }

  if (el.art === 'rahmen') {
    return (
      <div style={css('position:absolute;inset:0;border:' + rahmen(el) + ';border-style:dashed;border-radius:12px;background:' + (el.fuellung || 'transparent'))}>
        <div style={css('position:absolute;left:8px;top:-11px;padding:1px 7px;border-radius:6px;background:var(--pan);color:' + (el.farbe || '#64748b') + ';font-size:11px;white-space:nowrap')}>{text}</div>
      </div>
    );
  }

  const form = el.art === 'ellipse' ? '50%' : el.art === 'zettel' ? '3px' : '10px';
  const schatten = el.art === 'zettel' ? '0 8px 20px rgba(15,23,42,.18)' : 'none';
  const rand = el.art === 'text' ? 'none' : rahmen(el);
  return (
    <div style={css('position:absolute;inset:0;box-sizing:border-box;border-radius:' + form + ';border:' + rand + ';background:' + (el.fuellung || 'transparent') + ';box-shadow:' + schatten + ';overflow:hidden')}>
      {bearbeitet ? (
        <textarea autoFocus value={el.text || ''} onChange={(e) => onText(el, e.target.value)} onBlur={onEnde}
          aria-label="Text des Elements" style={css('position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;resize:none;border:0;outline:0;padding:' + (el.art === 'zettel' ? '12px' : '4px') + ';background:transparent;color:' + (el.farbe || '#0f172a') + ';font:' + schrift + '/1.35 system-ui,sans-serif;font-weight:' + (el.art === 'text' ? 600 : 400))} />
      ) : (
        <div style={css('position:absolute;inset:0;padding:' + (el.art === 'zettel' ? '12px' : el.art === 'text' ? '0' : '10px') + ';color:' + (el.farbe || '#0f172a') + ';font:' + schrift + '/1.35 system-ui,sans-serif;font-weight:' + (el.art === 'text' ? 600 : 400) + ';white-space:pre-wrap;overflow-wrap:anywhere;overflow:hidden;pointer-events:none')}>
          {text}
        </div>
      )}
    </div>
  );
}

// Ein Stiftstrich: Der Rahmen selbst lässt Klicks durch, damit er nicht die Fläche darunter verdeckt.
// Anfassen kann man den Strich genau auf der Linie.
function Strich(p: MalProps) {
  const { el } = p;
  const d = pfad(el);
  return (
    <svg width="100%" height="100%" viewBox={'0 0 ' + Math.max(1, el.w) + ' ' + Math.max(1, el.h)} preserveAspectRatio="none"
      aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
      <path d={d || 'M 0.5 0.5 l 0.5 0.5'} fill="none" stroke={el.farbe || '#0f172a'} strokeWidth={el.dicke || 3}
        strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'stroke', cursor: 'move' }}
        onPointerDown={(e) => p.onRunter(e, el)} />
    </svg>
  );
}

export function BoardElementAnsicht(p: MalProps) {
  const { el } = p;
  const striche = el.art === 'stift';
  return (
    <div data-el={el.id} onPointerDown={(e) => p.onRunter(e, el)} onDoubleClick={() => p.onDoppel(el)}
      style={css('position:absolute;left:' + el.x + 'px;top:' + el.y + 'px;width:' + el.w + 'px;height:' + el.h + 'px;box-sizing:border-box;cursor:move;touch-action:none;pointer-events:' + (striche ? 'none' : 'auto'))}>
      {striche ? <Strich {...p} /> : <Inhalt el={el} bearbeitet={p.bearbeitet} onText={p.onText} onEnde={p.onEnde} />}
      {p.gewaehlt && !p.bearbeitet && (
        <>
          <div style={css('position:absolute;inset:-2px;border:2px solid var(--acc);border-radius:8px;pointer-events:none')} />
          {GRIFFE.map((g) => (
            <div key={g} role="button" aria-label={'Größe ändern ' + g} data-griff={g} onPointerDown={(e) => { e.stopPropagation(); p.onGriff(e, el, g); }}
              style={css('position:absolute;width:9px;height:9px;border:1.5px solid var(--acc);border-radius:2px;background:#fff;pointer-events:auto;left:' + GRIFFLAGE[g].left + ';top:' + GRIFFLAGE[g].top + ';transform:translate(-50%,-50%);cursor:' + GRIFFLAGE[g].cursor)} />
          ))}
        </>
      )}
    </div>
  );
}
