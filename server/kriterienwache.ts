// Die Wache für Abnahmekriterien: Ein Kriterium, das nur ein Programmierer beantworten kann (JSON, Route, Datei,
// Datenbank, Test), ist kein Abnahmekriterium. Es beschreibt dann nicht, was der Nutzer tut und sieht, und genau daran
// sind Vorhaben gescheitert, die als «bestanden» galten und auf dem Gerät nicht zu finden waren.
// Diese Datei findet solche Sätze und formuliert die Nachfrage an den Einschätzer. Reine Rechnung, kein Modellaufruf,
// damit derselbe Code auch in Tests läuft. Der Aufruf steht in server/routen/vorhaben.ts (zweiter Durchgang).
import { lesen } from './kriterien.ts';

export type Mangel = { k: string; text: string; wort: string; marke?: string;

  // Wo der Verstoß sitzt, für die Meldung an den Nutzer: «Marke», «Technik» oder «Fachwort ohne Bild»
  art: 'Marke' | 'Technik' | 'Fachwort' };

// Wörter, die ein Kriterium technisch machen, egal was sonst im Satz steht.
const TECHNIK: [RegExp, string][] = [
  [/\bjson\b/i, 'JSON'], [/\bapi\b/i, 'API'], [/\bendpunkt\b|\bendpoint\b/i, 'Endpunkt'],
  [/\broute\b|\bget \/|\bpost \//i, 'Route'], [/\bhttp\b|\bstatuscode\b|\bstatus-code\b/i, 'HTTP'],
  [/\bresponse\b|\bpayload\b/i, 'Antwortformat'], [/\bdatenbank\b|\bmigration\b|\bschema\b/i, 'Datenbank'],
  [/\bcurl\b/i, 'curl'], [/\bunit[- ]?test|\bunittest\b/i, 'Unit-Test'],
  [/\bkonsole\b|\bstacktrace\b/i, 'Konsole'], [/\blogdatei\b|\blogeintrag\b/i, 'Log'],
];

// Wörter, die auch in einem echten Nutzersatz vorkommen können. Sie zählen nur, wenn der Satz kein sichtbares
// Geschehen beschreibt (kein klicken, sehen, erscheinen …).
const FACHWORT: [RegExp, string][] = [
  [/\bfunktion\b/i, 'Funktion'], [/\bmethode\b/i, 'Methode'], [/\bmodul\b/i, 'Modul'], [/\bklasse\b/i, 'Klasse'],
  [/\bparameter\b/i, 'Parameter'], [/\bvariable\b/i, 'Variable'], [/\bfeld\b/i, 'Feld'], [/\btabelle\b/i, 'Tabelle'],
  [/\bdatei\b/i, 'Datei'], [/\bkomponente\b/i, 'Komponente'], [/\bcommit\b|\bgit\b/i, 'Git'],
];

// Was der Nutzer sieht oder tut. Ein Satz mit einem dieser Wörter beschreibt einen sichtbaren Vorgang.
const SICHTBAR = /klick|tipp|wisch|drück|drueck|öffne|oeffne|sieh|sieht|erschein|angezeigt|zeigt|anzeig|eingabefeld|suchfeld|knopf|button|dialog|liste|seite|fenster|bildschirm|oberfl|farbe|meldung|hinweis|auswahl|formular|geladen|lädt|laedt|aktualisier|gespeichert|erneut/i;

// Die Marken aus der alten Vorlage («[Server]», «[Daten]») machen ein Kriterium technisch und gehören nicht mehr hin.
const MARKE = /\[(?:Server|Daten|Oberfläche|Oberflaeche|Durchstich|Logik|Backend|Frontend)\]/i;

export function sichtbarerSatz(text: string): boolean { return SICHTBAR.test(String(text || '')); }

// Alle Verstöße in einem Satz. Höchstens einer je Kriterium, der stärkste zuerst.
export function pruefeSatz(k: string, text: string): Mangel | null {
  const t = String(text || '');
  const m = t.match(MARKE);
  if (m) return { k, text: t, wort: m[0], marke: m[0], art: 'Marke' };
  for (const [re, wort] of TECHNIK) if (re.test(t)) return { k, text: t, wort, art: 'Technik' };
  if (sichtbarerSatz(t)) return null;
  for (const [re, wort] of FACHWORT) if (re.test(t)) return { k, text: t, wort, art: 'Fachwort' };
  return null;
}

// Die Verstöße einer ganzen Beschreibung (Abschnitt «## Abnahmekriterien», Leser wie überall: server/kriterien.ts).
export function maengelVon(doc: string): Mangel[] {
  const out: Mangel[] = [];
  for (const k of lesen(doc)) { const m = pruefeSatz(k.id, k.text); if (m) out.push(m); }
  return out;
}

// Über mehrere Entwürfe hinweg (der Einschätzer liefert seine Beschreibungen als Text).
export function maengel(entwuerfe: { beschreibung?: string; titel?: string }[]): (Mangel & { titel: string })[] {
  const out: (Mangel & { titel: string })[] = [];
  for (const e of Array.isArray(entwuerfe) ? entwuerfe : []) for (const m of maengelVon(String(e?.beschreibung || ''))) out.push({ ...m, titel: String(e?.titel || '') });
  return out;
}

const kuerzen = (t: string, n = 110) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Die Nachfrage an den Einschätzer: dieselben Anliegen, aber die genannten Kriterien als Nutzersätze.
export function zusatz(ms: (Mangel & { titel?: string })[]): string {
  const liste = ms.slice(0, 12).map((m) => '- «' + (m.titel ? m.titel + '» ' : '') + m.k + ': ' + kuerzen(m.text) + ' (Nennt ' + m.wort + ')').join('\n');
  return 'KORREKTUR DER WACHE: Diese Abnahmekriterien beschreiben Technik statt Erlebnis:\n' + liste + '\n\n'
    + 'Ein Abnahmekriterium ist nur gültig, wenn der Nutzer es ohne technisches Wissen mit Ja oder Nein beantworten kann: was er tut (klicken, tippen, warten), was er danach sieht, was nach dem Neuladen noch da ist. '
    + 'Formuliere genau diese Punkte um, ohne das Anliegen zu verändern und ohne andere Punkte zu verschlechtern. '
    + 'Zum Beispiel wird aus «Route GET /api/notizen liefert die Liste» der Satz «Du öffnest die Notizen und siehst die zuletzt gespeicherte Notiz oben in der Liste». '
    + 'Den technischen Nachweis (Route, Datei, Feld, Test) trägst du unter «Sondierung» ein, nicht unter «Abnahmekriterien». '
    + 'Antworte erneut mit dem vollständigen JSON Objekt in der verlangten Form.';
}
