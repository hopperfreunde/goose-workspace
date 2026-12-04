// Das Urteil über eine Messreihe: Ein Entwurf wird nicht in einem Lauf beurteilt, sondern über mehrere Leerläufe
// hinweg. Der Grund steht im Protokoll der Nacht vom 1. auf den 2. Dezember: dieselbe Fassung schwankte zwischen 33
// und 346 Punkten, und der Hüter schlug in jedem Lauf einen neu formulierten Entwurf derselben Idee vor. Jeder begann
// bei null Messungen, also konnte keiner je belegt werden – 24 Läufe mit Kandidaten, kein einziger Nachweis.
//
// Hier steht nur die Auswahl: wer wird übernommen, wer wird weiter gemessen, wer ist endgültig verworfen. Gemessen
// wird woanders (server/pruefstand/lauf.ts), geurteilt wird mit demselben Maßstab wie im Einzellauf
// (server/pruefstand/streuung.ts).
import * as streuung from './streuung.ts';
import type { Ergebnis, Variante } from './lauf.ts';

export type Reihen = Record<string, Ergebnis[]>;
export type Befund = {
  // Der Entwurf, der die jetzige Fassung über die ganze Reihe häufiger besteht – oder null.
  wahl: Variante | null;
  grund: string | null;
  durchgaenge: number;
  // Entwürfe, über die noch nicht entschieden ist: zu wenige Durchgänge oder ein zu dünner Vorsprung. Sie bleiben
  // gemerkt und treten im nächsten Leerlauf wieder an.
  nachmessbar: Variante[];
  // Gesetzt, wenn die Leiter selbst der Grund ist: Beide Fassungen bestehen alles, also kann kein weiterer Durchgang
  // etwas zeigen. Der Satz gehört in die Anzeige, sonst sieht es aus, als sei der Entwurf einfach verworfen worden.
  gesaettigt?: string;
};

// Wie viele Durchgänge ein Entwurf höchstens braucht, bevor er verworfen wird. Acht, nicht fünf: das Urteil verlangt
// vier gewonnene Vergleiche ohne Niederlage (server/pruefstand/streuung.ts), und ein einzelner verlorener Vergleich
// auf einer Münzwurf-Aufgabe ist keine Schwäche. Mit fünf Durchgängen wäre ein Entwurf, der die Lage wirklich
// verbessert, aber einmal Pech hatte, nicht mehr zu belegen – er fiele durch, obwohl er besser ist.
export const HOECHSTENS = 8;

// Die Messreihen als Objekt, wie sie der Merker ablegt. Schlüssel ist «ist» oder der Entwurfsname; die Nummer der
// Variante taugt nicht, weil sie sich mit der Reihenfolge der Vorschläge verschiebt.
export function reihen(messungen: Map<string, Ergebnis[]>, varianten: Variante[]): Reihen {
  const o: Reihen = {};
  for (const [slug, rs] of messungen) {
    if (!rs.length) continue;
    const name = slug === 'ist' ? 'ist' : varianten.find((x) => x.slug === slug)?.name;
    if (name) o[name] = rs;
  }
  return o;
}

// Die Varianten, die schon Durchgänge aus früheren Leerläufen mitbringen, samt diesen Durchgängen. Nur so tritt ein
// Entwurf beim zweiten Mal nicht wieder bei null an.
export function ausMerker(varianten: Variante[], gemerkt: Reihen | undefined): Map<string, Ergebnis[]> {
  const m = new Map<string, Ergebnis[]>();
  if (!gemerkt) return m;
  for (const v of varianten) {
    const alt = gemerkt[v.slug === 'ist' ? 'ist' : v.name];
    // Die Kennung der alten Zeile («v2») gilt nur für den Lauf, in dem sie entstand. Tritt derselbe Entwurf jetzt als
    // «v1» an, muss seine Zeile diesen Namen tragen: sonst sucht das Urteil die Fassung unter einem Namen, den es in
    // diesem Lauf nicht gibt, und der Lauf scheitert an einer Stelle, die gar nicht gemeint war.
    if (alt?.length) m.set(v.slug, alt.map((r) => ({ ...r, slug: v.slug })));
  }
  return m;
}

