// Werkstatt: die Rezepte eines Projekts als lebende Dateien ausserhalb seines Git-Repositorys.
// Bisher lagen die Rezepte in server/vorlagen/file (wird beim Einspielen ersetzt) oder im Projektordner (versioniert
// im Git). Beides passt nicht zu einem Rezept, das sich langsam weiterentwickeln soll: nach einem Einspielen wäre die
// Verbesserung weg, im Git wuerde sie mit dem Vorhaben verwechselt. Deshalb spiegelt die Werkstatt den Rezeptsatz
// eines Projekts nach data/werkstatt/<projektId>/rezepte. Daten/ wird beim Einspielen nie angefasst und liegt nicht
// im Git. Jede Aenderung wird als Fassung gesichert; der alte Stand bleibt nachlesbar und ist mit einem Griff zurueck.
// Reine Dateiarbeit: Fehler dürfen keinen Lauf anhalten.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATEN = path.join(ROOT, 'data', 'werkstatt');
const EINGEBAUT = path.join(ROOT, 'server', 'vorlagen');

export type Datei = { key: string; name: string; pfad: string; text: string; groesse: number; fassungen: number };
export type Fassung = { n: number; at: string; grund: string; art: string; vorher?: number; nachher?: number; versuche?: number; urteil?: string };
export type Delta = { plus: number; minus: number; gleich: number };
export type Ereignis = { at: string; key: string; art: string; von?: number; nach?: number; grund?: string; delta?: Delta };
export type Meta = { projektId: string; folder: string; vorlage: string; basis: string; angelegt: string; hueterRezepte: boolean };

const ordner = (pid: string) => path.join(DATEN, pid);
const rezeptordner = (pid: string) => path.join(ordner(pid), 'rezepte');
const fassungordner = (pid: string) => path.join(ordner(pid), 'fassungen');
const metaDatei = (pid: string) => path.join(ordner(pid), 'meta.json');
const verlaufDatei = (pid: string) => path.join(ordner(pid), 'verlauf.jsonl');

const sauberKey = (key: string) => /^[A-Za-z0-9_][A-Za-z0-9_.\-\/]{0,160}$/.test(key) && !key.includes('..') && !key.includes('//');
const dateiVon = (pid: string, key: string) => path.join(rezeptordner(pid), key + '.yaml');
const fassungVon = (pid: string, key: string, n: number) => path.join(fassungordner(pid), key, 'v' + n + '.yaml');
const fassungMeta = (pid: string, key: string) => path.join(fassungordner(pid), key, 'meta.json');

function liesJson(f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function schreibJson(f: string, o: any) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n', 'utf8'); } catch { /* Einstellung bleibt */ } }
function liesText(f: string): string | null { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } }

// Wo der Rezeptsatz eines Projekts herkommt: sein eigenes .goose-agents, sonst die zentrale Vorlage, sonst die in der
// App eingebauten Fassungen. Der Wurzelordner ist so gewaehlt, dass die Schluessel (profile/quick_fix, orchestrator)
// in allen Quellen gleich heissen.
export function basis(folder: string, vorlage: string): string {
  for (const d of [path.join(folder, '.goose-agents'), vorlage, EINGEBAUT]) {
    if (d && fs.existsSync(path.join(d, 'profile', 'hauptrezept.yaml'))) return d;
  }
  return EINGEBAUT;
}

