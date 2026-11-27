// Reiter Git, Seite Logbuch (Fahrplan S11, Planung 9.3): Verlauf als Spuren, Karten für parallele Zweige.
// Hier entstehen nur Daten: je Commit Kennung, Eltern, Zeit, Betreff, Zweige, Tags und die Zuordnung zu einem Vorhaben,
// dazu je Nebenzweig Kennung, Abstand zum Hauptzweig und Zustand. Wie die Spuren gezeichnet werden, entscheidet die
// Oberfläche (web/src/gitSpuren.ts). Alles Lesende hier; Aktionen brauchen eine Bestätigung im Klartext.
import type { Haupt } from '../main.ts';
import http from 'node:http';
import fs from 'node:fs';
import * as plan from '../plan.ts';
import { WEITER } from './weiter.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

const T = '\x1f';
const NR_IM_BETREFF = /\bNr\.?\s*(\d{1,4})\b/;
const ZWEIG_NR = /^(?:agent|vorhaben)\/v-(\d{1,4})$/;
// Gesicherte Stände dürfen nie gelöscht werden; nur Zweige ohne Sicherung sind löschbar
export const IST_STAND = /^stand-\d+$/;
export const IST_SICHERUNG = /^ursprung-vor-umbau-/;
export const IST_VERSION = /^(?:workspace-v\d|v\d+\.\d+)/;
const GESCHUETZT = new Set(['main', 'master', 'HEAD']);

export type LogZeile = {
  id: string; kurz: string; eltern: string[]; at: string; betreff: string; titel: string;
  zweige: string[]; tags: string[]; nr: string | null; herkunft: 'lauf' | 'chat' | 'hand'; uebernahme: boolean; sicherung: boolean;
};
export type Spur = { zweig: string; anzeige: string; nr: string | null; commits: string[] };
export type ZweigKarte = {
  name: string; anzeige: string; nr: string | null; titel: string; voraus: number; zurueck: number;
  zustand: 'uebernehmbar' | 'konflikt' | 'nichts-neues' | 'verwaist'; vorschlag: string; arbeit: string; loeschbar: boolean;
};

// Vorhabennummer aus dem Zweignamen (agent/v-67) oder aus dem Betreff (Nr. 67), sonst leer
export function nrAus(zweige: string[], betreff: string): string | null {
  for (const z of zweige) { const m = z.match(ZWEIG_NR); if (m) return m[1]; }
  const m = String(betreff || '').match(NR_IM_BETREFF); return m ? m[1] : null;
}
export const herkunftAus = (zweige: string[]): LogZeile['herkunft'] =>
  zweige.some((z) => z.startsWith('agent/')) ? 'lauf' : zweige.some((z) => z.startsWith('chat/')) ? 'chat' : 'hand';

// Verständlicher Name eines Zweigs; Vorhabenzweige tragen den Titel des Vorhabens
export function anzeigeName(zweig: string, titel: Map<string, string>): { anzeige: string; nr: string | null; titel: string } {
  const m = String(zweig).match(ZWEIG_NR);
  if (!m) return { anzeige: zweig, nr: null, titel: '' };
  const t = titel.get('v-' + m[1]) || '';
  return { anzeige: 'Vorhaben Nr. ' + m[1] + (t ? ' · ' + t : ''), nr: m[1], titel: t };
}

// Vorschlag als Satz; ein Knopf entsteht daraus in der Oberfläche nur, wo er gefahrlos ist
export function vorschlagFuer(zustand: ZweigKarte['zustand'], voraus: number): string {
  if (zustand === 'konflikt') return 'Hauptzweig einarbeiten';
  if (zustand === 'verwaist') return 'Aufräumen: Arbeitsordner fehlt';
  if (zustand === 'nichts-neues') return 'Verwerfen: nichts Neues gegenüber dem Hauptzweig';
  return 'Übernehmen (' + voraus + (voraus === 1 ? ' Commit' : ' Commits') + ' voraus)';
}

function titelKarte(folder: string): Map<string, string> {
  try { return new Map(plan.loadPlan(folder).items.map((i) => [i.id, i.titel] as [string, string])); } catch { return new Map(); }
}

