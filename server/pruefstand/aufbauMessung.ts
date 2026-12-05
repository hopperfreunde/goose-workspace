// Die Aufbaumessung: reicht ein Agent, oder lohnt sich die tiefe Architektur – und ab welcher Vorhabensgröße?
//
// Das ist die eine Frage, die übrig blieb. Sie ist keine Geschmacksfrage: jeder Mehrrollenaufbau kostet je Paket
// mehrere Modellaufrufe, und solange der Einzelagent dieselbe Qualität liefert, ist jede zusätzliche Rolle nur
// Aufwand. Deshalb tritt hier zuerst nur der Einzelagent gegen die Stufe an, die für die Größe der Aufgabe gilt
// (server/aufbau.ts, gegner): bei zwei Paketen Planer und ein Umsetzer, bei drei mehrere Umsetzer zugleich, bei fünf
// das volle Bild mit Prüfer. Drei Aufgaben, drei Größen – das ist der Vergleich, den der Alltag braucht. Ein Turnier
// aller vier Aufbauten gegeneinander beantwortet keine Frage, die jemand gestellt hat, und kostet das Vierfache.
//
// Erst wenn der Einzelagent gegen seine Stufe verliert, lohnt der zweite Blick: welche Stufe genau? Dafür dürfen
// weitere Aufbauten mitgegeben werden (Aufbau-Auswahl in der Anzeige). Der Hüter darf eine Stufe außerdem feststellen
// (server/hueter.ts, «aufbau.*»); dann ist sie der Gegner, denn gemessen wird, was im Alltag auch liefe.
//
// Jeder Lauf schreibt seine Zeile selbst über server/pruefstand/lauf.ts nach data/pruefstand/aufbau.jsonl; aus diesen
// Zeilen wählt server/aufbau.ts den Aufbau je Größe. Nichts davon läuft in der Nacht mit: die Messung kostet ein
// Vielfaches einer Leiterstufe und wird von Hand angestoßen.
//
// Reine Ablaufsteuerung: gespielt wird mit demselben Werkzeug und denselben Rollen wie jeder Prüfstandslauf.
import fs from 'node:fs';
import path from 'node:path';
import * as werkstatt from '../werkstatt.ts';
import * as aufbau from '../aufbau.ts';
import * as hueter from '../hueter.ts';
import * as solo from './solo.ts';
import { daten } from './pfade.ts';
import { spiele, type Ergebnis, type Variante } from './lauf.ts';
import { runs } from '../laeufer/zustand.ts';
import type { Haupt } from '../main.ts';

const datei = () => path.join(daten(), 'aufbau-lauf.json');

// Die Paketzahl je Aufgabe, für die Einordnung in eine Größe. Sie steht hier und wird nicht geraten: die
// Verbundaufgabe hat fünf Pakete, «sehr schwer» drei, «schwer» zwei. Drei und fünf sind die realistischen Größen:
// ein Vorhaben wird vom Planer ohnehin in kleine Teile zerlegt, ein Bündel von fünf unabhängigen Paketen ist schon
// ein großes Vorhaben.
export const PAKETE: Record<string, number> = { verbund: 5, sehrSchwer: 3, schwer: 2 };

// Die drei Aufgaben, die die drei Größen abdecken: zwei, drei und fünf Pakete. Damit hat jede Größe ihre eigene
// Messung, statt dass eine fehlende Größe mit dem Ergebnis einer anderen begründet wird.
export const AUFGABEN = ['schwer', 'sehrSchwer', 'verbund'];

// Der Einzelagent und die Stufe, gegen die er antritt. Der Einzelagent ist immer dabei, denn ohne ihn gibt es keinen
// Vergleich; die Stufe kommt aus der Größe der Aufgabe, oder aus dem, was der Hüter für diese Größe gestellt hat.
// Ein Paar ist eine Aufgabe mit ihrem Gegner: welche Größe sie hat, wie viele Pakete sie mitbringt und welche Stufe
// gegen den Einzelagenten antritt. Die Größe gehört mit in die Anzeige – sonst sieht man zwei Läufe und weiß nicht,
// für welche Vorhabensgröße sie sprechen.
export type Paar = { aufgabe: string; klasse: aufbau.Klasse; pakete: number; stufe: aufbau.AufbauId; stufen: aufbau.AufbauId[]; stufeName: string };
export function paare(aufgaben: string[], gewaehlt?: aufbau.AufbauId[], fest?: (k: aufbau.Klasse) => aufbau.AufbauId | null): Paar[] {
  return aufgaben.map((aufgabe) => {
    const pakete = PAKETE[aufgabe] || 0;
    const klasse = aufbau.klasseFuerPakete(pakete);
    const stufe = gewaehlt && gewaehlt.length ? gewaehlt[0] : aufbau.gegner(klasse, fest ? fest(klasse) : null);
    return { aufgabe, klasse, pakete, stufe, stufeName: aufbau.aufbau(stufe).name, stufen: [...new Set<aufbau.AufbauId>(['solo', ...(gewaehlt && gewaehlt.length ? gewaehlt : [stufe])])] };
  });
}

