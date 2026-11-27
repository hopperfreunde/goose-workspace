// Commitwache: erkennt neue Commits aus Chats von selbst und traegt sie als Direktvorhaben ein,
// damit sie in der Abnahme erscheinen, auch wenn der Agent nicht ans Melden denkt.
// Beobachtet je Projekt mit Vorhabenliste: alle Zweige chat/<id> und (nur im eigenen Quellordner der App) den Hauptzweig.
import fs from 'node:fs';
import path from 'node:path';
import * as plan from './plan.ts';

export type Anschluss = {
  projekte: () => { id: string; folder: string }[];
  git: (cwd: string, args: string[], timeout?: number) => Promise<string>;
  stand: () => { commit?: string } | null; // Commit der laufenden Installation
  chatTitel: (id: string) => string;
  // Welcher Chat hat den Commit gemacht (Zweig chat/<kurz> oder Commitzeit in ms) und in welchem Projekt war er damals?
  zuordnen: (zweig: string | null, zeitMs: number) => { chat: string; titel: string; projekt: { id: string; folder: string } } | null;
  geaendert: (projektId: string) => void;
  log: (text: string) => void;
};
type Stand = { master: string | null; zweige: Record<string, string> };
type Neu = { hash: string; betreff: string; zeit: number; zweig: string | null; eingespielt: boolean };

const stateFile = (folder: string) => path.join(folder, 'plan', 'commitwache.json');
function lies(folder: string): Stand | null {
  try { const j = JSON.parse(fs.readFileSync(stateFile(folder), 'utf8')); return { master: typeof j.master === 'string' ? j.master : null, zweige: j.zweige && typeof j.zweige === 'object' ? j.zweige : {} }; } catch { return null; }
}
const schreibe = (folder: string, s: Stand) => fs.writeFileSync(stateFile(folder), JSON.stringify(s, null, 1), 'utf8');
// Merge-Commits und Commits der Vorhabenlaeufe gehoeren nicht hierher
export const uebergehen = (betreff: string) => /^Merge /.test(betreff) || /\(Direktlauf\)\s*$/.test(betreff) || /^Hauptzweig .* eingearbeitet/.test(betreff);
const zeilen = (t: string) => t.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
export const artVon = (betreff: string): 'fehler' | 'feature' => (/^(fix|fehler|behebe|korrigiere)\b/i.test(betreff) ? 'fehler' : 'feature');

async function commitsIn(a: Anschluss, folder: string, revs: string[], ersterElternteil: boolean): Promise<{ hash: string; betreff: string; zeit: number }[]> {
  const out = await a.git(folder, ['log', '--reverse', '--no-merges', ...(ersterElternteil ? ['--first-parent'] : []), '--format=%H%x1f%ct%x1f%s', ...revs], 60000);
  return zeilen(out).map((z) => { const [hash, ct, betreff] = z.split('\x1f'); return { hash, zeit: (Number(ct) || 0) * 1000, betreff: betreff || '' }; }).filter((c) => /^[0-9a-f]{40}$/.test(c.hash) && !uebergehen(c.betreff));
}

