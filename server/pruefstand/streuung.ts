// Das Urteil über einen Prüfstandslauf. Nicht die Punktzahl entscheidet, sondern wie oft eine Fassung eine Aufgabe
// besteht. Der Grund steht in der Nacht vom 1. auf den 2. Dezember: dieselbe Fassung hat in zwölf Läufen zwischen 33
// und 346 Punkten geschwankt, denn eine Aufgabe gelingt oder eskaliert, und dazwischen gibt es wenig. Ein Vorsprung
// von sechs Punkten war damit reines Rauschen, wurde aber als Sieg übernommen – fünfmal in einer Nacht.
//
// Die zweite Lehre kam aus den Messdaten selbst: «Schwer» besteht die jetzige Fassung in 38 Prozent der Läufe,
// «Prüfer» in 58, «Sehr schwer» in 50. Bei solchen Grundquoten ist ein Vergleich von Quoten über verschiedene
// Zeiträume wertlos – drei zufällige Treffer auf einer Münzwurf-Aufgabe sehen wie ein Vorsprung von 62 Punkten aus.
// Deshalb wird jetzt gepaart: nur Durchgänge, in denen beide Fassungen dieselben Stufen gespielt haben, werden
// verglichen, und der Vorsprung muss gegen den Zufall bestehen (exakter Vorzeichentest). Ein Vergleich, den der
// Kandidat verliert, zählt gegen ihn – damit ist auch die Reihenfolge der Messungen egal.
import type { Ergebnis } from './lauf.ts';

// «n» je Aufgabe: in wie vielen Messungen diese Stufe überhaupt gespielt wurde. Das weicht von der Zahl der
// Durchgänge ab, sobald eine Nachmessung nur einen Teil der Stufen spielt.
export type AufgabeLage = { id: string; name: string; treffer: number; n: number; quote: number; punkte: number };
export type Lage = { n: number; treffer: number; punkte: number; je: AufgabeLage[]; instabil: number };
// «satt» heißt: Beide Fassungen bestehen in allen Durchgängen jede Stufe. Dann kann kein weiterer Durchgang einen
// Unterschied zeigen, und die Anzeige soll das sagen dürfen, statt «nachmessen» zu versprechen.
// «rueckfall» heißt: der Kandidat verliert bei mindestens einer Aufgabe netto. Das ist der einzige Grund, der eine
// Übernahme auch dann verhindert, wenn sie billiger wäre.
export type Entscheidung = { art: 'uebernehmen' | 'bleibt' | 'nachmessen'; grund: string; vorsprung: number; satt?: boolean; rueckfall?: boolean };

// Ein Vergleich: dieselbe Aufgabe in demselben Durchgang, einmal von der jetzigen Fassung, einmal vom Kandidaten.
export type Vergleich = { id: string; name: string; ist: boolean; kand: boolean };
// Wie eine Aufgabe im gepaarten Vergleich steht.
type Bilanz = { name: string; vergleiche: number; istBestanden: number; kandBestanden: number; gewinne: number; verluste: number };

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
  // gepaarten Vergleichen, weil nur die einen Schluss auf den Unterschied erlauben.
  const summe = je.reduce((s, x) => s + x.treffer, 0);
  return {
    n,
    je,
    treffer: n ? summe / n : 0,
    punkte: Math.round(mitte(rs.map((r) => r.punkte))),
    instabil: je.filter((x) => x.treffer > 0 && x.treffer < x.n).length,
  };
}

const gleicheStufen = (a: Ergebnis, b: Ergebnis) => {
  const ids = (r: Ergebnis) => (r.aufgaben || []).map((t) => t.id).sort().join(',');
  return ids(a) === ids(b);
};

const rücke = (a: Ergebnis, b: Ergebnis, out: Vergleich[]) => {
  for (const x of a.aufgaben || []) {
    const y = (b.aufgaben || []).find((t) => t.id === x.id);
    if (y) out.push({ id: x.id, name: x.name, ist: x.ok, kand: y.ok });
  }
};

