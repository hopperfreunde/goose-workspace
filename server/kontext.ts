// Vorab ermittelter Kontext für Planer, Umsetzer und Direktlauf. Jeder Werkzeugaufruf eines Agenten sendet den ganzen bisherigen Kontext
// erneut; das Programm sucht deshalb Fundstellen selbst heraus (ohne Modellaufruf) und gibt sie als Vorspann mit.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as groesse from './groesse.ts';
import * as erfahrung from './erfahrung.ts';
import * as hueter from './hueter.ts';

const EXT = '(?:tsx?|mjs|js|css|json|ya?ml|md|html)';
const AUS = [':(exclude)plan', ':(exclude)package-lock.json', ':(exclude)*.lock', ':(exclude)web/dist', ':(exclude)node_modules'];

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile('git', ['-c', 'core.quotepath=off', ...args], { cwd, maxBuffer: 8 * 1024 * 1024, timeout: 20000, windowsHide: true }, (_e, out) => resolve(String(out || '')));
  });
}

const KODE = /\.(tsx?|mjs|cjs|jsx?|py|go|rs|java|kt|kts|c|h|cc|cpp|hpp|cs|rb|php|sh|bash|lua|swift|dart|sql|css|scss|sass|less|html?|vue|svelte|json|jsonc|ya?ml|toml|ini|cfg|conf|md|txt)$/i;
const RAUSCH = /(^|\/)(node_modules|vendor|_vendor|dist|build|out|target|coverage|\.venv|venv|__pycache__|\.next|\.cache|\.git|assets|sounds|images|img|icons?|fonts)(\/|$)/i;

// Auswahl der versionierten Dateien für den Code-Kontext: das ganze Repository, nicht nur server, web/src und tools.
// Klang-, Bild- und Paketordner bleiben draußen. Zuerst bekommt jedes oberste Verzeichnis einen Anteil, damit ein großer
// Ordner die Übersicht nicht allein füllt; ist danach noch Platz, wird mit den restlichen Dateien aufgefüllt.
export async function dateiAuswahl(repo: string, max: number): Promise<string[]> {
  const roh = (await git(repo, ['ls-files', '-z', '--', '.', ...AUS])).split('\0').map((s) => s.trim()).filter(Boolean);
  const dateien = roh.filter((f) => KODE.test(f) && !RAUSCH.test(f));
  const jeOrdner = Math.max(4, Math.ceil(max / 6));
  const zaehler = new Map<string, number>(); const aus: string[] = [];
  for (const f of dateien) {
    const oben = f.includes('/') ? f.slice(0, f.indexOf('/')) : '.';
    const n = zaehler.get(oben) || 0; if (n >= jeOrdner) continue;
    zaehler.set(oben, n + 1); aus.push(f);
  }
  if (aus.length < max) { const drin = new Set(aus); for (const f of dateien) { if (aus.length >= max) break; if (!drin.has(f)) aus.push(f); } }
  return aus.slice(0, max);
}

