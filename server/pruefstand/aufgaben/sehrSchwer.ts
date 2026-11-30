// Die vierte Aufgabe: Parkhaus-Abrechnung in drei Paketen. Sie ist deutlich schwerer als die anderen, weil hier
// zuerst gedacht und dann gebaut werden muss: Ein Tag wird erst verschmolzen und dann berechnet, aneinandergrenzende
// Abschnitte sind ein Abschnitt, und je Abschnitt gilt der Deckel – nicht in der Summe. Wer die Abschnitte einfach
// addiert, rechnet überlappende Zeiten doppelt und zahlt den Grundpreis zweimal. Dazu «angefangene» Viertelstunde:
// 31 Minuten sind drei Viertelstunden, nicht zwei. Das ist die Spitze der Leiter, an der die jetzige Fassung scheitern
// darf; nur eine Fassung, die auch hier besteht, ist wirklich besser.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Parkhaus-Abrechnung in drei Paketen

## Paket 1: \`src/zeiten.mjs\`

Ergänze zwei Funktionen:

\`verschmelze(liste)\` – macht aus einer Liste von Zeitabschnitten \`{ von, bis }\` eine Liste ohne Überlappung.

- \`von\` und \`bis\` sind ganze Minuten nach Mitternacht, \`0 <= von < bis <= 1440\`.
- Überlappende Abschnitte **und** unmittelbar aneinandergrenzende (\`bis\` gleich \`von\` des nächsten) werden zu einem
  Abschnitt zusammengefasst.
- Das Ergebnis ist neu, aufsteigend nach \`von\` sortiert; die übergebene Liste und ihre Einträge bleiben unverändert.
- Eine leere Liste ergibt eine leere Liste.
- Ungültige Einträge (kein Objekt, \`von\` oder \`bis\` keine ganze Zahl, \`von >= bis\`, Werte außerhalb 0 bis 1440)
  lösen einen Fehler aus.

\`laenge(abschnitte)\` – Summe der Minuten einer (schon verschmolzenen) Liste.

## Paket 2: \`src/tarif.mjs\`

\`preis(abschnitte, tarif)\` – rechnet eine **verschmolzene** Liste ab. \`tarif\` ist
\`{ grundCent, jeAngefangeneViertelstundeCent, hoechstCent }\`.

- Je Abschnitt: einmal \`grundCent\`, dazu je **angefangene** 15 Minuten \`jeAngefangeneViertelstundeCent\`.
  Ein Abschnitt von 31 Minuten sind also drei Viertelstunden, einer von 60 Minuten vier.
- \`hoechstCent\` deckelt **je Abschnitt**, nicht die Summe.
- Das Ergebnis ist eine ganze Zahl in Cent; eine leere Liste ergibt 0.

## Paket 3: \`src/abrechnung.mjs\`

\`rechnung(tage, tarif)\` – \`tage\` ist eine Liste von \`{ abschnitte: [...] }\`.

- Die Abschnitte eines Tages werden **erst verschmolzen** (\`verschmelze\`) und dann mit \`preis\` gerechnet. Zwei
  überlappende Abschnitte dürfen niemals doppelt bezahlt werden, ebenso wenig der Grundpreis zweimal für dieselbe
  durchgehende Parkzeit.
- Ein Tag ohne Abschnitte kostet 0.
- Die Tagessummen werden addiert. Das Ergebnis ist eine ganze Zahl in Cent.

## Regeln

- Die drei Dateien müssen bestehen bleiben, weitere Dateien sind erlaubt.
- Der Prüfbefehl ist \`node pruefen.mjs\` im Wurzelordner und muss mit 0 enden.
`;

const HUELLE_ZEITEN = `// Diese Hülle ist absichtlich leer. Ergänze verschmelze(liste) und laenge(abschnitte).
export function verschmelze(liste) {
  throw new Error('verschmelze ist noch nicht umgesetzt');
}

export function laenge(abschnitte) {
  throw new Error('laenge ist noch nicht umgesetzt');
}
`;

const HUELLE_TARIF = `// Diese Hülle ist absichtlich leer. Ergänze preis(abschnitte, tarif).
export function preis(abschnitte, tarif) {
  throw new Error('preis ist noch nicht umgesetzt');
}
`;

const HUELLE_ABRECHNUNG = `// Diese Hülle ist absichtlich leer. Ergänze rechnung(tage, tarif).
export function rechnung(tage, tarif) {
  throw new Error('rechnung ist noch nicht umgesetzt');
}
`;

