// Größenwächter für alle Projekte. Kleine Dateien sparen Token: Ein Agent liest eine Datei meist ganz, bevor er sie ändert.
// Regel: ab HINWEIS Zeilen erscheint ein Hinweis im Prüferbericht, über SPERRE Zeilen fällt der Lauf in der Maschinenprüfung durch.
// Dateien, die beim ersten Blick schon über der Sperre liegen, kommen als Altlast in plan/groesse-grenzen.json (Ratsche):
// Sie dürfen nicht wachsen; schrumpfen sie, sinkt ihre Grenze mit. Kürzen geschieht nie automatisch, sondern als Vorhaben,
// das Chris im Dashboard bestätigt. Einstellbar je Projekt in plan/pruefung.json: "groesse": {"hinweis":300,"sperre":600} oder {"aus":true}.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const HINWEIS = 300;
export const SPERRE = 600;
// Nur echter Quellcode zählt; erzeugte Ordner, Minifiziertes und Typdeklarationen nicht
export const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|kt|kts|java|py|cs|go|rs|swift|dart|php|rb|c|cc|cpp|h|hpp)$/i;
const AUSLASSEN = /(^|\/)(node_modules|dist|build|out|target|coverage|vendor|generated|\.gradle|\.idea|\.next|\.nuxt|\.wt|\.runtime|\.rueckfall|\.git|data)(\/|$)|\.min\.|\.d\.ts$|\.generated\./i;
const MAX_DATEIEN = 5000;

export type Konfig = { aus: boolean; hinweis: number; sperre: number };
export type Verstoss = { datei: string; zeilen: number; erlaubt: number; altlast: boolean };
export type Befund = { verstoesse: Verstoss[]; hinweise: { datei: string; zeilen: number }[] };
export type Status = Konfig & { dateien: { datei: string; zeilen: number; grenze: number; altlast: boolean }[]; ueberHinweis: number; ueberSperre: number; altlasten: number };

const lies = (f: string) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const listeDatei = (repo: string) => path.join(repo, 'plan', 'groesse-grenzen.json');

export function konfig(repo: string): Konfig {
  const j = lies(path.join(repo, 'plan', 'pruefung.json')); const g = j?.groesse;
  const zahl = (x: unknown, d: number, lo: number, hi: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : d; };
  const hinweis = zahl(g?.hinweis, HINWEIS, 50, 5000);
  return { aus: j?.aus === true || g === false || g?.aus === true, hinweis, sperre: zahl(g?.sperre, Math.max(SPERRE, hinweis), hinweis, 20000) };
}

export function zeilen(text: string): number { return text === '' ? 0 : text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0); }

function git(dir: string, args: string[]): string | null {
  try { return execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}

// Code-Dateien eines Ordners (relativ, mit Schrägstrich). Mit Git zählt, was Git kennt oder kennen würde (.gitignore gilt).
export function dateien(dir: string): string[] {
  const g = git(dir, ['ls-files', '-co', '--exclude-standard', '-z']);
  let alle: string[] = [];
  if (g !== null) alle = g.split('\0').filter(Boolean);
  else {
    const geh = (rel: string, tiefe: number) => {
      if (tiefe > 12 || alle.length > MAX_DATEIEN) return;
      let es: fs.Dirent[] = []; try { es = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return; }
      for (const e of es) { const r = rel ? rel + '/' + e.name : e.name; if (AUSLASSEN.test(r)) continue; if (e.isDirectory()) geh(r, tiefe + 1); else alle.push(r); }
    };
    geh('', 0);
  }
  return alle.map((f) => f.replace(/\\/g, '/')).filter((f) => CODE.test(f) && !AUSLASSEN.test(f)).slice(0, MAX_DATEIEN);
}

export function laengen(dir: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of dateien(dir)) { try { const a = path.join(dir, f); if (fs.statSync(a).size <= 2 * 1024 * 1024) out[f] = zeilen(fs.readFileSync(a, 'utf8')); } catch { /* gelöscht oder unlesbar */ } }
  return out;
}

