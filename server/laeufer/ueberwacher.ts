// Überwacher: ein zweites Modell, das von aussen auf einen stockenden Lauf sieht.
// Er greift nicht in den Code und nicht in den Arbeitsordner. Er liest Beschreibung und Abnahmekriterien des Vorhabens,
// den Arbeitsverlauf, das Ende des Laufprotokolls, den Paketstand und den Grund des Anhaltens. Daraus beantwortet er zwei
// Fragen: Ist das Vorhaben so, wie es dasteht, überhaupt erfüllbar – und wenn nicht, woran liegt es (Auftrag, Kriterien,
// Umsetzer, Prüfer, Plan, Umgebung)? Danach gibt er genau eine Folge: nachbessern, anders, liegen lassen oder den Prüfer
// für dieses eine Vorhaben abschalten.
// «nachbessern» und «anders» laufen über den vorhandenen Revisionskanal des Planers (c.revision), den schon die Eskalation
// benutzt. Bei «liegen» beurteilt er zusätzlich die Nachfolger: baut ein späteres Vorhaben darauf auf, wird es mitgesperrt,
// damit niemand auf einer kaputten Grundlage weiterbaut. Fehler hier dürfen den Lauf nie anhalten.
import fs from 'node:fs';
import path from 'node:path';
import * as planner from '../planner.ts';
import * as lage from './ueberwacherlage.ts';
import type { Haupt } from '../main.ts';
import { konfig } from '../pruefung.ts';

const AUSZUG = 6000; // Zeichen Verlauf, die das Modell sieht
// Der Überwacher steht selbst vor demselben Risiko wie der Lauf: ein Modellaufruf, der nie antwortet. Damit aus dem
// Nachdenken kein zweiter stiller Hänger wird, hat sein Aufruf eine feste Frist. Läuft sie ab, gilt das bisherige Verhalten.
export const FRIST = 4 * 60000;
// Fälle, in denen kein Nachdenken hilft: da gilt sofort das bisherige Verhalten (anhalten oder liegen lassen). Dazu
// gehören fehlende Werkzeuge und Zugänge und Fehler der App selbst (ein Absturz im eigenen Code ist keine Planungsfrage).
const HOFFNUNGSLOS = /agentctl\.py nicht gefunden|agentctl liegt nicht im Projektordner|LiteLLM nicht erreichbar|Kein LiteLLM Hauptschl|Datenbank|SQLITE|Cannot find module|ENOENT|EACCES|Cannot read propert|is not a function/i;

export type Art = 'nachbessern' | 'anders' | 'liegen' | 'abschalten' | 'pruefung';
// Eine Änderung an der Prüfung selbst (nicht an der Arbeit): Befehle und Zeitgrenze in plan/pruefung.json, Wortlaut einzelner
// Kriterien. Sie macht ein Vorhaben prüfbar, ohne den Anspruch an das Ergebnis zu senken.
export type Aenderung = { kommandos?: string[]; timeoutSec?: number; kriterien?: { k: string; text: string }[] };
// Ein Fall, in dem der Prüfer das letzte Wort gehabt hat. Nur dort darf der Überwacher ihn abschalten: sonst wäre
// «abschalten» ein Freibrief, an einer echten Lücke vorbeizukommen.
const PRUEFERFALL = /prüfer sieht abnahmekriterien|pruefer sieht abnahmekriterien|prüfer.*nicht erfüllt|pruefer.*nicht erfuellt/i;
export type Ebene = 'auftrag' | 'kriterien' | 'pruefer' | 'umsetzer' | 'plan' | 'vorhaben' | 'umgebung';
export const EBENEN: Record<Ebene, string> = {
  auftrag: 'Auftrag an den Umsetzer', kriterien: 'Abnahmekriterien', pruefer: 'Prüfer', umsetzer: 'Umsetzer',
  plan: 'Plan und Zuschnitt', vorhaben: 'das Vorhaben selbst', umgebung: 'Umgebung',
};
// Was mit dem Rest der Reihe geschieht, wenn ein Vorhaben liegen bleibt.
export type Folge = { weiter: boolean; betroffen: string[]; begruendung: string };
export type Urteil = { art: Art; ebene: Ebene; diagnose: string; revision: string; sicherheit: string; folge: Folge; pruefung?: Aenderung };

