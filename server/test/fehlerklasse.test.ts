// Fehlerklassen und Wiederholung (Aufgabe 1, Meta-Harness).
// Zweck: Ein Fehlschlag wird nach seiner Ursache eingeordnet, bevor er als Modellfehler zählt. Nur so kann ein
// Ausfall der Infrastruktur (429, Netz, Prozessende) von einem fachlichen Fehlschlag des Modells unterschieden werden.
// Wartezeiten werden hier eingespritzt, damit der Test weder wartet noch Netzzugriff braucht.
import test from 'node:test';
import assert from 'node:assert/strict';
import { klassifiziere, mitWiederholung } from '../laeufer/gates/fehlerklasse.ts';

test('429 und 5xx sind Infrastruktur', () => {
  assert.equal(klassifiziere({ httpStatus: 429, tokensAus: 0, modellaufrufe: 1, inhaltLeer: true }), 'INFRA');
  assert.equal(klassifiziere({ httpStatus: 503, tokensAus: 0, modellaufrufe: 1, inhaltLeer: true }), 'INFRA');
});

test('Prozessende vor dem ersten Modellaufruf ist Infrastruktur', () => {
  assert.equal(klassifiziere({ tokensAus: 0, modellaufrufe: 0, inhaltLeer: true, abbruch: 'prozessfehler' }), 'INFRA');
});

test('keine Ausgabetokens bei leerem Inhalt ist Infrastruktur', () => {
  assert.equal(klassifiziere({ tokensAus: 0, modellaufrufe: 3, inhaltLeer: true }), 'INFRA');
});

test('Stillewächter ist unklar', () => {
  assert.equal(klassifiziere({ tokensAus: 900, modellaufrufe: 4, inhaltLeer: false, abbruch: 'stillewaechter' }), 'UNKLAR');
});

test('gescheiterter Prüfbefehl ist ein Modellfehler', () => {
  assert.equal(klassifiziere({ tokensAus: 12000, modellaufrufe: 6, inhaltLeer: false, pruefbefehlExit: 1 }), 'MODELL');
});

test('bestandener Prüfbefehl ist kein Fehlschlag', () => {
  assert.equal(klassifiziere({ tokensAus: 12000, modellaufrufe: 6, inhaltLeer: false, pruefbefehlExit: 0 }), null);
});

// Zeichnet die Wartezeiten auf und wartet nicht wirklich; die Ergebnisse kommen aus einer festen Reihe.
function reihe(klassen: (string | null)[]) {
  const warten: number[] = [];
  let i = 0;
  return {
    warten,
    lauf: async () => ({ nr: ++i }),
    klasseVon: () => (klassen[i - 1] ?? null) as any,
    schlafe: async (ms: number) => { warten.push(ms); },
  };
}

test('zwei Infrastrukturfehler, danach Erfolg: drei Versuche, gewertet, Wartezeiten 20 und 60 Sekunden', async () => {
  const r = reihe(['INFRA', 'INFRA', null]);
  const x = await mitWiederholung(r.lauf, r.klasseVon, { schlafe: r.schlafe });
  assert.equal(x.versuche, 3);
  assert.equal(x.gewertet, true);
  assert.deepEqual(r.warten, [20000, 60000]);
});

test('drei Infrastrukturfehler: drei Versuche, nicht gewertet', async () => {
  const r = reihe(['INFRA', 'INFRA', 'INFRA']);
  const x = await mitWiederholung(r.lauf, r.klasseVon, { schlafe: r.schlafe });
  assert.equal(x.versuche, 3);
  assert.equal(x.gewertet, false);
});

test('unklar wird genau einmal wiederholt und bleibt gewertet', async () => {
  const r = reihe(['UNKLAR', 'UNKLAR']);
  const x = await mitWiederholung(r.lauf, r.klasseVon, { schlafe: r.schlafe });
  assert.equal(x.versuche, 2);
  assert.equal(x.gewertet, true);
});

test('ein Modellfehler wird nie wiederholt', async () => {
  const r = reihe(['MODELL']);
  const x = await mitWiederholung(r.lauf, r.klasseVon, { schlafe: r.schlafe });
  assert.equal(x.versuche, 1);
  assert.equal(x.gewertet, true);
});
