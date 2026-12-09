// Test der Projektwache: node tools/projektwache.test.mjs
// Prüft, dass der falsche Ordner und fehlende Auftragsdateien technisch blockiert werden.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wache = path.join(hier, 'projektwache.mjs');

function neuesRepo() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'wache-'));
  execFileSync('git', ['init'], { cwd: ordner, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: ordner });
  execFileSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: ordner });
  return ordner;
}

function lauf(ordner, args) {
  const r = spawnSync(process.execPath, [wache, ...args], { cwd: ordner, encoding: 'utf8' });
  return { code: r.status, aus: `${r.stdout}${r.stderr}` };
}

function marke(ordner, inhalt) {
  fs.writeFileSync(path.join(ordner, '.goose-projekt.json'), JSON.stringify(inhalt));
}

function echtesProjektNachbauen(ordner, commits = 20) {
  fs.mkdirSync(path.join(ordner, 'web'), { recursive: true });
  fs.mkdirSync(path.join(ordner, 'server'), { recursive: true });
  fs.mkdirSync(path.join(ordner, 'data'), { recursive: true });
  fs.writeFileSync(path.join(ordner, 'web', 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(ordner, 'start-app.mjs'), '');
  fs.writeFileSync(path.join(ordner, 'server', 'main.ts'), '');
  fs.writeFileSync(path.join(ordner, 'data', 'app.db'), '');
  for (let i = 0; i < commits; i++) {
    execFileSync('git', ['commit', '--allow-empty', '-m', `c${i}`], { cwd: ordner, stdio: 'ignore' });
  }
}

// 1. Nebenordner ist gesperrt, auch mit vollständiger Struktur.
{
  const ordner = neuesRepo();
  echtesProjektNachbauen(ordner);
  marke(ordner, { rolle: 'nebenordner', ziel: '/home/Jinzo/goose-workspace' });
  const r = lauf(ordner, ['--commit']);
  assert.equal(r.code, 2, 'Nebenordner muss blockiert werden');
  assert.match(r.aus, /Nebenordner/);
  assert.match(r.aus, /\/home\/Jinzo\/goose-workspace/);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// 2. Hauptprojekt ist frei.
{
  const ordner = neuesRepo();
  marke(ordner, { rolle: 'hauptprojekt', name: 'goose-webui' });
  assert.equal(lauf(ordner, ['--commit']).code, 0);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// 3. Ohne Marke und ohne Programmstruktur: gesperrt.
{
  const ordner = neuesRepo();
  const r = lauf(ordner, ['--start']);
  assert.equal(r.code, 2);
  assert.match(r.aus, /sieht nicht wie das echte Programm aus/);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// 4. Ohne Marke, aber mit vollständiger Struktur und Historie: erkannt.
{
  const ordner = neuesRepo();
  echtesProjektNachbauen(ordner);
  assert.equal(lauf(ordner, ['--commit']).code, 0);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// 5. Fehlendes Auftragsdokument bricht ab, statt einen Ersatzplan zu erfinden.
{
  const ordner = neuesRepo();
  marke(ordner, { rolle: 'hauptprojekt' });
  const r = lauf(ordner, ['--start', '--dokument', 'docs/meta-harness/Auftrag.md']);
  assert.equal(r.code, 1);
  assert.match(r.aus, /fehlen/);
  assert.match(r.aus, /Auftrag\.md/);
  fs.rmSync(ordner, { recursive: true, force: true });
}

// 6. Vorhandenes Dokument wird bestätigt.
{
  const ordner = neuesRepo();
  marke(ordner, { rolle: 'hauptprojekt' });
  fs.mkdirSync(path.join(ordner, 'docs'));
  fs.writeFileSync(path.join(ordner, 'docs', 'Auftrag.md'), '# Auftrag');
  const r = lauf(ordner, ['--start', '--dokument', 'docs/Auftrag.md']);
  assert.equal(r.code, 0);
  assert.match(r.aus, /Dokumente vorhanden/);
  fs.rmSync(ordner, { recursive: true, force: true });
}

console.log('Projektwache: alle 6 Prüfungen bestanden.');
