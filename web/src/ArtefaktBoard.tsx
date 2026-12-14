// Die Whiteboard-Fläche: zoomen, schieben, Formen ziehen, Elemente verschieben und skalieren,
// Text ändern, Ebenen tauschen, zurücknehmen. Alles rechnet in Board-Koordinaten, damit Zoom
// und Verschiebung der Ansicht die Lage der Elemente nicht verfälschen.
import React, { useEffect, useRef, useState } from 'react';
import { css } from './css';
import {
  hinzu, ersetze, entferne, finde, hoch, runter, groesse, schiebe, neuesElement, normalisiere, rasten,
  KLEIN, RASTER, ARTEN, type Board, type BoardElement, type Griff,
} from './artefaktBoardDaten';
import { BoardElementAnsicht } from './artefaktBoardMal';
import { ArtefaktBoardKopf, BoardEbenen, BOARD_HILFE, type BoardStand, type BoardWerkzeug } from './ArtefaktBoardKopf';

export type BoardProps = {
  board: Board;
  onChange: (b: Board) => void;
  onSichern?: () => void;
  onFassung?: () => void;
  onAuftrag?: (t: string) => void;
  onSchliessen?: () => void;
  stand?: BoardStand;
  titel?: string;
  // Schmale Geräte zeigen die Ebenenliste nicht dauerhaft, sondern auf Knopfdruck.
  schmal?: boolean;
};

const imFeld = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  if (!e || !e.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable === true;
};

const ZOOM_MIN = 0.15, ZOOM_MAX = 3;
const begrenze = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(z * 100) / 100));

