// Git-Bereitschaft eines Projektordners vor einem Lauf. Aus server/laeufer/runner.ts ausgelagert, weil die Datei
// über die Größengrenze gewachsen war; das Verhalten ist unverändert.
import path from 'node:path';
import fs from 'node:fs';
import { post } from './verlauf.ts';
import type { Haupt } from '../main.ts';

// Ein Lauf braucht ein Git-Repository. Fehlt es, legt die App es hier einmal selbst an: init, eine .gitignore,
// plan/ in .git/info/exclude und der aktuelle Stand als erster Commit. Sonst bliebe der Klick auf «Abarbeiten» mit
// einer Git-Fehlermeldung stehen, die niemandem sagt, was zu tun ist.
export async function repoBereit(haupt: Haupt, pid: string, p: { folder: string; name: string }): Promise<string> {
  const folder = p.folder;
  const hatRepo = fs.existsSync(path.join(folder, '.git'));
  let hatCommit = false;
  if (hatRepo) {
    try { await haupt.git(folder, ['rev-parse', '--verify', '--quiet', 'HEAD']); hatCommit = true; } catch { /* leeres Repository */ }
    if (hatCommit) return '';
  }
  try {
    if (!hatRepo) await haupt.git(folder, ['init'], 60000);
    const gi = path.join(folder, '.gitignore');
    if (!fs.existsSync(gi)) fs.writeFileSync(gi, 'node_modules/\n.env\nThumbs.db\n.DS_Store\n__pycache__/\n*.pyc\n.venv/\n*.log\n');
    // plan/ gehört der App, nicht dem Projektstand: so blockiert es keine Merges und keine Prüfung.
    const ex = path.join(folder, '.git', 'info', 'exclude');
    fs.mkdirSync(path.dirname(ex), { recursive: true });
    const cur = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
    const fehlt = ['plan/', 'PLAN.md'].filter((l) => !cur.split(/\r?\n/).includes(l));
    if (fehlt.length) fs.appendFileSync(ex, (cur && !cur.endsWith('\n') ? '\n' : '') + fehlt.join('\n') + '\n');
    const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
    await haupt.git(folder, ['add', '-A'], 120000);
    await haupt.git(folder, [...ident, 'commit', '--allow-empty', '-m', 'Ausgangsstand (von der Goose Weboberfläche angelegt)'], 120000);
    post(pid, (hatRepo ? '↻ Der Projektordner hatte ein Git-Repository ohne Commit. ' : '↻ Der Projektordner war noch kein Git-Repository. ') + 'Ich habe eins angelegt und den aktuellen Stand als Ausgangspunkt gesichert (plan/ bleibt außen vor). Der Lauf geht weiter.');
    return '';
  } catch (e: any) {
    return 'Der Projektordner ist kein Git-Repository, und es ließ sich keins anlegen: ' + String(e?.message || e).trim().split(/\r?\n/).pop()!.slice(0, 200) + ' Ein Lauf braucht eins, weil jedes Vorhaben in einem eigenen Arbeitszweig läuft.';
  }
}

// Liegt in diesem Repository überhaupt etwas zu lesen? Ein Projektordner, der nur die Planungsunterlagen enthält
// (plan/ mit vorhaben.json, Notizen, Bilder), liefert einem Lauf keine Stelle im Code. Der Agent hat dann zwei
// Möglichkeiten: aufgeben oder sich etwas ausdenken – und genau Letzteres ist passiert. Darum startet ein Lauf hier
// gar nicht erst, sondern sagt in einem Satz, was fehlt. Reine Rechnung über die Liste der versionierten Dateien.
const PROGRAMM = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|kts|cs|c|cc|cpp|h|hpp|php|rb|swift|dart|lua|sql|sh|bash|ps1|html|css|scss|vue|svelte|astro|ex|exs|pl|r|jl)$/i;
export function istProgramm(pfad: string): boolean {
  const p = String(pfad || '').replace(/\\/g, '/').trim();
  if (!p || p.startsWith('plan/')) return false; // die Vorhabenliste gehört der App, nicht dem Projektstand
  return PROGRAMM.test(p);
}
export function ohneProgramm(dateien: string[]): boolean {
  const liste = (Array.isArray(dateien) ? dateien : []).map(String);
  return !liste.some(istProgramm); // auch ein leerer Ordner zählt: dort ist erst recht nichts zu lesen
}
export async function hatProgramm(haupt: Haupt, folder: string): Promise<{ ok: boolean; grund: string }> {
  let dateien: string[] = [];
  try { dateien = (await haupt.git(folder, ['ls-files'], 60000)).split(/\r?\n/).filter(Boolean); }
  catch { return { ok: true, grund: '' }; } // kein Git oder Git streikt: das prüft repoBereit, hier nicht doppelt meckern
  if (!ohneProgramm(dateien)) return { ok: true, grund: '' };
  return { ok: false, grund: 'Der Projektordner enthält keinen Programmcode, nur Planung und Notizen (' + folder + '). '
    + 'Ein Lauf hätte dort nichts zu lesen und würde die Stelle erfinden. Trage im Projekt den Ordner ein, in dem das Programm liegt, oder lege das Vorhaben im richtigen Projekt an.' };
}

// Vor dem Start muss im Ordner etwas zu lesen sein. Ein Projektordner, der nur Planung enthält, liefert kein Programm;
// der Agent erfindet dann die Stelle (Nr. 5). Leerer Text heißt: der Start ist in Ordnung.
export async function startGrund(haupt: Haupt, folder: string): Promise<string> {
  const pr = await hatProgramm(haupt, folder);
  return pr.ok ? '' : pr.grund;
}
