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
