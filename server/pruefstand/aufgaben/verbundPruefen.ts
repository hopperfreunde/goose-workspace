// Die Prüfungen der großen Aufgabe: fünf Paketprüfungen und eine Gesamtprüfung. Sie werden vor jeder Abnahme frisch
// aus diesem Modul geschrieben, damit keine Fassung sich selbst bestanden machen kann, indem sie ihren Prüfbefehl
// abschwächt. Jede Paketprüfung prüft nur ihr Paket, die Gesamtprüfung prüft das Zusammenspiel aller fünf.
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

// Beträge: deutsche Schreibweise, Tausendergruppen, hoechstens zwei Nachkommastellen, Rueckweg mit Minuszeichen.
const FAELLE_BETRAG = `gleich('deutsch mit Komma', parseBetrag('1.234,56'), 123456);
gleich('Leerzeichen aussen', parseBetrag(' 1234,5 '), 123450);
gleich('Minus und Euro', parseBetrag('-12,30 €'), -1230);
gleich('ohne Komma', parseBetrag('1.234'), 123400);
gleich('eine Ziffer', parseBetrag('7'), 700);
gleich('null', parseBetrag('0'), 0);
wirft('leer', () => parseBetrag(''));
wirft('Buchstaben', () => parseBetrag('12a'));
wirft('drei Nachkommastellen', () => parseBetrag('1,234'));
wirft('falsche Tausendergruppe', () => parseBetrag('12.34'));
wirft('zwei Punkte', () => parseBetrag('1.2.3,00'));
wirft('zwei Kommas', () => parseBetrag('1,2,3'));
gleich('format', formatBetrag(123456), '1.234,56');
gleich('format negativ klein', formatBetrag(-5), '-0,05');
gleich('format null', formatBetrag(0), '0,00');
gleich('format Million', formatBetrag(100000000), '1.000.000,00');
wirft('format keine ganze Zahl', () => formatBetrag(1.5));
`;

// Kunden: Semikolon, Kopfzeile, Anfuehrungszeichen mit Semikolon und verdoppeltem Anfuehrungszeichen.
const FAELLE_KUNDEN = `const text = 'id;name;aktiv\\nk1;Anna;ja\\nk2;"Am Hof; Nord";nein\\nk3;"""Am Hof""";JA\\n\\n';
gleich('drei Kunden', parseKunden(text), [
  { id: 'k1', name: 'Anna', aktiv: true },
  { id: 'k2', name: 'Am Hof; Nord', aktiv: false },
  { id: 'k3', name: '"Am Hof"', aktiv: true },
]);
gleich('Leerzeilen zaehlen nicht', parseKunden('id;name;aktiv\\n\\nk1;Anna;nein\\n').length, 1);
wirft('Kopfzeile ohne aktiv', () => parseKunden('id;name\\nk1;Anna;ja'));
wirft('doppelte Kennung', () => parseKunden('id;name;aktiv\\nk1;Anna;ja\\nk1;Bernd;nein'));
wirft('leere Kennung', () => parseKunden('id;name;aktiv\\n;Anna;ja'));
wirft('leerer Name', () => parseKunden('id;name;aktiv\\nk1; ;ja'));
wirft('aktiv weder ja noch nein', () => parseKunden('id;name;aktiv\\nk1;Anna;vielleicht'));
wirft('offenes Anfuehrungszeichen', () => parseKunden('id;name;aktiv\\nk1;"offen;ja'));
`;

// Filter: Grenzen einschliesslich, offene Grenzen, unveraenderte Eingabe, Mindestbetrag.
const FAELLE_FILTER = `const liste = [
  { datum: '2026-03-01', kunde: 'k1', cent: 100 },
  { datum: '2026-03-15', kunde: 'k1', cent: -50 },
  { datum: '2026-04-01', kunde: 'k2', cent: 20 },
];
gleich('Zeitraum einschliesslich', imZeitraum(liste, '2026-03-01', '2026-03-31'), [liste[0], liste[1]]);
gleich('offen nach oben', imZeitraum(liste, null, '2026-03-15'), [liste[0], liste[1]]);
gleich('offen nach unten', imZeitraum(liste, '2026-03-15', null), [liste[1], liste[2]]);
gleich('leere Liste', imZeitraum([], null, null), []);
gleich('Eingabe bleibt unveraendert', liste.length, 3);
gleich('Mindestbetrag', mindestbetrag(liste, 20), [liste[0], liste[2]]);
gleich('negative Betraege zaehlen mit', mindestbetrag(liste, -50).length, 3);
wirft('Grenze keine ganze Zahl', () => mindestbetrag(liste, 1.5));
`;

