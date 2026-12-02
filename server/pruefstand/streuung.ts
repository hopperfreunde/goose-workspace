// Das Urteil über einen Prüfstandslauf. Nicht die Punktzahl entscheidet, sondern wie oft eine Fassung eine Aufgabe
// besteht. Der Grund steht in der Nacht vom 1. auf den 2. Dezember: dieselbe Fassung hat in zwölf Läufen zwischen 33
// und 346 Punkten geschwankt, denn eine Aufgabe gelingt oder eskaliert, und dazwischen gibt es wenig. Ein Vorsprung
// von sechs Punkten war damit reines Rauschen, wurde aber als Sieg übernommen – fünfmal in einer Nacht.
// Deshalb: Ein Sieg zählt nur, wenn der Kandidat eine Aufgabe häufiger besteht und bei keiner zurückfällt. Ist der
// Vorsprung dünn, wird weiter gemessen statt übernommen.
import type { Ergebnis } from './lauf.ts';

export type AufgabeLage = { id: string; name: string; treffer: number; punkte: number };
export type Lage = { n: number; treffer: number; punkte: number; je: AufgabeLage[]; instabil: number };
export type Entscheidung = { art: 'uebernehmen' | 'bleibt' | 'nachmessen'; grund: string; vorsprung: number };

const mitte = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

// Wie eine Fassung über ihre Durchgänge dasteht: je Aufgabe, in wie vielen Durchgängen sie bestand, und wie viele
// Aufgaben je Durchgang im Mittel bestanden wurden. «instabil» zählt die Aufgaben, die mal gelingen und mal nicht –
// genau dort steckt der Zufall, den mehr Durchgänge auflösen.
export function lage(rs: Ergebnis[]): Lage {
  const n = rs.length;
  // Die Reihenfolge kommt aus der längsten Messung, ergänzt um alles, was sonst noch gemessen wurde. Würde nur die
  // erste Messung zählen, nähme ein vorab abgebrochener Lauf die übrigen Aufgaben aus dem Vergleich, und das Urteil
  // stützte sich allein auf die leichteste Stufe.
  const lang = rs.reduce((b, r) => ((r.aufgaben || []).length > (b.aufgaben || []).length ? r : b), rs[0]);
  const ids = [...new Set([...(lang?.aufgaben || []).map((a) => a.id), ...rs.flatMap((r) => (r.aufgaben || []).map((a) => a.id))])];
  const je: AufgabeLage[] = ids.map((id) => {
    const teile = rs.map((r) => (r.aufgaben || []).find((a) => a.id === id)).filter(Boolean) as NonNullable<Ergebnis['aufgaben']>;
    return {
      id,
      name: teile[0]?.name || id,
      treffer: teile.filter((t) => t.ok).length,
      punkte: Math.round(mitte(teile.map((t) => t.punkte))),
    };
  });
  // Bestandene Aufgaben je Durchgang: die Summe der Treffer geteilt durch die Zahl der Durchgänge, nicht durch die
  // Zahl der Aufgaben – sonst hinge der Wert an der Zahl der Aufgaben.
  const summe = je.reduce((s, x) => s + x.treffer, 0);
  return {
    n,
    je,
    treffer: n ? summe / n : 0,
    punkte: Math.round(mitte(rs.map((r) => r.punkte))),
    instabil: je.filter((x) => x.treffer > 0 && x.treffer < n).length,
  };
}

const wie = (x: AufgabeLage, n: number) => x.treffer + ' von ' + n + ' Durchgängen';

// Der Mindestvorsprung: eine ganze Aufgabe je Durchgang. Ein halber Treffer entsteht auch, wenn eine schwankende
// Aufgabe einmal glucksbedingt gelingt – dafür wird eine Fassung nicht übernommen.
const MINDESTENS = 1;

// Das Urteil über zwei gemessene Fassungen. maxRunden begrenzt das Nachmessen: jede Runde kostet Zeit, und irgendwann
// muss entschieden werden. Bis dahin gilt: dünner Vorsprung heißt nachmessen, nicht übernehmen.
export function urteil(ist: Ergebnis[], kand: Ergebnis[], maxRunden = 5): Entscheidung {
  const A = lage(ist), B = lage(kand);
  const n = Math.min(A.n, B.n);
  if (!n) return { art: 'bleibt', grund: 'keine Messung', vorsprung: 0 };
  if (n < 2) return { art: 'nachmessen', grund: 'eine Messung allein sagt nichts', vorsprung: 0 };
  const zurueck: string[] = [], vor: string[] = [];
  let summe = 0;
  for (const a of A.je) {
    const b = B.je.find((x) => x.id === a.id);
    if (!b) continue;
    summe += b.treffer - a.treffer;
    if (b.treffer < a.treffer) zurueck.push(a.name + ' ' + wie(b, n) + ' statt ' + wie(a, n));
    if (b.treffer > a.treffer) vor.push(a.name + ' ' + wie(b, n) + ' statt ' + wie(a, n));
  }
  const vorsprung = summe / n;
  // Ein Rückfall wiegt schwerer als jeder Vorsprung: eine Fassung, die eine bisher sichere Aufgabe verliert, ist
  // keine Verbesserung, auch wenn sie anderswo glänzt.
  if (zurueck.length) return { art: 'bleibt', grund: 'fällt zurück bei ' + zurueck.join(', '), vorsprung };
  if (!vor.length) {
    return { art: 'bleibt', grund: 'kein Vorsprung' + (A.instabil ? ', ' + A.instabil + ' Aufgabe(n) schwanken' : ''), vorsprung };
  }
  // Ein Vorsprung unter einer ganzen Aufgabe je Durchgang kann ein einzelner Glückstreffer sein – auch nach der
  // letzten Runde. Dann bleibt es beim Alten: lieber kein Fortschritt als ein Fortschritt, der nur im Prüfstand gilt.
  if (vorsprung < MINDESTENS) {
    return { art: n >= maxRunden ? 'bleibt' : 'nachmessen', grund: 'Vorsprung zu dünn nach ' + n + ' Durchgängen: ' + vor.join(', '), vorsprung };
  }
  return { art: 'uebernehmen', grund: vor.join(', '), vorsprung };
}

// Kurztext für die Anzeige: «2,3 von 4 Aufgaben in 3 Durchgängen».
export function beschreibung(l: Lage): string {
  const aufgaben = l.je.length;
  const t = Math.round(l.treffer * 10) / 10;
  return String(t).replace('.', ',') + ' von ' + aufgaben + ' Aufgaben in ' + l.n + (l.n === 1 ? ' Durchgang' : ' Durchgängen');
}
