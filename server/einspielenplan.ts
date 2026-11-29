// Die Entscheidung vor dem Zusammenführen in den Hauptzweig: Welche vorgemerkten Vorhaben bringen wirklich neuen
// Stand, und steht fremde Arbeit im Weg. Bewusst ohne Laeufer und ohne die App, damit diese Regel pruefbar bleibt
// (tools/einspielen.test.mjs). Die Fehlertexte fuer den Aufrufer entstehen hier, geworfen wird dort.
import * as plan from './plan.ts';

export type Git = (folder: string, args: string[], timeout?: number) => Promise<string>;
// ein Schritt je vorgemerktem Vorhaben: Zweig, ob er wirklich existiert, wie viele Commits er voraus ist
export type Schritt = { id: string; br: string; eigen: boolean; da: boolean; ahead: number };

// Der Zweig, aus dem ein vorgemerktes Vorhaben kommt: erst der im Vorhaben eingetragene Zweig (Direktvorhaben aus
// Chats), dann vorhaben/<id> (Direktlauf) und agent/<id> (Lauf mit Planer und Pruefer). Gibt es keinen davon, bleibt
// es beim erwarteten Namen; der Aufrufer erkennt daran, dass der Zweig fehlt.
export async function zweigVonVorhaben(git: Git, folder: string, it: { id: string; zweig?: string | null }) {
  const erwartet = plan.zweigVon(it);
  for (const br of [...new Set([erwartet, 'agent/' + it.id])]) {
    try { await git(folder, ['rev-parse', '--verify', '--quiet', br]); return br; } catch { /* naechster Name */ }
  }
  return erwartet;
}

// Was zu tun ist, bevor etwas geschrieben wird. Kein Zweig und der genannte Commit steckt nicht im Hauptzweig:
// der Code liegt woanders. Das wird gemeldet statt das Vorhaben faelschlich als uebernommen zu vermerken.
export async function vorbereiten(git: Git, folder: string, pl: plan.Plan) {
  const kopf = (await git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  const zu: Schritt[] = []; const fehlt: string[] = [];
  for (const id of plan.vorgemerkt(pl)) {
    const it = pl.items.find((x) => x.id === id); const br = await zweigVonVorhaben(git, folder, it || { id }); const eigen = br.startsWith('vorhaben/');
    let da = false; try { await git(folder, ['rev-parse', '--verify', '--quiet', br]); da = true; } catch { /* nur vorgemerkt, kein eigener Zweig */ }
    const ahead = da ? Number((await git(folder, ['rev-list', '--count', kopf + '..' + br])).trim()) || 0 : 0;
    const commit = it?.commit || '';
    if (!da && commit) {
      let drin = false; try { await git(folder, ['merge-base', '--is-ancestor', commit, kopf], 30000); drin = true; } catch { /* nicht enthalten */ }
      if (!drin) fehlt.push('Nr. ' + id.slice(2) + ' hat keinen Zweig (' + br + ' fehlt) und sein Commit ' + String(commit).slice(0, 7) + ' steckt nicht im Hauptzweig. Bitte den Zweig am Vorhaben eintragen oder den Code von Hand zusammenführen.');
    }
    zu.push({ id, br, eigen, da, ahead });
  }
  return { kopf, zu, fehlt, merge: zu.some((z) => z.ahead > 0) };
}

// Ungesicherte Aenderungen im Projektordner (ohne plan/): sie stehen einem Merge im Weg, nicht dem reinen Vermerken.
export async function ungesichert(git: Git, folder: string) {
  return (await git(folder, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
}
