// Der Abnahmezettel: was Chris prüfen muss, bevor ein Auftrag abgenommen ist.
// Er wird gerechnet, nicht gespeichert: die Punkte stammen aus den Schritten des Eintrags und seiner Herkunft,
// damit der Zettel nie veraltet. Der Server hängt ihn an den Eintrag, die Ansicht zeigt ihn unter «Details».
import * as register from './register.ts';

export type Zettel = {
  kopf: string;          // worum es geht, in einem Satz
  punkte: string[];      // was zu prüfen ist, in der Reihenfolge des Plans
  ort: string;           // wo das Ergebnis liegt: Zweig eines Chats oder die Vorhabenliste
  dateien: string[];     // die Textstellen, an denen der Auftrag beschrieben steht
};

const tag = (iso: string): number => {
  const t = Date.parse(iso);
  return isNaN(t) ? 0 : Math.floor((Date.now() - t) / 86400000);
};

// Nur laufende Aufträge bekommen einen Zettel; abgenommene, verworfene und noch nicht begonnene brauchen keinen.
export function zettel(e: register.Eintrag): Zettel | null {
  if (e.zustand !== 'inArbeit') return null;
  const offen = e.schritte.filter((s) => s.zustand === 'offen' || s.zustand === 'laeuft');
  const punkte = offen.length
    ? offen.slice(0, 6).map((s) => s.titel)
    : ['Der Eintrag ist als Ganzes zu prüfen: «' + e.titel + '»'];
  const dateien: string[] = [];
  for (const s of e.schritte) {
    const q = s.quelle; if (!q) continue;
    const stelle = q.datei + ' · ' + q.ueberschrift;
    if (!dateien.includes(stelle)) dateien.push(stelle);
  }
  const tage = tag(e.geaendert);
  const alter = tage <= 0 ? 'heute bewegt' : 'zuletzt vor ' + tage + (tage === 1 ? ' Tag' : ' Tagen') + ' bewegt';
  const ort = e.ausfuehrer?.art === 'chat' ? 'Zweig chat/' + e.ausfuehrer.id
    : e.ausfuehrer?.art === 'vorhaben' ? 'Vorhabenliste ' + e.ausfuehrer.id
      : e.ausfuehrer?.art === 'koordinator' ? 'beim Koordinator'
        : 'noch niemandem übergeben';
  return {
    kopf: 'Abnahme: «' + e.titel + '» (' + alter + ')',
    punkte,
    ort,
    dateien: dateien.slice(0, 6),
  };
}