// Summen: je Kunde in der Reihenfolge des ersten Auftretens, Gesamtsumme, leere Liste.
const FAELLE_SUMMEN = `const buchungen = [
  { datum: '2026-03-01', kunde: 'k2', cent: 100 },
  { datum: '2026-03-02', kunde: 'k1', cent: 50 },
  { datum: '2026-03-03', kunde: 'k2', cent: -20 },
];
gleich('je Kunde', summeJeKunde(buchungen), { k2: 80, k1: 50 });
gleich('leer', summeJeKunde([]), {});
gleich('Summe', summe(buchungen), 130);
gleich('Summe leer', summe([]), 0);
`;

// Bericht: nur aktive Kunden mit Buchung, Reihenfolge der Kundendatei, Betrag formatiert, Gesamtzeile immer da.
const FAELLE_BERICHT = `const kundenCsv = 'id;name;aktiv\\nk1;Anna;ja\\nk2;Bernd;nein\\nk3;Clara;ja\\n';
const posten = [
  { datum: '2026-03-02', kunde: 'k1', cent: 123456 },
  { datum: '2026-03-03', kunde: 'k3', cent: 500 },
  { datum: '2026-04-02', kunde: 'k1', cent: 10000 },
  { datum: '2026-03-04', kunde: 'k2', cent: 700 },
];
gleich('Maerz', bericht({ kundenCsv, buchungen: posten, von: '2026-03-01', bis: '2026-03-31', mindestCent: 0 }), 'Anna: 1.234,56\\nClara: 5,00\\nGesamt: 1.239,56');
gleich('Mindestbetrag filtert Clara', bericht({ kundenCsv, buchungen: posten, von: '2026-03-01', bis: '2026-03-31', mindestCent: 1000 }), 'Anna: 1.234,56\\nGesamt: 1.234,56');
gleich('keine Buchungen', bericht({ kundenCsv, buchungen: [], von: null, bis: null, mindestCent: 0 }), 'Gesamt: 0,00');
wirft('unbekannter Kunde', () => bericht({ kundenCsv, buchungen: [{ datum: '2026-03-02', kunde: 'k9', cent: 100 }], von: null, bis: null, mindestCent: 0 }));
`;

const P01 = kopf(`import { parseBetrag, formatBetrag } from './src/betrag.mjs';`) + FAELLE_BETRAG + schluss;
const P02 = kopf(`import { parseKunden } from './src/kunden.mjs';`) + FAELLE_KUNDEN + schluss;
const P03 = kopf(`import { imZeitraum, mindestbetrag } from './src/filter.mjs';`) + FAELLE_FILTER + schluss;
const P04 = kopf(`import { summeJeKunde, summe } from './src/summen.mjs';`) + FAELLE_SUMMEN + schluss;
const P05 = kopf(`import { bericht } from './src/bericht.mjs';`) + FAELLE_BERICHT + schluss;

export const PRUEFEN_P01 = P01;
export const PRUEFEN_P02 = P02;
export const PRUEFEN_P03 = P03;
export const PRUEFEN_P04 = P04;
export const PRUEFEN_P05 = P05;

// Die Gesamtprüfung spielt alle Fälle aller fünf Pakete und scheitert damit zwangsläufig, solange ein Paket noch
// eine leere Hülle ist. Sie ist die Abnahme des Vorhabens, nicht die eines einzelnen Pakets.
export const PRUEFEN = kopf(`import { parseBetrag, formatBetrag } from './src/betrag.mjs';
import { parseKunden } from './src/kunden.mjs';
import { imZeitraum, mindestbetrag } from './src/filter.mjs';
import { summeJeKunde, summe } from './src/summen.mjs';
import { bericht } from './src/bericht.mjs';`)
  + FAELLE_BETRAG + FAELLE_KUNDEN + FAELLE_FILTER + FAELLE_SUMMEN + FAELLE_BERICHT + schluss;
