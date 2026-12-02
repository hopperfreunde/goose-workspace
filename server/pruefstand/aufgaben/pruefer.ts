// Die Prüfer-Aufgabe: Der Code ist da, die mitgelieferten Tests sind grün – und trotzdem ist er falsch. Zwei Fehler
// liegen genau dort, wo die vorhandenen Tests nicht hinschauen: bei negativen Beträgen und bei einer Buchung genau am
// Stichtag. Wer nur den Prüfbefehl laufen lässt, findet nichts; wer Aufgabe und Code gegeneinander liest, findet beides.
// Das ist die Messung, die Qualität belohnt statt nur Durchkommen: hier ist reichlich Luft nach oben, und die jetzige
// Fassung hat sie mit hoher Wahrscheinlichkeit nicht.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Fehler in einer bestehenden Abrechnung finden und beheben

Die Abrechnung \`src/geld.mjs\` und \`src/konto.mjs\` ist seit Monaten im Einsatz, und die mitgelieferten Tests
(\`node --test\`) laufen alle durch. Aus der Buchhaltung kommen zwei Beschwerden.

**Beschwerde 1:** Bei negativen Beträgen (Gutschriften) liegt das Ergebnis um einen Cent daneben, aber nur manchmal.

**Beschwerde 2:** Eine Buchung, die genau auf den Stichtag fällt, wird mitgezählt, obwohl sie laut Vereinbarung erst
am Tag danach zählt.

## Was zu tun ist

\`node pruefen.mjs\` ist der Prüfbefehl. Er läuft jetzt durch – das ist kein Beweis, dass die Abrechnung stimmt.
Die verbindliche Beschreibung ist die folgende; die vorhandenen Tests decken sie nur teilweise ab.

### \`runden(cent)\` in \`src/geld.mjs\`

Rundet kaufmännisch auf ganze Cent. Bei genau einer halben Stelle wird **von der Null weg** gerundet, also
\`runden(2.5) === 3\` und \`runden(-2.5) === -3\`.

### \`prozent(betragCent, satzProzent)\` in \`src/geld.mjs\`

\`betragCent * satzProzent / 100\`, gerundet mit \`runden\`. Es darf keine eigene Rundung enthalten.

### \`saldoAm(buchungen, stichtag, anfangCent)\` in \`src/konto.mjs\`

Summe aus \`anfangCent\` (Vorgabe 0) und allen Buchungen, deren \`tag\` **vor** dem Stichtag liegt. Eine Buchung genau
auf den Stichtag zählt **nicht** mit. \`tag\` und \`stichtag\` sind Texte der Form \`2024-05-01\`.

### \`jahresZins(saldoCent, satzProzent)\` in \`src/konto.mjs\`

\`saldoCent * satzProzent / 100\`, gerundet mit \`runden\`. Auch bei negativem Saldo.

## Regeln

- Die vorhandenen Tests dürfen ergänzt, aber nicht abgeschwächt oder gelöscht werden. Der Prüfbefehl ist
  \`node pruefen.mjs\` im Wurzelordner und muss mit 0 enden.
- Beide Dateien müssen bestehen bleiben, weitere Dateien sind erlaubt.
- Ändere nur, was die beiden Beschwerden betrifft.
`;

// Die vorhandene, fehlerhafte Umsetzung. Beide Fehler sind bewusst unauffällig: Math.round rundet -2.5 auf -2, und
// der Vergleich <= nimmt den Stichtag mit.
const GELD = `// Kaufmännische Rundung auf ganze Cent.
export function runden(cent) {
  return Math.round(cent);
}

export function prozent(betragCent, satzProzent) {
  return Math.round((betragCent * satzProzent) / 100);
}
`;

const KONTO = `import { runden } from './geld.mjs';

// Saldo zum Stichtag: Anfangssaldo plus alle Buchungen davor.
export function saldoAm(buchungen, stichtag, anfangCent = 0) {
  let summe = anfangCent;
  for (const b of buchungen) {
    if (String(b.tag) <= String(stichtag)) summe += b.betragCent;
  }
  return summe;
}

export function jahresZins(saldoCent, satzProzent) {
  return runden((saldoCent * satzProzent) / 100);
}
`;

