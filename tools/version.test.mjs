// Test fuer den Versionsvergleich der Update Funktion: node --test tools/version.test.mjs
// Prueft: neuere Ziffernfolge gewinnt, fuehrende Nullen zaehlen nicht, fehlende Teile zaehlen als 0,
// gleiche Version ist kein Update, leere Angaben werden nicht als Update verkauft.
import assert from 'node:assert/strict';
import { neuer, zahl } from '../server/version.ts';

assert.deepEqual(zahl('v0.073'), [0, 73, 0].slice(0, 2));
assert.deepEqual(zahl('1.10.3'), [1, 10, 3]);

assert.equal(neuer('v0.073', 'v0.072'), true);
assert.equal(neuer('v0.072', 'v0.073'), false);
assert.equal(neuer('v0.073', 'v0.073'), false, 'gleiche Version ist kein Update');
assert.equal(neuer('v1.10.0', 'v1.9.3'), true, 'zehn ist groesser als neun');
assert.equal(neuer('v1.9.3', 'v1.10.0'), false);
assert.equal(neuer('v0.100', 'v0.99'), true, 'hundert ist groesser als neunundneunzig');
assert.equal(neuer('v2', 'v1.9.9'), true, 'fehlende Teile zaehlen als 0');
assert.equal(neuer('v1.0.0', 'v1'), false, 'gleich nach dem Auffuellen mit Nullen');
assert.equal(neuer('', 'v1.0.0'), false, 'ohne neue Angabe kein Update');
assert.equal(neuer('v1.0.0', ''), true, 'ohne laufende Version gilt jedes Release als neuer');
assert.equal(neuer('v0.074-rc1', 'v0.073'), true, 'Zusatz hinter dem Bindestrich stoert nicht');

console.log('Versionsvergleich: alle Pruefungen bestanden');