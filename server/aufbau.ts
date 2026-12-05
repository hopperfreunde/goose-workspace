// Der Aufbau eines Vorhabens: welche Rollen überhaupt laufen. Bisher stand das fest im Code – Planer, Umsetzer,
// Prüfer, Zusammenführen –, und die einzige Frage war, ob überhaupt aufgeteilt wird. Damit war die Antwort auf
// «lohnt sich die Aufteilung» immer dieselbe: entweder ganz oder gar nicht.
//
// Der Aufbau macht daraus eine abgestufte Sache: ein Agent allein, Planer mit einem Umsetzer, Planer mit mehreren
// Umsetzern zugleich, oder das volle Bild mit Prüfer je Paket. Jede Stufe kostet mehr Modellaufrufe als die vorige
// und kann mehr leisten. Welche Stufe sich für welche Vorhabensgröße rechnet, ist keine Meinung, sondern eine
// Messung: der Prüfstand spielt dieselbe Aufgabe mit jedem Aufbau (server/pruefstand/aufbauMessung.ts) und schreibt
// je Lauf eine Zeile nach data/pruefstand/aufbau.jsonl. Aus diesen Zeilen liest dieses Modul die Wahl je Größe.
//
// Die Größe eines Vorhabens ist die Zahl seiner Pakete. Das ist die einzige Zahl, die im Alltag früh und verlässlich
// feststeht: der Einschätzer nennt die Schritte, der Planer macht daraus Pakete, und agentctl arbeitet sie ab.
//
// Die Frage ist dabei nicht «welcher Aufbau ist der beste», sondern zuerst «reicht ein Agent». Solange der Einzelagent
// mithält, treten die Mehrrollenaufbauten gar nicht erst gegeneinander an – sie kosten mehr Rollen, mehr Tokens und
// mehr Gelegenheiten zum Hängen. Nur wo ein Mehrrollenaufbau den Einzelagenten messbar übertrifft, lohnt der Vergleich
// untereinander. Und der Hüter darf jede Stufe für eine Größe feststellen (server/hueter.ts, «aufbau.*»); dann gilt
// seine Wahl, bis er sie nach Messung zurücknimmt.
//
// Wichtig für die Ehrlichkeit der Messung: «solo» ist im Alltag kein Ablauf mit weniger Rollen, sondern der Direktlauf
// mit dem Profil Standard – ein Agent, ein Modell, keine Pakete, kein Planer, kein Prüfer je Paket (server/profile.ts,
// server/laeufer/runner.ts). Genau so misst ihn der Prüfstand (server/pruefstand/solo.ts). Ein Ablauf, in dem nur der
// Prüfer weggelassen wird, wäre kein Einzelagent, sondern Planer plus Umsetzer – und würde den Vergleich verfälschen.
//
// Gegner des Einzelagenten ist je Größe genau eine Stufe, nicht alle drei: bei kleinen Vorhaben die kleinste Aufteilung
// (Planer und ein Umsetzer), bei mittleren mehrere Umsetzer zugleich, bei großen das volle Bild mit Prüfer. Erst wenn
// der Einzelagent diese Stufe nicht schlägt, lohnt der zweite Blick, welche Aufteilung es genau ist. Steht die Stufe
// einer Größe fest (Hüter), tritt der Einzelagent gegen diese an – so wird gemessen, was im Alltag wirklich läuft.
//
// Solange für eine Größe nichts gemessen ist, gilt der heutige Aufbau unverändert. Es wird nichts stillschweigend
// umgestellt, nur weil eine Messung fehlt.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pruefstand/pfade.ts';

export type AufbauId = 'solo' | 'planer' | 'parallel' | 'geprueft';
export type Aufbau = {
  id: AufbauId; name: string; kurz: string;
  planer: boolean;        // zerlegt das Vorhaben in Pakete
  mehrere: 'einer' | 'alle'; // ein Umsetzer nacheinander oder so viele zugleich, wie Pakete da sind
  pruefer: boolean;       // prüft jedes Paket inhaltlich, bevor es zusammengeführt wird
};

