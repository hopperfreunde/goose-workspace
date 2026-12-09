// Test der Projektmarke: node tools/projektmarke.test.mjs
// Prüft, dass nur ausdrücklich markierte Nebenordner gesperrt werden.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { leseMarke, sperrgrund } from '../server/projektmarke.ts';

function ordnerMit(inhalt) {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'marke-'));
  if (inhalt !== undefined) {
    fs.writeFileSync(path.join(ordner, '.goose-projekt.json'),
      typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt));
  }
  return ordner;
}

// Neues, leeres Projekt ohne Marke bleibt erlaubt.
{
  const ordner = ordnerMit(undefined);
  assert.equal(leseMarke(ordner), null);
  assert.equal(sperrgrund(ordner), null);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// Nebenordner wird gesperrt und nennt das Ziel.
{
  const ordner = ordnerMit({ rolle: 'nebenordner', ziel: '/home/Jinzo/goose-workspace' });
  const grund = sperrgrund(ordner);
  assert.ok(grund);
  assert.match(grund, /Nebenordner/);
  assert.match(grund, /\/home\/Jinzo\/goose-workspace/);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// Zielprojekt ist frei.
{
  const ordner = ordnerMit({ rolle: 'hauptprojekt', name: 'goose-webui' });
  assert.equal(sperrgrund(ordner), null);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// Kaputte Marke sperrt vorsichtshalber.
{
  const ordner = ordnerMit('{ kaputt');
  assert.equal(leseMarke(ordner)?.rolle, 'unlesbar');
  assert.match(sperrgrund(ordner), /nicht lesbar/);
  fs.rmSync(ordner, { recursive: true, force: true });
}

console.log('Projektmarke: alle 4 Prüfungen bestanden.');