// Die gepaarten Vergleiche. Maßgeblich ist der gemeinsame Lauf: nur dort herrschten für beide Fassungen dieselben
// Bedingungen (gleiches Modell, gleiche Maschine, gleiche Stimmung). Ältere Zeilen ohne Laufkennung werden nach
// Stellung und gleichem Stufensatz gepaart; passen sie nicht zusammen, bleiben sie draußen – lieber weniger
// Vergleiche als ein Vergleich, der zwei verschiedene Zeiträume gegeneinander stellt.
export function paare(ist: Ergebnis[], kand: Ergebnis[]): Vergleich[] {
  const out: Vergleich[] = [];
  const mitLauf = (rs: Ergebnis[]) => rs.length > 0 && rs.every((r) => typeof r.lauf === 'string' && r.lauf);
  if (mitLauf(ist) && mitLauf(kand)) {
    // Innerhalb eines Laufs gibt es mehrere Runden (Nachmessungen). Sie werden in der Reihenfolge gepaart, in der sie
    // entstanden sind: die vierte Messung des Kandidaten gegen die vierte der jetzigen Fassung, nicht gegen die erste.
    const frei = [...ist];
    for (const b of kand) {
      const i = frei.findIndex((a) => a.lauf === b.lauf);
      if (i < 0) continue;
      rücke(frei[i], b, out);
      frei.splice(i, 1);
    }
    return out;
  }
  const frei = [...ist];
  for (const b of kand) {
    const i = frei.findIndex((a) => gleicheStufen(a, b));
    if (i < 0) continue;
    rücke(frei[i], b, out);
    frei.splice(i, 1);
  }
  return out;
}

// Der exakte einseitige Vorzeichentest: wie wahrscheinlich ist es, bei n Vergleichen, die der Zufall mit gleicher
// Wahrscheinlichkeit in beide Richtungen ausgehen lässt, mindestens «siege» Siege zu sehen? Ohne diese Rechnung
// hätte ein Kandidat mit drei Glückstreffern Anspruch auf Übernahme, obwohl die Münze das in jedem achten Fall tun
// würde – bei einem Dutzend Entwürfen je Nacht also fast jede Nacht.
function binom(n: number, k: number): number { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }
export function zufallsWahrscheinlichkeit(siege: number, niederlagen: number): number {
  const n = siege + niederlagen;
  if (!n) return 1;
  let p = 0;
  for (let k = Math.max(0, siege); k <= n; k++) p += binom(n, k);
  return p / Math.pow(2, n);
}

// Irrtumswahrscheinlichkeit: derselbe Maßstab wie bei der Rücknahme durch den Hüter (server/hueter.ts). Ein Vorsprung
// gilt erst, wenn ihn der Zufall in höchstens jedem zehnten Fall erklärt.
const IRRTUM = 0.1;
// So viele Siege muss ein Vorsprung mindestens haben. Vier, weil bei drei Siegen die Münze allein in jedem achten
// Fall gewinnt – das liegt über dem Maßstab. Vier Siege aus vier Vergleichen ergeben 6,25 Prozent.
const TREFFER_MIN = 4;
// Ab wann eine gesättigte Leiter als gesättigt gilt. Drei Durchgänge, weil das dieselbe Zahl ist, mit der auch der
// Hüter eine Änderung bewertet: weniger wäre ein einzelner guter Tag. Am 3. Dezember verlangte der Prüfstand acht
// Durchgänge, obwohl in jedem alle fünf Stufen bestanden wurden – zwei Stunden und achtzehn Millionen Tokens für ein
// Ergebnis, das nach dem ersten Durchgang feststand. Eine zu leichte Leiter ist keine Messung, sondern eine Pause.
const GESAETTIGT_AB = 3;
// Der Vorsprung für die Anzeige: Summe der Quotendifferenzen. Er entscheidet nicht mehr, sondern ordnet nur mehrere
// Kandidaten, wenn ohnehin einer übernommen wird.

