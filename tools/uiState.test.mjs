// Prueft den gespeicherten Oberflaechenzustand: node tools/uiState.test.mjs
import assert from 'node:assert/strict';

// Der lokale Speicher des Browsers, hier als einfacher Ersatz.
const speicher = new Map();
globalThis.localStorage = {
  getItem: (k) => (speicher.has(k) ? speicher.get(k) : null),
  setItem: (k, v) => speicher.set(k, String(v)),
  removeItem: (k) => speicher.delete(k),
};

const { lesen, merken, vergessen } = await import('../web/src/uiState.ts');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Unsinn im Speicher wird auf die Grenzen gebracht, statt die Ansicht zu zerlegen.
speicher.set('gw.ui', JSON.stringify({ open: { p1: true, p2: 'ja' }, sbW: 9999, actW: 'abc', actFull: 'nein' }));
const a = lesen();
assert.deepEqual(a.open, { p1: true }, 'nur echte Wahrheitswerte je Projekt');
assert.equal(a.sbW, 520, 'Breite der linken Leiste auf die Grenze gekappt');
assert.equal(a.actW, undefined, 'unlesbare Breite wird verworfen');
assert.equal(a.actFull, undefined, 'unlesbarer Schalter wird verworfen');

// 2. Gesammeltes Schreiben: nach kurzer Wartezeit steht der neue Stand im Speicher.
merken({ actW: 600, actFull: true, leftHidden: false });
await warte(500);
const roh = JSON.parse(speicher.get('gw.ui'));
assert.equal(roh.sbW, 520, 'unveraenderte Felder bleiben erhalten');
assert.equal(roh.actW, 600);
assert.equal(roh.actFull, true);
assert.deepEqual(roh.open, { p1: true });

// 3. Zuruecksetzen raeumt Speicher und Zwischenspeicher.
vergessen();
assert.equal(speicher.has('gw.ui'), false);
assert.deepEqual(lesen(), {}, 'nach dem Zuruecksetzen ist nichts mehr gemerkt');

console.log('Oberflaechenzustand: alle Pruefungen bestanden');
