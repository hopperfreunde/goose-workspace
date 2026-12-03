// Nichts zu vergleichen. Ein Urteil entsteht nur im Vergleich zweier Fassungen aus demselben Lauf; die jetzige
// Fassung allein ergibt keines. Trotzdem spielte der Prüfstand sie durch die ganze Architektur, wenn der Hüter keinen
// Entwurf lieferte: zwanzig Minuten und über eine Million Tokens für eine Messung, die niemand vergleichen kann, weil
// der nächste Kandidat eine eigene Laufkennung bekommt (server/pruefstand/fortsetzung.ts).
//
// Am 3. Dezember ist genau das zweimal hintereinander passiert: 18:25 und 18:50 liefen je nur die jetzige Fassung,
// beide Male alle fünf Stufen bestanden, beide Male ohne Gegner. Deshalb endet der Durchgang jetzt hier – mit einem
// Satz in der Anzeige, der sagt, warum nicht gemessen wurde. Reine Textarbeit ohne Zustand.
import * as offen from './offen.ts';

export function ohneGegner(varianten: { slug: string }[]): boolean {
  return !varianten.some((v) => v.slug !== 'ist');
}

// Der Satz für die Anzeige. Er nennt den Grund und, soweit bekannt, die Ablehnungen der Werkstatt: „kein Entwurf“ ist
// sonst nicht von „der Hüter hat es gar nicht versucht“ zu unterscheiden.
export function meldung(abgelehnt: { name: string; grund: string }[]): { gewaehlt: string; hinweis: string } {
  const warum = abgelehnt.length
    ? 'keiner der Vorschläge konnte antreten: '
      + abgelehnt.map((a) => a.name + ' (' + a.grund + ')').filter((g, i, alle) => alle.indexOf(g) === i).join(' · ')
    : 'der Hüter hat keinen Entwurf geliefert';
  return {
    gewaehlt: 'Nichts zu vergleichen: ' + warum,
    hinweis: 'Der Prüfstand misst erst wieder, wenn ein Entwurf antreten kann.',
  };
}

// Den Durchgang beenden, ohne eine Stufe zu spielen. Ein gemerkter Lauf ohne Gegner wird vergessen: er käme beim
// nächsten Leerlauf ohnehin nicht über den ersten Schritt hinaus.
export function beenden(o: {
  key: string; abgelehnt: { name: string; grund: string }[]; merker: unknown;
  stand: Record<string, unknown>; schreib: (s: Record<string, unknown>) => void;
}): void {
  if (o.merker) offen.vergiss();
  o.schreib({
    ...o.stand, laeuft: false, schritt: '', letzterLauf: new Date().toISOString(), ergebnisse: [],
    key: o.key, entwuerfe: [], ablehnungen: o.abgelehnt, ...meldung(o.abgelehnt),
  });
}
