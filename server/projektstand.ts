// Projektversion über Git Tags (Planung Teil 2, Abschnitt 9.2).
// Bei jeder Übernahme in den Hauptzweig setzt die App einen annotierten Tag stand-<n> auf den Übernahmecommit.
// n ist der höchste vorhandene stand Tag plus eins; ohne Tags beginnt die Zählung bei 1.
// Quelle der Nummer ist Git selbst, nicht die Datenbank: sie überlebt jede Neuinstallation.
import { spawnSync } from 'node:child_process';

export type GitFn = (cwd: string, args: string[], timeout?: number) => Promise<string>;

const IDENT = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
const MUSTER = /^stand-(\d+)$/;

/** Höchste Standnummer aus einer Tagliste, 0 wenn keine vorhanden. */
export function hoechste(tags: string[]): number {
  let n = 0;
  for (const t of tags) { const m = MUSTER.exec(t.trim()); if (m) n = Math.max(n, Number(m[1])); }
  return n;
}

/** Nächste Standnummer: höchste plus eins, also 1 in einem Projekt ohne Tags. */
export function naechste(tags: string[]): number { return hoechste(tags) + 1; }

/** Nachricht des Tags: nennt die übernommenen Vorhaben und die Herkunft der Übernahme. */
export function nachricht(n: number, ids: string[], herkunft: string): string {
  const nr = ids.map((id) => 'Nr. ' + id.replace(/^v-/, '')).join(', ');
  return 'Projekt Stand ' + n + (nr ? ': ' + nr : '') + ' (' + herkunft + ', Goose Weboberfläche)';
}

const cache = new Map<string, { n: number; at: number }>();

/**
 * Setzt nach einer Übernahme den Tag stand-<n> auf HEAD. Trägt HEAD schon einen stand Tag
 * (es kam nichts Neues hinzu), bleibt es bei der vorhandenen Nummer. Fehler brechen die Übernahme nie ab.
 */
export async function setzen(git: GitFn, folder: string, ids: string[], herkunft: string): Promise<number | null> {
  try {
    const schon = hoechste((await git(folder, ['tag', '--points-at', 'HEAD', '--list', 'stand-*'])).split(/\r?\n/));
    if (schon) return schon;
    const n = naechste((await git(folder, ['tag', '--list', 'stand-*'])).split(/\r?\n/));
    await git(folder, [...IDENT, 'tag', '-a', 'stand-' + n, '-m', nachricht(n, ids, herkunft), 'HEAD']);
    cache.set(folder, { n, at: Date.now() });
    return n;
  } catch { return null; }
}

/** Aktueller Projektstand für die Anzeige (0 = noch kein Stand). Kurz zwischengespeichert, weil /api/state oft kommt. */
export function aktuell(folder: string): number {
  const c = cache.get(folder);
  if (c && Date.now() - c.at < 20000) return c.n;
  let n = 0;
  try {
    const r = spawnSync('git', ['-C', folder, 'tag', '--list', 'stand-*'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    if (r.status === 0) n = hoechste(String(r.stdout || '').split(/\r?\n/));
  } catch { /* kein Git */ }
  cache.set(folder, { n, at: Date.now() });
  return n;
}
