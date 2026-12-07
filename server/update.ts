// Selbstaktualisierung: fragt bei GitHub nach dem neuesten Release, laedt dessen Zip und uebergibt sie
// dem vorhandenen Einspieler. Sichern, Ersetzen, Neustart und Rueckfall bleiben dort, hier wird nichts doppelt gebaut.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as einspielen from './einspielen.ts';
import { neuer } from './version.ts';
import type { Haupt } from './main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Werkseitiger Ort: absichtlich leer. Jeder traegt sein Repository in den Einstellungen ein (Form <Besitzer>/<Name>),
// damit hier kein fremder Name steht. Wer verteilen will, kann ihn beim Veroeffentlichen eintragen.
const WERK = '';

// Adresse der GitHub Schnittstelle. Bleibt sie leer, gilt github.com. Sie laesst sich umstellen,
// damit ein Spiegelserver oder ein Test eigener Herr der Abfrage sein kann (GOOSE_UPDATE_API).
const API = () => (process.env.GOOSE_UPDATE_API || 'https://api.github.com').replace(/\/+$/, '');
const TAKT = 24 * 3600 * 1000;
const FRISCH = 10 * 60 * 1000;

type Release = { tag: string; titel: string; notizen: string; at: string; zip: string; groesse: number };
type Pruefung = { at: number; release: Release | null; fehler: string };

let letzte: Pruefung | null = null;
let laeuft: Promise<Pruefung> | null = null;

const im = (...teile: string[]) => path.join(haupt.ROOT, ...teile);
function lies(p: string): any { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
const stand = () => lies(im('stand.json')) || {};

export function repo(): string {
  let eigen = '';
  try { eigen = String(haupt.db.getSetting('updateRepo') || ''); } catch { /* ohne Einstellung gilt der Werkwert */ }
  // Ein Paket kann sein Repository mitbringen. So findet eine frische Installation den Kanal,
  // ohne dass jemand die Adresse von Hand eintragen muss.
  return String(process.env.GOOSE_UPDATE_REPO || eigen || stand().repo || WERK).trim();
}

// Laeuft gerade ein Einspielen? Eine liegengebliebene Sperre von einem abgestuerzten Lauf darf
// die Update Funktion nicht dauerhaft blockieren. Steht eine Prozessnummer darin und lebt sie nicht
// mehr, wird die Sperre entfernt.
function pidLebt(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === 'EPERM'; }
}

function unterwegs(): boolean {
  const p = im('.runtime', 'einspielen.lock');
  try {
    if (!fs.existsSync(p)) return false;
    const roh = fs.readFileSync(p, 'utf8').trim();
    const pid = Number(roh.split(/\s+/)[0]);
    if (pid && !pidLebt(pid)) {
      try { fs.rmSync(p, { force: true }); } catch { /* dann bleibt sie eben liegen */ }
      return false;
    }
    return true;
  } catch { return false; }
}

// Welche Version laeuft hier? Steht im stand.json ein Release (so kommt es aus einem Paket), gilt das.
// Sonst zaehlt die fortlaufende Nummer des Einspielens, damit ein aelteres Release nicht als Update gilt.
export function laufende(st: any): string {
  const rel = String(st?.release || '').trim();
  if (rel) return rel;
  const n = Number(st?.nummer) || 0;
  return n ? 'v0.' + String(n).padStart(3, '0') : '';
}

export function status() {
  const st = stand();
  const rel = letzte?.release || null;
  return {
    repo: repo(), werk: WERK,
    laeuft: laufende(st) ? 'Workspace ' + laufende(st) : '',
    release: String(st.release || ''), commit: String(st.commit || ''), betreff: String(st.betreff || ''),
    zeit: String(st.zeit || ''), eingespielt: String(st.eingespielt || ''),
    geprueft: letzte?.at || 0, fehler: letzte?.fehler || '',
    neueste: rel ? { tag: rel.tag, titel: rel.titel, at: rel.at, groesse: rel.groesse, notizen: rel.notizen } : null,
    verfuegbar: !!(rel && neuer(rel.tag, laufende(st))),
    unterwegs: unterwegs()
  };
}