// Der Schalter im Automodus-Menü. Ohne ihn verhält sich der Lauf wie bisher.
// Gespeichert wird 'on'/'off' (siehe PUT /api/settings), deshalb hier genau darauf prüfen.
export const AN_WERT = 'on';
export const an = (haupt: Haupt) => haupt.db.getSetting('ueberwacher') === AN_WERT;
// Lohnt sich ein Blick? Bei Umgebungsfehlern nicht: die Antwort des Modells wäre «die Umgebung ist kaputt».
export const sinnvoll = (why: string) => !!String(why || '').trim() && !HOFFNUNGSLOS.test(String(why));

// Die Rolle des Überwachers: eigene Rolle, wenn es sie gibt; sonst die stärkste vorhandene. Er muss Ursachen benennen,
// deshalb ein denkfähiges Modell. Kein neuer Zugang nötig.
function rolleFuer(roles: { name: string }[]): string {
  for (const n of ['rolle-ueberwacher', 'rolle-pruefer', 'rolle-planer']) if (roles.some((r) => r.name === n)) return n;
  return roles[0]?.name || '';
}

function letzteZeilen(datei: string, max: number): string[] {
  try { return fs.readFileSync(datei, 'utf8').split(/\r?\n/).slice(-max); } catch { return []; }
}

// Der Verlauf als lesbarer Auszug. Die letzten Zeilen sind die nächsten am Fehler, deshalb von hinten genommen.
function verlaufAuszug(folder: string): string {
  const zeilen: string[] = [];
  for (const ln of letzteZeilen(path.join(folder, 'plan', 'lauf', 'verlauf.jsonl'), 500)) {
    if (!ln.trim()) continue;
    try { const ev = JSON.parse(ln); const t = String(ev?.content?.text || '').replace(/\s+/g, ' ').trim(); if (t) zeilen.push(t.slice(0, 240)); } catch { /* alte Zeile */ }
  }
  let text = '';
  for (let i = zeilen.length - 1; i >= 0; i--) { if (text.length + zeilen[i].length > AUSZUG) break; text = zeilen[i] + '\n' + text; }
  return text.trim();
}

// Das Ende des Laufprotokolls: dort steht die echte Fehlermeldung des Werkzeugs, nicht die Zusammenfassung.
function protokollAuszug(folder: string, itemId: string): string {
  const z = letzteZeilen(path.join(folder, 'plan', 'lauf', itemId + '.log'), 400).filter((l) => l.trim());
  return z.slice(-40).join('\n').slice(-4000);
}

// Der Stand der Pakete: welche sind erledigt, welche hängen, wie oft sie schon versucht wurden.
function standAuszug(folder: string): string {
  try {
    const st = JSON.parse(fs.readFileSync(path.join(folder, 'plan', 'state.json'), 'utf8'));
    const p = Array.isArray(st?.pakete) ? st.pakete : [];
    return p.map((x: any) => '- ' + x.id + ' [' + String(x.status || '?') + (Number(x.versuch) > 1 ? ', Versuch ' + x.versuch : '') + '] ' + String(x.ziel || '').replace(/\s+/g, ' ').slice(0, 120)).join('\n');
  } catch { return ''; }
}