// Das Urteil über zwei gemessene Fassungen. maxRunden begrenzt das Nachmessen: jede Runde kostet Zeit, und irgendwann
// muss entschieden werden. Bis dahin gilt: dünner Vorsprung heißt nachmessen, nicht übernehmen.
export function urteil(ist: Ergebnis[], kand: Ergebnis[], maxRunden = 5): Entscheidung {
  const A = lage(ist), B = lage(kand);
  const n = Math.min(A.n, B.n);
  if (!n) return { art: 'bleibt', grund: 'keine Messung', vorsprung: 0 };
  if (n < 2) return { art: 'nachmessen', grund: 'eine Messung allein sagt nichts', vorsprung: 0 };
  const ps = paare(ist, kand);
  if (!ps.length) return { art: 'nachmessen', grund: 'kein gemeinsamer Durchgang', vorsprung: 0 };
  const bilanz = new Map<string, Bilanz>();
  for (const p of ps) {
    const b = bilanz.get(p.id) || { name: p.name, vergleiche: 0, istBestanden: 0, kandBestanden: 0, gewinne: 0, verluste: 0 };
    b.vergleiche++;
    if (p.ist) b.istBestanden++;
    if (p.kand) b.kandBestanden++;
    if (p.kand && !p.ist) b.gewinne++;
    if (p.ist && !p.kand) b.verluste++;
    bilanz.set(p.id, b);
  }
  const siege = [...bilanz.values()].reduce((s, b) => s + b.gewinne, 0);
  const niederlagen = [...bilanz.values()].reduce((s, b) => s + b.verluste, 0);
  const vorsprung = Math.round(A.je.reduce((s, a) => {
    const b = B.je.find((x) => x.id === a.id);
    return s + (b ? b.quote - a.quote : 0);
  }, 0) * 100) / 100;
  // Ein Rückfall wiegt schwerer als jeder Vorsprung: eine Fassung, die eine Aufgabe netto verliert, ist keine
  // Verbesserung, auch wenn sie anderswo glänzt. Netto heißt: mehr verlorene als gewonnene Vergleiche bei dieser
  // Aufgabe – ein einzelner Aussetzer auf einer Münzwurf-Aufgabe kippt die Sache damit nicht.
  const zurueck = [...bilanz.values()].filter((b) => b.verluste > b.gewinne)
    .map((b) => b.name + ' ' + b.kandBestanden + ' von ' + b.vergleiche + ' statt ' + b.istBestanden);
  if (zurueck.length) return { art: 'bleibt', grund: 'fällt zurück bei ' + zurueck.join(', '), vorsprung, rueckfall: true };
  const vor = [...bilanz.values()].filter((b) => b.gewinne > 0)
    .map((b) => b.name + ' ' + b.kandBestanden + ' von ' + b.vergleiche + ' statt ' + b.istBestanden);
  // Eine gesättigte Leiter: besteht jede Fassung in jedem gepaarten Durchgang jede Stufe, kann kein weiterer
  // Durchgang einen Unterschied zeigen. Dann wird gesagt, was Sache ist, statt bis zur achten Runde weiterzumessen.
  // Der Entwurf ist damit nicht verworfen – nur diese Aufgabe kann ihn nicht beurteilen.
  if (!siege && !niederlagen && n >= GESAETTIGT_AB && ps.every((x) => x.ist && x.kand)) {
    return {
      art: 'bleibt', vorsprung: 0, satt: true,
      grund: 'beide bestehen alle ' + bilanz.size + ' Stufen in ' + n + ' Durchgängen – diese Leiter trennt nicht mehr, sie braucht eine härtere Stufe',
    };
  }
  if (!siege) {
    return { art: 'bleibt', grund: 'kein Vorsprung' + (A.instabil ? ', ' + A.instabil + ' Aufgabe(n) schwanken' : ''), vorsprung };
  }
  // Belegt ist der Vorsprung erst, wenn ihn der Zufall nicht mehr erklärt. Sonst wird weiter gemessen – bis zur
  // letzten Runde, danach bleibt es beim Alten.
  const p = zufallsWahrscheinlichkeit(siege, niederlagen);
  const belegt = siege >= TREFFER_MIN && p <= IRRTUM;
  if (belegt) {
    return { art: 'uebernehmen', grund: vor.join(', ') + ' (' + siege + ' Siege, ' + niederlagen + ' Niederlagen, Zufall ' + Math.round(p * 1000) / 10 + ' Prozent)', vorsprung };
  }
  const stand = vor.join(', ') + ' – aber nur ' + siege + ' Siege gegen ' + niederlagen + ' Niederlagen, in ' + ps.length + ' Vergleichen';
  if (n >= maxRunden) return { art: 'bleibt', grund: 'Vorsprung zu dünn nach ' + n + ' Durchgängen: ' + stand, vorsprung };
  return { art: 'nachmessen', grund: 'Vorsprung noch nicht belegt: ' + stand, vorsprung };
}