// Eine Anfrage an GitHub. Jeder Fehler wird zu einem Satz, den die Einstellungen anzeigen koennen.
async function hole(): Promise<Pruefung> {
  const at = Date.now();
  const r = repo();
  if (!/^[\w.-]+\/[\w.-]+$/.test(r)) return { at, release: null, fehler: r ? 'Die Angabe „' + r + '“ ist kein Repository der Form Besitzer/Name.' : 'Noch kein Repository hinterlegt. Bitte unten Besitzer/Name eintragen, dann kann die App nach Updates sehen.' };
  try {
    const res = await fetch(API() + '/repos/' + r + '/releases/latest', {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'goose-webui' }, signal: AbortSignal.timeout(12000)
    });
    if (res.status === 404) return { at, release: null, fehler: 'Unter github.com/' + r + ' gibt es noch kein Release, oder das Repository ist nicht oeffentlich.' };
    if (res.status === 403) return { at, release: null, fehler: 'GitHub hat die Abfrage begrenzt (HTTP 403). Spaeter noch einmal versuchen.' };
    if (!res.ok) return { at, release: null, fehler: 'GitHub antwortet mit HTTP ' + res.status + '.' };
    const j: any = await res.json();
    const zips = (j.assets || []).filter((a: any) => /\.zip$/i.test(String(a.name)));
    const a = zips.find((x: any) => /goose|webui/i.test(String(x.name))) || zips[0];
    if (!a) return { at, release: null, fehler: 'Das Release ' + String(j.tag_name || '') + ' hat kein Zip Paket. Beim Veroeffentlichen muss die Zip als Anhang mit hochgeladen werden.' };
    return {
      at, fehler: '', release: {
        tag: String(j.tag_name || ''), titel: String(j.name || j.tag_name || ''),
        notizen: String(j.body || '').slice(0, 4000), at: String(j.published_at || ''),
        zip: String(a.browser_download_url || ''), groesse: Number(a.size) || 0
      }
    };
  } catch (e: any) {
    return { at, release: null, fehler: 'GitHub ist nicht erreichbar: ' + String(e?.message || e).slice(0, 200) };
  }
}

// Nachsehen. Ohne Kraft gilt eine Antwort zehn Minuten lang, damit Klicks nicht jedes Mal GitHub fragen.
export async function pruefen(kraft = false) {
  if (laeuft) { await laeuft; return status(); }
  if (!kraft && letzte && Date.now() - letzte.at < FRISCH) return status();
  laeuft = hole();
  try { letzte = await laeuft; } finally { laeuft = null; }
  try { fs.mkdirSync(im('.runtime'), { recursive: true }); fs.writeFileSync(im('.runtime', 'update.json'), JSON.stringify({ ...letzte, repo: repo() }, null, 2)); } catch { /* nur Beiwerk */ }
  // Die offene Oberflaeche erfaehrt den neuen Stand sofort und kann den Hinweis in der Kopfleiste zeigen.
  try { haupt.broadcast({ type: 'update', update: status() }); } catch { /* ohne Zuhoerer */ }
  return status();
}

// Beim Start und danach einmal taeglich still nachsehen, ohne den Start aufzuhalten.
export function starten() {
  try {
    const alt = lies(im('.runtime', 'update.json'));
    if (alt && alt.at && alt.repo === repo()) letzte = { at: Number(alt.at) || 0, release: alt.release || null, fehler: String(alt.fehler || '') };
  } catch { /* ohne Merkzettel wird beim ersten Takt gefragt */ }
  const tick = () => { const alt = !letzte || Date.now() - letzte.at > TAKT; pruefen(alt).catch(() => { /* still, die Einstellungen zeigen den Grund */ }); };
  setTimeout(tick, 25000);
  setInterval(tick, TAKT);
}

function entpacken(zip: string, ziel: string) {
  fs.rmSync(ziel, { recursive: true, force: true });
  fs.mkdirSync(ziel, { recursive: true });
  const wege: [string, string[]][] = process.platform === 'win32'
    ? [['tar', ['-xf', zip, '-C', ziel]], ['powershell', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath "' + zip + '" -DestinationPath "' + ziel + '" -Force']]]
    : [['unzip', ['-q', zip, '-d', ziel]]];
  for (const [befehl, args] of wege) {
    const r = spawnSync(befehl, args, { windowsHide: true, timeout: 180000 });
    if (r.status === 0) return;
  }
  throw haupt.httpError(502, 'Das Paket liess sich nicht entpacken.');
}

// Im Zip liegt entweder der Programmordner direkt oder ein einziger Ordner darueber (so macht es GitHub selbst).
function findeQuelle(dir: string): string {
  if (fs.existsSync(path.join(dir, 'server', 'main.ts'))) return dir;
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'server', 'main.ts'))) return path.join(dir, e.name);
    }
  } catch { /* leer */ }
  return '';
}

