// Die festen Aufgaben des Prüfstands: immer dieselben, vollständig beschriebenen Arbeiten, von leicht bis sehr
// schwer. Nur so sind zwei Rezeptfassungen vergleichbar; eine wechselnde Aufgabe würde den Unterschied zwischen
// Rezept und Zufall verwischen. Aufgebaut wird jede Aufgabe als eigenes kleines Git-Repository ausserhalb des
// Projektordners, damit ein Lauf nie am echten Vorhaben rührt. Die Prüfdatei wird vor der Abnahme frisch aus diesem
// Modul geschrieben: was der Umsetzer an pruefen.mjs ändert, zählt nicht.
import fs from 'node:fs';
import path from 'node:path';
import * as korb from './korb.ts';
import { EINFACH } from './aufgaben/einfach.ts';
import { BLUBBER } from './aufgaben/blubber.ts';
import { SCHWER } from './aufgaben/schwer.ts';
import { PRUEFER } from './aufgaben/pruefer.ts';
import { SEHR_SCHWER } from './aufgaben/sehrSchwer.ts';
import { BESTAND } from './aufgaben/bestand.ts';
import { VERBUND } from './aufgaben/verbund.ts';

export type Aufgabe = {
  id: string;              // stabiler Schlüssel, auch für den Arbeitsordner
  name: string;            // Anzeigename
  kurz: string;            // was die Aufgabe misst, eine Zeile
  herkunft: string;        // welcher reale Fehlschlag hinter der Aufgabe steht
  klasse?: string;         // Fehlerklasse (server/pruefstand/diagnose.ts): was diese Stufe messbar macht
  text: string;            // die Aufgabe als Markdown, so bekommt sie der Planer
  dateien: Record<string, string>; // relative Pfade der Hüllen
  pruefdateien?: Record<string, string>; // Prüfbefehle je Paket, bei jeder Abnahme frisch geschrieben
  pruefen: string;         // die unveränderliche Prüfdatei
  beweis?: boolean;        // ob der Prüfstempel zur Datei passt: Hüllen scheitern, Lösung besteht (server/pruefstand/machbar.ts)
  loesung?: Record<string, string>; // die Lösung einer eingebauten Stufe, nur für die Gegenprobe – sie kommt nie in den Sandkasten
  zeit?: string;           // wann die Aufgabendatei zuletzt geschrieben wurde: der jüngste echte Fall steht oben
};

// Alle Aufgaben laufen in jedem Messlauf; «bestanden» heißt, dass eine Fassung alle besteht. Die Punkte werden
// summiert, damit ein Vorsprung bei einer Aufgabe nicht einen Fehlschlag bei einer anderen verdeckt. Die Leiter
// steigt: erst ein kleines Paket, dann der Alltag (Pfade und fehlende Dateien), dann zwei Pakete mit Rundungsfalle,
// dann ein Fehler in fertigem Code, der nur über die Beschreibung zu finden ist, zuletzt drei Pakete, bei denen erst
// verschmolzen und dann gerechnet wird. So gibt es einen Hang, an dem Selektion greifen kann – und eine Stufe, die
// nicht rechnet, sondern liest, weil genau dort die echten Läufe scheitern.
// Die unteren fünf Stufen sind eingefroren: sie laufen in jedem Messlauf mit, dienen aber nicht mehr der Auswahl –
// jede Fassung besteht sie ohnehin. Sie sind der Sicherheitscheck, damit eine neue Fassung nicht plötzlich die
// Grundlagen verlernt (ein Rückfall bei einer von ihnen verwirft den Entwurf, server/pruefstand/streuung.ts).
// Die sechste Stufe kam am 4. Dezember dazu, weil die ersten fünf von jeder Fassung bestanden wurden (Deckeneffekt):
// eine Änderung im laufenden Bestand mit falscher Fährte im Auftrag. Nicht größer, sondern gemeiner.
const FEST: Aufgabe[] = [EINFACH, BLUBBER, SCHWER, PRUEFER, SEHR_SCHWER];

