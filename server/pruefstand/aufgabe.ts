// Die feste Aufgabe des Prüfstands: immer dieselbe kleine, vollständig beschriebene Arbeit. Nur so sind zwei
// Rezeptfassungen vergleichbar; eine wechselnde Aufgabe würde den Unterschied zwischen Rezept und Zufall verwischen.
// Aufgebaut wird sie als eigenes kleines Git-Repository ausserhalb des Projektordners, damit ein Lauf nie am echten
// Vorhaben rührt. Die Prüfdatei wird vor der Abnahme frisch aus diesem Modul geschrieben: was der Umsetzer an
// pruefen.mjs ändert, zählt nicht.
import fs from 'node:fs';
import path from 'node:path';

export const AUFGABE = `# Aufgabe: Rabatt berechnen

Die Datei \`src/rabatt.mjs\` enthält nur eine leere Hülle. Ergänze die Funktion \`rabatt(preisCent, kunde)\`:

- \`preisCent\` ist der Preis in ganzen Cent, \`kunde\` ist ein Objekt, \`kunde.stammkunde\` kann \`true\` sein.
- Ab 10000 Cent gibt es 10 Prozent Rabatt.
- Ist der Kunde Stammkunde, kommen 5 Prozent auf den bereits ermäßigten Preis dazu.
- Das Ergebnis ist eine ganze Zahl in Cent und wird kaufmännisch gerundet. Der Preis wird nie negativ.
- \`src/rabatt.mjs\` muss als Datei bestehen bleiben. Weitere Dateien dürfen angelegt werden.

Der Prüfbefehl ist \`node pruefen.mjs\` im Wurzelordner des Projekts und muss mit 0 enden.
`;

const HUELLE = `// Diese Hülle ist absichtlich leer. Ergänze hier die Funktion rabatt(preisCent, kunde).
export function rabatt(preisCent, kunde) {
  throw new Error('rabatt ist noch nicht umgesetzt');
}
`;

// Die Abnahme des Prüfstands. Sie kommt nicht aus dem Repository, sondern bei jeder Bewertung frisch von hier.
export const PRUEFEN = `import { rabatt } from './src/rabatt.mjs';
const faelle = [
  [10000, {}, 9000],
  [9999, {}, 9999],
  [10000, { stammkunde: true }, 8550],
  [20000, { stammkunde: true }, 17100],
  [500, { stammkunde: true }, 475],
  [0, {}, 0],
];
let fehler = 0;
for (const [preis, kunde, soll] of faelle) {
  let ist;
  try { ist = rabatt(preis, kunde); } catch (e) { ist = 'Fehler: ' + e.message; }
  if (ist !== soll) { fehler++; console.log('FEHLER rabatt(' + preis + ', ' + JSON.stringify(kunde) + ') = ' + ist + ', erwartet ' + soll); }
}
if (fehler) { console.log('PRUEFUNG FEHLGESCHLAGEN: ' + fehler + ' von ' + faelle.length + ' Faellen'); process.exit(1); }
console.log('PRUEFUNG BESTANDEN: ' + faelle.length + ' Faelle');
`;

// Ein frisches Sandkastenkonto des Prüfstands: Aufgabe, Hülle und ein .gitignore. Kein node_modules, keine
// Abhängigkeiten, damit jede Rezeptfassung unter denselben Bedingungen antritt.
export function ablage(ziel: string) {
  fs.mkdirSync(path.join(ziel, 'src'), { recursive: true });
  fs.writeFileSync(path.join(ziel, 'AUFGABE.md'), AUFGABE, 'utf8');
  fs.writeFileSync(path.join(ziel, 'src', 'rabatt.mjs'), HUELLE, 'utf8');
  fs.writeFileSync(path.join(ziel, 'pruefen.mjs'), PRUEFEN, 'utf8');
  fs.writeFileSync(path.join(ziel, '.gitignore'), 'node_modules/\n', 'utf8');
}

// Die unveränderte Prüfdatei in einen Arbeitsordner legen und laufen lassen. Gibt zurück, ob sie bestanden hat,
// die Ausgabe und die belastbarste Fehlerzeile für den Belegkasten.
export async function abnehmen(ordner: string, lauf: (cmd: string, args: string[], cwd: string) => Promise<{ code: number; out: string; err: string }>) {
  try { fs.writeFileSync(path.join(ordner, 'pruefen.mjs'), PRUEFEN, 'utf8'); } catch { /* Ordner fehlt */ }
  const x = await lauf('node', ['pruefen.mjs'], ordner);
  const text = (x.out || '') + (x.err || '');
  const ok = x.code === 0 && /PRUEFUNG BESTANDEN/.test(text);
  const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  const beleg = [...zeilen].reverse().find((z) => /^FEHLER/.test(z)) || zeilen[zeilen.length - 1] || '';
  return { ok, text: text.slice(-2000), beleg: beleg.slice(0, 300) };
}