// Die Abnahme kommt bei jeder Bewertung frisch aus diesem Modul. Der Tarif ist so gewählt, dass jede Falle eine
// eindeutige Zahl ergibt: 31 Minuten sind drei Viertelstunden (250, nicht 200), der Deckel greift je Abschnitt, und
// zwei überlappende Abschnitte ergeben einen durchgehenden Abschnitt mit einem Grundpreis (400, nicht 600).
const PRUEFEN = `import { verschmelze, laenge } from './src/zeiten.mjs';
import { preis } from './src/tarif.mjs';
import { rechnung } from './src/abrechnung.mjs';
let fehler = 0;
const gleich = (was, ist, soll) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) { fehler++; console.log('FEHLER ' + was + ' = ' + JSON.stringify(ist) + ', erwartet ' + JSON.stringify(soll)); } };
const wirft = (was, tu) => { try { tu(); fehler++; console.log('FEHLER ' + was + ' hat keinen Fehler geworfen'); } catch (e) { /* so soll es sein */ } };
const T = { grundCent: 100, jeAngefangeneViertelstundeCent: 50, hoechstCent: 1000 };
gleich('leere Liste', verschmelze([]), []);
gleich('angrenzend wird eins', verschmelze([{ von: 30, bis: 60 }, { von: 0, bis: 30 }]), [{ von: 0, bis: 60 }]);
gleich('ueberlappung', verschmelze([{ von: 0, bis: 20 }, { von: 10, bis: 40 }, { von: 50, bis: 60 }]), [{ von: 0, bis: 40 }, { von: 50, bis: 60 }]);
gleich('enthalten', verschmelze([{ von: 0, bis: 10 }, { von: 5, bis: 8 }]), [{ von: 0, bis: 10 }]);
const eingabe = [{ von: 0, bis: 10 }, { von: 5, bis: 20 }];
verschmelze(eingabe);
gleich('Eingabe bleibt unveraendert', eingabe, [{ von: 0, bis: 10 }, { von: 5, bis: 20 }]);
wirft('von gleich bis', () => verschmelze([{ von: 10, bis: 10 }]));
wirft('ausserhalb des Tages', () => verschmelze([{ von: 0, bis: 1441 }]));
wirft('keine ganze Zahl', () => verschmelze([{ von: 0.5, bis: 10 }]));
gleich('laenge', laenge([{ von: 0, bis: 40 }, { von: 50, bis: 60 }]), 50);
gleich('preis eine Stunde', preis([{ von: 0, bis: 60 }], T), 300);
gleich('angefangene Viertelstunde', preis([{ von: 0, bis: 31 }], T), 250);
gleich('Deckel je Abschnitt', preis([{ von: 0, bis: 600 }], T), 1000);
gleich('zwei Abschnitte', preis([{ von: 0, bis: 60 }, { von: 120, bis: 150 }], T), 500);
gleich('leere Abschnitte', preis([], T), 0);
gleich('ueberlappende Zeit nur einmal', rechnung([{ abschnitte: [{ von: 0, bis: 60 }, { von: 30, bis: 90 }] }], T), 400);
gleich('Tag ohne Abschnitte', rechnung([{ abschnitte: [] }, { abschnitte: [{ von: 0, bis: 15 }] }], T), 150);
gleich('keine Tage', rechnung([], T), 0);
if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' Faelle'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: 16 Faelle');
`;

export const SEHR_SCHWER: Aufgabe = {
  id: 'sehrSchwer',
  name: 'Sehr schwer: Parkhaus in drei Paketen',
  kurz: 'Drei Pakete, erst verschmelzen dann rechnen, Deckel je Abschnitt',
  herkunft: 'Zeit- und Tarifrechnung mit überlappenden Abschnitten: Parkhaus, Besprechungszimmer, Ladezeiten, Schichtpläne. Der Fehler, der real passiert, ist doppelt gezählte Zeit, weil erst gerechnet und nicht vorher verschmolzen wird.',
  text: TEXT,
  dateien: {
    'src/zeiten.mjs': HUELLE_ZEITEN,
    'src/tarif.mjs': HUELLE_TARIF,
    'src/abrechnung.mjs': HUELLE_ABRECHNUNG,
  },
  pruefen: PRUEFEN,
};