// Altlastenliste lesen; fehlt sie, wird der heutige Stand des Projektordners als Ausgangspunkt festgehalten
export function altlasten(repo: string, cfg = konfig(repo), l?: Record<string, number>): Record<string, number> {
  const j = lies(listeDatei(repo));
  if (j && j.altlasten && typeof j.altlasten === 'object') return Object.fromEntries(Object.entries(j.altlasten).map(([k, v]) => [k, Number(v) || 0]));
  const frueher = lies(path.join(repo, 'tools', 'groesse-grenzen.json'))?.altlasten || {}; // frühere Liste der Weboberfläche
  const alt: Record<string, number> = {};
  for (const [d, n] of Object.entries(l || laengen(repo))) if (n > cfg.sperre) alt[d] = Math.min(n, Number(frueher[d]) || n);
  schreiben(repo, alt);
  return alt;
}
function schreiben(repo: string, alt: Record<string, number>) {
  try {
    fs.mkdirSync(path.join(repo, 'plan'), { recursive: true });
    const sortiert = Object.fromEntries(Object.entries(alt).sort((a, b) => b[1] - a[1]));
    fs.writeFileSync(listeDatei(repo), JSON.stringify({ hinweis: 'Altlasten über der Sperre. Die Zahl ist eine Obergrenze: Sie wird nie angehoben, nur gesenkt, wenn die Datei schrumpft (macht Goose selbst).', altlasten: sortiert }, null, 2) + '\n', 'utf8');
  } catch { /* ohne Liste prüft der Wächter trotzdem, nur ohne Gedächtnis */ }
}

// Ratsche nach unten: geschrumpfte oder gelöschte Altlasten im Projektordner festschreiben. Liefert die gesenkten Einträge.
export function nachziehen(repo: string, alt: Record<string, number>, l: Record<string, number>, cfg = konfig(repo)): string[] {
  const neu = { ...alt }; const gesenkt: string[] = [];
  for (const [d, grenze] of Object.entries(alt)) {
    const n = l[d];
    if (n === undefined || n <= cfg.sperre) { delete neu[d]; gesenkt.push(d); } else if (n < grenze) { neu[d] = n; gesenkt.push(d); }
  }
  if (gesenkt.length) schreiben(repo, neu);
  return gesenkt;
}

// Reine Bewertung (testbar). geaendert: nur diese Dateien zählen; ohne Angabe alle.
export function bewerten(l: Record<string, number>, alt: Record<string, number>, cfg: Konfig, geaendert?: Set<string>): Befund {
  const verstoesse: Verstoss[] = []; const hinweise: { datei: string; zeilen: number }[] = [];
  for (const [datei, n] of Object.entries(l)) {
    if (geaendert && !geaendert.has(datei)) continue;
    const erlaubt = Math.max(cfg.sperre, alt[datei] || 0);
    if (n > erlaubt) verstoesse.push({ datei, zeilen: n, erlaubt, altlast: datei in alt });
    else if (n > cfg.hinweis) hinweise.push({ datei, zeilen: n });
  }
  return { verstoesse: verstoesse.sort((a, b) => b.zeilen - a.zeilen), hinweise: hinweise.sort((a, b) => b.zeilen - a.zeilen) };
}

function geaendertSeit(dir: string, basis: string): Set<string> | undefined {
  if (!basis) return undefined;
  const a = git(dir, ['diff', '--name-only', '--diff-filter=AMR', basis]); const b = git(dir, ['ls-files', '--others', '--exclude-standard']);
  if (a === null) return undefined;
  return new Set((a + '\n' + (b || '')).split(/\r?\n/).map((x) => x.trim().replace(/\\/g, '/')).filter(Boolean));
}

// Für die Prüfung eines Laufs: repo ist der Projektordner (Liste), dir das Arbeitsverzeichnis der Umsetzung.
export function pruefen(repo: string, dir: string, basis: string): { ok: boolean; text: string; hinweis: string } {
  const cfg = konfig(repo);
  if (cfg.aus) return { ok: true, text: '', hinweis: '' };
  const alt = altlasten(repo, cfg);
  const b = bewerten(laengen(dir), alt, cfg, geaendertSeit(dir, basis));
  const hinweis = b.hinweise.length ? 'Größenhinweis: ' + b.hinweise.slice(0, 5).map((h) => h.datei + ' hat ' + h.zeilen + ' Zeilen').join(', ') + (b.hinweise.length > 5 ? ' und weitere' : '') + ' (über ' + cfg.hinweis + '). Neue Funktionen dort künftig in eine eigene Datei legen.' : '';
  if (!b.verstoesse.length) return { ok: true, text: '', hinweis };
  const text = 'Größenwächter: ' + b.verstoesse.length + (b.verstoesse.length === 1 ? ' Datei ist' : ' Dateien sind') + ' zu groß: ' + b.verstoesse.map((v) => v.datei + ' ' + v.zeilen + ' Zeilen, erlaubt ' + v.erlaubt + (v.altlast ? ' (große Altdatei, darf nicht wachsen)' : '')).join('; ') + '. Lege den neuen Code in eine eigene kleine Datei (unter ' + cfg.hinweis + ' Zeilen) und importiere ihn dort. Die Grenze wird nicht angehoben.';
  return { ok: false, text, hinweis };
}