const SYSTEM = [
  'Du bist der Überwacher eines automatischen Ablaufs. Ein Vorhaben sollte ohne Rückfragen durchlaufen und ist stehen geblieben. Du siehst von außen auf den Verlauf und stellst die Ferndiagnose.',
  'Du arbeitest nicht am Code, du änderst keine Dateien und du gibst keinen Code aus. Du sagst, wo der Fehler sitzt und wie es weitergehen soll.',
  'Erste Frage: Ist das Vorhaben so, wie es dasteht, überhaupt erfüllbar? Widersprechen sich Ziel, Grenzen und Abnahmekriterien? Verlangt ein Kriterium etwas, das laut Grenzen ausdrücklich nicht dazugehört? Ist ein Kriterium so unbestimmt, dass niemand es prüfen kann? Dann sitzt der Fehler in den Kriterien. Das ist kein Grund, das Vorhaben liegen zu lassen: du korrigierst den Wortlaut des betroffenen Kriteriums mit art «pruefung». Du senkst dabei nie den Anspruch an das Ergebnis, du machst nur das Kriterium eindeutig und prüfbar. Die Kette läuft dann geprüft weiter.',
  'Zweite Frage: Wo sitzt der Fehler? auftrag = die Anweisung ist mehrdeutig, zu groß oder lässt eine Annahme offen; umsetzer = er hat etwas anderes gebaut oder eine Vorgabe ignoriert; pruefer = er beanstandet etwas, das im Verlauf nachweisbar da ist, oder er besteht auf etwas, das nie gefordert war; plan = Reihenfolge, fehlende Abhängigkeit, Paket zu groß; umgebung = Werkzeug, Zugang, Absturz; vorhaben = das Vorhaben ist in dieser Form nicht sinnvoll.',
  'Belege deine Diagnose mit einer Stelle aus dem Verlauf oder dem Protokoll (Fehlermeldung, Stille, derselbe Fehler zweimal, Abweichung zwischen Kriterium und Ergebnis). Ohne Beleg ist es eine Vermutung, und eine Vermutung ist kein Eingriff.',
  'Dritte Frage: Was folgt? nachbessern = eine kleine Korrektur am Auftrag (fehlender Schritt, falscher Prüfbefehl, Annahme festhalten, schon Gebautes nicht noch einmal bauen). anders = anderer Zuschnitt oder anderer Weg (Paket kleiner schneiden, Reihenfolge ändern, Teil weglassen und später bauen). liegen = das Vorhaben kann so nicht weiterlaufen.',
  'Vierte Möglichkeit: pruefung. Sie ist für den häufigsten Fall im Nachtbetrieb da: die Arbeit ist offenbar da, aber die Prüfung selbst ist das Hindernis. Etwa die Zeitgrenze der maschinellen Prüfung ist zu kurz für alle Prüfskripte zusammen («Zeitgrenze von N s überschritten», ohne inhaltlichen Fehler), ein Befehl läuft in dieser Umgebung nicht (not found, exit 127, falscher Pfad), ein Befehl prüft etwas anderes als das Kriterium verlangt, oder ein Kriterium ist so formuliert, dass es sich nicht prüfen lässt. Dann änderst du die Prüfung: «kommandos» ersetzt die Befehle der maschinellen Prüfung (höchstens sechs, jeder muss einzeln laufen und bei Erfolg Exit 0 liefern), «timeoutSec» setzt die Zeitgrenze je Befehl (höchstens 900), «kriterien» ersetzt den Wortlaut einzelner Kriterien. Das Vorhaben wird danach nicht neu gebaut, nur neu geprüft.',
  'Grenzen für «pruefung»: Der Anspruch an das Ergebnis bleibt gleich streng. Du ersetzt einen Befehl nur durch einen, der dasselbe oder mehr prüft (zum Beispiel alle Prüfskripte parallel statt nacheinander), du löschst keine Kriterien, du schwächst keines ab, du schaltest keine Prüfung ab. Fehlt die Arbeit oder ist ein Kriterium inhaltlich nicht erfüllt, heißt die Antwort nachbessern. Stütze jede Änderung auf einen Beleg aus dem Verlauf oder auf die Zahlen der Prüfung.',
  'Der Prüfer darf nie ausgeschaltet werden und nichts darf ungeprüft in den Hauptzweig kommen. Ist die Prüfung das Hindernis, änderst du sie, damit sie läuft, statt an ihr vorbeizugehen.',
  'Die Prüfbefehle sind getrennte Einträge der Liste, jeder läuft in einer eigenen Shell. Was zwischen ihnen steht, ist nur Darstellung und nie ein Syntaxfehler; ändere Befehle nie aus diesem Grund. Ein Prüfskript, das «fail Kn» meldet, scheitert mit Absicht, solange ein Kriterium nicht erfüllt ist. Die Prüfung besteht erst, wenn alle Kriterien «ok» melden; ein Rat wie «committen, auch wenn fail» führt deshalb zu keinem Ergebnis. Meldet das Protokoll «output-token limit», wurde die Antwort des Umsetzers mitten im Code abgeschnitten: Dann ist der Auftrag für eine Antwort zu groß, und du schneidest ihn in Schritte, die je eine neue Datei unter 120 Zeilen anlegen, und verlangst, dass die Kriterien erst im letzten Schritt alle «ok» sein müssen.',
  'Wenn du «liegen» sagst, beurteile die Nachfolger: Baue nicht auf einer kaputten Grundlage weiter. Bauen spätere Vorhaben nachweislich auf diesem auf und ergeben ohne es keinen Sinn, dann setze weiter auf false und nenne ihre Nummern in betroffen. Sind sie unabhängig, setze weiter auf true. Liegen ist der letzte Ausweg. Bevor du es sagst, frage dich, ob eine Änderung der Prüfung (art «pruefung») oder des Auftrags das Vorhaben prüfbar macht: ein Vorhaben wegen eines Prüfproblems zurückzustellen, das sich beheben lässt, hält die ganze Kette auf und ist falsch. Nur wenn das Vorhaben selbst sinnlos oder unlösbar ist, bleibt es liegen. Im Zweifel sperren, nicht durchwinken.',
  'Du darfst so oft eingreifen, wie du eine neue Ursache mit einem neuen Beleg benennen kannst. Ist dein Rat derselbe wie beim letzten Mal, war er wirkungslos, sonst stünde der Lauf nicht wieder hier: dann bleibt das Vorhaben liegen.',
  'Antworte ausschließlich mit JSON in dieser Form: {"art":"nachbessern"|"anders"|"liegen"|"pruefung","ebene":"auftrag"|"kriterien"|"pruefer"|"umsetzer"|"plan"|"vorhaben"|"umgebung","diagnose":"zwei bis vier Sätze, was schiefgeht und woran du es siehst","revision":"die Anweisung an den Planer; bei «pruefung» stattdessen, warum die Änderung nötig ist und warum der Anspruch an das Ergebnis derselbe bleibt, zwei bis drei Sätze, kein Code, keine erfundenen Dateinamen. Das Feld pruefung steht nur bei art «pruefung», alle drei Teile darin sind optional, mindestens einer ist nötig","sicherheit":"hoch"|"mittel"|"niedrig","pruefung":{"kommandos":["Befehl"],"timeoutSec":900,"kriterien":[{"k":"K6","text":"neuer Wortlaut des Kriteriums"}]},"nachfolger":{"weiter":true|false,"betroffen":["v-7"],"begruendung":"ein Satz"}}',
  'Regeln: diagnose nennt das beobachtete Zeichen, nicht nur eine Vermutung. revision ist eine Aufforderung an den Planer in einfachem Deutsch und bleibt bei art «liegen» leer. Erfinde keine Dateien, Pakete, Befehle oder Nummern, die im Auszug nicht vorkommen. nachfolger.betroffen enthält nur Nummern aus der Liste der Nachfolger.',
].join('\n');

