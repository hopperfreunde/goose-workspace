// Nebenläufigkeit: wie viele Pakete gleichzeitig umgesetzt werden, ist keine Glaubensfrage, sondern messbar.
// Der Ablauf notiert nach jeder Startgruppe eine Zeile: wie viele Pakete zusammen liefen, wie lange die Gruppe an
// der Uhr brauchte, wie viel Arbeitszeit die Pakete einzeln gehabt hätten und wie viele durchkamen. Aus diesen
// Zeilen liest dieses Modul, bei welcher Zahl ein Paket am wenigsten Zeit kostet, ohne dass weniger durchkommen.
// Reine Datei- und Rechenarbeit, keine Modellaufrufe: was hier steht, ist nachzählbar und nicht geschätzt.
import fs from 'node:fs';
import path from 'node:path';
import * as werkstatt from './werkstatt.ts';

// Eine Startgruppe: die Pakete, die ein «next» zusammen freigegeben hat. «parallel» ist die Zahl, die wirklich
// gleichzeitig lief, nicht die Einstellung – bei fünf erlaubten und nur zwei bereiten Paketen ist das Ergebnis
// eine Aussage über zwei, nicht über fünf.
export type Messung = {
  at: string; projekt: string; parallel: number; pakete: number;
  wandS: number; summeS: number; erledigt: number; konflikte: number;
};

export type Lage = {
  parallel: number; gruppen: number; pakete: number; erledigt: number; konflikte: number;
  quote: number; wandSJePaket: number; sekundenJeErledigt: number; beschleunigung: number;
};

const datei = () => path.join(werkstatt.daten(), 'parallel.jsonl');

// Eine Messung anhängen. Fehler dürfen den Lauf nie anhalten: was nicht gemessen wurde, fehlt eben.
export function messen(m: Omit<Messung, 'at'>) {
  try {
    fs.mkdirSync(werkstatt.daten(), { recursive: true });
    const zeile: Messung = { at: new Date().toISOString(), ...m };
    fs.appendFileSync(datei(), JSON.stringify(zeile) + '\n', 'utf8');
  } catch { /* Messung verloren, Lauf läuft weiter */ }
}

export function lies(): Messung[] {
  let roh = ''; try { roh = fs.readFileSync(datei(), 'utf8'); } catch { return []; }
  const out: Messung[] = [];
  for (const l of roh.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try {
      const e = JSON.parse(l);
      // Nur vollständige, plausible Zeilen zählen. Eine Gruppe ohne Uhrzeit oder ohne Pakete wäre kein Messwert,
      // sondern ein Rechenfehler, und würde die Auswertung in eine falsche Richtung ziehen.
      if (!e || !Number.isFinite(Number(e.parallel)) || !Number.isFinite(Number(e.wandS))) continue;
      if (Number(e.pakete) <= 0 || Number(e.wandS) <= 0) continue;
      out.push(e as Messung);
    } catch { /* kaputte Zeile auslassen */ }
  }
  return out;
}

const mittel = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const runde = (x: number, n = 2) => Number(x.toFixed(n));

// Auswertung je Nebenläufigkeit. «beschleunigung» ist der Vergleich zur Einzelarbeit: wie viel schneller ein Paket
// fertig war, als hätten die Pakete hintereinander gearbeitet (gemessen an der Summe ihrer eigenen Laufzeiten).
export function lage(): Lage[] {
  const es = lies();
  const gruppen = new Map<number, Messung[]>();
  for (const e of es) {
    const k = Math.max(1, Math.round(Number(e.parallel)));
    const l = gruppen.get(k) || []; l.push(e); gruppen.set(k, l);
  }
  return [...gruppen.entries()].sort((a, b) => a[0] - b[0]).map(([parallel, l]) => {
    const pakete = l.reduce((a, e) => a + Number(e.pakete), 0);
    const erledigt = l.reduce((a, e) => a + Number(e.erledigt), 0);
    const summe = l.reduce((a, e) => a + Number(e.summeS), 0);
    const wand = l.reduce((a, e) => a + Number(e.wandS), 0);
    return {
      parallel, gruppen: l.length, pakete, erledigt,
      konflikte: l.reduce((a, e) => a + Number(e.konflikte), 0),
      quote: pakete ? runde(erledigt / pakete) : 0,
      wandSJePaket: runde(mittel(l.map((e) => Number(e.wandS) / Math.max(1, Number(e.pakete))))),
      sekundenJeErledigt: erledigt ? runde(wand / erledigt) : 0,
      beschleunigung: summe ? runde(Math.max(1, summe / Math.max(1, wand))) : 1,
    };
  });
}

// Ab wie viel gemessenen Gruppen und Paketen eine Zahl überhaupt etwas aussagen kann. Zwei Gruppen sind kein
// Befund, und drei Pakete sind das Mindeste, worauf sich ein Mittelwert stützen darf. Eine Gruppe mit nur einem
// Paket zählt dabei mit: sie ist der Vergleichsmaßstab, was ein Paket allein kostet.
const MINDESTGRUPPEN = 3;
const MINDESTPAKETE = 3;

