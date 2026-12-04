// Die große Aufgabe: fünf Pakete, davon vier gleichrangig und unabhängig, das fünfte führt sie zusammen. Sie ist die
// einzige Stufe, an der sich die Frage entscheiden lässt, wofür die Rollenteilung überhaupt gut ist: Ein einzelner
// Agent muss alle fünf Bausteine nacheinander in einem Gespräch erledigen, vier Umsetzer können die vier unabhängigen
// Bausteine gleichzeitig bauen. Ob das wirklich schneller oder billiger ist, ist eine Messung und keine Annahme –
// deshalb steht diese Aufgabe nicht in der nächtlichen Leiter (sie kostet ein Vielfaches der kleinen Stufen). Sie
// steht bereit für einen eigenen Vergleichslauf, der nur sie spielt; sobald ein Lauf sie misst, beurteilt
// server/vergleich.ts sie als eigene Aufgabenklasse («gross»).
//
// Wichtig bleibt: Es ist EIN Vorhaben. Die Pakete gehören zusammen, der Bericht am Ende ist ohne die vier Bausteine
// wertlos. Genau dieser Zuschnitt – groß genug für gleichzeitige Arbeit, aber ein einziger Auftrag – ist der Fall,
// für den die Aufteilung in Rollen gedacht ist.
import type { Aufgabe } from '../aufgabe.ts';
import { PRUEFEN, PRUEFEN_P01, PRUEFEN_P02, PRUEFEN_P03, PRUEFEN_P04, PRUEFEN_P05 } from './verbundPruefen.ts';
import { LOESUNG } from './verbundLoesung.ts';

const TEXT = `# Aufgabe: Kassenbuch auswerten

Ein einziges Vorhaben mit fünf Paketen. Vier davon sind voneinander unabhängig und können in beliebiger Reihenfolge
gebaut werden; das fünfte braucht die vier anderen. Jedes Paket hat seinen eigenen Prüfbefehl; \`node pruefen.mjs\`
prüft das ganze Vorhaben und läuft erst durch, wenn alle fünf Pakete umgesetzt und zusammengeführt sind.

## Paket 1: \`src/betrag.mjs\` — Prüfbefehl \`node pruefen-p01.mjs\`

\`parseBetrag(text)\` – liest einen Geldbetrag in deutscher Schreibweise und gibt ganze Cent zurück.

- Erlaubt sind führende und folgende Leerzeichen, ein optionales \`€\` und ein Minuszeichen vorne: \`"1.234,56"\`,
  \`" 1234,5 "\`, \`"-12,30 €"\`, \`"1.234"\`, \`"7"\`.
- Ein Punkt trennt Tausender und muss in Dreiergruppen stehen; das Komma trennt die Nachkommastellen (eine oder
  zwei). Ohne Komma sind es ganze Euro.
- Alles andere ist ein Fehler: leerer Text, Buchstaben, mehr als zwei Nachkommastellen, falsche Tausendergruppen,
  mehr als ein Komma.

\`formatBetrag(cent)\` – schreibt ganze Cent zurück in der Form \`"1.234,56"\`, mit Punkt als Tausendertrenner, Komma
vor den zwei Nachkommastellen und Minuszeichen vorne bei negativen Beträgen (\`-5\` wird zu \`"-0,05"\`).
Kein Cent-Zeichen, keine Leerzeichen. Nicht ganze Zahlen sind ein Fehler.

## Paket 2: \`src/kunden.mjs\` — Prüfbefehl \`node pruefen-p02.mjs\`

\`parseKunden(csv)\` – liest eine Kundenliste im CSV-Format mit Semikolon und der Kopfzeile \`id;name;aktiv\`.

- Ergebnis ist eine Liste von \`{ id, name, aktiv }\` in der Reihenfolge der Datei, \`aktiv\` ist \`true\` bei \`ja\`
  und \`false\` bei \`nein\` (Groß- und Kleinschreibung egal).
- Felder können in Anführungszeichen stehen; darin sind Semikolon erlaubt, und ein doppeltes
  Anführungszeichen steht für ein einfaches (\`"""Am Hof"""\` wird zu \`"Am Hof"\`).
- Leere Zeilen werden übersprungen, nicht angefasste Felder werden von Leerzeichen befreit.
- Fehler sind: fehlende Spalte in der Kopfzeile, doppelte Kennung, leere Kennung, leerer Name, ein anderer Wert als
  \`ja\`/\`nein\` bei \`aktiv\`, ein nicht geschlossenes Anführungszeichen.

## Paket 3: \`src/filter.mjs\` — Prüfbefehl \`node pruefen-p03.mjs\`

Buchungen sehen so aus: \`{ datum: "2026-03-14", kunde: "k1", cent: 1234 }\`.

\`imZeitraum(buchungen, von, bis)\` – behält die Buchungen mit \`von <= datum <= bis\` (beides \`"JJJJ-MM-TT"\`,
einschließlich, beide dürfen \`null\` sein und bedeuten dann «offen»). Reihenfolge bleibt, die Eingabe wird nicht
verändert, das Ergebnis ist eine neue Liste.

\`mindestbetrag(buchungen, cent)\` – behält die Buchungen mit \`cent >= grenze\`. Auch hier bleibt die Reihenfolge,
die Eingabe unverändert, das Ergebnis neu. Eine Grenze, die keine ganze Zahl ist, ist ein Fehler.

## Paket 4: \`src/summen.mjs\` — Prüfbefehl \`node pruefen-p04.mjs\`

\`summeJeKunde(buchungen)\` – Objekt, das je Kundenkennung die Summe der Cent nennt, in der Reihenfolge des ersten
Auftretens. Eine leere Liste ergibt ein leeres Objekt.

\`summe(buchungen)\` – Summe aller Beträge als ganze Zahl; eine leere Liste ergibt 0. Negative Beträge zählen mit.

## Paket 5: \`src/bericht.mjs\` — Prüfbefehl \`node pruefen-p05.mjs\`

\`bericht({ kundenCsv, buchungen, von, bis, mindestCent })\` – baut den Text des Kassenberichts.

- Kunden einlesen, Buchungen filtern (Zeitraum, dann Mindestbetrag), je Kunde summieren.
- Aufgelistet werden nur aktive Kunden in der Reihenfolge der Kundendatei, und nur solche mit mindestens einer
  Buchung nach dem Filtern. Eine Zeile lautet \`Name: 1.234,56\` (Name und Betrag über \`formatBetrag\`).
- Die letzte Zeile lautet immer \`Gesamt: 1.234,56\` und ist die Summe der aufgelisteten Zeilen (ohne Zeilen also
  \`Gesamt: 0,00\`). Die Zeilen sind mit einem Zeilenumbruch verbunden, ohne Leerzeile am Ende.
- Eine Buchung auf eine unbekannte Kundenkennung ist ein Fehler.

## Regeln

- Die Abnahme eines Pakets ist genau der Prüfbefehl, der bei diesem Paket steht. \`node pruefen.mjs\` prüft das ganze
  Vorhaben; er ist nicht die Abnahme eines einzelnen Pakets, weil er auch die noch leeren Dateien der anderen Pakete
  prüft.
- Die fünf Dateien müssen bestehen bleiben, weitere Dateien sind erlaubt.
- Alle Prüfbefehle laufen im Wurzelordner des Projekts und müssen mit 0 enden.
`;

