// Das Urteil über einen Prüfstandslauf. Nicht die Punktzahl entscheidet, sondern wie oft eine Fassung eine Aufgabe
// besteht. Der Grund steht in der Nacht vom 1. auf den 2. Dezember: dieselbe Fassung hat in zwölf Läufen zwischen 33
// und 346 Punkten geschwankt, denn eine Aufgabe gelingt oder eskaliert, und dazwischen gibt es wenig. Ein Vorsprung
// von sechs Punkten war damit reines Rauschen, wurde aber als Sieg übernommen – fünfmal in einer Nacht.
// Deshalb: Ein Sieg zählt nur, wenn der Kandidat eine Aufgabe häufiger besteht und bei keiner zurückfällt.
//
// Verglichen werden Quoten, nicht Trefferzahlen. Das ist der Unterschied, der Nachmessungen auf einzelnen Stufen
// erlaubt: eine Nachmessung spielt nur «Schwer», die übrigen Stufen wurden in diesem Durchgang nicht gemessen. Eine
// Trefferzahl wäre dann nicht mehr mit der anderen Fassung vergleichbar (3 von 3 gegen 2 von 8), eine Quote schon.
import type { Ergebnis } from './lauf.ts';

// «n» je Aufgabe: in wie vielen Messungen diese Stufe überhaupt gespielt wurde. Das weicht von der Zahl der
// Durchgänge ab, sobald eine Nachmessung nur einen Teil der Stufen spielt.
export type AufgabeLage = { id: string; name: string; treffer: number; n: number; quote: number; punkte: number };
export type Lage = { n: number; treffer: number; punkte: number; je: AufgabeLage[]; instabil: number };
export type Entscheidung = { art: 'uebernehmen' | 'bleibt' | 'nachmessen'; grund: string; vorsprung: number };

const mitte = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const quote = (t: number, n: number) => (n ? t / n : 0);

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
    const treffer = teile.filter((t) => t.ok).length;
    return {
      id,
      name: teile[0]?.name || id,
      treffer,
      n: teile.length,
      quote: quote(treffer, teile.length),
      punkte: Math.round(mitte(teile.map((t) => t.punkte))),
    };
  });
  // Bestandene Aufgaben je Durchgang: die Summe der Treffer geteilt durch die Zahl der Durchgänge, nicht durch die
  // Zahl der Aufgaben – sonst hinge der Wert an der Zahl der Aufgaben. Dient der Anzeige; das Urteil rechnet mit den
  // Quoten je Aufgabe, weil nur die auch bei Nachmessungen einzelner Stufen stimmen.
  const summe = je.reduce((s, x) => s + x.treffer, 0);
  return {
    n,
    je,
    treffer: n ? summe / n : 0,
    punkte: Math.round(mitte(rs.map((r) => r.punkte))),
    instabil: je.filter((x) => x.treffer > 0 && x.treffer < x.n).length,
  };
}

const wie = (x: AufgabeLage) => x.treffer + ' von ' + x.n + ' Durchgängen';

// Der Mindestvorsprung: eine halbe Aufgabe je Durchgang, verteilt über alle Stufen. Früher war es eine ganze Aufgabe;
// die wäre bei Nachmessungen auf einer einzelnen Stufe nie zu erreichen, weil sich der Vorsprung über vier Stufen
// summiert. Der zweite Riegel wiegt das auf: es müssen mindestens drei Messungen mehr gewonnen worden sein – bei drei
// Durchgängen also jede, bei fünf Durchgängen drei von fünf.
const MINDESTENS = 0.5;
const TREFFER_MIN = 3;

// Ein Rückfall ist erst einer, wenn die Quote deutlich fällt. Ein einzelner verlorener Durchgang auf einer Stufe, die
// ohnehin in der Hälfte der Fälle scheitert, ist kein Rückfall, sondern das Rauschen, gegen das hier gemessen wird.
const RUECKFALL = 0.25;

// Das Urteil über zwei gemessene Fassungen. maxRunden begrenzt das Nachmessen: jede Runde kostet Zeit, und irgendwann
// muss entschieden werden. Bis dahin gilt: dünner Vorsprung heißt nachmessen, nicht übernehmen.
export function urteil(ist: Ergebnis[], kand: Ergebnis[], maxRunden = 5): Entscheidung {
  const A = lage(ist), B = lage(kand);
  const n = Math.min(A.n, B.n);
  if (!n) return { art: 'bleibt', grund: 'keine Messung', vorsprung: 0 };
  if (n < 2) return { art: 'nachmessen', grund: 'eine Messung allein sagt nichts', vorsprung: 0 };
  const zurueck: string[] = [], vor: string[] = [];
  let summe = 0;
  let trefferPlus = 0;
  for (const a of A.je) {
    const b = B.je.find((x) => x.id === a.id);
    if (!b || !a.n || !b.n) continue;
    const d = b.quote - a.quote;
    summe += d;
    if (d > 0) trefferPlus += b.treffer - a.treffer;
    if (d <= -RUECKFALL) zurueck.push(a.name + ' ' + wie(b) + ' statt ' + wie(a));
    // Beim Vorsprung gilt keine Schwelle: auch ein kleiner Vorteil ist ein Grund weiterzumessen. Er wird erst zur
    // Übernahme, wenn er deutlich und oft genug ist – die Schwelle dafür steht unten, nicht hier.
    if (d > 0) vor.push(a.name + ' ' + wie(b) + ' statt ' + wie(a));
  }
  const vorsprung = Math.round(summe * 100) / 100;
  // Ein Rückfall wiegt schwerer als jeder Vorsprung: eine Fassung, die eine bisher sichere Aufgabe verliert, ist
  // keine Verbesserung, auch wenn sie anderswo glänzt.
  if (zurueck.length) return { art: 'bleibt', grund: 'fällt zurück bei ' + zurueck.join(', '), vorsprung };
  if (!vor.length) {
    return { art: 'bleibt', grund: 'kein Vorsprung' + (A.instabil ? ', ' + A.instabil + ' Aufgabe(n) schwanken' : ''), vorsprung };
  }
  // Ein Vorsprung kann ein einzelner Glückstreffer sein – auch nach der letzten Runde. Geprüft wird deshalb zweifach:
  // die Quote muss deutlich besser sein (MINDESTENS) und es müssen mindestens TREFFER_MIN Messungen mehr gewonnen
  // worden sein. Ein einzelner Glückstreffer erfüllt beides nicht.
  if (vorsprung < MINDESTENS || trefferPlus < TREFFER_MIN) {
    const dünn = 'Vorsprung zu dünn nach ' + n + ' Durchgängen: ' + vor.join(', ');
    return { art: n >= maxRunden ? 'bleibt' : 'nachmessen', grund: dünn, vorsprung };
  }
  return { art: 'uebernehmen', grund: vor.join(', '), vorsprung };
}

// Kurztext für die Anzeige: «2,3 von 4 Aufgaben in 3 Durchgängen».
export function beschreibung(l: Lage): string {
  const aufgaben = l.je.length;
  const t = Math.round(l.treffer * 10) / 10;
  return String(t).replace('.', ',') + ' von ' + aufgaben + ' Aufgaben in ' + l.n + (l.n === 1 ? ' Durchgang' : ' Durchgängen');
}