// Die oberste Sprosse ist ein Platz, keine feste Aufgabe. Sie trägt den jüngsten echten Fehlschlag aus dem Korb; ist
// keiner da, steht dort die eingebaute Stufe BESTAND. So wächst die Leiter nicht mit jedem Fall – ein Durchgang
// kostet heute rund eine Million Tokens, und sieben statt sechs Stufen bezahlt niemand dafür, dass eine Stufe längst
// von jeder Fassung bestanden wird. Was oben steht, wechselt: der Fall, der zuletzt wirklich schiefging, ist die
// unordentliche, mehrdeutige Aufgabe, an der sich Fassungen trennen – die eingebaute Stufe ist nur sein Platzhalter.
const OBERSTE: Aufgabe = BESTAND;

// Die große Aufgabe steht neben der Leiter, nicht auf ihr. Sie beantwortet eine andere Frage als die Leiter: nicht
// «welches Rezept ist besser», sondern «wie viele Umsetzer dürfen gleichzeitig laufen, und rechnet sich die
// Rollenteilung überhaupt». Dafür braucht sie fünf Pakete – vier unabhängige und eine Zusammenführung –, und das
// kostet ein Vielfaches einer Leiterstufe. In jedem Messlauf mitzuspielen wäre Verschwendung für alle Fassungen, die
// die kleinen Stufen ohnehin bestehen; sie wird deshalb nur in einer eigenen Messung gespielt
// (server/pruefstand/verbundMessung.ts). Ihr Platz in der Leiter wäre ausserdem sachlich falsch: die Leiter dient der
// Auswahl, diese Aufgabe der Vermessung der Nebenläufigkeit.
const ZUSATZ: Aufgabe[] = [VERBUND];

// Die Leiter: die eingefrorenen Stufen plus die oberste Sprosse. Länger wird sie nicht.
export type Leiter = {
  aufgaben: Aufgabe[];
  oben: Aufgabe;
  // Aufgaben im Korb, die in diesem Lauf nicht mitspielen. Sie verschwinden nicht: die Anzeige nennt sie mit Grund.
  wartet: { id: string; name: string; grund: string }[];
};

// Bewiesene Fälle zuerst (Gegenprobe bestanden), dann der jüngste. Ein Fall, dessen Stempel nicht mehr zur Datei
// passt, ist wieder unbewiesen – auch dann bleibt er im Korb, nur nicht oben. Unbewiesen heißt: niemand hat gezeigt,
// dass die Hüllen scheitern und eine Lösung besteht. Eine solche Stufe misst nichts, sie belegt nur Platz.
const rang = (a: Aufgabe) => (a.beweis ? 0 : 1);

export function leiter(): Leiter {
  const k = korb.laden().aufgaben;
  const sortiert = [...k].sort((a, b) =>
    rang(a) - rang(b) || String(b.zeit || '').localeCompare(String(a.zeit || '')) || a.id.localeCompare(b.id));
  const oben = sortiert.find((a) => a.beweis) || OBERSTE;
  const aufgaben = [...FEST.filter((a) => a.id !== oben.id), oben];
  const wartet = sortiert.filter((a) => a !== oben).map((a) => ({
    id: a.id, name: a.name,
    grund: a.beweis
      ? 'bewiesen – die oberste Sprosse trägt gerade «' + oben.name + '»'
      : 'noch nicht durch die Gegenprobe belegt – die oberste Sprosse gehört einem belegten Fall',
  }));
  return { aufgaben, oben, wartet };
}

// Alle Aufgaben, die es gibt – auch die wartenden. Für Prüfungen der Herkunft und für das Nachschlagen einer Kennung.
export function alle(): Aufgabe[] { return [...FEST, OBERSTE, ...ZUSATZ, ...korb.laden().aufgaben]; }

// Die Aufgaben ausserhalb der Leiter: nur die große, mehrpaketige Aufgabe. Sie ist keine Sprosse, sondern ein
// eigener Messgegenstand; die Anzeige führt sie getrennt und die Leiter bleibt unverändert.
export function zusatz(): Aufgabe[] { return [...ZUSATZ]; }

