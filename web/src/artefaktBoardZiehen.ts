// Das Ziehen mit der Maus auf dem Brett: ein Element verschieben, an einem Griff skalieren und
// einen Ausschnitt aufziehen. Reine Rechnung mit Mausereignissen, damit die Fläche kurz bleibt.
import { ersetze, groesse, schiebe, RASTER, type Board, type BoardElement, type Griff } from './artefaktBoardDaten.ts';
import type { Ausschnitt } from './artefaktBoardAuftrag.ts';

export type Punkt = { x: number; y: number };

// Bewegungen laufen über das Fenster, damit das Ziehen auch außerhalb des Bretts weitergeht.
function mitMaus(move: (ev: PointerEvent) => void, fertig?: () => void) {
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); fertig?.(); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}

export type Zug = {
  x0: number; y0: number; zoom: number; basis: Board;
  merke: () => void;
  aendern: (b: Board) => void;
};

// Verschieben: Das Raster greift, mit Umschalttaste läuft es weich. Gemerkt wird nur einmal am
// Anfang, sonst bräuchte es für eine Bewegung hunderte Schritte zum Zurücknehmen.
export function zieheElement(el: BoardElement, z: Zug) {
  let gemerkt = false;
  mitMaus((ev) => {
    if (!gemerkt) { gemerkt = true; z.merke(); }
    const dx = (ev.clientX - z.x0) / z.zoom, dy = (ev.clientY - z.y0) / z.zoom;
    z.aendern(ersetze(z.basis, schiebe(el, dx, dy, ev.shiftKey ? 0 : RASTER)));
  });
}

// Größe ändern an einem der acht Griffe.
export function zieheGriff(el: BoardElement, griff: Griff, z: Zug) {
  let gemerkt = false;
  mitMaus((ev) => {
    if (!gemerkt) { gemerkt = true; z.merke(); }
    const dx = (ev.clientX - z.x0) / z.zoom, dy = (ev.clientY - z.y0) / z.zoom;
    z.aendern(ersetze(z.basis, groesse(el, griff, dx, dy, ev.shiftKey ? 0 : RASTER)));
  });
}

// Ausschnitt aufziehen. Der Rahmen steht in Brett-Koordinaten, deshalb rechnet der Aufrufer die
// Punkte selbst um und reicht nur den fertigen Rahmen weiter.
export function zieheAusschnitt(o: {
  start: Punkt;
  nach: (clientX: number, clientY: number) => Punkt;
  setzen: (a: Ausschnitt) => void;
  fertig: () => void;
}) {
  o.setzen({ x: o.start.x, y: o.start.y, w: 0, h: 0 });
  mitMaus((ev) => {
    const pt = o.nach(ev.clientX, ev.clientY);
    o.setzen({
      x: Math.min(o.start.x, pt.x), y: Math.min(o.start.y, pt.y),
      w: Math.abs(pt.x - o.start.x), h: Math.abs(pt.y - o.start.y),
    });
  }, o.fertig);
}
