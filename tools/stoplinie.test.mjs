// Die Stopplinie im Reiter Vorhaben. Aufruf: node tools/stoplinie.test.mjs
// Der Fehler, der das ausgelöst hat: Stand die Linie auf einem inzwischen erledigten Vorhaben, wies der Server
// jede Änderung ab – auch das blosse Abschalten. Der Schalter war im ganzen Projekt nicht mehr bedienbar.
import assert from 'node:assert/strict';
import * as zustand from '../server/laeufer/zustand.ts';

const offen = (id) => ({ id, status: 'offen', gruppe: false });
const laeuft = (id) => ({ id, status: 'bearbeitung', gruppe: false });
const fertig = (id) => ({ id, status: 'umgesetzt', gruppe: false });
const kopf = (id) => ({ id, status: 'offen', gruppe: true });

const liste = [fertig('v-1'), offen('v-2'), kopf('v-3'), offen('v-4'), offen('v-5')];

// K1: Ein offenes Vorhaben bleibt als Ziel stehen.
assert.deepEqual(zustand.linieWaehlen(liste, { an: true, nach: 'v-2' }), { an: true, nach: 'v-2' });

// K2: Ein laufendes Vorhaben taugt ebenfalls als Ziel.
assert.deepEqual(zustand.linieWaehlen(liste, { an: true, nach: 'v-4' }), { an: true, nach: 'v-4' });

// K3: Erledigtes Ziel fällt still auf «automatisch» zurück, statt einen Fehler zu werfen.
assert.deepEqual(zustand.linieWaehlen(liste, { an: true, nach: 'v-1' }), { an: true, nach: null });

// K4: Auch ein verschwundenes Ziel oder ein Verbundkopf bricht nichts.
assert.deepEqual(zustand.linieWaehlen(liste, { an: true, nach: 'v-99' }), { an: true, nach: null });
assert.deepEqual(zustand.linieWaehlen(liste, { an: true, nach: 'v-3' }), { an: true, nach: null });

// K5: Abschalten geht immer, selbst wenn das alte Ziel längst erledigt ist.
assert.deepEqual(zustand.linieWaehlen(liste, { an: false, nach: 'v-1' }), { an: false, nach: null });

// K6: Ohne Angabe von «an» ist die Linie eingeschaltet (die Oberfläche schickt nur den Umschalter).
assert.deepEqual(zustand.linieWaehlen(liste, { nach: 'v-5' }), { an: true, nach: 'v-5' });

console.log('Stopplinie: alle Prüfungen bestanden');