// Was in diesem Lauf gespielt wird. Ein unfertiger Entwurf im Korb ist keine Aufgabe und taucht hier nie auf.
export function aufgaben(): Aufgabe[] { return leiter().aufgaben; }

// Die eingebauten Stufen. Sie bleiben im Code und nicht in den Daten: sie sind der feste Maßstab, an dem jede
// Fassung gemessen wird, und dürfen nicht im Betrieb umgeschrieben werden. Was wächst, kommt aus dem Korb dazu.
export function feste(): Aufgabe[] { return [...FEST, OBERSTE]; }
export function aufgabe(id: string): Aufgabe | undefined { return alle().find((a) => a.id === id); }

// Die Herkunftsregel: eine Stufe kommt nur auf die Leiter, wenn sie einen Fehlschlag vertritt, der in echter Arbeit
// vorkommt oder vorkommen kann. Ohne diesen Vermerk wäre die nächste Stufe einfach «noch fieser» – und die Auswahl
// würde Aufgaben belohnen, die mit dem Alltag nichts mehr zu tun haben. Wer eine Stufe ergänzt, muss die Herkunft
// mitschreiben; diese Prüfung hält daran fest.
export function ohneHerkunft(): string[] {
  return alle().filter((a) => String(a.herkunft || '').trim().length < 40).map((a) => a.id);
}
export function kennung(): string[] { return aufgaben().map((a) => a.id); }

// Ein frisches Sandkastenkonto des Prüfstands: Aufgabe, Hüllen und ein .gitignore. Kein node_modules, keine
// Abhängigkeiten, damit jede Rezeptfassung unter denselben Bedingungen antritt.
export function ablage(ziel: string, id = 'einfach') {
  const a = aufgabe(id) || FEST[0];
  fs.mkdirSync(ziel, { recursive: true });
  fs.writeFileSync(path.join(ziel, 'AUFGABE.md'), a.text, 'utf8');
  // Die Paketprüfungen sind kein Stoff, an dem gearbeitet wird, sondern der Maßstab: sie stehen bei der Ablage und
  // bei jeder Abnahme frisch aus diesem Modul im Ordner. Sonst könnte eine Fassung sich selbst bestanden machen,
  // indem sie den Prüfbefehl ihres Pakets abschwächt.
  for (const [rel, text] of Object.entries({ ...a.dateien, ...(a.pruefdateien || {}) })) {
    const datei = path.join(ziel, rel);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, text, 'utf8');
  }
  fs.writeFileSync(path.join(ziel, 'pruefen.mjs'), a.pruefen, 'utf8');
  fs.writeFileSync(path.join(ziel, '.gitignore'), 'node_modules/\n', 'utf8');
}

// Die unveränderte Prüfdatei in einen Arbeitsordner legen und laufen lassen. Gibt zurück, ob sie bestanden hat,
// die Ausgabe und die belastbarste Fehlerzeile für den Belegkasten.
export async function abnehmen(ordner: string, lauf: (cmd: string, args: string[], cwd: string) => Promise<{ code: number; out: string; err: string }>, id = 'einfach') {
  const a = aufgabe(id) || FEST[0];
  try {
    fs.writeFileSync(path.join(ordner, 'pruefen.mjs'), a.pruefen, 'utf8');
    for (const [rel, text] of Object.entries(a.pruefdateien || {})) fs.writeFileSync(path.join(ordner, rel), text, 'utf8');
  } catch { /* Ordner fehlt */ }
  const x = await lauf('node', ['pruefen.mjs'], ordner);
  const text = (x.out || '') + (x.err || '');
  const ok = x.code === 0 && /PRUEFUNG BESTANDEN/.test(text);
  const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  const beleg = [...zeilen].reverse().find((z) => /^FEHLER/.test(z)) || zeilen[zeilen.length - 1] || '';
  return { ok, text: text.slice(-2000), beleg: beleg.slice(0, 300) };
}
