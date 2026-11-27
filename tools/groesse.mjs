// Größenwächter von Hand aufrufen. Die Regel selbst steht in server/groesse.ts und gilt für jedes Projekt
// (Hinweis ab 300, Sperre über 600 Zeilen, Altdateien in plan/groesse-grenzen.json mit Ratsche).
// Aufruf: node tools/groesse.mjs [Projektordner]   Exitcode 1, wenn eine Datei über ihrer Grenze liegt
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as g from '../server/groesse.ts';

const repo = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const s = g.status(repo, true);
if (s.aus) { console.log('Größenwächter: in diesem Projekt ausgeschaltet.'); process.exit(0); }
const zuGross = s.dateien.filter((d) => d.zeilen > d.grenze);
for (const d of s.dateien) console.log((d.zeilen > d.grenze ? '  error ' : '  ') + d.datei + ': ' + d.zeilen + ' Zeilen' + (d.altlast ? ' (Altdatei, Grenze ' + d.grenze + ')' : d.zeilen > s.sperre ? ' (über der Sperre)' : ' (über dem Hinweiswert)'));
if (zuGross.length) { console.error('Größenwächter: FEHLER, ' + zuGross.length + ' Datei(en) über ihrer Grenze.'); process.exit(1); }
console.log('Größenwächter: in Ordnung (Hinweis ab ' + s.hinweis + ', Sperre über ' + s.sperre + ' Zeilen, ' + s.ueberHinweis + ' Dateien über dem Hinweiswert, ' + s.altlasten + ' Altdateien mit Ratsche).');
