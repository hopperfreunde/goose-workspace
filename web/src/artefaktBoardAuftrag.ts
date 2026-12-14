// Der Weg vom Board in den Chat: Eine Skizze oder ein Ausschnitt wird als Auftrag beschrieben,
// damit der Agent daraus einen sauberen Entwurf bauen kann. Die Lage in Worten hilft, ohne dass
// ein Bild nötig wäre.
import { NAMEN, kurzText, punkteVon, type Board } from './artefaktBoardDaten.ts';

export type Ausschnitt = { x: number; y: number; w: number; h: number };

// Eine Skizze als Auftrag: Was wo liegt, in Worten, damit der Agent es ohne Bild nachbauen kann.
export function alsAuftrag(b: Board, zusatz = ''): string {
  const z: string[] = [];
  z.push('Bitte baue aus dieser Skizze auf dem Whiteboard «' + b.titel + '» einen sauberen Entwurf.');
  z.push('Schreibe das Ergebnis als Artefakt-Block mit dem Titel „' + b.titel + '“, damit es hier als Vorschau erscheint.');
  z.push('');
  z.push('Fläche: ' + b.breite + ' × ' + b.hoehe + ' Pixel. Oben links ist 0,0.');
  z.push('');
  if (b.elemente.length) {
    z.push('## Was auf dem Board steht');
    z.push('');
    for (const e of b.elemente) {
      const lage = 'bei x ' + Math.round(e.x) + ', y ' + Math.round(e.y) + ', ' + Math.round(e.w) + ' × ' + Math.round(e.h) + ' px';
      if (e.art === 'stift') {
        const p = punkteVon(e);
        const anfang = p[0], ende = p[p.length - 1];
        const von = anfang ? ' von (' + Math.round(anfang.x) + ',' + Math.round(anfang.y) + ')' : '';
        const bis = ende ? ' bis (' + Math.round(ende.x) + ',' + Math.round(ende.y) + ')' : '';
        z.push('- Stiftstrich mit ' + p.length + ' Punkten' + von + bis + ', Rahmen ' + lage);
      } else {
        z.push('- ' + NAMEN[e.art] + (e.text ? ' „' + kurzText(e.text, 120) + '“' : '') + ' ' + lage);
      }
    }
    z.push('');
  }
  if (zusatz.trim()) { z.push('## Dazu'); z.push(''); z.push(zusatz.trim()); z.push(''); }
  z.push('## Regeln');
  z.push('');
  z.push('- Die Anordnung der Skizze übernehmen: was links steht, steht links; was untereinander steht, bleibt untereinander.');
  z.push('- Aus den Strichen eine echte Oberfläche machen: echte Abstände, lesbare Schrift, stimmige Farben statt der Skizzenfarben.');
  z.push('- Erfundene Beispieldaten dürfen ergänzt werden, wo die Skizze nur Stichworte nennt.');
  z.push('- Die Skizze selbst nicht mitbauen; sie ist die Vorlage, nicht das Ergebnis.');
  return z.join('\n');
}

// Der Zusatz für «Skizze aufräumen»: Der Agent soll die Striche deuten, nicht abzeichnen.
export const AUFRAEUMEN = 'Die Freihandstriche sind eine grobe Skizze. Erkenne, was gemeint ist – Kästen als Bereiche, Pfeile als Richtungen, Gekritzeltes als Beschriftung – und setze es als saubere Oberfläche um.';
