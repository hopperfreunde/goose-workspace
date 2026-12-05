// Die Verbundmessung: die eine Frage, die der Prüfstand mit seinen kleinen Aufgaben nicht beantworten konnte.
//
// Die Leiter besteht aus Aufgaben mit einem bis drei Paketen. Bei zwei Paketen gibt es nichts zu verteilen: ob die
// Umsetzer gleichzeitig laufen, ändert an der Dauer nichts, und deshalb stand in data/werkstatt/parallel.jsonl
// monatelang keine einzige Messung. Die Frage «wie viele Umsetzer dürfen gleichzeitig laufen» braucht eine Aufgabe
// mit mehreren unabhängigen Paketen – das ist die Verbundaufgabe (server/pruefstand/aufgaben/verbund.ts): ein
// Vorhaben, vier unabhängige Bausteine und eine Zusammenführung.
//
// Diese Messung spielt genau diese eine Aufgabe mehrfach, mit einer anderen Zahl gleichzeitiger Umsetzer, und
// schreibt je Lauf eine Zeile nach data/werkstatt/parallel.jsonl. Aus diesen Zeilen liest server/parallel.ts, ob
// Gleichzeitigkeit wirklich Zeit spart oder nur die Wartezeit verteilt. Zusätzlich tritt einmal der Einzelgänger an
// (Profil Standard, kein Planer, keine Pakete): damit lässt sich zum ersten Mal auch für große Vorhaben sagen, ob
// die Rollenteilung überhaupt etwas bringt. Beides zusammen ist die Messung, die bisher fehlte.
//
// Reine Ablaufsteuerung: gespielt wird mit demselben Werkzeug und denselben Rollen wie jeder Prüfstandslauf
// (server/pruefstand/lauf.ts), nur mit «gleichzeitig» und «messen» gesetzt.
import fs from 'node:fs';
import path from 'node:path';
import * as werkstatt from '../werkstatt.ts';
import * as parallel from '../parallel.ts';
import * as solo from './solo.ts';
import { daten } from './pfade.ts';
import { spiele, type Ergebnis, type Variante } from './lauf.ts';
import { runs } from '../laeufer/zustand.ts';
import type { Haupt } from '../main.ts';

const datei = () => path.join(daten(), 'verbund.json');
const laeufeDatei = () => path.join(daten(), 'laeufe.jsonl');

// Eine Messung: ein Lauf der Verbundaufgabe mit einer festen Zahl gleichzeitiger Umsetzer. «wandS» ist die Zeit, die
// die Umsetzer an der Uhr gebraucht haben, «summeS» die Summe ihrer eigenen Laufzeiten. Sind beide gleich, lief
// alles nacheinander; ist «wandS» deutlich kleiner, hat die Gleichzeitigkeit gewirkt.
export type Zug = {
  parallel: number; at: string; ok: boolean; dauer: number; tokens: number; versuche: number;
  umfang?: number; beleg?: string;
  gruppen: number; wandS: number; summeS: number; erledigt: number; konflikte: number;
};

export type Stand = {
  laeuft: boolean; schritt: string; at: string; stufen: number[]; zuege: Zug[];
  einzeln?: { ok: boolean; dauer: number; tokens: number; beleg?: string };
  text: string; hinweis?: string;
};

// Drei Stufen als Vorgabe: nacheinander, drei gleichzeitig, alle fünf gleichzeitig. Die Verbundaufgabe hat vier
// unabhängige Pakete und eine Zusammenführung; mehr als vier Umsetzer können dort nie gleichzeitig arbeiten, die
// Stufe fünf ist deshalb die Obergrenze des Vorhabens und keine beliebige Zahl.
export const STUFEN = [1, 3, 5];

let laeuftJetzt = false;
let schritt = '';

const leer = (): Stand => ({ laeuft: false, schritt: '', at: '', stufen: [], zuege: [], text: 'Noch keine Messung der Verbundaufgabe.' });

export function stand(): Stand {
  let s: Stand;
  try { s = { ...leer(), ...JSON.parse(fs.readFileSync(datei(), 'utf8')) }; } catch { s = leer(); }
  // Ein Lauf, der beim Beenden des Servers abriss, darf die Anzeige nicht für immer als «läuft» stehen lassen.
  return { ...s, laeuft: laeuftJetzt, schritt: laeuftJetzt ? schritt : '' };
}

function schreib(s: Stand) {
  try { fs.mkdirSync(daten(), { recursive: true }); fs.writeFileSync(datei(), JSON.stringify(s, null, 2) + '\n', 'utf8'); } catch { /* Anzeige, nicht lebenswichtig */ }
}

// Ist außerhalb etwas in Arbeit? Chats zählen hier absichtlich nicht: die Messung wird von Hand angestoßen und darf
// zu Ende laufen, während jemand im Chat sitzt – sonst bräche sie beim ersten Tastendruck ab. Vorhabenläufe zählen,
// weil sie dieselben Modelle und Zugänge brauchen.
function fremd(): boolean {
  try {
    for (const [, r] of runs as Map<string, any>) if (r?.active || r?.cur || r?.starting) return true;
  } catch { return false; }
  return false;
}

