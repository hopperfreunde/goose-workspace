// Hüter: die Rolle, die nicht am Vorhaben arbeitet, sondern an der Architektur selbst.
// Er liest nach jedem Lauf die Erinnerung (plan/erfahrung.*), die Messungen der Eskalationsleiter und die letzten
// Urteile, benennt eine Ursache und dreht genau eine Stellschraube. Danach wird gemessen: bringt die Änderung in den
// nächsten Läufen mehr Erfolg, bleibt sie; wird es schlechter, nimmt der Hüter sie von selbst zurück.
// Damit ist der Lernprozess kein Versprechen, sondern eine Schleife mit Vorher, Nachher und Rücknahme.
//
// Die Rezepte gelten für alle Projekte; also gilt das auch für den Hüter. Sein Stand liegt genau einmal unter
// data/werkstatt/hueter, neben den Rezepten, die er ändert – nicht mehr in jedem Projektordner. Gelesen wird über
// alle Projekte zusammen, damit «Erfolg» nicht davon abhängt, in welchem Projekt zufällig gearbeitet wurde.
// Ein alter Stand aus einem Projektordner wird beim ersten Öffnen übernommen.
//
// Geändert werden dürfen nur ausdrücklich benannte Zahlen (REGLER unten), jede innerhalb harter Grenzen. Alles, was
// Code betrifft, schreibt der Hüter als Vorschlag nach plan/hueter/vorschlaege.md; dort entscheidet der Mensch.
// Reine Datei- und Rechenarbeit plus ein Modellaufruf; Fehler dürfen den Lauf nie anhalten.
import fs from 'node:fs';
import path from 'node:path';
import * as erfahrung from './erfahrung.ts';
import * as leiter from './leiter.ts';
import * as plan from './plan.ts';
import * as werkstatt from './werkstatt.ts';
import * as parallel from './parallel.ts';
import * as messung from './messung.ts';

export type Regler = { schluessel: string; name: string; min: number; max: number; jetzt: number; zweck: string; ruht?: boolean; namen?: string[] };

// Der Aufbau ist die einzige Stellschraube, die nicht eine Zahl in einem Text ändert, sondern die Zahl der Rollen
// selbst: 0 lässt die Messung entscheiden, 1 bis 4 legen eine Stufe fest (server/aufbau.ts, NACH_ZAHL). Damit darf
// der Hüter ausdrücklich ganze Rollen abschalten – nur Planer und Umsetzer ohne Prüfer, mehrere Umsetzer zugleich,
// oder das volle Bild. Gemessen wird eine solche Änderung wie jede andere: an der Erfolgsquote danach.
export const AUFBAU_NAMEN = ['automatisch', 'ein Agent allein', 'Planer und ein Umsetzer', 'Planer, mehrere Umsetzer', 'volles Bild mit Prüfer'];

// Die erlaubten Stellschrauben. «jetzt» ist der Standardwert im Code; die Datei regler.json überschreibt ihn.
export const REGLER: Regler[] = [
  { schluessel: 'kontext.planerZeichen', name: 'Kontext für den Planer', min: 6000, max: 26000, jetzt: 14000, zweck: 'Wie viel Code-Übersicht der Planer vorab bekommt. Mehr hilft bei großen Projekten, kostet Tokens.' },
  { schluessel: 'kontext.umsetzerZeichen', name: 'Kontext für den Umsetzer', min: 8000, max: 32000, jetzt: 16000, zweck: 'Wie viel Code-Auszug ein Paket bekommt. Zu wenig führt zu erfundenen Stellen.' },
  { schluessel: 'kontext.direktZeichen', name: 'Kontext für den Direktlauf', min: 6000, max: 26000, jetzt: 14000, zweck: 'Dasselbe für kleine Vorhaben ohne Planer.' },
  { schluessel: 'pruefer.diffMax', name: 'Diff-Fenster des Prüfers', min: 20000, max: 120000, jetzt: 60000, zweck: 'Größerer Diff heißt vollständigere Prüfung, aber mehr Tokens je Urteil.' },
  { schluessel: 'erfahrung.zeichen', name: 'Erfahrung im Vorspann', min: 600, max: 3000, jetzt: 1400, zweck: 'Wie viel Erinnerung jede Rolle mitbekommt.' },
  { schluessel: 'umsetzer.maxTurns', name: 'Schritte je Umsetzung', min: 10, max: 32, jetzt: 20, zweck: 'Mehr Schritte erlauben größere Pakete, kosten aber Tokens.' },
  // Diese Schraube dreht das Modell nicht: sie ändert vor allem das Tempo, nicht den Erfolg, und wird deshalb nach
  // Zeit je Paket entschieden (parallelPruefen unten und server/parallel.ts). «ruht» hält sie aus dem Vorschlagskatalog.
  // Die Obergrenze ist keine Meinung über die richtige Zahl, sondern nur eine Notbremse gegen Tippfehler in der Datei.
  // Wie viel sinnvoll ist, entscheiden die Messungen; die echte Grenze ist ohnehin die Zahl der startbaren Pakete,
  // denn mehr Agenten als Pakete kann niemand starten.
  { schluessel: 'umsetzer.parallel', name: 'Umsetzer gleichzeitig', min: 1, max: 100, jetzt: 3, ruht: true, zweck: 'Wie viele Pakete gleichzeitig umgesetzt werden. Mehr spart Zeit bei unabhängigen Paketen, bringt aber nichts bei wenigen oder gleichartigen Paketen. Wird gemessen, nicht geschätzt.' },
  // Aufbau je Vorhabensgröße. «Klein» sind ein bis zwei Pakete, «mittel» drei bis vier, «gross» fünf und mehr. Diese
  // drei Schrauben sind die Antwort auf «darf der Hüter Rollen weglassen»: er darf, aber nicht heimlich, sondern als
  // Änderung mit Messung und Rücknahme. Steht eine auf «automatisch», entscheidet die Messung des Prüfstands
  // (server/aufbau.ts); steht sie auf einer Stufe, gilt diese, bis der Hüter sie zurücknimmt.
  { schluessel: 'aufbau.klein', name: 'Aufbau für kleine Vorhaben', min: 0, max: 4, jetzt: 0, namen: AUFBAU_NAMEN, zweck: 'Welche Rollen bei einem bis zwei Paketen laufen. Ein Agent allein lässt Orchestrator, Planer und Prüfer ganz weg.' },
  { schluessel: 'aufbau.mittel', name: 'Aufbau für mittlere Vorhaben', min: 0, max: 4, jetzt: 0, namen: AUFBAU_NAMEN, zweck: 'Welche Rollen bei drei bis vier Paketen laufen.' },
  { schluessel: 'aufbau.gross', name: 'Aufbau für große Vorhaben', min: 0, max: 4, jetzt: 0, namen: AUFBAU_NAMEN, zweck: 'Welche Rollen ab fünf Paketen laufen. Hier lohnt die Aufteilung am ehesten, aber auch hier gilt: nur wenn sie gemessen gewinnt.' },
];

