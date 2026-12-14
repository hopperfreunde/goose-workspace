// Die Sicht auf das Brett: alles ins Bild holen und um den Zeiger zoomen. Reine Rechnung, damit
// die Fläche (ArtefaktBoard.tsx) kurz bleibt.
import { begrenze } from './artefaktBoardTasten.ts';

export type Versatz = { x: number; y: number };

// Das Brett mit etwas Rand vollständig zeigen.
export function passendZoom(flaeche: HTMLElement | null, breite: number, hoehe: number): { zoom: number; versatz: Versatz } | null {
  const r = flaeche?.getBoundingClientRect();
  if (!r) return null;
  return { zoom: begrenze(Math.min((r.width - 48) / breite, (r.height - 48) / hoehe, 1)), versatz: { x: 0, y: 0 } };
}

// Zoomen um den Zeiger: derselbe Punkt der Fläche bleibt unter der Maus stehen.
export function radZoom(e: { clientX: number; clientY: number; deltaY: number },
  o: { flaeche: HTMLElement | null; zoom: number; versatz: Versatz }): { zoom: number; versatz: Versatz } | null {
  const r = o.flaeche?.getBoundingClientRect();
  if (!r) return null;
  const zoom = begrenze(o.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
  const k = zoom / o.zoom;
  const px = e.clientX - (r.left + r.width / 2), py = e.clientY - (r.top + r.height / 2);
  return { zoom, versatz: { x: Math.round(px - (px - o.versatz.x) * k), y: Math.round(py - (py - o.versatz.y) * k) } };
}
