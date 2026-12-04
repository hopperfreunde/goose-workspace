// Was der Prüfstand über die Aufteilung in Rollen gemessen hat, und was daraus für die Wahl des Teilrezepts folgt.
//
// Die Frage ist nicht Geschmack: Planer, Umsetzer und Prüfer kosten je Paket mehrere Modellaufrufe. Der Prüfstand
// spielt dieselben Aufgaben deshalb auch mit einem einzelnen Agenten (Profil Standard, kein Planer, keine Pakete,
// server/pruefstand/solo.ts). Diese Datei liest die Messungen und beantwortet zwei Dinge: wie der Vergleich steht,
// und ob die Aufteilung für eine Aufgabenklasse überhaupt noch vorgeschlagen werden darf.
//
// Gelesen werden nur die letzten Läufe, in denen beide Seiten im selben Lauf gemessen wurden. Ältere Messungen sagen
// nichts über den heutigen Rezeptstand; ein Lauf mit nur einer Seite ist kein Vergleich.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pruefstand/pfade.ts';
import type { Ergebnis } from './pruefstand/ergebnis.ts';

// «klein» ist die Leiter der sechs eingefrorenen Stufen (bis drei Pakete). «gross» sind Vorhaben, die aus mehreren
// unabhängigen Paketen bestehen und gleichzeitig gebaut werden können; dafür gibt es eine eigene Aufgabe (verbund),
// die noch nicht in jedem Lauf mitspielt. Beide Klassen werden getrennt beurteilt: die Aufteilung kann sich für die
// eine lohnen und für die andere nicht.
export type Klasse = 'klein' | 'gross';
export type Zeile = {
  id: string; name: string; klasse: Klasse;
  punkteIst: number; punkteSolo: number; tokIst: number; tokSolo: number; dauerIst: number; dauerSolo: number;
  sieger: 'solo' | 'aufteilung' | 'gleich';
};
export type Lage = {
  gemessen: boolean; laeufe: number; at: string; aufgaben: Zeile[];
  ersparnis: number; tempo: number; sieger: 'solo' | 'aufteilung' | 'gleich'; text: string;
};

const HOECHSTENS = 3;      // so viele der jüngsten Vergleichsläufe zählen
const VORSPRUNG = 3;       // Punkte Unterschied, damit ein Vorsprung nicht aus Rundung entsteht
const BILLIGER = 0.8;      // ein Fünftel weniger Tokens gilt als billiger, darunter ist es Rauschen
const klasseVon = (id: string): Klasse => (/verbund/i.test(id) ? 'gross' : 'klein');

type Reihe = { at: string; ergebnisse: Ergebnis[] };

// Kurzer Zwischenspeicher: die Auswahlregel fragt bei jedem Vorhaben, die Datei ändert sich nur nach einem Lauf.
let cache: { key: string; at: number; reihen: Reihe[] } | null = null;
function alle(): Reihe[] {
  const f = path.join(daten(), 'laeufe.jsonl');
  // Größe und Zeitpunkt in den Schlüssel: ein angehängter Lauf kann im selben Zeitmaß landen wie der vorige, und
  // dann würde die Auswahlregel minutenlang mit einem veralteten Stand rechnen.
  let st: fs.Stats; try { st = fs.statSync(f); } catch { return []; }
  const key = f + '|' + st.mtimeMs + '|' + st.size;
  if (cache && cache.key === key && Date.now() - cache.at < 15000) return cache.reihen;
  const reihen: Reihe[] = [];
  try {
    for (const ln of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      if (!ln.trim()) continue;
      try {
        const r = JSON.parse(ln);
        const erg = Array.isArray(r?.ergebnisse) ? (r.ergebnisse as Ergebnis[]) : [];
        const ist = erg.find((e) => e.slug === 'ist'); const solo = erg.find((e) => e.slug === 'solo');
        if (ist && solo) reihen.push({ at: String(r.at || ''), ergebnisse: erg });
      } catch { /* eine kaputte Zeile ist kein Grund, den Rest zu verlieren */ }
    }
  } catch { return []; }
  cache = { key, at: Date.now(), reihen };
  return reihen;
}

const zahl = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const mittel = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const rund = (x: number) => Math.round(x);

