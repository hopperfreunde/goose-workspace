// Die Tastatur des Whiteboards: Werkzeuge wählen, ausgewähltes Element mit den Pfeiltasten schieben,
// löschen, zurücknehmen, und die Leertaste als Handwerkzeug. Liegt getrennt, damit die Fläche
// (ArtefaktBoard.tsx) überschaubar bleibt.
import { useEffect } from 'react';
import { ARTEN, finde, ersetze, type Board } from './artefaktBoardDaten';
import type { BoardWerkzeug } from './ArtefaktBoardKopf';

export const ZOOM_MIN = 0.15, ZOOM_MAX = 3;
export const begrenze = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(z * 100) / 100));

export const imFeld = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  if (!e || !e.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable === true;
};

export type TastenProps = {
  board: Board;
  gewaehlt: string;
  onWerkzeug: (w: BoardWerkzeug) => void;
  onGewaehlt: (id: string) => void;
  onBearbeitet: (id: string) => void;
  onLeer: (an: boolean) => void;
  onZurueck: () => void;
  onWeg: (id: string) => void;
  onAendern: (b: Board) => void;
};

export function useBoardTasten(o: TastenProps) {
  const { board, gewaehlt } = o;

  useEffect(() => {
    const runter = (e: KeyboardEvent) => {
      if (imFeld(e.target)) return;
      if (e.key === ' ') { if (!e.repeat) o.onLeer(true); e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') { e.preventDefault(); o.onZurueck(); }
        return;
      }
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') { o.onGewaehlt(''); o.onBearbeitet(''); o.onWerkzeug('zeiger'); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (gewaehlt) { e.preventDefault(); o.onWeg(gewaehlt); } return; }
      const treffer = ARTEN.find((a) => a.taste === k);
      if (treffer) { o.onWerkzeug(treffer.key); return; }
      if (k === 'v') { o.onWerkzeug('zeiger'); return; }
      if (k === 'h') { o.onWerkzeug('hand'); return; }
      if (k === 'a') { o.onWerkzeug('ausschnitt'); return; }
      if (!e.key.startsWith('Arrow') || !gewaehlt) return;
      const s = e.shiftKey ? 10 : 1;
      const wege: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] };
      const d = wege[e.key];
      const el = finde(board, gewaehlt);
      if (!d || !el) return;
      e.preventDefault();
      o.onAendern(ersetze(board, { ...el, x: el.x + d[0], y: el.y + d[1] }));
    };
    const hoch = (e: KeyboardEvent) => { if (e.key === ' ') o.onLeer(false); };
    window.addEventListener('keydown', runter); window.addEventListener('keyup', hoch);
    return () => { window.removeEventListener('keydown', runter); window.removeEventListener('keyup', hoch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, gewaehlt]);
}
