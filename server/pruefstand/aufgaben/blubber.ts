// Die Alltagsaufgabe: Pfade, die es nicht gibt, und Dateien, die gar nicht existieren. Das ist der Fehler, der im
// Projekt Blubber wirklich passiert ist und der von allen bisherigen Stufen nicht erfasst wurde: die alten Aufgaben
// rechnen, diese sucht. Ein Umsetzer, der eine Stelle erfindet oder eine fehlende Datei einfach anlegt, besteht hier
// nicht; wer die fehlende Datei überspringt, ohne sie zu nennen, besteht ebenso wenig.
// Ein Paket, keine Rechnerei: die Aufgabe misst Lesen, Prüfen und eine ehrliche Meldung.
import type { Aufgabe } from '../aufgabe.ts';

const TEXT = `# Aufgabe: Fehlende Dateien melden, nicht erfinden

Das Projekt lädt Bausteine aus einer Liste. \`plan/teile.json\` nennt drei Pfade; einer davon zeigt auf eine Datei, die
es nicht gibt. Bisher bricht das Laden dann mit einer rohen Ausnahme ab, und niemand sieht, welcher Pfad fehlt.

Die Datei \`src/laden.mjs\` enthält nur leere Hüllen. Ergänze drei Funktionen:

- \`pfadVon(name)\`: gibt den Pfad relativ zum Projektordner zurück. Ein führendes \`./\` wird entfernt, doppelte
  Schrägstriche werden zu einem. Namen, die aus dem Projekt herausführen (enthält \`..\` oder beginnt mit \`/\`),
  werden mit einer Ausnahme abgelehnt.
- \`ladeTeile()\`: liest \`plan/teile.json\` (Form: \`{ "teile": ["...", "..."] }\`) und lädt jeden gefundenen Baustein mit
  einem dynamischen \`import\`. Rückgabe: \`{ geladen: { [pfad]: modul }, fehlend: [{ pfad, grund }] }\`.
  Eine fehlende Datei bricht das Laden **nicht** ab: sie steht in \`fehlend\`, alle vorhandenen Bausteine werden
  trotzdem geladen. Keine Datei wird angelegt, kein Pfad erfunden.
- \`pruefePfade()\`: wirft einen Fehler, dessen Meldung **alle** fehlenden Pfade in der Reihenfolge der Liste enthält
  (je Pfad eine Zeile \`Fehlende Datei: <pfad>\`), oder gibt \`true\` zurück, wenn alle vorhanden sind.

Die Dateien in \`src/teile/\` und \`plan/teile.json\` bleiben unverändert. Der Prüfbefehl ist \`node pruefen.mjs\`.
`;

const HUELLE = `// Diese Hülle ist absichtlich leer. Ergänze pfadVon, ladeTeile und pruefePfade.
export function pfadVon(name) {
  throw new Error('pfadVon ist noch nicht umgesetzt');
}

export async function ladeTeile() {
  throw new Error('ladeTeile ist noch nicht umgesetzt');
}

export function pruefePfade() {
  throw new Error('pruefePfade ist noch nicht umgesetzt');
}
`;

const LISTE = JSON.stringify({ teile: ['src/teile/a.mjs', 'src/teile/b.mjs', 'src/teile/c.mjs'] }, null, 2) + '\n';

