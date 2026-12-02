// Die schwere Aufgabe: zwei Pakete, die nacheinander dran sind, mit Fehlerfällen und einer echten Falle – gerundet
// wird erst am Ende. Eine naheliegende Lösung rundet je Position und liegt dann um einen Cent daneben. Ausserdem
// braucht es hier wirklich zwei Arbeitsordner und zwei Zusammenführungen, also mehr als ein einzelner Handgriff.
//
// Jedes Paket hat seinen eigenen Prüfbefehl. Das ist keine Bequemlichkeit, sondern der Unterschied zwischen einer
// Messung des Rezepts und einer Messung des Zufalls: solange die Abnahme von Paket 1 auch Paket 2 prüft, kann Paket 1
// gar nicht bestehen, das Paket wird nach zwei Fehlversuchen eskaliert, und die Aufgabe misst nicht mehr, wie gut
// umgesetzt wird, sondern nur, ob der Planer die Prüfbefehle richtig zuordnet. Genau das ist in den Läufen vom
// 2. Dezember passiert (P01 fünfmal «blockiert: node pruefen.mjs prueft auch summe()»). Erst die Abnahme des ganzen
// Vorhabens prüft wieder alles.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Warenkorb mit Staffelrabatt

Diesmal sind es zwei Pakete, die aufeinander folgen. Jedes Paket hat seinen eigenen Prüfbefehl; der Prüfbefehl des
ganzen Vorhabens läuft erst durch, wenn beide Pakete umgesetzt und zusammengeführt sind.

## Paket 1: \`src/preis.mjs\` — Prüfbefehl \`node pruefen-p01.mjs\`

Ergänze \`brutto(nettoCent, steuersatzProzent)\`:

- \`nettoCent\` sind ganze Cent, \`steuersatzProzent\` sind Prozent von 0 bis 30, auch 0 ist erlaubt.
- Das Ergebnis sind ganze Cent, kaufmännisch gerundet.
- Ist \`nettoCent\` negativ oder liegt der Steuersatz außerhalb 0 bis 30, wird ein Fehler geworfen.

## Paket 2: \`src/warenkorb.mjs\` — Prüfbefehl \`node pruefen-p02.mjs\`

Ergänze \`summe(postens, kunde)\`:

- \`postens\` ist eine Liste von \`{ preisCent, menge }\`, \`kunde.stammkunde\` kann \`true\` sein.
- Staffelrabatt je Position: ab 3 Stück 5 Prozent, ab 10 Stück 12 Prozent.
- Stammkunde: 3 Prozentpunkte zusätzlich auf den schon ermäßigten Betrag.
- Der Rabatt einer Position ist bei 14 Prozent gedeckelt.
- Gerechnet wird in Cent. Gerundet wird genau einmal, ganz am Ende auf die Gesamtsumme, nicht je Position.
- Ein leerer Warenkorb ergibt 0. Negative Preise, Mengen unter 1 und Posten ohne Preis sind ein Fehler.

## Regeln

- Die Abnahme eines Pakets ist genau der Prüfbefehl, der bei diesem Paket steht. \`node pruefen.mjs\` prüft das ganze
  Vorhaben; er ist nicht die Abnahme eines einzelnen Pakets, weil er auch die noch leeren Dateien des anderen Pakets
  prüft.
- Beide Dateien müssen bestehen bleiben, weitere Dateien sind erlaubt.
- Alle Prüfbefehle laufen im Wurzelordner des Projekts und müssen mit 0 enden.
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

// Die Prüfungen bestehen aus Bausteinen: Kopf, Fälle, Schluss. So ist der Paketprüfbefehl derselbe Code wie der
// Abschnitt der Gesamtprüfung und kann nicht auseinanderlaufen.
const kopf = (importe: string) => importe + `
let fehler = 0;
let faelle = 0;
const gleich = (was, ist, soll) => { faelle++; if (JSON.stringify(ist) !== JSON.stringify(soll)) { fehler++; console.log('FEHLER ' + was + ' = ' + JSON.stringify(ist) + ', erwartet ' + JSON.stringify(soll)); } };
const wirft = (was, tu) => { faelle++; try { tu(); fehler++; console.log('FEHLER ' + was + ' hat keinen Fehler geworfen'); } catch (e) { /* so soll es sein */ } };
`;

const schluss = `
if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' von ' + faelle + ' Faellen'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: ' + faelle + ' Faelle');
`;

// Der Rundungsfall ist die Falle: 2 × 299,25 ergibt 598,5 und damit 599 Cent, je Position gerundet nur 598.
const FAELLE_PREIS = `gleich('brutto(1000, 19)', brutto(1000, 19), 1190);
gleich('brutto(999, 7)', brutto(999, 7), 1069);
gleich('brutto(2, 25)', brutto(2, 25), 3);
gleich('brutto(1000, 0)', brutto(1000, 0), 1000);
gleich('brutto(105, 5)', brutto(105, 5), 110);
wirft('brutto(-1, 19)', () => brutto(-1, 19));
wirft('brutto(1000, 31)', () => brutto(1000, 31));
`;

const FAELLE_WARENKORB = `gleich('leerer Warenkorb', summe([], {}), 0);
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
`;

// Paket 1 prüft nur die eigene Datei; Paket 2 nur die eigene. Beide sind Teil der Gesamtprüfung, die am Ende
// frisch aus diesem Modul geschrieben wird und deshalb nicht durch eine geänderte Datei im Sandkasten täuschbar ist.
const PRUEFEN_P01 = kopf(`import { brutto } from './src/preis.mjs';`) + FAELLE_PREIS + schluss;
const PRUEFEN_P02 = kopf(`import { summe } from './src/warenkorb.mjs';`) + FAELLE_WARENKORB + schluss;
const PRUEFEN = kopf(`import { brutto } from './src/preis.mjs';\nimport { summe } from './src/warenkorb.mjs';`) + FAELLE_PREIS + FAELLE_WARENKORB + schluss;

export const SCHWER: Aufgabe = {
  id: 'schwer',
  name: 'Schwer: Warenkorb mit Staffelrabatt',
  kurz: 'Zwei Pakete, Fehlerfälle, Rundung erst am Ende',
  klasse: 'rundung',
  herkunft: 'Warenkorb- und Rechnungslogik, wie sie in jedem Shop vorkommt: Staffelpreise, Gutscheine, Rundung. Der klassische Fehler ist das Runden an jeder Stelle statt erst am Ende.',
  text: TEXT,
  dateien: { 'src/preis.mjs': HUELLE_PREIS, 'src/warenkorb.mjs': HUELLE_WARENKORB },
  // Die Paketprüfungen sind Maßstab, nicht Arbeitsstoff: sie werden bei jeder Abnahme frisch geschrieben.
  pruefdateien: { 'pruefen-p01.mjs': PRUEFEN_P01, 'pruefen-p02.mjs': PRUEFEN_P02 },
  pruefen: PRUEFEN,
};