// Von der einfachsten zur vollsten Stufe. Die Reihenfolge ist die Rangfolge bei Gleichstand: bei gleicher Wirkung
// gewinnt der einfachere Aufbau, weil jede zusätzliche Rolle Tokens kostet und mehr Gelegenheiten zum Hängen bietet.
export const AUFBAUTEN: Aufbau[] = [
  { id: 'solo', name: 'Ein Agent allein', kurz: 'plant und setzt selbst um, keine Rollen', planer: false, mehrere: 'einer', pruefer: false },
  { id: 'planer', name: 'Planer und ein Umsetzer', kurz: 'ein Plan, ein Paket nach dem anderen, kein Prüfer', planer: true, mehrere: 'einer', pruefer: false },
  { id: 'parallel', name: 'Planer und mehrere Umsetzer', kurz: 'ein Plan, die Pakete gleichzeitig, kein Prüfer', planer: true, mehrere: 'alle', pruefer: false },
  { id: 'geprueft', name: 'Vollbild mit Prüfer', kurz: 'Plan, Pakete gleichzeitig, jedes Paket geprüft', planer: true, mehrere: 'alle', pruefer: true },
];

export const istAufbau = (x: unknown): x is AufbauId => AUFBAUTEN.some((a) => a.id === x);
export const aufbau = (id: AufbauId): Aufbau => AUFBAUTEN.find((a) => a.id === id)!;
const rang = (id: AufbauId) => AUFBAUTEN.findIndex((a) => a.id === id);

// Die Größen, für die getrennt gemessen und entschieden wird. «klein» ist ein Paket oder zwei – dort gibt es nichts
// zu verteilen, und der Aufbau ändert nur, wie viele Rollen an einer kleinen Sache mitreden. «mittel» sind drei bis
// vier Pakete, «gross» fünf und mehr: ab dort gibt es echte gleichzeitige Arbeit und einen nennenswerten Plan.
export type Klasse = 'klein' | 'mittel' | 'gross';
export const KLASSEN: Klasse[] = ['klein', 'mittel', 'gross'];
export function klasseFuerPakete(n: number): Klasse {
  const p = Math.max(0, Math.round(Number(n) || 0));
  if (p >= 5) return 'gross';
  if (p >= 3) return 'mittel';
  return 'klein';
}

// Dieselbe Größe, bevor es Pakete gibt – aus der Einschätzung: Schritte und Tokens. Vor dem ersten Lauf ist das die
// einzige Zahl, die feststeht, und der Planer macht daraus später Pakete. Die Einordnung ist bewusst grob und falsch
// herum harmlos: schätzt sie zu klein, wird der Lauf später beim Planen (ablauflauf.ts) nach der wahren Paketzahl
// eingeordnet; schätzt sie zu groß, kostet das nur einen Planer, den die Messung ohnehin vorgesehen hätte.
export function klasseAusSchaetzung(e: any): Klasse {
  const k = e?.kosten?.roh || e?.kosten;
  const schritte = Array.isArray(e?.schritte) ? e.schritte.length : 0;
  const tok = Number(k?.tokensMax) || 0;
  if (schritte >= 6 || tok > 600000) return 'gross';
  if (schritte >= 3) return 'mittel';
  return 'klein';
}

export type Messung = {
  at: string; klasse: Klasse; aufbau: AufbauId; pakete: number;
  ok: boolean; dauer: number; tokens: number; umfang?: number;
  quelle?: string;
};

const datei = () => path.join(daten(), 'aufbau.jsonl');

// Eine Messung anhängen. Sie ist Buchführung, kein Urteil: was daraus folgt, rechnet lage() aus.
export function messen(m: Messung) {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true });
    fs.appendFileSync(datei(), JSON.stringify(m) + '\n', 'utf8');
  } catch { /* eine verlorene Zeile ist kein Grund, den Lauf anzuhalten */ }
}

// Kurzer Zwischenspeicher: die Auswahlregel fragt bei jedem Vorhaben und in jeder Anzeige, die Datei ändert sich
// nur, wenn ein Lauf dazukommt. Größe und Zeitpunkt stecken im Schlüssel, damit eine neue Zeile sofort zählt.
let cache: { key: string; at: number; zeilen: Messung[] } | null = null;