// Ein Vergleich je Aufgabe über die letzten Läufe: Punkte, Tokens und Zeit als Mittel. Tokens und Zeit rauschen,
// entscheidend ist deshalb zuerst der Punktestand; erst bei Gleichstand entscheidet der Aufwand, und auch dort nur
// mit einem Abstand, der größer ist als die Streuung zwischen zwei Läufen.
export function lage(n = HOECHSTENS): Lage {
  const rs = alle().slice(-n);
  const leer: Lage = { gemessen: false, laeufe: 0, at: '', aufgaben: [], ersparnis: 0, tempo: 0, sieger: 'gleich', text: '' };
  if (!rs.length) return { ...leer, text: 'Noch kein Vergleich zwischen einem einzelnen Agenten und der Aufteilung gemessen.' };
  const ids: string[] = [];
  for (const r of rs) for (const t of r.ergebnisse.find((e) => e.slug === 'ist')?.aufgaben || []) if (!ids.includes(t.id)) ids.push(t.id);
  const aufgaben: Zeile[] = ids.map((id) => {
    const ist = rs.map((r) => r.ergebnisse.find((e) => e.slug === 'ist')?.aufgaben?.find((t) => t.id === id)).filter(Boolean) as any[];
    const solo = rs.map((r) => r.ergebnisse.find((e) => e.slug === 'solo')?.aufgaben?.find((t) => t.id === id)).filter(Boolean) as any[];
    const pIst = mittel(ist.map((t) => zahl(t.punkte))), pSolo = mittel(solo.map((t) => zahl(t.punkte)));
    const tIst = mittel(ist.map((t) => zahl(t.tokens))), tSolo = mittel(solo.map((t) => zahl(t.tokens)));
    const dIst = mittel(ist.map((t) => zahl(t.dauer))), dSolo = mittel(solo.map((t) => zahl(t.dauer)));
    // Bei Gleichstand entscheidet der Aufwand. Tokens werden je Aufgabe nicht einzeln geführt; sind sie da, zählen
    // sie, sonst die Dauer – beides nur mit einem Abstand jenseits des Rauschens, sonst bleibt es ein Gleichstand.
    const [aufIst, aufSolo] = tIst > 0 && tSolo > 0 ? [tIst, tSolo] : [dIst, dSolo];
    const sieger: Zeile['sieger'] = pSolo >= pIst + VORSPRUNG ? 'solo'
      : pIst >= pSolo + VORSPRUNG ? 'aufteilung'
        : aufIst > 0 && aufSolo > 0 && aufSolo <= aufIst * BILLIGER ? 'solo'
          : aufIst > 0 && aufSolo > 0 && aufIst <= aufSolo * BILLIGER ? 'aufteilung' : 'gleich';
    return { id, name: String(ist[0]?.name || solo[0]?.name || id), klasse: klasseVon(id), punkteIst: rund(pIst), punkteSolo: rund(pSolo), tokIst: rund(tIst), tokSolo: rund(tSolo), dauerIst: rund(dIst), dauerSolo: rund(dSolo), sieger };
  });
  // Der Stand fürs Ganze: Tokens und Zeit der jüngsten Messung, gewichtet über alle Aufgaben – so rechnet niemand
  // eine Ersparnis schön, indem er teure Stufen aus der Liste lässt.
  const juengste = rs[rs.length - 1];
  const ist = juengste.ergebnisse.find((e) => e.slug === 'ist')!; const solo = juengste.ergebnisse.find((e) => e.slug === 'solo')!;
  const ti = zahl(ist.tokens), te = zahl(solo.tokens), di = zahl(ist.dauer), de = zahl(solo.dauer);
  const ersparnis = ti > 0 && te > 0 ? rund(100 - (te / ti) * 100) : 0;
  const tempo = di > 0 && de > 0 ? rund(100 - (de / di) * 100) : 0;
  const mehr = aufgaben.filter((a) => a.sieger === 'solo').length, weniger = aufgaben.filter((a) => a.sieger === 'aufteilung').length;
  const sieger: Lage['sieger'] = mehr > weniger ? 'solo' : weniger > mehr ? 'aufteilung' : 'gleich';
  const treffer = (r: Ergebnis) => zahl(r.treffer ?? (r.aufgaben || []).filter((t) => t.ok).length);
  const anz = new Set(aufgaben.map((a) => a.id)).size;
  const stil = (x: number) => x.toLocaleString('de-DE');
  const teile = ['Ein Agent allein: ' + treffer(solo) + ' von ' + anz + ' Aufgaben',
    'die Aufteilung: ' + treffer(ist) + ' von ' + anz];
  const pi = zahl(ist.punkte), pe = zahl(solo.punkte);
  if (pe > pi) teile.push('und lag bei den Punkten vorn (' + pe + ' gegen ' + pi + ')');
  else if (pi > pe) teile.push('die Aufteilung lag bei den Punkten vorn (' + pi + ' gegen ' + pe + ')');
  if (ersparnis > 0) teile.push('der Einzelgänger brauchte ' + (100 - ersparnis) + ' % der Tokens (' + stil(solo.tokens || 0) + ' gegen ' + stil(ist.tokens || 0) + ')');
  if (tempo > 0) teile.push(tempo + ' % weniger Zeit');
  const text = 'Stand ' + new Date(juengste.at || Date.now()).toLocaleDateString('de-DE') + ', ' + rs.length + ' Läufe: ' + teile.join(', ') + '.';
  return { gemessen: true, laeufe: rs.length, at: juengste.at || '', aufgaben, ersparnis, tempo, sieger, text };
}

