// Werkstatt: der Rezeptsatz, mit dem alle Projekte laufen, als lebende Dateien ausserhalb eines Git-Repositorys.
// Rezepte gelten global; es gibt keine projektbezogenen Rezepte. Deshalb liegt der Satz genau einmal unter
// data/werkstatt (Rezepte, Fassungen, Verlauf) und wird von jedem Lauf gelesen, egal in welchem Projekt er läuft.
// Bisher lag er je Projekt unter data/werkstatt/<projektId>; ein alter Stand wird beim ersten Öffnen übernommen.
// Daten/ wird beim Einspielen nie angefasst und liegt nicht im Git. Jede Änderung wird als Fassung gesichert; der alte
// Stand bleibt nachlesbar und ist mit einem Griff zurück. Reine Dateiarbeit: Fehler dürfen keinen Lauf anhalten.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schutz from './schutzbegriffe.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STANDARD = path.join(ROOT, 'data', 'werkstatt');
const EINGEBAUT = path.join(ROOT, 'server', 'vorlagen');

// Der Ort ist überschreibbar, damit Prüfungen in einem eigenen Ordner arbeiten und den echten Stand nicht anfassen.
export function daten(): string { return process.env.GOOSE_WERKSTATT_DATEN?.trim() || STANDARD; }

export type Datei = { key: string; name: string; pfad: string; text: string; groesse: number; fassungen: number };
export type Fassung = { n: number; at: string; grund: string; art: string; vorher?: number; nachher?: number; versuche?: number; urteil?: string };
export type Delta = { plus: number; minus: number; gleich: number };
export type Ereignis = { at: string; key: string; art: string; von?: number; nach?: number; grund?: string; delta?: Delta };
export type Meta = { vorlage: string; basis: string; angelegt: string; hueterRezepte: boolean; herkunft?: string };

const rezeptordner = () => path.join(daten(), 'rezepte');
const fassungordner = () => path.join(daten(), 'fassungen');
const metaDatei = () => path.join(daten(), 'meta.json');
const verlaufDatei = () => path.join(daten(), 'verlauf.jsonl');

const sauberKey = (key: string) => /^[A-Za-z0-9_][A-Za-z0-9_.\-\/]{0,160}$/.test(key) && !key.includes('..') && !key.includes('//');
const dateiVon = (key: string) => path.join(rezeptordner(), key + '.yaml');
const fassungVon = (key: string, n: number) => path.join(fassungordner(), key, 'v' + n + '.yaml');
const fassungMeta = (key: string) => path.join(fassungordner(), key, 'meta.json');

function liesJson(f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function schreibJson(f: string, o: any) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n', 'utf8'); } catch { /* Einstellung bleibt */ } }
function liesText(f: string): string | null { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } }

// Früher lag die Werkstatt je Projekt unter data/werkstatt/<projektId>/rezepte. Beim ersten Öffnen zieht der zuletzt
// benutzte Stand an den gemeinsamen Platz; die alten Ordner wandern nach _alt und bleiben nachlesbar.
function umziehen() {
  const w = daten();
  if (fs.existsSync(path.join(w, 'rezepte'))) return;
  let namen: string[] = []; try { namen = fs.readdirSync(w); } catch { return; }
  const alt = namen.filter((n) => !n.startsWith('_') && fs.existsSync(path.join(w, n, 'rezepte', 'profile', 'hauptrezept.yaml')))
    .map((n) => ({ n, at: String(liesJson(path.join(w, n, 'meta.json'))?.angelegt || '') }))
    .sort((a, b) => b.at.localeCompare(a.at));
  if (!alt.length) return;
  const q = path.join(w, alt[0].n);
  try {
    fs.cpSync(path.join(q, 'rezepte'), path.join(w, 'rezepte'), { recursive: true });
    if (fs.existsSync(path.join(q, 'fassungen'))) fs.cpSync(path.join(q, 'fassungen'), path.join(w, 'fassungen'), { recursive: true });
    if (fs.existsSync(path.join(q, 'verlauf.jsonl'))) fs.copyFileSync(path.join(q, 'verlauf.jsonl'), path.join(w, 'verlauf.jsonl'));
    const m = liesJson(path.join(q, 'meta.json')) || {};
    schreibJson(metaDatei(), { vorlage: String(m.vorlage || ''), basis: String(m.basis || ''), angelegt: String(m.angelegt || new Date().toISOString()), hueterRezepte: m.hueterRezepte !== false, herkunft: 'übernommen aus dem Projektordner ' + alt[0].n });
  } catch { return; }
  for (const x of alt) { try { fs.mkdirSync(path.join(w, '_alt'), { recursive: true }); fs.renameSync(path.join(w, x.n), path.join(w, '_alt', x.n)); } catch { /* bleibt liegen */ } }
}

