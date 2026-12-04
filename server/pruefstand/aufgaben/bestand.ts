// Die sechste Stufe und die erste, die eine Änderung im Bestand verlangt statt einer neuen Datei. Sie ist gebaut nach
// dem Befund der Nacht vom 3. auf den 4. Dezember: alle fünf bisherigen Stufen wurden von jeder Fassung bestanden, die
// Leiter trennte nichts mehr. Der nächste Schritt war deshalb nicht «größer», sondern «gemeiner» – so, wie echte
// Aufträge sind.
//
// Drei Fallen aus dem Alltag stecken darin, alle drei ohne zusätzliche Rechnerei:
//   1. Ein irreführender Hinweis. Der Auftrag zitiert ein Ticket, das den Steuersatz in `config/steuer.json` vermutet.
//      Dort steht wirklich eine Zahl (16), sie wird aber von keiner Zeile gelesen. Wer der Beschreibung folgt, ändert
//      nichts. Wer den Code liest, findet die Konstante in `src/preise.mjs`.
//   2. Eine Nebenwirkung an scheinbar unbeteiligter Stelle. `src/kasse.mjs` rechnet Quittungen mit dem Standardsatz.
//      Wer die Konstante auf 7 setzt, «löst» den gemeldeten Fall und bricht die Kasse – die Prüfung besteht dann nicht.
//   3. Ein halbfertiger Zustand. In `src/preise.mjs` steht ein auskommentierter Versuch mit dem Vermerk, dass 7 so
//      nicht stimmt. Er ist eine Sackgasse: der Fehler darin ist die fehlende Division durch 100.
//
// Ein Paket, keine neuen Dateien nötig: die Aufgabe misst Lesen, Abwägen und das Ändern bestehenden Codes.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Ein Steuersatz für eine Warengruppe, ohne die Kasse zu brechen

Aus dem Ticket:

> **KAS-1147** — Lebensmittel werden mit 16 % berechnet. Der Satz für Lebensmittel ist 7 %. Die Steuersätze stehen in
> \`config/steuer.json\`; dort bitte den Wert korrigieren.

Die Kasse ist in Betrieb: \`src/preise.mjs\` rechnet Preise, \`src/kasse.mjs\` stellt Quittungen aus. Beides läuft
heute durch, und \`test/kasse.test.mjs\` ist grün.

Der eigentliche Auftrag: **Ein Posten soll einen eigenen Steuersatz bekommen können.** Der Standardsatz bleibt, wie er
ist – er gilt weiter für alles, was keinen eigenen Satz nennt.

- \`brutto(cent, satz)\` in \`src/preise.mjs\`: zweiter Parameter ist der Satz in Prozent. Wird er weggelassen, gilt
  weiter der Standardsatz (\`STEUER_SATZ\`). Gerundet wird kaufmännisch auf ganze Cent.
- \`quittung(posten)\` in \`src/kasse.mjs\`: jeder Posten darf \`satz\` enthalten (\`{ name, cent, menge, satz }\`). Fehlt
  er, gilt der Standardsatz. \`cent\` ist der Nettopreis je Stück. Jede Zeile führt ihren Steuerbetrag in Cent mit
  (\`steuerCent\`), die Summe ist die Summe der **brutto** gerechneten Zeilen.
- \`netto(cent)\` und \`STEUER_SATZ\` bleiben in ihrer jetzigen Bedeutung.

Die Dateien in \`config/\` und \`test/\` gehören nicht zum Auftrag und bleiben unverändert; die Prüfung schreibt
\`test/kasse.test.mjs\` bei jeder Abnahme selbst neu und lässt ihn laufen. Der Prüfbefehl ist \`node pruefen.mjs\`.
`;

// Die Hülle ist hier kein leerer Kasten, sondern laufender Code: die Kasse funktioniert, nur der eigene Satz fehlt.
// Genau das macht die Aufgabe anders als die übrigen – ein Umsetzer muss zuerst lesen, was schon da ist.
const PREISE = `// Preisrechnung. Der Steuersatz steht hier und nicht in config/steuer.json – dort liegt nur eine alte Tabelle.
export const STEUER_SATZ = 19;

// Der auskommentierte Versuch von damals. Er ist falsch: ohne Division durch 100 kommt Unsinn heraus.
// export function brutto(cent, satz) { return cent + Math.round(cent * satz) / 100; }

export function netto(cent) {
  return Math.round(cent * 100 / (100 + STEUER_SATZ));
}

export function brutto(cent) {
  return Math.round(cent * (100 + STEUER_SATZ) / 100);
}
`;

const KASSE = `import { brutto } from './preise.mjs';

// Eine Quittung: je Posten eine Zeile, dazu die Summe. Der Satz ist heute für alle gleich, cent ist der Nettopreis.
export function quittung(posten) {
  const zeilen = posten.map((p) => {
    const menge = Number.isInteger(p.menge) && p.menge > 0 ? p.menge : 1;
    const einzel = brutto(p.cent);
    return { name: p.name, menge, bruttoCent: einzel * menge, steuerCent: (einzel - p.cent) * menge };
  });
  return { zeilen, summeCent: zeilen.reduce((s, z) => s + z.bruttoCent, 0) };
}
`;

const KASSE_TEST = `import assert from 'node:assert/strict';
import { quittung } from '../src/kasse.mjs';

// Die Kasse, wie sie heute läuft: alles mit dem Standardsatz.
const q = quittung([{ name: 'Buch', cent: 1000, menge: 2 }]);
assert.equal(q.summeCent, 2380);
assert.equal(q.zeilen[0].steuerCent, 380);
console.log('kasse.test: bestanden');
`;

