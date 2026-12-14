// Sprechen mit den Vorschaurahmen. Die Rahmen laufen abgeschottet, von außen kommt man an ihr Dokument nicht
// heran; alles läuft über postMessage. Hier steht, was nach jedem Laden nachgereicht werden muss, damit eine
// Vorschau nach dem Neuladen nicht plötzlich ihre Markierungen und Änderungen vergisst.
import type { Marker, TextAenderung } from './artefaktLeinwand.ts';
import { gestaltWerte, type GestaltAenderung } from './artefaktGestaltWerte.ts';

export type RahmenRef = { current: (HTMLIFrameElement | null)[] };

const schicken = (r: HTMLIFrameElement | null, msg: unknown) => {
  try { r?.contentWindow?.postMessage(msg, '*'); } catch { /* Rahmen noch nicht bereit */ }
};

export function sende(rahmen: RahmenRef, msg: unknown, i: number) { schicken(rahmen.current[i], msg); }
export function anAlle(rahmen: RahmenRef, msg: unknown) { rahmen.current.forEach((r) => schicken(r, msg)); }

export function nadeln(rahmen: RahmenRef, liste: Marker[]) {
  anAlle(rahmen, { gooseArtefakt: 'befehl', art: 'nadeln', marken: liste.map((m) => ({ nr: m.nr, selector: m.selector, notiz: m.notiz, text: m.text })) });
}

export type Auffrisch = {
  gewaehlt: boolean;
  markieren: boolean;
  gestalten: boolean;
  marker: Marker[];
  texte: TextAenderung[];
  gestalt: GestaltAenderung[];
};

// Nach dem Laden eines Rahmens: Nadeln an alle, Werkzeuge und gesammelte Änderungen an den gewählten.
export function auffrischen(rahmen: RahmenRef, i: number, o: Auffrisch) {
  nadeln(rahmen, o.marker);
  if (!o.gewaehlt) return;
  sende(rahmen, { gooseArtefakt: 'befehl', art: 'markieren', an: o.markieren }, i);
  sende(rahmen, { gooseArtefakt: 'befehl', art: 'gestalten', an: o.gestalten }, i);
  sende(rahmen, { gooseArtefakt: 'befehl', art: 'gestaltenWerte', werte: gestaltWerte(o.gestalt) }, i);
  o.marker.forEach((m) => { if (Object.keys(m.stil).length) sende(rahmen, { gooseArtefakt: 'befehl', art: 'stil', selector: m.selector, werte: m.stil }, i); });
  o.texte.forEach((t) => sende(rahmen, { gooseArtefakt: 'befehl', art: 'text', selector: t.selector, text: t.neu }, i));
}
