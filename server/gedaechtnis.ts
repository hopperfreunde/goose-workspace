// Projektgedächtnis: ein kurzer Index (plan/gedaechtnis.md), das Entscheidungsprotokoll (plan/entscheidungen.md) und der Ordner plan/konzepte.
// Der Index enthält nur Verweise, keine Inhalte. In .goosehints steht eine einzige feste Zeile, die auf ihn zeigt; Goose lädt diese Datei
// in jede Sitzung im Projektordner, die eigentlichen Dokumente werden nur gelesen, wenn ein Agent sie braucht.
// Alle Dateien liegen unter plan/ (wie die Vorhabenliste), damit sie den Zustand des Repositorys nicht verändern und Merges nicht blockieren.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { WERKZEUG_HINWEIS } from './artefaktHinweis.ts';

const MARK = '(angelegt von der Goose Weboberfläche)';
// Pfad des Hilfsskripts in der laufenden Installation (der Entwicklungsstand app-dev verweist auf den Nachbarordner app)
const APP_WURZEL = (() => { const w = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); return path.basename(w) === 'app-dev' ? path.join(path.dirname(w), 'app') : w; })();
const DIREKT = 'Direktvorhaben: Änderungen, die du in diesem Projekt selbst machst, committest du einfach. Der Server erkennt neue Commits (auch auf deinem Zweig chat/<id>) etwa jede Minute von selbst und trägt sie mit dem Commit-Betreff als Titel in die Abnahme ein. Schreib deshalb einen verständlichen Betreff und eine kurze Beschreibung im Commit. Du musst nichts melden und nichts in plan/ schreiben.';
const HINT = [
  '# Projektgedächtnis und Vorhabenliste ' + MARK,
  'WICHTIG: Lege Vorhaben, Ideen oder Aufgaben niemals selbst als Datei an und schreib nichts in plan/vorhaben.json, plan/vorhaben/ oder plan/ideen.json. Das gilt auch, wenn der Nutzer sagt „speicher das als Vorhaben“, „merk dir das“, „nimm das in die Liste auf“ oder „setz das um“.',
  'Stattdessen: Fasse zusammen, wie du die Idee verstanden hast, und schreib am Ende genau einen Codeblock mit der Sprachangabe vorhaben, also eine Zeile ```vorhaben, dann der Inhalt, dann eine Zeile ```. Inhalt: ein kurzer Titel, Ziel und gewünschtes Verhalten in wenigen Sätzen, ein Abschnitt «Abnahmekriterien» mit prüfbaren Punkten, offene Fragen unter «Offen». Soll ein großes Vorhaben in Arbeitspakete zerlegt werden oder sind es mehrere Anliegen, schreib je Paket einen eigenen Abschnitt im selben Block. Die Oberfläche zeigt unter deiner Antwort eine Freigabe, der Nutzer entscheidet dort. Ist eine Idee im Gespräch ausreichend geklärt, schlag den Block von dir aus vor und frag, ob er so übergeben werden soll.',
  DIREKT,
  'Ein Index mit Verweisen auf Entscheidungen, Konzepte, Vorhaben und Ideen steht in plan/gedaechtnis.md. Lies ihn, wenn deine Aufgabe frühere Entscheidungen oder Konzepte berührt, sonst nicht. Ändert oder verbessert deine Aufgabe das Programm selbst und liegt unter plan/konzepte/ eine Datei mit «architektur» im Namen, lies zuerst diese Datei.',
  'Schreibstil der Antworten: ganze Sätze mit Groß und Kleinschreibung, wie ein Gespräch unter Kollegen und nicht wie ein Protokoll. Beginne mit dem Ergebnis, dann das Nötigste zur Begründung. Wenige Überschriften, nur bei langen Antworten. Keine Stichpunktfolgen, wo ein Absatz reicht. Zwischenmeldungen während der Arbeit sind ein bis zwei Sätze: was du tust und warum.',
  'Brauchst du eine Entscheidung vom Nutzer, stell die Frage nicht im Fließtext, sondern als Codeblock mit der Sprachangabe frage, also eine Zeile ```frage, dann Zeilen der Form «Frage: …», «Warum: …» und je Antwortmöglichkeit eine Zeile «- Option», die empfohlene mit «(empfohlen)» am Ende, dann eine Zeile ```. Mindestens zwei Optionen. Mehrere Fragen gehen als weitere «Frage:» Zeilen im selben Block. Die Oberfläche zeigt sie als Auswahl über dem Eingabefeld; die Antwort kommt als normale Nachricht zurück. Danach schreib nichts mehr und warte.',
  'Will der Nutzer eine Oberfläche, eine Seite oder einen Prototyp sehen, schreib sie als Artefakt: einen Codeblock mit der Sprachangabe artefakt und einem Titel, also ```artefakt titel="Kasse", darunter den vollständigen Quelltext, dann ```. Die Oberfläche zeigt ihn im Reiter Artefakte als lebendige Vorschau, in der man klicken und tippen kann. Nimm Beispieldaten, die zum Projekt passen, statt Platzhaltern wie „Lorem ipsum“. Nimm HTML mit Tailwind-Klassen; für React schreib JSX ohne Importe, React und ReactDOM stehen im Rahmen bereit. Höchstens ein Artefakt je Antwort, und nur wenn es der Aufgabe dient. Überarbeitest du ein Artefakt, nutze denselben Titel: daraus wird eine neue Fassung, zwischen denen der Nutzer wechseln kann.',
  WERKZEUG_HINWEIS,
  'Will der Nutzer eine Entscheidung festhalten, hänge sie an plan/entscheidungen.md an: Überschrift «## JJJJ-MM-TT HH:MM · Chat», darunter Entscheidung und Begründung. Das ist die einzige Datei unter plan/, in die du schreibst.',
].join('\n');
const dir = (folder: string) => path.join(folder, 'plan');
export const indexFile = (folder: string) => path.join(dir(folder), 'gedaechtnis.md');
const decFile = (folder: string) => path.join(dir(folder), 'entscheidungen.md');