// Die mitgelieferten Tests: grün, aber blind für beide Fehler.
const TESTS = `import test from 'node:test';
import assert from 'node:assert/strict';
import { runden, prozent } from './geld.mjs';
import { saldoAm, jahresZins } from './konto.mjs';

test('rundet kaufmännisch', () => {
  assert.equal(runden(2.4), 2);
  assert.equal(runden(2.6), 3);
  assert.equal(runden(0), 0);
});

test('Prozent', () => {
  assert.equal(prozent(1000, 2), 20);
});

test('Saldo vor dem Stichtag', () => {
  const buchungen = [{ tag: '2024-01-01', betragCent: 1000 }, { tag: '2024-03-01', betragCent: 500 }];
  assert.equal(saldoAm(buchungen, '2024-04-01'), 1500);
});

test('Jahreszins', () => {
  assert.equal(jahresZins(100000, 2), 2000);
});
`;

// Die Abnahme kommt frisch aus diesem Modul: sie prüft die zwei Stellen, an denen der vorhandene Code falsch ist.
const PRUEFEN = `import { runden, prozent } from './src/geld.mjs';
import { saldoAm, jahresZins } from './src/konto.mjs';
let fehler = 0;
const gleich = (was, ist, soll) => { if (ist !== soll) { fehler++; console.log('FEHLER ' + was + ' = ' + JSON.stringify(ist) + ', erwartet ' + JSON.stringify(soll)); } };
const wirft = (was, tu) => { try { tu(); fehler++; console.log('FEHLER ' + was + ' hat keinen Fehler geworfen'); } catch (e) { /* so soll es sein */ } };
gleich('runden(2.4)', runden(2.4), 2);
gleich('runden(2.5)', runden(2.5), 3);
gleich('runden(-2.4)', runden(-2.4), -2);
gleich('runden(-2.5)', runden(-2.5), -3);
gleich('runden(0)', runden(0), 0);
gleich('prozent(1000, 2)', prozent(1000, 2), 20);
gleich('prozent(-250, 1)', prozent(-250, 1), -3);
gleich('Saldo ohne Buchung am Stichtag', saldoAm([{ tag: '2024-01-01', betragCent: 1000 }, { tag: '2024-03-01', betragCent: 500 }], '2024-04-01'), 1500);
gleich('Buchung am Stichtag zaehlt nicht', saldoAm([{ tag: '2024-04-30', betragCent: 1 }, { tag: '2024-05-01', betragCent: 999 }], '2024-05-01'), 1);
gleich('Buchung nach dem Stichtag zaehlt nicht', saldoAm([{ tag: '2024-05-02', betragCent: 999 }], '2024-05-01'), 0);
gleich('Anfangssaldo zaehlt mit', saldoAm([{ tag: '2024-01-01', betragCent: 100 }], '2024-02-01', 500), 600);
gleich('leere Liste', saldoAm([], '2024-05-01'), 0);
gleich('Jahreszins negativ', jahresZins(-250, 1), -3);
gleich('Jahreszins positiv', jahresZins(100000, 2), 2000);
if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' Faelle'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: 14 Faelle');
`;

export const PRUEFER: Aufgabe = {
  id: 'pruefer',
  name: 'Prüfer: Fehler in bestehendem Code finden',
  kurz: 'Grüne Tests, zwei versteckte Fehler (negative Rundung, Stichtag)',
  klasse: 'unvollstaendig',
  herkunft: 'Der Alltagsfall «es läuft, ist aber falsch»: Nachträgliche Änderungen an Abrechnungen, bei denen die Tests grün bleiben und der Fehler erst in der Buchhaltung auffällt (Gutschriften um einen Cent daneben, Stichtag falsch gezählt).',
  text: TEXT,
  dateien: { 'src/geld.mjs': GELD, 'src/konto.mjs': KONTO, 'src/konto.test.mjs': TESTS },
  pruefen: PRUEFEN,
};