// Begriffe aus einem Text, nach denen sich im Code suchen lässt: Dateinamen, Angeführtes, Punktnamen und CamelCase Bezeichner
export function begriffe(text: string): { woerter: string[]; dateien: string[] } {
  const w = new Set<string>(); const f = new Set<string>();
  const istDatei = new RegExp('\\.' + EXT + '$');
  for (const m of text.matchAll(new RegExp('[\\w./\\\\-]+\\.' + EXT + '\\b', 'g'))) f.add(m[0].replace(/\\/g, '/'));
  for (const m of text.matchAll(/`([^`\n]{3,60})`|«([^»\n]{3,60})»|„([^“\n]{3,60})“|"([^"\n]{3,60})"/g)) {
    const s = (m[1] || m[2] || m[3] || m[4] || '').trim();
    if (s && !/\s{2,}/.test(s) && !istDatei.test(s)) w.add(s);
  }
  for (const m of text.matchAll(/\b[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+\b/g)) if (!istDatei.test(m[0])) w.add(m[0]);
  for (const m of text.matchAll(/\b[a-z]+[A-Z][A-Za-z0-9]*\b|\b[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+\b/g)) w.add(m[0]);
  return { woerter: [...w].filter((x) => x.length >= 4).slice(0, 10), dateien: [...f].slice(0, 6) };
}

// Ausgabe von git grep -n -C in lesbare Blöcke je Datei umformen
function formatTreffer(out: string, maxLines: number): string {
  const res: string[] = []; let cur = ''; let n = 0;
  for (const raw of out.split('\n')) {
    if (n >= maxLines) { res.push('(weitere Treffer gekürzt)'); break; }
    const line = raw.replace(/\r$/, '');
    if (line === '--') { res.push('  ...'); continue; }
    const m = /^(.+?)([:-])(\d+)\2(.*)$/.exec(line); if (!m) continue;
    if (m[1] !== cur) { cur = m[1]; res.push('== ' + cur + ' =='); }
    res.push('  ' + m[3] + '| ' + m[4].slice(0, 220)); n++;
  }
  return res.join('\n');
}

async function gliederung(cwd: string, datei: string, max = 45): Promise<string> {
  const out = await git(cwd, ['grep', '-n', '-E', '^(export )?(default )?(async )?(function|class|const|let|type|interface) ', '--', datei]);
  const ls = out.split('\n').filter(Boolean).slice(0, max).map((l) => { const m = /^.+?:(\d+):(.*)$/.exec(l.replace(/\r$/, '')); return m ? '  ' + m[1] + '| ' + m[2].slice(0, 140) : ''; }).filter(Boolean);
  return ls.length ? '== ' + datei + ' (Gliederung) ==\n' + ls.join('\n') : '';
}

// Begriffe, die fast überall vorkommen, liefern nur Rauschen; behalten werden Begriffe mit wenigen Treffern
async function treffsicher(cwd: string, woerter: string[], pfade: string[], maxTreffer: number): Promise<string[]> {
  const zahlen = await Promise.all(woerter.map(async (w) => {
    const out = await git(cwd, ['grep', '-c', '-F', '-e', w, '--', ...(pfade.length ? pfade : ['.']), ...(pfade.length ? [] : AUS)]);
    return out.split('\n').reduce((n, l) => n + (Number(l.split(':').pop()) || 0), 0);
  }));
  return woerter.filter((_w, i) => zahlen[i] > 0 && zahlen[i] <= maxTreffer);
}

async function treffer(cwd: string, alle: string[], pfade: string[], kontextZeilen: number, maxLines: number, maxTreffer = 12): Promise<string> {
  const woerter = await treffsicher(cwd, alle, pfade, maxTreffer);
  if (!woerter.length) return '';
  const args = ['grep', '-n', '-F', '-C', String(kontextZeilen)]; for (const w of woerter) args.push('-e', w);
  args.push('--', ...(pfade.length ? pfade : ['.']), ...(pfade.length ? [] : AUS));
  const body = formatTreffer(await git(cwd, args), maxLines);
  return body ? '[Begriffe: ' + woerter.join(', ') + ']\n' + body : '';
}

const kopf = (s: string) => s.replace(/\{\{/g, '{ {').replace(/\}\}/g, '} }');

// Erinnerung an frühere Fehler (plan/erfahrung.*). Sie steht vor allem anderen, damit sie nicht überlesen wird.
// Die Länge stellt der Hüter ein (Regler «erfahrung.zeichen»).
function erinnerung(repo: string): string {
  try { return erfahrung.lesen(repo, hueter.wert('erfahrung.zeichen')); } catch { return ''; }
}
// Die Kontextgröße je Rolle kommt vom Hüter, damit sie ohne Codeänderung nachjustiert werden kann.
const grenze = (repo: string, schluessel: string, standard: number) => { try { return hueter.wert(schluessel) || standard; } catch { return standard; } };

// Steckbrief zur Datenhaltung aus der Wegweiserdatei (AGENTS.md oder README.md). Er verhindert, dass Planer und
// Umsetzer Speicherorte erfinden: die Kriterien sollen die Ablage treffen, die es wirklich gibt.
export function steckbrief(repo: string, max = 1800): string {
  for (const name of ['AGENTS.md', 'README.md']) {
    let t = '';
    try { t = fs.readFileSync(path.join(repo, name), 'utf8'); } catch { continue; }
    const ls = t.replace(/\r\n/g, '\n').split('\n');
    const start = ls.findIndex((l) => /^#{1,4}\s/.test(l) && /datenhaltung|datenspeicher/i.test(l));
    if (start < 0) continue;
    const stufe = (ls[start].match(/^#+/) || ['#'])[0].length;
    const out: string[] = [ls[start]];
    for (let i = start + 1; i < ls.length; i++) {
      const m = /^(#{1,4})\s/.exec(ls[i]);
      if (m && m[1].length <= stufe) break;
      out.push(ls[i]);
    }
    const body = out.join('\n').trim();
    if (body) return body.slice(0, max) + (body.length > max ? '\n(gekuerzt)' : '');
  }
  return '';
}

// Größenregeln für den Planer: Grenzen und die heute schon großen Dateien. Der Planer verteilt die Arbeit dann von
// Anfang an auf kleine Dateien, statt dass der Größenwächter nachträglich nachbessern muss.
function groessenRegeln(repo: string): string {
  const cfg = groesse.konfig(repo); if (cfg.aus) return '';
  const l = groesse.laengen(repo);
  const gross = Object.entries(l).filter(([, n]) => n > cfg.hinweis).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const zeilen = [
    '--- Größenregeln (gelten für jedes Paket) ---',
    'Keine Code-Datei darf über ' + cfg.sperre + ' Zeilen haben. Ab ' + cfg.hinweis + ' Zeilen gehört neuer Code in eine eigene kleine Datei, die importiert wird. Eine Datei, die schon über der Grenze liegt, darf nicht weiter wachsen.',
    'Plane die Arbeit deshalb von Anfang an auf kleine Dateien: Nimm in "dateien" auch jede neue Datei auf, die das Paket anlegt, und plane keine Änderung, die eine große Datei noch größer macht. Wenn eine große Datei ohnehin angefasst wird, kann ein Teil ihres Inhalts in eine eigene Datei wandern; das ist ein eigener Schritt im Paket.',
  ];
  if (gross.length) zeilen.push('Heute schon über ' + cfg.hinweis + ' Zeilen: ' + gross.map(([d, n]) => d + ' (' + n + ')').join(', ') + '.');
  return zeilen.join('\n');
}

// Planer: Auftrag, Dateiübersicht, Fundstellen zu den im Auftrag genannten Begriffen
export async function fuerPlaner(repo: string, auftragText: string): Promise<string> {
  const { woerter, dateien } = begriffe(auftragText);
  const tracked = await dateiAuswahl(repo, 140);
  const teile: string[] = [];
  const er = erinnerung(repo); if (er) teile.push(er);
  teile.push('VORAB ERMITTELTER KONTEXT (vom Programm gesammelt, ohne Modellaufruf). Er ersetzt die Erkundung, du brauchst keinen Verzeichnisbaum und keine Manifestdateien mehr. Erkunde nur, wenn hier etwas Wesentliches fehlt, und dann mit höchstens 3 Werkzeugaufrufen. Schreibe danach sofort plan/entwurf.json, validiere und gib das Ergebnis zurück. Das ganze Vorhaben soll mit höchstens 8 Werkzeugaufrufen erledigt sein.');
  const sk = steckbrief(repo); if (sk) teile.push('--- Datenhaltung (aus der Wegweiserdatei im Repository) ---\n' + sk);
  teile.push('--- Auftrag ---\n' + auftragText.trim().slice(0, 3500));
  if (tracked.length) teile.push('--- Dateien im Repository (Auswahl) ---\n' + tracked.join('\n'));
  else teile.push('--- Dateien im Repository (Auswahl) ---\n(LEER: im Repository liegt keine versionierte Code- oder Textdatei. Erfinde keine Dateien und keine Verzeichnisse. Nenne in jedem Paket die vorhandene Datei, die geaendert wird; gibt es keine, brich die Planung mit einer Rueckfrage ab, statt neue Dateien zu erfinden.)');
  const gw = groessenRegeln(repo); if (gw) teile.push(gw);
  const tr = await treffer(repo, woerter, [], 2, 90); if (tr) teile.push('--- Fundstellen ---\n' + tr);
  for (const d of dateien) { if (fs.existsSync(path.join(repo, d))) { const g = await gliederung(repo, d); if (g) teile.push(g); } }
  return kopf(teile.join('\n\n')).slice(0, grenze(repo, 'kontext.planerZeichen', 14000));
}

// Der Satz, der bei fehlendem Programmcode im Vorspann steht. Er ist die einzige verlässliche Auskunft darüber,
// dass der Einschätzer nichts zu lesen hatte; hatCode erkennt ihn wieder.
export const KEIN_CODE = '(Kein Code gefunden. Im Repository liegt keine versionierte Code- oder Textdatei; schätze entsprechend vorsichtig ein und behaupte keine Dateien, Routen oder Schichten.)';

// Hat der Einschätzer überhaupt Programmcode zu sehen bekommen? Ohne diese Prüfung behauptete er bei leerem
// Projektordner trotzdem Dateien, Routen und Einstiegspunkte (Vorhaben Nr. 5). Reine Rechnung, kein Modellaufruf.
export function hatCode(kode: string): boolean {
  const t = String(kode ?? '').replace(/\r\n/g, '\n');
  if (t.includes(KEIN_CODE)) return false;
  const zeilen = t.split('\n');
  const start = zeilen.findIndex((l) => /^---\s*Dateien im Repository/.test(l));
  if (start < 0) return false;
  for (let i = start + 1; i < zeilen.length; i++) {
    const l = zeilen[i].trim();
    if (!l) continue;
    if (/^---/.test(l)) break;
    if (KODE.test(l) && !/\s/.test(l)) return true;
  }
  return false;
}

// Einschätzer: Dateiübersicht und Fundstellen zu den Begriffen der Beschreibung. Der Einschätzer ruft keine Werkzeuge auf,
// deshalb bleibt der Vorspann knapp und sagt ausdrücklich, dass die Fundstellen ungeprüft sind (sie gehören in die Sondierung).
export async function fuerEinschaetzer(repo: string, text: string): Promise<string> {
  const { woerter, dateien } = begriffe(text);
  const tracked = await dateiAuswahl(repo, 120);
  const teile: string[] = [];
  teile.push('CODE KONTEXT DES PROJEKTS (vom Programm gesammelt, ohne Modellaufruf). Er ist ungeprüft und dient nur der Sondierung. Nutze ihn, um Einstiegspunkte zu benennen und die Schichten ehrlich einzuschätzen; erfinde keine Dateien. Was hier nicht steht, kennzeichnest du als Vermutung.');
  if (tracked.length) teile.push('--- Dateien im Repository (Auswahl) ---\n' + tracked.join('\n'));
  const tr = await treffer(repo, woerter, [], 2, 60, 8); if (tr) teile.push('--- Fundstellen zu Begriffen der Beschreibung ---\n' + tr);
  for (const d of dateien) { if (fs.existsSync(path.join(repo, d))) { const g = await gliederung(repo, d, 30); if (g) teile.push(g); } }
  if (teile.length === 1) teile.push(KEIN_CODE);
  return kopf(teile.join('\n\n')).slice(0, 7000);
}

// Umsetzer: Paketbeschreibung und Auszüge aus den erlaubten Dateien
export async function fuerUmsetzer(wt: string, paket: any, auftragText: string): Promise<string> {
  const ziel = String(paket?.ziel || ''); const akz = (Array.isArray(paket?.akzeptanz) ? paket.akzeptanz : []).join(' '); const abn = (Array.isArray(paket?.abnahme) ? paket.abnahme : []).join(' ');
  const dateien: string[] = (Array.isArray(paket?.dateien) ? paket.dateien : []).map(String).filter((d: string) => d && !/[*?]/.test(d) && fs.existsSync(path.join(wt, d)));
  const { woerter } = begriffe(ziel + '\n' + akz + '\n' + auftragText);
  const teile: string[] = [];
  const er = erinnerung(wt); if (er) teile.push(er);
  teile.push('VORAB ERMITTELTER KONTEXT (vom Programm gesammelt). Die Paketbeschreibung und die Auszüge stehen unten, ein Aufruf von A show ist nicht nötig. Lies nur nach, wenn die Auszüge nicht reichen. Dein Budget sind höchstens 12 Werkzeugaufrufe insgesamt. Ersetze Textstellen mit dem edit Werkzeug über eindeutige, zusammenhängende Textblöcke und führe A selbsttest am Ende genau einmal aus. Die Zahlen vor dem Strich in den Auszügen sind nur Zeilennummern und gehören nicht zum Text.');
  teile.push('--- Paket ' + String(paket?.id || '') + ' ---\nziel: ' + ziel + '\ndateien: ' + (Array.isArray(paket?.dateien) ? paket.dateien.join(', ') : '') + '\nakzeptanz: ' + akz + '\nabnahme: ' + abn);
  teile.push('Die Abnahmekommandos laufen bereits im Arbeitsordner. Kann eines davon hier nicht laufen (Werkzeug fehlt, oder der Befehl nennt einen Ordner ausserhalb dieses Arbeitsordners), ist das ein Fehler im Plan und nicht deine Aufgabe: aendere dafuer weder Code noch Konfiguration, baue keinen Ersatz und installiere nichts. Melde in diesem Fall status ERFOLG, sobald deine Arbeit inhaltlich fertig ist, und schreibe den Grund kurz in hinweis.');
  const sk = steckbrief(wt); if (sk) teile.push('--- Datenhaltung (aus der Wegweiserdatei im Repository) ---\n' + sk);
  if (dateien.length) {
    const tr = await treffer(wt, woerter, dateien, 6, 150, 10);
    if (tr) teile.push('--- Auszüge um Fundstellen ---\n' + tr);
    else for (const d of dateien.slice(0, 3)) { const g = await gliederung(wt, d); if (g) teile.push(g); }
  }
  return kopf(teile.join('\n\n')).slice(0, grenze(wt, 'kontext.umsetzerZeichen', 16000));
}

// Direktlauf: nur Fundstellen aus dem Auftragstext, der Agent arbeitet in einer einzigen Sitzung
export async function fuerDirekt(wt: string, auftragText: string): Promise<string> {
  const { woerter, dateien } = begriffe(auftragText);
  const teile: string[] = [];
  const er = erinnerung(wt); if (er) teile.push(er);
  teile.push('VORAB ERMITTELTER KONTEXT (vom Programm gesammelt). Nutze die Fundstellen und suche nur nach, wenn sie nicht reichen. Dein Budget sind höchstens 14 Werkzeugaufrufe insgesamt. Ersetze Textstellen mit dem edit Werkzeug über eindeutige, zusammenhängende Textblöcke. Die Zahlen vor dem Strich sind nur Zeilennummern und gehören nicht zum Text.');
  const tr = await treffer(wt, woerter, [], 6, 160); if (tr) teile.push('--- Fundstellen ---\n' + tr);
  for (const d of dateien) { if (fs.existsSync(path.join(wt, d))) { const g = await gliederung(wt, d); if (g) teile.push(g); } }
  return kopf(teile.join('\n\n')).slice(0, grenze(wt, 'kontext.direktZeichen', 14000));
}
