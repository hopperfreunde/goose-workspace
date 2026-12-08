// Überwacher: ein zweites Modell, das von aussen auf einen stockenden Lauf sieht.
// Er greift nicht in den Code und nicht in den Arbeitsordner. Er liest den Arbeitsverlauf, das Ende des Laufprotokolls,
// den Paketstand und den Grund des Anhaltens, benennt die Ursache und gibt genau eine Folge: nachbessern, anders oder
// liegen lassen. «nachbessern» und «anders» laufen über den vorhandenen Revisionskanal des Planers (c.revision), den
// schon die Eskalation benutzt; «liegen» gibt das Vorhaben für den Nachtbetrieb frei. Höchstens zwei Eingriffe je
// Vorhaben, danach gilt wieder das bisherige Verhalten. Fehler hier dürfen den Lauf nie anhalten.
import fs from 'node:fs';
import path from 'node:path';
import * as planner from '../planner.ts';
import type { Haupt } from '../main.ts';

// Wie oft der Überwacher bei einem Vorhaben eingreifen darf, bevor es liegen bleibt.
export const GRENZE = 2;
const AUSZUG = 6000; // Zeichen Verlauf, die das Modell sieht
// Der Überwacher steht selbst vor demselben Risiko wie der Lauf: ein Modellaufruf, der nie antwortet. Damit aus dem
// Nachdenken kein zweiter stiller Hänger wird, hat sein Aufruf eine feste Frist. Läuft sie ab, gilt das bisherige Verhalten.
export const FRIST = 4 * 60000;
// Fälle, in denen kein Nachdenken hilft: da gilt sofort das bisherige Verhalten (anhalten oder liegen lassen). Dazu
// gehören fehlende Werkzeuge und Zugänge und Fehler der App selbst (ein Absturz im eigenen Code ist keine Planungsfrage).
const HOFFNUNGSLOS = /agentctl\.py nicht gefunden|agentctl liegt nicht im Projektordner|LiteLLM nicht erreichbar|Kein LiteLLM Hauptschl|Datenbank|SQLITE|Cannot find module|ENOENT|EACCES|Cannot read propert|is not a function/i;

export type Art = 'nachbessern' | 'anders' | 'liegen';
export type Urteil = { art: Art; diagnose: string; revision: string; sicherheit: string };

// Der Schalter im Automodus-Menü. Ohne ihn verhält sich der Lauf wie bisher.
// Gespeichert wird 'on'/'off' (siehe PUT /api/settings), deshalb hier genau darauf prüfen.
export const AN_WERT = 'on';
export const an = (haupt: Haupt) => haupt.db.getSetting('ueberwacher') === AN_WERT;
// Ist beim Vorhaben noch Platz für einen Eingriff?
export const platz = (c: { ueberwacher?: number } | null | undefined) => Number(c?.ueberwacher || 0) < GRENZE;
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
  'Du bist der Überwacher eines automatischen Ablaufs. Ein Vorhaben sollte ohne Rückfragen durchlaufen und ist stehen geblieben. Du siehst von außen auf den Verlauf und benennst die Ursache.',
  'Du arbeitest nicht am Code, du änderst keine Dateien und du gibst keinen Code aus. Du gibst dem Planer genau eine neue Anweisung, wie der nächste Versuch anders laufen soll.',
  'Nützliche Anweisungen sind zum Beispiel: ein Paket kleiner schneiden, weil es zu viel auf einmal verlangt; einen fehlenden Schritt in den Plan aufnehmen (Abhängigkeit, Datenbank, Startbefehl); eine Annahme festhalten statt sie offen zu lassen; einen bereits umgesetzten Teil nicht erneut bauen lassen; einen Prüfbefehl auf eine vorhandene Datei umstellen.',
  'Hilft nichts davon, dann ist «liegen» die richtige Antwort: das Vorhaben wird zurückgestellt, statt weiter Tokens zu verbrennen.',
  'Antworte ausschließlich mit JSON in dieser Form: {"art":"nachbessern"|"anders"|"liegen","diagnose":"zwei bis drei Sätze, was schiefgeht und woran du es siehst","revision":"die Anweisung an den Planer, zwei bis drei Sätze, kein Code, keine erfundenen Dateinamen","sicherheit":"hoch"|"mittel"|"niedrig"}',
  'Regeln: diagnose nennt das beobachtete Zeichen (Fehlermeldung, Stille, gleicher Fehler zweimal), nicht nur eine Vermutung. revision ist eine Aufforderung an den Planer in einfachem Deutsch. Bei art «liegen» bleibt revision leer. Erfinde keine Dateien, Pakete oder Befehle, die im Auszug nicht vorkommen.',
  'Steht in der Anfrage ein früherer Eingriff von dir, dann war er wirkungslos, sonst stünde der Lauf nicht wieder hier. Wiederhole ihn nicht: entweder ein deutlich anderer Weg oder, wenn auch der aussichtslos ist, «liegen».',
].join('\n');

// Ein Modellaufruf mit Frist: antwortet er nicht, gilt der Eingriff als nicht zustande gekommen.
function mitFrist<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms).unref?.())]);
}