// Ein Ort für alle Projekte: data/werkstatt/hueter.
const ordner = () => path.join(werkstatt.daten(), 'hueter');
const reglerDatei = () => path.join(ordner(), 'regler.json');
const standDatei = () => path.join(ordner(), 'stand.json');
const evoDatei = () => path.join(ordner(), 'evolution.jsonl');
const mdDatei = () => path.join(ordner(), 'verlauf.md');
const vorschlagDatei = () => path.join(ordner(), 'vorschlaege.md');

function lies(f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function schreib(f: string, inhalt: string) { try { fs.mkdirSync(ordner(), { recursive: true }); fs.writeFileSync(f, inhalt, 'utf8'); } catch { /* Einstellung bleibt, wie sie ist */ } }

// Früher lag der Stand je Projekt unter <projekt>/plan/hueter. Beim ersten Öffnen zieht der zuletzt benutzte Stand
// an den gemeinsamen Platz; der alte Ordner bleibt, wo er ist, und wird nicht mehr gelesen.
export function oeffnen(folders: string[] = []) {
  try {
    if (fs.existsSync(reglerDatei()) || fs.existsSync(standDatei()) || fs.existsSync(evoDatei())) return;
    let bester: { q: string; at: number } | null = null;
    for (const f of folders) {
      const q = path.join(f, 'plan', 'hueter');
      let at = 0; try { at = fs.statSync(q).mtimeMs; } catch { continue; }
      if (!bester || at > bester.at) bester = { q, at };
    }
    if (!bester) return;
    fs.mkdirSync(ordner(), { recursive: true });
    for (const n of fs.readdirSync(bester.q)) {
      const von = path.join(bester.q, n);
      try { if (fs.statSync(von).isFile()) fs.copyFileSync(von, path.join(ordner(), n)); } catch { /* einzelne Datei verloren */ }
    }
  } catch { /* Einstellung bleibt, wie sie ist */ }
}

// Der geltende Wert einer Stellschraube. Unbekannte Schlüssel und Werte außerhalb der Grenzen fallen auf den
// Standardwert zurück; eine kaputte Datei darf keinen Lauf verhindern.
export function wert(schluessel: string): number {
  const r = REGLER.find((x) => x.schluessel === schluessel); if (!r) return 0;
  const j = lies(reglerDatei()); const n = Number(j?.[schluessel]);
  if (!Number.isFinite(n)) return r.jetzt;
  return Math.min(r.max, Math.max(r.min, Math.round(n)));
}

// Die harte Obergrenze einer Stellschraube: für die Anzeige und für die Frage, bis wohin gemessen sondiert wird.
export function obergrenze(schluessel: string): number {
  const r = REGLER.find((x) => x.schluessel === schluessel); return r ? r.max : 0;
}

// Ein Wert in Worten, wo es Worte gibt (Aufbau), sonst die Zahl. Damit steht in Protokoll und Anzeige «Planer, mehrere
// Umsetzer» statt «3», ohne dass jemand die Zuordnung im Kopf haben muss.
export function bezeichnung(schluessel: string, v: number): string {
  const r = REGLER.find((x) => x.schluessel === schluessel);
  const n = r?.namen?.[Math.round(Number(v) || 0)];
  return n ? n : String(v);
}

export function werte(): (Regler & { wert: number })[] {
  return REGLER.map((r) => ({ ...r, wert: wert(r.schluessel) }));
}

// Eine Schraube stellen. Nur bekannte Schlüssel, nur innerhalb der Grenzen, niemals unbemerkt.
export function stellen(schluessel: string, v: number, grund: string): { ok: boolean; text: string; alt?: number; neu?: number } {
  const r = REGLER.find((x) => x.schluessel === schluessel);
  if (!r) return { ok: false, text: 'Unbekannte Stellschraube: ' + schluessel };
  if (!Number.isFinite(v)) return { ok: false, text: 'Kein Zahlenwert für ' + schluessel };
  const alt = wert(schluessel); const neu = Math.min(r.max, Math.max(r.min, Math.round(v)));
  if (neu === alt) return { ok: false, text: schluessel + ' steht schon auf ' + bezeichnung(schluessel, alt) };
  const j = { ...(lies(reglerDatei()) || {}), [schluessel]: neu };
  schreib(reglerDatei(), JSON.stringify(j, null, 2) + '\n');
  zeile({ at: new Date().toISOString(), art: 'aenderung', schluessel, alt, neu, grund });
  return { ok: true, text: r.name + ': ' + bezeichnung(schluessel, alt) + ' → ' + bezeichnung(schluessel, neu) + ' (' + grund + ')', alt, neu };
}

export type Zeile = { at: string; art: 'aenderung' | 'behalten' | 'zurueckgenommen' | 'vorschlag' | 'verworfen'; schluessel?: string; alt?: number; neu?: number; rezept?: string; grund?: string; quoteVorher?: number; quoteNachher?: number; versuche?: number };
function zeile(z: Zeile) {
  try { fs.mkdirSync(ordner(), { recursive: true }); fs.appendFileSync(evoDatei(), JSON.stringify(z) + '\n', 'utf8'); } catch { /* Protokoll verloren */ }
  try {
    const text = z.at.slice(0, 16).replace('T', ' ') + ' · ' + z.art + (z.schluessel ? ' · ' + z.schluessel + (z.alt != null ? ' ' + z.alt + ' → ' + z.neu : '') : '') + (z.rezept ? ' · Rezept ' + z.rezept + (z.alt != null ? ' Fassung ' + z.alt + ' → ' + z.neu : '') : '')
      + (z.grund ? ' · ' + z.grund : '') + (z.quoteVorher != null ? ' (Erfolg vorher ' + z.quoteVorher + ', nachher ' + z.quoteNachher + ', ' + z.versuche + ' Versuche)' : '');
    fs.appendFileSync(mdDatei(), '- ' + text + '\n', 'utf8');
  } catch { /* */ }
}

// Eine offene Messung: entweder eine gedrehte Zahl oder eine geaenderte Rezeptanweisung. Beide werden nach drei
// weiteren Laeufen mit der vorherigen Erfolgsquote verglichen; schlechter heisst Ruecknahme.
export type Offen = { at: string; quoteVorher: number; versucheVorher: number };
export type OffenZahl = Offen & { schluessel: string; alt: number; neu: number };
export type OffenRezept = Offen & { key: string; von: number; nach: number; rolle: string };
// «warteschlange» gibt es, weil pro Lauf oft ein ganzer Rezeptsatz übernommen wird (Umsetzer und Prüfer zusammen),
// aber immer nur eine Fassung gleichzeitig bewertet werden kann: eine Messung zur Zeit, sonst lässt sich Ursache
// und Wirkung nicht mehr trennen. Die übrigen Fassungen warten und kommen danach an die Reihe.
// «profilGemeldet» hält den Modellstand, für den der Hüter schon «neues Profil, noch keine Messung» gesagt hat:
// sonst stünde diese Meldung nach jedem Lauf erneut im Protokoll.
export type Stand = { zaehler: number; seitAenderung: number; letzterVorschlag: number; offen: OffenZahl | null; offenRezept: OffenRezept | null; warteschlange: OffenRezept[]; profilGemeldet?: string };

// Welche Fassung ist gerade die Datei? Die höchste Nummer im Fassungsverzeichnis. Ein Zurücksetzen legt ebenfalls
// eine neue Fassung an, deshalb ist das immer der geltende Stand.
function geltendeFassung(key: string): number | null {
  const l = werkstatt.listeFassungen(key);
  return l.length ? Math.max(...l.map((f) => f.n)) : null;
}

// Eine Bewährung gilt nur für die Fassung, die gerade die Datei ist. Wurde inzwischen weitergeschrieben oder
// zurückgesetzt, ist die Messung gegenstandslos – sie würde sonst eine neuere Fassung mit zurücknehmen, die niemand
// gemessen hat. Solange es keine Fassungen gibt (frisch angelegte Werkstatt), bleibt der Eintrag stehen.
function gilt(e: OffenRezept): boolean { const a = geltendeFassung(e.key); return a == null || a === e.nach; }

export function stand(): Stand {
  const j = lies(standDatei());
  const o = j?.offen; const rz = j?.offenRezept;
  const rezept = (x: any): OffenRezept => ({ key: String(x.key), von: Number(x.von) || 0, nach: Number(x.nach) || 0, rolle: String(x.rolle || ''), at: String(x.at || ''), quoteVorher: Number(x.quoteVorher) || 0, versucheVorher: Number(x.versucheVorher) || 0 });
  const offenRezept = rz && typeof rz === 'object' && typeof rz.key === 'string' ? rezept(rz) : null;
  const wartend = Array.isArray(j?.warteschlange) ? j.warteschlange.filter((x: any) => x && typeof x.key === 'string').map(rezept) : [];
  return {
    zaehler: Math.max(0, Math.round(Number(j?.zaehler) || 0)), seitAenderung: Math.max(0, Math.round(Number(j?.seitAenderung) || 0)),
    letzterVorschlag: Math.max(0, Math.round(Number(j?.letzterVorschlag) || 0)),
    offen: o && typeof o === 'object' && typeof o.schluessel === 'string' ? { schluessel: String(o.schluessel), alt: Number(o.alt), neu: Number(o.neu), at: String(o.at || ''), quoteVorher: Number(o.quoteVorher) || 0, versucheVorher: Number(o.versucheVorher) || 0 } : null,
    offenRezept: offenRezept && gilt(offenRezept) ? offenRezept : null,
    warteschlange: wartend.filter(gilt),
    profilGemeldet: typeof j?.profilGemeldet === 'string' ? j.profilGemeldet : undefined,
  };
}

// Der bisherige Weg des Hüters als Liste (neueste zuletzt), für die Anzeige in der Werkstatt.
// Kaputte Zeilen fallen weg; eine leere Liste heißt schlicht «noch nichts geändert».
export function verlauf(hoechstens = 20): Zeile[] {
  let roh = ''; try { roh = fs.readFileSync(evoDatei(), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).map((l) => { try { return JSON.parse(l) as Zeile; } catch { return null; } }).filter(Boolean) as Zeile[];
}

// Die letzten Vorschläge für den Menschen, die noch keine Stellschraube waren (Vorschlagsdatei).
export function vorschlaege(): string {
  try { return fs.readFileSync(vorschlagDatei(), 'utf8').slice(-2000); } catch { return ''; }
}

const quote = (es: leiter.Eintrag[]) => (es.length ? Math.round((es.filter((e) => e.erfolg).length / es.length) * 100) / 100 : 0);

// Ab wann gilt eine Änderung als verschlechtert? Nicht bei jeder Schwankung. Zwei Versuche sind keine Messung – ein
// einzelner Fehlschlag bei vorher 75 Prozent sieht dann wie ein Rückfall um 25 Punkte aus, und eine gute Fassung wäre
// nach einem unglücklichen Lauf wieder weg.
//
// Ein prozentualer Abstand taugt dafür aber nicht, sobald die Quote ohnehin niedrig ist: In echter Arbeit liegt der
// Umsetzer bei rund 29 Prozent. Fällt er auf null, sind das 29 Punkte – und doch ist das bei drei Versuchen auch
// einer guten Fassung in fast jedem dritten Fall zuzutrauen. Deshalb entscheidet ein exakter einseitiger Test: Wie
// wahrscheinlich sind höchstens so viele Erfolge, wenn die Änderung gar nichts bewirkt hätte? Erst unter zehn
// Prozent gilt der Rückfall als belegt. Bei niedriger Quote braucht es dafür mehr Versuche (bei 29 Prozent etwa
// sieben Fehlschläge in Folge) – das ist keine Schwäche, sondern der Preis dafür, nichts auf Verdacht zu verwerfen.
// Solange nichts belegt ist, wartet die Messung weiter, statt vorschnell «gehalten» zu sagen.
export const MINDESTVERSUCHE = 3;
export const IRRTUM = 0.1;
export const HOECHSTVERSUCHE = 12;
function binom(n: number, k: number): number { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }
export function rueckfallBelegt(qv: number, erfolge: number, n: number): boolean {
  if (n <= 0 || qv <= 0) return false;
  let p = 0; const bis = Math.min(Math.max(0, Math.round(erfolge)), n);
  for (let k = 0; k <= bis; k++) p += binom(n, k) * Math.pow(qv, k) * Math.pow(1 - qv, n - k);
  return p <= IRRTUM;
}

// Alle gemessenen Versuche über alle Projekte. Der Hüter arbeitet an einer Architektur, die überall läuft; also
// zählt auch die Quote überall.
function alleEintraege(folders: string[]): leiter.Eintrag[] {
  const out: leiter.Eintrag[] = [];
  for (const f of folders) { try { out.push(...leiter.lies(f)); } catch { /* Projekt ohne Messung */ } }
  return out;
}

// Wie erfolgreich arbeiten die Rollen? Grundlage sind die gemessenen Umsetzer-Versuche der Leiter aller Projekte,
// dazu die letzten Urteile der Vorhaben (bestanden / nicht bestanden / ungeprüft) und die wiederkehrenden Fehler.
export function lage(folders: string[]): { versuche: number; quote: number; letzte: { id: string; status: string; urteil: string }[]; ideen: string[] } {
  const es = alleEintraege(folders); const s = leiter.summe(es);
  let letzte: { id: string; status: string; urteil: string }[] = [];
  const ideen: string[] = [];
  for (const f of folders) {
    try {
      const pl = plan.loadPlan(f);
      letzte.push(...pl.items.filter((i) => !i.gruppe && (i.status === 'umgesetzt' || i.status === 'fertig' || i.status === 'verworfen'))
        .map((i) => ({ id: i.id, status: i.status, urteil: i.pruefung?.urteil || 'ohne' })));
    } catch { /* Plan nicht lesbar */ }
    try { for (const e of erfahrung.uebersicht(f, 8)) if (!ideen.includes(e.text)) ideen.push(e.text); } catch { /* keine Erinnerung */ }
  }
  return { versuche: s.versuche, quote: s.quote, letzte: letzte.slice(-10), ideen: ideen.slice(0, 8) };
}

export type Haken = { folders: string[]; post: (t: string) => void; rolle: string; chat: (role: string, messages: any[]) => Promise<string> };

// Nach jedem abgeschlossenen Lauf aufgerufen. Prüft zuerst, ob eine frühere Änderung bewertet werden muss, und
// schlägt sonst nach einer Wartezeit eine neue Änderung vor. Beides höchstens einmal je Lauf und ohne den Lauf zu stören.
export async function nachLauf(h: Haken): Promise<void> {
  try {
    oeffnen(h.folders);
    const st = stand(); st.zaehler += 1;
    // Die Rezepte gelten für alle Projekte; der Hüter greift auf denselben gemeinsamen Satz zu.
    const rezepteDa = werkstatt.angelegt();
    if (st.offen) {
      // Bewertung erst nach drei weiteren abgeschlossenen Läufen: eine Änderung braucht Messdaten, keine Vermutung.
      if (st.zaehler - st.seitAenderung >= 3) await bewerten(h, st);
      schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
      return;
    }
    // Eine Rezeptänderung wird genauso gemessen wie eine Zahl. Fehlt die Werkstatt inzwischen, ist die Messung
    // gegenstandslos und wird still fallen gelassen.
    if (st.offenRezept) {
      if (!rezepteDa) st.offenRezept = null;
      else if (st.zaehler - st.seitAenderung >= 3) await bewerteRezept(h, st);
      schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
      return;
    }
    // Eine übernommene Fassung war noch in der Warteschlange (ein Satz besteht aus mehreren Dateien): jetzt ist die
    // Messung frei, also kommt die nächste an die Reihe. Die Uhr startet erst hier, nicht beim Übernehmen.
    if (rezepteDa && st.warteschlange.length) {
      st.offenRezept = st.warteschlange[0];
      st.warteschlange = st.warteschlange.slice(1);
      st.seitAenderung = st.zaehler;
      schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
      return;
    }
    if (!rezepteDa && st.warteschlange.length) st.warteschlange = [];
    // Die Nebenläufigkeit wird eigens entschieden, nicht nach Erfolgsquote: sie ändert vor allem das Tempo. Damit
    // immer nur eine Sache gleichzeitig in der Schwebe ist, geschieht das nur, wenn keine andere Änderung gemessen wird.
    if (!st.offen && !st.offenRezept) await parallelPruefen(h);
    if (st.zaehler - st.letzterVorschlag < 4) { schreib(standDatei(), JSON.stringify(st, null, 2) + '\n'); return; }
    const l = lage(h.folders);
    if (l.versuche < 3 && l.letzte.length < 2) { schreib(standDatei(), JSON.stringify(st, null, 2) + '\n'); return; }
    st.letzterVorschlag = st.zaehler;
    schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
    await vorschlagen(h, st);
    // Der Vorschlag kann eine Änderung samt offener Messung hinterlassen haben; ohne diesen Schreibvorgang
    // wäre sie nur im Speicher und die Rücknahme nach drei Läufen würde nie greifen.
    schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
  } catch { /* Hüter ist Beiwerk, nie ein Grund zum Anhalten */ }
}

// Die Zahl der gleichzeitigen Umsetzer nach Messung stellen (server/parallel.ts). Sie steht nicht im Katalog des
// Modells, weil sich ihre Wirkung nicht in der Erfolgsquote zeigt, sondern in der Zeit je erledigtem Paket. Ohne
// belastbare Messung passiert nichts – auch das ist eine Entscheidung, und zwar die vorsichtige.
async function parallelPruefen(h: Haken) {
  try {
    const jetzt = wert('umsetzer.parallel');
    const e = parallel.empfehlung(jetzt, obergrenze('umsetzer.parallel'));
    if (e.wert == null || e.wert === jetzt) return;
    const r = stellen('umsetzer.parallel', e.wert, e.grund);
    if (!r.ok) return;
    zeile({ at: new Date().toISOString(), art: 'aenderung', schluessel: 'umsetzer.parallel', alt: r.alt, neu: r.neu, grund: e.grund });
    h.post('🔧 Hüter hat die Nebenläufigkeit nachgemessen und gestellt: ' + r.text + '\n' + e.grund);
  } catch { /* Hüter ist Beiwerk, nie ein Grund zum Anhalten */ }
}

async function bewerten(h: Haken, st: Stand) {
  const o = st.offen!; const es = alleEintraege(h.folders);
  // Nur gleicher Modellstand wird verglichen (Aufgabe 3): sonst sähe ein Modellwechsel wie ein Rückfall der gedrehten
  // Stellschraube aus, und der Hüter nähme eine Zahl zurück, die nichts damit zu tun hat.
  const v = messung.vorNach(es, o.at);
  const nach = v.nach;
  const qn = v.quote; const qv = v.vor.length ? messung.quote(v.vor).quote : o.quoteVorher;
  // Ohne Messdaten wird nichts behauptet: die Änderung bleibt stehen, die Bewertung wartet auf den nächsten Lauf.
  if (nach.length < MINDESTVERSUCHE) { st.seitAenderung = st.zaehler - 1; return; }
  const belegt = rueckfallBelegt(qv, v.erfolge, nach.length);
  if (!belegt && qn < qv - 0.05 && nach.length < HOECHSTVERSUCHE) { st.seitAenderung = st.zaehler - 1; return; }
  if (belegt) {
    const r = stellen(o.schluessel, o.alt, 'Rücknahme durch den Hüter, Erfolg von ' + qv + ' auf ' + qn + ' gefallen');
    zeile({ at: new Date().toISOString(), art: 'zurueckgenommen', schluessel: o.schluessel, alt: o.neu, neu: o.alt, grund: r.text, quoteVorher: qv, quoteNachher: qn, versuche: nach.length });
    h.post('↩ Hüter: ' + (REGLER.find((x) => x.schluessel === o.schluessel)?.name || o.schluessel) + ' wieder auf ' + bezeichnung(o.schluessel, o.alt) + ' zurückgenommen. Die Erfolgsquote fiel von ' + Math.round(qv * 100) + ' auf ' + Math.round(qn * 100) + ' Prozent (' + nach.length + ' Versuche nach der Änderung).');
  } else {
    zeile({ at: new Date().toISOString(), art: 'behalten', schluessel: o.schluessel, alt: o.alt, neu: o.neu, grund: 'Erfolg hielt oder stieg', quoteVorher: qv, quoteNachher: qn, versuche: nach.length });
    h.post('✓ Hüter: ' + (REGLER.find((x) => x.schluessel === o.schluessel)?.name || o.schluessel) + ' bleibt auf ' + bezeichnung(o.schluessel, o.neu) + '. Erfolgsquote ' + Math.round(qv * 100) + ' → ' + Math.round(qn * 100) + ' Prozent (' + nach.length + ' Versuche).');
  }
  st.offen = null; st.seitAenderung = st.zaehler;
}

// Wirkung einer Rezeptänderung: gleiche Regel wie bei den Zahlen. Fällt die Quote der Rolle messbar – mehr, als der
// Zufall bei dieser Zahl von Versuchen erklärt –, springt die Datei auf die vorige Fassung zurück (als neue Fassung,
// der Weg bleibt lesbar). Sonst bleibt sie stehen.
async function bewerteRezept(h: Haken, st: Stand) {
  const o = st.offenRezept!; const es = alleEintraege(h.folders);
  const m = o.rolle;
  // Verglichen wird nur mit Zeilen desselben Modellstands (Aufgabe 3). Ein Ausweichmodell in einem einzelnen Lauf
  // gehörte sonst zur Quote, und die Fassung trüge die Schuld für ein Modell.
  const v = messung.vorNach(es.filter((e) => String(e.rolle || '').replace(/^rolle-/, '') === m), o.at);
  const nach = v.nach;
  if (nach.length < MINDESTVERSUCHE) { st.seitAenderung = st.zaehler - 1; return; }
  // Dauerhafter Modellwechsel: für diesen Stand gibt es noch keine Zeile vor der Änderung. Dann wird nichts
  // verglichen und nichts zurückgenommen; der Hüter sagt es einmal und wartet weiter.
  if (v.neu) {
    if (st.profilGemeldet !== v.referenz) {
      st.profilGemeldet = v.referenz;
      schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
      h.post('🆕 Hüter: neues Profil, noch keine Messung. Die Rolle ' + m + ' läuft unter ' + v.referenz
        + '; die Fassung ' + o.key + ' bleibt stehen, verglichen wird erst mit derselben Modellbesetzung.');
    }
    st.seitAenderung = st.zaehler - 1;
    return;
  }
  const qn = v.quote; const qv = v.vor.length ? messung.quote(v.vor).quote : o.quoteVorher;
  const prozent = (x: number) => Math.round(x * 100);
  const erfolge = v.erfolge;
  const belegt = rueckfallBelegt(qv, erfolge, nach.length);
  // Sieht es schlechter aus, ist aber noch nicht belegt, wird weiter gemessen statt vorschnell entschieden. Nur wenn
  // sich auch nach HOECHSTVERSUCHE Versuchen nichts zeigt, bleibt die Fassung stehen.
  if (!belegt && qn < qv - 0.05 && nach.length < HOECHSTVERSUCHE) { st.seitAenderung = st.zaehler - 1; return; }
  if (belegt) {
    const r = werkstatt.zurueck(o.key, o.von, 'Rücknahme durch den Hüter, Erfolg von ' + prozent(qv) + ' auf ' + prozent(qn) + ' Prozent gefallen');
    werkstatt.beurteilen(o.key, o.nach, { vorher: prozent(qv), nachher: prozent(qn), versuche: nach.length, urteil: 'verschlechtert' });
    zeile({ at: new Date().toISOString(), art: 'zurueckgenommen', rezept: o.key, alt: o.nach, neu: o.von, grund: r.ok ? 'Erfolg der Rolle gefallen' : (r.grund || 'Rücknahme nicht möglich'), quoteVorher: qv, quoteNachher: qn, versuche: nach.length });
    h.post('↩ Hüter: Rezept ' + o.key + ' wieder auf Fassung ' + o.von + ' zurückgenommen. Die Erfolgsquote der Rolle fiel von '
      + prozent(qv) + ' auf ' + prozent(qn) + ' Prozent (' + nach.length + ' Versuche seit der Änderung).');
  } else {
    const besser = qn > qv + 0.05;
    werkstatt.beurteilen(o.key, o.nach, { vorher: prozent(qv), nachher: prozent(qn), versuche: nach.length, urteil: besser ? 'verbessert' : 'gehalten' });
    zeile({ at: new Date().toISOString(), art: 'behalten', rezept: o.key, alt: o.von, neu: o.nach, grund: besser ? 'Erfolg der Rolle gestiegen' : 'Erfolg der Rolle hielt', quoteVorher: qv, quoteNachher: qn, versuche: nach.length });
    h.post('✓ Hüter: Rezept ' + o.key + ' bleibt in Fassung ' + o.nach + '. Erfolgsquote der Rolle '
      + prozent(qv) + ' → ' + prozent(qn) + ' Prozent (' + nach.length + ' Versuche).');
  }
  st.offenRezept = null; st.seitAenderung = st.zaehler;
}

// Eine Rezeptänderung, die der Prüfstand gemessen hat (nicht der Hüter aus Vermutungen): sie wird wie eine eigene
// Änderung behandelt und nach drei echten Läufen nachgemessen. Fällt die Quote der Rolle, nimmt der Hüter sie zurück.
// Damit steht hinter jeder übernommenen Fassung ein gemessenes Ergebnis und eine laufende Kontrolle.
export function merkeFassung(o: { folders: string[]; key: string; von: number; nach: number; rolle: string; grund: string }) {
  try {
    const rollen = alleEintraege(o.folders).filter((e) => String(e.rolle || '').replace(/^rolle-/, '') === o.rolle);
    const qv = quote(rollen.slice(-12));
    const st = stand();
    const eintrag = { key: o.key, von: o.von, nach: o.nach, rolle: o.rolle, at: new Date().toISOString(), quoteVorher: qv, versucheVorher: Math.min(12, rollen.length) };
    // Läuft schon eine Bewertung, wird diese Fassung angestellt: die Uhr der laufenden Messung darf nicht neu starten,
    // sonst verschiebt jede weitere Übernahme das Urteil über die vorige.
    if (st.offenRezept) st.warteschlange = [...st.warteschlange, eintrag].slice(-8);
    else { st.offenRezept = eintrag; st.seitAenderung = st.zaehler; }
    schreib(standDatei(), JSON.stringify(st, null, 2) + '\n');
    zeile({ at: new Date().toISOString(), art: 'vorschlag', rezept: o.key, alt: o.von, neu: o.nach, grund: o.grund, quoteVorher: qv, versuche: rollen.length });
  } catch { /* Hüter ist Beiwerk, nie ein Grund zum Anhalten */ }
}

// Was gerade unter Bewährung steht: die Fassung, die jetzt an echten Läufen gemessen wird, und die, die noch warten.
// Damit sieht man im Prüfstand, dass ein gewonnener Entwurf noch kein Fortschritt ist, sondern eine Behauptung, die
// erst die echte Arbeit bestätigen muss.
export function bewaehrung(): { jetzt: OffenRezept | null; wartend: OffenRezept[] } {
  try { const s = stand(); return { jetzt: s.offenRezept, wartend: s.warteschlange }; } catch { return { jetzt: null, wartend: [] }; }
}

// Welches Rezept gehört zur schwächsten Rolle? Die Datei mit dem passenden goose_model und der niedrigsten Quote
// bei mindestens zwei Versuchen. Nur Rezepte mit instructions-Block kommen in Frage; das Hauptrezept (der Verteiler,
// der selbst nichts umsetzt) zuletzt.
function schwaechstesRezept(es: leiter.Eintrag[]) {
  const rollen = leiter.summe(es).zeilen.filter((z) => z.versuche >= 2);
  if (!rollen.length) return null;
  const schlecht = [...rollen].sort((a, b) => a.quote - b.quote)[0];
  const alle = werkstatt.dateien().map((d) => ({ key: d.key, text: d.text, anweisung: werkstatt.anweisung(d.text) }))
    .filter((x) => x.anweisung && x.anweisung.length > 160);
  const passend = alle.filter((x) => {
    const m = (/^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(x.text) || [])[1] || '';
    return m.replace(/^rolle-/, '') === schlecht.rolle;
  }).sort((a, b) => Number(a.key.includes('hauptrezept')) - Number(b.key.includes('hauptrezept')));
  const r = passend[0]; if (!r) return null;
  const model = (/^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(r.text) || [])[1] || '';
  return { key: r.key, text: r.text, anweisung: r.anweisung!, modell: model, rolle: schlecht.rolle, quote: schlecht.quote, versuche: schlecht.versuche };
}

// Zu welcher Rolle gehört eine Rezeptdatei? Steht im Kopf der Datei (goose_model).
export function rolleVon(key: string): string {
  const t = werkstatt.lies(key) || '';
  const m = (/^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(t) || [])[1] || '';
  return m.replace(/^rolle-/, '');
}

async function vorschlagen(h: Haken, st: Stand) {
  const l = lage(h.folders); const reg = werte().filter((r) => !r.ruht); const es = alleEintraege(h.folders);
  const letzte = erfahrung.eintraege(h.folders[0] || '').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const bisher = (() => { try { return fs.readFileSync(evoDatei(), 'utf8').split(/\r?\n/).filter(Boolean).slice(-6).join('\n'); } catch { return ''; } })();
  // Zweite Stellschraube: die Anweisungen eines Rezepts. Sie ist nur im Spiel, wenn die Werkstatt angelegt ist, der
  // Schalter in der Werkstatt an ist und in den letzten Änderungen kein Rezept war. Sonst dreht der Hüter nur noch
  // an Texten, und niemand kann mehr sagen, was gewirkt hat.
  const rezeptErlaubt = werkstatt.angelegt() && werkstatt.hueterRezepte() && !/\"rezept\"/.test(bisher);
  const rz = rezeptErlaubt ? schwaechstesRezept(es) : null;
  const system = 'Du bist der Hüter einer Agentenarchitektur (Planer, Umsetzer, Prüfer). Du arbeitest nicht an Vorhaben, '
    + 'sondern an der Ursache wiederkehrender Fehler. Du bekommst: die Erinnerung an konkrete Fehler, die gemessene '
    + 'Erfolgsquote je Rolle und Modell, die letzten Urteile der Vorhaben und die erlaubten Stellschrauben mit Grenzen. '
    + 'Aufgabe: benenne EINE Ursache, die mehrfach Schaden angerichtet hat, und drehe genau EINE Stellschraube, von der du '
    + 'eine Verbesserung erwartest. Keine Symptomreparatur, keine Änderung ohne erkennbaren Zusammenhang mit den Daten. '
    + 'Passt keine Stellschraube, dann ändere nichts und beschreibe stattdessen einen Vorschlag für den Menschen. '
    + (rz ? 'Als zweite Stellschraube darfst du die Anweisungen des unten gezeigten Rezepts umschreiben. Nimm sie nur, wenn '
      + 'der Fehler erkennbar aus der Formulierung folgt (zum Beispiel eine Prüfregel, die nicht verlangt wird, oder ein '
      + 'Schritt, der fehlt). Schreibe die Anweisung vollständig und knapp, ohne neue Werkzeuge, ohne Aufweichen der Regeln; '
      + 'der Satz zu Commit und Push muss stehen bleiben. ' : '')
    + 'Antworte ausschließlich mit JSON: {"beobachtung":"...","hypothese":"...","aenderung":{"schluessel":"...","wert":0,"warum":"..."} oder null,'
    + (rz ? '"rezept":{"key":"' + rz.key + '","anweisung":"..."} oder null,' : '')
    + '"vorschlag":"..." oder null}. '
    + 'Der Wert muss eine ganze Zahl innerhalb der Grenzen sein und sich vom jetzigen Wert unterscheiden.';
  // Bei den Aufbau-Stufen ist die Zahl allein nicht zu verstehen: 0 heißt «die Messung entscheidet», 1 bis 4 sind
  // Rollenfolgen. Ohne diese Übersetzung müsste der Hüter raten, was «3» bedeutet, und würde Rollen nach Gefühl
  // abschalten statt nach Messung.
  const stufen = (r: Regler) => (r.namen && r.namen.length ? ' Stufen: ' + r.namen.map((n, i) => i + '=' + n).join(', ') + '.' : '');
  const user = 'Erlaubte Stellschrauben (schluessel · jetzt · min · max · Zweck):\n'
    + reg.map((r) => r.schluessel + ' · ' + r.wert + ' · ' + r.min + ' · ' + r.max + ' · ' + r.zweck + stufen(r)).join('\n')
    + '\n\nErfolgsquote der Umsetzer-Stufen (Versuche, Erfolge, Runden bis Erfolg):\n'
    + (leiter.summe(es).zeilen.map((z) => z.rolle + '/' + z.modell + ': ' + z.versuche + ' Versuche, ' + z.erfolge + ' Erfolge, ' + z.rundenBisErfolg + ' Runden bis Erfolg, ' + z.tokens + ' Tokens je Runde').join('\n') || 'noch keine Messung')
    + '\n\nLetzte Urteile: ' + (l.letzte.map((x) => x.id + ' ' + x.status + ' ' + x.urteil).join('; ') || 'noch keine')
    + '\n\nErinnerung an Fehler:\n' + (letzte.map((e) => '- [' + e.art + (e.mal > 1 ? ' ×' + e.mal : '') + '] ' + (e.regel || e.ursache)).join('\n') || 'keine')
    + (bisher ? '\n\nBisherige Änderungen (neueste zuletzt):\n' + bisher : '')
    + (rz ? '\n\nRezept der schwächsten Rolle (' + rz.key + ', ' + rz.rolle + ': ' + Math.round(rz.quote * 100) + ' Prozent Erfolg bei '
      + rz.versuche + ' gemessenen Versuchen). Nur der folgende Anweisungsblock darf sich ändern, höchstens eineinhalbmal so lang:\n---\n' + rz.anweisung.slice(0, 4500) + '\n---' : '');
  let roh = '';
  try { roh = await h.chat(h.rolle, [{ role: 'system', content: system }, { role: 'user', content: user }]); }
  catch { return; }
  const j = (() => { const t = String(roh || '').replace(/```(?:json)?/gi, ''); const a = t.indexOf('{'); const b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } })();
  if (!j || typeof j !== 'object') return;
  const beobachtung = String(j.beobachtung || '').slice(0, 400); const hypothese = String(j.hypothese || '').slice(0, 400);
  const a = j.aenderung;
  if (a && typeof a === 'object' && a.schluessel) {
    const r = REGLER.find((x) => x.schluessel === String(a.schluessel));
    if (r) {
      const alt = wert(r.schluessel);
      const res = stellen(r.schluessel, Number(a.wert), String(a.warum || hypothese || beobachtung).slice(0, 300));
      if (res.ok && res.alt != null && res.neu != null) {
        const vor = es.slice(-12); const qv = quote(vor);
        st.offen = { schluessel: r.schluessel, alt: res.alt, neu: res.neu, at: new Date().toISOString(), quoteVorher: qv, versucheVorher: vor.length };
        st.seitAenderung = st.zaehler;
        zeile({ at: new Date().toISOString(), art: 'vorschlag', schluessel: r.schluessel, alt: res.alt, neu: res.neu, grund: res.text, quoteVorher: qv, versuche: vor.length });
        h.post('🔧 Hüter hat nachgesehen und eine Stellschraube gedreht: ' + res.text + '\nBeobachtung: ' + (beobachtung || '—') + '\nErwartung: ' + (hypothese || '—')
          + '\nNach drei weiteren Läufen wird gemessen, ob es besser wurde; wird es schlechter, nimmt der Hüter die Änderung selbst zurück.');
        return;
      }
      zeile({ at: new Date().toISOString(), art: 'verworfen', schluessel: r.schluessel, grund: res.text });
    }
  }
  // Rezeptanweisung: nur der Block instructions wird ersetzt, die Struktur der Datei bleibt. Die Prüfung in
  // server/werkstatt.ts entscheidet danach, ob die Änderung überhaupt zulässig ist (Struktur, Länge, Hausregeln).
  if (rz && j.rezept && typeof j.rezept === 'object' && String(j.rezept.key || '') === rz.key) {
    const altAnw = rz.anweisung;
    let neuAnw = String(j.rezept.anweisung || '').replace(/\r\n/g, '\n').trim();
    // Die Hausregel zu Commit und Push ist keine Textform, sondern eine Grenze: fehlt sie in der neuen Fassung,
    // wird sie angehängt, statt die ganze Änderung zu verwerfen.
    const hausregel = 'Commit, Merge und Push übernimmt die Anwendung, führe sie nicht aus.';
    if (altAnw.includes(hausregel) && !neuAnw.includes(hausregel)) neuAnw = neuAnw + '\n' + hausregel;
    if (neuAnw.length >= 120 && neuAnw.length <= 8000 && neuAnw !== altAnw && neuAnw.length < altAnw.length * 1.6) {
      const neuText = werkstatt.setzeAnweisung(rz.text, neuAnw);
      const res = werkstatt.schreiben(rz.key, neuText, { grund: (beobachtung || hypothese || 'Anweisung nachgeschärft').slice(0, 300), art: 'hueter' });
      if (res.ok && res.von != null && res.nach != null) {
        const vor = es.filter((e) => String(e.rolle || '').replace(/^rolle-/, '') === rz.rolle).slice(-12); const qv = quote(vor);
        st.offenRezept = { key: rz.key, von: res.von, nach: res.nach, rolle: rz.rolle, at: new Date().toISOString(), quoteVorher: qv, versucheVorher: vor.length };
        st.seitAenderung = st.zaehler;
        zeile({ at: new Date().toISOString(), art: 'vorschlag', rezept: rz.key, alt: res.von, neu: res.nach, grund: 'Anweisung geändert: ' + (beobachtung || '').slice(0, 200), quoteVorher: qv, versuche: vor.length });
        h.post('🔧 Hüter hat nachgesehen und die Anweisung von ' + rz.key + ' geändert (Fassung ' + res.von + ' → ' + res.nach + ', '
          + res.delta!.plus + ' Zeilen dazu, ' + res.delta!.minus + ' weg).\nBeobachtung: ' + (beobachtung || '—') + '\nErwartung: ' + (hypothese || '—')
          + '\nNach drei weiteren Läufen wird die Erfolgsquote der Rolle verglichen; wird es schlechter, springt die Datei zurück.');
        return;
      }
      zeile({ at: new Date().toISOString(), art: 'verworfen', rezept: rz.key, grund: res.grund || 'Änderung nicht übernommen' });
    }
  }
  const v = String(j.vorschlag || '').trim();
  if (v) {
    try {
      fs.mkdirSync(ordner(), { recursive: true });
      fs.appendFileSync(vorschlagDatei(), '\n## ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + '\n' + (beobachtung ? 'Beobachtung: ' + beobachtung + '\n' : '') + (hypothese ? 'Hypothese: ' + hypothese + '\n' : '') + 'Vorschlag: ' + v.slice(0, 1200) + '\n', 'utf8');
    } catch { /* */ }
    zeile({ at: new Date().toISOString(), art: 'vorschlag', grund: v.slice(0, 300) });
    h.post('📝 Hüter: keine Stellschraube passt, deshalb ein Vorschlag für dich (steht in data/werkstatt/hueter/vorschlaege.md):\n' + v.slice(0, 600));
  }
}