// Das Release laden, auspacken und den Einspieler damit beauftragen. Er laeuft ausserhalb des eigenen
// Prozessbaums, weil der Neustart diesen Server beendet.
export async function installieren(): Promise<any> {
  if (unterwegs()) throw haupt.httpError(409, 'Es laeuft schon ein Einspielen. Bitte warten, bis die App neu gestartet ist.');
  if (!letzte?.release) await pruefen(true);
  const rel = letzte?.release;
  if (!rel) throw haupt.httpError(409, letzte?.fehler || 'Es ist kein Release bekannt. Erst nach Updates suchen.');
  const st = stand();
  if (!neuer(rel.tag, laufende(st))) throw haupt.httpError(409, 'Die laufende Version ' + (laufende(st) || 'unbekannt') + ' ist bereits die neueste.');
  if (!fs.existsSync(im('tools', 'einspielen-spaeter.mjs')) || !fs.existsSync(im('tools', 'einspielen.mjs'))) throw haupt.httpError(409, 'In der Installation fehlen die Einspieler in tools/.');
  if (!rel.zip) throw haupt.httpError(409, 'Zu diesem Release gehoert keine Zip.');

  const ziel = im('.runtime', 'update', rel.tag.replace(/[^\w.-]/g, '_'));
  const zip = ziel + '.zip';
  fs.mkdirSync(path.dirname(zip), { recursive: true });
  const res = await fetch(rel.zip, { headers: { 'user-agent': 'goose-webui' }, signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw haupt.httpError(502, 'Das Paket liess sich nicht laden (HTTP ' + res.status + ').');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 50000) throw haupt.httpError(502, 'Das geladene Paket ist zu klein (' + buf.length + ' Bytes).');
  fs.writeFileSync(zip, buf);
  entpacken(zip, ziel);
  try { fs.rmSync(zip, { force: true }); } catch { /* Platz ist knapp, aber nicht wichtig */ }

  const quelle = findeQuelle(ziel);
  if (!quelle) throw haupt.httpError(502, 'Im Paket fehlt server/main.ts, das ist kein Programmstand.');
  if (!fs.existsSync(path.join(quelle, 'web', 'dist', 'index.html'))) throw haupt.httpError(502, 'Im Paket fehlt die gebaute Oberflaeche (web/dist). Bitte mit tools/paket.mjs packen.');
  // Der Einspieler uebernimmt diese stand.json als Beschreibung des neuen Stands (Commit, Betreff, Version).
  // Das Repository wandert mit: sonst waere der Update Kanal nach dem ersten Einspielen wieder vergessen.
  const kanal = repo();
  fs.writeFileSync(path.join(quelle, 'stand.json'), JSON.stringify({ commit: '', betreff: rel.titel || rel.tag, zeit: rel.at, release: rel.tag, ...(kanal ? { repo: kanal } : {}) }));
  // Der Port wird ausdruecklich mitgegeben: der Helfer laeuft ausserhalb dieses Prozesses (unter Windows ueber
  // WMI, dort wird die Umgebung nicht vererbt) und muss wissen, welchen Server er beobachten und ersetzen soll.
  const weg = einspielen.starteAusserhalb([im('tools', 'einspielen-spaeter.mjs'), quelle, '20', '--ohne-pruefung', '--port', String(process.env.PORT || 4777)]);
  if (weg === 'nein') throw haupt.httpError(500, 'Der Einspieler konnte nicht gestartet werden.');
  return {
    gestartet: true, release: rel.tag, weg,
    meldung: 'Paket ' + rel.tag + ' ist geladen. In etwa 20 Sekunden wird die App ersetzt und startet neu; diese Seite laedt danach von selbst.'
  };
}
