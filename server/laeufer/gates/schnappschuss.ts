// Umgebungsschnappschuss (Meta-Harness, Aufgabe 7).
// Warum: Der häufigste mechanische Fehler im Betrieb sind mehrzeilige Ersetzungen in CRLF-Dateien, die nie treffen.
// Wer die Zeilenenden vor dem ersten Schreibversuch kennt, baut die Ersetzung gleich richtig. Der Schnappschuss
// sammelt außerdem die wichtigsten Umgebungsdaten (Git-Stand, Sperrdatei, Versionen, oberste Ebene) und bleibt
// bei höchstens 1500 Zeichen, damit er den Initialprompt nicht aufbläht.
//
// Regeln: Dateien werden nur gelesen, nie verändert. Git läuft über execFile ohne Shell mit 5 Sekunden Zeitlimit;
// schlägt ein Befehl fehl, wird die Zeile einfach weggelassen. Dateien über 2 MB werden nicht geprüft.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const lauf = promisify(execFile);

const GRENZE_ZEICHEN = 1500;
const GRENZE_GROESSE = 2 * 1024 * 1024;
const GRENZE_EBENE = 40;

// Pfadmuster wie in Aufgabe 6 (Abschlussgate).
const PFAD_MUSTER = /[A-Za-z0-9._/\-\\]+\.(?:ts|tsx|js|mjs|json|md|css|html|yml|yaml)(?![A-Za-z0-9_])/g;

const HINWEIS_CRLF =
  'Bei CRLF Dateien müssen mehrzeilige Ersetzungen \\r\\n enthalten oder die Datei muss zeilenweise bearbeitet werden.';

async function gitStatusZeile(dir: string): Promise<string | null> {
  try {
    const { stdout } = await lauf('git', ['status', '--short'], { cwd: dir, timeout: 5000 });
    const zeilen = stdout.split(/\r?\n/).filter((z) => z.trim() !== '');
    return `Geänderte Dateien (git status --short): ${zeilen.length}`;
  } catch {
    return null; // kein Git oder Git streikt: Zeile weglassen
  }
}

async function npmVersion(): Promise<string> {
  try {
    const { stdout } = await lauf('npm', ['--version'], { timeout: 5000 });
    return 'npm ' + stdout.trim();
  } catch {
    return 'npm unbekannt';
  }
}

function sperrdatei(dir: string): string {
  for (const name of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock']) {
    if (fs.existsSync(path.join(dir, name))) return name;
  }
  return 'keine';
}

// Zeilenenden und BOM einer Datei bestimmen; große Dateien werden nicht gelesen.
function zeilenEnde(datei: string): string {
  try {
    const groesse = fs.statSync(datei).size;
    if (groesse > GRENZE_GROESSE) return 'zu groß';
    const puffer = fs.readFileSync(datei);
    const bom = puffer.length >= 3 && puffer[0] === 0xef && puffer[1] === 0xbb && puffer[2] === 0xbf;
    const crlf = puffer.includes(Buffer.from('\r\n'));
    return (crlf ? 'CRLF' : 'LF') + (bom ? ', BOM' : '');
  } catch {
    return 'nicht lesbar';
  }
}

function obersteEbene(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .sort()
      .slice(0, GRENZE_EBENE);
  } catch {
    return [];
  }
}

export async function erzeugeSchnappschuss(arbeitsverzeichnis: string, auftragsText: string): Promise<string> {
  const zeilen: string[] = [];
  zeilen.push('Arbeitsverzeichnis: ' + arbeitsverzeichnis);

  const status = await gitStatusZeile(arbeitsverzeichnis);
  if (status) zeilen.push(status);

  zeilen.push('Sperrdatei: ' + sperrdatei(arbeitsverzeichnis));
  zeilen.push('Versionen: Node ' + process.version + ', ' + (await npmVersion()));

  // Genannte Dateien: nur solche, die es wirklich gibt. Der Hinweis steht bei der ersten geprüften Datei.
  const genannt = auftragsText.match(PFAD_MUSTER) || [];
  const geprueft: string[] = [];
  for (const p of [...new Set(genannt)]) {
    const datei = path.resolve(arbeitsverzeichnis, p.replace(/\\/g, '/'));
    if (!datei.startsWith(path.resolve(arbeitsverzeichnis))) continue; // nichts außerhalb des Verzeichnisses lesen
    if (!fs.existsSync(datei) || !fs.statSync(datei).isFile()) continue;
    geprueft.push('- ' + p + ': ' + zeilenEnde(datei));
  }
  if (geprueft.length > 0) {
    zeilen.push('Dateien aus dem Auftrag:');
    zeilen.push(...geprueft);
    zeilen.push(HINWEIS_CRLF);
  } else {
    zeilen.push('Dateien aus dem Auftrag: keine der genannten Dateien gefunden');
  }

  // Die oberste Ebene steht zuletzt, damit eine Kürzung zuerst sie trifft.
  const ebene = obersteEbene(arbeitsverzeichnis);
  if (ebene.length > 0) {
    zeilen.push('Oberste Ebene (bis ' + GRENZE_EBENE + ' Einträge):');
    zeilen.push(...ebene.map((n) => '- ' + n));
  }

  let text = zeilen.join('\n');
  if (text.length > GRENZE_ZEICHEN) {
    const kuerzung = '\n… (gekürzt)';
    text = text.slice(0, GRENZE_ZEICHEN - kuerzung.length) + kuerzung;
  }
  return text;
}