export function lies(): Messung[] {
  const f = datei();
  let groesse = -1; let zeit = 0;
  try { const st = fs.statSync(f); groesse = st.size; zeit = st.mtimeMs; } catch { cache = null; return []; }
  const key = f + '|' + zeit + '|' + groesse;
  if (cache && cache.key === key && Date.now() - cache.at < 15000) return cache.zeilen;
  let roh = ''; try { roh = fs.readFileSync(f, 'utf8'); } catch { return []; }
  const out: Messung[] = [];
  for (const ln of roh.split(/\r?\n/)) {
    if (!ln.trim()) continue;
    try {
      const x = JSON.parse(ln);
      if (!istAufbau(x?.aufbau) || !KLASSEN.includes(x?.klasse)) continue;
      out.push({
        at: String(x.at || ''), klasse: x.klasse, aufbau: x.aufbau, pakete: Number(x.pakete) || 0,
        ok: !!x.ok, dauer: Number(x.dauer) || 0, tokens: Number(x.tokens) || 0,
        umfang: Number.isFinite(Number(x.umfang)) ? Number(x.umfang) : undefined, quelle: x.quelle ? String(x.quelle) : undefined,
      });
    } catch { /* eine kaputte Zeile ist kein Grund, den Rest zu verlieren */ }
  }
  cache = { key, at: Date.now(), zeilen: out };
  return out;
}

// Je Größe und Aufbau das Mittel der letzten Läufe. Tokens und Zeit rauschen; entscheidend ist deshalb zuerst, wie
// oft der Aufbau die Aufgabe bestand, und erst bei gleicher Trefferzahl der Aufwand.
export type Lage = {
  klasse: Klasse; aufbau: AufbauId; laeufe: number; treffer: number; quote: number;
  tokens: number; dauer: number; umfang: number;
};
const HOECHSTENS = 4;

export function lage(alle: Messung[] = lies()): Lage[] {
  const out: Lage[] = [];
  for (const klasse of KLASSEN) {
    const inKlasse = alle.filter((m) => m.klasse === klasse);
    for (const a of AUFBAUTEN) {
      const xs = inKlasse.filter((m) => m.aufbau === a.id).slice(-HOECHSTENS);
      if (!xs.length) continue;
      const mittel = (f: (m: Messung) => number) => {
        const ys = xs.map(f).filter((x) => x > 0);
        return ys.length ? Math.round(ys.reduce((s, x) => s + x, 0) / ys.length) : 0;
      };
      const treffer = xs.filter((m) => m.ok).length;
      out.push({
        klasse, aufbau: a.id, laeufe: xs.length, treffer, quote: Math.round((treffer / xs.length) * 100) / 100,
        tokens: mittel((m) => m.tokens), dauer: mittel((m) => m.dauer), umfang: mittel((m) => Number(m.umfang) || 0),
      });
    }
  }
  return out;
}

export type Wahl = { id: AufbauId; gemessen: boolean; grund: string; lage: Lage[] };

// Die Zahlenschreibweise des Hüters in einen Aufbau übersetzen. 0 heißt «automatisch», also «entscheide nach Messung»;
// alles andere ist eine feste Stufe. Eine unbekannte Zahl fällt auf «automatisch» zurück, statt den Lauf zu stören.
const NACH_ZAHL: (AufbauId | null)[] = [null, 'solo', 'planer', 'parallel', 'geprueft'];
export function ausZahl(n: unknown): AufbauId | null {
  const i = Math.round(Number(n) || 0);
  return i >= 1 && i < NACH_ZAHL.length ? NACH_ZAHL[i] : null;
}

// Gegen welche Stufe der Einzelagent je Größe antritt, wenn der Hüter nichts gestellt hat. Klein: die kleinste
// Aufteilung, weil bei einem oder zwei Paketen mehr Rollen kein fairer Gegner wären. Mittel: mehrere Umsetzer
// zugleich, denn dort gibt es zum ersten Mal etwas zu verteilen. Groß: das volle Bild, also der heutige Stand. Ist die
// Stufe einer Größe festgestellt, ist sie der Gegner – gemessen wird dann, was im Alltag auch liefe.
export const GEGEN: Record<Klasse, AufbauId> = { klein: 'planer', mittel: 'parallel', gross: 'geprueft' };
export function gegner(klasse: Klasse, fest?: AufbauId | null): AufbauId {
  return fest && fest !== 'solo' ? fest : GEGEN[klasse] || 'geprueft';
}

