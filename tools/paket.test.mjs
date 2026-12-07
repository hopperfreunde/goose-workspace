// Test fuer die Paketregeln: node --test tools/paket.test.mjs
// Prueft verboten(), pruefeZipListe(), kennblatt(), pruefeBaum() an echten und kuendlichen Pfaden.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { verboten, pruefeZipListe, kennblatt, pruefeBaum, dateien } from './paketregeln.mjs';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '..');

// 1. Verboten-Pfade muessen erkannt werden
{
  const schlimm = ['data', 'data/chat.db', 'plan/vorhaben.json', '.runtime/update.json', '.rueckfall/2024-01/stand.json',
    '.git/config', '.env', 'server/.env', 'geheim.key', 'id_rsa', 'app.db', 'sessions.db', 'node_modules/foo'];
  for (const p of schlimm) assert.ok(verboten(p), p + ' sollte verboten sein');
  const okPfade = ['server/main.ts', 'web/dist/index.html', 'tools/einspielen.mjs', 'web/public/logo.png'];
  for (const p of okPfade) assert.ok(!verboten(p), p + ' sollte erlaubt sein');
}

// 2. pruefeZipListe: Pfade mit ../ oder absoluten Pfaden, und verbotene Namen
{
  const liste = ['goose-webui-v0.049/server/main.ts', 'goose-webui-v0.049/data/chat.db',
    'goose-webui-v0.049/../etc/passwd', '/absoluter/pfad', 'C:\Windows\system32'];
  const schlecht = pruefeZipListe(liste);
  assert.ok(schlecht.some(s => s.includes('data/chat.db')));
  assert.ok(schlecht.some(s => s.includes('unsicherer Pfad')));
}

// 3. kennblatt erzeugt stabile SHA256 ueber Pfad+Inhalt
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paket-test-'));
  fs.writeFileSync(path.join(tmp, 'a.txt'), 'hallo');
  fs.mkdirSync(path.join(tmp, 'u'));
  fs.writeFileSync(path.join(tmp, 'u', 'b.txt'), 'welt');
  const kb = kennblatt(tmp, { tag: 'v1' });
  assert.equal(kb.dateien, 2);
  assert.ok(kb.bytes > 0);
  assert.ok(kb.sha256.length === 64);
  // gleiche Dateien -> gleiche Pruefsumme
  const kb2 = kennblatt(tmp, { tag: 'v1' });
  assert.equal(kb.sha256, kb2.sha256);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 4. pruefeBaum an einem Mini-Paketbaum
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paket-baum-'));
  for (const e of ['server', 'web/dist', 'tools', 'package.json']) {
    if (e.endsWith('.json')) fs.writeFileSync(path.join(tmp, e), '{}');
    else fs.mkdirSync(path.join(tmp, e), { recursive: true });
  }
  // Erlaubte Datei
  fs.writeFileSync(path.join(tmp, 'server', 'main.ts'), 'x');
  fs.writeFileSync(path.join(tmp, 'web', 'dist', 'index.html'), '<html>');
  // Verbotene Datei einschmuggeln (muss von raeumeAuf rausgefiltert werden, aber pruefeBaum sieht sie im Rohbaum)
  fs.mkdirSync(path.join(tmp, 'data'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'data', 'x.db'), 'x');
  const pr = pruefeBaum(tmp);
  assert.ok(pr.verboten.length > 0, 'Verboten muss erkannt werden: ' + pr.verboten);
  // Pruefung der erlaubten: alle Pflichtteile da?
  assert.ok(!pr.fehlt.includes('server'), 'server fehlt nicht');
  assert.ok(!pr.fehlt.includes('web/dist'), 'web/dist fehlt nicht');
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('Paketregeln: alle Tests bestanden');