// Die nächste Stufe über der eingestellten Zahl, oder null, wenn dort schon gemessen wurde oder die eigene Zahl
// noch zu dünn gemessen ist. Eine bereits gemessene Stufe wird nicht erneut angesteuert: sie steht in der Auswertung,
// und wäre sie günstiger, hätte die Wahl oben schon zu ihr gegriffen.
function sondieren(eigen: Lage, hoechst: number): number | null {
  const stufe = eigen.parallel + Math.max(1, Math.ceil(eigen.parallel / 2));
  if (stufe > hoechst) return null;
  if (eigen.gruppen < MINDESTGRUPPEN + 1) return null;
  if (lage().some((x) => x.parallel === stufe)) return null;
  return stufe;
}

// Wie viele Pakete dürfen gleichzeitig laufen? Gesucht ist die Zahl mit der kürzesten Zeit je Paket, deren Quote
// nicht messbar schlechter ist als die beste. Gleichstand entscheidet zugunsten der kleineren Zahl: weniger
// gleichzeitige Agenten sind der vorsichtigere Weg, wenn sie dasselbe Tempo erreichen.
// Wer nur unter den bereits gemessenen Zahlen wählt, bleibt für immer auf der ersten guten stehen und findet nie
// heraus, ob acht gleichzeitig noch mehr sparen. Deshalb steigt die Empfehlung weiter, solange die nächste Stufe
// noch gar nicht gemessen wurde; sobald sie gemessen ist, entscheidet der Vergleich. Die Stufen wachsen mit der
// Zahl (3 → 5 → 8 → 12 …), damit auch große Werte in wenigen Läufen erreichbar sind.
export function empfehlung(jetzt: number, hoechst = 100): { wert: number | null; grund: string } {
  const l = lage().filter((x) => x.gruppen >= MINDESTGRUPPEN && x.pakete >= MINDESTPAKETE);
  if (l.length < 2) return { wert: null, grund: 'Noch zu wenig Messungen: für einen Vergleich der Nebenläufigkeit fehlen mindestens zwei ausreichend gemessene Zahlen.' };
  const eigen = l.find((x) => x.parallel === Math.round(jetzt));
  if (!eigen) return { wert: null, grund: 'Die eingestellte Nebenläufigkeit (' + jetzt + ') wurde noch nicht oft genug gemessen; ohne eigene Messung wird nichts geändert.' };
  const besteQuote = Math.max(...l.map((x) => x.quote));
  const zulaessig = l.filter((x) => x.quote >= besteQuote - 0.15);
  const bester = zulaessig.reduce((a, b) => (b.wandSJePaket < a.wandSJePaket ? b : a));
  const prozent = (x: number) => Math.round(x * 100);
  const kurs = l.map((x) => x.parallel + '×: ' + x.wandSJePaket + ' s je Paket, ' + prozent(x.quote) + ' % erledigt (' + x.gruppen + ' Gruppen, ' + x.pakete + ' Pakete)').join('; ');
  if (bester.parallel === eigen.parallel) {
    // Die eingestellte Zahl ist die günstigste. Als Nächstes wird eine höhere Stufe probiert, wenn sie noch nie
    // gemessen wurde und die eigene Zahl genug Messungen hat, um sie nicht auf einem Zufall abzustützen.
    const hoeher = sondieren(eigen, hoechst);
    if (hoeher != null) {
      return { wert: hoeher, grund: 'Messlage: ' + kurs + '. Bei ' + eigen.parallel + '× kostet ein Paket am wenigsten, aber ' + hoeher + '× wurde noch nie gemessen. Das wird ausprobiert, sonst bleibt die Zahl für immer auf ihrem ersten guten Wert stehen.' };
    }
    return { wert: jetzt, grund: 'Messlage: ' + kurs + '. Die eingestellte Zahl ist die günstigste.' };
  }
  // Ein Wechsel braucht einen erkennbaren Vorsprung, sonst springt die Zahl bei jedem Zufall hin und her.
  const vorsprung = bester.parallel > eigen.parallel ? 0.85 : 0.95;
  if (bester.wandSJePaket > eigen.wandSJePaket * vorsprung) {
    return { wert: jetzt, grund: 'Messlage: ' + kurs + '. Der Vorsprung von ' + bester.parallel + '× ist zu klein, um zu wechseln.' };
  }
  return {
    wert: bester.parallel,
    grund: 'Gemessen: ' + kurs + '. Bei ' + bester.parallel + '× gleichzeitig kostet ein Paket '
      + bester.wandSJePaket + ' s statt ' + eigen.wandSJePaket + ' s, und es kommen nicht weniger durch',
  };
}

// Ein Satz für die Anzeige: was gemessen wurde, und was daraus folgt. Ohne Messung wird nichts behauptet.
export function satz(jetzt: number, hoechst = 100): string {
  const l = lage();
  if (!l.length) return 'Noch keine Messung zur Nebenläufigkeit.';
  const teile = l.map((x) => x.parallel + '× ' + x.wandSJePaket + ' s je Paket, ' + Math.round(x.quote * 100) + ' % erledigt');
  const e = empfehlung(jetzt, hoechst);
  return 'Gemessen: ' + teile.join(' · ') + '. ' + e.grund;
}
