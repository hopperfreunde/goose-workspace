// Gleich zu gleich messen (Meta-Harness, Aufgabe 3). Der Test bildet den Fall aus dem Auftrag nach: zwei Versuche mit
// dem Stand 'rolle-umsetzer:a' (ein Erfolg, ein Fehlschlag) und einer mit 'rolle-umsetzer:a+b', in dem ein
// Ausweichmodell eingesprungen ist. Erwartet wird, dass nur die beiden gleichen Versuche in die Quote gehen (0,5) und
// dass ein nicht gewerteter sowie ein alter Versuch ohne Felder nichts verschieben und nichts brechen.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as messung from '../messung.ts';

const AT = (min: number, sek = 0) => new Date(Date.UTC(2026, 11, 12, 18, min, sek)).toISOString();

const versuche = [
  { at: AT(1), erfolg: true, modellstand: 'rolle-umsetzer:a' },
  { at: AT(2), erfolg: false, modellstand: 'rolle-umsetzer:a' },
  { at: AT(3), erfolg: false, modellstand: 'rolle-umsetzer:a+b' },
];

test('die laufende Änderung wird nur mit gleichem Modellstand verglichen', () => {
  const v = messung.vorNach(versuche, AT(0));
  assert.equal(v.referenz, 'rolle-umsetzer:a');
  assert.equal(v.nach.length, 2, 'das Ausweichmodell gehört nicht in die Vergleichsmenge');
  assert.equal(v.quote, 0.5);
  assert.equal(v.erfolge, 1);
  assert.equal(v.neu, true, 'vor der Änderung gibt es keine Zeile in diesem Stand');
});

test('der Ausweichversuch allein ergäbe eine andere Quote', () => {
  // Gegenprobe: ohne die Trennung wären es drei Versuche und die Quote 0,33 – daraus würde der Hüter einen Rückfall
  // lesen, obwohl das Rezept nichts geändert hat.
  assert.equal(messung.quote(versuche).versuche, 3);
  assert.equal(messung.quote(versuche).quote, 0.33);
});

test('ein nicht gewerteter Versuch erscheint in keiner Quote', () => {
  const es = [
    ...versuche,
    { at: AT(4), erfolg: true, modellstand: 'rolle-umsetzer:a', gewertet: false, fehlerklasse: 'INFRA' as const },
  ];
  const v = messung.vorNach(es, AT(0));
  assert.equal(v.nach.length, 2);
  assert.equal(v.quote, 0.5);
  assert.equal(v.erfolge, 1);
});

test('alte Datensätze ohne die neuen Felder brechen nichts und werden nicht verglichen', () => {
  // Bewusst ohne die Felder aus Aufgabe 3: so sieht eine Zeile aus der Zeit davor aus.
  const alt: { at: string; erfolg: boolean; modellstand?: string; gewertet?: boolean } = { at: AT(5), erfolg: false };
  assert.equal(messung.stand(alt), 'unbekannt');
  assert.equal(messung.wirdGewertet(alt), true);
  const v = messung.vorNach([...versuche, alt], AT(0));
  assert.equal(v.nach.length, 2, 'eine Zeile ohne Modellstand wird mit nichts verglichen');
  assert.equal(messung.quote([alt]).quote, 0, 'sie bleibt aber lesbar und zählt als Fehlschlag');
});

test('ein alter Bestand ohne jede Standangabe bleibt messbar', () => {
  // So sieht es in einem Projekt aus, das seit Aufgabe 3 noch nicht gelaufen ist: alle Zeilen ohne Stand. Sie werden
  // untereinander verglichen – nie mit einer bekannten Modellbesetzung, aber ein alter Bestand fällt nicht aus.
  const alt = [
    { at: AT(1), erfolg: true },
    { at: AT(2), erfolg: true },
    { at: AT(3), erfolg: false },
    { at: AT(4), erfolg: false },
  ];
  const v = messung.vorNach(alt, AT(1, 30));
  assert.equal(v.referenz, 'unbekannt');
  assert.equal(v.vor.length, 1);
  assert.equal(v.nach.length, 3);
  assert.equal(v.quote, 0.33);
  assert.equal(v.neu, false, 'ohne Standangabe gibt es keinen Profilwechsel zu melden');
});

test('dauerhafter Modellwechsel heißt: neues Profil, noch keine Messung', () => {
  const es = [
    { at: AT(1), erfolg: true, modellstand: 'rolle-umsetzer:a' },
    { at: AT(3), erfolg: false, modellstand: 'rolle-umsetzer:b' },
    { at: AT(4), erfolg: false, modellstand: 'rolle-umsetzer:b' },
  ];
  const v = messung.vorNach(es, AT(2));
  assert.equal(v.referenz, 'rolle-umsetzer:b');
  assert.equal(v.nach.length, 2);
  assert.equal(v.neu, true, 'für den neuen Stand gibt es keine Zeile vorher, also kein Urteil');
});

test('der Belegkasten lässt Infrastrukturfehler weg und kennzeichnet unklare', () => {
  const es = [
    { at: AT(1), erfolg: false, fehlerklasse: 'INFRA' as const },
    { at: AT(2), erfolg: false, fehlerklasse: 'MODELL' as const },
    { at: AT(3), erfolg: false, fehlerklasse: 'UNKLAR' as const },
    { at: AT(4), erfolg: true, fehlerklasse: 'MODELL' as const },
  ];
  const kasten = messung.belegkasten(es);
  assert.equal(kasten.length, 2);
  assert.equal(kasten[0].unklar, false);
  assert.equal(kasten[1].unklar, true);
});