// Die zweite Achse: gleiche Trefferlage, aber messbar weniger Aufwand. Sie tritt erst in Kraft, wenn die Trefferquote
// nichts mehr hergibt – das ist der Deckeneffekt: bestehen beide Fassungen in jedem Durchgang jede Stufe, kann kein
// weiterer Durchgang einen Unterschied zeigen, und die Auswahl stünde still. Gemessen wird dann, was der Lauf gekostet
// hat: Tokens, Zeit und die Zahl der Versuche (Nachbesserungsschleifen). Ein Kandidat, der genauso oft besteht und
// dabei deutlich weniger verbraucht, ist im Alltag besser – dieselbe Arbeit für weniger Geld.
//
// Gepaart wird streng über die Laufkennung. Zwei Messungen aus verschiedenen Läufen dürfen hier nicht verglichen
// werden: der Verbrauch hängt an Modell, Maschine und Tagesform, nicht nur am Rezept.
// «zeilen» ist der Umfang der Umsetzung (geänderte Codezeilen). Er ist das einzige Aufwandsmaß ohne Rauschen: Tokens
// und Zeit schwanken in der Nacht vom 3. auf den 4. Dezember um rund zehn Prozent, die Zahl der geänderten Zeilen
// nicht. Deshalb kann er allein eine Übernahme tragen, während Tokens und Zeit dafür eines klaren Vorsprungs bedürfen.
export type Sparbefund = { sparsam: boolean; grund: string; faktor?: number; versuche?: number; zeilen?: number };

const mittelwert = (xs: number[]) => (xs.length ? xs.reduce((s2, x) => s2 + x, 0) / xs.length : 0);
const zahl = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');

// Die Zeilen desselben Laufs, einmal jetzige Fassung, einmal Kandidat.
export function zeilenPaare(ist: Ergebnis[], kand: Ergebnis[]): { a: Ergebnis; b: Ergebnis }[] {
  const out: { a: Ergebnis; b: Ergebnis }[] = [];
  const frei = [...ist];
  for (const b of kand) {
    if (!b.lauf) continue;
    const i = frei.findIndex((a) => a.lauf === b.lauf);
    if (i < 0) continue;
    out.push({ a: frei[i], b });
    frei.splice(i, 1);
  }
  return out;
}

// «Deutlich» heißt mindestens ein Fünftel weniger – ein paar Prozent sind Messtoleranz. Dieselbe Grenze wie beim
// Aufwands-Veto (server/pruefstand/aufwand.ts), nur in der anderen Richtung.
export const SPARSAM = 0.8;

