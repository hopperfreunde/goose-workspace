// Umgebungsschnappschuss (Meta-Harness, Aufgabe 7). Der Test prüft die Gegenmaßnahme zum dokumentierten Fehler
// Nr. 2: Mehrzeilige Ersetzungen scheitern an CRLF-Dateien. Der Schnappschuss nennt die Zeilenenden vorab, damit
// der Umsetzer sie von Anfang an beachtet. Fehlende Dateien und ein Ordner ohne Git dürfen keinen Fehler auslösen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { erzeugeSchnappschuss } from '../laeufer/gates/schnappschuss.ts';

function tempOrdner(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'schnapp-'));
}

test('CRLF und LF werden je Datei benannt, samt Hinweissatz', async () => {
  const d = tempOrdner();
  fs.writeFileSync(path.join(d, 'a.ts'), 'zeile1\r\nzeile2\r\n');
  fs.writeFileSync(path.join(d, 'b.ts'), 'zeile1\nzeile2\n');
  const text = await erzeugeSchnappschuss(d, 'Ändere a.ts und b.ts');
  assert.match(text, /a\.ts: CRLF/);
  assert.match(text, /b\.ts: LF/);
  assert.match(text, /mehrzeilige Ersetzungen/);
  assert.match(text, /\\r\\n/);
  assert.ok(text.length <= 1500, 'höchstens 1500 Zeichen, war ' + text.length);
  fs.rmSync(d, { recursive: true, force: true });
});

test('BOM wird zusätzlich genannt', async () => {
  const d = tempOrdner();
  fs.writeFileSync(path.join(d, 'c.ts'), Buffer.from('\uFEFFzeile\r\n', 'utf8'));
  const text = await erzeugeSchnappschuss(d, 'Ändere c.ts');
  assert.match(text, /c\.ts: CRLF, BOM/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('eine genannte, nicht vorhandene Datei erzeugt keinen Fehler und keine Zeile', async () => {
  const d = tempOrdner();
  fs.writeFileSync(path.join(d, 'a.ts'), 'x\n');
  const text = await erzeugeSchnappschuss(d, 'Ändere a.ts und gibtsnicht.ts');
  assert.match(text, /a\.ts: LF/);
  assert.doesNotMatch(text, /gibtsnicht/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('ein Ordner ohne Git liefert trotzdem einen Text, ohne Statuszeile', async () => {
  const d = tempOrdner();
  fs.writeFileSync(path.join(d, 'a.ts'), 'x\r\n');
  const text = await erzeugeSchnappschuss(d, 'Ändere a.ts');
  assert.ok(text.length > 0);
  assert.doesNotMatch(text, /Geänderte Dateien/);
  assert.match(text, /a\.ts: CRLF/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('der Schnappschuss nennt Arbeitsverzeichnis, Sperrdatei und Versionen', async () => {
  const d = tempOrdner();
  fs.writeFileSync(path.join(d, 'package-lock.json'), '{}');
  const text = await erzeugeSchnappschuss(d, 'Nichts zu ändern');
  assert.match(text, /Arbeitsverzeichnis/);
  assert.match(text, /Sperrdatei: package-lock\.json/);
  assert.match(text, /Node v?\d+\./);
  fs.rmSync(d, { recursive: true, force: true });
});

test('ohne Sperrdatei steht «keine» da', async () => {
  const d = tempOrdner();
  const text = await erzeugeSchnappschuss(d, 'Nichts zu ändern');
  assert.match(text, /Sperrdatei: keine/);
  fs.rmSync(d, { recursive: true, force: true });
});