// Verlauf aller Zweige, topologisch. uebernahme: Commit liegt auf der Kette des Hauptzweigs (erster Elternteil).
export async function gitLog(folder: string, limit = 200): Promise<{ haupt: string; zeilen: LogZeile[]; spuren: Spur[] }> {
  const hauptZweig = (await haupt.git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  const roh = await haupt.git(folder, ['log', '--all', '--topo-order', '-n', String(limit), '--date=iso-strict', '--pretty=format:%H%x1f%P%x1f%aI%x1f%s%x1f%D'], 30000);
  const kette = new Set((await haupt.git(folder, ['rev-list', '--first-parent', '-n', String(limit), hauptZweig], 30000)).split(/\r?\n/).map((x) => x.trim()).filter(Boolean));
  const titel = titelKarte(folder);
  const zeilen: LogZeile[] = roh.split(/\r?\n/).filter(Boolean).map((l) => {
    const [id, eltern, at, betreff, refs] = l.split(T);
    const zweige: string[] = []; const tags: string[] = [];
    for (const r of String(refs || '').split(',').map((x) => x.trim()).filter(Boolean)) {
      const name = r.replace(/^HEAD -> /, '');
      if (name.startsWith('tag: ')) tags.push(name.slice(5));
      else if (name && name !== 'HEAD' && !name.startsWith('origin/')) zweige.push(name);
    }
    const nr = nrAus(zweige, betreff);
    const eintrag: LogZeile = {
      id, kurz: id.slice(0, 7), eltern: String(eltern || '').split(' ').filter(Boolean), at, betreff: String(betreff || ''),
      titel: (nr && titel.get('v-' + nr)) || String(betreff || ''), zweige, tags, nr,
      herkunft: herkunftAus(zweige), uebernahme: kette.has(id), sicherung: tags.some((t) => IST_SICHERUNG.test(t)),
    };
    return eintrag;
  });
  // Nebenspuren: je Zweig die Commits, die nur er hat. Die Oberfläche ordnet daraus die Spalten zu.
  const spuren: Spur[] = [];
  try {
    const zweige = (await haupt.git(folder, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'], 20000)).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    for (const z of zweige) {
      if (z === hauptZweig) continue;
      const commits = (await haupt.git(folder, ['rev-list', '-n', String(limit), z, '^' + hauptZweig], 30000)).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (!commits.length) continue;
      const a = anzeigeName(z, titel);
      spuren.push({ zweig: z, anzeige: a.anzeige, nr: a.nr, commits });
    }
  } catch { /* ohne Zweige bleibt nur der Hauptzweig */ }
  return { haupt: hauptZweig, zeilen, spuren };
}

// Karten der parallelen Zweige: Abstand, Zustand und Vorschlag
export async function gitZweige(folder: string): Promise<{ haupt: string; karten: ZweigKarte[] }> {
  const hauptZweig = (await haupt.git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  const refs = await haupt.git(folder, ['for-each-ref', '--format=%(refname:short)' + T + '%(subject)', 'refs/heads'], 30000);
  const arbeit = new Map<string, string>(); // Zweig → Arbeitsordner
  try {
    const out = await haupt.git(folder, ['worktree', 'list', '--porcelain'], 20000);
    let cur = '';
    for (const l of out.split(/\r?\n/)) {
      if (l.startsWith('worktree ')) cur = l.slice(9).trim();
      else if (l.startsWith('branch refs/heads/')) arbeit.set(l.slice(18).trim(), cur);
    }
  } catch { /* ohne Arbeitsordner */ }
  const titel = titelKarte(folder);
  const karten: ZweigKarte[] = [];
  for (const z of refs.split(/\r?\n/).filter(Boolean)) {
    const [name, betreff] = (z + T).split(T);
    if (!name || name === hauptZweig) continue;
    let voraus = 0; let zurueck = 0;
    try {
      const [links, rechts] = (await haupt.git(folder, ['rev-list', '--left-right', '--count', hauptZweig + '...' + name], 30000)).split(/\s+/).map(Number);
      zurueck = links || 0; voraus = rechts || 0;
    } catch { /* Zweig ohne Bezug */ }
    let konflikt = false;
    if (voraus > 0) {
      // merge-tree meldet einen Konflikt auf stdout und mit Rueckgabewert 1, nicht auf stderr
      try { await haupt.git(folder, ['merge-tree', '--write-tree', hauptZweig, name], 30000); }
      catch (e: any) {
        const text = String(e?.stdout || '') + ' ' + String(e?.stderr || '') + ' ' + String(e?.message || '');
        if (/unknown option|usage:/i.test(text)) konflikt = false; // zu altes Git kennt die Pruefung nicht
        else konflikt = e?.status === 1 || /CONFLICT|conflict/i.test(text);
      }
    }
    const pfad = arbeit.get(name) || '';
    const verwaist = !!pfad && !fs.existsSync(pfad);
    const zustand: ZweigKarte['zustand'] = verwaist ? 'verwaist' : voraus === 0 ? 'nichts-neues' : konflikt ? 'konflikt' : 'uebernehmbar';
    const a = anzeigeName(name, titel);
    karten.push({
      name, anzeige: a.anzeige, nr: a.nr, titel: a.titel || String(betreff || ''), voraus, zurueck, zustand,
      vorschlag: vorschlagFuer(zustand, voraus), arbeit: pfad, loeschbar: !pfad && !GESCHUETZT.has(name),
    });
  }
  return { haupt: hauptZweig, karten: karten.sort((a, b) => b.voraus - a.voraus || a.name.localeCompare(b.name)) };
}

// Ein Zweig wird nur gelöscht, wenn der Aufrufer seinen Namen im Klartext mitschickt.
export async function zweigLoeschen(folder: string, zweig: string, bestaetigung: string) {
  const name = String(zweig || '').trim();
  if (!name || GESCHUETZT.has(name)) throw haupt.httpError(400, 'Dieser Zweig lässt sich hier nicht löschen');
  if (String(bestaetigung || '').trim() !== name) throw haupt.httpError(400, 'Zur Bestätigung muss der Zweigname im Klartext stehen: ' + name);
  const karten = (await gitZweige(folder)).karten;
  const k = karten.find((x) => x.name === name);
  if (!k) throw haupt.httpError(404, 'Diesen Zweig gibt es nicht');
  if (!k.loeschbar) throw haupt.httpError(409, 'Der Zweig ist noch in einem Arbeitsordner ausgecheckt. Erst den Arbeitsordner aufräumen.');
  await haupt.git(folder, ['branch', '-D', name], 20000);
  return { weg: name, verloren: k.voraus };
}

// Zu einem alten Stand zurück: niemals zurückspulen, sondern einen neuen Zweig ab diesem Commit anlegen.
export async function zweigZurueck(folder: string, commit: string, name?: string) {
  const sha = String(commit || '').trim();
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw haupt.httpError(400, 'Das ist keine Commit Kennung');
  await haupt.git(folder, ['cat-file', '-e', sha + '^{commit}'], 10000);
  const kurz = sha.slice(0, 7);
  const zweig = String(name || '').trim() || 'zurueck/' + kurz + '-' + new Date().toISOString().slice(0, 10);
  if (!/^[A-Za-z0-9._\-\/]{1,80}$/.test(zweig)) throw haupt.httpError(400, 'Der Name des neuen Zweigs enthält unerlaubte Zeichen');
  try { await haupt.git(folder, ['rev-parse', '--verify', 'refs/heads/' + zweig], 10000); throw haupt.httpError(409, 'Diesen Zweig gibt es schon: ' + zweig); }
  catch (e: any) { if (e?.status === 409) throw e; /* Zweig ist frei */ }
  await haupt.git(folder, ['branch', zweig, kurz], 20000);
  return { zweig, commit: kurz };
}

export async function routenGitbuch(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
  if (!(parts[1] === 'projects' && parts[2] && parts[3] === 'git')) return WEITER;
  const projekt = haupt.db.project(parts[2]);
  if (!projekt) return WEITER;
  if (!fs.existsSync(projekt.folder)) throw haupt.httpError(409, 'Der Projektordner existiert nicht mehr');
  const what = parts[4] || '';
  if (m === 'GET' && what === 'log') {
    const n = Math.min(1000, Math.max(20, Number(url.searchParams.get('limit')) || 200));
    return haupt.json(res, 200, await gitLog(projekt.folder, n));
  }
  if (m === 'GET' && what === 'zweige') return haupt.json(res, 200, await gitZweige(projekt.folder));
  if (m === 'POST' && what === 'zweige' && parts[5] === 'loeschen') {
    const b = await haupt.readBody(req);
    return haupt.json(res, 200, await zweigLoeschen(projekt.folder, String(b.zweig || ''), String(b.bestaetigung || '')));
  }
  if (m === 'POST' && what === 'zurueck') {
    const b = await haupt.readBody(req);
    return haupt.json(res, 200, await zweigZurueck(projekt.folder, String(b.commit || ''), b.name ? String(b.name) : ''));
  }
  return WEITER;
}