// Die maschinelle Prüfung des Projekts in einer Zeile, damit das Modell sieht, woran die Prüfung hängt.
// Jeder Befehl steht auf eigener Zeile mit Nummer: Ein Trennzeichen zwischen den Befehlen sah das Modell früher für Teil des
// Befehls an («;;» galt ihm als Syntaxfehler der Prüfung, fünf falsche Ratschläge).
export function pruefungText(folder: string): string {
  try {
    const k = konfig(folder);
    if (!k.kommandos.length) return '(keine maschinelle Prüfung eingerichtet)';
    return 'Die Prüfung besteht aus ' + k.kommandos.length + ' getrennten Befehlen. Jeder läuft für sich in einer eigenen Shell («sh -c»), sie werden nicht verkettet. Zeitgrenze je Befehl: ' + k.timeoutSec + ' s.\n' + k.kommandos.map((x, i) => 'Befehl ' + (i + 1) + ': ' + x).join('\n');
  } catch { return '(unlesbar)'; }
}

// Liest und bereinigt die Änderung der Prüfung aus dem Urteil des Modells; ohne brauchbaren Teil gibt es nichts.
export function pruefungLesen(roh: any): Aenderung | undefined {
  if (!roh || typeof roh !== 'object') return undefined;
  const a: Aenderung = {};
  if (Array.isArray(roh.kommandos)) {
    const k = roh.kommandos.map((x: any) => String(x ?? '').replace(/\s+$/, '').trim()).filter((x: string) => x && x.length <= 800).slice(0, 6);
    if (k.length) a.kommandos = k;
  }
  const z = Number(roh.timeoutSec);
  if (Number.isFinite(z) && z > 0) a.timeoutSec = Math.min(900, Math.max(10, Math.round(z)));
  if (Array.isArray(roh.kriterien)) {
    const kr = roh.kriterien.map((x: any) => ({ k: String(x?.k ?? '').trim().toUpperCase(), text: String(x?.text ?? '').replace(/\s+/g, ' ').trim() }))
      .filter((x: { k: string; text: string }) => /^K\d{1,3}$/.test(x.k) && x.text.length >= 10 && x.text.length <= 900).slice(0, 8);
    if (kr.length) a.kriterien = kr;
  }
  return a.kommandos || a.timeoutSec || a.kriterien ? a : undefined;
}