export function ArtefaktBoard(p: BoardProps) {
  const [werkzeug, setWerkzeug] = useState<BoardWerkzeug>('zeiger');
  const [gewaehlt, setGewaehlt] = useState('');
  const [bearbeitet, setBearbeitet] = useState('');
  const [zoom, setZoom] = useState(0.5);
  const [versatz, setVersatz] = useState({ x: 0, y: 0 });
  const [leer, setLeer] = useState(false);
  const [zieht, setZieht] = useState(false);
  const [ebenenOffen, setEbenenOffen] = useState(false);
  const [undoTiefe, setUndoTiefe] = useState(0);
  const flaeche = useRef<HTMLDivElement>(null);
  const verlauf = useRef<Board[]>([]);
  const board = p.board;

  // Jede Änderung kommt in den Verlauf. Beim Ziehen wird nur einmal am Anfang gemerkt, sonst
  // bräuchte es für eine Bewegung hunderte Schritte zum Zurücknehmen.
  const merke = () => {
    verlauf.current = [...verlauf.current, board].slice(-60);
    setUndoTiefe(verlauf.current.length);
  };
  const aendern = (neu: Board, merken = true) => {
    if (merken) merke();
    p.onChange(neu);
  };
  const zurueck = () => {
    const alt = verlauf.current.pop();
    setUndoTiefe(verlauf.current.length);
    if (alt) p.onChange(alt);
  };

  const passend = () => {
    const r = flaeche.current?.getBoundingClientRect(); if (!r) return;
    const z = Math.min((r.width - 48) / board.breite, (r.height - 48) / board.hoehe, 1);
    setZoom(begrenze(z)); setVersatz({ x: 0, y: 0 });
  };
  // Beim ersten Zeigen und bei einem anderen Board: alles ins Bild holen.
  const breiteRef = useRef(board.breite), hoeheRef = useRef(board.hoehe);
  useEffect(() => {
    if (breiteRef.current !== board.breite || hoeheRef.current !== board.hoehe) {
      breiteRef.current = board.breite; hoeheRef.current = board.hoehe;
    }
    passend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.titel, board.breite, board.hoehe]);

  // Bildschirmpunkt in Board-Koordinaten umrechnen. Die Fläche liegt mittig und ist verschoben und skaliert.
  const nachBoard = (clientX: number, clientY: number) => {
    const r = flaeche.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return {
      x: (clientX - (r.left + r.width / 2) - versatz.x) / zoom + board.breite / 2,
      y: (clientY - (r.top + r.height / 2) - versatz.y) / zoom + board.hoehe / 2,
    };
  };

  const schieben = (e: React.PointerEvent) => {
    const v0 = { ...versatz }; const x0 = e.clientX, y0 = e.clientY;
    setZieht(true);
    const move = (ev: PointerEvent) => setVersatz({ x: Math.round(v0.x + ev.clientX - x0), y: Math.round(v0.y + ev.clientY - y0) });
    const up = () => { setZieht(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  // Auf freier Fläche: schieben. Mit einem Formwerkzeug: ein neues Element aufziehen.
  const flaecheRunter = (e: React.PointerEvent) => {
    if (e.button === 1 || leer || werkzeug === 'hand') { e.preventDefault(); schieben(e); return; }
    const ziel = e.target as HTMLElement;
    if (werkzeug === 'zeiger') {
      if (ziel.closest('[data-el]') || ziel.closest('[data-griff]')) return;
      setGewaehlt(''); setBearbeitet(''); schieben(e); return;
    }

    e.preventDefault();
    const start = nachBoard(e.clientX, e.clientY);
    const art = werkzeug;
    const roh = { ...neuesElement(art, start.x, start.y, board.elemente), w: 1, h: 1 };
    const basis = hinzu(board, roh);
    aendern(basis);
    setGewaehlt(roh.id);
    const klein = art === 'pfeil' || art === 'linie';
    let letzte: BoardElement | null = null;
    const move = (ev: PointerEvent) => {
      const pt = nachBoard(ev.clientX, ev.clientY);
      const dx = ev.shiftKey ? pt.x - start.x : rasten(pt.x - start.x);
      const dy = ev.shiftKey ? pt.y - start.y : rasten(pt.y - start.y);
      const neu = normalisiere(groesse(roh, 'se', dx, dy, RASTER));
      letzte = neu;
      p.onChange(ersetze(basis, neu));
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      // Ohne Ziehen entsteht ein Element in üblicher Größe; ein winziger Strich wäre nicht zu treffen.
      if (!klein && (!letzte || (letzte.w < KLEIN + 2 && letzte.h < KLEIN + 2))) {
        const voll = neuesElement(art, start.x, start.y, basis.elemente.filter((x) => x.id !== roh.id));
        p.onChange(ersetze(basis, { ...voll, id: roh.id }));
        if (art === 'text' || art === 'zettel') setBearbeitet(roh.id);
      }
      setWerkzeug('zeiger');
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const elRunter = (e: React.PointerEvent, el: BoardElement) => {
    if (werkzeug === 'hand' || leer) return;
    // Mit einem Formwerkzeug wird auch über einem Element gezeichnet; der Klick läuft dann zur Fläche.
    if (werkzeug !== 'zeiger') return;
    e.stopPropagation();
    setGewaehlt(el.id);
    const x0 = e.clientX, y0 = e.clientY;
    const basis = board;
    let gemerkt = false;
    const move = (ev: PointerEvent) => {
      if (!gemerkt) { gemerkt = true; merke(); }
      const dx = (ev.clientX - x0) / zoom, dy = (ev.clientY - y0) / zoom;
      p.onChange(ersetze(basis, schiebe(el, dx, dy, ev.shiftKey ? 0 : RASTER)));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const griffRunter = (e: React.PointerEvent, el: BoardElement, griff: Griff) => {
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY;
    const basis = board;
    let gemerkt = false;
    const move = (ev: PointerEvent) => {
      if (!gemerkt) { gemerkt = true; merke(); }
      const dx = (ev.clientX - x0) / zoom, dy = (ev.clientY - y0) / zoom;
      p.onChange(ersetze(basis, groesse(el, griff, dx, dy, ev.shiftKey ? 0 : RASTER)));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const doppel = (el: BoardElement) => {
    setGewaehlt(el.id);
    if (el.art === 'text' || el.art === 'zettel' || el.art === 'rahmen') {
      aendern(board);
      setBearbeitet(el.id);
    }
  };
  const text = (el: BoardElement, t: string) => p.onChange(ersetze(board, { ...el, text: t }));
  const textFertig = () => setBearbeitet('');

  const weg = (id: string) => { aendern(entferne(board, id), true); setGewaehlt(''); };

  // Zoomen um den Zeiger: derselbe Punkt bleibt unter der Maus stehen.
  const rad = (e: React.WheelEvent) => {
    e.preventDefault();
    const r = flaeche.current?.getBoundingClientRect(); if (!r) return;
    const neu = begrenze(zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
    const k = neu / zoom;
    const px = e.clientX - (r.left + r.width / 2), py = e.clientY - (r.top + r.height / 2);
    setVersatz({ x: Math.round(px - (px - versatz.x) * k), y: Math.round(py - (py - versatz.y) * k) });
    setZoom(neu);
  };
  const zoomen = (f: number) => (f === 0 ? passend() : setZoom(begrenze(zoom * f)));

  // Tasten wie in einem Grafikprogramm; in Textfeldern gilt nichts davon.
  useEffect(() => {
    const runter2 = (e: KeyboardEvent) => {
      if (imFeld(e.target)) return;
      if (e.key === ' ') { if (!e.repeat) setLeer(true); e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') { e.preventDefault(); zurueck(); }
        return;
      }
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') { setGewaehlt(''); setBearbeitet(''); setWerkzeug('zeiger'); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (gewaehlt) { e.preventDefault(); weg(gewaehlt); } return; }
      const treffer = ARTEN.find((a) => a.taste === k);
      if (treffer) { setWerkzeug(treffer.key); return; }
      if (k === 'v') { setWerkzeug('zeiger'); return; }
      if (k === 'h') { setWerkzeug('hand'); return; }
      if (e.key.startsWith('Arrow') && gewaehlt) {
        const s = e.shiftKey ? 10 : 1;
        const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key] as [number, number] | undefined;
        const el = finde(board, gewaehlt);
        if (!d || !el) return;
        e.preventDefault();
        p.onChange(ersetze(board, { ...el, x: el.x + d[0], y: el.y + d[1] }));
      }
    };
    const hoch2 = (e: KeyboardEvent) => { if (e.key === ' ') setLeer(false); };
    window.addEventListener('keydown', runter2); window.addEventListener('keyup', hoch2);
    return () => { window.removeEventListener('keydown', runter2); window.removeEventListener('keyup', hoch2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, gewaehlt, zoom, versatz]);

  const cursor = zieht ? 'grabbing' : leer || werkzeug === 'hand' ? 'grab' : werkzeug === 'zeiger' ? 'default' : 'crosshair';

  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0')}>
      <ArtefaktBoardKopf titel={p.titel || board.titel} werkzeug={werkzeug} zoom={zoom} stand={p.stand || 'ruhe'} undoTiefe={undoTiefe}
        onWerkzeug={setWerkzeug} onZoom={zoomen} onPassend={passend} onUndo={zurueck}
        onSichern={() => p.onSichern?.()} onFassung={() => p.onFassung?.()} onAuftrag={() => p.onAuftrag?.('')} onSchliessen={p.onSchliessen} />

      <div style={css('display:flex;flex:1 1 0;min-height:0')}>
        <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;min-height:0;position:relative')}>
          <div ref={flaeche} onPointerDown={flaecheRunter} onWheel={rad} onContextMenu={(e) => e.preventDefault()}
            style={css('position:relative;flex:1 1 0;min-height:0;overflow:hidden;touch-action:none;cursor:' + cursor + ';background:radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--mu) 22%, transparent) 1px, transparent 0) 0 0/18px 18px, var(--bg)')}>
            <div style={css('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) translate(' + versatz.x + 'px,' + versatz.y + 'px) scale(' + zoom + ');transform-origin:center center;will-change:transform')}>
              <div data-brett style={css('position:relative;width:' + board.breite + 'px;height:' + board.hoehe + 'px;background:' + (board.grund || '#fff') + ';border:1px solid var(--bd);border-radius:6px;box-shadow:0 18px 40px rgba(0,0,0,.25);overflow:hidden')}>
                <div aria-hidden="true" style={css('position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 1px 1px, rgba(15,23,42,.10) 1px, transparent 0) 0 0/32px 32px')} />
                {board.elemente.map((el) => (
                  <BoardElementAnsicht key={el.id} el={el} gewaehlt={gewaehlt === el.id && !bearbeitet} bearbeitet={bearbeitet === el.id}
                    onRunter={elRunter} onDoppel={doppel} onText={text} onGriff={griffRunter} onEnde={textFertig} />
                ))}
              </div>
            </div>
            {p.schmal && (
              <button onClick={() => setEbenenOffen((x) => !x)} aria-pressed={ebenenOffen} title="Ebenenliste zeigen"
                style={css('position:absolute;right:10px;top:10px;z-index:4;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:12px')}>Ebenen</button>
            )}
            <div style={css('position:absolute;left:10px;bottom:10px;z-index:3;max-width:min(560px,calc(100% - 20px));padding:4px 9px;border:1px solid var(--bd);border-radius:999px;background:var(--pan);color:var(--mu);font-size:11px;pointer-events:none')}>{BOARD_HILFE}</div>
          </div>
        </div>
        {(!p.schmal || ebenenOffen) && (
          <BoardEbenen elemente={board.elemente} gewaehlt={gewaehlt} onWaehlen={(id) => { setGewaehlt(id); setWerkzeug('zeiger'); }}
            onHoch={(id) => aendern(hoch(board, id))} onRunter={(id) => aendern(runter(board, id))} onWeg={weg}
            onDoppel={(el) => doppel(el)} />
        )}
      </div>
    </div>
  );
}