export class MemError extends Error { code: number; constructor(code: number, msg: string) { super(msg); this.code = code; } }

function tracked(folder: string, rel: string): boolean {
  try { execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: folder, stdio: 'ignore', windowsHide: true }); return true; } catch { return false; }
}
// Die Hinweiszeile nur anlegen, wenn sie den Repositoryzustand nicht ändert: neue oder unversionierte .goosehints. Sonst meldet die Ansicht es.
export function hinweis(folder: string): 'da' | 'angelegt' | 'versioniert' {
  const f = path.join(folder, '.goosehints');
  let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch { /* fehlt */ }
  if (t.includes(MARK) && t.includes(HINT)) return 'da';
  if (t && tracked(folder, '.goosehints')) return 'versioniert';
  // Ältere Fassung des eigenen Abschnitts ersetzen, fremden Inhalt behalten
  const kept = t.split(/\r?\n/).filter((l) => !l.startsWith('# Projektgedächtnis') && !(l.includes('plan/gedaechtnis.md') || l.includes('Sprache vorhaben') || l.includes('Sprachangabe vorhaben') || l.includes('plan/entscheidungen.md an') || l.startsWith('Direktvorhaben:') || l.startsWith('WICHTIG: Lege Vorhaben') || l.startsWith('Schreibstil der Antworten') || l.startsWith('Brauchst du eine Entscheidung vom Nutzer') || l.startsWith('Will der Nutzer eine Oberfläche'))).join('\n').replace(/\s*$/, '');
  fs.writeFileSync(f, (kept ? kept + '\n\n' : '') + HINT + '\n', 'utf8'); return 'angelegt';
}

