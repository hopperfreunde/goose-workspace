// Der Weg vom Board in den Chat: Eine Skizze oder ein Ausschnitt wird als Auftrag beschrieben,
// damit der Agent daraus einen sauberen Entwurf bauen kann. Die Lage in Worten hilft, ohne dass
// ein Bild nötig wäre.
import { NAMEN, kurzText, punkteVon, type Board, type BoardElement } from './artefaktBoardDaten.ts';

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

// Ein Ausschnitt: Nur was innerhalb des Rahmens liegt, geht in den Auftrag. So lässt sich gezielt
// nach einem Teil der Skizze fragen, ohne das ganze Board zu erklären.
export function alsAusschnitt(b: Board, a: Ausschnitt, frage = ''): string {
  const l = Math.round(a.x), o = Math.round(a.y), r = Math.round(a.x + a.w), u = Math.round(a.y + a.h);
  const drin = b.elemente.filter((e) => {
    const mx = e.x + e.w / 2, my = e.y + e.h / 2;
    return mx >= l && mx <= r && my >= o && my <= u;
  });
  const z: string[] = [];
  z.push('Zum Whiteboard «' + b.titel + '» gehört der Ausschnitt bei x ' + l + ', y ' + o + ', ' + Math.round(a.w) + ' × ' + Math.round(a.h) + ' px.');
  z.push('');
  if (drin.length) {
    z.push('## In diesem Ausschnitt');
    z.push('');
    for (const e of drin) {
      const lage = 'bei x ' + Math.round(e.x) + ', y ' + Math.round(e.y) + ', ' + Math.round(e.w) + ' × ' + Math.round(e.h) + ' px';
      z.push('- ' + NAMEN[e.art] + (e.text ? ' „' + kurzText(e.text, 120) + '“' : '') + ' ' + lage);
    }
    z.push('');
  } else {
    z.push('In diesem Ausschnitt steht noch nichts; er ist nur eine Stelle auf der Fläche.');
    z.push('');
  }
  if (frage.trim()) { z.push('## Frage dazu'); z.push(''); z.push(frage.trim()); z.push(''); }
  z.push('Beziehe dich nur auf diesen Ausschnitt, nicht auf den Rest des Boards.');
  z.push('Wenn eine Änderung gewünscht ist, gib das Ergebnis als Artefakt-Block mit dem Titel „' + b.titel + '“ aus.');
  return z.join('\n');
}

// Der Weg zum Foliensatz: Jeder Bereich (Rahmen) wird eine Folie; ohne Bereiche wird das Board
// als eine Folie gelesen. Was außerhalb aller Bereiche liegt, wird eigens genannt.
export function alsFolien(b: Board): string {
  const rahmen = b.elemente.filter((e) => e.art === 'rahmen')
    .slice().sort((a, c) => (a.y - c.y) || (a.x - c.x));
  const drin = (r: BoardElement, e: BoardElement) => {
    const mx = e.x + e.w / 2, my = e.y + e.h / 2;
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
  };
  const zeile = (e: BoardElement) => '- ' + NAMEN[e.art] + (e.text ? ' „' + kurzText(e.text, 120) + '“' : '')
    + ' bei x ' + Math.round(e.x) + ', y ' + Math.round(e.y);
  const z: string[] = [];
  z.push('Bitte mache aus dem Whiteboard «' + b.titel + '» eine Präsentation.');
  z.push('Schreibe sie als Artefakt-Block mit dem Titel „' + b.titel + '“ und der Angabe art="slides", damit sie hier als Foliensatz erscheint.');
  z.push('');
  z.push('## Aufbau der Folien');
  z.push('');
  z.push('Der Inhalt des Blocks ist JSON in dieser Form:');
  z.push('{ "titel": "…", "folien": [ { "titel": "…", "untertitel": "…", "punkte": ["…"], "notiz": "…", "vorlage": "inhalt" } ] }');
  z.push('Erlaubte Vorlagen: "titel" (Deckblatt), "inhalt" (Überschrift mit Stichpunkten), "zitat" (ein großer Satz), "bild" (Überschrift und Platz für ein Bild).');
  z.push('');
  if (rahmen.length) {
    z.push('## Inhalt je Bereich');
    z.push('');
    for (const r of rahmen) {
      z.push('- Bereich „' + kurzText(r.text || 'ohne Titel', 80) + '“ ergibt eine Folie:');
      const inhalt = b.elemente.filter((e) => e.art !== 'rahmen' && drin(r, e));
      for (const e of inhalt) z.push('  ' + zeile(e));
      if (!inhalt.length) z.push('  (noch leer)');
    }
    const draussen = b.elemente.filter((e) => e.art !== 'rahmen' && !rahmen.some((r) => drin(r, e)));
    if (draussen.length) {
      z.push('');
      z.push('Außerhalb der Bereiche (nach Bedarf auf Folien verteilen):');
      for (const e of draussen) z.push(zeile(e));
    }
    z.push('');
  } else {
    z.push('Das Board hat keine abgegrenzten Bereiche; teile den Inhalt selbst sinnvoll in Folien.');
    z.push('');
    for (const e of b.elemente) z.push(zeile(e));
    z.push('');
  }
  z.push('## Regeln');
  z.push('');
  z.push('- Höchstens sechs Stichpunkte je Folie, kurz genug zum Vorlesen.');
  z.push('- Die Skizze als Vorlage nehmen, aber die Texte ausformulieren.');
  z.push('- Kein weiterer Text außerhalb des Artefakt-Blocks.');
  return z.join('\n');
}