// Regel für den Auftrag des Umsetzers, damit er nicht erst an der Prüfung scheitert
export function umsetzerHinweis(repo: string): string {
  const cfg = konfig(repo); if (cfg.aus) return '';
  return ' Größenregel: Keine Code-Datei darf über ' + cfg.sperre + ' Zeilen wachsen, sonst fällt der Lauf durch; große Altdateien aus plan/groesse-grenzen.json dürfen überhaupt nicht wachsen. Ab ' + cfg.hinweis + ' Zeilen lege neue Funktionen in eine eigene kleine Datei und importiere sie dort, statt sie anzuhängen.';
}

// Übersicht für das Dashboard (kurz zwischengespeichert, weil die Oberfläche regelmäßig fragt)
const cache = new Map<string, { at: number; s: Status }>();
export function status(repo: string, frisch = false): Status {
  const c = cache.get(repo); if (!frisch && c && Date.now() - c.at < 60_000) return c.s;
  const cfg = konfig(repo); const l = laengen(repo);
  let alt = altlasten(repo, cfg, l);
  if (nachziehen(repo, alt, l, cfg).length) alt = altlasten(repo, cfg, l);
  const gross = Object.entries(l).filter(([, n]) => n > cfg.hinweis).sort((a, b) => b[1] - a[1]);
  const s: Status = { ...cfg, dateien: gross.slice(0, 12).map(([datei, zeilen]) => ({ datei, zeilen, grenze: Math.max(cfg.sperre, alt[datei] || 0), altlast: datei in alt })), ueberHinweis: gross.length, ueberSperre: gross.filter(([, n]) => n > cfg.sperre).length, altlasten: Object.keys(alt).length };
  cache.set(repo, { at: Date.now(), s });
  return s;
}

// Text für das Vorhaben «Datei kürzen», das Chris im Dashboard bestätigt
export function kuerzenVorhaben(datei: string, n: number, cfg: Konfig): { titel: string; beschreibung: string } {
  const ziel = n > cfg.sperre * 2 ? 'mindestens um ein Drittel kürzer, auf Dauer unter ' + cfg.sperre + ' Zeilen' : 'unter ' + (n > cfg.sperre ? cfg.sperre : cfg.hinweis) + ' Zeilen';
  return {
    titel: 'Datei ' + path.basename(datei) + ' verhaltensgleich kürzen',
    beschreibung: '## Ziel\n\nDie Datei `' + datei + '` (heute ' + n + ' Zeilen) wird in kleinere Dateien nach Themen aufgeteilt. Danach ist sie ' + ziel + '.\n\n'
      + '## Warum\n\nJeder Agent liest eine Datei meist ganz, bevor er sie ändert. Große Dateien kosten bei jeder Änderung viele Token und führen öfter zu Fehlversuchen.\n\n'
      + '## Hinweise zur Umsetzung\n\nNur verschieben, nichts umbauen: zusammengehörige Funktionen in eigene Dateien legen und dort importieren. Keine neuen Funktionen, keine Umbenennungen von außen genutzter Namen. Die Grenze in plan/groesse-grenzen.json senkt Goose danach selbst.\n\n'
      + '## Abnahmekriterien\n\n- K1 `' + datei + '` ist ' + ziel + '.\n- K2 Keine neu entstandene Datei hat mehr als ' + cfg.hinweis + ' Zeilen.\n- K3 Typprüfung, Build und vorhandene Tests laufen ohne Fehler.\n- K4 Das Verhalten ist unverändert: Code wurde nur verschoben, keine Funktion entfernt.\n',
  };
}