export function sparsamer(ist: Ergebnis[], kand: Ergebnis[], grenze = SPARSAM): Sparbefund {
  const ps = zeilenPaare(ist, kand);
  if (ps.length < 2) return { sparsam: false, grund: 'weniger als zwei gemeinsame Läufe – Aufwand ist nicht vergleichbar' };
  const verhaeltnis = (f: (r: Ergebnis) => number) => {
    const xs = ps.map((p) => f(p.a)).filter((x) => x > 0);
    const ys = ps.map((p) => f(p.b)).filter((x) => x > 0);
    return xs.length === ps.length && ys.length === ps.length ? mittelwert(ys) / mittelwert(xs) : null;
  };
  const tokF = verhaeltnis((r) => Number(r.tokens) || 0);
  const zeitF = verhaeltnis((r) => Number(r.dauer) || 0);
  const versF = verhaeltnis((r) => Number(r.versuche) || 0);
  // Ein Umfang von null Zeilen gibt es nicht: jede Lösung ändert mindestens eine Zeile. Der Schutz davor, dass eine
  // fehlende Zahl als «nichts geändert» durchgeht, steht deshalb hier und nicht in der Rechnung.
  const linF = verhaeltnis((r) => Math.max(1, Number(r.umfang) || 0));
  const preise = [tokF, zeitF].filter((x): x is number => x != null && Number.isFinite(x));
  if (!preise.length && (versF == null || !Number.isFinite(versF)) && (linF == null || !Number.isFinite(linF))) {
    return { sparsam: false, grund: 'kein Aufwandsmaß in beiden Läufen – nichts zu vergleichen' };
  }
  const faktor = preise.length ? preise.reduce((s2, x) => s2 + x, 0) / preise.length : null;
  // Mehr Nachbesserungsschleifen sind kein Fortschritt, auch wenn am Ende weniger Tokens auf dem Zettel stehen: der
  // Umsetzer hat öfter danebengegriffen. Ein Zehntel Spielraum bleibt, weil ein einzelner zusätzlicher Versuch bei
  // sechs Stufen schon im Rauschen liegt. Diese Sperre lässt sich nicht mit Tokens aufwiegen.
  if (versF != null && versF > 1.1) {
    return { sparsam: false, ...(faktor != null ? { faktor } : {}), versuche: versF, grund: 'braucht das ' + zahl(versF) + '-Fache an Versuchen' };
  }
  // Der belastbarste Weg: deutlich weniger Code für dieselbe Arbeit. Er braucht keine acht Durchgänge, weil die Zahl
  // der geänderten Zeilen nicht schwankt – zwei Messungen sagen hier schon dasselbe wie zwanzig.
  if (linF != null && Number.isFinite(linF) && linF <= grenze) {
    return {
      sparsam: true, zeilen: linF, ...(faktor != null ? { faktor } : {}), ...(versF != null ? { versuche: versF } : {}),
      grund: 'ändert nur das ' + zahl(linF) + '-Fache an Codezeilen für dieselbe Arbeit, in ' + ps.length + ' gemeinsamen Läufen',
    };
  }
  // Zwei Wege zum selben Ziel: deutlich billiger bei gleicher Trefferlage, oder derselbe Preis mit deutlich weniger
  // Nachbesserungen. Der zweite ist der erste Anlauf: dieselbe Arbeit, ohne dass der Umsetzer zweimal nachlegt.
  if (faktor != null && faktor <= grenze) {
    return {
      sparsam: true, faktor, versuche: versF ?? undefined,
      grund: 'verbraucht nur das ' + zahl(faktor) + '-Fache an Tokens und Zeit in ' + ps.length + ' gemeinsamen Läufen'
        + (versF != null ? ', bei ' + zahl(versF) + '-Fachem an Versuchen' : ''),
    };
  }
  if (versF != null && versF <= grenze && (faktor == null || faktor <= 1)) {
    return {
      sparsam: true, ...(faktor != null ? { faktor } : {}), versuche: versF,
      grund: 'braucht bei gleichem Preis nur das ' + zahl(versF) + '-Fache an Versuchen in ' + ps.length + ' gemeinsamen Läufen – öfter im ersten Anlauf',
    };
  }
  return { sparsam: false, ...(faktor != null ? { faktor } : {}), versuche: versF ?? undefined, grund: 'kostet das ' + zahl(faktor ?? 1) + '-Fache' };
}

// Kurztext für die Anzeige: «2,3 von 4 Aufgaben in 3 Durchgängen».
export function beschreibung(l: Lage): string {
  const aufgaben = l.je.length;
  const t = Math.round(l.treffer * 10) / 10;
  return String(t).replace('.', ',') + ' von ' + aufgaben + ' Aufgaben in ' + l.n + (l.n === 1 ? ' Durchgang' : ' Durchgängen');
}