// Das gemessene Urteil je Aufgabenklasse. Die drei Fälle werden ausdrücklich unterschieden, weil sie verschiedene
// Folgen haben: «offen» heißt, für diese Klasse liegt keine Messung vor – dann darf der Einschätzer den Weg versuchen.
// «solo» heißt gemessen und für den Einzelgänger entschieden – dann ist die Aufteilung für diese Klasse widerlegt, auch
// für ein großes, teilbares Vorhaben. «aufteilung» heißt, sie hat den Vorsprung belegt und darf wieder vorgeschlagen
// werden. Ein Gleichstand zählt als «offen», nicht als Vorsprung.
export type Stand = 'offen' | 'solo' | 'aufteilung';
export function urteil(klasse: Klasse = 'klein'): Stand {
  const z = lage().aufgaben.filter((a) => a.klasse === klasse);
  if (!z.length) return 'offen';
  const mehr = z.filter((a) => a.sieger === 'aufteilung').length; const weniger = z.filter((a) => a.sieger === 'solo').length;
  return mehr > weniger ? 'aufteilung' : weniger > mehr ? 'solo' : 'offen';
}

// Lohnt sich die Aufteilung für diese Klasse? Nur ein gemessener Vorsprung der Aufteilung bejaht das. Ohne Messung
// oder bei Gleichstand lautet die Antwort nein: dann ist der Einzelgänger der billigere Weg mit gleicher Qualität.
export function aufteilungLohnt(klasse: Klasse = 'klein'): boolean {
  return urteil(klasse) === 'aufteilung';
}

// Der Satz für den Einschätzer. Er entscheidet den Weg mit, also muss er die Messung kennen – aber als Befund, nicht
// als Vorschrift: die letzte Stimme hat die Regel in server/profile.ts.
export function satz(): string {
  const l = lage();
  if (!l.gemessen) return 'Zum Weg liegt noch keine Vergleichsmessung vor; nimm den Standardweg (ein Agent).';
  const k = l.aufgaben.filter((a) => a.klasse === 'klein');
  const g = l.aufgaben.filter((a) => a.klasse === 'gross');
  const zeile = (z: Zeile[]) => z.filter((a) => a.sieger === 'solo').length + ' von ' + z.length + ' Stufen günstiger oder besser für den Einzelgänger';
  // Das Urteil wird nicht nur als Zahl genannt, sondern als Folge für den Weg. Sonst liest der Einschätzer «2 von 3»
  // und wählt trotzdem die Aufteilung, weil sie sich für große Vorhaben gewohnter anfühlt.
  const folge = (stand: Stand, was: string) => stand === 'solo'
    ? ' Die Aufteilung ist für ' + was + ' damit widerlegt: setze dort "direkt".'
    : stand === 'aufteilung' ? ' Für ' + was + ' ist die Aufteilung damit belegt; erlaubt, wenn die Pakete wirklich unabhängig sind.'
      : '';
  const gross = g.length ? 'Große, in unabhängige Pakete teilbare Vorhaben: ' + zeile(g) + '.' + folge(urteil('gross'), 'große, teilbare Vorhaben') + ' '
    : 'Für große, in unabhängige Pakete teilbare Vorhaben liegt noch keine Messung vor. ';
  return l.text + ' Gewöhnliche Vorhaben: ' + zeile(k) + '.' + folge(urteil('klein'), 'gewöhnliche Vorhaben') + ' ' + gross
    + 'Nimm "ablauf" nur, wenn mehrere wirklich unabhängige Pakete gleichzeitig gebaut werden können und das Ganze zusammen deutlich mehr als fünf Schritte braucht; sonst "direkt".';
}

// Kurzzeile für die Oberfläche neben der Profilwahl.
export function kurz(): string {
  const l = lage();
  if (!l.gemessen) return '';
  if (l.sieger === 'solo') return 'Gemessen: ein Agent allein war ' + (l.ersparnis > 0 ? l.ersparnis + ' % billiger' : 'gleich teuer') + ' bei gleicher Qualität.';
  if (l.sieger === 'aufteilung') return 'Gemessen: die Aufteilung besteht mehr Aufgaben.';
  return 'Gemessen: beide Wege sind gleich gut und gleich teuer.';
}
