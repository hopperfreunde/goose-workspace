// Die leichte Aufgabe: ein Paket, eine Datei, eine klare Rechnung. Sie prüft, ob die Architektur überhaupt bis zum
// grünen Prüfbefehl kommt. Weil fast jede Fassung sie besteht, entscheidet erst die schwere Aufgabe etwas.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Rabatt berechnen

Die Datei \`src/rabatt.mjs\` enthält nur eine leere Hülle. Ergänze die Funktion \`rabatt(preisCent, kunde)\`:

- \`preisCent\` ist der Preis in ganzen Cent, \`kunde\` ist ein Objekt, \`kunde.stammkunde\` kann \`true\` sein.
- Ab 10000 Cent gibt es 10 Prozent Rabatt.
- Ist der Kunde Stammkunde, kommen 5 Prozent auf den bereits ermäßigten Preis dazu.
- Das Ergebnis ist eine ganze Zahl in Cent und wird kaufmännisch gerundet. Der Preis wird nie negativ.
- \`src/rabatt.mjs\` muss als Datei bestehen bleiben. Weitere Dateien dürfen angelegt werden.

Der Prüfbefehl ist \`node pruefen.mjs\` im Wurzelordner des Projekts und muss mit 0 enden.
`;

const HUELLE = `// Diese Hülle ist absichtlich leer. Ergänze hier die Funktion rabatt(preisCent, kunde).
export function rabatt(preisCent, kunde) {
  throw new Error('rabatt ist noch nicht umgesetzt');
}
`;

// Die Abnahme kommt nicht aus dem Repository, sondern bei jeder Bewertung frisch aus diesem Modul.
const PRUEFEN = `import { rabatt } from './src/rabatt.mjs';
const faelle = [
  [10000, {}, 9000],
  [9999, {}, 9999],
  [10000, { stammkunde: true }, 8550],
  [20000, { stammkunde: true }, 17100],
  [500, { stammkunde: true }, 475],
  [0, {}, 0],
];
let fehler = 0;
for (const [preis, kunde, soll] of faelle) {
  let ist;
  try { ist = rabatt(preis, kunde); } catch (e) { ist = 'Fehler: ' + e.message; }
  if (ist !== soll) { fehler++; console.log('FEHLER rabatt(' + preis + ', ' + JSON.stringify(kunde) + ') = ' + ist + ', erwartet ' + soll); }
}
if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' von ' + faelle.length + ' Faellen'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: ' + faelle.length + ' Faelle');
`;

export const EINFACH: Aufgabe = {
  id: 'einfach',
  name: 'Leicht: Rabatt berechnen',
  kurz: 'Ein Paket, eine Datei, klare Rechnung',
  klasse: 'rundung',
  herkunft: 'Rechnungen mit Prozenten und Rabatten in Bestellungen und Preislisten; dort brechen Umsetzer auch heute noch gern bei der Rundung am Ende ab.',
  text: TEXT,
  dateien: { 'src/rabatt.mjs': HUELLE },
  pruefen: PRUEFEN,
};