// Gilt für diese Größe der Einzelagent – nach Messung oder nach Entscheidung des Hüters? Nur dann darf der Ablauf
// gar nicht erst beginnen: ein Planer, der einen Einzelagenten vorbereitet, ist schon der halbe Aufbau.
export function soloGilt(klasse: Klasse, alle: Messung[] = lies(), fest?: AufbauId | null): boolean {
  const w = wahl(klasse, alle, fest);
  return w.gemessen && w.id === 'solo';
}

// Dasselbe für ein Vorhaben, dessen Paketzahl noch niemand kennt: die Größe kommt aus der Einschätzung. Die vom
// Hüter gestellte Stufe gibt der Aufrufer mit (er liest sie ohnehin); dieses Modul bleibt damit ohne Zustand.
export function soloFuer(e: any, fest?: AufbauId | null): boolean {
  return soloGilt(klasseAusSchaetzung(e), undefined, fest);
}

// Der Satz für die Anzeige, gegen wen überhaupt gemessen wird: je Größe genau eine Stufe, nicht alle drei.
export function gegnerSatz(fest?: (k: Klasse) => AufbauId | null): string {
  return 'Gemessen wird ' + KLASSEN.map((k) => spanne(k) + ' gegen ' + aufbau(gegner(k, fest ? fest(k) : null)).name).join(' · ') + '.';
}

// Wie viel besser ein Mehrrollenaufbau sein muss, um den Einzelagenten zu schlagen. Bei zwei bis vier Läufen je Seite
// ist ein Unterschied von einem Treffer Rauschen: 3 von 3 gegen 2 von 2 sieht nach zwanzig Punkten Vorsprung aus, ist
// aber derselbe Fall. Erst ab zwanzig Punkten Vorsprung wird gewechselt – und weil der Einzelagent weniger Rollen,
// weniger Tokens und weniger Gelegenheiten zum Hängen kostet, gewinnt er jeden Gleichstand.
export const VORSPRUNG = 0.2;