// Der Satz für die Anzeige: was die Messung ergeben hat, in einem Atemzug. Er nennt die Zeit je Paket, weil das die
// Größe ist, um die es geht: nicht die Gesamtdauer eines Laufs, sondern was ein Paket kostet, wenn andere mitlaufen.
export function satz(zuege: Zug[]): string {
  if (!zuege.length) return 'Noch keine Messung der Verbundaufgabe.';
  const teile = [...zuege].sort((a, b) => a.parallel - b.parallel).map((z) => {
    const jePaket = z.erledigt ? Math.round(z.wandS / Math.max(1, z.erledigt)) : Math.round(z.wandS / 4);
    return z.parallel + '×: ' + jePaket + ' s je erledigtem Paket, ' + z.erledigt + ' von 4 durch, '
      + z.summeS + ' s Arbeit in ' + z.wandS + ' s Uhr' + (z.konflikte ? ', ' + z.konflikte + ' Konflikte' : '');
  });
  return 'Verbundaufgabe gemessen: ' + teile.join(' · ') + '.';
}

// Der Vergleich der beiden Stufen, die am häufigsten etwas taugen: nacheinander gegen die beste gemessene Zahl.
export function urteil(zuege: Zug[]): string {
  const gut = zuege.filter((z) => z.erledigt >= 4);
  if (gut.length < 2) return 'Für ein Urteil fehlen zwei Läufe, in denen alle vier Pakete durchkamen.';
  const eins = gut.find((z) => z.parallel === 1);
  const beste = gut.reduce((a, b) => (b.wandS < a.wandS ? b : a));
  if (!eins) return 'Es fehlt der Lauf ohne Gleichzeitigkeit; ohne ihn gibt es keinen Maßstab.';
  if (beste.parallel === 1) return 'Gleichzeitige Umsetzer haben in dieser Messung nichts gespart.';
  const f = Math.round((beste.wandS / Math.max(1, eins.wandS)) * 100);
  return 'Bei ' + beste.parallel + '× gleichzeitig brauchte der Lauf ' + f + ' % der Zeit von «nacheinander» ('
    + eins.wandS + ' s statt ' + beste.wandS + ' s) und es kamen ebenso viele Pakete durch.';
}

// Eine einzelne Stufe spielen. Die neue Messzeile wird nicht geschätzt, sondern aus parallel.jsonl gelesen: was dort
// steht, hat der Lauf selbst beim Arbeiten notiert.
async function eineStufe(h: Haupt, quelle: string, n: number): Promise<{ zug: Zug; ergebnis: Ergebnis }> {
  const vorher = parallel.lies().length;
  const v: Variante = { slug: 'ist', name: 'Jetzige Fassung (' + n + '× gleichzeitig)', herkunft: 'jetzt', dateien: {} };
  const ordner = path.join(daten(), 'verbund', 'p' + n + '-' + Date.now().toString(36));
  const r = await spiele(h, v, ordner, quelle, () => !fremd(), ['verbund'], { gleichzeitig: n, messen: { projekt: 'verbund' } });
  const neu = parallel.lies().slice(vorher);
  const letzte = neu[neu.length - 1];
  const zug: Zug = {
    parallel: n, at: new Date().toISOString(), ok: r.ok, dauer: r.dauer, tokens: Number(r.tokens) || 0,
    versuche: r.versuche, umfang: r.umfang, beleg: r.beleg,
    gruppen: neu.length,
    wandS: letzte ? Number(letzte.wandS) : 0,
    summeS: letzte ? Number(letzte.summeS) : 0,
    erledigt: letzte ? Number(letzte.erledigt) : 0,
    konflikte: letzte ? Number(letzte.konflikte) : 0,
  };
  return { zug, ergebnis: r };
}

// Die ganze Messung. Sie läuft im Hintergrund und schreibt ihren Fortschritt nach data/pruefstand/verbund.json, damit
// die Anzeige nachsehen kann, ohne den Lauf zu blockieren.
export function starten(h: Haupt, o?: { stufen?: number[]; wiederholungen?: number }): { ok: boolean; text: string } {
  if (laeuftJetzt) return { ok: false, text: 'Die Verbundmessung läuft schon' };
  const stufen = (o?.stufen && o.stufen.length ? o.stufen : STUFEN).map((x) => Math.max(1, Math.round(x)));
  const runden = Math.max(1, Math.min(3, Math.round(o?.wiederholungen || 1)));
  let quelle = '';
  try { werkstatt.oeffnen(h.templatePath()); quelle = werkstatt.rezeptordnerVon(); } catch { /* unten gemeldet */ }
  let lesbar = false;
  try { lesbar = !!quelle && fs.statSync(quelle).isDirectory(); } catch { lesbar = false; }
  if (!lesbar) return { ok: false, text: 'Der Werkstattstand ist nicht lesbar; ohne Rezepte lässt sich nichts messen.' };
  laeuftJetzt = true;
  setTimeout(() => { durchlauf(h, quelle, stufen, runden).catch((e) => {
    console.error('Verbundmessung gescheitert: ' + String(e?.stack || e).split('\n').slice(0, 4).join(' | '));
    laeuftJetzt = false; schreib({ ...stand(), laeuft: false, schritt: '', hinweis: String(e?.message || e).slice(0, 300) });
  }); }, 10);
  return { ok: true, text: 'Die Verbundaufgabe wird mit ' + stufen.join(', ') + ' gleichzeitigen Umsetzern gemessen (' + runden + ' Durchgang je Stufe). Das dauert; die Anzeige zeigt den Fortschritt.' };
}