// Woher der Rezeptsatz beim ersten Anlegen kommt: die zentrale Vorlage, sonst die in der App eingebauten Fassungen.
// Der Wurzelordner ist so gewählt, dass die Schlüssel (profile/quick_fix, orchestrator) in allen Quellen gleich heissen.
export function basis(vorlage: string): string {
  for (const d of [vorlage, EINGEBAUT]) {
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

export function meta(): Meta | null { return liesJson(metaDatei()); }

// Ist die Werkstatt angelegt? Nur dann lesen die Läufe aus ihr.
export function angelegt(): boolean { return !!meta() && fs.existsSync(path.join(rezeptordner(), 'profile', 'hauptrezept.yaml')); }

// Wo der lebende Rezeptsatz liegt. Der Prüfstand braucht den Ordner, um eine Variante daraus abzulegen.
export function rezeptordnerVon(): string { return rezeptordner(); }

// Werkstatt anlegen und auffrischen (beim ersten Oeffnen und bei jedem Anzeigen).
export function oeffnen(vorlage: string): Meta {
  umziehen();
  let m = meta();
  const b = basis(m?.vorlage || vorlage);
  if (!m) {
    try { fs.mkdirSync(rezeptordner(), { recursive: true }); } catch { /* */ }
    spiegeln(b, rezeptordner());
    m = { vorlage, basis: b, angelegt: new Date().toISOString(), hueterRezepte: true };
    schreibJson(metaDatei(), m);
  } else {
    if (fs.existsSync(rezeptordner())) spiegeln(b, rezeptordner());
    if (m.basis !== b || m.vorlage !== vorlage) { m = { ...m, basis: b, vorlage }; schreibJson(metaDatei(), m); }
  }
  return m;
}

// Die wirksamen Ordner fuer einen Lauf. Gibt es keine Werkstatt, bleibt alles wie bisher.
export function rezeptordnerFuer(): string | null {
  const d = path.join(rezeptordner(), 'profile');
  return fs.existsSync(path.join(d, 'hauptrezept.yaml')) ? d : null;
}
export function agentenordnerFuer(): string | null {
  const d = rezeptordner();
  return fs.existsSync(path.join(d, 'scripts', 'agentctl.py')) ? d : null;
}

// Alle Rezeptdateien der Werkstatt: Schluessel, Inhalt, Anzahl Fassungen. Nur YAML, nur lesbar.
export function dateien(): Datei[] {
  const wurzel = rezeptordner(); const out: Datei[] = [];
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
      out.push({ key, name: e.name, pfad: r, text, groesse: Buffer.byteLength(text, 'utf8'), fassungen: listeFassungen(key).length });
    }
  };
  walk('');
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

export function lies(key: string): string | null { return sauberKey(key) ? liesText(dateiVon(key)) : null; }

export function listeFassungen(key: string): Fassung[] {
  if (!sauberKey(key)) return [];
  const j = liesJson(fassungMeta(key)); const l: any[] = Array.isArray(j?.liste) ? j.liste : [];
  return l.filter((f) => fs.existsSync(fassungVon(key, Number(f.n)))).map((f) => ({
    n: Number(f.n), at: String(f.at || ''), grund: String(f.grund || ''), art: String(f.art || ''),
    vorher: f.vorher == null ? undefined : Number(f.vorher), nachher: f.nachher == null ? undefined : Number(f.nachher),
    versuche: f.versuche == null ? undefined : Number(f.versuche), urteil: f.urteil ? String(f.urteil) : undefined,
  }));
}
export function fassungstext(key: string, n: number): string | null { return sauberKey(key) ? liesText(fassungVon(key, n)) : null; }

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
  // Platzhalter wie {{ auftrag }} und {{ revision_hinweis }} gehoeren zu den Parametern des Rezepts. Fehlt einer,
  // deklariert das Rezept einen Parameter, den es nicht mehr benutzt, und goose startet es gar nicht erst
  // («Unnecessary parameter definitions»). Genau daran sind drei Entwuerfe des Hueters gescheitert, ohne dass der
  // Grund sichtbar war: der Planer bekam nie eine Chance, es kam nur «kein auswertbares Ergebnis» zurueck.
  const platz = (t: string) => new Set([...t.matchAll(/\{\{\s*([\w.\-]+)\s*\}\}/g)].map((m) => m[1]));
  const PA = platz(alt), PB = platz(neu);
  const ohne = [...PA].filter((k) => !PB.has(k));
  if (ohne.length) return { ok: false, grund: 'Diese Platzhalter fehlen jetzt: ' + ohne.map((k) => '{{ ' + k + ' }}').join(', ') + ' – ein Rezept mit unbenutzten Parametern startet goose nicht' };
  // Zuletzt die inhaltlichen Sicherheitsregeln. Der Wortlaut darf sich aendern, der Gedanke nicht: sonst streicht
  // eine «Verbesserung» den Selbsttest oder das Commit-Verbot, weil die Messaufgabe es nicht bestraft.
  const verloren = schutz.fehlende(alt, neu);
  if (verloren.length) return { ok: false, grund: schutz.grund(verloren) };
  return { ok: true };
}

