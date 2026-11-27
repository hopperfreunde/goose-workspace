// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import { selbstView } from '../einspielen.ts';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// ---------- Git und GitHub eines Projekts ----------
export function maskUrl(u: string) { return u.replace(/\/\/[^/@\s]+@/, '//'); }
export async function projectGit(folder: string) {
  const out: any = { isRepo: false };
  try { out.branch = await haupt.git(folder, ['rev-parse', '--abbrev-ref', 'HEAD']); out.isRepo = true; } catch { return out; }
  try { out.remote = (await haupt.git(folder, ['remote'])).split(/\r?\n/)[0] || ''; } catch { out.remote = ''; }
  out.remoteUrl = '';
  if (out.remote) { try { out.remoteUrl = maskUrl(await haupt.git(folder, ['remote', 'get-url', out.remote])); } catch { /* */ } }
  out.upstream = '';
  try { out.upstream = await haupt.git(folder, ['rev-parse', '--abbrev-ref', '@{u}']); } catch { /* kein Upstream */ }
  out.ahead = 0; out.behind = 0;
  if (out.upstream) { try { const [a, b] = (await haupt.git(folder, ['rev-list', '--left-right', '--count', 'HEAD...@{u}'])).split(/\s+/).map(Number); out.ahead = a || 0; out.behind = b || 0; } catch { /* */ } }
  try { out.changed = (await haupt.git(folder, ['status', '--porcelain'])).split(/\r?\n/).filter(Boolean).slice(0, 60).map((l) => ({ flag: l.slice(0, 2).trim() || '?', name: l.slice(3) })); } catch { out.changed = []; }
  try { out.last = await haupt.git(folder, ['log', '-1', '--format=%h %s']); } catch { out.last = ''; }
  return out;
}
export async function projectGitOp(folder: string, op: string) {
  const st = await projectGit(folder);
  if (!st.isRepo) throw haupt.httpError(409, 'Der Projektordner ist kein git Repository');
  if (!st.remote) throw haupt.httpError(409, 'Es ist noch kein Remote eingerichtet');
  if (op === 'fetch') return { log: await haupt.git(folder, ['fetch', st.remote, '--prune'], 120000) || 'Abgleich abgeschlossen' };
  if (op === 'pull') {
    if (!st.upstream) throw haupt.httpError(409, 'Der Zweig ' + st.branch + ' hat noch keinen Gegenpart auf dem Remote. Erst pushen.');
    const dirty = (await haupt.git(folder, ['status', '--porcelain', '--untracked-files=no'])).trim();
    if (dirty) throw haupt.httpError(409, 'Es gibt ungesicherte Änderungen. Erst committen, sonst könnte der Pull sie überschreiben.');
    // Nur Fast Forward: wenn beide Seiten Neues haben, entscheidet der Mensch, wie zusammengeführt wird
    try { return { log: await haupt.git(folder, ['pull', '--ff-only'], 180000) }; }
    catch (e: any) { if (/not possible to fast-forward|diverg/i.test(e.message)) throw haupt.httpError(409, 'Lokal und auf GitHub gibt es unterschiedliche neue Commits. Der Pull würde einen Merge brauchen, das geschieht bewusst nicht automatisch.'); throw e; }
  }
  if (op === 'push') {
    const files = (await haupt.git(folder, ['ls-files'])).split(/\r?\n/);
    const bad = files.filter((f) => /(^|\/)\.env($|\.)|\.pem$|\.key$|\.pfx$|id_rsa|credentials/i.test(f));
    if (bad.length) throw haupt.httpError(409, 'Verdächtige Dateien sind versioniert: ' + bad.slice(0, 5).join(', '));
    return { log: await haupt.git(folder, st.upstream ? ['push', st.remote, st.branch] : ['push', '-u', st.remote, st.branch], 180000) || 'Gepusht' };
  }
  throw haupt.httpError(404, 'Unbekannte Aktion');
}
export async function routenEinspielStaende(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    // Einspielen aus losen Chats: welche Projektordner sind ein Entwicklungsstand dieser Weboberflaeche?
    if (m === 'GET' && url.pathname === '/api/einspielen/staende') {
      const kandidaten: any[] = [];
      for (const p of haupt.db.projects()) {
        const s = await selbstView(p.folder);
        if (!s) continue;
        let commit = ''; let betreff = '';
        try {
          const kopf = (await haupt.git(p.folder, ['log', '-1', '--format=%h%x09%s'])).trim().split('\t');
          commit = (kopf[0] || '').trim(); betreff = kopf.slice(1).join(' ').trim();
        } catch { /* kein Git oder noch kein Commit */ }
        kandidaten.push({ projektId: p.id, name: p.name, ordner: p.folder, zweig: s.zweig, commit, betreff, sauber: s.sauber });
      }
      return haupt.json(res, 200, { kandidaten });
    }
    return WEITER;
}
export async function routenProjektGit(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'git') {
      const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
      // Nur der Zustand selbst: /git/log und /git/zweige gehören dem Logbuch (routen/gitbuch.ts).
      if (m === 'GET' && !parts[4]) return haupt.json(res, 200, { git: await projectGit(p.folder) });
      if (m === 'POST' && (parts[4] === 'fetch' || parts[4] === 'pull' || parts[4] === 'push')) { const r = await projectGitOp(p.folder, parts[4]); return haupt.json(res, 200, { ...r, git: await projectGit(p.folder) }); }
    }
    return WEITER;
}
export async function routenEinspielAnhalten(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    // Sauberes Beenden für das Startskript start-app.mjs: gleiche Prüfung von Token und Herkunft wie alle anderen Routen.
    // Vom Helfer aufgerufen, wenn er aus einem Chat gestartet wurde: arbeitende Chats anhalten, ausloesenden Chat je nach Wunsch wieder anstossen.
    if (parts[1] === 'einspielen' && parts[2] === 'anhalten' && !parts[3] && m === 'POST') {
      const b = await haupt.readBody(req); const r = await haupt.haltAnFuerEinspielen({ anstupsen: b.anstupsen !== false, auchLaeufe: false });
      return haupt.json(res, 200, { ok: true, angestossen: r.angestossen, nurAngehalten: r.nurAngehalten, haengt: r.haengt });
    }
    return WEITER;
}