// Fester Fall ohne Modell: die maschinelle Prüfung ist an ihrer Zeitgrenze gescheitert, nicht an einem Fehler. Dann wird die
// Grenze angehoben (bis 900 s, so viel erlaubt die Prüfung), statt die Arbeit noch einmal zu bauen oder liegen zu lassen.
export function zeitgrenzeAnheben(folder: string, why: string): number | null {
  const m = /Zeitgrenze von (\d+) s überschritten/.exec(String(why || ''));
  if (!m) return null;
  let aktuell = 0; try { aktuell = konfig(folder).timeoutSec; } catch { return null; }
  const von = Math.max(Number(m[1]) || 0, aktuell);
  if (von >= 900) return null;
  return Math.min(900, Math.max(von + 120, Math.round(von * 1.5)));
}

// Ein Modellaufruf mit Frist: antwortet er nicht, gilt der Eingriff als nicht zustande gekommen.
function mitFrist<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms).unref?.())]);
}

export async function befragen(haupt: Haupt, folder: string, titel: string, itemId: string, why: string, stille?: string, letzte?: string, nr = 1, fristMs = FRIST): Promise<Urteil | null> {
  const cx = await haupt.plannerContext(); const rolle = rolleFuer(cx.roles); if (!rolle) return null;
  const nf = lage.nachfolger(folder, itemId);
  // Nur wenn der Prüfer der Anlass war, steht ihm das Abschalten offen. Sonst wäre es ein Freibrief.
  // Standard: der Ueberwacher darf den Pruefer NICHT abschalten, sonst wird Arbeit ohne Pruefung in den Hauptzweig
  // uebernommen (so geschehen bei Nr. 55 und Nr. 67 wegen der Zeitgrenze). Erst die Einstellung
  // ueberwacherDarfPrueferAus auf on erlaubt es wieder; ohne sie bleibt es beim Nachbessern und dann beim Liegenlassen.
  const darfAbschalten = PRUEFERFALL.test(String(why || '')) && haupt.db.getSetting('ueberwacherDarfPrueferAus') === 'on';
  const teile = [
    'Vorhaben: ' + titel,
    nr > 1 ? 'Das ist dein ' + nr + '. Blick auf dieses Vorhaben.' : '',
    'Grund des Anhaltens: ' + why,
    'So ist die maschinelle Prüfung dieses Projekts eingerichtet (plan/pruefung.json): ' + pruefungText(folder),
    darfAbschalten ? 'Hier hat der Prüfer das letzte Wort gehabt: du darfst ihn für dieses eine Vorhaben abschalten, wenn sein Urteil nachweislich falsch ist. Prüfe dafür zuerst, ob die bemängelte Stelle im Verlauf belegt ist.' : '',
    stille ? 'Beobachtung: ' + stille : '',
    letzte ? 'Dein früherer Eingriff bei diesem Vorhaben (er hat nicht geholfen): ' + letzte : '',
    'Beschreibung und Abnahmekriterien des Vorhabens:\n' + (lage.beschreibung(folder, itemId) || '(keine Beschreibung gefunden)'),
    'Was danach darauf aufbaut:\n' + lage.text(nf),
    'Stand der Pakete:\n' + (standAuszug(folder) || '(kein Stand geschrieben)'),
    'Letzte Schritte im Arbeitsverlauf (älteste zuerst):\n' + (verlaufAuszug(folder) || '(leer)'),
    'Ende des Laufprotokolls:\n' + (protokollAuszug(folder, itemId) || '(leer)'),
  ].filter(Boolean);
  let antwort: string | null = '';
  try { antwort = await mitFrist(haupt.plannerChat(cx.key, rolle, [{ role: 'system', content: SYSTEM }, { role: 'user', content: teile.join('\n\n') }], true), fristMs); }
  catch { return null; }
  if (typeof antwort !== 'string') return null;
  return deuten(planner.extractJson(antwort), lage.bekannte(nf), darfAbschalten);
}