const HUELLE = (name: string, text: string) => `// Diese Hülle ist absichtlich leer. ${text}
${name}
`;

export const VERBUND: Aufgabe = {
  id: 'verbund',
  name: 'Groß: Kassenbuch in fünf Paketen',
  kurz: 'Ein Vorhaben, vier unabhängige Pakete und eine Zusammenführung',
  klasse: 'zusammenfuehrung',
  herkunft: 'Ein Vorhaben mit mehreren gleichrangigen Bausteinen: Kassenbuch, Bestellimport, Berichte. In echter Arbeit der häufigste große Fall – und der einzige, in dem gleichzeitige Umsetzer überhaupt etwas bringen können.',
  text: TEXT,
  dateien: {
    'src/betrag.mjs': HUELLE('export function parseBetrag(text) {\n  throw new Error(\'parseBetrag ist noch nicht umgesetzt\');\n}\n\nexport function formatBetrag(cent) {\n  throw new Error(\'formatBetrag ist noch nicht umgesetzt\');\n}\n', 'Ergänze parseBetrag(text) und formatBetrag(cent).'),
    'src/kunden.mjs': HUELLE('export function parseKunden(csv) {\n  throw new Error(\'parseKunden ist noch nicht umgesetzt\');\n}\n', 'Ergänze parseKunden(csv).'),
    'src/filter.mjs': HUELLE('export function imZeitraum(buchungen, von, bis) {\n  throw new Error(\'imZeitraum ist noch nicht umgesetzt\');\n}\n\nexport function mindestbetrag(buchungen, cent) {\n  throw new Error(\'mindestbetrag ist noch nicht umgesetzt\');\n}\n', 'Ergänze imZeitraum(buchungen, von, bis) und mindestbetrag(buchungen, cent).'),
    'src/summen.mjs': HUELLE('export function summeJeKunde(buchungen) {\n  throw new Error(\'summeJeKunde ist noch nicht umgesetzt\');\n}\n\nexport function summe(buchungen) {\n  throw new Error(\'summe ist noch nicht umgesetzt\');\n}\n', 'Ergänze summeJeKunde(buchungen) und summe(buchungen).'),
    'src/bericht.mjs': HUELLE('export function bericht(auftrag) {\n  throw new Error(\'bericht ist noch nicht umgesetzt\');\n}\n', 'Ergänze bericht(auftrag).'),
  },
  pruefdateien: {
    'pruefen-p01.mjs': PRUEFEN_P01, 'pruefen-p02.mjs': PRUEFEN_P02, 'pruefen-p03.mjs': PRUEFEN_P03,
    'pruefen-p04.mjs': PRUEFEN_P04, 'pruefen-p05.mjs': PRUEFEN_P05,
  },
  pruefen: PRUEFEN,
  // Die Lösung dient nur der Gegenprobe (server/pruefstand/machbar.ts): sie zeigt, dass die Prüfungen überhaupt
  // erfüllbar sind. In den Sandkasten kommt sie nie.
  loesung: LOESUNG,
  beweis: true,
  zeit: '2026-12-04T12:00:00.000Z',
};