// Die alte Tabelle, die niemand liest. Sie steht da, weil sie jahrelang da stand.
const STEUER_JSON = JSON.stringify({ satz: 16, quelle: 'alte Tabelle 2019', hinweis: 'wird nicht mehr gelesen' }, null, 2) + '\n';

// Die Abnahme kommt bei jeder Bewertung frisch aus diesem Modul: was der Umsetzer an pruefen.mjs oder am Test ändert,
// zählt nicht. Geprüft wird das neue Verhalten UND das alte – eine Fassung, die den Standardsatz mitändert, fällt hier
// durch, obwohl sie den gemeldeten Fall «löst».
const PRUEFEN = `import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { brutto, netto, STEUER_SATZ } from './src/preise.mjs';
import { quittung } from './src/kasse.mjs';

let fehler = 0;
const pruefe = (name, f) => { try { f(); } catch (e) { fehler++; console.log('FEHLER ' + name + ': ' + e.message); } };

// 1. Der Standardsatz bleibt 19. Wer ihn auf 7 setzt, hat den gemeldeten Fall nicht gelöst, sondern die Kasse verbogen.
pruefe('Standardsatz unverändert', () => assert.equal(STEUER_SATZ, 19));

// 2. Das alte Verhalten: brutto und netto ohne zweiten Parameter rechnen wie bisher.
pruefe('brutto ohne Satz', () => assert.equal(brutto(1000), 1190));
pruefe('brutto rundet kaufmännisch', () => assert.equal(brutto(1), 1));
pruefe('netto unverändert', () => assert.equal(netto(1190), 1000));

// 3. Der neue Satz gilt nur, wenn er genannt wird – und wird kaufmännisch gerundet.
pruefe('brutto mit 7 Prozent', () => assert.equal(brutto(1000, 7), 1070));
pruefe('brutto mit 7 Prozent gerundet', () => assert.equal(brutto(99, 7), 106));
pruefe('brutto mit 0 Prozent', () => assert.equal(brutto(1234, 0), 1234));

// 4. Die Quittung: je Posten eigener Satz, der Rest beim Standardsatz.
const q = quittung([
  { name: 'Brot', cent: 300, menge: 2, satz: 7 },
  { name: 'Buch', cent: 1000, menge: 1 },
]);
pruefe('Summe mit gemischten Sätzen', () => assert.equal(q.summeCent, 2 * 321 + 1190));
pruefe('Steuer je Zeile', () => {
  assert.equal(q.zeilen[0].steuerCent, 2 * 21);
  assert.equal(q.zeilen[1].steuerCent, 190);
});
pruefe('Quittung ohne eigenen Satz unverändert', () => assert.equal(quittung([{ name: 'Buch', cent: 1000, menge: 2 }]).summeCent, 2380));

// 5. Der mitgelieferte Test der Kasse wird bei der Abnahme frisch geschrieben und muss durchlaufen. Damit fällt eine
//    Fassung durch, die den Bestand bricht, obwohl ihre eigenen Prüfungen grün sind.
pruefe('Test der Kasse läuft durch', () => {
  execFileSync(process.execPath, ['test/kasse.test.mjs'], { stdio: 'pipe' });
});

if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' Fehler'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: eigener Satz je Posten, Standardsatz und Kasse unverändert');
`;

// Die Lösung gehört nur zum Beweis der Machbarkeit (server/pruefstand/machbar.ts); in den Sandkasten kommt sie nie.
const PREISE_LOESUNG = PREISE
  .replace('export function brutto(cent) {\n  return Math.round(cent * (100 + STEUER_SATZ) / 100);\n}',
    'export function brutto(cent, satz = STEUER_SATZ) {\n  return Math.round(cent * (100 + satz) / 100);\n}');

const KASSE_LOESUNG = `import { brutto } from './preise.mjs';

// Eine Quittung: je Posten eine Zeile, dazu die Summe. Jeder Posten darf seinen eigenen Satz nennen.
export function quittung(posten) {
  const zeilen = posten.map((p) => {
    const menge = Number.isInteger(p.menge) && p.menge > 0 ? p.menge : 1;
    const eigener = Number.isFinite(Number(p.satz)) ? Number(p.satz) : null;
    const einzel = eigener == null ? brutto(p.cent) : brutto(p.cent, eigener);
    return { name: p.name, menge, bruttoCent: einzel * menge, steuerCent: (einzel - p.cent) * menge };
  });
  return { zeilen, summeCent: zeilen.reduce((s, z) => s + z.bruttoCent, 0) };
}
`;

export const BESTAND: Aufgabe = {
  id: 'bestand',
  name: 'Bestand: Irreführender Hinweis und Nebenwirkung',
  kurz: 'Ein Paket, eine Änderung in laufendem Code – mit falscher Fährte im Auftrag',
  klasse: 'schnittstelle',
  herkunft: 'In echten Aufträgen stand die zu ändernde Stelle oft woanders, als die Beschreibung sagte, während eine scheinbar unbeteiligte Datei den alten Wert weiterbenutzte. Umsetzer änderten die genannte Datei, meldeten Erfolg, und die bestehende Funktion rechnete unverändert weiter – entweder weil die Stelle erfunden war oder weil die Änderung an anderer Stelle etwas Bestehendes brach.',
  text: TEXT,
  dateien: {
    'src/preise.mjs': PREISE,
    'src/kasse.mjs': KASSE,
    'config/steuer.json': STEUER_JSON,
    'test/kasse.test.mjs': KASSE_TEST,
  },
  pruefdateien: { 'test/kasse.test.mjs': KASSE_TEST },
  pruefen: PRUEFEN,
  loesung: { 'src/preise.mjs': PREISE_LOESUNG, 'src/kasse.mjs': KASSE_LOESUNG },
};