export async function befragen(haupt: Haupt, folder: string, titel: string, itemId: string, why: string, stille?: string, letzte?: string, fristMs = FRIST): Promise<Urteil | null> {
  const cx = await haupt.plannerContext(); const rolle = rolleFuer(cx.roles); if (!rolle) return null;
  const teile = [
    'Vorhaben: ' + titel,
    'Grund des Anhaltens: ' + why,
    stille ? 'Beobachtung: ' + stille : '',
    letzte ? 'Dein früherer Eingriff bei diesem Vorhaben (er hat nicht geholfen): ' + letzte : '',
    'Stand der Pakete:\n' + (standAuszug(folder) || '(kein Stand geschrieben)'),
    'Letzte Schritte im Arbeitsverlauf (älteste zuerst):\n' + (verlaufAuszug(folder) || '(leer)'),
    'Ende des Laufprotokolls:\n' + (protokollAuszug(folder, itemId) || '(leer)'),
  ].filter(Boolean);
  let antwort: string | null = '';
  try { antwort = await mitFrist(haupt.plannerChat(cx.key, rolle, [{ role: 'system', content: SYSTEM }, { role: 'user', content: teile.join('\n\n') }], true), fristMs); }
  catch { return null; }
  if (typeof antwort !== 'string') return null;
  return deuten(planner.extractJson(antwort));
}

// Das Urteil lesen. Fehlt die Diagnose oder bei «nachbessern» die Anweisung, ist das Urteil unbrauchbar: dann gilt
// das bisherige Verhalten und nicht eine halbe Anweisung.
export function deuten(j: any): Urteil | null {
  const roh = String(j?.art || '').toLowerCase();
  const diagnose = String(j?.diagnose || '').replace(/\s+/g, ' ').trim().slice(0, 700);
  const revision = String(j?.revision || j?.anweisung || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  // «anders» heißt: der Zuschnitt des Pakets ändert sich. Sagt das Modell nur «teile kleiner», ist das derselbe Fall,
  // auch wenn das Feld art leer bleibt. Eine ausdrückliche andere Angabe wird nicht überstimmt.
  const zerleg = /teil|kleiner|aufteil|zerleg|schneid|umweg/.test(revision.toLowerCase());
  const art: Art = /liegen|aufgeben|zurück|zurueck|stop/.test(roh) ? 'liegen' : /anders|neu|umweg/.test(roh) || (!roh && zerleg) ? 'anders' : 'nachbessern';
  const sicherheit = String(j?.sicherheit || '').trim().slice(0, 20);
  if (diagnose.length < 10) return null;
  if (art !== 'liegen' && revision.length < 20) return null;
  return { art, diagnose, revision, sicherheit };
}

export type Umgebung = {
  haupt: Haupt; pid: string; c: { ueberwacher?: number; ueberwacherLetzte?: string; ueberwacherAktiv?: boolean; revision?: string; itemId: string; stilleAbbruch?: { name: string; paket?: string; at: number } };
  folder: string; itemId: string; titel: string; why: string; stille?: string;
  // Wie lange sein eigener Modellaufruf höchstens dauern darf; im Betrieb die Vorgabe, im Test kurz.
  fristMs?: number;
  post: (t: string) => void; setNote: (t: string) => void;
  // Der Lauf ist inzwischen vorbei oder wurde angehalten: dann tut der Überwacher nichts mehr.
  aktiv: () => boolean;
  // Nachbessern: die Anweisung liegt schon in c.revision, der Lauf wird neu gestartet.
  weiter: () => void;
  liegen: (grund: string) => void;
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
  u.post('⌕ Der Überwacher sieht sich Nr. ' + u.itemId.slice(2) + ' an (Eingriff ' + nr + ' von ' + GRENZE + ').');
  u.setNote('Überwacher prüft Nr. ' + u.itemId.slice(2));
  setTimeout(() => {
    (async () => {
      let ur: Urteil | null = null;
      try { ur = await befragen(u.haupt, u.folder, u.titel, u.itemId, u.why, u.stille, u.c.ueberwacherLetzte, u.fristMs); } catch { ur = null; }
      if (!u.aktiv()) { ende(); return; } // inzwischen gestoppt oder neues Vorhaben
      if (!ur) { ende(); u.post('Der Überwacher hat nichts Brauchbares erkannt. Es geht weiter wie bisher.'); u.zurueck(); return; }
      // Gezählt wird nur ein brauchbares Urteil: fällt das Modell aus, ist das kein verbrauchter Eingriff.
      u.c.ueberwacher = nr;
      // Beim nächsten Eingriff weiß er, was er beim letzten Mal geraten hat; sonst rät er dasselbe noch einmal.
      u.c.ueberwacherLetzte = ur.art + ': ' + ur.diagnose + ' Anweisung war: ' + (ur.revision || '(liegen lassen)');
      u.post('🔎 Überwacher: ' + ur.diagnose);
      if (ur.art === 'liegen') {
        u.post('↷ Er rät, Nr. ' + u.itemId.slice(2) + ' liegen zu lassen, statt es weiter zu versuchen.');
        ende(); u.liegen('Überwacher: ' + ur.diagnose);
        return;
      }
      const anweisung = ur.art === 'anders' && !/teil|kleiner|aufteil|zerleg|schneid/i.test(ur.revision)
        ? ur.revision + ' Schneide das gescheiterte Paket kleiner und verteile die Arbeit auf mehrere Pakete, damit der nächste Versuch eine echte Chance hat.'
        : ur.revision;
      u.c.revision = (ur.art === 'anders' ? 'Anderer Zuschnitt (Überwacher, Eingriff ' + nr + '): ' : 'Nachbesserung (Überwacher, Eingriff ' + nr + '): ') + anweisung;
      u.post('↻ Er bessert nach (Eingriff ' + nr + ' von ' + GRENZE + ', Sicherheit ' + (ur.sicherheit || 'unbekannt') + '):\n' + anweisung);
      ende(); u.weiter();
    })();
  }, 0);
}
