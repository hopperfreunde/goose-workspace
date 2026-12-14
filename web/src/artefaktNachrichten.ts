// Was aus den Vorschaurahmen hereinkommt: angeklickte Elemente, Laufzeitfehler, angefasste Elemente, geänderte Texte.
// Hier gebündelt, damit das Panel selbst lesbar bleibt. Gibt die Abmeldefunktion für den Effekt zurück.
import type { Marker } from './artefaktLeinwand.ts';
import { ausMeldung, type GestaltAenderung } from './artefaktGestaltWerte.ts';
import { LEERE_MASSE } from './artefaktStilWerte.ts';
import type { RahmenRef } from './artefaktRahmen.ts';
import type { Fehler } from './ArtefaktFehler';

export type Anschluss = {
  rahmen: RahmenRef;
  aktuell: () => number;
  aufIndex: (i: number) => void;
  aufFehler: (f: Fehler) => void;
  setMarker: (f: (alt: Marker[]) => Marker[]) => void;
  nadeln: (liste: Marker[]) => void;
  sende: (msg: unknown, i: number) => void;
  setMarkierModus: (an: boolean) => void;
  merke: (g: GestaltAenderung) => void;
  text: (selector: string, alt: string, neu: string) => void;
};

export function verbindeRahmen(o: Anschluss): () => void {
  const h = (e: MessageEvent) => {
    const d = (e as any).data;
    if (!d || !d.gooseArtefakt) return;
    const i = o.rahmen.current.findIndex((r) => r && r.contentWindow === e.source);
    if (i < 0) return;
    if (d.gooseArtefakt === 'fehler') {
      o.aufFehler({ art: String(d.art || 'Fehler'), text: String(d.text || '').slice(0, 1200) });
      return;
    }
    if (d.gooseArtefakt === 'ziel') {
      if (o.aktuell() !== i) o.aufIndex(i);
      o.setMarker((alt) => {
        const m: Marker = { nr: alt.length + 1, selector: String(d.selector || ''), tag: String(d.tag || ''), text: String(d.text || ''), notiz: '', masse: d.masse || LEERE_MASSE, stil: {} };
        const liste = [...alt, m];
        setTimeout(() => o.nadeln(liste), 0);
        return liste;
      });
      o.setMarkierModus(false);
      o.sende({ gooseArtefakt: 'befehl', art: 'markieren', an: false }, i);
      return;
    }
    if (d.gooseArtefakt === 'aenderung') {
      if (d.art === 'lage') o.merke(ausMeldung(d));
      else if (d.art === 'text') o.text(String(d.selector || ''), String(d.altText || ''), String(d.neuText || d.text || ''));
    }
  };
  window.addEventListener('message', h);
  return () => window.removeEventListener('message', h);
}
