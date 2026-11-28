// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import fs from 'node:fs';
import path from 'node:path';
import * as vorschau from './vorschau.ts';
import { runner } from './laeufer/runner.ts';
import { execFile, spawnSync, spawn } from 'node:child_process';
import * as plan from './plan.ts';
import * as projektstand from './projektstand.ts';
import type { Haupt } from './main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Einspielen geplant: Die Sperre einspielen.lock entsteht erst, wenn der Einspieler nach der Wartezeit wirklich startet.
// In der Zeit davor (Wartezeit, Pruefung, Zusammenfuehren) wuerde ein zweiter Klick ein zweites Einspielen einplanen.
// Deshalb gilt ein Einspielen ab dem ersten Klick als unterwegs, bis es ein Ergebnis gibt oder die Frist verstrichen ist.
let geplant: { at: number; bis: number } | null = null;
export function setGeplant(v: typeof geplant) { geplant = v; }
export const fsLockDa = () => fs.existsSync(path.join(haupt.ROOT, '.runtime', 'einspielen.lock'));
export function einspielGeplant(letzte?: any): boolean {
  if (!geplant) return false;
  if (Date.now() > geplant.bis) { geplant = null; return false; }
  const ende = Date.parse(String(letzte?.ende || ''));
  if (ende && ende >= geplant.at) { geplant = null; return false; }
  return true;
}
// Selbstumbau: Ist der Projektordner ein Entwicklungsstand dieser Weboberfläche (nicht die laufende Installation selbst),
// kann der geprüfte Stand mit tools/einspielen.mjs in die laufende Installation übernommen werden.
export async function selbstView(folder: string) {
  try {
    if (path.resolve(folder) === haupt.ROOT) return null;
    const pk = path.join(folder, 'package.json');
    if (!fs.existsSync(path.join(folder, 'server', 'main.ts')) || !fs.existsSync(pk) || JSON.parse(fs.readFileSync(pk, 'utf8').replace(/^﻿/, ''))?.name !== 'goose-webui') return null;
  } catch { return null; }
  let sauber = false; let zweig = '';
  try { zweig = (await haupt.git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); sauber = !(await haupt.git(folder, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim(); } catch { /* kein Repository */ }
  let letzte: any = null; try { letzte = JSON.parse(fs.readFileSync(path.join(haupt.ROOT, '.runtime', 'einspielen.json'), 'utf8').replace(/^﻿/, '')); } catch { /* noch nie eingespielt */ }
  return { live: haupt.ROOT, zweig, sauber, laeuft: fs.existsSync(path.join(haupt.ROOT, '.runtime', 'einspielen.lock')) || einspielGeplant(letzte), letzte, aenderung: vorschau.info() };
}
// Vorabpruefung fuer das Einspielen in die laufende Installation: dieselben Bedingungen wie beim Start,
// aber ohne Nebenwirkung. Die Einspiel-Karte im Chat fragt sie vor jedem Einspielen ab.
export async function einspielPruefung(p: { id: string; folder: string }, eigeneSperre = false) {
  const selbst = await selbstView(p.folder);
  // Die Sperre, die diese Anfrage selbst gerade gesetzt hat, zaehlt nicht als fremdes Einspielen
  if (selbst && eigeneSperre && !fsLockDa()) selbst.laeuft = false;
  const gruende: string[] = [];
  let zweig = ''; let commit = ''; let betreff = '';
  if (!selbst) {
    gruende.push('Dieses Projekt ist kein Entwicklungsstand der Weboberfläche (kein server/main.ts mit package.json goose-webui).');
  } else {
    zweig = selbst.zweig;
    if (selbst.laeuft) gruende.push('Es läuft gerade schon ein Einspielen.');
    if (runner.view(p.id)?.cur) gruende.push('Es läuft noch ein Vorhaben. Halte es an oder warte, bis es fertig ist.');
    if (!selbst.sauber) gruende.push('Im Projektordner gibt es ungesicherte Änderungen. Erst committen.');
    if (zweig !== 'master' && zweig !== 'main') gruende.push('Eingespielt wird nur der Hauptzweig, ausgecheckt ist ' + (zweig || 'unbekannt') + '.');
    if (!fs.existsSync(path.join(haupt.ROOT, 'tools', 'einspielen.mjs'))) gruende.push('In der laufenden Installation fehlt tools/einspielen.mjs.');
    try {
      const kopf = (await haupt.git(p.folder, ['log', '-1', '--format=%h%x09%s'])).trim().split('\t');
      commit = (kopf[0] || '').trim(); betreff = kopf.slice(1).join(' ').trim();
    } catch { /* kein Git oder noch kein Commit */ }
  }
  return { darf: gruende.length === 0, gruende, zweig, commit, betreff, live: haupt.ROOT };
}
// git ohne Ausnahme: liefert Exit-Code und Ausgabe, damit Konflikte ausgewertet werden koennen statt als Fehler zu fliegen
export function runFrei(args: string[], cwd: string, timeout = 120000): Promise<{ code: number; out: string }> {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  return new Promise((res) => execFile('git', args, { cwd, timeout, windowsHide: true, env }, (e, out, err) => res({ code: e ? (typeof (e as any).code === 'number' ? (e as any).code : 1) : 0, out: String(out || '') + String(err || '') })));
}
// Dateien aus einer merge-tree-Ausgabe: nach der Baumzeile stehen die betroffenen Dateien, danach die Meldungen
export function konfliktDateien(out: string): string[] {
  const zeilen = out.split(/\r?\n/).slice(1); const raus: string[] = [];
  for (const z of zeilen) { const s = z.trim(); if (!s) break; if (/^CONFLICT|^Auto-merging|^warning/i.test(s)) continue; raus.push(s); }
  return [...new Set(raus)];
}
// Der Zweig, aus dem ein vorgemerktes Vorhaben kommt: erst der im Vorhaben eingetragene Zweig (Direktvorhaben aus
// Chats), dann vorhaben/<id> (Direktlauf) und agent/<id> (Lauf mit Planer und Pruefer). Gibt es keinen davon, bleibt
// es beim erwarteten Namen; der Aufrufer erkennt daran, dass der Zweig fehlt.
export async function zweigVonVorhaben(folder: string, it: { id: string; zweig?: string | null }) {
  const erwartet = plan.zweigVon(it);
  for (const br of [...new Set([erwartet, 'agent/' + it.id])]) {
    try { await haupt.git(folder, ['rev-parse', '--verify', '--quiet', br]); return br; } catch { /* naechster Name */ }
  }
  return erwartet;
}
// Vertraeglichkeit der vorgemerkten Vorhaben: die Zweige werden nacheinander in einer Wegwerf-Kette zusammengefuehrt
// (nur Objekte im Git-Speicher, nichts am Arbeitsordner). Bleibt einer haengen, stehen das Vorhaben und die Datei fest.
export async function vertraeglichkeit(folder: string, pl: plan.Plan) {
  const ids = plan.vorgemerkt(pl);
  const eintraege: { id: string; nr: number; branch: string; da: boolean; dateien: string[] }[] = [];
  for (const id of ids) {
    const br = await zweigVonVorhaben(folder, pl.items.find((x) => x.id === id) || { id }); let da = false; let dateien: string[] = [];
    try { await haupt.git(folder, ['rev-parse', '--verify', '--quiet', br]); da = true; } catch { /* Zweig gibt es nicht mehr */ }
    if (da) { try { dateien = (await haupt.git(folder, ['diff', '--name-only', 'HEAD...' + br])).split(/\r?\n/).filter(Boolean); } catch { /* */ } }
    eintraege.push({ id, nr: Number(id.slice(2)), branch: br, da, dateien });
  }
  const da = eintraege.filter((z) => z.da);
  const gruende: string[] = [];
  let stoerer: { nr: number; dateien: string[] }[] = [];
  if (!ids.length) gruende.push('Es ist noch kein Vorhaben für den Hauptzweig vorgemerkt.');
  if (da.length >= 2) {
    const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
    let spitze = 'HEAD'; let grund = '';
    for (const z of da) {
      const r = await runFrei(['merge-tree', '--write-tree', '--name-only', spitze, z.branch], folder);
      if (r.code !== 0 || /\bCONFLICT\b/.test(r.out)) { grund = 'Nr. ' + z.nr + ' passt nicht zu den davor vorgemerkten Vorhaben'; stoerer = [{ nr: z.nr, dateien: konfliktDateien(r.out) }]; break; }
      const tree = r.out.split(/\r?\n/)[0].trim();
      const c = await runFrei([...ident, 'commit-tree', tree, '-p', spitze, '-p', z.branch, '-m', 'Vertraeglichkeitspruefung'], folder, 60000);
      const neu = c.out.trim().split(/\r?\n/)[0].trim();
      if (c.code === 0 && /^[0-9a-f]{40}$/.test(neu)) spitze = neu;
    }
    if (grund) {
      const dateien = [...new Set(stoerer.flatMap((s) => s.dateien))].slice(0, 6);
      gruende.push(grund + (dateien.length ? '; betroffen: ' + dateien.join(', ') : '') + '. Arbeite den Hauptzweig in den Zweig ein (Basis einarbeiten) oder spiele einzeln ein.');
    }
  }
  return { ok: gruende.length === 0, gruende, eintraege: eintraege.map((z) => ({ id: z.id, nr: z.nr, branch: z.branch, da: z.da, dateien: z.dateien.slice(0, 20) })) };
}
// Die vorgemerkten Zweige in den Hauptzweig zusammenfuehren und als eingespielt vermerken. Laeuft vor dem Einspieler,
// damit ein Konflikt noch hier auffaellt und die Dateien gar nicht erst in die laufende App wandern.
export async function sammleEinspielen(folder: string, pl: plan.Plan, text = 'In die laufende App eingespielt', herkunft = 'Einspielen') {
  const ids = plan.vorgemerkt(pl);
  if (!ids.length) return [] as string[];
  const dirty = (await haupt.git(folder, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
  if (dirty) throw haupt.httpError(409, 'Im Projektordner gibt es ungesicherte Änderungen: ' + dirty.split(/\r?\n/).slice(0, 4).join('; '));
  const kopf = (await haupt.git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
  const gemacht: string[] = [];
  for (const id of ids) {
    const it = pl.items.find((x) => x.id === id); const br = await zweigVonVorhaben(folder, it || { id }); const eigen = br.startsWith('vorhaben/');
    let da = false; try { await haupt.git(folder, ['rev-parse', '--verify', '--quiet', br]); da = true; } catch { /* nur vorgemerkt, kein eigener Zweig */ }
    const ahead = da ? Number((await haupt.git(folder, ['rev-list', '--count', kopf + '..' + br])).trim()) || 0 : 0;
    // Kein Zweig und der genannte Commit steckt nicht im Hauptzweig: der Code liegt woanders. Lieber melden als
    // das Vorhaben faelschlich als uebernommen vermerken.
    const commit = it?.commit || '';
    if (!da && commit) {
      let drin = false; try { await haupt.git(folder, ['merge-base', '--is-ancestor', commit, kopf], 30000); drin = true; } catch { /* nicht enthalten */ }
      if (!drin) throw haupt.httpError(409, 'Nr. ' + id.slice(2) + ' hat keinen Zweig (' + br + ' fehlt) und sein Commit ' + String(commit).slice(0, 7) + ' steckt nicht im Hauptzweig. Bitte den Zweig am Vorhaben eintragen oder den Code von Hand zusammenführen.');
    }
    if (ahead) {
      try { await haupt.git(folder, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + br + ' (' + herkunft + ', Goose Weboberfläche)', br], 180000); }
      catch (e: any) {
        try { await haupt.git(folder, ['merge', '--abort']); } catch { /* */ }
        throw haupt.httpError(409, 'Nr. ' + id.slice(2) + ' ließ sich nicht in den Hauptzweig übernehmen: ' + String(e.message).slice(0, 300));
      }
    }
    if (da && eigen) {
      try { const wl = await haupt.git(folder, ['worktree', 'list', '--porcelain']); const m2 = new RegExp('^worktree (.+)\\r?\\nHEAD [0-9a-f]+\\r?\\nbranch refs/heads/' + br.replace('/', '\\/') + '$', 'm').exec(wl); if (m2) await haupt.git(folder, ['worktree', 'remove', '--force', m2[1]], 60000); } catch { /* Arbeitsordner schon weg */ }
      try { await haupt.git(folder, ['branch', '-D', br]); } catch { /* */ }
    }
    gemacht.push(id);
  }
  plan.alsEingespielt(pl, gemacht, text); plan.savePlan(folder, pl);
  if (gemacht.length) await projektstand.setzen(haupt.git, folder, gemacht, herkunft);
  return gemacht;
}
// Vorgemerkte Vorhaben in den Hauptzweig zusammenfuehren, ohne in eine laufende App einzuspielen. Fuer ein Projekt,
// das nicht die Weboberflaeche selbst ist, ist das der letzte Schritt: die Zweige kommen in den Hauptzweig, die
// Vorhaben wandern in die Abnahme «Eingespielt, noch nicht geprüft» und warten dort auf das «Passt» des Nutzers.
// Ein Konflikt faellt vorher auf, damit nichts halb zusammengefuehrt wird.
export async function uebernehmeInHauptzweig(folder: string, pl: plan.Plan) {
  const kopf = (await haupt.git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  if (!kopf || kopf === 'HEAD') throw haupt.httpError(409, 'Der Projektordner steht auf keinem Zweig. Bitte einen Zweig auschecken, meist master.');
  return sammleEinspielen(folder, pl, 'In den Hauptzweig übernommen', 'Übernahme');
}
// Einen Prozess ausserhalb des eigenen Prozessbaums starten. Der Neustart des Servers beendet sonst alles,
// was von ihm abstammt, also auch den Einspieler selbst. Ueber WMI haengt der Prozess am WMI-Anbieter und
// ueberlebt; ohne WMI bleibt der abgekoppelte Start als Rueckfall.
export function starteAusserhalb(argumente: string[]): 'wmi' | 'spawn' | 'nein' {
  const befehl = '"' + process.execPath + '" ' + argumente.map((a) => '"' + a + '"').join(' ');
  if (process.platform === 'win32') {
    const ps = "Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '" + befehl.replace(/'/g, "''") + "' } | ForEach-Object { $_.ReturnValue }";
    try {
      const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
      if (String(r.stdout || '').trim() === '0') return 'wmi';
    } catch { /* WMI nicht verfuegbar */ }
  }
  try { const ch = spawn(process.execPath, argumente, { cwd: haupt.ROOT, detached: true, stdio: 'ignore', windowsHide: true }); ch.unref(); return 'spawn'; } catch { return 'nein'; }
}
