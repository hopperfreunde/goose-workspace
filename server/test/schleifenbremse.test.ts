// Schleifenbremse (Meta-Harness, Aufgabe 4). Der Test bildet die Vorgabe ab: dieselbe Signatur dreimal löst eine
// Warnung aus, fünfmal einen Abbruch; vier gleiche Ergebnisse bei wechselnden Argumenten heißen Stillstand, acht
// beenden den Schritt. Wichtig ist auch, was NICHT anschlägt: lange, ehrliche Arbeit mit lauter neuen Aufrufen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Schleifenbremse, type Werkzeugereignis } from '../laeufer/gates/schleifenbremse.ts';

const e = (name: string, args: unknown, ergebnisHash: string, fehler = true): Werkzeugereignis => ({ name, args, ergebnisHash, fehler });

test('drei gleiche fehlerhafte Aufrufe warnen, der fünfte bricht ab', () => {
  const b = new Schleifenbremse();
  const gleich = () => e('lesen', { pfad: 'server/main.ts' }, 'h1');
  assert.equal(b.pruefe(gleich()), null);
  assert.equal(b.pruefe(gleich()), null);
  const dritte = b.pruefe(gleich());
  assert.equal(dritte?.stufe, 'warnung');
  assert.equal(dritte?.art, 'gleiche_signatur');
  assert.match(dritte?.text || '', /Wiederhole diesen Aufruf nicht/);
  assert.match(dritte?.text || '', /CRLF/);
  assert.equal(b.pruefe(gleich()), null, 'die Warnung kommt nur einmal');
  const fuenfte = b.pruefe(gleich());
  assert.equal(fuenfte?.stufe, 'abbruch');
  assert.match(fuenfte?.text || '', /beendet/);
});

test('gleiche Argumente in anderer Schlüsselreihenfolge sind dieselbe Signatur', () => {
  const b = new Schleifenbremse();
  b.pruefe(e('lesen', { a: 1, b: { c: 2, d: 3 } }, 'h'));
  b.pruefe(e('lesen', { b: { d: 3, c: 2 }, a: 1 }, 'h'));
  assert.equal(b.pruefe(e('lesen', { a: 1, b: { c: 2, d: 3 } }, 'h'))?.stufe, 'warnung');
});

test('eingestreute andere Aufrufe im Fenster ändern nichts', () => {
  const b = new Schleifenbremse();
  const gleich = () => e('lesen', { pfad: 'x' }, 'h');
  assert.equal(b.pruefe(gleich()), null);
  for (let i = 0; i < 4; i++) b.pruefe(e('suchen', { muster: 'm' + i }, 's' + i));
  assert.equal(b.pruefe(gleich()), null);
  for (let i = 0; i < 4; i++) b.pruefe(e('suchen', { muster: 'n' + i }, 't' + i));
  assert.equal(b.pruefe(gleich())?.stufe, 'warnung', 'die dritte gleiche Signatur liegt noch im Fenster');
});

test('liegen mehr als zwölf andere Aufrufe dazwischen, zählt die alte Wiederholung nicht mehr', () => {
  const b = new Schleifenbremse();
  const gleich = () => e('lesen', { pfad: 'x' }, 'h');
  b.pruefe(gleich());
  for (let i = 0; i < 13; i++) b.pruefe(e('suchen', { muster: 'm' + i }, 's' + i));
  assert.equal(b.pruefe(gleich()), null, 'der erste Aufruf ist aus dem Fenster gefallen');
});

test('ein erfolgreicher Aufruf mit gleichen Argumenten ist eine andere Signatur', () => {
  const b = new Schleifenbremse();
  b.pruefe(e('lesen', { pfad: 'x' }, 'h', false));
  b.pruefe(e('lesen', { pfad: 'x' }, 'h', false));
  assert.equal(b.pruefe(e('lesen', { pfad: 'x' }, 'h', false)), null, 'Erfolge lösen keine Bremse aus');
  assert.equal(b.pruefe(e('lesen', { pfad: 'x' }, 'h', true)), null);
});

test('gleiches Ergebnis bei wechselnden Argumenten: vier warnen, acht brechen ab', () => {
  const b = new Schleifenbremse();
  const runde = (n: number) => e('bauen', { runde: n }, 'gleicher-hash');
  for (let i = 1; i <= 3; i++) assert.equal(b.pruefe(runde(i)), null);
  const vierte = b.pruefe(runde(4));
  assert.equal(vierte?.art, 'stillstand');
  assert.equal(vierte?.stufe, 'warnung');
  for (let i = 5; i <= 7; i++) assert.equal(b.pruefe(runde(i)), null);
  assert.equal(b.pruefe(runde(8))?.stufe, 'abbruch');
});

test('ein anderer Hash setzt den Stillstand zurück', () => {
  const b = new Schleifenbremse();
  for (let i = 1; i <= 3; i++) b.pruefe(e('bauen', { runde: i }, 'hash-a'));
  b.pruefe(e('bauen', { runde: 9 }, 'hash-b'));
  assert.equal(b.pruefe(e('bauen', { runde: 10 }, 'hash-a')), null, 'die Kette beginnt von vorn');
});

test('fünfzig ehrliche Aufrufe lösen nie aus', () => {
  const b = new Schleifenbremse();
  for (let i = 0; i < 50; i++) {
    assert.equal(b.pruefe(e('lesen', { pfad: 'datei' + i }, 'hash-' + i, i % 2 === 0)), null, 'Aufruf ' + i);
  }
});

test('zurücksetzen löscht das Gedächtnis', () => {
  const b = new Schleifenbremse();
  const gleich = () => e('lesen', { pfad: 'x' }, 'h');
  b.pruefe(gleich()); b.pruefe(gleich());
  b.zuruecksetzen();
  assert.equal(b.pruefe(gleich()), null);
  assert.equal(b.pruefe(gleich()), null);
  assert.equal(b.pruefe(gleich())?.stufe, 'warnung');
});