// Welcher Aufbau gilt für diese Größe?
// Ohne Messung der heutige Stand (volles Bild mit Prüfer, Pakete gleichzeitig) – es wird nichts stillschweigend
// umgestellt. Sonst zuerst die einfache Frage «reicht ein Agent?»: der Einzelagent gilt, solange kein Mehrrollenaufbau
// ihn um VORSPRUNG übertrifft. Erst wenn er übertroffen wird, lohnt der Blick, welcher der Mehrrollenaufbauten es ist;
// dann entscheidet die Trefferquote und bei Gleichstand der geringste Aufwand. Ein einzelner Lauf ist keine Messung –
// erst ab zwei Läufen je Aufbau wird verglichen, sonst entschiede der Zufall.
export function wahl(klasse: Klasse, alle: Messung[] = lies(), fest?: AufbauId | null): Wahl {
  const l = lage(alle.filter((m) => m.klasse === klasse));
  if (fest) {
    return { id: fest, gemessen: true, grund: 'Der Hüter hat diesen Aufbau für diese Größe gestellt. Gemessen wird an der Erfolgsquote danach; fällt sie, nimmt er ihn zurück.', lage: l };
  }
  const reif = l.filter((x) => x.laeufe >= 2);
  if (reif.length < 2) {
    return { id: 'geprueft', gemessen: false, grund: 'Für diese Größe liegt noch kein Vergleich der Aufbauten vor; es bleibt beim vollen Bild.', lage: l };
  }
  const guenstig = (a: Lage, b: Lage) => {
    if (a.tokens && b.tokens && a.tokens !== b.tokens) return a.tokens - b.tokens;
    if (a.umfang && b.umfang && a.umfang !== b.umfang) return a.umfang - b.umfang;
    if (a.dauer && b.dauer && a.dauer !== b.dauer) return a.dauer - b.dauer;
    return rang(a.aufbau) - rang(b.aufbau);
  };
  const prozent = (x: number) => Math.round(x * 100);
  const kurs = reif.map((x) => x.aufbau + ' ' + prozent(x.quote) + ' %' + (x.tokens ? ', ' + x.tokens.toLocaleString('de-DE') + ' Tokens' : '')).join(' · ');
  const solo = reif.find((x) => x.aufbau === 'solo');
  const mehr = reif.filter((x) => x.aufbau !== 'solo');
  // Nur der Einzelagent ist gemessen: dann ist er die Antwort, nicht das volle Bild aus Verlegenheit.
  if (solo && !mehr.length) {
    return { id: 'solo', gemessen: true, grund: 'Nur der Einzelagent ist für diese Größe gemessen; er gilt. Messlage: ' + kurs + '.', lage: l };
  }
  // Nur Mehrrollenaufbauten sind gemessen: der günstigste unter den besten.
  const besterMehr = [...mehr].sort((a, b) => (b.quote - a.quote) || guenstig(a, b))[0];
  if (!solo) {
    return { id: besterMehr.aufbau, gemessen: true, grund: aufbau(besterMehr.aufbau).name + ' ist für diese Größe gemessen und gilt: ' + prozent(besterMehr.quote) + ' Prozent bestanden. Messlage: ' + kurs + '.', lage: l };
  }
  // Beide Seiten sind gemessen: der Einzelagent gewinnt jeden Gleichstand und jeden knappen Vorsprung.
  if (besterMehr.quote < solo.quote + VORSPRUNG) {
    return {
      id: 'solo', gemessen: true, lage: l,
      grund: 'Der Einzelagent gilt für diese Größe: ' + prozent(solo.quote) + ' Prozent bestanden, der beste Mehrrollenaufbau ('
        + besterMehr.aufbau + ') kommt auf ' + prozent(besterMehr.quote) + ' Prozent'
        + (besterMehr.quote > solo.quote ? ', das ist innerhalb des Rauschens' : '') + '. Messlage: ' + kurs + '.',
    };
  }
  return {
    id: besterMehr.aufbau, gemessen: true, lage: l,
    grund: aufbau(besterMehr.aufbau).name + ' schlägt den Einzelagenten für diese Größe um ' + (prozent(besterMehr.quote) - prozent(solo.quote))
      + ' Punkte (' + prozent(besterMehr.quote) + ' statt ' + prozent(solo.quote) + ' Prozent bestanden). Messlage: ' + kurs + '.',
  };
}

// Was der Lauf daraus macht. «parallel» heißt: so viele Umsetzer, wie Pakete da sind; die harte Grenze bleibt die
// gemessene Zahl des Hüters (server/parallel.ts) und die Zahl der Pakete selbst.
export type Anweisung = { pruefer: boolean; gleichzeitig: number | null; aufbau: AufbauId };
export function anweisung(klasse: Klasse, gemesseneParallel: number, alle: Messung[] = lies(), fest?: AufbauId | null): Anweisung {
  const w = wahl(klasse, alle, fest);
  const a = aufbau(w.id);
  if (a.id === 'solo') return { pruefer: false, gleichzeitig: 1, aufbau: a.id };
  if (a.mehrere === 'einer') return { pruefer: a.pruefer, gleichzeitig: 1, aufbau: a.id };
  return { pruefer: a.pruefer, gleichzeitig: Math.max(1, Math.round(gemesseneParallel) || 1), aufbau: a.id };
}

// Der Satz für die Anzeige: was für welche Größe gilt, in einem Atemzug. «fest» gibt die vom Hüter gestellten Stufen
// mit, damit die Anzeige nicht die Messung nennt, wo in Wahrheit eine Stellschraube gilt.
const spanne = (k: Klasse) => (k === 'klein' ? '1–2 Pakete' : k === 'mittel' ? '3–4 Pakete' : '5 und mehr Pakete');
export function satz(alle: Messung[] = lies(), fest?: (k: Klasse) => AufbauId | null): string {
  const l = lage(alle);
  return KLASSEN.map((k) => {
    const f = fest ? fest(k) : null;
    const w = wahl(k, alle, f);
    const n = l.filter((x) => x.klasse === k).reduce((s, x) => s + x.laeufe, 0);
    return spanne(k) + ': ' + aufbau(w.id).name + (f ? ' (vom Hüter gestellt)' : n ? ' (' + n + (n === 1 ? ' Lauf' : ' Läufe') + ')' : ' – nicht gemessen');
  }).join(' · ');
}