// Das Urteil lesen. Fehlt die Diagnose oder bei «nachbessern» die Anweisung, ist das Urteil unbrauchbar: dann gilt
// das bisherige Verhalten und nicht eine halbe Anweisung. Betroffene Nachfolger werden auf bekannte Nummern begrenzt;
// nennt das Modell keine, gilt im Zweifel «sperren» statt «durchwinken».
export function deuten(j: any, erlaubt: string[] = [], darfAbschalten = false): Urteil | null {
  const roh = String(j?.art || '').toLowerCase();
  const diagnose = String(j?.diagnose || '').replace(/\s+/g, ' ').trim().slice(0, 700);
  const revision = String(j?.revision || j?.anweisung || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  // «anders» heißt: der Zuschnitt des Pakets ändert sich. Sagt das Modell nur «teile kleiner», ist das derselbe Fall,
  // auch wenn das Feld art leer bleibt. Eine ausdrückliche andere Angabe wird nicht überstimmt.
  const zerleg = /teil|kleiner|aufteil|zerleg|schneid|umweg/.test(revision.toLowerCase());
  // Den Prüfer abschalten: nur im Prüferfall. Sonst fällt das Urteil auf «nachbessern» zurück, damit «abschalten»
  // niemals als Freibrief wirkt. Der Text bleibt als Anweisung brauchbar.
  const willAus = /abschalt|ausschalt|überstimm|ueberstimm|prüfer.*\baus\b|pruefer.*\baus\b/.test(roh);
  const aend = pruefungLesen(j?.pruefung);
  const willPruefung = !!aend && /^pr(ue|ü)fung|pr(ue|ü)f.*(anpass|änder|aender)|kriterien/.test(roh);
  const art: Art = willPruefung ? 'pruefung' : willAus && darfAbschalten ? 'abschalten'
    : /liegen|aufgeben|zurück|zurueck|stop/.test(roh) ? 'liegen'
      : /anders|neu|umweg/.test(roh) || (!roh && zerleg) ? 'anders' : 'nachbessern';
  const ebeneRoh = String(j?.ebene || '').toLowerCase();
  const ebene = (Object.keys(EBENEN) as Ebene[]).includes(ebeneRoh as Ebene) ? ebeneRoh as Ebene : 'auftrag';
  const sicherheit = String(j?.sicherheit || '').trim().slice(0, 20);
  if (diagnose.length < 10) return null;
  if (art !== 'liegen' && revision.length < 20) return null;
  const nf = j?.nachfolger || j?.folgen || {};
  const genannt = (Array.isArray(nf.betroffen) ? nf.betroffen : []).map((x: any) => String(x)).filter((x: string) => erlaubt.includes(x));
  const entschieden = typeof nf.weiter === 'boolean' ? nf.weiter : null;
  const weiter = entschieden === null ? erlaubt.length === 0 : entschieden;
  const betroffen = weiter ? [] : (genannt.length ? genannt : erlaubt);
  const folge: Folge = { weiter, betroffen, begruendung: String(nf.begruendung || '').replace(/\s+/g, ' ').trim().slice(0, 400) };
  return { art, ebene, diagnose, revision, sicherheit, folge, ...(art === 'pruefung' ? { pruefung: aend } : {}) };
}

// Zwei Ratschläge sind derselbe, wenn sie fast dieselben Wörter benutzen. Derselbe Rat noch einmal ist kein neuer
// Versuch, sondern der Beweis, dass es so nicht geht.
export function gleich(a: string, b: string): boolean {
  const w = (t: string) => new Set(String(t || '').toLowerCase().match(/[a-zäöüß0-9]{4,}/g) || []);
  const A = w(a), B = w(b);
  if (!A.size || !B.size) return false;
  let gemeinsam = 0;
  for (const x of A) if (B.has(x)) gemeinsam++;
  return gemeinsam / Math.min(A.size, B.size) >= 0.8;
}

export type Umgebung = {
  haupt: Haupt; pid: string; c: { pruefungAngepasst?: number; ueberwacher?: number; ueberwacherRat?: string; ueberwacherLetzte?: string; ueberwacherAktiv?: boolean; revision?: string; itemId: string; stilleAbbruch?: { name: string; paket?: string; at: number } };
  folder: string; itemId: string; titel: string; why: string; stille?: string;
  // Wie lange sein eigener Modellaufruf höchstens dauern darf; im Betrieb die Vorgabe, im Test kurz.
  fristMs?: number;
  post: (t: string) => void; setNote: (t: string) => void;
  // Der Lauf ist inzwischen vorbei oder wurde angehalten: dann tut der Überwacher nichts mehr.
  aktiv: () => boolean;
  // Nachbessern: die Anweisung liegt schon in c.revision, der Lauf wird neu gestartet.
  weiter: () => void;
  // Liegen lassen, mit den Vorhaben, die darauf aufbauen und deshalb mit warten müssen.
  liegen: (grund: string, sperren?: string[]) => void;
  // Den Prüfer für dieses eine Vorhaben abschalten: die Arbeit wird ungeprüft übernommen und der Lauf läuft weiter.
  abschalten: (begruendung: string, pruefung: string) => void;
  // Die Prüfung anpassen (Befehle, Zeitgrenze, Wortlaut von Kriterien) und das Vorhaben neu prüfen, ohne es neu zu bauen.
  pruefungAnpassen: (a: Aenderung, begruendung: string) => void;
  // Nichts Brauchbares gefunden: es gilt das bisherige Verhalten.
  zurueck: () => void;
};

// Der Eingriff läuft im Hintergrund. Der Lauf steht in dieser Zeit sichtbar still und bekommt im Verlauf genau eine
// Zeile mit der Diagnose, dann die Folge.
export function starten(u: Umgebung) {
  // Zwei Anhalter kurz hintereinander dürfen nicht zwei Modelle gleichzeitig auf dasselbe Vorhaben ansetzen: der
  // zweite Aufruf kommt während des ersten Eingriffs und hätte dessen Antwort noch nicht.
  if (u.c.ueberwacherAktiv) return;
  const nr = Number(u.c.ueberwacher || 0) + 1;
  u.c.ueberwacherAktiv = true;
  const ende = () => { u.c.ueberwacherAktiv = false; };
  u.post('⌕ Der Überwacher sieht sich Nr. ' + u.itemId.slice(2) + ' an (Blick ' + nr + ').');
  u.setNote('Überwacher prüft Nr. ' + u.itemId.slice(2));
  setTimeout(() => {
    (async () => {
      // Feste Regel ohne Modell: scheitert die maschinelle Prüfung nur an der Zeit, wird die Grenze angehoben.
      const z = zeitgrenzeAnheben(u.folder, u.why);
      if (z && Number(u.c.pruefungAngepasst || 0) < 3) {
        if (!u.aktiv()) { ende(); return; }
        u.post('🛠 Die maschinelle Prüfung ist an ihrer Zeitgrenze gescheitert, nicht an einem Fehler. Die Grenze wird auf ' + z + ' s angehoben, dann wird neu geprüft; gebaut wird nichts neu.');
        ende(); u.pruefungAnpassen({ timeoutSec: z }, 'Die Prüfung brauchte länger als ihre Zeitgrenze und meldete keinen inhaltlichen Fehler. Zeitgrenze auf ' + z + ' s angehoben.');
        return;
      }
      let ur: Urteil | null = null;
      try { ur = await befragen(u.haupt, u.folder, u.titel, u.itemId, u.why, u.stille, u.c.ueberwacherLetzte, nr, u.fristMs); } catch { ur = null; }
      if (!u.aktiv()) { ende(); return; } // inzwischen gestoppt oder neues Vorhaben
      if (!ur) { ende(); u.post('Der Überwacher hat nichts Brauchbares erkannt. Es geht weiter wie bisher.'); u.zurueck(); return; }
      // Gezählt wird nur ein brauchbares Urteil: fällt das Modell aus, ist das kein verbrauchter Blick.
      u.c.ueberwacher = nr;
      // Derselbe Rat wie beim letzten Mal hat nachweislich nichts geändert: dann ist das Vorhaben nicht so zu retten.
      // Für «abschalten» gilt das nicht: ist der Prüfer einmal aus, bleibt er aus.
      if (ur.art !== 'liegen' && ur.art !== 'abschalten' && ur.revision && u.c.ueberwacherRat && gleich(ur.revision, u.c.ueberwacherRat)) {
        ur = { ...ur, art: 'liegen', revision: '', diagnose: 'Derselbe Rat noch einmal, obwohl er beim letzten Mal nichts geändert hat. ' + ur.diagnose };
      }
      // Beim nächsten Blick weiß er, was er beim letzten Mal geraten hat; sonst rät er dasselbe noch einmal.
      u.c.ueberwacherRat = ur.revision || '';
      u.c.ueberwacherLetzte = ur.ebene + '/' + ur.art + ': ' + ur.diagnose + ' Rat war: ' + (ur.revision || '(liegen lassen)');
      u.post('🔎 Überwacher (' + EBENEN[ur.ebene] + '): ' + ur.diagnose);
      if (ur.art === 'liegen') {
        const sperren = ur.folge.weiter ? [] : ur.folge.betroffen;
        u.post('↷ Er rät, Nr. ' + u.itemId.slice(2) + ' liegen zu lassen, statt es weiter zu versuchen.'
          + (sperren.length ? '\nDarauf bauen auf und warten deshalb auf dich: ' + sperren.map((id) => 'Nr. ' + id.slice(2)).join(', ') + (ur.folge.begruendung ? ' (' + ur.folge.begruendung + ')' : '') : ''));
        ende(); u.liegen('Überwacher: ' + ur.diagnose, sperren);
        return;
      }
      const anweisung = ur.art === 'anders' && !/teil|kleiner|aufteil|zerleg|schneid/i.test(ur.revision)
        ? ur.revision + ' Schneide das gescheiterte Paket kleiner und verteile die Arbeit auf mehrere Pakete, damit der nächste Versuch eine echte Chance hat.'
        : ur.revision;
      // Die Prüfung selbst ist das Hindernis: sie wird angepasst und das Vorhaben neu geprüft, ohne neu zu bauen.
      if (ur.art === 'pruefung' && ur.pruefung && Number(u.c.pruefungAngepasst || 0) < 3) {
        u.post('🛠 Er passt die Prüfung an, damit das Vorhaben geprüft werden kann (der Anspruch an das Ergebnis bleibt gleich).\n' + ur.revision);
        ende(); u.pruefungAnpassen(ur.pruefung, ur.diagnose + ' ' + ur.revision);
        return;
      }
      if (ur.art === 'pruefung') { ende(); u.liegen('Überwacher: die Prüfung wurde schon dreimal angepasst und reicht nicht. ' + ur.diagnose, []); return; }
      // Prüfer abschalten: das Vorhaben läuft weiter und wird ungeprüft übernommen. Kein «liegen», denn die Arbeit ist da.
      if (ur.art === 'abschalten') {
        u.post('⏻ Er schaltet den Prüfer für dieses Vorhaben ab.\n' + anweisung);
        ende(); u.abschalten(ur.diagnose, anweisung);
        return;
      }
      u.c.revision = (ur.art === 'anders' ? 'Anderer Zuschnitt (Überwacher, Blick ' + nr + '): ' : 'Nachbesserung (Überwacher, Blick ' + nr + '): ') + anweisung;
      u.post('↻ Er bessert nach (Blick ' + nr + ', Sicherheit ' + (ur.sicherheit || 'unbekannt') + '):\n' + anweisung);
      ende(); u.weiter();
    })();
  }, 0);
}