// Dieselbe Prüfung für einen Vorschlag, der noch nicht geschrieben ist (Prüfstand, Hüter): so fällt eine unzulässige
// Variante schon vor dem Lauf weg, statt erst beim Schreiben zu scheitern.
export function pruefenText(alt: string, neu: string): { ok: boolean; grund?: string } { return pruefen(alt, neu); }

function ereignis(e: Ereignis) {
  try { fs.mkdirSync(daten(), { recursive: true }); fs.appendFileSync(verlaufDatei(), JSON.stringify(e) + '\n', 'utf8'); } catch { /* Protokoll verloren */ }
}
export function verlauf(hoechstens = 60): Ereignis[] {
  let roh = ''; try { roh = fs.readFileSync(verlaufDatei(), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).map((l) => { try { return JSON.parse(l) as Ereignis; } catch { return null; } }).filter(Boolean) as Ereignis[];
}

// Eine neue Fassung schreiben. Die erste Aenderung sichert vorher den Ausgangsstand als Fassung 1, damit der Weg
// lueckenlos ist. Die Fassungen sind fortschreibend; auch ein Zurueck ist eine neue Fassung, keine geloeschte Zeile.
export function schreiben(key: string, text: string, o: { grund: string; art?: string; ohnePruefung?: boolean }): { ok: boolean; grund?: string; von?: number; nach?: number; delta?: Delta } {
  if (!sauberKey(key)) return { ok: false, grund: 'Ungueltiger Dateiname' };
  const f = dateiVon(key); const alt = liesText(f);
  if (alt == null) return { ok: false, grund: 'Diese Rezeptdatei gibt es in der Werkstatt nicht' };
  const neu = String(text ?? '').replace(/\r\n/g, '\n');
  if (neu === alt.replace(/\r\n/g, '\n')) return { ok: false, grund: 'Der Inhalt ist unveraendert' };
  if (!o.ohnePruefung) { const p = pruefen(alt, neu); if (!p.ok) return p; }
  const at = new Date().toISOString();
  const j = liesJson(fassungMeta(key)) || { aktuell: 0, liste: [] };
  const liste: any[] = Array.isArray(j.liste) ? j.liste : [];
  let n = Math.max(0, Math.round(Number(j.aktuell) || 0));
  if (!n) {
    n = 1;
    fs.mkdirSync(path.dirname(fassungVon(key, n)), { recursive: true });
    fs.writeFileSync(fassungVon(key, n), alt, 'utf8');
    liste.push({ n, at, grund: 'Ausgangsstand vor der ersten Aenderung', art: 'ausgang' });
  }
  const nach = n + 1;
  fs.mkdirSync(path.dirname(fassungVon(key, nach)), { recursive: true });
  fs.writeFileSync(fassungVon(key, nach), neu, 'utf8');
  liste.push({ n: nach, at, grund: String(o.grund || '').slice(0, 400), art: o.art || 'aenderung' });
  schreibJson(fassungMeta(key), { aktuell: nach, liste });
  try { fs.writeFileSync(f, neu, 'utf8'); } catch { return { ok: false, grund: 'Die Datei liess sich nicht schreiben' }; }
  const d = delta(alt, neu);
  ereignis({ at, key, art: o.art === 'zurueck' ? 'zurueck' : 'aendern', von: n, nach, grund: String(o.grund || '').slice(0, 300), delta: d });
  return { ok: true, von: n, nach, delta: d };
}

export function zurueck(key: string, n: number, grund = ''): { ok: boolean; grund?: string; von?: number; nach?: number; delta?: Delta } {
  const text = fassungstext(key, n);
  if (text == null) return { ok: false, grund: 'Diese Fassung gibt es nicht' };
  return schreiben(key, text, { grund: grund || ('Zurueck auf Fassung ' + n), art: 'zurueck', ohnePruefung: true });
}

// Die Wirkung einer Fassung nachtragen: die Erfolgsquote vor und nach der Aenderung und das Urteil. Der Hüter
// schreibt das hierher, sobald gemessen ist; bis dahin steht die Fassung offen.
export function beurteilen(key: string, n: number, u: { vorher?: number; nachher?: number; versuche?: number; urteil: string }) {
  const f = fassungMeta(key); const j = liesJson(f); if (!j || !Array.isArray(j.liste)) return;
  const e = j.liste.find((x: any) => Number(x.n) === n); if (!e) return;
  if (u.vorher != null) e.vorher = u.vorher; if (u.nachher != null) e.nachher = u.nachher;
  if (u.versuche != null) e.versuche = u.versuche; e.urteil = u.urteil;
  schreibJson(f, j);
}

// Schalter: darf der Hüter die Anweisungen der Rezepte selbst fortschreiben? Der Mensch kann ihn jederzeit umlegen.
export function hueterRezepte(): boolean { return meta()?.hueterRezepte !== false; }
export function setHueterRezepte(an: boolean) { const m = meta(); if (!m) return; schreibJson(metaDatei(), { ...m, hueterRezepte: !!an }); }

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