async function durchlauf(h: Haupt, quelle: string, stufen: number[], runden: number) {
  const alt = stand();
  const zuege: Zug[] = Array.isArray(alt.zuege) ? [...alt.zuege] : [];
  const beginn = new Date().toISOString();
  let einzeln: Stand['einzeln'] = alt.einzeln;
  const setze = (s: Partial<Stand>) => { schreib({ ...stand(), laeuft: true, at: beginn, stufen, zuege, einzeln, ...s }); };
  try {
    for (let runde = 1; runde <= runden; runde++) {
      for (const n of stufen) {
        schritt = 'Läuft die Verbundaufgabe mit ' + n + '× gleichzeitig' + (runden > 1 ? ' (Durchgang ' + runde + ' von ' + runden + ')' : '');
        setze({ schritt });
        const { zug, ergebnis } = await eineStufe(h, quelle, n);
        zuege.push(zug);
        // Der Einzelgänger tritt einmal an. Er ist der Maßstab für die Frage, ob die Aufteilung überhaupt etwas
        // bringt, und ändert sich nicht mit der Zahl der Umsetzer – deshalb einmal je Messung und nicht je Stufe.
        if (!einzeln) {
          schritt = 'Läuft der Einzelgänger durch die Verbundaufgabe';
          setze({ schritt });
          const ordner = path.join(daten(), 'verbund', 'solo-' + Date.now().toString(36));
          // Die Zeile für den Aufbau gleich mit: derselbe teure Lauf beantwortet auch «reicht bei fünf Paketen ein
          // Agent?» (server/aufbau.ts, Größe «gross»). Ohne diesen Zusatz müsste dieselbe Aufgabe für die Aufbaumessung
          // ein zweites Mal gespielt werden.
          const s = await spiele(h, solo.VARIANTE, ordner, quelle, () => !fremd(), ['verbund'], { aufbau: 'solo', pakete: 5 });
          einzeln = { ok: s.ok, dauer: s.dauer, tokens: Number(s.tokens) || 0, beleg: s.beleg };
        }
        // Die Zeile für den Vergleich gross gegen klein (server/vergleich.ts). Beide Seiten stehen darin, weil sonst
        // kein Vergleich entsteht; der Einzelgänger ist in jeder Zeile derselbe, sein Wert ändert sich nicht mit der
        // Zahl der Umsetzer.
        anhaengen(laeufeDatei(), {
          at: new Date().toISOString(), quelle: 'verbund', automatisch: false, verbund: true,
          ergebnisse: [ergebnis, soloZeile(einzeln, zug)],
        });
      }
    }
    schreib({
      ...stand(), laeuft: true, at: beginn, stufen, zuege, einzeln,
      schritt: '', text: satz(zuege), hinweis: urteil(zuege),
    });
  } finally { laeuftJetzt = false; schritt = ''; }
}

// Der Einzelgänger als Ergebniszeile. Er hat keine Pakete und keine Rollen; gemessen wird dasselbe wie bei der
// Aufteilung: bestanden oder nicht, Dauer, Tokens.
function soloZeile(e: Stand['einzeln'], zug: Zug): Ergebnis {
  if (!e) return { variante: solo.VARIANTE.name, slug: 'solo', herkunft: 'vergleich', ok: false, punkte: 0, dauer: 0, versuche: 0, pakete: 0, fehler: 'nicht gemessen' };
  return {
    variante: solo.VARIANTE.name, slug: 'solo', herkunft: 'vergleich', ok: e.ok,
    punkte: e.ok ? 100 - Math.min(20, Math.round(e.dauer / 60000)) : 0, dauer: e.dauer, versuche: 1,
    pakete: zug.erledigt, tokens: e.tokens, beleg: e.beleg,
    aufgaben: [{ id: 'verbund', name: 'Groß: Kassenbuch in fünf Paketen', ok: e.ok, punkte: e.ok ? 100 : 0, dauer: e.dauer, versuche: 1, pakete: 1, beleg: e.beleg }],
  };
}

function anhaengen(f: string, o: Record<string, unknown>) {
  try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify(o) + '\n', 'utf8'); } catch { /* Messung verloren, Lauf läuft weiter */ }
}