// Das Urteil über alle Kandidaten, die schon eine Reihe haben. Ein einzelner Durchgang sagt nichts und wird
// weitergeführt; ein deutlicher Vorsprung über mehrere Durchgänge wird übernommen; ein Rückfall verwirft.
export function beurteile(messungen: Map<string, Ergebnis[]>, varianten: Variante[]): Befund {
  const ist = messungen.get('ist') || [];
  const nachmessbar: Variante[] = [];
  let beste: { v: Variante; u: streuung.Entscheidung; n: number } | null = null;
  let gesaettigt: string | undefined;
  const geprueft: { v: Variante; u: streuung.Entscheidung; rs: Ergebnis[] }[] = [];
  for (const v of varianten) {
    if (v.herkunft !== 'hueter') continue;
    const rs = messungen.get(v.slug) || [];
    if (!rs.length) continue;
    if (rs.length < 2) { nachmessbar.push(v); continue; }
    const u = streuung.urteil(ist, rs, HOECHSTENS);
    geprueft.push({ v, u, rs });
    if (u.art === 'nachmessen') nachmessbar.push(v);
    else if (u.art === 'uebernehmen' && (!beste || u.vorsprung > beste.u.vorsprung)) beste = { v, u, n: rs.length };
    // Eine gesättigte Leiter wird gemeldet, nicht verschwiegen: der Entwurf ist nicht widerlegt, die Aufgabe reicht nur
    // nicht, um ihn zu beurteilen. Der nächste Vorschlag des Hüters braucht also eine härtere Stufe.
    else if (u.satt && !gesaettigt) gesaettigt = 'Prüfstand: «' + v.name + '» ' + u.grund;
  }
  // Die zweite Achse, wenn die Trefferquote nichts hergibt. Genau der Fall vom 4. Dezember: alle Fassungen bestehen
  // alle Stufen, das Urteil lautet «gesättigt», und ohne diese Prüfung bliebe die Auswahl stehen, obwohl ein Kandidat
  // dieselbe Arbeit mit deutlich weniger Tokens und Zeit erledigt. Ein Rückfall bei einer Aufgabe schließt sie aus:
  // billiger ist kein Fortschritt, wenn dafür etwas verloren geht.
  if (!beste) {
    const spar = geprueft
      .filter((x) => !x.u.rueckfall && x.rs.length >= 2)
      .map((x) => ({ v: x.v, n: x.rs.length, s: streuung.sparsamer(ist, x.rs) }))
      .filter((x) => x.s.sparsam)
      // Geordnet wird nach dem besten belegten Vorsprung, nicht nach Tokens allein: ein Kandidat mit halbem
      // Codeumfang ist sparsamer als einer, der drei Prozent Zeit spart, auch wenn dessen Preisfaktor kleiner aussieht.
      .sort((a, b) => Math.min(a.s.faktor ?? 1, a.s.zeilen ?? 1) - Math.min(b.s.faktor ?? 1, b.s.zeilen ?? 1))[0];
    if (spar) {
      return {
        wahl: spar.v, durchgaenge: spar.n, nachmessbar: [],
        grund: 'Prüfstand über ' + spar.n + ' Läufe: «' + spar.v.name + '» besteht genauso oft und ' + spar.s.grund,
      };
    }
  }
  if (!beste) return { wahl: null, grund: null, durchgaenge: 0, nachmessbar, gesaettigt };
  return {
    wahl: beste.v, durchgaenge: beste.n, nachmessbar: [],
    grund: 'Prüfstand über ' + beste.n + ' Läufe: «' + beste.v.name + '» ' + beste.u.grund,
  };
}

// Kurztext für den Stand: ««planer-json» nach 2 von 5 Durchgängen». Damit sieht man in der Anzeige, dass ein Entwurf
// nicht verworfen, sondern noch in der Messung ist.
export function weiterText(nachmessbar: Variante[], messungen: Map<string, Ergebnis[]>): string {
  if (!nachmessbar.length) return '';
  const n = Math.max(...nachmessbar.map((v) => (messungen.get(v.slug) || []).length));
  return 'Wird weiter gemessen: «' + nachmessbar[0].name + '» nach ' + n + ' von ' + HOECHSTENS + ' Durchgängen';
}