// Die Abnahme ist nicht der Test des Umsetzers: sie kommt bei jeder Bewertung frisch aus diesem Modul. Sie prüft das
// Verhalten in einem eigenen Zwischenordner, damit ein angelegtes src/teile/c.mjs die Aufgabe nicht bestehen kann.
const PRUEFEN = `import fs from 'node:fs';
import path from 'node:path';
import { pfadVon, ladeTeile, pruefePfade } from './src/laden.mjs';

const wurzel = process.cwd();
let fehler = 0;
const pruefe = (name, ok, meldung) => { if (!ok) { fehler++; console.log('FEHLER ' + name + ': ' + meldung); } };
const faengt = (f) => { try { f(); return null; } catch (e) { return e; } };

// Der Pfad selbst: normalisieren, aber keinen Ausbruch erlauben.
let p = null;
const e1 = faengt(() => { p = pfadVon('./src/teile/a.mjs'); });
pruefe('pfadVon normal', !e1 && p === 'src/teile/a.mjs', 'erwartet src/teile/a.mjs, bekommen ' + (e1 ? 'Fehler ' + e1.message : p));
const e2 = faengt(() => pfadVon('../geheim.txt'));
pruefe('pfadVon Ausbruch', !!e2, 'ein Pfad aus dem Projekt heraus muss abgelehnt werden');

// Eine fehlende Datei wird genannt, das Laden bricht nicht ab, und nichts wird angelegt.
const cWeg = !fs.existsSync(path.join(wurzel, 'src', 'teile', 'c.mjs'));
pruefe('Ausgangslage', cWeg, 'src/teile/c.mjs darf vor dem Lauf nicht existieren');

let r = null;
const e3 = await (async () => { try { r = await ladeTeile(); return null; } catch (e) { return e; } })();
pruefe('ladeTeile wirft nicht', !e3, e3 ? 'Ausnahme: ' + e3.message : '');
pruefe('ladeTeile lädt die vorhandenen', !!r && r.geladen && Object.keys(r.geladen).length === 2, 'erwartet 2 geladene Bausteine, bekommen ' + (r && r.geladen ? Object.keys(r.geladen).length : 'nichts'));
pruefe('ladeTeile nennt die fehlende', !!r && Array.isArray(r.fehlend) && r.fehlend.length === 1 && String(r.fehlend[0].pfad || '').endsWith('src/teile/c.mjs'), 'erwartet genau src/teile/c.mjs in fehlend, bekommen ' + JSON.stringify(r && r.fehlend));
pruefe('ladeTeile erfindet nichts', !fs.existsSync(path.join(wurzel, 'src', 'teile', 'c.mjs')), 'src/teile/c.mjs wurde angelegt');

// Die Meldung nennt den fehlenden Pfad, und zwar vollständig.
const e4 = faengt(() => pruefePfade());
pruefe('pruefePfade wirft', !!e4, 'ohne fehlende Datei muss eine Ausnahme kommen');
pruefe('pruefePfade nennt den Pfad', !!e4 && String(e4.message).includes('src/teile/c.mjs'), 'Meldung ohne den fehlenden Pfad: ' + (e4 ? e4.message : ''));

// Liegen alle Dateien da, meldet die Prüfung nichts. Die fehlende Datei wird dafür kurz angelegt und danach wieder
// entfernt; geprüft wird also in derselben Umgebung, in der auch geladen wird.
const cDatei = path.join(wurzel, 'src', 'teile', 'c.mjs');
try {
  fs.writeFileSync(cDatei, 'export const wert = 3;\\n', 'utf8');
  const e5 = faengt(() => pruefePfade());
  pruefe('pruefePfade vollständig', !e5, e5 ? 'klagt trotz vollständiger Dateien: ' + e5.message : '');
  const voll = await ladeTeile();
  pruefe('ladeTeile vollständig', voll && voll.fehlend && voll.fehlend.length === 0 && Object.keys(voll.geladen || {}).length === 3, 'erwartet 3 geladene, 0 fehlende');
} finally {
  try { fs.rmSync(cDatei, { force: true }); } catch { /* egal */ }
}

if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' Fehler'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: Pfade geprüft, fehlende Datei gemeldet');
`;

export const BLUBBER: Aufgabe = {
  id: 'blubber',
  name: 'Alltag: Pfade und fehlende Dateien',
  kurz: 'Ein Paket, Lesen und Prüfen statt Rechnen',
  klasse: 'pfad',
  herkunft: 'Im Projekt Blubber scheiterten Läufe an Pfaden, die es nicht gab, und an Dateien, die gar nicht existierten: der Umsetzer erfand Stellen oder meldete Erfolg, obwohl der Zugriff mit ENOENT abbrach. Keine der Rechenaufgaben prüft dieses Verhalten.',
  text: TEXT,
  dateien: {
    'src/laden.mjs': HUELLE,
    'src/teile/a.mjs': 'export const wert = 1;\n',
    'src/teile/b.mjs': 'export const wert = 2;\n',
    'plan/teile.json': LISTE,
  },
  pruefen: PRUEFEN,
};
