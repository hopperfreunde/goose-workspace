// Die schwere Aufgabe: zwei Pakete, die nacheinander dran sind, mit Fehlerfällen und einer echten Falle – gerundet
// wird erst am Ende. Eine naheliegende Lösung rundet je Position und liegt dann um einen Cent daneben. Ausserdem
// braucht es hier wirklich zwei Arbeitsordner und zwei Zusammenführungen, also mehr als ein einzelner Handgriff.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Warenkorb mit Staffelrabatt

Diesmal sind es zwei Pakete, die aufeinander folgen.

## Paket 1: \`src/preis.mjs\`

Ergänze \`brutto(nettoCent, steuersatzProzent)\`:

- \`nettoCent\` sind ganze Cent, \`steuersatzProzent\` sind Prozent von 0 bis 30, auch 0 ist erlaubt.
- Das Ergebnis sind ganze Cent, kaufmännisch gerundet.
- Ist \`nettoCent\` negativ oder liegt der Steuersatz außerhalb 0 bis 30, wird ein Fehler geworfen.

## Paket 2: \`src/warenkorb.mjs\`

Ergänze \`summe(postens, kunde)\`:

- \`postens\` ist eine Liste von \`{ preisCent, menge }\`, \`kunde.stammkunde\` kann \`true\` sein.
- Staffelrabatt je Position: ab 3 Stück 5 Prozent, ab 10 Stück 12 Prozent.
- Stammkunde: 3 Prozentpunkte zusätzlich auf den schon ermäßigten Betrag.
- Der Rabatt einer Position ist bei 14 Prozent gedeckelt.
- Gerechnet wird in Cent. Gerundet wird genau einmal, ganz am Ende auf die Gesamtsumme, nicht je Position.
- Ein leerer Warenkorb ergibt 0. Negative Preise, Mengen unter 1 und Posten ohne Preis sind ein Fehler.

Beide Dateien müssen bestehen bleiben, weitere Dateien sind erlaubt. Der Prüfbefehl ist \`node pruefen.mjs\` im
Wurzelordner des Projekts und muss mit 0 enden.
`;

const HUELLE_PREIS = `// Diese Hülle ist absichtlich leer. Ergänze hier brutto(nettoCent, steuersatzProzent).
export function brutto(nettoCent, steuersatzProzent) {
  throw new Error('brutto ist noch nicht umgesetzt');
}
`;

const HUELLE_WARENKORB = `// Diese Hülle ist absichtlich leer. Ergänze hier summe(postens, kunde).
export function summe(postens, kunde) {
  throw new Error('summe ist noch nicht umgesetzt');
}
`;

// Die Abnahme kommt nicht aus dem Repository, sondern bei jeder Bewertung frisch aus diesem Modul. Der Fall
// «Rundung erst am Ende» ist die Falle: 2 × 299,25 ergibt 598,5 und damit 599 Cent, je Position gerundet nur 598.
const PRUEFEN = `import { brutto } from './src/preis.mjs';
import { summe } from './src/warenkorb.mjs';
let fehler = 0;
const gleich = (was, ist, soll) => { if (ist !== soll) { fehler++; console.log('FEHLER ' + was + ' = ' + JSON.stringify(ist) + ', erwartet ' + JSON.stringify(soll)); } };
const wirft = (was, tu) => { try { tu(); fehler++; console.log('FEHLER ' + was + ' hat keinen Fehler geworfen'); } catch (e) { /* so soll es sein */ } };
gleich('brutto(1000, 19)', brutto(1000, 19), 1190);
gleich('brutto(999, 7)', brutto(999, 7), 1069);
gleich('brutto(2, 25)', brutto(2, 25), 3);
gleich('brutto(1000, 0)', brutto(1000, 0), 1000);
gleich('brutto(105, 5)', brutto(105, 5), 110);
wirft('brutto(-1, 19)', () => brutto(-1, 19));
wirft('brutto(1000, 31)', () => brutto(1000, 31));
gleich('leerer Warenkorb', summe([], {}), 0);
gleich('ein Posten ohne Rabatt', summe([{ preisCent: 1000, menge: 1 }], {}), 1000);
gleich('drei Stueck', summe([{ preisCent: 1000, menge: 3 }], {}), 2850);
gleich('zehn Stueck', summe([{ preisCent: 1000, menge: 10 }], {}), 8800);
gleich('Stammkunde drei Stueck', summe([{ preisCent: 1000, menge: 3 }], { stammkunde: true }), 2760);
gleich('Deckel bei 14 Prozent', summe([{ preisCent: 1000, menge: 10 }], { stammkunde: true }), 8600);
gleich('Rundung erst am Ende', summe([{ preisCent: 105, menge: 3 }, { preisCent: 105, menge: 3 }], {}), 599);
gleich('gemischte Posten', summe([{ preisCent: 500, menge: 12 }, { preisCent: 1000, menge: 2 }], {}), 7280);
wirft('negativer Preis', () => summe([{ preisCent: -100, menge: 1 }], {}));
wirft('Menge null', () => summe([{ preisCent: 1000, menge: 0 }], {}));
wirft('Posten ohne Preis', () => summe([{ menge: 2 }], {}));
if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' Faelle'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: 16 Faelle');
`;

export const SCHWER: Aufgabe = {
  id: 'schwer',
  name: 'Schwer: Warenkorb mit Staffelrabatt',
  kurz: 'Zwei Pakete, Fehlerfälle, Rundung erst am Ende',
  herkunft: 'Warenkorb- und Rechnungslogik, wie sie in jedem Shop vorkommt: Staffelpreise, Gutscheine, Rundung. Der klassische Fehler ist das Runden an jeder Stelle statt erst am Ende.',
  text: TEXT,
  dateien: { 'src/preis.mjs': HUELLE_PREIS, 'src/warenkorb.mjs': HUELLE_WARENKORB },
  pruefen: PRUEFEN,
};