export async function pruefeProjekt(a: Anschluss, p: { id: string; folder: string }): Promise<number> {
  if (!fs.existsSync(path.join(p.folder, 'plan', 'vorhaben.json'))) return 0;
  if (!fs.existsSync(path.join(p.folder, '.git'))) return 0;
  const vorher = lies(p.folder); const st: Stand = vorher || { master: null, zweige: {} };
  const neu: Neu[] = [];
  const head = (await a.git(p.folder, ['rev-parse', 'HEAD'])).trim();
  // 1. Chat-Zweige
  const refs = zeilen(await a.git(p.folder, ['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads/chat/'])).map((z) => z.split(' '));
  const jetzt: Record<string, string> = {};
  for (const [name, tip] of refs) {
    jetzt[name] = tip;
    if (!vorher || st.zweige[name] === tip) continue; // erster Lauf: nur den Stand merken
    const revs = [name, '^' + head]; if (st.zweige[name]) revs.push('^' + st.zweige[name]);
    let liste: { hash: string; betreff: string; zeit: number }[] = [];
    try { liste = await commitsIn(a, p.folder, revs, false); } catch { /* Zweig weg oder Verlauf umgeschrieben */ }
    for (const c of liste) neu.push({ ...c, zweig: name, eingespielt: false });
  }
  // 2. Hauptzweig, nur im Quellordner der App (dort ist der Commit der laufenden Installation bekannt)
  const stand = a.stand()?.commit || '';
  let kennt = false; if (stand) { try { await a.git(p.folder, ['cat-file', '-e', stand + '^{commit}']); kennt = true; } catch { /* anderes Projekt */ } }
  if (kennt && st.master && st.master !== head) {
    let ok = true; try { await a.git(p.folder, ['merge-base', '--is-ancestor', st.master, head]); } catch { ok = false; }
    if (ok) {
      for (const c of await commitsIn(a, p.folder, [st.master + '..' + head], true)) {
        let drin = false; try { await a.git(p.folder, ['merge-base', '--is-ancestor', c.hash, stand]); drin = true; } catch { /* noch nicht in der Installation */ }
        neu.push({ ...c, zweig: null, eingespielt: drin });
      }
    }
  }
  // Dateien und Beschreibung holen (alles Awaits vor dem Schreiben der Liste)
  const fertig: any[] = [];
  for (const n of neu) {
    let text = ''; let dateien: string[] = [];
    try { text = (await a.git(p.folder, ['show', '-s', '--format=%b', n.hash])).trim(); } catch { /* ohne Text */ }
    try { dateien = zeilen(await a.git(p.folder, ['show', '--name-only', '--format=', n.hash])); } catch { /* ohne Dateien */ }
    const cid = n.zweig ? n.zweig.slice(5) : '';
    const z = a.zuordnen(n.zweig, n.zeit);
    fertig.push({ n, cid: z?.chat || cid, ziel: z?.projekt || { id: p.id, folder: p.folder }, titel: z?.titel || (cid ? a.chatTitel(cid) : ''), text: text || 'Commit: ' + n.betreff, dateien });
  }
  // Eintragen in die Liste des Projekts, in dem der Chat damals war (nicht des Repositories). Je Projekt: laden, eintragen, speichern ohne Awaits dazwischen.
  let angelegt = 0;
  const ziele = new Map<string, { id: string; folder: string }>();
  for (const f of fertig) ziele.set(f.ziel.folder, f.ziel);
  for (const ziel of ziele.values()) {
    let hier = 0; let pl: plan.Plan;
    try { pl = plan.loadPlan(ziel.folder); } catch (e: any) { a.log('Commitwache: Liste von ' + ziel.id + ' nicht lesbar: ' + String(e?.message || e).slice(0, 160)); continue; }
    for (const f of fertig) {
      if (f.ziel.folder !== ziel.folder) continue;
      try {
        plan.createDirekt(ziel.folder, pl, { titel: f.n.betreff || 'Änderung aus dem Chat', text: f.text, art: artVon(f.n.betreff), commit: f.n.hash, dateien: f.dateien, chat: f.cid, eingespielt: f.n.eingespielt }, { zweig: f.n.zweig, chatTitel: f.titel });
        hier++;
      } catch (e: any) { if (!(e instanceof plan.PlanError && e.status === 409)) a.log('Commitwache: ' + String(e?.message || e).slice(0, 200)); }
    }
    if (hier) { plan.savePlan(ziel.folder, pl); angelegt += hier; a.log('Commitwache: ' + hier + ' neue Direktvorhaben im Projekt ' + ziel.id); a.geaendert(ziel.id); }
  }
  schreibe(p.folder, { master: kennt || !vorher ? head : st.master, zweige: jetzt });
  return angelegt;
}

// Vorhaben, die in einem anderen Projekt als dem des Repositories stehen, werden nicht dort eingespielt (kein eigener Zweig).
// Sobald ihr Commit in der laufenden Installation steckt, gelten sie als eingespielt.
export async function abgleichen(a: Anschluss): Promise<void> {
  const stand = a.stand()?.commit || ''; if (!stand) return;
  const alle = a.projekte(); let repo = '';
  for (const p of alle) { if (!fs.existsSync(path.join(p.folder, '.git'))) continue; try { await a.git(p.folder, ['cat-file', '-e', stand + '^{commit}']); repo = p.folder; break; } catch { /* anderes Repository */ } }
  if (!repo) return;
  for (const p of alle) {
    if (!fs.existsSync(path.join(p.folder, 'plan', 'vorhaben.json'))) continue;
    const offen = plan.loadPlan(p.folder).items.filter((i) => i.direkt && i.commit && i.status === 'umgesetzt' && !i.eingespielt).map((i) => ({ id: i.id, commit: i.commit as string }));
    const drin: string[] = [];
    for (const o of offen) { try { await a.git(repo, ['merge-base', '--is-ancestor', o.commit, stand]); drin.push(o.id); } catch { /* noch nicht drin oder unbekannt */ } }
    if (!drin.length) continue;
    const pl = plan.loadPlan(p.folder); const n = plan.alsEingespielt(pl, drin.filter((id) => { const i = pl.items.find((x) => x.id === id); return !!i && !i.eingespielt; }));
    if (n) { plan.savePlan(p.folder, pl); a.log('Commitwache: ' + n + ' Vorhaben im Projekt ' + p.id + ' als eingespielt vermerkt'); a.geaendert(p.id); }
  }
}

let laeuft = false;
export async function pruefeAlle(a: Anschluss): Promise<number> {
  if (laeuft) return 0; laeuft = true; let n = 0;
  try { try { await abgleichen(a); } catch (e: any) { a.log('Commitwache (Abgleich): ' + String(e?.message || e).slice(0, 200)); }
    for (const p of a.projekte()) { try { n += await pruefeProjekt(a, p); } catch (e: any) { a.log('Commitwache (' + p.id + '): ' + String(e?.message || e).slice(0, 200)); } } } finally { laeuft = false; }
  return n;
}
export function starten(a: Anschluss, intervallMs = 60000) {
  setTimeout(() => { void pruefeAlle(a); }, 8000);
  setInterval(() => { void pruefeAlle(a); }, intervallMs).unref?.();
}
