// Die Sammlung auf der Leinwand: angetippte Stellen, Notizen, geänderte Eigenschaften, neue Texte,
// verschobene Elemente und gewählte Bausteine. Sie liegt nur im Speicher des Reiters; nach draußen
// geht sie erst als Auftrag an den Chat. Darum ändert hier nichts den Quelltext.
import type { Dispatch, SetStateAction } from 'react';
import type { Baustein, Marker, Stil, TextAenderung } from './artefaktLeinwand';
import type { GestaltAenderung } from './artefaktGestaltWerte';
import { istAusgang, type StilFeld } from './artefaktStilWerte';

type Lager = {
  marker: Marker[];
  setMarker: (m: Marker[]) => void;
  texte: TextAenderung[];
  setTexte: (t: TextAenderung[]) => void;
  setMarkierModus: (b: boolean) => void;
  setGestalten: (b: boolean) => void;
  setGestalt: Dispatch<SetStateAction<GestaltAenderung[]>>;
  /** Nadeln in die Rahmen nachziehen; ohne sie ginge die Sammlung beim Neuladen verloren. */
  nadeln: (l: Marker[]) => void;
  /** Befehl an den gerade gewählten Rahmen. */
  sende: (msg: any) => void;
  /** Befehl an alle nebeneinander gezeigten Rahmen. */
  anAlle: (msg: any) => void;
};

export function useSammlung(l: Lager) {
  const { marker, texte } = l;

  const markerSetzen = (liste: Marker[]) => { l.setMarker(liste); l.nadeln(liste); };
  const notiz = (n: number, text: string) => markerSetzen(marker.map((m) => (m.nr === n ? { ...m, notiz: text } : m)));
  const weg = (n: number) => markerSetzen(marker.filter((m) => m.nr !== n).map((m, i) => ({ ...m, nr: i + 1 })));

  // Eine Eigenschaft setzen: in der Vorschau sofort sichtbar, in der Liste nur, solange sie vom Ausgang abweicht.
  const stil = (n: number, werte: Stil) => {
    const m = marker.find((x) => x.nr === n); if (!m) return;
    const stil2: Stil = { ...m.stil, ...werte };
    (Object.keys(werte) as StilFeld[]).forEach((k) => { if (istAusgang(k, werte[k], m.masse)) delete stil2[k]; });
    markerSetzen(marker.map((x) => (x.nr === n ? { ...x, stil: stil2 } : x)));
    l.sende({ gooseArtefakt: 'befehl', art: 'stil', selector: m.selector, werte });
  };
  // Eine einzelne Eigenschaft zurücknehmen: Der Rahmen bekommt den Ausgangswert, die Liste einen Eintrag weniger.
  const stilZurueck = (n: number, feld: StilFeld) => {
    const m = marker.find((x) => x.nr === n); if (!m) return;
    const stil2: Stil = { ...m.stil }; delete stil2[feld];
    markerSetzen(marker.map((x) => (x.nr === n ? { ...x, stil: stil2 } : x)));
    l.sende({ gooseArtefakt: 'befehl', art: 'stil', selector: m.selector, werte: { [feld]: (m.masse as any)[feld] } });
  };

  const textAendern = (selector: string, alt: string, neu: string) => {
    const ohne = texte.filter((t) => t.selector !== selector);
    l.setTexte(neu === alt ? ohne : [...ohne, { selector, alt, neu }]);
    l.sende({ gooseArtefakt: 'befehl', art: 'text', selector, text: neu });
  };

  const zurueck = () => {
    l.anAlle({ gooseArtefakt: 'befehl', art: 'zurueck' });
    l.anAlle({ gooseArtefakt: 'befehl', art: 'gestaltenZurueck' });
    l.setMarker(marker.map((m) => ({ ...m, stil: {} }))); l.setTexte([]); l.setMarkierModus(false); l.setGestalt([]);
  };
  // Eine einzelne Lage zurücknehmen: Die Vorschau springt an ihren Platz, die Liste verliert den Eintrag.
  const gestaltWeg = (selector: string) => {
    l.setGestalt((li) => li.filter((x) => x.selector !== selector));
    l.sende({ gooseArtefakt: 'befehl', art: 'gestaltZurueckEin', selector });
  };

  const markieren = (an: boolean) => { l.setMarkierModus(an); if (an) l.setGestalten(false); l.sende({ gooseArtefakt: 'befehl', art: 'markieren', an }); };
  // Gestalten: Die Fläche im Rahmen nimmt die Maus an und meldet Verschiebungen und Größen zurück.
  const gestaltenAn = (an: boolean) => { l.setGestalten(an); if (an) l.setMarkierModus(false); l.anAlle({ gooseArtefakt: 'befehl', art: 'gestalten', an }); };

  return { markerSetzen, notiz, weg, stil, stilZurueck, textAendern, zurueck, gestaltWeg, markieren, gestaltenAn };
}