export type Zug = {
  aufbau: aufbau.AufbauId; aufgabe: string; klasse: aufbau.Klasse; at: string;
  ok: boolean; dauer: number; tokens: number; versuche: number; umfang?: number; beleg?: string;
};

export type Stand = {
  laeuft: boolean; schritt: string; at: string; aufgaben: string[]; zuege: Zug[];
  text: string; hinweis?: string;
  // Was der letzte Start messen wollte: welcher Gegner je Größe. Ohne das steht in der Anzeige nur «Einzelagent
  // gegen tiefe Architektur», und niemand weiß, welche Stufe gemeint war.
  plan?: Paar[];
};

let laeuftJetzt = false;
let schritt = '';

const leer = (): Stand => ({ laeuft: false, schritt: '', at: '', aufgaben: [], zuege: [], text: 'Noch keine Messung der Aufbauten.' });

export function stand(): Stand {
  let s: Stand;
  try { s = { ...leer(), ...JSON.parse(fs.readFileSync(datei(), 'utf8')) }; } catch { s = leer(); }
  return { ...s, laeuft: laeuftJetzt, schritt: laeuftJetzt ? schritt : '' };
}

function schreib(s: Stand) {
  try { fs.mkdirSync(daten(), { recursive: true }); fs.writeFileSync(datei(), JSON.stringify(s, null, 2) + '\n', 'utf8'); } catch { /* Anzeige, nicht lebenswichtig */ }
}

// Ist außerhalb etwas in Arbeit? Chats zählen nicht (die Messung wird von Hand angestoßen und darf weiterlaufen);
// Vorhabenläufe zählen, weil sie dieselben Modelle und Zugänge brauchen.
function fremd(): boolean {
  try {
    for (const [, r] of runs as Map<string, any>) if (r?.active || r?.cur || r?.starting) return true;
  } catch { return false; }
  return false;
}

// Eine Zeile je Lauf, in einem Satz: bestanden oder nicht, was es gekostet hat.
export function satz(zuege: Zug[]): string {
  if (!zuege.length) return 'Noch keine Messung der Aufbauten.';
  const teile = [...zuege].map((z) => z.aufbau + ' (' + z.aufgabe + ', ' + z.klasse + '): ' + (z.ok ? 'bestanden' : 'nicht bestanden')
    + ' in ' + Math.round(z.dauer / 1000) + ' s' + (z.tokens ? ', ' + Math.round(z.tokens / 1000) + 'k Tokens' : ''));
  return 'Aufbauten gemessen: ' + teile.join(' · ') + '.';
}

// Der Vergleich je Größe, aus den Zeilen der Messung selbst. Er nennt nur, was gemessen ist; die Wahl trifft
// server/aufbau.ts nach denselben Zahlen.
export function urteil(zuege: Zug[]): string {
  if (zuege.length < 2) return 'Für ein Urteil braucht es mindestens zwei Aufbauten.';
  const nachKlasse = new Map<string, Zug[]>();
  for (const z of zuege) nachKlasse.set(z.klasse, [...(nachKlasse.get(z.klasse) || []), z]);
  const teile: string[] = [];
  for (const [klasse, xs] of nachKlasse) {
    // Die Frage ist nicht «wer hat am meisten Punkte», sondern «reicht ein Agent». Also wird zuerst der Einzelagent
    // genannt, sobald er mithält; nur wo er unterliegt, geht der Blick auf die anderen Aufbauten.
    const solo = xs.find((x) => x.aufbau === 'solo');
    const mehr = xs.filter((x) => x.aufbau !== 'solo');
    if (solo && solo.ok && mehr.length && !mehr.some((x) => x.ok)) {
      const guenstig = solo;
      teile.push(klasse + ': ein Agent allein genügt (' + Math.round(guenstig.dauer / 1000) + ' s'
        + (guenstig.tokens ? ', ' + Math.round(guenstig.tokens / 1000) + 'k Tokens' : '') + '); die Aufteilung bestand nicht');
      continue;
    }
    const beste = xs.reduce((a, b) => (b.ok && !a.ok ? b : a));
    const gleich = xs.filter((x) => x.ok === beste.ok);
    const guenstig = [...gleich].sort((a, b) => (a.tokens || a.dauer) - (b.tokens || b.dauer))[0];
    teile.push(klasse + ': ' + (beste.ok ? 'bestanden haben ' + gleich.map((x) => x.aufbau).join(', ') : 'keiner bestand')
      + (gleich.length > 1 ? '; am günstigsten ' + guenstig.aufbau : ''));
  }
  return 'Nach Größe: ' + teile.join(' · ') + '.';
}

