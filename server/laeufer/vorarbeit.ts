// Vorarbeit eines früheren Direktlaufs übernehmen, statt sie beim Neustart eines Vorhabens zu löschen.
// Früher entfernte der Start den Arbeitsordner samt Zweig und baute von vorn, auch wenn der letzte Lauf schon viel
// geschrieben hatte und nur an der Prüfung gescheitert war. Jetzt gilt: Hat der Zweig vorhaben/v-N Commits oder liegen
// ungesicherte Änderungen im Arbeitsordner, werden sie gesichert (Etikett archiv/v-N-versuch-...), der Zweig wird in einem
// frischen Arbeitsordner fortgesetzt, der neue Hauptzweig wird eingearbeitet, und der Auftrag sagt dem Agenten, dass
// schon Arbeit da ist. Gelingt das Einarbeiten nicht, beginnt der Lauf wie früher neu und die Vorarbeit bleibt als Etikett.
import fs from 'node:fs';
import path from 'node:path';

const IDENT = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
type Git = (cwd: string, args: string[], ms?: number) => Promise<string>;
type Haupt = { git: Git; raeumeArbeitsordner: (repo: string, wt: string) => Promise<unknown> };

const hinweisDatei = (folder: string, id: string) => path.join(folder, 'plan', 'lauf', id + '-vorarbeit.txt');

// Text für den Auftrag, falls für dieses Vorhaben Vorarbeit übernommen wurde (der Arbeitsordner heißt wie das Vorhaben).
export function vorarbeitHinweis(folder: string, wtPath: string): string {
  try { return '\n\n' + fs.readFileSync(hinweisDatei(folder, path.basename(wtPath)), 'utf8'); } catch { return ''; }
}

// Bereitet den Arbeitsordner vor. Gibt einen Satz für den Verlauf zurück, wenn Vorarbeit übernommen wurde, sonst ''.
export async function arbeitsordnerBereiten(haupt: Haupt, folder: string, wtPath: string, branch: string, baseCommit: string, id: string): Promise<string> {
  const g = async (cwd: string, args: string[], ms?: number): Promise<string | null> => { try { return await haupt.git(cwd, args, ms); } catch { return null; } };
  const neuAnlegen = async () => { await g(folder, ['branch', '-D', branch]); await haupt.git(folder, ['-c', 'core.autocrlf=false', 'worktree', 'add', '-b', branch, wtPath, baseCommit], 60000); };
  try { fs.rmSync(hinweisDatei(folder, id), { force: true }); } catch { /* war nicht da */ }
  // Ungesicherte Reste des letzten Laufs festhalten, bevor der Ordner entfernt wird.
  if (fs.existsSync(path.join(wtPath, '.git'))) {
    await g(wtPath, ['add', '-A']);
    const st = await g(wtPath, ['status', '--porcelain']);
    if (st && st.trim()) await g(wtPath, [...IDENT, 'commit', '-m', 'Nr. ' + id.slice(2) + ' (Zwischenstand gesichert)'], 60000);
  }
  const hat = await g(folder, ['rev-parse', '--verify', '--quiet', 'refs/heads/' + branch]);
  const voraus = hat ? Number(((await g(folder, ['rev-list', '--count', baseCommit + '..' + branch])) || '0').trim()) || 0 : 0;
  await haupt.raeumeArbeitsordner(folder, wtPath);
  if (!voraus) { await neuAnlegen(); return ''; }
  const etikett = 'archiv/' + id + '-versuch-' + new Date().toISOString().replace(/\D/g, '').slice(0, 12);
  await g(folder, ['tag', etikett, branch]);
  await haupt.git(folder, ['-c', 'core.autocrlf=false', 'worktree', 'add', wtPath, branch], 60000);
  let eingearbeitet = '';
  if ((await g(wtPath, ['merge-base', '--is-ancestor', baseCommit, 'HEAD'])) === null) {
    if ((await g(wtPath, [...IDENT, 'merge', '--no-edit', baseCommit], 60000)) === null) {
      await g(wtPath, ['merge', '--abort']);
      await haupt.raeumeArbeitsordner(folder, wtPath);
      await neuAnlegen();
      return 'Die Vorarbeit des letzten Laufs ließ sich nicht mit dem neuen Hauptzweig vereinen. Sie bleibt als Etikett ' + etikett + ' erhalten, dieser Lauf beginnt neu.';
    }
    eingearbeitet = ' Der neue Hauptzweig ist eingearbeitet.';
  }
  const dateien = ((await g(wtPath, ['diff', '--name-only', baseCommit + '..HEAD'])) || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const liste = dateien.slice(0, 12).join(', ') + (dateien.length > 12 ? ' und ' + (dateien.length - 12) + ' weitere' : '');
  try {
    fs.writeFileSync(hinweisDatei(folder, id), '## Vorarbeit aus einem früheren Lauf\nIm Arbeitsordner liegt schon Arbeit aus einem früheren Lauf (' + voraus + ' Commits, ' + dateien.length + ' Dateien: ' + liste + '). Sie ist dein Ausgangspunkt, kein Fehler. Baue sie nicht neu und schreibe keine dieser Dateien komplett neu. Sieh mit «git log --stat» nach, was schon da ist, führe das Prüfskript einmal aus und ergänze nur, was die Prüfung noch als fehlend zeigt.\n', 'utf8');
  } catch { /* der Auftrag kommt auch ohne den Hinweis aus */ }
  return 'Vorarbeit des letzten Laufs übernommen (' + voraus + ' Commits, ' + dateien.length + ' Dateien, gesichert als ' + etikett + ').' + eingearbeitet;
}