type Kurz = { id: string; titel: string; status: string };
// Index neu schreiben, nur wenn sich der Inhalt geändert hat
export function aktualisieren(folder: string, items: Kurz[], ideenN: number): void {
  try {
    const kdir = path.join(dir(folder), 'konzepte');
    const konz = fs.existsSync(kdir) ? fs.readdirSync(kdir).filter((n) => /\.(md|txt)$/i.test(n)).sort().slice(0, 40).map((n) => {
      let h = ''; try { h = (fs.readFileSync(path.join(kdir, n), 'utf8').match(/^#\s+(.+)$/m) || [])[1] || ''; } catch { /* */ }
      return '  plan/konzepte/' + n + (h ? ': ' + h.trim().slice(0, 100) : '');
    }) : [];
    let dec = ''; try { dec = fs.readFileSync(decFile(folder), 'utf8'); } catch { /* */ }
    const decs = [...dec.matchAll(/^## (\d{4}-\d{2}-\d{2})[^\n]*\n+([^\n]+)/gm)].map((m) => '  ' + m[1] + ': ' + m[2].trim().slice(0, 110));
    const offen = items.filter((i) => i.status === 'offen' || i.status === 'bearbeitung');
    const lines = [
      '# Projektgedächtnis (Index)',
      '',
      'Nur Verweise. Lies eine Datei nur, wenn deine Aufgabe sie braucht. Diese Datei erzeugt die Oberfläche selbst, nicht von Hand ändern.',
      '',
      'Entscheidungen mit Datum und Begründung: plan/entscheidungen.md (' + decs.length + ')' + (decs.length ? ', die jüngsten:' : ''),
      ...decs.slice(-5),
      '',
      'Konzepte: plan/konzepte/ (' + konz.length + ')' + (konz.length ? ':' : ''),
      ...konz,
      '',
      'Vorhaben: plan/vorhaben.json, je Vorhaben plan/vorhaben/v-N.md mit Beschreibung und Abnahmekriterien (' + offen.length + ' offen)' + (offen.length ? ':' : ''),
      ...offen.slice(0, 12).map((i) => '  Nr. ' + i.id.slice(2) + ' ' + i.titel.slice(0, 80) + (i.status === 'bearbeitung' ? ' (in Arbeit)' : '')),
      '',
      'Ideen, noch nicht eingeschätzt: plan/ideen.json (' + ideenN + ')',
      '',
    ];
    const txt = lines.join('\n');
    let old = ''; try { old = fs.readFileSync(indexFile(folder), 'utf8'); } catch { /* */ }
    if (old !== txt) { fs.mkdirSync(dir(folder), { recursive: true }); fs.writeFileSync(indexFile(folder), txt, 'utf8'); }
  } catch { /* Gedächtnis ist Beiwerk, darf die Vorhabenliste nie stören */ }
}

// Entscheidung anhängen: Datum, Herkunft, Text
export function entscheidung(folder: string, text: string, quelle: string): void {
  const t = String(text || '').trim(); if (!t) throw new MemError(400, 'Kein Text');
  if (t.length > 12000) throw new MemError(413, 'Der Text ist zu lang (höchstens 12000 Zeichen)');
  fs.mkdirSync(dir(folder), { recursive: true });
  const f = decFile(folder); const neu = !fs.existsSync(f);
  const d = new Date(); const tag = d.toISOString().slice(0, 10); const zeit = d.toTimeString().slice(0, 5);
  const head = neu ? '# Entscheidungen\n\nJüngste unten. Jeder Eintrag: Datum, Herkunft, dann die Entscheidung mit Begründung.\n' : '';
  fs.appendFileSync(f, head + '\n## ' + tag + ' ' + zeit + ' · ' + quelle.slice(0, 80) + '\n\n' + t + '\n', 'utf8');
}

// Zeile für Aufträge in Worktrees: dort fehlen plan/ und .goosehints, deshalb mit absolutem Pfad
export const auftragsZeile = (folder: string) => 'Projektgedächtnis (nur lesen, wenn nötig): ' + indexFile(folder) + '. Ändert die Aufgabe das Programm selbst, lies zuerst die Datei mit «architektur» im Namen unter plan/konzepte/ neben diesem Index.';