// Eine einzelne Kombination spielen. Der Einzelgänger läuft über seine eigene Variante (ein Agent, ein Modell,
// keine Pakete), alle anderen über den normalen Weg mit dem jeweiligen Aufbau.
async function eine(h: Haupt, quelle: string, aufgabeId: string, id: aufbau.AufbauId): Promise<Zug> {
  const a = aufbau.aufbau(id);
  const pakete = PAKETE[aufgabeId] || 0;
  const ordner = path.join(daten(), 'aufbau', aufgabeId + '-' + id + '-' + Date.now().toString(36));
  const v: Variante = id === 'solo' ? solo.VARIANTE
    : { slug: 'ist', name: 'Aufbau ' + a.name, herkunft: 'jetzt', dateien: {} };
  const gang = id === 'solo'
    ? { aufbau: 'solo', pakete }
    : { gleichzeitig: a.mehrere === 'alle' ? 99 : 1, pruefer: a.pruefer, aufbau: id, pakete };
  const r: Ergebnis = await spiele(h, v, ordner, quelle, () => !fremd(), [aufgabeId], gang);
  return {
    aufbau: id, aufgabe: aufgabeId, klasse: aufbau.klasseFuerPakete(r.pakete || pakete), at: new Date().toISOString(),
    ok: r.ok, dauer: r.dauer, tokens: Number(r.tokens) || 0, versuche: r.versuche,
    umfang: r.umfang, beleg: r.beleg || r.fehler,
  };
}

export function starten(h: Haupt, o?: { aufgaben?: string[]; aufbauten?: aufbau.AufbauId[]; wiederholungen?: number }): { ok: boolean; text: string } {
  if (laeuftJetzt) return { ok: false, text: 'Die Aufbaumessung läuft schon' };
  const aufgaben = (o?.aufgaben && o.aufgaben.length ? o.aufgaben : AUFGABEN).filter((x) => !!PAKETE[x]);
  if (!aufgaben.length) return { ok: false, text: 'Keine bekannte Aufgabe gewählt (schwer, sehrSchwer, verbund)' };
  const gewaehlt = (o?.aufbauten || []).filter(aufbau.istAufbau);
  if (o?.aufbauten?.length && !gewaehlt.length) return { ok: false, text: 'Unbekannter Aufbau gewählt' };
  // Ohne Auswahl tritt der Einzelagent gegen die Stufe seiner Größe an – je Aufgabe eine, nicht alle drei. Der Hüter
  // stellt die Stufe einer Größe, dann ist seine Stufe der Gegner.
  const plan = paare(aufgaben, gewaehlt, (k) => aufbau.ausZahl(hueter.wert('aufbau.' + k)));
  if (!plan.some((x) => x.stufen.length >= 2)) return { ok: false, text: 'Zum Vergleichen gehören zwei Aufbauten' };
  const runden = Math.max(1, Math.min(3, Math.round(o?.wiederholungen || 1)));
  let quelle = '';
  try { werkstatt.oeffnen(h.templatePath()); quelle = werkstatt.rezeptordnerVon(); } catch { /* unten gemeldet */ }
  let lesbar = false;
  try { lesbar = !!quelle && fs.statSync(quelle).isDirectory(); } catch { lesbar = false; }
  if (!lesbar) return { ok: false, text: 'Der Werkstattstand ist nicht lesbar; ohne Rezepte lässt sich nichts messen.' };
  laeuftJetzt = true;
  setTimeout(() => { durchlauf(h, quelle, plan, runden).catch((e) => {
    console.error('Aufbaumessung gescheitert: ' + String(e?.stack || e).split('\n').slice(0, 4).join(' | '));
    laeuftJetzt = false; schreib({ ...stand(), laeuft: false, schritt: '', hinweis: String(e?.message || e).slice(0, 300) });
  }); }, 10);
  const laeufe = plan.reduce((s, x) => s + x.stufen.length, 0) * runden;
  return { ok: true, text: 'Ein Agent allein gegen ' + plan.map((x) => x.stufeName + ' (' + x.aufgabe + ', ' + x.klasse + ')').join(', ') + ': ' + laeufe + ' Läufe. Das dauert; die Anzeige zeigt den Fortschritt.' };
}

async function durchlauf(h: Haupt, quelle: string, plan: Paar[], runden: number) {
  const alt = stand();
  const zuege: Zug[] = Array.isArray(alt.zuege) ? [...alt.zuege] : [];
  const beginn = new Date().toISOString();
  const aufgaben = plan.map((x) => x.aufgabe);
  const setze = (s: Partial<Stand>) => { schreib({ ...stand(), laeuft: true, at: beginn, aufgaben, zuege, plan, ...s }); };
  try {
    for (let runde = 1; runde <= runden; runde++) {
      for (const x of plan) {
        for (const id of x.stufen) {
          schritt = 'Läuft ' + aufbau.aufbau(id).name + ' auf ' + x.aufgabe + (runden > 1 ? ' (Durchgang ' + runde + ' von ' + runden + ')' : '');
          setze({ schritt });
          const z = await eine(h, quelle, x.aufgabe, id);
          zuege.push(z);
          setze({ zuege, text: satz(zuege), hinweis: urteil(zuege) });
        }
      }
    }
    schreib({ ...stand(), laeuft: true, at: beginn, aufgaben, zuege, plan, schritt: '', text: satz(zuege), hinweis: urteil(zuege) });
  } finally { laeuftJetzt = false; schritt = ''; }
}
