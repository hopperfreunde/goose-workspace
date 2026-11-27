// Prüft die Listenregeln der Vorschläge des Einschätzers: node tools/entwuerfe.test.mjs
import assert from 'node:assert/strict';
import { mische, entferne, mitUid, naechsteRunde, normiere } from '../web/src/entwuerfe.ts';

const e = (titel, extra = {}) => ({ titel, abhaengig: [], abhaengigNeu: [], ...extra });

// 1. Chronologisch: alte zuerst, neue hinten, keine Obergrenze
const alt = mitUid(Array.from({ length: 9 }, (_, i) => e('Alt ' + i)));
const m1 = mische(alt, [e('Neu A'), e('Neu B', { abhaengigNeu: [0] })]);
assert.equal(m1.liste.length, 11);
assert.deepEqual(m1.liste.map((d) => d.titel).slice(8), ['Alt 8', 'Neu A', 'Neu B']);
assert.deepEqual(m1.liste[10].abhaengigNeu, [9], 'Verweis der neuen Antwort wird um die alte Länge verschoben');
assert.ok(m1.liste.every((d) => d.uid), 'jeder Eintrag hat eine Kennung');

// 2. Gleicher Titel: die neue Einschätzung ersetzt die alte, Verweise folgen
const alt2 = mitUid([e('Suche'), e('Filter', { abhaengigNeu: [0] }), e('Export')]);
const m2 = mische(alt2, [e('suche!')]);
assert.deepEqual(m2.liste.map((d) => d.titel), ['Filter', 'Export', 'suche!']);
assert.equal(m2.ersetzt, 1);
assert.deepEqual(m2.liste[0].abhaengigNeu, [2], 'Filter hängt jetzt an der neuen Suche');

// 3. Übernehmen nach Kennung, auch wenn sich die Plätze inzwischen verschoben haben
const l3 = mitUid([e('A'), e('B', { abhaengigNeu: [0] }), e('C', { abhaengigNeu: [1] })]);
const r3 = entferne(l3, [l3[0].uid], { [l3[0].uid]: 'v-7' });
assert.deepEqual(r3.map((d) => d.titel), ['B', 'C']);
assert.deepEqual(r3[0].abhaengig, ['v-7'], 'Abhängigkeit vom übernommenen A wird zu Nr. 7');
assert.deepEqual(r3[0].abhaengigNeu, []);
assert.deepEqual(r3[1].abhaengigNeu, [0], 'C hängt weiter an B, jetzt an Platz 0');

// 4. Zwei Ergebnisse hintereinander gehen nicht verloren
const s = mische(mische([], [e('X')]).liste, [e('Y')]).liste;
assert.deepEqual(s.map((d) => d.titel), ['X', 'Y']);

// 5. Teilmenge übernehmen: Verweise werden auf die Plätze der Runde umgerechnet
const l5 = mitUid([e('A'), e('B'), e('C', { abhaengigNeu: [0] }), e('D', { abhaengigNeu: [2, 1] })]);
const r5 = naechsteRunde(l5, [l5[2].uid, l5[3].uid]);
assert.deepEqual(r5.entries.map((d) => d.titel), ['C', 'D']);
assert.deepEqual(r5.entries[0].abhaengigNeu, [], 'C hängt an A, das liegen bleibt: der Verweis entfällt');
assert.deepEqual(r5.entries[1].abhaengigNeu, [0], 'D hängt an C, jetzt Platz 0 der Runde');

// 6. Runden nach Bezug: Verweise auf schon angelegte Einträge werden zu festen Nummern
const l6 = mitUid([e('X'), e('Y', { abhaengigNeu: [0], zu: 'v-3' })]);
const alleU = l6.map((d) => d.uid);
const g1 = naechsteRunde(l6, alleU);
assert.equal(g1.zu, null); assert.deepEqual(g1.entries.map((d) => d.titel), ['X']);
const g2 = naechsteRunde(l6, alleU, { [l6[0].uid]: 'v-9' });
assert.equal(g2.zu, 'v-3'); assert.deepEqual(g2.entries[0].abhaengig, ['v-9']); assert.deepEqual(g2.entries[0].abhaengigNeu, []);
assert.equal(naechsteRunde(l6, alleU, { [l6[0].uid]: 'v-9', [l6[1].uid]: 'v-10' }), null);

// 7. Alter Stand: Bezug der Liste wandert auf die Einträge
assert.equal(normiere([e('Z')], 'v-4')[0].zu, 'v-4');
assert.ok(normiere([e('Z')])[0].uid);

console.log('entwuerfe: alle Prüfungen bestanden');