// Quelle und Werkstatt abgleichen. Die Rezepte (YAML) sind der lebende Stand: was schon da ist, bleibt unangetastet,
// nur fehlende Dateien kommen dazu. Werkzeug und Einstellungen (scripts, config) sind Programm, kein Rezept; sie
// werden bei jedem Oeffnen auf den Stand der Quelle gebracht, damit ein eingespielter Fehlerbehebungsstand nicht in
// einer alten Kopie stecken bleibt.
const istRezept = (name: string) => /\.ya?ml$/i.test(name);
function spiegeln(quelle: string, ziel: string) {
  const walk = (rel: string) => {
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(path.join(quelle, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (/^(node_modules|\.git|__pycache__)$/.test(e.name)) continue;
      const r = rel ? path.join(rel, e.name) : e.name;
      const q = path.join(quelle, r); const z = path.join(ziel, r);
      if (e.isDirectory()) { try { fs.mkdirSync(z, { recursive: true }); } catch { /* */ } walk(r); continue; }
      if (fs.existsSync(z) && istRezept(e.name)) continue;
      try { fs.mkdirSync(path.dirname(z), { recursive: true }); fs.copyFileSync(q, z); } catch { /* */ }
    }
  };
  walk('');
}

export function meta(pid: string): Meta | null { return liesJson(metaDatei(pid)); }

// Wo der lebende Rezeptsatz eines Projekts liegt. Der Prüfstand braucht den Ordner, um eine Variante daraus
// abzulegen; alles andere bleibt hier drin.
export function rezeptordnerVon(pid: string): string { return rezeptordner(pid); }

// Werkstatt eines Projekts anlegen und auffrischen (beim ersten Oeffnen und bei jedem Anzeigen).
export function oeffnen(pid: string, folder: string, vorlage: string): Meta {
  let m = meta(pid);
  if (!m) {
    const b = basis(folder, vorlage);
    try { fs.mkdirSync(rezeptordner(pid), { recursive: true }); } catch { /* */ }
    spiegeln(b, rezeptordner(pid));
    m = { projektId: pid, folder, vorlage, basis: b, angelegt: new Date().toISOString(), hueterRezepte: true };
    schreibJson(metaDatei(pid), m);
  } else {
    const b = basis(folder, m.vorlage || vorlage);
    if (fs.existsSync(rezeptordner(pid))) spiegeln(b, rezeptordner(pid));
    if (m.basis !== b || m.folder !== folder) { m = { ...m, basis: b, folder }; schreibJson(metaDatei(pid), m); }
  }
  return m;
}

const findeNachOrdner = (folder: string): Meta | null => {
  const z = path.resolve(folder).toLowerCase();
  let namen: string[] = [];
  try { namen = fs.readdirSync(DATEN); } catch { return null; }
  for (const n of namen) { const m = meta(n); if (m && path.resolve(String(m.folder || '')).toLowerCase() === z) return m; }
  return null;
};
export function projektZu(folder: string): string | null { return findeNachOrdner(folder)?.projektId || null; }

// Die wirksamen Ordner fuer einen Lauf. Gibt es fuer dieses Projekt keine Werkstatt, bleibt alles wie bisher.
export function rezeptordnerFuer(folder: string): string | null {
  const m = findeNachOrdner(folder); if (!m) return null;
  const d = path.join(rezeptordner(m.projektId), 'profile');
  return fs.existsSync(path.join(d, 'hauptrezept.yaml')) ? d : null;
}
export function agentenordnerFuer(folder: string): string | null {
  const m = findeNachOrdner(folder); if (!m) return null;
  const d = rezeptordner(m.projektId);
  return fs.existsSync(path.join(d, 'scripts', 'agentctl.py')) ? d : null;
}

// Alle Rezeptdateien der Werkstatt: Schluessel, Inhalt, Anzahl Fassungen. Nur YAML, nur lesbar.
export function dateien(pid: string): Datei[] {
  const wurzel = rezeptordner(pid); const out: Datei[] = [];
  const walk = (rel: string) => {
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(path.join(wurzel, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (/^(node_modules|\.git|__pycache__)$/.test(e.name)) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { walk(r); continue; }
      if (!/\.ya?ml$/i.test(e.name)) continue;
      const key = r.replace(/\.ya?ml$/i, ''); if (!sauberKey(key)) continue;
      const text = liesText(path.join(wurzel, r)); if (text == null) continue;
      out.push({ key, name: e.name, pfad: r, text, groesse: Buffer.byteLength(text, 'utf8'), fassungen: listeFassungen(pid, key).length });
    }
  };
  walk('');
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

export function lies(pid: string, key: string): string | null { return sauberKey(key) ? liesText(dateiVon(pid, key)) : null; }

export function listeFassungen(pid: string, key: string): Fassung[] {
  if (!sauberKey(key)) return [];
  const j = liesJson(fassungMeta(pid, key)); const l: any[] = Array.isArray(j?.liste) ? j.liste : [];
  return l.filter((f) => fs.existsSync(fassungVon(pid, key, Number(f.n)))).map((f) => ({
    n: Number(f.n), at: String(f.at || ''), grund: String(f.grund || ''), art: String(f.art || ''),
    vorher: f.vorher == null ? undefined : Number(f.vorher), nachher: f.nachher == null ? undefined : Number(f.nachher),
    versuche: f.versuche == null ? undefined : Number(f.versuche), urteil: f.urteil ? String(f.urteil) : undefined,
  }));
}
export function fassungstext(pid: string, key: string, n: number): string | null { return sauberKey(key) ? liesText(fassungVon(pid, key, n)) : null; }

// Zeilenbilanz zweier Staende. Kein vollstaendiger Vergleich, aber eine ehrliche Zahl fuer die Anzeige.
const zeilen = (t: string) => t.replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
export function delta(a: string, b: string): Delta {
  const A = zeilen(a), B = zeilen(b); const zaehler = new Map<string, number>();
  for (const z of A) zaehler.set(z, (zaehler.get(z) || 0) + 1);
  let gleich = 0; for (const z of B) { const c = zaehler.get(z) || 0; if (c > 0) { gleich++; zaehler.set(z, c - 1); } }
  return { plus: Math.max(0, B.length - gleich), minus: Math.max(0, A.length - gleich), gleich };
}

// Harte Grenzen fuer jede Aenderung, egal ob sie vom Hüter oder von Hand kommt: Struktur und Sicherheitsregeln
// duerfen nicht verschwinden. So ist ein "kleiner Wandel" auch technisch klein.
function pruefen(alt: string, neu: string): { ok: boolean; grund?: string } {
  if (!neu.trim()) return { ok: false, grund: 'Der Inhalt ist leer' };
  if (neu.length > 20000) return { ok: false, grund: 'Die Datei ist zu gross (hoechstens 20000 Zeichen)' };
  if (alt && neu.length > alt.length * 3) return { ok: false, grund: 'Der neue Stand ist mehr als dreimal so lang wie der alte' };
  const muss = (re: RegExp, was: string) => (re.test(alt) && !re.test(neu) ? was : '');
  const fehlt = muss(/^instructions:\s*[|>]/m, 'Der Block instructions fehlt')
    || muss(/^\s*goose_model:\s*\S/m, 'Die Zeile goose_model fehlt')
    || muss(/Commit, Merge und Push übernimmt die Anwendung, führe sie nicht aus\./, 'Die Regel zu Commit und Push fehlt');
  if (fehlt) return { ok: false, grund: fehlt };
  const kopf = (t: string) => new Set([...t.matchAll(/^([a-z_]+):/gm)].map((m) => m[1]));
  const A = kopf(alt), B = kopf(neu); const weg = [...A].filter((k) => !B.has(k));
  if (weg.length) return { ok: false, grund: 'Diese Abschnitte fehlen jetzt: ' + weg.join(', ') };
  return { ok: true };
}

// Dieselbe Prüfung für einen Vorschlag, der noch nicht geschrieben ist (Prüfstand, Hüter): so fällt eine unzulässige
// Variante schon vor dem Lauf weg, statt erst beim Schreiben zu scheitern.
export function pruefenText(alt: string, neu: string): { ok: boolean; grund?: string } { return pruefen(alt, neu); }

function ereignis(pid: string, e: Ereignis) {
  try { fs.mkdirSync(ordner(pid), { recursive: true }); fs.appendFileSync(verlaufDatei(pid), JSON.stringify(e) + '\n', 'utf8'); } catch { /* Protokoll verloren */ }
}
export function verlauf(pid: string, hoechstens = 60): Ereignis[] {
  let roh = ''; try { roh = fs.readFileSync(verlaufDatei(pid), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).map((l) => { try { return JSON.parse(l) as Ereignis; } catch { return null; } }).filter(Boolean) as Ereignis[];
}

// Eine neue Fassung schreiben. Die erste Aenderung sichert vorher den Ausgangsstand als Fassung 1, damit der Weg
// lueckenlos ist. Die Fassungen sind fortschreibend; auch ein Zurueck ist eine neue Fassung, keine geloeschte Zeile.
export function schreiben(pid: string, key: string, text: string, o: { grund: string; art?: string; ohnePruefung?: boolean }): { ok: boolean; grund?: string; von?: number; nach?: number; delta?: Delta } {
  if (!sauberKey(key)) return { ok: false, grund: 'Ungueltiger Dateiname' };
  const f = dateiVon(pid, key); const alt = liesText(f);
  if (alt == null) return { ok: false, grund: 'Diese Rezeptdatei gibt es in der Werkstatt nicht' };
  const neu = String(text ?? '').replace(/\r\n/g, '\n');
  if (neu === alt.replace(/\r\n/g, '\n')) return { ok: false, grund: 'Der Inhalt ist unveraendert' };
  if (!o.ohnePruefung) { const p = pruefen(alt, neu); if (!p.ok) return p; }
  const at = new Date().toISOString();
  const j = liesJson(fassungMeta(pid, key)) || { aktuell: 0, liste: [] };
  const liste: any[] = Array.isArray(j.liste) ? j.liste : [];
  let n = Math.max(0, Math.round(Number(j.aktuell) || 0));
  if (!n) {
    n = 1;
    fs.mkdirSync(path.dirname(fassungVon(pid, key, n)), { recursive: true });
    fs.writeFileSync(fassungVon(pid, key, n), alt, 'utf8');
    liste.push({ n, at, grund: 'Ausgangsstand vor der ersten Aenderung', art: 'ausgang' });
  }
  const nach = n + 1;
  fs.mkdirSync(path.dirname(fassungVon(pid, key, nach)), { recursive: true });
  fs.writeFileSync(fassungVon(pid, key, nach), neu, 'utf8');
  liste.push({ n: nach, at, grund: String(o.grund || '').slice(0, 400), art: o.art || 'aenderung' });
  schreibJson(fassungMeta(pid, key), { aktuell: nach, liste });
  try { fs.writeFileSync(f, neu, 'utf8'); } catch { return { ok: false, grund: 'Die Datei liess sich nicht schreiben' }; }
  const d = delta(alt, neu);
  ereignis(pid, { at, key, art: o.art === 'zurueck' ? 'zurueck' : 'aendern', von: n, nach, grund: String(o.grund || '').slice(0, 300), delta: d });
  return { ok: true, von: n, nach, delta: d };
}

export function zurueck(pid: string, key: string, n: number, grund = ''): { ok: boolean; grund?: string; von?: number; nach?: number; delta?: Delta } {
  const text = fassungstext(pid, key, n);
  if (text == null) return { ok: false, grund: 'Diese Fassung gibt es nicht' };
  return schreiben(pid, key, text, { grund: grund || ('Zurueck auf Fassung ' + n), art: 'zurueck', ohnePruefung: true });
}

// Die Wirkung einer Fassung nachtragen: die Erfolgsquote vor und nach der Aenderung und das Urteil. Der Hüter
// schreibt das hierher, sobald gemessen ist; bis dahin steht die Fassung offen.
export function beurteilen(pid: string, key: string, n: number, u: { vorher?: number; nachher?: number; versuche?: number; urteil: string }) {
  const f = fassungMeta(pid, key); const j = liesJson(f); if (!j || !Array.isArray(j.liste)) return;
  const e = j.liste.find((x: any) => Number(x.n) === n); if (!e) return;
  if (u.vorher != null) e.vorher = u.vorher; if (u.nachher != null) e.nachher = u.nachher;
  if (u.versuche != null) e.versuche = u.versuche; e.urteil = u.urteil;
  schreibJson(f, j);
}

// Schalter: darf der Hüter die Anweisungen der Rezepte selbst fortschreiben? Der Mensch kann ihn jederzeit umlegen.
export function hueterRezepte(pid: string): boolean { return meta(pid)?.hueterRezepte !== false; }
export function setHueterRezepte(pid: string, an: boolean) { const m = meta(pid); if (!m) return; schreibJson(metaDatei(pid), { ...m, hueterRezepte: !!an }); }

// ---------- Anweisungsblock (instructions) lesen und ersetzen ----------
// Die Rezepte sind YAML mit einem Blocktext hinter "instructions: |". Nur diesen Block darf der Hüter umschreiben;
// Struktur, Modell, Erweiterungen und Antwortform bleiben, wie sie sind.
export function anweisung(text: string): string | null {
  const m = /^instructions:[ \t]*[|>][-+]?[ \t]*\r?\n/m.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length; const B = text.replace(/\r\n/g, '\n');
  const zeilenA = B.split('\n'); let i = B.slice(0, start).split('\n').length - 1;
  let einzug = -1; const aus: string[] = [];
  for (; i < zeilenA.length; i++) {
    const z = zeilenA[i];
    if (z.trim() === '') { aus.push(''); continue; }
    const cur = (z.match(/^[ \t]*/) || [''])[0].length;
    if (einzug < 0) einzug = cur;
    if (cur < einzug) { if (aus.length && aus[aus.length - 1] === '') aus.pop(); break; }
    aus.push(z.slice(einzug));
  }
  while (aus.length && aus[aus.length - 1] === '') aus.pop();
  return aus.join('\n');
}

export function setzeAnweisung(text: string, inhalt: string): string {
  const B = text.replace(/\r\n/g, '\n');
  const m = /^instructions:[ \t]*[|>][-+]?[ \t]*\n/m.exec(B);
  if (!m) return text;
  const start = m.index + m[0].length;
  const zeilenA = B.split('\n'); let i = start === 0 ? 0 : B.slice(0, start).split('\n').length - 1;
  let einzug = -1;
  for (; i < zeilenA.length; i++) {
    const z = zeilenA[i];
    if (z.trim() === '') continue;
    const cur = (z.match(/^[ \t]*/) || [''])[0].length;
    if (einzug < 0) einzug = cur;
    if (cur < einzug) break;
  }
  const bis = i >= zeilenA.length ? B.length : B.split('\n').slice(0, i).join('\n').length + 1;
  const neu = inhalt.replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n').map((z) => (z ? '  ' + z : '')).join('\n') + '\n';
  return B.slice(0, start) + neu + B.slice(bis);
}
