// Backend der Goose Weboberflaeche. Laeuft lokal und auf Wunsch im Heimnetz (siehe LAN unten).
// Start: node server/main.ts  (Node 23.6+ fuehrt TypeScript direkt aus)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GooseAdapter, TESTED_GOOSE_VERSION, type AgentRequest } from './goose.ts';
import { Db, type Chat } from './db.ts';
import * as ll from './litellm.ts';
import * as lim from './limits.ts';
import * as usage from './usage.ts';
import * as guthaben from './guthaben.ts';
import * as files from './files.ts';
import * as plan from './plan.ts';
import * as tor from './tor.ts';
import * as aehnlich from './aehnlich.ts';
import * as steuerung from './steuerung.ts';
import * as planner from './planner.ts';
import * as lernen from './lernen.ts';
import * as ideen from './ideen.ts';
import * as pruefung from './pruefung.ts';
import * as gedaechtnis from './gedaechtnis.ts';
import * as ablauf from './ablauf.ts';
import * as kontext from './kontext.ts';
import * as auftrag from './auftrag.ts';
import * as planregeln from './planregeln.ts';
import * as zugang from './zugang.ts';
import * as rollen from './rollen.ts';
import { WorkspaceBrowser } from './browser.ts';
import * as profile from './profile.ts';
import * as vorschau from './vorschau.ts';
import * as ziel from './ziel.ts';
import * as wiedervorholen from './wiedervorholen.ts';
import * as commitwache from './commitwache.ts';
import * as chatfenster from './chatfenster.ts';
import * as schnitt from './schnitt.ts';
import * as chatstil from './chatstil.ts';
import * as bericht from './bericht.ts';
import * as werkzeugpaar from './werkzeugpaar.ts';
import * as projektstand from './projektstand.ts';
import * as rezeptchat from './rezeptchat.ts'; import * as pruefstand from './pruefstand/index.ts';
import type { ChildProcess } from 'node:child_process';
import { ablaufChats, isRunChat, loadVerlauf, ablaufChat } from './laeufer/verlauf.ts';
import { runs, anbieterVon, RS, werLive } from './laeufer/zustand.ts';
import { runner } from './laeufer/runner.ts';
import { messungenView } from './laeufer/pruefen.ts';
import { routenSprache } from './routen/sprache.ts';
import { routenAnbieter } from './routen/anbieter.ts';
import { routenVorhaben, init as hauptInit10 } from './routen/vorhaben.ts';
import { routenChats } from './routen/chats.ts';
import { routenWerkzeuge } from './routen/werkzeuge.ts';
import * as chatwerkzeugeSchluessel from './chatwerkzeuge/schluessel.ts';
import { anhaengen as chatwerkzeugAnhaengen } from './chatwerkzeuge/anhaengen.ts';
import { routenRegister } from './routen/register.ts';
import * as koordinator from './koordinator.ts';
import { routenDoc, init as hauptInit12 } from './routen/doc.ts';
import { routenEinspielStaende, routenProjektGit, routenEinspielAnhalten } from './routen/git.ts';
import { WEITER } from './routen/weiter.ts';
import { routenLauf } from './routen/lauf.ts';
import { routenAndroid } from './routen/android.ts';
import { routenGitbuch, init as hauptInit13 } from './routen/gitbuch.ts';
import { routenUpdate, init as hauptInit14 } from './routen/update.ts'; import { routenArtefakte, init as hauptInit16 } from './routen/artefakte.ts'; import { routenAusgabe } from './routen/ausgabe.ts'; import { routenVpn, init as hauptInit15 } from './routen/vpn.ts';
import * as update from './update.ts';
import { init as hauptInit1 } from './einspielen.ts';
import { init as hauptInit2 } from './laeufer/verlauf.ts';
import { init as hauptInit3 } from './laeufer/zustand.ts';
import { init as hauptInit4 } from './laeufer/runner.ts';
import { init as hauptInit5 } from './laeufer/pruefen.ts';
import { init as hauptInit6 } from './routen/git.ts';
import { init as hauptInit7 } from './sprache.ts';
import { init as hauptInit8 } from './routen/sprache.ts';
import { init as hauptInit9 } from './routen/anbieter.ts';
import { init as hauptInit11 } from './routen/chats.ts';
import { HttpError, httpError } from './httpFehler.ts';
import * as statisch from './statisch.ts';
import * as vurl from './vorschauurl.ts';
import { anhaengeZuBloecken, anhaengeZuText } from './anhaenge.ts';
// Ohne gewohnte Umgebung (etwa von einem Helfer ueber WMI gestartet) fehlt Git im Suchpfad, und Projektstand, // Commitwache und Groessenpruefung scheitern mit «spawn git ENOENT»: darum die ueblichen Installationsorte ergaenzen.
{
  const gitName = process.platform === 'win32' ? 'git.exe' : 'git';
  const imPfad = (process.env.PATH || '').split(path.delimiter).some((d) => !!d && fs.existsSync(path.join(d, gitName)));
  if (!imPfad) {
    const orte = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'cmd'),
      '/usr/bin', '/usr/local/bin',
    ].filter((p) => !!p && fs.existsSync(path.join(p, gitName)));
    if (orte.length) process.env.PATH = orte.join(path.delimiter) + path.delimiter + (process.env.PATH || '');
  }
}

const haupt = {
  get BASE_FOLDER() { return BASE_FOLDER; },
  get GOOSE_BIN() { return GOOSE_BIN; },
  get L() { return L; },
  get LOOSE_FOLDER() { return LOOSE_FOLDER; },
  get ROOT() { return ROOT; },
  get aboVerbunden() { return aboVerbunden; },
  get anhaengeZuBloecken() { return anhaengeZuBloecken; },
  get anhaengeZuText() { return anhaengeZuText; },
  get applyBilling() { return applyBilling; },
  get broadcast() { return broadcast; },
  get bySession() { return bySession; },
  get catRun() { return catRun; },
  get chatVerlauf() { return chatVerlauf; },
  get chatView() { return chatView; },
  get copilotIds() { return copilotIds; },
  get copilotModelle() { return copilotModelle; },
  get copilotTarif() { return copilotTarif; },
  get createChat() { return createChat; },
  get createQueue() { return createQueue; },
  get db() { return db; },
  get doMerge() { return doMerge; },
  get einschaetzerLog() { return einschaetzerLog; },
  get einschaetzerRolle() { return einschaetzerRolle; },
  get endWait() { return endWait; },
  get ensureCatalogs() { return ensureCatalogs; },
  get ensureLoaded() { return ensureLoaded; },
  get fremdePlaner() { return fremdePlaner; },
  get geleerteRollen() { return geleerteRollen; },
  get ghLogin() { return ghLogin; }, set ghLogin(v: typeof ghLogin) { ghLogin = v; },
  get git() { return git; },
  get goose() { return goose; },
  get haltAnFuerEinspielen() { return haltAnFuerEinspielen; },
  get httpError() { return httpError; },
  get json() { return json; },
  get lauf() { return lauf; },
  get live() { return live; },
  get liveView() { return liveView; },
  get llDir() { return llDir; },
  get llMeta() { return llMeta; },
  get llSaveMeta() { return llSaveMeta; },
  get llView() { return llView; },
  get login() { return login; }, set login(v: typeof login) { login = v; },
  get merkeSteuerung() { return merkeSteuerung; },
  get mitPlanerLauf() { return mitPlanerLauf; },
  get needChat() { return needChat; },
  get needSession() { return needSession; },
  get orMeta() { return orMeta; },
  get planerLaufOffen() { return planerLaufOffen; },
  get plannerChat() { return plannerChat; },
  get plannerContext() { return plannerContext; },
  get plannerJson() { return plannerJson; },
  get preisMerker() { return preisMerker; },
  get preiseOf() { return preiseOf; },
  get pushChat() { return pushChat; },
  get schnittMachen() { return schnittMachen; },
  get raeumeArbeitsordner() { return raeumeArbeitsordner; },
  get readBody() { return readBody; },
  get readJsonSafe() { return readJsonSafe; },
  get refreshCatalogs() { return refreshCatalogs; },
  get releaseChecks() { return releaseChecks; },
  get removeProject() { return removeProject; },
  get rollenRegister() { return rollenRegister; },
  get run() { return run; },
  get runPrompt() { return runPrompt; },
  get slugOf() { return slugOf; },
  get statusOf() { return statusOf; },
  get stopChat() { return stopChat; },
  get subList() { return subList; },
  get subs() { return subs; },
  get syncBlocks() { return syncBlocks; },
  get templatePath() { return templatePath; },
  get tokFelder() { return tokFelder; },
  get trimEvents() { return trimEvents; },
  get userMessages() { return userMessages; },
};
export type Haupt = typeof haupt;
hauptInit1(haupt); hauptInit2(haupt); hauptInit3(haupt); hauptInit4(haupt); hauptInit5(haupt); hauptInit6(haupt); hauptInit7(haupt); hauptInit8(haupt); hauptInit9(haupt); hauptInit10(haupt); hauptInit11(haupt); hauptInit12(haupt); hauptInit13(haupt); hauptInit14(haupt); hauptInit15(haupt); hauptInit16(haupt); update.init(haupt);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// GOOSE_DATA laesst einen zweiten Server mit eigenem Datenordner laufen, etwa fuer eine Probe auf einem freien Port.
const DATA = process.env.GOOSE_DATA ? path.resolve(process.env.GOOSE_DATA) : path.join(ROOT, 'data');
const DIST = path.join(ROOT, 'web', 'dist');
// Eigene Seiten des Agenten (Uebersichten, Vergleichsbilder) liegen ausserhalb des Bauordners, damit sie einen neuen Build ueberleben.
const ANSICHTEN = path.join(DATA, 'ansichten');
const BILDER = path.join(DATA, 'bilder');
vorschau.init(path.join(ROOT, '.runtime'));
chatfenster.init(path.join(ROOT, '.runtime', 'chatfenster.json'));
schnitt.init(path.join(DATA, 'schnitte'));
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(BILDER, { recursive: true });

const PORT = Number(process.env.PORT || 4777);
const db = new Db(path.join(DATA, 'app.db'));
const GOOSE_BIN = process.env.GOOSE_BIN || db.getSetting('gooseBin') || (process.platform === 'win32' ? 'D:\\Programme\\Goose\\resources\\bin\\goose.exe' : path.join(os.homedir(), '.local', 'bin', 'goose'));
// Werkzeugpaar-Zusammenfassung steht vor dem ersten Goose Start in der Umgebung; Kindprozesse erben sie.
werkzeugpaar.umgebungAnwenden(db);
let LOOSE_FOLDER = db.getSetting('looseFolder') || path.join(os.homedir(), 'GooseProjekte', '_lose');
fs.mkdirSync(LOOSE_FOLDER, { recursive: true });
const DEFAULT_BASE = path.join(os.homedir(), 'GooseProjekte');
let BASE_FOLDER = db.getSetting('baseFolder') || DEFAULT_BASE;
// Die Vorlage liegt standardmÃ¤ÃŸig im Basisordner und wandert mit, wenn er geÃ¤ndert wird // OpenRouter Merkmale: einmal laden, dann aus der App Datenbank, nach 24 Stunden neu.
async function orMeta(force: boolean): Promise<{ at: string; models: Record<string, ll.OrMeta> } | null> {
  let cur: any = null; try { cur = JSON.parse(db.getSetting('orMeta') || 'null'); } catch { /* leer */ }
  const old = !cur || !cur.at || Date.now() - Date.parse(cur.at) > 86400000;
  if (force || old) { try { cur = await ll.fetchOrMeta(); db.setSetting('orMeta', JSON.stringify(cur)); } catch (e: any) { if (force) throw httpError(502, 'OpenRouter Angaben nicht abrufbar: ' + e.message); } }
  return cur;
}
const llDir = () => db.getSetting('litellmDir') || ll.defaultDir;
function applyBilling(a: any, b: any) {
  const bill = String(b.billing); if (!ll.BILLINGS.includes(bill as ll.Billing)) throw httpError(400, 'Unbekannte Abrechnungsart');
  a.billing = bill === 'frei' ? undefined : bill; a.paid = undefined;
  if (bill === 'guthaben' || bill === 'guthaben-monatlich') {
    const c = b.credit || {}; const amount = Number(c.amount); const currency = /^(USD|EUR|CHF)$/.test(String(c.currency)) ? String(c.currency) : 'USD'; const expires = /^\d{4}-\d{2}-\d{2}$/.test(String(c.expires || '')) ? String(c.expires) : '';
    if (bill === 'guthaben-monatlich') {
      // Monatliches Guthaben: das Startdatum des Zyklus ist Pflicht, der Betrag je Zyklus ist freiwillig.
      const cycleStart = /^\d{4}-\d{2}-\d{2}$/.test(String(c.cycleStart || '')) ? String(c.cycleStart) : '';
      if (!cycleStart) throw httpError(400, 'FÃ¼r das monatliche Guthaben fehlt das Startdatum des Zyklus (JJJJ-MM-TT)');
      if (c.amount !== undefined && c.amount !== null && c.amount !== '' && !(amount >= 0 && amount < 1e7)) throw httpError(400, 'Der Betrag je Zyklus ist ungÃ¼ltig');
      const betrag = (amount >= 0 && amount < 1e7) ? amount : undefined;
      const gleich = a.credit && a.credit.amount === betrag && a.credit.cycleStart === cycleStart;
      a.credit = { amount: betrag, currency, expires, cycleStart, since: (gleich && a.credit.since) ? a.credit.since : new Date().toISOString() };
    } else {
      if (!(amount >= 0 && amount < 1e7)) throw httpError(400, 'Der Startbetrag des Guthabens fehlt oder ist ungÃ¼ltig');
      a.credit = { amount, currency, expires, since: (a.credit && a.credit.amount === amount && a.credit.since) ? a.credit.since : new Date().toISOString() };
    }
  } else a.credit = undefined;
}
const llMeta = (): ll.Meta => { try { return JSON.parse(db.getSetting('llMeta') || '{}'); } catch { return {}; } };
const llSaveMeta = (m: ll.Meta) => db.setSetting('llMeta', JSON.stringify(m));
// Modellkataloge automatisch holen: wenn leer oder Ã¤lter als 24 Stunden, Fehlversuche hÃ¶chstens alle 10 Minuten. // Neue Modelle (nicht im vorigen Stand) gelten sieben Tage als neu.
const CAT_MAX_AGE = 24 * 3600e3, CAT_RETRY = 10 * 60e3, NEU_MS = 7 * 86400e3;
let catRun: Promise<void> | null = null;
async function refreshCatalogs(targets: any[]): Promise<void> {
  const dir = llDir();
  const res = await Promise.all(targets.map(async (a: any) => {
    const t = new Date().toISOString();
    try { return { env: a.keyEnv as string, t, models: await ll.fetchCatalog(dir, a.keyEnv, a.provider, a.apiBase), error: '' }; }
    catch (e: any) { return { env: a.keyEnv as string, t, models: null as string[] | null, error: String(e.message || e) }; }
  }));
  const meta = llMeta();
  for (const r of res) {
    const c = ((meta.catalog ||= {})[r.env] ||= { at: '', models: [] });
    c.tried = r.t;
    if (!r.models) { c.error = r.error; continue; }
    const first = !c.models.length; const old = new Set(c.models); const neu = c.neu || {};
    if (!first) for (const id of r.models) if (!old.has(id)) neu[id] = r.t;
    for (const id of Object.keys(neu)) if (Date.parse(neu[id]) < Date.now() - NEU_MS || !r.models.includes(id)) delete neu[id];
    c.neu = neu; c.models = r.models; c.at = r.t; c.error = '';
  }
  llSaveMeta(meta);
}
function ensureCatalogs(only?: string): Promise<void> {
  if (catRun) return catRun;
  const meta = llMeta(); const v: any = ll.configView(llDir(), meta); if (!v.ok) return Promise.resolve();
  const now = Date.now();
  const due = v.accounts.filter((a: any) => {
    if (only && a.keyEnv !== only) return false;
    const c = meta.catalog?.[a.keyEnv];
    if (c?.tried && now - Date.parse(c.tried) < CAT_RETRY) return false;
    return !c?.models?.length || now - Date.parse(c.at || '') > CAT_MAX_AGE;
  });
  if (!due.length) return Promise.resolve();
  catRun = refreshCatalogs(due).catch(() => { /* Fehler stehen je Konto im Katalog */ }).finally(() => { catRun = null; });
  return catRun;
}
// Modelle des Copilot Zugangs von Goose, 24 Stunden zwischengespeichert in den Metadaten
async function copilotModelle(): Promise<{ ids: string[]; at: string; error: string }> {
  const meta = llMeta(); const c = (meta.catalog || {})['ABO:copilot'];
  if (c?.models?.length && Date.now() - Date.parse(c.at || '') < CAT_MAX_AGE) return { ids: c.models, at: c.at, error: '' };
  if (c?.tried && Date.now() - Date.parse(c.tried) < CAT_RETRY) return { ids: c?.models || [], at: c?.at || '', error: c?.error || '' };
  const t = new Date().toISOString(); let ids: string[] = []; let error = '';
  try {
    const r: any = await goose.request('_goose/unstable/providers/supported-models/list', { providerId: 'github_copilot' }, 30000);
    const arr: any[] = Array.isArray(r) ? r : r?.models || r?.supportedModels || r?.items || [];
    ids = [...new Set(arr.map((x) => (typeof x === 'string' ? x : x?.id || x?.modelId || x?.name || '')).filter(Boolean) as string[])].sort();
    if (!ids.length) error = 'Goose lieferte keine Modelle fÃ¼r GitHub Copilot';
  } catch (e: any) { error = String(e.message || e).slice(0, 200); }
  const m2 = llMeta(); const e2 = ((m2.catalog ||= {})['ABO:copilot'] ||= { at: '', models: [] });
  e2.tried = t; if (ids.length) { e2.models = ids; e2.at = t; e2.error = ''; } else e2.error = error; llSaveMeta(m2);
  return { ids: ids.length ? ids : e2.models, at: ids.length ? t : e2.at, error: ids.length ? '' : error };
}
// Welche Abos sind angemeldet? Nur diese erscheinen in Katalog und Auswahl. Zustand 60 Sekunden zwischengespeichert.
let aboCache: { at: number; v: { claude: boolean; copilot: boolean; gemini: boolean } } | null = null;
async function aboVerbunden(): Promise<{ claude: boolean; copilot: boolean; gemini: boolean }> {
  if (aboCache && Date.now() - aboCache.at < 60000) return aboCache.v;
  const [c, g] = await Promise.all([zugang.claudeStatus(), zugang.geminiStatus()]);
  let cop = false;
  try { const st: any = await goose.request('_goose/unstable/providers/config/status', {}, 15000); cop = !!(st.statuses || []).find((x: any) => x.providerId === 'github_copilot' && x.isConfigured); } catch { /* nicht erreichbar gilt als nicht verbunden */ }
  const v = { claude: c.angemeldet, copilot: cop, gemini: g.angemeldet }; aboCache = { at: Date.now(), v }; return v;
}
// Im Studentenplan ist laut GitHub nur die automatische Modellwahl mÃ¶glich (Free und Student, seit 24.06.2026), im Plan Pro stehen die Modelle des Katalogs zur Wahl.
const copilotTarif = (): 'student' | 'pro' => (db.getSetting('copilotTarif') === 'pro' ? 'pro' : 'student');
const copilotIds = (alle: string[]): string[] => copilotTarif() === 'student' ? ['auto'] : alle.filter((x) => !/embedding|ada-002|^gpt-3\.5|^gpt-4(-|$)|search|preview/.test(x));
const rollenDirs = () => [profile.EINGEBAUT, (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Roaming', 'Block', 'goose', 'config', 'recipes') : path.join(os.homedir(), '.config', 'goose', 'recipes')), templatePath(), ...db.projects().flatMap((p) => [path.join(p.folder, '.goose-agents'), path.join(p.folder, 'plan', 'rezepte')])];
const rollenRegister = (names: string[]) => rollen.register(names, { dirs: rollenDirs(), getSetting: (k) => db.getSetting(k), aboRollen: zugang.ROLLEN, aboAuswahl: zugang.parse(db.getSetting('zugang')), aboPos: zugang.parsePos(db.getSetting('zugangPos')), aboName: (id) => zugang.ANGEBOTE.find((a) => a.id === id)?.name.replace(/ \(ungetestet\)/, '') || (id.startsWith('copilot:') ? 'GitHub Copilot, ' + id.slice(8) : id) });
// Rollen, denen mit den Ã„nderungen der letzte Zugang genommen wird (ohne dass die Rolle selbst entfernt wird): sie bleiben als Entwurf bestehen
const geleerteRollen = (vorher: string, nachher: string, ops: any[]): string[] => {
  const had = new Set(ll.parseConfig(vorher).entries.map((e) => e.name)); const has = new Set(ll.parseConfig(nachher).entries.map((e) => e.name));
  return [...new Set<string>(ops.filter((o: any) => o.op === 'access_remove').map((o: any) => String(o.role)))].filter((n: string) => had.has(n) && !has.has(n) && ll.ROLE_RX.test(n) && !ops.some((o: any) => o.op === 'role_remove' && o.name === n));
};
// FÃ¼hrt einen Rezeptlauf mit dem Abo der Rolle aus. Scheitert er, weil das Abo nicht mehr antwortet (Limit oder Anmeldung), wird derselbe Schritt mit den ZugÃ¤ngen der LiteLLM Kette wiederholt und das Abo fÃ¼r 60 Minuten Ã¼bergangen. Wechsel nur zwischen LÃ¤ufen, nie mitten in einem.
// Steht das Abo in der Rangfolge hinter den ZugÃ¤ngen (Position grÃ¶ÃŸer 0), lÃ¤uft der Schritt zuerst Ã¼ber LiteLLM; erst wenn dort keine Stufe mehr antwortet, Ã¼bernimmt das Abo. LiteLLM arbeitet seine Stufen intern ab, deshalb wirkt jede Position hinter der ersten wie â€žnach allen Stufenâ€œ.
const aboAnzeige = (z: { provider: string; model: string }) => ({ 'claude-code': 'Claude Abo', github_copilot: 'GitHub Copilot', 'gemini-cli': 'Gemini Abo' } as Record<string, string>)[z.provider] + ', ' + z.model;
const lauf = async (rolle: string, f: (zug: { provider: string; model: string } | null) => Promise<any>, melden: (t: string) => void, merk?: (e: { rolle: string; abo: string | null; rueckfall: boolean; nachZugang?: boolean; t: number }) => void) => {
  const auswahl = zugang.parse(db.getSetting('zugang'));
  const pos = zugang.posOf(zugang.parsePos(db.getSetting('zugangPos')), rolle, 99);
  const zg = zugang.fuer(rolle, auswahl);
  if (!zg || pos <= 0) {
    merk?.({ rolle, abo: zg ? aboAnzeige(zg) : null, rueckfall: false, t: Date.now() });
    const x = await f(zg);
    if (!zg || x.json || x.res.timedOut || x.res.stalled) return x;
    const grund = zugang.aboFehler(String(x.res.out || '') + '\n' + String(x.res.err || ''));
    if (!grund) return x;
    zugang.sperren(rolle, 60, grund);
    console.log('Abo ' + rolle + ' nicht erreichbar (' + grund + '), Schritt lÃ¤uft Ã¼ber LiteLLM: ' + rollen.anzeigeName('rolle-' + rolle));
    melden('âš  Abo bei ' + rollen.anzeigeName('rolle-' + rolle) + ': ' + grund + '. Dieser Schritt lÃ¤uft jetzt mit den ZugÃ¤ngen der Rolle, das Abo wird 60 Minuten Ã¼bergangen.');
    merk?.({ rolle, abo: null, rueckfall: true, t: Date.now() });
    return f(null);
  }
  // Abo steht hinter den ZugÃ¤ngen: erst die LiteLLM Kette, bei Ausfall aller Stufen das Abo
  merk?.({ rolle, abo: null, rueckfall: false, t: Date.now() });
  const x = await f(null);
  if (x.json || x.res.timedOut || x.res.stalled) return x;
  const grund = zugang.llAusfall(String(x.res.out || '') + '\n' + String(x.res.err || ''));
  if (!grund) return x;
  const zg2 = zugang.fuer(rolle, auswahl);
  if (!zg2) return x;
  melden('âš  ZugÃ¤nge bei ' + rollen.anzeigeName('rolle-' + rolle) + ': ' + grund + '. Dieser Schritt lÃ¤uft jetzt Ã¼ber das Abo (' + aboAnzeige(zg2) + ').');
  merk?.({ rolle, abo: aboAnzeige(zg2), rueckfall: false, nachZugang: true, t: Date.now() });
  return f(zg2);
};
// Markiert an jedem Zugang einer Rolle, ob das Modell Geld kostet: Abrechnungsart des Kontos und, bei OpenRouter, der zwischengespeicherte Katalog. // Es wird nichts nachgeladen, damit die Einstellungen schnell bleiben.
function preisMerker(v: any) {
  let or: any = null; try { or = JSON.parse(db.getSetting('orMeta') || 'null'); } catch { or = null; }
  const models: Record<string, any> = or?.models || {};
  for (const r of v.roles || []) for (const ac of r.accesses || []) {
    const konto = (v.accounts || []).find((x: any) => x.keyEnv === ac.keyEnv) || {};
    const prov = String(ac.provider || '');
    const id = prov.startsWith('host:') ? String(ac.model).replace(/^openai\//, '') : String(ac.model).slice(prov.length + 1);
    const om = prov === 'openrouter' ? models[id] : undefined;
    const preis = om ? Number(om.pin) > 0 || Number(om.pout) > 0 : null;
    if (konto.billing === 'guthaben' || konto.billing === 'bezahlt') { ac.kosten = konto.billing; ac.kostet = true; }
    else if (konto.billing === 'abo') { ac.kosten = 'abo'; ac.kostet = false; }
    else if (preis === true) { ac.kosten = 'bezahlt'; ac.kostet = true; }
    else if (preis === false) { ac.kosten = 'frei'; ac.kostet = false; }
    else { ac.kosten = ''; ac.kostet = false; }
  }
  return v;
}
// Guthaben automatisch abfragen: je Konto mit bezahltem SchlÃ¼ssel hÃ¶chstens ein Abruf alle 300 Sekunden. // Der SchlÃ¼ssel wird nur gelesen und geht ausschlieÃŸlich an den Anbieter; Fehler bleiben still.
const LIVE_TAKT = 300_000;
let liveRun: Promise<void> | null = null;
const liveVersuche = new Map<string, number>();
const creditsOf = (meta: ll.Meta) => { const c: Record<string, { since?: string } | undefined> = {}; for (const [k, a] of Object.entries(meta.accounts || {})) c[k] = a.credit; return c; };
// Eigene Preise je Konto und Modell, damit die Kostenschaetzung lokal rechnet (siehe usage.usageView).
const preiseOf = (meta: ll.Meta) => { const p: Record<string, Record<string, { pin: number; pout: number }> | undefined> = {}; for (const [k, a] of Object.entries(meta.accounts || {})) if (a.preise) p[k] = a.preise; return p; };
// Die Nutzungszahlen werden fÃ¼r die SchÃ¤tzung gebraucht, aber hÃ¶chstens alle zehn Sekunden neu gelesen.
let uvKurz: { at: number; wert: any } | null = null;
function usageKurz(meta: ll.Meta) {
  if (!uvKurz || Date.now() - uvKurz.at > 10_000) uvKurz = { at: Date.now(), wert: usage.usageView(llDir(), creditsOf(meta), preiseOf(meta)) };
  return uvKurz.wert;
}
async function refreshLive(): Promise<void> {
  if (liveRun) return liveRun;
  liveRun = (async () => {
    const dir = llDir(); const meta = llMeta(); const v: any = ll.configView(dir, meta); if (!v.ok) return;
    const now = Date.now();
    const faellig = (v.accounts || []).filter((a: any) => a.paid && guthaben.unterstuetzt(a.provider) && now - (liveVersuche.get(a.keyEnv) || 0) >= LIVE_TAKT);
    if (!faellig.length) return;
    const treffer = (await Promise.all(faellig.map(async (a: any) => {
      liveVersuche.set(a.keyEnv, now);
      try {
        const key = ll.readEnvValue(dir, a.keyEnv); if (!key) return null;
        const g = await guthaben.fetchBalance(a.provider, a.apiBase, key);
        return g ? { env: a.keyEnv as string, live: { at: g.at, provider: a.provider, remaining: g.remaining, currency: g.currency } as ll.GuthabenLive } : null;
      } catch { return null; } // Netzfehler, 401 oder 429: der letzte gespeicherte Wert bleibt stehen
    }))).filter(Boolean) as { env: string; live: ll.GuthabenLive }[];
    if (!treffer.length) return;
    const m = llMeta(); let neu = false;
    for (const t of treffer) { const acc = ((m.accounts ||= {})[t.env] ||= {}); if (JSON.stringify(acc.live) !== JSON.stringify(t.live)) { acc.live = t.live; neu = true; } }
    if (neu) llSaveMeta(m);
  })().catch(() => { /* still */ }).finally(() => { liveRun = null; });
  return liveRun;
}
// Fehlt ein abgerufener Wert, gilt die lokale SchÃ¤tzung aus Startbetrag und seitdem gezÃ¤hlten Kosten.
function liveFuellen(v: any, meta: ll.Meta) {
  const offen = (v.accounts || []).filter((a: any) => !a.live && a.credit);
  if (!offen.length) return;
  let uv: any = null; try { uv = usageKurz(meta); } catch { uv = null; }
  for (const a of offen) {
    const s = guthaben.schaetzung(a.credit, uv?.accounts?.[a.keyEnv]?.spentSince ?? null);
    if (s) a.live = { ...s, provider: a.provider, geschaetzt: true };
  }
}
const llView = async (withUp = true) => {
  const meta = llMeta(); const v: any = ll.configView(llDir(), meta);
  if (v.ok) { const reg = rollenRegister(v.roles.map((r: any) => r.name)); v.roles = v.roles.map((r: any) => ({ ...r, ...reg[r.name] })); }
  // Beim Aufbau der Ansicht auffrischen, aber nie lÃ¤nger als drei Sekunden darauf warten.
  if (v.ok) { await Promise.race([refreshLive(), new Promise((r) => setTimeout(r, 3000))]); const m2 = llMeta(); for (const a of v.accounts || []) a.live = m2.accounts?.[a.keyEnv]?.live || a.live || null; liveFuellen(v, m2); }
  if (v.ok && withUp) { try { const r = await fetch(ll.LITELLM_URL + '/health/liveliness', { signal: AbortSignal.timeout(2500) }); v.up = r.ok; } catch { v.up = false; } }
  if (v.ok) preisMerker(v);
  return v;
};
const templatePath = () => db.getSetting('agentsTemplate') || path.join(BASE_FOLDER, '_vorlage', '.goose-agents');
// Das Token bleibt Ã¼ber Neustarts gleich, sonst verlieren offene Fenster die Verbindung. Bei der Freigabe im Netz ersetzt eine Anmeldung es.
const TOKEN = (() => { let t = db.getSetting('appToken'); if (!t || !/^[0-9a-f]{48}$/.test(t)) { t = crypto.randomBytes(24).toString('hex'); db.setSetting('appToken', t); } return t; })();
// Wo die Oberfläche liegt; die Auslieferung selbst steht in statisch.ts.
const ORTE = { dist: DIST, ansichten: ANSICHTEN, token: TOKEN };
// Heimnetz: Der Server hoert auf allen Schnittstellen, damit die Oberflaeche auch von anderen Geraeten im Haus erreichbar ist.
// Erlaubt bleiben localhost und blanke IP-Adressen mit der richtigen Nummer; fremde Domainnamen bleiben gesperrt (Schutz gegen DNS Rebinding).
const LAN = process.env.GOOSE_LAN !== '0'; // GOOSE_LAN=0 startet wieder nur lokal
const PRIVAT = /^(?:localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|::1|fe80:[0-9a-f:]+)$/i;
const ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`]);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const adresseErlaubt = (h: string) => { const m = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(h || ''); if (!m || Number(m[2]) !== PORT) return false; return PRIVAT.test(m[1].replace(/^\[|\]$/g, '')); };
// Zus?tzliche Namen, etwa der Tailscale Name hinter ?tailscale serve? (HTTPS ohne Portangabe). Nur exakt genannte Namen.
for (const n of (process.env.GOOSE_HOSTS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean)) { HOSTS.add(n); ORIGINS.add('https://' + n); }
const hostErlaubt = (h: string) => HOSTS.has(h) || adresseErlaubt(h);
const originErlaubt = (o: string) => ORIGINS.has(o) || (o.startsWith('http://') && adresseErlaubt(o.slice(7)));
const lanAdressen = () => Object.values(os.networkInterfaces()).reduce<string[]>((alle, liste) => { for (const a of liste || []) if (a.family === 'IPv4' && !a.internal) alle.push(a.address); return alle; }, []);

const goose = new GooseAdapter({ bin: GOOSE_BIN, cwd: LOOSE_FOLDER, clientName: 'goose-webui' });

// ---------- Laufzeitzustand je Chat (nicht gespeichert) ----------
export type Rueckfrage = { id: string; fragen: { id: string; frage: string; warum: string; optionen: { id: string; text: string; empfohlen: boolean }[] }[] };
// Grafische Rückfrage im Arbeitsverlauf: eine Karte mit Knöpfen statt einer Aufforderung, es einzutippen.
export type Aktion = { id: string; titel: string; text: string; optionen: { id: 'weiter' | 'neu' | 'anhalten'; text: string; empfohlen?: boolean }[]; frei?: boolean; platzhalter?: string };
// Die letzte eigene Nachricht im Arbeitsverlauf: was der Nutzer zuletzt geschrieben hat, wann es kam, an welches // Vorhaben es geheftet wurde und ob der Ablauf es aufgreift. Nur Anzeige über dem Eingabefeld, kein Verlauf.
export type LetzteEingabe = {
  text: string; ts: number; vorhaben: string | null;
  status: 'aufgenommen' | 'notiert' | 'antwort' | 'revision' | 'wartet' | 'unterwegs' | 'unbekannt';
  hinweis: string;
};
type Live = {
  rueckfrage?: Rueckfrage | null;
  aktion?: Aktion | null;
  letzteEingabe?: LetzteEingabe | null;
  loaded: boolean; loading: Promise<void> | null; events: any[];
  runId: string | null; prompting: boolean; promptStart: number; waitMs: number; waitSince: number; // Wartezeit auf Nutzerentscheidungen im laufenden Prompt
  permission: { rid: string; toolCall: any; options: any[] } | null;
  recipeParams: { rid: string; parameters: any[] } | null;
  configOptions: any[]; modes: any; usage: { used: number; size: number } | null; error: string | null;
  // Unterbrochen: gesetzt, wenn ein Neustart den Durchgang abgerissen hat, ohne ihn selbst fortzusetzen.
  unterbrochen?: { art: string; at: string; titel: string } | null;
  // Kontextstand fuer die Anzeige: wie voll ist das Fenster, wann greift die Komprimierung.
  kontext?: KontextStand | null;
};
type KontextStand = {
  used: number; schwelle: number; limit: number; anteil: number; summary: number;
  komp?: { von: number; auf: number; at: number } | null;
  pending?: boolean;
  // Seit wann Goose zusammenfasst (ms). Die Anzeige haelt sich nur die ersten 90 Sekunden daran.
  pendingSeit?: number;
};
const live = new Map<string, Live>();

// Werkzeugpaar-Zusammenfassung umschalten. Die Umgebungsvariable wirkt ab dem naechsten Start eines Goose Prozesses.
// Laeuft gerade ein Chat, wird der Goose Prozess nicht unter der Hand ersetzt; der Neustart wartet bis der Lauf endet.
let werkzeugpaarNeustart = false;
function werkzeugpaarUmstellen(wert: boolean) {
  db.setSetting('gooseToolPair', wert ? 'on' : 'off');
  werkzeugpaar.umgebungAnwenden(db);
  if (laeuftEinChat()) { werkzeugpaarNeustart = true; return; }
  werkzeugpaarNeustart = false;
  void goose.neustart().catch((e) => console.error('Goose Neustart nach Einstellung gescheitert:', e?.message || e));
}
function laeuftEinChat(): boolean {
  for (const l of live.values()) if (l.prompting || l.runId) return true;
  return false;
}
// Nach dem Ende eines Laufs den aufgeschobenen Neustart nachholen, damit die Einstellung nicht haengen bleibt.
function werkzeugpaarNachziehen() {
  if (!werkzeugpaarNeustart || laeuftEinChat()) return;
  werkzeugpaarNeustart = false;
  setTimeout(() => { void goose.neustart().catch((e) => console.error('Goose Neustart nach Einstellung gescheitert:', e?.message || e)); }, 1500);
}

// Ohne Rueckfragen: der Agent entscheidet alle Fragen selbst, statt anzuhalten. Der fruehere Schalter // «Rueckfragen als Karte» (karten) wird weiter gelesen, damit eine bestehende Einstellung erhalten bleibt.
const ohneFragenAn = () => { const n = db.getSetting('ohneRueckfragen'); return n !== null ? n === 'on' : db.getSetting('karten') === 'off'; };
// Anstupshelfer: nach einem Verbindungsverlust oder Neustart den Chat von selbst wieder anstossen. Das war frueher
// der halbe Automodus; der Hauptschalter entfaellt, weil jeder Punkt einzeln einstellbar ist.
const stupsAn = () => db.getSetting('stups') !== 'off';
// Anteil des Kontextfensters, ab dem Goose den Verlauf zusammenfasst (Werkseinstellung 0,8). Der Wert wird
// beim Verbinden aus der Goose-Konfiguration gelesen, damit die Anzeige dieselbe Grenze zeigt wie Goose selbst.
let COMPACT_ANTEIL = 0.8;
// Wann zuletzt der Kontextstand eines Chats bei Goose abgefragt wurde. Die Abfrage ist keine
// Modellanfrage, sondern nur eine Auskunft; sie wird waehrend eines Durchgangs gedrosselt.
const kontextTakt = new Map<string, number>();
// Goose meldet "Zusammenfassung laeuft" ueber autoCompactionPending. In seltenen Faellen bleibt das
// Kennzeichen stehen, ohne dass der Kontext kleiner wird (Chat "Dock.tsx": acht Versuche in einer Minute,
// Kontext blieb bei rund 48.000 Tokens). Deshalb gilt eine Zusammenfassung nur 90 Sekunden lang als
// laufend; danach verschwindet die Anzeige, bis Goose das Kennzeichen einmal zuruecknimmt.
const KOMP_ANZEIGE_MS = 90 * 1000;
const kompPhase = new Map<string, { seit: number; gedeckelt: boolean; gemeldet?: boolean; letzteUsed?: number }>();
const kontextOffen = new Set<string>();
let ghLogin: { status: string; code: string; url: string; error: string } = { status: 'idle', code: '', url: '', error: '' };
let login: { status: string; code: string; url: string; error: string; at: number } = { status: 'idle', code: '', url: '', error: '', at: 0 };
const bySession = new Map<string, string>();
const MAX_EVENTS = 5000;
// Die Grenze zaehlt Ereignisse, nicht Nachrichten. Denkstuecke kommen tokenweise herein und wuerden sonst den
// ganzen Verlauf verdraengen: im Chat waeren dann nur noch Denkprozesse zu sehen und keine Nachrichten mehr.
// Deshalb fallen zuerst die aeltesten Denkstuecke weg; Nachrichten und Werkzeuge bleiben so lange wie moeglich.
const MAX_THOUGHTS = 1200;
function trimEvents(ev: any[]) {
  const istDenken = (e: any) => e?.sessionUpdate === 'agent_thought_chunk';
  let denken = 0; for (const e of ev) if (istDenken(e)) denken++;
  if (ev.length <= MAX_EVENTS && denken <= MAX_THOUGHTS) return;
  const andere = ev.length - denken;
  let behalten = Math.min(denken, MAX_THOUGHTS);
  if (andere + behalten > MAX_EVENTS) behalten = Math.max(0, MAX_EVENTS - andere);
  let weg = denken - behalten;
  const neu: any[] = [];
  for (const e of ev) { if (weg > 0 && istDenken(e)) { weg--; continue; } neu.push(e); }
  if (neu.length > MAX_EVENTS) neu.splice(0, neu.length - MAX_EVENTS);
  ev.splice(0, ev.length, ...neu);
}
let recipes: any[] = [];
let creatingChat: string | null = null;
const creatingIds = new Set<string>(); // Chats, deren Sitzung gerade angelegt wird (nur dann gilt "creating")
let createQueue: Promise<void> = Promise.resolve();

for (const c of db.chats()) if (c.session_id) bySession.set(c.session_id, c.id);

function L(chatId: string): Live {
  let l = live.get(chatId);
  if (!l) {
    l = { loaded: false, loading: null, events: [], runId: null, prompting: false, promptStart: 0, waitMs: 0, waitSince: 0, permission: null, recipeParams: null, configOptions: [], modes: null, usage: null, error: null };
    live.set(chatId, l);
  }
  return l;
}

function statusOf(c: Chat): string {
  const l = live.get(c.id);
  if (l && (l.permission || l.recipeParams || l.rueckfrage)) return 'approval';
  if (l && (l.prompting || l.runId)) return 'run';
  if (c.outcome && c.outcome_seq > c.seen_seq) return c.outcome; // done | error, ungesehen
  return 'idle';
}
function chatView(c: Chat) {
  const l = live.get(c.id);
  return { ...c, status: statusOf(c), running: !!(l && (l.prompting || l.runId)), creating: !c.session_id && !(l && l.error) && !ablaufChats.has(c.id) && creatingIds.has(c.id), verlauf: ablaufChats.has(c.id), eigenerZweig: /\.wt[\\/]chat-[^\\/]+[\\/]?$/.test(String(c.folder || '')), lauf: isRunChat(c) ? Number(/^Nr\. (\d+)/.exec(c.title)![1]) : null };
}
function liveView(chatId: string) {
  const l = L(chatId);
  return {
    permission: l.permission && { rid: l.permission.rid, toolCall: l.permission.toolCall, options: l.permission.options },
    recipeParams: l.recipeParams, rueckfrage: l.rueckfrage || null, aktion: l.aktion || null, configOptions: l.configOptions, modes: l.modes, usage: l.usage, error: l.error,
    unterbrochen: l.unterbrochen || null, kontext: l.kontext || null,
    letzteEingabe: l.letzteEingabe || null,
    promptStart: l.prompting ? l.promptStart : 0
  };
}

// Kontextstand eines Chats bei Goose abfragen (kein Modellaufruf, nur eine Auskunft): Gesamtgroesse des // Kontexts, Fenstergroesse und wie gross die Zusammenfassung nach einer Komprimierung ist.
async function kontextAuffrischen(chatId: string) {
  const c = db.chat(chatId);
  if (!c || !c.session_id || String(goose.status) !== 'ready') return;
  try {
    const r: any = await goose.contextReport(c.session_id);
    const l = L(chatId);
    const limit = Number(r?.model?.contextLimit) || l.kontext?.limit || 0;
    const segs: any[] = Array.isArray(r?.segments) ? r.segments : [];
    const summe = segs.filter((s) => s && s.category === 'compaction_summary').reduce((a, s) => a + (Number(s.tokens) || 0), 0);
    // Laeuft gerade eine Zusammenfassung? Zeitpunkt des Beginns merken, nicht bei jeder Abfrage erneuern.
    const laeuft = !!r?.autoCompactionPending;
    let phase = kompPhase.get(chatId);
    if (!laeuft) { kompPhase.delete(chatId); phase = undefined; }
    else if (!phase) { phase = { seit: Date.now(), gedeckelt: false }; kompPhase.set(chatId, phase); }
    else {
      // Bewegt sich der Kontextstand, arbeitet Goose noch (grosse Verlaeufe werden in Abschnitten // zusammengefasst). Dann beginnt die 90-Sekunden-Frist von vorn, statt die Anzeige abzuschalten.
      const jetztUsed = Number(r?.totalTokens) || 0;
      const bewegt = phase.letzteUsed != null && Math.abs(jetztUsed - phase.letzteUsed) > 1000;
      if (bewegt) phase.seit = Date.now();
      else if (!phase.gedeckelt && Date.now() - phase.seit > KOMP_ANZEIGE_MS) phase.gedeckelt = true;
      phase.letzteUsed = jetztUsed;
    }
    l.kontext = {
      used: Number(r?.totalTokens) || l.usage?.used || 0,
      schwelle: limit ? Math.round(limit * COMPACT_ANTEIL) : 0,
      limit, anteil: COMPACT_ANTEIL, summary: summe,
      komp: l.kontext?.komp || null,
      pending: laeuft && !!phase && !phase.gedeckelt,
      pendingSeit: laeuft && phase ? phase.seit : 0
    };
    if (phase && phase.gedeckelt && !phase.gemeldet) {
      phase.gemeldet = true;
      console.log('Zusammenfassen seit ' + Math.round((Date.now() - phase.seit) / 1000) + ' s ohne Verkleinerung, Anzeige ausgeblendet (' + (c.title || chatId) + ')');
    }
    pushChat(chatId);
  } catch { /* ohne Auskunft bleibt der letzte Stand stehen */ }
}

// ---------- Server Sent Events ----------
const clients = new Set<http.ServerResponse>();
function broadcast(msg: unknown) { const s = `data: ${JSON.stringify(msg)}\n\n`; for (const r of clients) r.write(s); }
function pushChat(chatId: string) { const c = db.chat(chatId); if (c) broadcast({ type: 'chat', chat: chatView(c), live: liveView(chatId) }); }
// Stand der laufenden Installation: die stand.json schreibt der Einspieler (Commit, Betreff, fortlaufende Nummer)
// Zu einem Commit den Chat und das Projekt finden, in dem der Chat damals war. Chat-Zweig chat/<kurz>: der Chat mit dem Worktree .wt/chat-<kurz>;
// Hauptzweig: der Chat, der zur Commitzeit gearbeitet hat. Die Abnahme dieses Projekts zeigt den Eintrag, nicht die des Repositories.
function chatZuCommit(zweig: string | null, zeitMs: number): { chat: string; titel: string; projekt: { id: string; folder: string } } | null {
  let c: Chat | undefined;
  if (zweig) { const kurz = zweig.replace(/^chat\//, ''); c = db.chats().find((x) => new RegExp('chat-' + kurz.replace(/[^\w-]/g, '') + '[\\\\/]?$').test(String(x.folder || ''))); }
  else { const id = chatfenster.zuordnen(zeitMs); if (id) c = db.chat(id); }
  const p = c && c.project_id ? db.project(c.project_id) : null;
  return c && p ? { chat: c.id, titel: c.title, projekt: { id: p.id, folder: p.folder } } : null;
}
function standInfo() { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'stand.json'), 'utf8')); } catch { return null; } }
function gooseState() { return { status: goose.status, version: goose.version, tested: TESTED_GOOSE_VERSION, mismatch: goose.versionMismatch, error: goose.lastError, bin: GOOSE_BIN }; }

// ---------- Ereignisse von Goose ----------
goose.on('status', () => broadcast({ type: 'goose', goose: gooseState() }));
goose.on('ready', async () => {
  // Ab welchem Anteil des Fensters Goose zusammenfasst: dieselbe Zahl zeigt die Anzeige im Chat an.
  try { const v = await goose.configRead('autoCompactThreshold'); const n = Number(v?.value); if (Number.isFinite(n) && n > 0 && n <= 1) COMPACT_ANTEIL = n; } catch { /* Werkseinstellung gilt */ }
  try { recipes = (await goose.recipes()).recipes || []; } catch { recipes = []; }
  broadcast({ type: 'recipes', recipes: recipeView() });
});
goose.on('down', () => {
  // Alle Sitzungen gehoeren zum beendeten Prozess und muessen nach dem Neustart neu geladen werden.
  for (const [id, l] of live) { l.loaded = false; l.loading = null; l.prompting = false; l.runId = null; l.permission = null; l.recipeParams = null; l.rueckfrage = null; pushChat(id); }
});
// ---------- Subagenten ----------
// Ein delegate Aufruf nennt die Sitzung des Subagenten in _meta. Ereignisse dieser Sitzung werden je Subagent gesammelt.
type Sub = { model?: string; sid: string; chatId: string; toolCallId: string; title: string; events: any[]; loaded: boolean; loading: Promise<void> | null; firstTs: number; lastTs: number };
const subs = new Map<string, Sub>();
const orphans = new Map<string, any[]>(); // Ereignisse fremder Sitzungen, bevor die Zuordnung bekannt ist
function findSubId(o: any, depth = 0): string | null {
  if (!o || typeof o !== 'object' || depth > 6) return null;
  for (const [k, v] of Object.entries(o)) {
    if (k === 'subagentSessionId' && typeof v === 'string') return v;
    const r = findSubId(v, depth + 1); if (r) return r;
  }
  return null;
}
function registerSub(chatId: string, u: any) {
  const sid = findSubId(u);
  if (!sid) return;
  let s = subs.get(sid);
  if (!s) {
    const call = u.rawInput ? u : (live.get(chatId)?.events || []).find((e: any) => e.sessionUpdate === 'tool_call' && e.toolCallId === u.toolCallId) || u;
    const inp = call.rawInput || {};
    const role = /Â·\s*(\S+)/.exec(String(call.title || ''))?.[1] || '';
    const title = (role ? role.charAt(0).toUpperCase() + role.slice(1) + (inp.instructions || inp.task ? ': ' : '') : '') + String(inp.instructions || inp.task || inp.prompt || (role ? '' : call.title) || 'Subagent').split(/\n/)[0].slice(0, 120);
    s = { sid, chatId, toolCallId: u.toolCallId || '', title, events: [], loaded: false, loading: null, firstTs: Date.now(), lastTs: Date.now() };
    subs.set(sid, s);
    const o = orphans.get(sid); if (o) { s.events.push(...o); orphans.delete(sid); }
    broadcast({ type: 'subs', chatId });
  } else if (u.toolCallId && !s.toolCallId) s.toolCallId = u.toolCallId;
}
function subList(chatId: string) {
  return [...subs.values()].filter((s) => s.chatId === chatId).map((s) => ({ role: /^([A-Za-zÃ„Ã–ÃœÃ¤Ã¶Ã¼]+)(:|$)/.exec(s.title)?.[1] || '', sid: s.sid, toolCallId: s.toolCallId, title: s.title, model: s.model || null, n: s.events.length, lastTs: s.lastTs }));
}

goose.on('update', (sessionId: string, u: any) => {
  const chatId = bySession.get(sessionId);
  if (!chatId) {
    const sub = subs.get(sessionId);
    if (!sub) { const o = orphans.get(sessionId) || []; if (o.length < 2000) { u.ts = Date.now(); o.push(u); orphans.set(sessionId, o); } if (orphans.size > 50) orphans.delete(orphans.keys().next().value!); return; }
    if (['session_info_update', 'usage_update', 'config_option_update', 'current_mode_update', 'available_commands_update'].includes(u.sessionUpdate)) return;
    if (!sub.loading) { u.ts = Date.now(); sub.lastTs = u.ts; }
    const rm = u._meta?.goose?.inference?.requestedModel; if (rm) sub.model = rm;
    sub.events.push(u);
    trimEvents(sub.events);
    if (!sub.loading) broadcast({ type: 'subevent', chatId: sub.chatId, sid: sessionId, ev: u });
    return;
  }
  const l = L(chatId);
  const k = u.sessionUpdate;
  if (k === 'session_info_update') {
    const run = u._meta?.goose?.activeRunId ?? null;
    if (run !== l.runId) { l.runId = run; pushChat(chatId); }
    return;
  }
  if (k === 'usage_update') {
    const alt = l.usage ? l.usage.used : 0;
    l.usage = { used: u.used, size: u.size };
    const limit = l.kontext?.limit || Number(u.size) || 0;
    if (!l.kontext) l.kontext = { used: u.used, schwelle: Math.round(limit * COMPACT_ANTEIL), limit, anteil: COMPACT_ANTEIL, summary: 0, komp: null };
    l.kontext.used = u.used;
    // Ein Sprung nach unten mitten im Verlauf heisst: Goose hat den Verlauf zusammengefasst.
    if (alt > 20000 && u.used > 0 && u.used < alt * 0.7) {
      l.kontext.komp = { von: alt, auf: u.used, at: Date.now() };
      console.log('Kontext komprimiert: ' + alt + ' -> ' + u.used + ' Tokens (' + (db.chat(chatId)?.title || chatId) + ')');
      void kontextAuffrischen(chatId);
    }
    broadcast({ type: 'usage', chatId, usage: l.usage, kontext: l.kontext || null });
    // Ob Goose gerade zusammenfasst, sagt nur context/report (autoCompactionPending); ein eigenes
    // Ereignis dafuer gibt es nicht. Deshalb waehrend eines Durchgangs gedrosselt nachfragen:
    // alle 6 Sekunden, waehrend des Zusammenfassens alle 2 Sekunden. So kann die Anzeige den
    // Fortschritt nur dann zeigen, wenn wirklich zusammengefasst wird.
    const jetzt = Date.now();
    const takt = l.kontext.pending ? 2000 : 6000;
    if (l.prompting && !kontextOffen.has(chatId) && jetzt - (kontextTakt.get(chatId) || 0) >= takt) {
      kontextTakt.set(chatId, jetzt); kontextOffen.add(chatId);
      void kontextAuffrischen(chatId).finally(() => kontextOffen.delete(chatId));
    }
    return;
  }
  if (k === 'config_option_update') { l.configOptions = u.configOptions || []; pushChat(chatId); return; }
  if (k === 'current_mode_update') { if (l.modes) l.modes.currentModeId = u.currentModeId; pushChat(chatId); return; }
  if (k === 'available_commands_update') return;
  if (k === 'tool_call' || k === 'tool_call_update') registerSub(chatId, u);
  // Eine nachgeschobene Nachricht (steer) traegt merkeSteuerung schon selbst ein; Goesses spaetere Rueckmeldung // bleibt draussen, damit die Nachricht nicht doppelt im Verlauf steht (siehe server/steuerung.ts).
  if (steuerung.uebernehmen(steuerUmgebung, chatId, u)) return;
  if (!l.loading) u.ts = Date.now(); // beim Laden gilt der Goose Zeitstempel, nicht die Ladezeit
  l.events.push(u);
  trimEvents(l.events);
  broadcast({ type: 'event', chatId, ev: u });
});
goose.on('agentRequest', (r: AgentRequest) => {
  const sid = r.params?.sessionId as string;
  let chatId = bySession.get(sid);
  if (!chatId && creatingChat) { chatId = creatingChat; bySession.set(sid, chatId); } // Rezeptparameter kommen waehrend session/new
  if (!chatId) { if (r.method === 'permission') goose.answerPermission(r.rid, 'reject_once'); else goose.answerRecipeParams(r.rid, null); return; }
  const l = L(chatId);
  if (r.method === 'permission') { l.permission = { rid: r.rid, toolCall: r.params.toolCall, options: r.params.options || [] }; if (!l.waitSince) l.waitSince = Date.now(); }
  else {
    // LÃ¤ufe der Vorhabenliste beantworten die Rezeptparameter selbst (repo, auftrag, kurzname)
    const auto = (l as any).autoParams as Record<string, string> | undefined;
    if (auto) {
      const values: Record<string, string> = {}; for (const prm of (r.params.parameters || []) as any[]) values[prm.key] = auto[prm.key] ?? prm.default ?? '';
      goose.answerRecipeParams(r.rid, values); (l as any).recipeValues = values; (l as any).autoParams = undefined;
    } else l.recipeParams = { rid: r.rid, parameters: r.params.parameters || [] };
  }
  pushChat(chatId);
});

function recipeView() { return recipes.map((r: any) => ({ id: r.id, title: r.recipe?.title, description: r.recipe?.description, parameters: r.recipe?.parameters || [] })); }
function defaultRecipeId(): string | null {
  const r = recipes.find((x: any) => /orchestrator/i.test(x.recipe?.title || ''));
  return r ? r.id : null;
}

// ---------- Aktionen ----------
async function ensureLoaded(c: Chat) {
  const l = L(c.id);
  if (ablaufChats.has(c.id)) { loadVerlauf(c.id); return; }
  if (l.loaded || !c.session_id) return;
  if (l.loading) return l.loading;
  l.loading = (async () => {
    l.events = [];
    try {
      const r = await goose.loadSession(c.session_id!, c.folder);
      l.configOptions = r?.configOptions || [];
      l.modes = r?.modes || null;
      l.loaded = true;
      // Nach einem Schnitt: das Protokoll ist nur für die Maschine da, der alte Verlauf bleibt lesbar.
      const stueck = schnitt.letztes(c.id);
      if (stueck) {
        l.events = schnitt.ohneProtokoll(l.events, stueck.protokoll);
        const alt = schnitt.archiv(c.id);
        if (alt.length) l.events = [...alt, ...l.events];
      }
      l.error = null;
      void werkzeugeAnhaengen(c, c.session_id!);
      usageAnhaengen(c.id, l);
      void kontextAuffrischen(c.id);
      bilderAnhaengen(c.id, l);
    } catch (e: any) {
      l.error = 'Verlauf konnte nicht geladen werden: ' + e.message;
    } finally { l.loading = null; }
  })();
  return l.loading;
}

// Schnitt in einem Chat: Der Verlauf bis hierher wird gesichert und bleibt lesbar, ans Modell geht
// danach nur noch das Übergabeprotokoll. Der Chat bleibt derselbe, es entsteht kein neuer.
async function schnittMachen(chatId: string, protokoll: string): Promise<{ nr: number; alt: number }> {
  const c = db.chat(chatId);
  if (!c) throw httpError(404, 'Diesen Chat gibt es nicht');
  if (goose.status !== 'ready' || !c.session_id) throw httpError(409, 'Der Chat ist gerade nicht verbunden. Bitte später noch einmal.');
  await ensureLoaded(c);
  const l = L(chatId);
  const bisher = l.events.filter((e: any) => !e.alt && e.sessionUpdate !== '_schnitt');
  const alt = bisher.length;
  // Neue Sitzung mit dem Protokoll als einzigem Inhalt: das Modell sieht nichts mehr von davor.
  const exp = await goose.exportSession(c.session_id!);
  let data: any; try { data = JSON.parse(exp.data); } catch { throw httpError(502, 'Der Export von Goose ist nicht lesbar'); }
  // Eine Nachricht von Goose braucht id, created (Millisekunden), metadata und die Inhaltsteile. Fehlt eines,
  // nimmt der Import die Datei nicht an; darum wird die Form hier genau so gebaut, wie Goose sie exportiert.
  data.conversation = [{
    id: crypto.randomUUID(),
    role: 'user',
    created: Date.now(),
    metadata: { userVisible: true, agentVisible: true },
    content: [{ type: 'text', text: protokoll }],
  }];
  const imp = await goose.importSession(JSON.stringify(data));
  // Erst wenn der Import steht, wird der alte Verlauf abgelegt. Sonst bliebe eine Trennlinie fuer einen
  // Schnitt stehen, der gar nicht stattgefunden hat.
  let nr = schnitt.anzahl(chatId) + 1;
  try { nr = schnitt.ablegen(chatId, bisher, protokoll); } catch { /* der Schnitt gilt trotzdem, nur das Archiv fehlt */ }
  bySession.set(imp.sessionId, chatId);
  db.setSession(chatId, imp.sessionId);
  try { await goose.rename(imp.sessionId, c.title); } catch { /* der Titel steht auch in der App */ }
  l.loaded = false; l.events = []; l.error = null;
  const frisch = db.chat(chatId)!;
  await ensureLoaded(frisch).catch(() => undefined); // laedt Protokoll und haengt den Werkzeugserver wieder an
  pushChat(chatId);
  broadcast({ type: 'reload-chat', chatId });
  return { nr, alt };
}

// Werkzeugserver eines Chats an die Sitzung haengen. Der Schluessel steht in den Einstellungen, also ueberlebt die
// Zuordnung einen Neustart: beim naechsten Laden wird der Werkzeugserver wieder angehaengt, falls er fehlt.
async function werkzeugeAnhaengen(c: Chat, sessionId?: string) {
  const sid = sessionId || c.session_id;
  const b = chatwerkzeugeSchluessel.bereich(db, c.id);
  if (!b || !sid || goose.status !== 'ready') return;
  try {
    const r = await chatwerkzeugAnhaengen(goose, sid, b, 'http://127.0.0.1:' + PORT);
    if (r.startsWith('Fehler')) console.log('Chatwerkzeuge fuer ' + c.id + ' nicht angehaengt: ' + r);
  } catch (e: any) { console.log('Chatwerkzeuge fuer ' + c.id + ' nicht angehaengt: ' + String(e?.message || e)); }
}

function createChat(projectId: string | null, recipe: boolean, folderOverride?: string, inFolder?: string): Chat {
  const p = projectId ? db.project(projectId) : null;
  if (projectId && !p) throw httpError(404, 'Projekt nicht gefunden');
  let folder = p ? p.folder : LOOSE_FOLDER;
  if (p && inFolder) folder = inFolder; // Direktlauf der Vorhabenliste: Sitzung im Worktree des Vorhabens, Chat bleibt im Projekt
  if (!p && folderOverride) {
    folder = path.resolve(folderOverride);
    if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw httpError(400, 'Der Ordner existiert nicht');
  }
  let recipeId: string | null = null;
  if (recipe) {
    if (!p && folder === LOOSE_FOLDER) throw httpError(400, 'Ein Rezept braucht einen eigenen Ordner mit Git Repository');
    recipeId = (p && p.recipe_id) || defaultRecipeId();
    if (!recipeId) throw httpError(400, 'Kein Orchestrator Rezept in der Goose Rezeptbibliothek gefunden');
    // Nur ein Auftrag je Projekt: plan/state.json fuehrt genau einen.
    const busy = db.chats().find((c) => (p ? c.project_id === p.id : (!c.project_id && c.folder.toLowerCase() === folder.toLowerCase())) && c.recipe && (statusOf(c) === 'run' || statusOf(c) === 'approval' || (!c.session_id && !live.get(c.id)?.error)));
    if (busy) throw httpError(409, `In diesem Projekt lÃ¤uft bereits ein Auftrag im Chat â€ž${busy.title}â€œ`);
  }
  const c = db.addChat(projectId, recipe, folder);
  L(c.id);
  creatingIds.add(c.id);
  createQueue = createQueue.then(async () => {
    creatingChat = c.id;
    const l = L(c.id);
    try {
      const r = await goose.newSession(folder, recipeId ? { recipeId } : {});
      bySession.set(r.sessionId, c.id);
      db.setSession(c.id, r.sessionId);
      void werkzeugeAnhaengen(c, r.sessionId);
      l.configOptions = r.configOptions || [];
      l.modes = r.modes || null;
      l.loaded = true;
      const t = r._meta?.recipe?.title;
      const wunsch = (l as any).wunschTitel as string | undefined;
      if (wunsch) { try { await goose.rename(r.sessionId, wunsch); } catch { /* Titel bleibt in der App */ } db.setTitle(c.id, wunsch); }
      else if (t) db.setTitle(c.id, t);
      // Zuletzt gewÃ¤hlte Stufe gilt fÃ¼r neue Chats: einmal gesetzt, Ã¼berall der Standard
      const merk = db.getSetting('chatModel.global') || 'rolle-mittel'; // ohne eigene Wahl startet jeder neue Chat mit der Stufe Â«mittelÂ»
      const aktuell = (l.configOptions || []).find((o: any) => o.id === 'model')?.currentValue;
      if (!recipeId && !inFolder && merk && merk !== aktuell) { try { const rr = await goose.setConfigOption(r.sessionId, 'model', merk); l.configOptions = rr?.configOptions || l.configOptions; } catch { /* Standard von Goose bleibt */ } }
      // Wie Goose Desktop: den Startprompt des Rezepts mit den Parametern als erste Nachricht senden
      if (recipeId && (l as any).recipeValues) {
        const rec = recipes.find((x: any) => x.id === recipeId)?.recipe;
        const tpl = String(rec?.prompt || '').trim();
        if (tpl) {
          const vals: Record<string, string> = {};
          for (const prm of rec.parameters || []) vals[prm.key] = (l as any).recipeValues[prm.key] || prm.default || '';
          const text = tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_: string, k: string) => vals[k] ?? '');
          setTimeout(() => { const cc = db.chat(c.id); if (cc && cc.session_id && !L(c.id).prompting) runPrompt(cc, text); }, 300);
        }
      }
    } catch (e: any) {
      l.error = 'Chat konnte nicht angelegt werden: ' + e.message;
      db.setOutcome(c.id, 'error');
    } finally {
      l.recipeParams = null;
      creatingChat = null;
      creatingIds.delete(c.id);
      pushChat(c.id);
    }
  });
  return c;
}

// ---------- Projekte anlegen ----------
function run(cmd: string, args: string[], cwd: string, timeout = 30000): Promise<string> {
  // git darf nie auf eine Eingabe im Terminal warten, sonst hÃ¤ngt der Aufruf bis zum Timeout
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  return new Promise((resolve, reject) => execFile(cmd, args, { cwd, timeout, windowsHide: true, env }, (e, out, err) => {
    if (!e) return resolve(out.toString().trim());
    const fehler: any = new Error((err || e.message).toString().trim());
    // Manche Befehle (git merge-tree) melden ihr Ergebnis auf stdout und im Rueckgabewert, nicht auf stderr. // Darum bleiben Rueckgabewert und stdout am Fehler, damit die Aufrufer sie auswerten koennen.
    fehler.status = (e as any).code; fehler.stdout = out?.toString() || ''; fehler.stderr = err?.toString() || '';
    reject(fehler);
  }));
}
function slugOf(n: string) {
  return n.toLowerCase().replace(/Ã¤/g, 'ae').replace(/Ã¶/g, 'oe').replace(/Ã¼/g, 'ue').replace(/ÃŸ/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function excludeLines(folder: string, lines: string[]) {
  const file = path.join(folder, '.git', 'info', 'exclude');
  if (!fs.existsSync(path.join(folder, '.git'))) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const add = lines.filter((l) => !cur.split(/\r?\n/).includes(l));
  if (add.length) fs.appendFileSync(file, (cur && !cur.endsWith('\n') ? '\n' : '') + add.join('\n') + '\n');
}
async function gitInit(folder: string, fresh: boolean): Promise<string | null> {
  try {
    if (fs.existsSync(path.join(folder, '.git'))) return null;
    await run('git', ['init'], folder);
    if (fresh) {
      fs.writeFileSync(path.join(folder, '.gitignore'), 'node_modules/\n.env\nThumbs.db\n.DS_Store\n');
      await run('git', ['add', '.gitignore'], folder);
      const name = await run('git', ['config', 'user.name'], folder).catch(() => '');
      const ident = name ? [] : ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
      await run('git', [...ident, 'commit', '--allow-empty', '-m', 'Initialer Commit'], folder);
    }
    return null;
  } catch (e: any) { return 'git init ist fehlgeschlagen: ' + e.message; }
}
function setupAgents(folder: string): string | null {
  if (!fs.existsSync(templatePath()) || !fs.statSync(templatePath()).isDirectory()) return `Keine Vorlage unter ${templatePath()} gefunden, .goose-agents wurde nicht eingerichtet.`;
  try {
    const dest = path.join(folder, '.goose-agents');
    if (fs.existsSync(dest)) return null;
    fs.cpSync(templatePath(), dest, { recursive: true });
    excludeLines(folder, ['plan/', 'PLAN.md']);
    return null;
  } catch (e: any) { return 'Die Vorlage konnte nicht kopiert werden: ' + e.message; }
}
// Ordnerbrowser: Die OberflÃ¤che zeigt die Ordner dieses Rechners selbst an, es Ã¶ffnet sich kein Dialog des Betriebssystems. // Das funktioniert damit auch dann, wenn die App von einem anderen GerÃ¤t bedient wird.
const FS_HIDDEN = new Set(['$Recycle.Bin', 'System Volume Information', 'node_modules']);
function fsRoots(): string[] {
  if (process.platform !== 'win32') return ['/'];
  const out: string[] = [];
  for (let c = 65; c <= 90; c++) { const d = String.fromCharCode(c) + ':\\'; try { if (fs.existsSync(d)) out.push(d); } catch { /* Laufwerk nicht lesbar */ } }
  return out;
}
function fsList(input: string) {
  const p = path.resolve(input || os.homedir());
  let st: fs.Stats;
  try { st = fs.statSync(p); } catch { throw httpError(404, 'Ordner nicht gefunden: ' + p); }
  if (!st.isDirectory()) throw httpError(400, 'Das ist kein Ordner: ' + p);
  let list: fs.Dirent[];
  try { list = fs.readdirSync(p, { withFileTypes: true }); } catch (e: any) { throw httpError(403, 'Kein Zugriff auf ' + p + ': ' + e.code); }
  const entries = list.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !FS_HIDDEN.has(e.name)).map((e) => ({ name: e.name })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const up = path.dirname(p);
  return { path: p, parent: up === p ? null : up, roots: fsRoots(), home: os.homedir(), sep: path.sep, entries };
}
function fsMkdir(parent: string, name: string) {
  const n = name.trim();
  if (!n || /[\\/:*?"<>|]/.test(n) || n === '.' || n === '..') throw httpError(400, 'UngÃ¼ltiger Ordnername');
  const dir = path.join(path.resolve(parent), n);
  if (fs.existsSync(dir)) throw httpError(409, 'Den Ordner gibt es schon');
  try { fs.mkdirSync(dir); } catch (e: any) { throw httpError(500, 'Der Ordner konnte nicht angelegt werden: ' + e.code); }
  return dir;
}

function templateFiles(dir: string, base = dir, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) templateFiles(f, base, out); else out.push(path.relative(base, f).replace(/\\/g, '/'));
  }
  return out;
}
function settingsView() {
  const t = templatePath();
  let files: string[] = [];
  let exists = false;
  try { exists = fs.statSync(t).isDirectory(); if (exists) files = templateFiles(t).sort(); } catch { /* keine Vorlage */ }
  return { baseFolder: BASE_FOLDER, defaultBase: DEFAULT_BASE, looseFolder: LOOSE_FOLDER, defaultLoose: path.join(os.homedir(), 'GooseProjekte', '_lose'), template: { path: t, exists, files, custom: !!db.getSetting('agentsTemplate') }, gooseBin: GOOSE_BIN, autoMerge: db.getSetting('autoMerge') !== 'off', autoPush: db.getSetting('autoPush') === 'on', chatFach: chatstil.lesen(db).fach, chatLaenge: chatstil.lesen(db).laenge, berichtRegler: db.getSetting('berichtRegler') !== 'off', artefaktHinweis: chatstil.artefaktAn(db), ohneFragen: ohneFragenAn(), stups: stupsAn(), ueberwacher: db.getSetting('ueberwacher') === 'on', werkzeugpaar: werkzeugpaar.an(db), werkzeugpaarWartet: werkzeugpaarNeustart, backups: [] as string[] };
}

// ---------- Archivieren, LÃ¶schen, Verschieben ----------
function folderDeletable(folder: string): string | null {
  const f = path.resolve(folder);
  const parts = f.split(path.sep).filter(Boolean);
  if (parts.length < 3) return 'Dieser Ordner liegt zu nah an der Wurzel';
  const same = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  if (same(f, os.homedir()) || same(f, BASE_FOLDER) || same(f, LOOSE_FOLDER)) return 'Dieser Ordner ist ein Basisordner und wird nicht gelÃ¶scht';
  const inside = (a: string, b: string) => { const r = path.relative(b, a); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  if (inside(os.homedir(), f) || inside(BASE_FOLDER, f) || inside(LOOSE_FOLDER, f)) return 'In diesem Ordner liegt ein Basisordner';
  return null;
}
async function stopChat(c: Chat) {
  const l = live.get(c.id);
  if (c.session_id && l && (l.prompting || l.runId)) { try { goose.cancel(c.session_id); } catch { /* ignorieren */ } }
}
async function removeProject(p: ReturnType<typeof db.project> & {}, deleteFolder: boolean, confirmName: string) {
  if (deleteFolder) {
    if (confirmName.trim() !== p.name) throw httpError(400, 'Der Projektname stimmt nicht Ã¼berein');
    const bad = folderDeletable(p.folder);
    if (bad) throw httpError(400, bad);
    if (db.projects().some((o) => o.id !== p.id && (path.resolve(o.folder).toLowerCase() === path.resolve(p.folder).toLowerCase()))) throw httpError(409, 'Der Ordner gehÃ¶rt auch zu einem anderen Projekt');
  }
  for (const c of db.chatsOfProject(p.id)) await stopChat(c);
  if (deleteFolder) {
    // Unter Windows halten die Erweiterungsprozesse einer Sitzung den Ordner als Arbeitsverzeichnis fest. Sitzungen deshalb zuerst schliessen.
    for (const c of db.chatsOfProject(p.id)) {
      if (c.session_id && goose.status === 'ready') { try { await goose.closeSession(c.session_id); } catch { /* Sitzung evtl. schon zu */ } }
      const l = live.get(c.id); if (l) { l.loaded = false; l.events = []; }
    }
    let last: any = null;
    for (let i = 0; i < 6; i++) {
      try { fs.rmSync(p.folder, { recursive: true, force: true }); last = null; break; } catch (e: any) { last = e; await new Promise((r) => setTimeout(r, 500)); }
    }
    if (last) throw httpError(500, 'Der Ordner konnte nicht gelÃ¶scht werden, vermutlich hÃ¤lt ihn noch ein Prozess fest (' + (last.code || last.message) + '). Das Projekt bleibt unverÃ¤ndert.');
  }
  db.softDeleteProject(p.id, deleteFolder);
}
async function purgeSessions(chats: Chat[]) {
  for (const c of chats) if (c.session_id && goose.status === 'ready') { try { await goose.archiveSession(c.session_id); } catch { /* Sitzung gibt es evtl. nicht mehr */ } }
}
async function purgeExpired() {
  const ex = db.expired(30);
  for (const p of ex.projects) { await purgeSessions(db.chatsOfProject(p.id)); db.purgeProject(p.id); }
  await purgeSessions(ex.chats); for (const c of ex.chats) db.purgeChat(c.id);
}
setInterval(() => { purgeExpired().catch(() => {}); }, 6 * 3600 * 1000);
// Sperrliste fÃ¼r den Callback in LiteLLM aktuell halten (Guthaben, Kostenlimits, Limits mit Option sperren)
const syncBlocks = () => {
  try {
    const meta = llMeta(); const credits: Record<string, { since?: string } | undefined> = {};
    for (const [k, a] of Object.entries(meta.accounts || {})) credits[k] = a.credit;
    usage.rotateUsage(llDir(), credits);
    const uv = usage.usageView(llDir(), credits, preiseOf(meta)); usage.writeBlocks(llDir(), usage.computeBlocks(llDir(), meta, uv));
  } catch { /* nÃ¤chster Durchlauf */ }
};
setInterval(syncBlocks, 20000); setTimeout(syncBlocks, 3000);
// Guthaben im Hintergrund auffrischen, damit die Ansicht auch ohne geÃ¶ffnete Seite aktuell bleibt.
setInterval(() => { refreshLive().catch(() => { /* still */ }); }, LIVE_TAKT);
setTimeout(() => { refreshLive().catch(() => { /* still */ }); }, 20000);
setTimeout(() => { purgeExpired().catch(() => {}); }, 20000);

async function refreshTitle(c: Chat) {
  if (!c.session_id) return;
  try {
    const info = await goose.info(c.session_id);
    const t = info?.session?.title;
    if (t && t !== c.title && t !== 'New Chat') { db.setTitle(c.id, t); pushChat(c.id); }
  } catch { /* nicht kritisch */ }
}

// Nutzernachrichten aus dem geladenen Verlauf, je messageId zusammengefasst, mit Goose Zeitstempel (Sekunden).
function userMessages(events: any[]): { text: string; created: number | null }[] {
  const out: { id: string; text: string; created: number | null }[] = [];
  for (const ev of events) {
    if (ev.alt) continue; // Verlauf vor einem Schnitt: lesbar, aber nicht mehr zum Bearbeiten
    if (ev.sessionUpdate !== 'user_message_chunk') continue;
    const id = ev.messageId || 'x' + out.length;
    let m = out[out.length - 1];
    if (!m || m.id !== id) { m = { id, text: '', created: ev._meta?.goose?.created ?? null }; out.push(m); }
    if (ev.content?.type === 'text') m.text += ev.content.text;
  }
  for (const m of out) m.text = chatstil.ohneHinweis(m.text);
  return out;
}

// Verlauf eines Chats als Text fÃ¼r den EinschÃ¤tzer: alle Nachrichten des Chats, Ã¤lteste zuerst, je Nachricht gekÃ¼rzt. // Der EinschÃ¤tzer soll den ganzen Verlauf sehen, damit frÃ¼her erkannte Anliegen nicht aus der Auswertung fallen.
async function chatVerlauf(chatId: unknown, projectId: string, ohne: string): Promise<{ text: string; n: number }> {
  const c = chatId ? db.chat(String(chatId)) : null;
  if (!c || c.project_id !== projectId) return { text: '', n: 0 };
  if (goose.status === 'ready') { try { await ensureLoaded(c); } catch { /* dann bleibt der schon geladene Verlauf */ } }
  const msgs: { wer: string; id: string; text: string }[] = [];
  for (const e of L(c.id).events) {
    const wer = e?.sessionUpdate === 'user_message_chunk' ? 'Nutzer' : e?.sessionUpdate === 'agent_message_chunk' ? 'Antwort' : '';
    if (!wer || e?.content?.type !== 'text') continue;
    const t = String(e.content.text || ''); if (!t.trim()) continue;
    const id = String(e.messageId || '');
    const last = msgs[msgs.length - 1];
    if (last && last.id === id && last.wer === wer) last.text += t; else msgs.push({ wer, id, text: t });
  }
  const zeilen: string[] = [];
  for (const m of msgs) {
    const t = m.text.trim().slice(0, 2000); if (!t) continue;
    if (ohne && t === ohne.trim().slice(0, 2000)) continue; // die neue Nachricht steht als Beschreibung darunter
    zeilen.push(m.wer + ': ' + t);
  }
  let text = zeilen.join('\n\n');
  if (text.length > 60000) text = text.slice(0, 20000) + '\n\n(mittlere Nachrichten ausgelassen)\n\n' + text.slice(-40000);
  return { text, n: zeilen.length };
}

// Kleines Protokoll der EinschÃ¤tzer-Aufrufe: zeigt, wie viele Nachrichten des Chats mitgingen
function einschaetzerLog(folder: string, zeile: string) {
  try { const f = path.join(folder, 'plan', 'lauf', 'einschaetzer.log'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, '[' + new Date().toISOString() + '] ' + zeile + '\n', 'utf8'); } catch { /* Protokoll ist nur Beiwerk */ }
}

// Reine Laufzeit: Zeit, in der eine Freigabe auf den Nutzer wartet, zÃ¤hlt nicht mit, sie wird getrennt gefÃ¼hrt
function endWait(l: Live) { if (l.waitSince) { l.waitMs += Date.now() - l.waitSince; l.waitSince = 0; } }

// Bilder aus dem Chat dauerhaft ablegen: data/bilder/<chatId>/<zeit>-<zufall>.<endung>. // Die Zeile in der Datenbank merkt sich den Text der Nachricht, damit das Bild beim Neuladen wieder an seinen Platz kommt.
const BILD_ENDUNG: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' };
function bildSchluessel(text: string) { return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 160); }
function bildAblegen(c: Chat, messageId: string, text: string, bl: any): { url: string; pfad: string } {
  const mime = String(bl.mimeType || 'image/png').toLowerCase();
  const ordner = path.join(BILDER, c.id);
  fs.mkdirSync(ordner, { recursive: true });
  const datei = new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomUUID().slice(0, 8) + (BILD_ENDUNG[mime] || '.png');
  const ziel = path.join(ordner, datei);
  fs.writeFileSync(ziel, Buffer.from(String(bl.data || ''), 'base64'));
  try { db.addBild({ id: crypto.randomUUID(), chat_id: c.id, message_id: messageId, text_key: bildSchluessel(text), datei, mime, name: '', ts: Date.now() }); } catch (e: any) { console.warn('Bild nicht vermerkt: ' + e.message); }
  return { url: '/api/bilder/' + c.id + '/' + datei + '?token=' + TOKEN, pfad: ziel };
}
// Beim Neuladen liefert Goose nur den Text. Die abgelegten Bilder werden deshalb wieder hinter ihre Nachricht gesetzt.
function bilderAnhaengen(chatId: string, l: { events: any[] }) {
  let rows: any[] = []; try { rows = db.bilder(chatId); } catch { return; }
  if (!rows.length) return;
  const schon = new Set(l.events.filter((e: any) => e.content?.type === 'image' && e.content?.url).map((e: any) => String(e.content.url).split('?')[0]));
  const offen = rows.filter((r) => !schon.has('/api/bilder/' + chatId + '/' + r.datei));
  if (!offen.length) return;
  const text = (e: any) => bildSchluessel(e.content?.text || '');
  const passt = (a: string, b: string) => !!a && !!b && (a === b || a.slice(0, 120) === b.slice(0, 120));
  const verteilt = new Map<number, any[]>();
  const benutzt = new Set<number>();
  const ohnePlatz: any[] = [];
  for (const r of offen) {
    const i = l.events.findIndex((e: any, k: number) => !benutzt.has(k) && e.sessionUpdate === 'user_message_chunk' && e.content?.type === 'text' && passt(text(e), r.text_key));
    const ev = { sessionUpdate: 'user_message_chunk', content: { type: 'image', mimeType: r.mime, url: '/api/bilder/' + chatId + '/' + r.datei + '?token=' + TOKEN }, messageId: (i >= 0 ? l.events[i].messageId : r.message_id) || '', ts: Number(r.ts) || Date.now() };
    if (i < 0) { ohnePlatz.push(ev); continue; }
    benutzt.add(i);
    const a = verteilt.get(i) || []; a.push(ev); verteilt.set(i, a);
  }
  if (!verteilt.size) { l.events.push(...ohnePlatz); return; }
  const neu: any[] = [];
  l.events.forEach((e: any, i: number) => { neu.push(e); const a = verteilt.get(i); if (a) neu.push(...a); });
  neu.push(...ohnePlatz);
  l.events.splice(0, l.events.length, ...neu);
}

// Token je Antwort: Goose meldet die Zahlen erst am Ende eines Durchgangs, deshalb haengt die App sie nachtraeglich an die letzte Antwort.
// Gespeichert wird je Chat und Nachricht, weil Goose beim Laden des Verlaufs keine Tokenzahlen mitliefert.
function merkeUsage(chatId: string, l: { events: any[]; promptStart?: number }, inTok: number, outTok: number) {
  if (!inTok && !outTok) return;
  const seit = Number(l.promptStart) || 0;
  const ids = l.events.filter((e: any) => e.sessionUpdate === 'agent_message_chunk' && e.messageId && (!seit || !e.ts || Number(e.ts) >= seit)).map((e: any) => String(e.messageId));
  const messageId = ids[ids.length - 1]; if (!messageId) return;
  try { db.setMsgUsage(chatId, messageId, ids.length - 1, inTok, outTok); } catch { /* Anzeige reicht */ }
  const ev = { sessionUpdate: '_usage', messageId, tokIn: inTok, tokOut: outTok, ts: Date.now() };
  l.events.push(ev); trimEvents(l.events);
  broadcast({ type: 'event', chatId, ev });
}
// Beim Laden des Verlaufs liefert Goose keine Tokenzahlen. Die App haengt deshalb die gespeicherten Werte wieder an die passenden Antworten.
function usageAnhaengen(chatId: string, l: { events: any[] }) {
  let rows: { message_id: string; seq: number; in_tok: number; out_tok: number }[] = [];
  try { rows = db.msgUsage(chatId); } catch { return; }
  if (!rows.length) return;
  const ids = l.events.filter((e: any) => e.sessionUpdate === 'agent_message_chunk' && e.messageId).map((e: any) => String(e.messageId));
  const da = new Set(ids);
  for (const r of rows) {
    const mid = da.has(String(r.message_id)) ? String(r.message_id) : ids[Number(r.seq)] || '';
    if (!mid) continue;
    l.events.push({ sessionUpdate: '_usage', messageId: mid, tokIn: r.in_tok, tokOut: r.out_tok, ts: 0 });
  }
}
// Token im Arbeitsverlauf: Der Ablauf meldet die Zahlen je Durchgang, deshalb bekommt die naechste Meldung die Differenz seit der letzten.
const postMark = new Map<string, { in: number; out: number }>();
function tokFelder(pid: string, wer: 'agent' | 'user'): { tokIn?: number; tokOut?: number } {
  if (wer !== 'agent') return {};
  const c = (runs.get(pid) as any)?.cur; if (!c) return {};
  const m = postMark.get(pid) || { in: 0, out: 0 };
  const jetzt = { in: Number(c.inTok) || 0, out: Number(c.outTok) || 0 };
  const dIn = Math.max(0, jetzt.in - m.in); const dOut = Math.max(0, jetzt.out - m.out);
  postMark.set(pid, jetzt);
  return dIn || dOut ? { tokIn: dIn, tokOut: dOut } : {};
}

// ---------- Koordinator anstupsen ----------
// Ist der Schalter «Koordinator anstupsen» an, erfährt der Koordinator davon, sobald ein von ihm geleiteter Chat
// fertig geworden ist. Das ist der Motor der Automatik: unabhängig von der Uhrzeit und ohne Zeitfenster.
// Läuft er in dem Moment selbst, wird der Anstupser vorgemerkt und nach seinem Lauf nachgeholt.
function stupsText(titel: string, ergebnis: string, nachbessern: boolean): string {
  return 'Chat „' + titel + '“ ist fertig geworden, er hat mir gerade sein Ergebnis gemeldet.\n\n'
    + (ergebnis ? 'Sein letzter Text:\n' + ergebnis + '\n\n' : '')
    + 'Prüfe das Ergebnis gegen die Abnahmekriterien des Eintrags. Sieh dir bei Bedarf den Code an (code_sehen) und den Stand (stand_lesen). '
    + (nachbessern
      ? 'Reicht es nicht, dann fordere Nachbesserung: schick dem Chat mit nachricht_senden einen klaren Auftrag, was noch fehlt – Aussehen, Verhalten, Prüfungen. '
        + 'Ist er abgeschlossen oder blockiert, starte einen neuen Chat mit chat_starten. Sonst leg den nächsten Schritt auf. '
      : 'Du darfst keinen neuen Chat starten und keine Nachbesserung verlangen; schlage den nächsten Schritt vor und melde dich bei mir. ')
    + 'Was du tust, gehört am Ende als kurzer Bericht in den Verlauf.';
}

function letzterText(chatId: string, abschnitte = 40): string {
  const l = live.get(chatId);
  const texte = (l?.events || []).filter((e: any) => e.sessionUpdate === 'agent_message_chunk')
    .map((e: any) => e.content?.text || '').join('').trim();
  return texte.slice(-abschnitte * 60);
}

async function koordinatorWecken(chatId: string): Promise<void> {
  try {
    const ch = db.chat(chatId);
    if (!ch || !ch.project_id) return;
    if (!koordinator.wacheAn(db, ch.project_id)) return; // Stufe 2 oder 3 am Projekt
    const stand = koordinator.lies(db, ch.project_id);
    if (!stand.chat) return;
    const kc = db.chat(stand.chat);
    if (!kc || kc.deleted_at || kc.archived) return;
    // Ist dieser Chat der Koordinator selbst, werden vorgemerkte Anstupser nachgeholt – er ist jetzt frei.
    if (stand.chat === chatId) {
      const offen = koordinator.postLesen(db, ch.project_id);
      if (!offen.length) return;
      koordinator.postLeeren(db, ch.project_id);
      const teile = offen.map((id) => { const x = db.chat(id); return x ? 'Chat „' + x.title + '“' : ''; }).filter(Boolean);
      if (!teile.length) return;
      await ensureLoaded(db.chat(chatId)!).catch(() => undefined);
      runPrompt(db.chat(chatId)!, chatstil.alsBetrieb('Diese Chats sind inzwischen fertig geworden: ' + teile.join(', ')
        + '. Bitte sieh dir an, was daraus geworden ist, und führe deinen nächsten Schritt aus.'));
      return;
    }
    if (!stand.geleitet.includes(chatId)) return;
    // Läuft der Koordinator schon, jetzt nicht stören: vormerken und später nachholen.
    if (runner.isRunChat(stand.chat) || live.get(stand.chat)?.prompting) {
      koordinator.postMerken(db, ch.project_id, chatId);
      return;
    }
    await ensureLoaded(kc).catch(() => undefined);
    runPrompt(kc, chatstil.alsBetrieb(stupsText(ch.title || 'Chat', letzterText(chatId), koordinator.darfNachbessern(koordinator.modus(db, ch.project_id)))));
  } catch (e: any) { console.log('Koordinator anstupsen gescheitert: ' + (e?.message || e)); }
}

async function runPrompt(c: Chat, text: string, extra?: { blocks: any[]; label: string } | null): Promise<{ netMs: number; waitMs: number; inTok: number; outTok: number; ok: boolean }> {
  const l = L(c.id);
  l.prompting = true; l.error = null; l.promptStart = Date.now(); l.waitMs = 0; l.waitSince = 0;
  if (!ablaufChats.has(c.id)) chatfenster.start(c.id);
  runner.notePrompt(c.id);
  const res = { netMs: 0, waitMs: 0, inTok: 0, outTok: 0, ok: false };
  db.setOutcome(c.id, null);
  // Goose meldet die eigene Nutzernachricht live nicht zurueck (nur beim Laden), deshalb selbst einfuegen.
  const userEv = { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: extra && extra.label ? text + '\n\n' + extra.label : text }, messageId: 'local-' + crypto.randomUUID(), ts: Date.now() };
  l.events.push(userEv);
  broadcast({ type: 'event', chatId: c.id, ev: userEv });
  // Bilder der Nachricht: einmal als Datei ablegen (bleibt erhalten), dann als Stueck der Nachricht zeigen
  for (const bl of extra?.blocks || []) {
    if (bl.type !== 'image') continue;
    let url = '';
    try { url = bildAblegen(c, userEv.messageId, text, bl).url; } catch (e: any) { console.warn('Bild nicht ablegbar: ' + e.message); }
    const klein = String(bl.data || '').length <= 1_500_000;
    if (!url && !klein) continue;
    const content: any = { type: 'image', mimeType: bl.mimeType };
    if (url) content.url = url;
    if (klein) content.data = bl.data;
    const imgEv = { sessionUpdate: 'user_message_chunk', content, messageId: userEv.messageId, ts: userEv.ts };
    l.events.push(imgEv); broadcast({ type: 'event', chatId: c.id, ev: imgEv });
  }
  pushChat(c.id);
  try {
    // Abo und RÃ¼ckfall auch im Chat: Hat die gewÃ¤hlte Rolle ein Abo, lÃ¤uft der Durchgang zuerst darÃ¼ber (Position 0) oder erst nach Ausfall aller LiteLLM ZugÃ¤nge (Position grÃ¶ÃŸer 0).
    // Der Anbieter der Sitzung wird dafÃ¼r umgestellt und danach wieder auf LiteLLM mit dem Alias der Rolle gesetzt. RezeptlÃ¤ufe machen das selbst in lauf().
    if (!c.session_id) throw new Error('Der Chat hat noch keine Goose-Sitzung (er wurde eben erst angelegt). Bitte gleich noch einmal senden.');
    const sid = c.session_id!; const rv = String((l.configOptions || []).find((o: any) => o.id === 'model')?.currentValue || '');
    const key = /^rolle-[a-z0-9][a-z0-9\-]{0,40}$/.test(rv) ? rv.slice(6) : '';
    const wechsel = async (provider: string, model: string) => { try { let q: any = await goose.setConfigOption(sid, 'provider', provider); if (q?.configOptions) l.configOptions = q.configOptions; q = await goose.setConfigOption(sid, 'model', model); if (q?.configOptions) l.configOptions = q.configOptions; return true; } catch { return false; } };
    const hinweisChat = (t: string) => { const ev = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t }, messageId: 'hinweis-' + crypto.randomUUID(), ts: Date.now() }; l.events.push(ev); broadcast({ type: 'event', chatId: c.id, ev }); };
    const auswahlZ = zugang.parse(db.getSetting('zugang'));
    const posZ = key ? zugang.posOf(zugang.parsePos(db.getSetting('zugangPos')), key, 99) : 0;
    const zg0 = key && !runner.isRunChat(c.id) ? zugang.fuer(key, auswahlZ) : null;
    let aufAbo = false;
    // Chatverhalten (Einstellungen): Stilhinweis an die Nachricht haengen, nur in freien Chats, nicht in Laeufen und im Arbeitsverlauf
    // Chats, die der Koordinator fuehrt, bekommen nur den kurzen Arbeitshinweis statt des vollen Beipackzettels.
    const gefuehrt = !!c.project_id && koordinator.lies(db, c.project_id).geleitet.includes(c.id);
    const senden = runner.isRunChat(c.id) || ablaufChats.has(c.id)
      ? text
      : gefuehrt ? chatstil.anhaengenArbeitschat(text) : chatstil.anhaengen(text, db);
    if (zg0 && posZ <= 0) aufAbo = await wechsel(zg0.provider, zg0.model);
    let r: any;
    try {
      try { r = await goose.prompt(sid, senden, extra?.blocks || []); }
      catch (e1: any) {
        const msg = String(e1?.message || '');
        if (aufAbo) {
          const g = zugang.aboFehler(msg); if (!g || !key) throw e1;
          zugang.sperren(key, 60, g); console.log('Abo ' + key + ' nicht erreichbar (' + g + '), Chat lÃ¤uft Ã¼ber LiteLLM: ' + rollen.anzeigeName(rv)); hinweisChat('âš  Abo bei ' + rollen.anzeigeName(rv) + ': ' + g + '. Dieser Durchgang lÃ¤uft jetzt Ã¼ber die ZugÃ¤nge der Rolle, das Abo wird 60 Minuten Ã¼bergangen.');
          aufAbo = false; await wechsel('custom_litellm', rv);
          r = await goose.prompt(sid, senden, extra?.blocks || []);
        } else {
          const g = key ? zugang.llAusfall(msg) : ''; const zg1 = g && !runner.isRunChat(c.id) ? zugang.fuer(key, auswahlZ) : null;
          if (!zg1 || !(await wechsel(zg1.provider, zg1.model))) throw e1;
          aufAbo = true; hinweisChat('âš  ZugÃ¤nge bei ' + rollen.anzeigeName(rv) + ': ' + g + '. Dieser Durchgang lÃ¤uft jetzt Ã¼ber das Abo.');
          r = await goose.prompt(sid, senden, extra?.blocks || []);
        }
      }
    } finally { if (aufAbo) await wechsel('custom_litellm', rv); }
    const u = r?.usage || {}; endWait(l);
    res.waitMs = l.waitMs; res.netMs = Math.max(0, Date.now() - l.promptStart - l.waitMs); res.inTok = u.inputTokens || 0; res.outTok = u.outputTokens || 0; res.ok = r?.stopReason !== 'cancelled';
    db.addUsage(c.id, res.inTok, res.outTok, res.netMs);
    merkeUsage(c.id, l, res.inTok, res.outTok);
    db.setOutcome(c.id, r?.stopReason === 'cancelled' ? null : 'done');
  } catch (e: any) {
    l.error = e.message;
    db.setOutcome(c.id, 'error');
    const ev = { sessionUpdate: '_error', text: e.message, ts: Date.now() };
    l.events.push(ev);
    broadcast({ type: 'event', chatId: c.id, ev });
    // Der Durchgang ist an einem Netz- oder Dienstfehler gescheitert: haeufigste Ursache ist ein Neustart von
    // LiteLLM mitten im Gespraech. Sobald der Dienst wieder da ist, wird der Chat erneut angestossen.
    const lx = l as any;
    if (!lx.nachholLaeuft && !runner.isRunChat(c.id) && NETZ_FEHLER.test(String(e?.message || ''))) void nachholen(c);
  } finally {
    l.prompting = false;
    chatfenster.ende(c.id);
    l.permission = null;
    for (const s of subs.values()) if (s.chatId === c.id) s.loaded = false;
    const rl = l as any;
    if (rl.release?.review?.pending) {
      const txt = rl.events.slice(rl.releaseFrom || 0).filter((e: any) => e.sessionUpdate === 'agent_message_chunk').map((e: any) => e.content?.text || '').join('');
      const mm = txt.match(/FREIGABE:\s*\**\s*(JA|NEIN)/i);
      rl.release.review = { pending: false, verdict: mm ? mm[1].toUpperCase() : 'UNKLAR', text: txt.slice(-3000), at: Date.now() };
    } else if (db.chat(c.id)?.outcome === 'done') { await autoMergeAfterRun(c).catch(() => {}); } // nur nach erfolgreich beendetem Lauf, nie nach Fehler oder Abbruch
    if (db.chat(c.id)?.outcome === 'done') void koordinatorWecken(c.id); // der Koordinator erfährt es, wenn er den Schalter kennt
    pushChat(c.id);
    if (!runner.isRunChat(c.id)) refreshTitle(db.chat(c.id)!); // LÃ¤ufe behalten ihren Titel Â«Nr. N Â· â€¦Â»
    runner.afterPrompt(c.id, res);
    werkzeugpaarNachziehen(); // ein aufgeschobener Goose Neustart wird hier nachgeholt
  }
  return res;
}


// Nachgeschobene Nachrichten (steer) waehrend eines Durchgangs: eintragen und Goesses spaetere Rueckmeldung
// abgleichen, damit sie nicht doppelt im Verlauf steht (siehe server/steuerung.ts).
const steuerUmgebung = { events: (id: string) => L(id).events, broadcast, pushChat, trim: trimEvents };
function merkeSteuerung(c: Chat, text: string) { steuerung.merken(steuerUmgebung, c.id, text); }

// LiteLLM wurde waehrend eines Durchgangs neu gestartet (meist vom Agenten selbst): Sobald der Dienst wieder
// antwortet, wird der Chat mit einem kurzen Hinweis erneut angestossen. Der Agent entscheidet dann selbst,
// ob er mitten in einer Aufgabe war und weiterarbeitet. Nur einmal je Nutzernachricht, damit keine Schleife entsteht.
const NETZ_FEHLER = /network error|fetch failed|econnrefused|econnreset|econnaborted|socket hang up|etimedout|connection (refused|reset|closed)|failed to fetch|bad gateway|service unavailable|gateway timeout|no fallback model group|model group .* failed/i;
async function llmAntwortet(): Promise<boolean> {
  try { await fetch(ll.LITELLM_URL + '/health/liveliness', { signal: AbortSignal.timeout(2000) }); return true; } catch { return false; }
}
// Einen unterbrochenen Chat nur vormerken (Normalmodus): kein Anstossen, der Nutzer entscheidet selbst.
function merkeUnterbrochen(c: Chat, art: 'einspielen' | 'litellm' | 'sonstiges'): void {
  const at = new Date().toISOString();
  wiedervorholen.merkenHinweis(ROOT, { chatId: c.id, titel: c.title, art, at });
  L(c.id).unterbrochen = { art, at, titel: c.title };
  pushChat(c.id);
  broadcast({ type: 'reload' });
}
async function nachholen(c: Chat) {
  const l = L(c.id) as any;
  if (l.nachholLaeuft) return;
  l.nachholLaeuft = true;
  try {
    if (!stupsAn()) {
      // Anstupshelfer aus: nicht von selbst anstossen. Sonst kostet jeder Netzaussetzer einen vollen Kontextdurchlauf.
      merkeUnterbrochen(c, 'litellm');
      console.log('LiteLLM war weg, \u00ab' + c.title + '\u00bb bleibt angehalten und wird nur als Hinweis gezeigt');
      return;
    }
    let da = false;
    for (let i = 0; i < 60; i++) { if (await llmAntwortet()) { da = true; break; } await new Promise((r) => setTimeout(r, 2000)); }
    if (!da) { console.log('LiteLLM antwortet nicht, Chat Â«' + c.title + 'Â» bleibt stehen'); return; }
    if (l.prompting) return; // inzwischen hat der Nutzer selbst etwas geschickt
    await new Promise((r) => setTimeout(r, 1500));
    console.log('LiteLLM ist wieder da, Chat Â«' + c.title + 'Â» wird erneut angestossen');
    await runPrompt(c, wiedervorholen.fortsetzung({ chatId: c.id, titel: c.title, art: 'litellm', at: new Date().toISOString() }));
  } catch (e: any) { console.warn('Erneut anstossen fehlgeschlagen: ' + e.message); }
  finally { l.nachholLaeuft = false; }
}
// Haelt vor dem Einspielen die arbeitenden Chats an, damit kein Agent mitten im Werkzeugaufruf vom Neustart abgerissen wird.
// anstupsen=true: Der Chat wird zusaetzlich vorgemerkt und nach dem Neustart mit einem Fortsetzungstext wieder angestossen.
// anstupsen=false: Der Chat, der das Einspielen ausgeloest hat, wird nur angehalten. Chats, die nebenbei mitten in der
// Arbeit waren, werden immer wieder angestossen. Den ausloesenden Chat erkennt der Server am Helferaufruf in seinen Werkzeugen.
function ruftHelferAuf(id: string): boolean {
  const ev: any[] = (live.get(id) as any)?.events || [];
  for (let i = ev.length - 1, n = 0; i >= 0 && n < 40; i--, n++) {
    const e = ev[i];
    if (e && (e.sessionUpdate === 'tool_call' || e.sessionUpdate === 'tool_call_update')) {
      let s = ''; try { s = JSON.stringify(e.rawInput ?? e.content ?? ''); } catch { /* */ }
      if (s.includes('einspielen-spaeter') || s.includes('einspielen.mjs')) return true;
    }
  }
  return false;
}
async function haltAnFuerEinspielen(o: { anstupsen: boolean; auchLaeufe: boolean }) {
  const istLauf = (id: string) => runner.isRunChat(id) || ablaufChats.has(id) || /^Nr\. \d+ \u00b7 /.test(String(db.chat(id)?.title || ''));
  const arbeitend = [...live.entries()].filter(([, x]: any) => x.prompting).map(([id]) => id).filter((id) => o.auchLaeufe || !istLauf(id));
  const ausloeser = new Set(arbeitend.filter(ruftHelferAuf));
  const angestossen: string[] = []; const nurAngehalten: string[] = [];
  for (const id of arbeitend) {
    const cc = db.chat(id); const titel = cc?.title || id;
    const stupsen = ausloeser.size && !ausloeser.has(id) ? true : o.anstupsen;
    const still = !stupsAn(); // Anstupshelfer aus: nicht anstossen, nur einen Hinweis zeigen
    if (still) {
      // Normalmodus: der Chat wird angehalten und im Chat als Hinweis gezeigt. Fortsetzen entscheidet der Nutzer.
      if (cc) merkeUnterbrochen(cc, 'einspielen'); else wiedervorholen.vergessen(ROOT, id);
      nurAngehalten.push(titel);
    } else if (stupsen) {
      wiedervorholen.merken(ROOT, { chatId: id, titel, art: 'einspielen', at: new Date().toISOString() }); angestossen.push(titel);
    } else { wiedervorholen.vergessen(ROOT, id); nurAngehalten.push(titel); }
    try { if (cc?.session_id) goose.cancel(cc.session_id); } catch { /* Sitzung schon weg */ }
    console.log('Einspielen: \u00ab' + titel + '\u00bb arbeitet gerade, wird angehalten' + (stupsen ? (still ? ' und danach nur als Hinweis gezeigt' : ' und nach dem Neustart wieder angestossen') : ' (bleibt angehalten)'));
  }
  // Kurz nachsehen, ob die Durchgaenge wirklich zu Ende gegangen sind
  for (let i = 0; i < 16; i++) {
    if (arbeitend.every((id) => !(live.get(id) as any)?.prompting)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const haengt = arbeitend.filter((id) => (live.get(id) as any)?.prompting);
  return { angestossen, nurAngehalten, haengt };
}

// Nach einem Neustart (Einspielen) steht in .runtime/wiedervorholen.json, welche Chats mitten in der Arbeit waren.
// Sie werden angestossen, sobald Goose wieder verbunden ist. Laeufe der Vorhabenliste nimmt der Runner selbst wieder auf.
// Jeder Schritt wird protokolliert: sonst laesst sich hinterher nicht sagen, ob ein Chat vorgemerkt,
// uebersprungen oder wirklich wieder angestossen wurde.
async function wiedervorholenStarten() {
  // Anstupshelfer aus: nichts anstossen. Die vorgemerkten Chats bekommen nur ihren Hinweis in der Oberflaeche.
  if (!stupsAn()) {
    let n = 0;
    for (const e of wiedervorholen.hinweise(ROOT)) {
      const cc = db.chat(e.chatId);
      if (!cc || cc.deleted_at) { wiedervorholen.vergessen(ROOT, e.chatId); continue; }
      L(e.chatId).unterbrochen = { art: e.art, at: e.at, titel: cc.title };
      n++;
    }
    console.log(n ? 'Wiedervorholen: Normalmodus, ' + n + ' unterbrochene Chats warten auf den Nutzer' : 'Wiedervorholen: nichts vorgemerkt');
    if (n) broadcast({ type: 'reload' });
    return;
  }
  const liste = wiedervorholen.liegen(ROOT);
  if (!liste.length) { console.log('Wiedervorholen: nichts vorgemerkt'); return; }
  console.log('Wiedervorholen: ' + liste.length + ' vorgemerkt: ' + liste.map((e) => e.titel || e.chatId).join(', '));
  // Erst nach dem Anstossen vergessen: geht es schief, bleibt der Eintrag fuer den naechsten Start liegen
  const weg = (e: wiedervorholen.Eintrag, warum: string) => { wiedervorholen.vergessen(ROOT, e.chatId); console.log('Wiedervorholen: Â«' + (e.titel || e.chatId) + 'Â» uebersprungen â€” ' + warum); };
  for (const e of liste) {
    const c = db.chat(e.chatId);
    if (!c || c.deleted_at) { weg(e, 'Chat gibt es nicht mehr'); continue; }
    if (!c.session_id) { weg(e, 'Chat hat keine Sitzung'); continue; }
    if (/^Nr\. \d+ Â· /.test(String(c.title || '')) || runner.isRunChat(c.id) || ablaufChats.has(c.id)) { weg(e, 'Lauf der Vorhabenliste, den der Runner selbst wieder aufnimmt'); continue; }
    let bereit = String(goose.status) === 'ready';
    for (let i = 0; i < 40 && !bereit; i++) { await new Promise((r) => setTimeout(r, 1500)); bereit = String(goose.status) === 'ready'; }
    if (!bereit) { console.log('Wiedervorholen: Goose ist nicht bereit, Â«' + (e.titel || e.chatId) + 'Â» bleibt vorgemerkt'); continue; }
    await new Promise((r) => setTimeout(r, 2000));
    if (L(c.id).prompting) { weg(e, 'laeuft schon wieder'); continue; }
    console.log('Wiedervorholen: Â«' + c.title + 'Â» war beim ' + (e.art === 'litellm' ? 'LiteLLM-Neustart' : 'Einspielen') + ' mitten in der Arbeit und wird wieder angestossen');
    try { await runPrompt(c, wiedervorholen.fortsetzung(e)); wiedervorholen.vergessen(ROOT, e.chatId); console.log('Wiedervorholen: Â«' + c.title + 'Â» laeuft wieder'); }
    catch (err: any) { console.log('Wiedervorholen: Â«' + c.title + 'Â» liess sich nicht anstossen (' + err.message + '), bleibt vorgemerkt'); }
  }
}

// ---------- Auftraege (Dashboard) ----------
// Liest plan/state.json und plan/agentlog.jsonl eines Projektordners. Nur lesen, der Orchestrator ist der einzige Schreiber.
function readJsonSafe(file: string): any {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}
function auftragOf(p: { id: string; folder: string }) {
  const dir = path.join(p.folder, 'plan');
  const stFile = path.join(dir, 'state.json');
  if (!fs.existsSync(stFile)) return null;
  const state = readJsonSafe(stFile);
  if (!state || !Array.isArray(state.pakete)) return { projectId: p.id, error: 'state.json ist nicht lesbar', state: null, log: [], mtime: 0 };
  const log: any[] = [];
  try {
    const lines = fs.readFileSync(path.join(dir, 'agentlog.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean);
    for (const l of lines.slice(-300)) { try { log.push(JSON.parse(l)); } catch { /* kaputte Zeile auslassen */ } }
  } catch { /* noch kein Verlauf */ }
  // Zuordnung zum Chat: Rezeptchat des Projekts, bei mehreren der zuletzt aktive (hoechste Sortierung bei gleicher Aktivitaet)
  const rc = db.chatsOfProject(p.id).filter((c) => c.recipe && !c.deleted_at && !c.archived);
  const anyC = db.chatsOfProject(p.id).filter((c) => !c.deleted_at && !c.archived);
  // Ersatz: Auftraege aus Goose Desktop haben keinen Rezeptchat in der App, dann der zuletzt angelegte Chat des Projekts
  const chat = rc.find((c) => { const l = live.get(c.id); return l && (l.prompting || l.runId); }) || rc[rc.length - 1] || anyC[anyC.length - 1] || null;
  return { projectId: p.id, chatId: chat ? chat.id : null, viaRecipe: !!(chat && chat.recipe), state, log, mtime: fs.statSync(stFile).mtimeMs };
}


// ---------- Freigabe fuer Merge und Push ----------
// Stufe 1: feste Pruefungen durch die App. Stufe 2: inhaltliche Pruefung durch den Orchestrator im Chat.
// Ausfuehrung nur ueber den eigenen Knopf, die App fuehrt git selbst aus.
type Check = { name: string; ok: boolean | null; detail: string };
// ---------- Projektplaner (Vorhabenliste): Bewertung durch ein Modell Ã¼ber LiteLLM, Kosten rechnet planner.ts ----------
async function plannerContext() {
  const v: any = ll.configView(llDir(), llMeta()); if (!v.ok) throw httpError(409, 'LiteLLM Konfiguration nicht lesbar: ' + (v.error || ''));
  const roles: planner.RoleInfo[] = v.roles.filter((r: any) => !r.empty && r.accesses?.length).map((r: any) => ({ name: r.name, desc: r.desc || '', model: r.accesses[0].model }));
  const billOf = new Map<string, string>(); for (const r of v.roles) { const a = r.accesses?.[0]; if (a) billOf.set(r.name, (v.accounts.find((x: any) => x.keyEnv === a.keyEnv) || {}).billing || ''); }
  const key = ll.masterKey(llDir()); if (!key) throw httpError(409, 'Kein LiteLLM HauptschlÃ¼ssel gefunden (.env im LiteLLM Ordner)');
  let info: any = null;
  try { const r = await fetch(ll.LITELLM_URL + '/model/info', { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000) }); if (r.ok) info = await r.json(); } catch { /* Preise bleiben unbekannt */ }
  return { roles, key, price: planner.priceMap(info, (role) => billOf.get(role) || '') };
}
// Rolle des EinschÃ¤tzers (Vorhabenliste): eigene Einstellung, sonst rolle-einschaetzer, sonst rolle-planer
function einschaetzerRolle(roles: { name: string; model: string }[]): { name: string; model: string } | null {
  const want = db.getSetting('planRole'); const cands = [want, 'rolle-einschaetzer', 'rolle-planer'].filter(Boolean) as string[];
  for (const n of cands) { const r = roles.find((x) => x.name === n); if (r) return r; }
  return null;
}
// Planeraufrufe, die der Nutzer selbst ausgelÃ¶st hat (EinschÃ¤tzen, GesprÃ¤ch am Vorhaben) und die zeitlich in einen Lauf fallen kÃ¶nnen:
// die Messung des Laufs rechnet sie heraus, damit sie ihm nicht angelastet werden.
const fremdePlaner: { from: number; to: number; group: string }[] = [];
async function plannerChat(key: string, role: string, messages: any[], fremd = false, ctl?: AbortController): Promise<string> {
  const t0 = Date.now();
  try { return await plannerChatRaw(key, role, messages, ctl); }
  finally { if (fremd) { const now = Date.now(); fremdePlaner.push({ from: t0 - 500, to: now + 3000, group: role }); while (fremdePlaner.length > 60 || (fremdePlaner[0] && fremdePlaner[0].to < now - 4 * 3600000)) fremdePlaner.shift(); } }
}
// Ein Abbruch von aussen (Abbrechen-Knopf oder abgerissene Verbindung) beendet den LiteLLM-Aufruf wirklich:
// der Zeitgeber und der fremde Controller haengen am selben Signal, das fetch bekommt.
async function plannerChatRaw(key: string, role: string, messages: any[], ctl?: AbortController): Promise<string> {
  const eigen = new AbortController();
  const timer = setTimeout(() => eigen.abort(), 240000);
  const weiter = () => eigen.abort();
  if (ctl) { if (ctl.signal.aborted) eigen.abort(); else ctl.signal.addEventListener('abort', weiter, { once: true }); }
  let r: Response;
  try { r = await fetch(ll.LITELLM_URL + '/v1/chat/completions', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ model: role, messages, temperature: 0.2, max_tokens: 12000 }), signal: eigen.signal }); }
  catch (e: any) {
    if (ctl?.signal.aborted) throw httpError(499, 'Der Lauf wurde abgebrochen');
    throw httpError(502, e?.name === 'TimeoutError' ? 'Der Planer hat nicht innerhalb von 4 Minuten geantwortet' : 'LiteLLM nicht erreichbar');
  }
  finally { clearTimeout(timer); if (ctl) ctl.signal.removeEventListener('abort', weiter); }
  const j: any = await r.json().catch(() => null);
  if (ctl?.signal.aborted) throw httpError(499, 'Der Lauf wurde abgebrochen');
  if (!r.ok) throw httpError(502, 'Planer Aufruf abgelehnt (' + r.status + '): ' + String(j?.error?.message || j?.detail || 'ohne Angabe').slice(0, 400));
  const txt = j?.choices?.[0]?.message?.content; if (typeof txt !== 'string' || !txt.trim()) throw httpError(502, 'Der Planer hat eine leere Antwort geliefert');
  return txt;
}
// Laufende Einschaetzer-Aufrufe je Projekt. Abbrechen darf nur ein ausdruecklicher Abbruch: der Knopf
// (POST plan/cancel) oder eine abgerissene Verbindung. Ein Projektwechsel im Browser laesst die Verbindung
// offen, deshalb bleibt er hier folgenlos und das Ergebnis wird weiter gespeichert.
const planerLaeufe = new Map<string, AbortController>();
function planerLaufStart(pid: string): AbortController {
  const alt = planerLaeufe.get(pid); if (alt && !alt.signal.aborted) alt.abort();
  const ctl = new AbortController(); planerLaeufe.set(pid, ctl); return ctl;
}
function planerLaufEnde(pid: string, ctl: AbortController) { if (planerLaeufe.get(pid) === ctl) planerLaeufe.delete(pid); }
function planerLaufOffen(pid: string): AbortController | null { const c = planerLaeufe.get(pid); return c && !c.signal.aborted ? c : null; }
// Nur ein Abbruch vor der Antwort zaehlt: nach dem Schreiben der Antwort ist die Verbindung ohnehin fertig.
// Achtung: req 'close' meldet in Node schon das Ende des Anfragekoerpers, also lange vor der Antwort; ein
// Abbruch daran wuerde jeden Lauf sofort beenden. Der Abbruch haengt deshalb am Schliessen der Antwort.
function beiVerbindungsabbruch(req: http.IncomingMessage, res: http.ServerResponse, ctl: AbortController) {
  res.on('close', () => { if (!res.writableEnded && !res.headersSent) ctl.abort(); });
}
async function mitPlanerLauf<T>(pid: string, req: http.IncomingMessage, res: http.ServerResponse, fn: (ctl: AbortController) => Promise<T>): Promise<T> {
  const ctl = planerLaufStart(pid); beiVerbindungsabbruch(req, res, ctl);
  try { return await fn(ctl); } finally { planerLaufEnde(pid, ctl); }
}
// Zwei Versuche: erst normal, bei ungueltigem JSON einmal nachfassen. Beide Aufrufe haengen am selben Controller.
async function plannerJson(key: string, role: string, msgs: any[], ctl: AbortController): Promise<any> {
  let reply = await plannerChat(key, role, msgs, true, ctl);
  try { return planner.extractJson(reply); } catch {
    reply = await plannerChat(key, role, [...msgs, { role: 'assistant', content: reply.slice(0, 4000) }, { role: 'user', content: 'Das war kein gÃ¼ltiges JSON. Antworte jetzt nur mit dem JSON Objekt in der verlangten Form.' }], true, ctl);
    try { return planner.extractJson(reply); } catch (e: any) { throw httpError(502, 'Der Planer lieferte kein auswertbares JSON: ' + e.message); }
  }
}
async function git(cwd: string, args: string[], timeout = 30000) { return run('git', args, cwd, timeout); }
const gleicherPfad = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
// Alten Arbeitsordner eines Zweigs wegraeumen: Git Eintrag entfernen und liegen gebliebenen Ordner loeschen.
// Windows laesst gesperrte Dateien (node_modules, .git, offener Editor) manchmal zurueck; dann scheiterte jeder
// neue Start mit Â«fatal: '<Pfad>' already existsÂ» und das Vorhaben liess sich gar nicht mehr starten.
async function raeumeArbeitsordner(repo: string, wt: string) {
  try { await git(repo, ['worktree', 'prune']); } catch { /* kein Git */ }
  try {
    const aus = await git(repo, ['worktree', 'list', '--porcelain']);
    for (const block of aus.split(/\r?\n\r?\n/)) {
      const zeile = block.split(/\r?\n/).find((z) => z.startsWith('worktree '));
      if (!zeile) continue;
      const pfad = zeile.slice(9).trim();
      if (gleicherPfad(pfad, wt)) await git(repo, ['worktree', 'remove', '--force', pfad], 60000);
    }
  } catch { /* Eintrag schon weg */ }
  if (!fs.existsSync(wt)) return;
  for (let i = 0; i < 3; i++) { try { fs.rmSync(wt, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* gesperrt */ } if (!fs.existsSync(wt)) return; }
  try { if (process.platform === 'win32') spawnSync('cmd', ['/c', 'rmdir', '/s', '/q', wt], { windowsHide: true, timeout: 120000 }); else fs.rmSync(wt, { recursive: true, force: true }); } catch { /* */ }
  if (fs.existsSync(wt)) throw new Error('Der alte Arbeitsordner ' + wt + ' liess sich nicht entfernen. Bitte ihn schliessen (Editor, Explorer, Terminal) und erneut starten.');
}
// Liegen gebliebene Arbeitsordner eines Projekts aufraeumen: Ordner unter <projekt>.wt, die Git nicht mehr als
// Arbeitskopie kennt, sind Reste abgebrochener Laeufe. Sie blockieren jeden neuen Start, deshalb raeumt der
// Server sie beim Start weg. Nur eigene Namen (v-N, chat-*, _integration, P-N), nichts Fremdes.
async function raeumeProjektAuf(folder: string): Promise<number> {
  const wt = folder.replace(/[\\/]+$/, '') + '.wt';
  if (!fs.existsSync(wt)) return 0;
  try { await git(folder, ['worktree', 'prune']); } catch { return 0; }
  const bekannt = new Set<string>();
  try {
    const aus = await git(folder, ['worktree', 'list', '--porcelain']);
    for (const z of aus.split(/\r?\n/)) if (z.startsWith('worktree ')) bekannt.add(path.resolve(z.slice(9).trim()).toLowerCase());
  } catch { return 0; }
  let n = 0;
  let namen: string[] = []; try { namen = fs.readdirSync(wt); } catch { return 0; }
  for (const name of namen) {
    if (!/^(v-\d+|chat-[\w-]+|_integration|P\d+)$/.test(name)) continue;
    const d = path.join(wt, name);
    let istOrdner = false; try { istOrdner = fs.statSync(d).isDirectory(); } catch { continue; }
    if (!istOrdner || bekannt.has(path.resolve(d).toLowerCase())) continue;
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); n++; } catch { /* gesperrt, beim naechsten Start erneut */ }
  }
  return n;
}
async function releaseChecks(c: Chat) {
  const p = c.project_id ? db.project(c.project_id) : null;
  if (!p) throw httpError(400, 'Nur Chats in einem Projekt haben einen Auftrag');
  const a = auftragOf(p);
  if (!a || !a.state) throw httpError(409, 'Im Projekt liegt kein lesbarer Auftrag (plan/state.json)');
  const st = a.state; const repo = p.folder;
  const base = String(st.basis_branch || 'main'); const br = String(st.integrations_branch || '');
  const checks: Check[] = [];
  const add = (name: string, ok: boolean | null, detail = '') => checks.push({ name, ok, detail });
  const open = (st.pakete || []).filter((x: any) => String(x.status).toUpperCase() !== 'ERLEDIGT');
  add('Alle Arbeitspakete erledigt', open.length === 0, open.length ? 'Offen: ' + open.map((x: any) => x.id + ' (' + x.status + ')').join(', ') : (st.pakete || []).length + ' Pakete');
  add('Kein Lauf im Chat aktiv', !(statusOf(c) === 'run' || statusOf(c) === 'approval'), statusOf(c) === 'run' ? 'Der Orchestrator arbeitet noch' : '');
  let brOk = false;
  try { await git(repo, ['rev-parse', '--verify', '--quiet', br]); brOk = !!br; } catch { /* fehlt */ }
  add('Integrationszweig vorhanden', brOk, br || 'state.json nennt keinen Zweig');
  let head = '';
  try { head = await git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']); } catch (e: any) { head = ''; }
  add('Im Projektordner ist der Basiszweig ausgecheckt', head === base, head ? 'ausgecheckt: ' + head + ', erwartet: ' + base : 'kein git Repository');
  let dirty = '';
  try { dirty = await git(repo, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan']); } catch { dirty = '?'; }
  add('Keine ungesicherten Ã„nderungen im Projektordner', dirty === '', dirty ? dirty.split(/\r?\n/).slice(0, 5).join('; ') : '');
  let ahead = 0; let files: string[] = []; let stat = '';
  if (brOk) {
    try { ahead = Number(await git(repo, ['rev-list', '--count', base + '..' + br])) || 0; } catch { /* */ }
    add('Der Zweig enthÃ¤lt neue Commits', ahead > 0, ahead + ' Commits gegenÃ¼ber ' + base);
    try { files = (await git(repo, ['diff', '--name-only', base + '...' + br])).split(/\r?\n/).filter(Boolean); } catch { /* */ }
    try { stat = await git(repo, ['diff', '--shortstat', base + '...' + br]); } catch { /* */ }
    const bad = files.filter((f) => /(^|\/)\.env($|\.)|\.pem$|\.key$|\.pfx$|id_rsa|credentials|secret/i.test(f));
    add('Keine verdÃ¤chtigen Dateien (SchlÃ¼ssel, .env)', bad.length === 0, bad.join(', '));
    let mt: boolean | null = null; let mtd = '';
    try { await git(repo, ['merge-tree', '--write-tree', base, br]); mt = true; }
    catch (e: any) { if (/usage|unknown option/i.test(e.message)) { mt = null; mtd = 'git ist zu alt fÃ¼r die KonfliktprÃ¼fung'; } else { mt = false; mtd = e.message.split(/\r?\n/).slice(0, 3).join('; '); } }
    add('Merge ohne Konflikte mÃ¶glich', mt, mtd);
  }
  let remote = '';
  try { remote = (await git(repo, ['remote'])).split(/\r?\n/)[0] || ''; } catch { /* */ }
  const ok = checks.every((x) => x.ok !== false);
  return { ok, checks, base, branch: br, ahead, files, stat, remote, repo, at: Date.now() };
}

async function doMerge(r: { repo: string; base: string; branch: string; remote: string }, push: boolean) {
  const out: string[] = [];
  const who = await git(r.repo, ['config', 'user.name']).catch(() => '');
  const ident = who ? [] : ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
  try { out.push(await git(r.repo, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + r.branch + ' (Goose WeboberflÃ¤che)', r.branch], 120000)); }
  catch (e: any) { await git(r.repo, ['merge', '--abort']).catch(() => {}); throw e; }
  await projektstand.setzen(git, r.repo, [], 'Ãœbernahme ' + r.branch);
  let pushed = false;
  if (push) {
    if (!r.remote) throw httpError(409, 'Merge erledigt, aber es gibt kein Remote zum Pushen');
    out.push(await git(r.repo, ['push', r.remote, r.base], 180000)); pushed = true;
  }
  return { pushed, out };
}
// Automatischer lokaler Merge nach Ende eines Orchestratorlaufs: nur wenn alle festen PrÃ¼fungen bestehen, sonst bleibt es bei der manuellen Freigabe.
async function autoMergeAfterRun(c: Chat) {
  if (db.getSetting('autoMerge') === 'off' || !c.project_id || !c.recipe) return;
  const l = L(c.id) as any;
  let r: any;
  try { r = await releaseChecks(c); } catch { return; }
  if (r.merged) return;
  if (!r.ok || r.ahead < 1) { l.release = { ...r, review: null, auto: { merged: false, at: Date.now() } }; return; }
  try {
    const { pushed, out } = await doMerge(r, db.getSetting('autoPush') === 'on' && !!r.remote);
    l.release = { ...r, review: null, merged: { at: Date.now(), pushed, auto: true, log: out.join('\n').slice(-4000) } };
  } catch (e: any) {
    l.release = { ...r, review: null, auto: { merged: false, at: Date.now(), error: String(e.message || e).slice(0, 400) } };
  }
} // chatId -> Frage
for (const p of db.projects()) { const id = db.getSetting('ablaufChat.' + p.id); if (id && db.chat(id) && !db.chat(id)!.deleted_at) ablaufChats.set(id, p.id); }
// S9: einmalige Umstellung der Rezeptchats. Rezept entfernen, Verlauf behalten, leere Chats ins Archiv.
{ const u = rezeptchat.umstellen(db); if (u.umgestellt || u.archiviert) console.log('Rezeptchats umgestellt: ' + u.umgestellt + ', archiviert: ' + u.archiviert); }

// ---------- HTTP ----------
function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req: http.IncomingMessage, limit = 1_000_000): Promise<any> {
  return new Promise((resolve, reject) => {
    let size = 0; const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => { size += d.length; if (size > limit) { reject(httpError(413, 'Anfrage zu groÃŸ')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { if (!parts.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { reject(httpError(400, 'UngÃ¼ltiges JSON')); } });
    req.on('error', reject);
  });
}
function needChat(id: string): Chat { const c = db.chat(id); if (!c) throw httpError(404, 'Chat nicht gefunden'); return c; }
function needSession(c: Chat): string { if (!c.session_id) throw httpError(409, 'Der Chat wird noch angelegt'); if (goose.status !== 'ready') throw httpError(503, 'Goose ist nicht verbunden'); return c.session_id; }

const server = http.createServer(async (req, res) => {
  try {
    // Schutz gegen DNS Rebinding und fremde Webseiten
    if (!hostErlaubt(req.headers.host || '')) return json(res, 403, { error: 'Host nicht erlaubt' });
    const origin = req.headers.origin;
    if (origin && !originErlaubt(origin)) return json(res, 403, { error: 'Origin nicht erlaubt' });
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    if (!url.pathname.startsWith('/api/')) return statisch.serveStatic(res, url, ORTE);
    const token = req.headers['x-token'] || url.searchParams.get('token');
    // Die Werkzeugrouten tragen ihr eigenes Geheimnis (Schluessel je Sitzung), alles andere bleibt beim App-Token.
    // Anlegen und Anhaengen eines Schluessels bleibt beim App-Token: nur die App darf einen Schluessel ausstellen.
    const werkzeugRoute = /^\/api\/werkzeuge\/(chats|nachricht|stand|anhalten|bericht|chat-start)$/.test(url.pathname);
    if (!werkzeugRoute && token !== TOKEN) return json(res, 401, { error: 'Token fehlt oder ist falsch' });
    const m = req.method || 'GET';
    const parts = url.pathname.split('/').filter(Boolean); // api, ...

    if (m === 'GET' && url.pathname === '/api/ping') return json(res, 200, { ok: true });
    { const r = await routenSprache(req, res, url, m, parts); if (r !== WEITER) return; }
    // Pruefbrowser: die eigene Oberflaeche unsichtbar oeffnen, nach Text anklicken und als Bild ablegen.
    // Damit kann ein Agent die Oberflaeche selbst ansehen, ohne dass jemand klickt. Nur die eigene Adresse ist erlaubt.
    if (parts[1] === 'pruef') {
      const sub = parts[2] || ''; const basis = 'http://127.0.0.1:' + PORT;
      if (sub === 'text' && m === 'GET') return json(res, 200, { text: await pb.text() });
      if (sub === 'bild' && (m === 'GET' || m === 'POST')) {
        const bild = await pb.bild();
        const ordner = path.join(ROOT, '.runtime', 'pruefung');
        fs.mkdirSync(ordner, { recursive: true });
        const datei = path.join(ordner, new Date().toISOString().replace(/[:.]/g, '-') + '.png');
        fs.writeFileSync(datei, bild);
        return json(res, 200, { datei, bytes: bild.length, status: pb.s });
      }
      if (m === 'POST') {
        const b0 = await readBody(req, 100_000);
        if (sub === 'oeffne') {
          const roh0 = String(b0.pfad || '/'); const u = /^https?:/i.test(roh0) ? roh0 : basis + (roh0.startsWith('/') ? roh0 : '/' + roh0);
          await pb.navigieren(u);
          await new Promise((r) => setTimeout(r, Math.max(0, Math.min(10000, Number(b0.warten) || 1500))));
          return json(res, 200, { status: pb.s, text: (await pb.text()).slice(0, 30000) });
        }
        if (sub === 'klick') { const r = await pb.klickText(String(b0.text || ''), Number(b0.nr) || 0); await new Promise((r0) => setTimeout(r0, Math.max(0, Math.min(5000, Number(b0.warten) || 400)))); return json(res, 200, { ...r, text: (await pb.text()).slice(0, 30000) }); }
        if (sub === 'js') {
          const wert = await pb.js(String(b0.ausdruck || ''));
          return json(res, 200, { wert });
        }
        if (sub === 'tippe') { await pb.einfuegen(String(b0.text || '')); return json(res, 200, { ok: true }); }
        if (sub === 'groesse') { await pb.groesse(Number(b0.b) || 1440, Number(b0.h) || 900); return json(res, 200, { ok: true }); }
        if (sub === 'stop') { await pb.stop(); return json(res, 200, { ok: true }); }
      }
      return json(res, 404, { error: 'nicht gefunden' });
    }
    // Workspace Browser (externe Seiten, isoliert, Ã¼ber Filterproxy). Eine Instanz, startet bei Bedarf, endet nach Leerlauf.
    if (parts[1] === 'browser') {
      const sub = parts[2] || '';
      if (m === 'GET' && sub === 'stream') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        const off1 = wb.onFrame((f) => { res.write('event: frame\ndata: ' + JSON.stringify({ d: f.data, b: f.breite, h: f.hoehe }) + '\n\n'); });
        const off2 = wb.onStatus((st) => { res.write('event: status\ndata: ' + JSON.stringify(st) + '\n\n'); });
        const ka = setInterval(() => res.write(': ka\n\n'), 25000);
        req.on('close', () => { clearInterval(ka); off1(); off2(); });
        return;
      }
      if (m === 'GET' && sub === 'status') return json(res, 200, wb.s);
      if (m === 'POST') {
        const b = await readBody(req, 100_000); const n = (v: any) => (Number.isFinite(+v) ? +v : 0);
        try {
          if (sub === 'open') { await wb.navigieren(String(b.url || '')); return json(res, 200, wb.s); }
          if (sub === 'nav') { if (b.aktion === 'zurueck') await wb.zurueck(-1); else if (b.aktion === 'vor') await wb.zurueck(1); else if (b.aktion === 'neu') await wb.neuLaden(); else throw httpError(400, 'Unbekannte Aktion'); return json(res, 200, { ok: true }); }
          if (sub === 'mouse') { const art = ['move', 'down', 'up', 'wheel'].includes(b.art) ? b.art : ''; if (!art) throw httpError(400, 'Unbekannte Art'); await wb.maus(art, n(b.x), n(b.y), { taste: ['left', 'middle', 'right'].includes(b.taste) ? b.taste : 'left', klicks: n(b.klicks), dx: n(b.dx), dy: n(b.dy), mod: n(b.mod) }); return json(res, 200, { ok: true }); }
          if (sub === 'key') { if (b.art !== 'down' && b.art !== 'up') throw httpError(400, 'Unbekannte Art'); await wb.taste(b.art, { key: String(b.key || '').slice(0, 40), code: String(b.code || '').slice(0, 40), text: b.text ? String(b.text).slice(0, 8) : undefined, vk: n(b.vk), mod: n(b.mod) }); return json(res, 200, { ok: true }); }
          if (sub === 'text') { await wb.einfuegen(String(b.text || '')); return json(res, 200, { ok: true }); }
          if (sub === 'size') { await wb.groesse(n(b.b), n(b.h)); return json(res, 200, { ok: true }); }
          if (sub === 'stop') { await wb.stop(); return json(res, 200, { ok: true }); }
        } catch (e: any) { if (e instanceof HttpError) throw e; throw httpError(400, e.message || 'Browser Fehler'); }
      }
      return json(res, 404, { error: 'nicht gefunden' });
    }
    if (m === 'GET' && url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'hello', goose: gooseState() })}\n\n`);
      clients.add(res);
      const ka = setInterval(() => res.write(': ka\n\n'), 25000);
      req.on('close', () => { clearInterval(ka); clients.delete(res); });
      return;
    }
    if (m === 'GET' && url.pathname === '/api/state') {
      return json(res, 200, {
        goose: gooseState(), projects: db.projects().map((x: any) => ({ ...x, stand: projektstand.aktuell(x.folder) })), chats: db.chats().map(chatView), recipes: recipeView(), looseFolder: LOOSE_FOLDER, baseFolder: BASE_FOLDER, stand: standInfo(), update: update.status(),
        ohneFragen: ohneFragenAn(), stups: stupsAn(), autoMerge: db.getSetting('autoMerge') !== 'off', ueberwacher: db.getSetting('ueberwacher') === 'on',
        unterbrochen: wiedervorholen.hinweise(ROOT).map((e) => ({ chatId: e.chatId, titel: db.chat(e.chatId)?.title || e.titel || '', art: e.art, at: e.at })),
        koordinatoren: koordinator.alle(db)
      });
    }
    { const r = await routenEinspielStaende(req, res, url, m, parts); if (r !== WEITER) return; }
    if (m === 'POST' && url.pathname === '/api/projects') {
      const b = await readBody(req);
      const mode = b.mode === 'new' ? 'new' : 'open';
      let name = String(b.name || '').trim();
      let folder: string;
      if (mode === 'new') {
        if (!name) throw httpError(400, 'Projektname fehlt');
        const slug = slugOf(name);
        if (!slug) throw httpError(400, 'Der Projektname enthÃ¤lt keine verwendbaren Zeichen');
        folder = path.join(BASE_FOLDER, slug);
        if (fs.existsSync(folder) && fs.readdirSync(folder).length) throw httpError(409, 'Der Ordner existiert schon und ist nicht leer: ' + folder);
      } else {
        folder = path.resolve(String(b.folder || '').trim());
        if (!b.folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw httpError(400, 'Der Ordner existiert nicht');
        if (!name) name = path.basename(folder);
      }
      if (db.projects().some((p) => path.resolve(p.folder).toLowerCase() === folder.toLowerCase())) throw httpError(409, 'Dieser Ordner ist bereits ein Projekt');
      if (goose.status !== 'ready') throw httpError(503, 'Goose ist nicht verbunden');
      if (mode === 'new') fs.mkdirSync(folder, { recursive: true });
      const warnings: { step: string; text: string }[] = [];
      if (b.gitInit) { const w = await gitInit(folder, mode === 'new'); if (w) warnings.push({ step: 'git', text: w }); }
      if (b.setupAgents) { const w = setupAgents(folder); if (w) warnings.push({ step: 'agents', text: w }); }
      // S9: kein Rezeptchat mehr, der Chat startet als normaler Chat im Projektordner.
      const p = db.addProject(name, folder, null);
      broadcast({ type: 'project', project: p });
      const c = createChat(p.id, false);
      pushChat(c.id);
      return json(res, 201, { project: p, chat: chatView(c), warnings });
    }
    if (m === 'GET' && url.pathname === '/api/fs') return json(res, 200, fsList(url.searchParams.get('path') || ''));
    if (m === 'POST' && url.pathname === '/api/fs/mkdir') {
      const b = await readBody(req);
      const dir = fsMkdir(String(b.parent || ''), String(b.name || ''));
      return json(res, 201, fsList(dir));
    }
    if (m === 'POST' && url.pathname === '/api/projects/order') {
      const b = await readBody(req);
      if (!Array.isArray(b.ids)) throw httpError(400, 'ids fehlt');
      db.setProjectOrder(b.ids.map(String));
      broadcast({ type: 'reload' });
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && url.pathname === '/api/chats/order') {
      const b = await readBody(req);
      if (!Array.isArray(b.ids)) throw httpError(400, 'ids fehlt');
      db.setChatOrder(b.ids.map(String));
      broadcast({ type: 'reload' });
      return json(res, 200, { ok: true });
    }
    { const r = await routenAnbieter(req, res, url, m, parts); if (r !== WEITER) return; }
    { const r = await routenAusgabe(req, res, url, m, haupt); if (r !== WEITER) return; }
    { const r = await routenArtefakte(req, res, url, m); if (r !== WEITER) return; } { const r = await routenUpdate(req, res, url, m); if (r !== WEITER) return; } { const r = await routenVpn(req, res, url, m); if (r !== WEITER) return; }
    if (url.pathname === '/api/bericht/vorschau' && m === 'GET') { const z = (k: string) => Math.max(0, Math.min(100, Math.round(Number(url.searchParams.get(k) ?? 50) || 0))); return json(res, 200, { text: bericht.bauen(bericht.BEISPIEL, z('fach'), z('laenge')), stufe: bericht.stufeVon(z('fach')) }); }
    if (url.pathname === '/api/settings' && m === 'GET') return json(res, 200, settingsView());
    if (url.pathname === '/api/settings' && m === 'PUT') {
      const b = await readBody(req);
      if (typeof b.baseFolder === 'string') {
        const f = b.baseFolder.trim();
        if (!f) { db.setSetting('baseFolder', ''); BASE_FOLDER = DEFAULT_BASE; }
        else {
          if (!path.isAbsolute(f)) throw httpError(400, 'Der Basisordner muss ein absoluter Pfad sein');
          try { fs.mkdirSync(f, { recursive: true }); } catch (e: any) { throw httpError(400, 'Der Ordner lÃ¤sst sich nicht anlegen: ' + e.message); }
          db.setSetting('baseFolder', f); BASE_FOLDER = f;
        }
      }
      if (typeof b.looseFolder === 'string') {
        const f = b.looseFolder.trim();
        const def = path.join(os.homedir(), 'GooseProjekte', '_lose');
        if (!f) { db.setSetting('looseFolder', ''); LOOSE_FOLDER = def; }
        else {
          if (!path.isAbsolute(f)) throw httpError(400, 'Der Ordner muss ein absoluter Pfad sein');
          try { fs.mkdirSync(f, { recursive: true }); } catch (e: any) { throw httpError(400, 'Der Ordner lÃ¤sst sich nicht anlegen: ' + e.message); }
          db.setSetting('looseFolder', f); LOOSE_FOLDER = f;
        }
        fs.mkdirSync(LOOSE_FOLDER, { recursive: true });
      }
      if (typeof b.autoMerge === 'boolean') db.setSetting('autoMerge', b.autoMerge ? 'on' : 'off');
      if (typeof b.werkzeugpaar === 'boolean') werkzeugpaarUmstellen(b.werkzeugpaar);
      if (typeof b.autoPush === 'boolean') db.setSetting('autoPush', b.autoPush ? 'on' : 'off');
      if (typeof b.berichtRegler === 'boolean') db.setSetting('berichtRegler', b.berichtRegler ? 'on' : 'off');
      if (typeof b.artefaktHinweis === 'boolean') db.setSetting('artefaktHinweis', b.artefaktHinweis ? 'on' : 'off');
      if (typeof b.ohneFragen === 'boolean') db.setSetting('ohneRueckfragen', b.ohneFragen ? 'on' : 'off');
      if (typeof b.stups === 'boolean') db.setSetting('stups', b.stups ? 'on' : 'off'); if (typeof b.ueberwacher === 'boolean') db.setSetting('ueberwacher', b.ueberwacher ? 'on' : 'off');
      for (const k of ['chatFach', 'chatLaenge']) if (b[k] !== undefined) db.setSetting(k, String(Math.max(0, Math.min(100, Math.round(Number(b[k]) || 0)))));
      return json(res, 200, settingsView());
    }
    if (url.pathname === '/api/template/import' && m === 'POST') {
      const b = await readBody(req);
      const from = String(b.from || '');
      if (!from || !path.isAbsolute(from)) throw httpError(400, 'Ordner fehlt');
      const src = fs.existsSync(path.join(from, '.goose-agents')) ? path.join(from, '.goose-agents') : from;
      if (!fs.existsSync(path.join(src, 'orchestrator.yaml'))) throw httpError(400, 'In diesem Ordner liegt keine orchestrator.yaml. GewÃ¤hlt wird der Ordner .goose-agents oder ein Projekt, das ihn enthÃ¤lt.');
      const dest = templatePath();
      if (path.resolve(src).toLowerCase() === path.resolve(dest).toLowerCase()) throw httpError(400, 'Das ist schon die Vorlage');
      if (fs.existsSync(dest)) {
        if (!b.replace) throw httpError(409, 'Es gibt schon eine Vorlage. Zum Ersetzen bitte bestÃ¤tigen.');
        fs.renameSync(dest, dest + '.alt-' + Date.now());
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(src, dest, { recursive: true, filter: (f) => !/[\\/]\.git([\\/]|$)|__pycache__|node_modules/.test(f) });
      return json(res, 200, settingsView());
    }
    // Laufzustand je Projekt fÃ¼r die Seitenleiste (Zeile Arbeitsverlauf unter dem Projekt)
    if (m === 'GET' && url.pathname === '/api/plan/laeufe') {
      const out: Record<string, { zustand: 'ruht' | 'arbeitet' | 'wartet'; nr: string | null; note: string }> = {};
      for (const p of db.projects()) { const v: any = runner.view(p.id); const c = v?.cur; out[p.id] = { zustand: c ? (c.waiting ? 'wartet' : 'arbeitet') : 'ruht', nr: c ? String(c.itemId).slice(2) : null, note: String(v?.note || '') }; }
      return json(res, 200, { laeufe: out });
    }
    if (m === 'GET' && url.pathname === '/api/plan/summary') {
      const out: any[] = [];
      for (const p of db.projects()) { try { if (!fs.existsSync(path.join(p.folder, 'plan', 'vorhaben.json'))) continue; const pl0 = plan.loadPlan(p.folder); const sm = plan.summary(pl0); if (sm.total) out.push({ id: p.id, name: p.name, ...sm, lern: lernen.treffsicherheit(lernen.read(p.folder)), summe: lernen.summe(lernen.read(p.folder)), messungen: messungenView(p.folder, pl0), lauf: runner.view(p.id) }); } catch { /* unlesbare Liste Ã¼berspringen, der Reiter Vorhaben meldet den Fehler */ } }
      return json(res, 200, { projects: out });
    }
    if (m === 'GET' && url.pathname === '/api/auftraege') {
      const out = db.projects().map((p) => auftragOf(p)).filter(Boolean);
      return json(res, 200, { auftraege: out });
    }
    if (m === 'GET' && url.pathname === '/api/trash') {
      const n = (c: Chat) => ({ id: c.id, title: c.title, project_id: c.project_id });
      return json(res, 200, {
        archived: db.archivedProjects().map((p) => ({ id: p.id, name: p.name, at: p.archived_at })),
        deleted: [
          ...db.deletedProjects().map((p) => ({ kind: 'project', id: p.id, name: p.name, at: p.deleted_at, chats: db.chatsOfProject(p.id).length, folderGone: !!p.folder_gone })),
          ...db.deletedChats().map((c) => ({ kind: 'chat', id: c.id, name: c.title, at: c.deleted_at, project: c.project_id ? db.project(c.project_id)?.name || '' : 'Lose Chats' }))
        ].sort((a: any, b: any) => String(b.at).localeCompare(String(a.at))),
        _n: n.length
      });
    }
    // Reiter Lauf: laufende Vorhaben aller Projekte und arbeitende Chats (ausgelagert nach routen/lauf.ts, Schritt S8)
    { const r = await routenLauf(haupt, res, m, parts); if (r !== WEITER) return; }
    if (parts[1] === 'trash' && parts[2] && parts[3]) {
      const kind = parts[2]; const id = parts[3];
      if (m === 'POST' && parts[4] === 'restore') {
        if (kind === 'project') { const p = db.project(id); if (!p) throw httpError(404, 'Nicht gefunden'); if (p.folder_gone) throw httpError(409, 'Der Ordner wurde gelÃ¶scht, das Projekt lÃ¤sst sich nicht wiederherstellen'); db.restoreProject(id); }
        else if (kind === 'chat') { const c = db.chat(id); if (!c) throw httpError(404, 'Nicht gefunden'); if (c.project_id && db.project(c.project_id)?.deleted_at) throw httpError(409, 'Das Projekt dieses Chats ist gelÃ¶scht'); db.restoreChat(id); }
        else throw httpError(400, 'Unbekannte Art');
        broadcast({ type: 'reload' });
        return json(res, 200, { ok: true });
      }
      if (m === 'DELETE') {
        if (kind === 'project') { await purgeSessions(db.chatsOfProject(id)); db.purgeProject(id); }
        else if (kind === 'chat') { const c = db.chat(id); if (c) { await purgeSessions([c]); db.purgeChat(id); } }
        else throw httpError(400, 'Unbekannte Art');
        return json(res, 200, { ok: true });
      }
    }
    { const r = await routenProjektGit(req, res, url, m, parts); if (r !== WEITER) return; }
    { const r = await routenGitbuch(req, res, url, m, parts); if (r !== WEITER) return; }
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'files' && m === 'GET') {
      // Reiter Dateien, nur lesend: refs, list, content, diff
      const p = db.project(parts[2]); if (!p) throw httpError(404, 'Projekt nicht gefunden');
      if (!fs.existsSync(p.folder)) throw httpError(409, 'Der Projektordner existiert nicht mehr');
      try {
        const st: any = auftragOf(p)?.state || {};
        const rf = await files.refsOf(p.folder, String(st.basis_branch || ''), String(st.integrations_branch || ''));
        const what = parts[4] || 'refs';
        if (what === 'refs') return json(res, 200, rf);
        const ref = await files.cleanRef(p.folder, url.searchParams.get('ref'));
        if (what === 'list') return json(res, 200, await files.listFiles(p.folder, ref, rf.base));
        if (what === 'content') return json(res, 200, await files.readContent(p.folder, ref, url.searchParams.get('path')));
        if (what === 'diff') return json(res, 200, await files.readDiff(p.folder, ref, rf.base, url.searchParams.get('path')));
        if (what === 'raw') {
          // Rohdatei für die Vorschau von Bildern, Filmen, Ton und PDF
          const r = await files.readRaw(p.folder, ref, url.searchParams.get('path'));
          res.writeHead(200, { 'content-type': r.typ, 'content-length': r.buf.length, 'cache-control': 'no-store', 'content-disposition': 'inline' });
          return res.end(r.buf);
        }
        throw httpError(404, 'Unbekannte Abfrage');
      } catch (e: any) { if (e instanceof files.FilesError) throw httpError(e.status, e.message); throw e; }
    }
    // Arbeitsverlauf eines Projekts: Klick auf den Projektnamen Ã¶ffnet ihn, er wird bei Bedarf angelegt
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'verlauf' && !parts[4] && m === 'POST') {
      const p = db.project(parts[2]); if (!p) throw httpError(404, 'Projekt nicht gefunden');
      const id = ablaufChat(p.id); loadVerlauf(id); return json(res, 200, { chatId: id });
    }
    // Wer arbeitet: Live Stand des laufenden Vorhabens und Verlauf der letzten LÃ¤ufe (Reiter Lauf in der rechten Leiste)
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'modelle' && !parts[4] && m === 'GET') {
      const p = db.project(parts[2]); if (!p) throw httpError(404, 'Projekt nicht gefunden');
      const c = RS(p.id).cur; const pl = fs.existsSync(path.join(p.folder, 'plan', 'vorhaben.json')) ? plan.loadPlan(p.folder) : null;
      let live: any = null;
      if (c) {
        const win = usage.sumWindow(llDir(), c.start - 2000, Date.now() + 2000);
        live = { id: c.itemId, titel: pl?.items.find((x) => x.id === c.itemId)?.titel || c.itemId, start: c.start, schritt: c.schritt || '', wer: werLive(c), schritte: (c.wer || []).map((e) => ({ rolle: rollen.anzeigeName('rolle-' + e.rolle), abo: e.abo, rueckfall: e.rueckfall, nachZugang: !!e.nachZugang, t: e.t })), modelle: Object.values(win.modelle).map((x) => ({ rolle: rollen.anzeigeName(x.rolle), modell: x.modell, req: x.req, tok: x.tok })) };
      }
      const verlauf = lernen.read(p.folder).slice(-20).reverse().map((x) => ({ id: x.id, titel: pl?.items.find((y) => y.id === x.id)?.titel || x.id, at: x.at, modus: x.modus || '', profil: x.profil || '', netSec: x.ist.netSec, tok: x.ist.tok, verworfen: !!x.verworfen, verworfenAm: x.verworfenAm || null, wer: (x.ist as any).wer || null }));
      return json(res, 200, { live, verlauf });
    }
    { const rr = await routenRegister(haupt, req, res, url, m, parts); if (rr !== WEITER) return; }
    { const r = await routenVorhaben(req, res, url, m, parts); if (r !== WEITER) return; }
    { const r = await routenEinspielAnhalten(req, res, url, m, parts); if (r !== WEITER) return; }
    { const r = await routenAndroid(haupt, req, res, url, m, parts); if (r !== WEITER) return; }
    if (parts[1] === 'shutdown' && !parts[2] && m === 'POST') { json(res, 200, { ok: true }); setTimeout(shutdown, 200); return; }
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'preview') {
      const p = db.project(parts[2]); if (!p) throw httpError(404, 'Projekt nicht gefunden');
      const key = 'preview.' + p.id;
      if (m === 'GET' && !parts[4]) { const saved = db.getSetting(key); return json(res, 200, { url: saved || vurl.guessPreviewUrl(p.folder), saved: !!saved }); }
      if (m === 'PUT' && !parts[4]) { const b = await readBody(req); const u = vurl.cleanPreviewUrl(b.url); db.setSetting(key, u); return json(res, 200, { url: u, saved: true }); }
      if (m === 'GET' && parts[4] === 'check') return json(res, 200, await vurl.probePreview(vurl.cleanLocalPreviewUrl(url.searchParams.get('url'))));
    }
    if (parts[1] === 'projects' && parts[2] && parts[3] === 'archive' && m === 'POST') {
      const p = db.project(parts[2]);
      if (!p) throw httpError(404, 'Projekt nicht gefunden');
      const b = await readBody(req);
      const on = b.archive !== false;
      if (on) for (const c of db.chatsOfProject(p.id)) await stopChat(c);
      db.setProjectArchived(p.id, on);
      broadcast({ type: 'reload' });
      return json(res, 200, { ok: true });
    }
    if (parts[1] === 'projects' && parts[2] && !parts[3] && m === 'DELETE') {
      const p = db.project(parts[2]);
      if (!p) throw httpError(404, 'Projekt nicht gefunden');
      const b = await readBody(req);
      await removeProject(p, !!b.deleteFolder, String(b.confirmName || ''));
      broadcast({ type: 'reload' });
      return json(res, 200, { ok: true });
    }
    if (m === 'PATCH' && parts[1] === 'projects' && parts[2]) {
      const p = db.project(parts[2]);
      if (!p) throw httpError(404, 'Projekt nicht gefunden');
      const b = await readBody(req);
      const name = String(b.name || '').trim();
      if (!name) throw httpError(400, 'Projektname fehlt');
      db.renameProject(p.id, name);
      const np = db.project(p.id)!;
      broadcast({ type: 'project', project: np });
      return json(res, 200, { project: np });
    }
    // Bilder aus dem Chat: gespeicherte Dateien auflisten und ausliefern. Der Token darf als ?token= kommen, damit img-Tags laden.
    if (parts[1] === 'bilder' && m === 'GET') {
      const chatId = String(parts[2] || '');
      if (!/^[A-Za-z0-9-]{8,64}$/.test(chatId)) throw httpError(400, 'Chat fehlt');
      const datei = decodeURIComponent(String(parts[3] || ''));
      if (!datei) {
        return json(res, 200, { ordner: path.join(BILDER, chatId), bilder: db.bilder(chatId).map((b) => ({ ...b, pfad: path.join(BILDER, chatId, b.datei), url: '/api/bilder/' + chatId + '/' + b.datei })) });
      }
      if (!/^[A-Za-z0-9._-]{3,80}$/.test(datei)) throw httpError(400, 'Dateiname unzulaessig');
      const dateiPfad = path.join(BILDER, chatId, datei);
      if (!fs.existsSync(dateiPfad)) throw httpError(404, 'Bild nicht gefunden');
      const klein = datei.toLowerCase();
      const typ = klein.endsWith('.png') ? 'image/png' : (klein.endsWith('.jpg') || klein.endsWith('.jpeg')) ? 'image/jpeg' : klein.endsWith('.gif') ? 'image/gif' : 'image/webp';
      res.writeHead(200, { 'content-type': typ, 'cache-control': 'max-age=86400', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      return res.end(fs.readFileSync(dateiPfad));
    }

    if (m === 'POST' && url.pathname === '/api/chats') {
      const b = await readBody(req);
      if (goose.status !== 'ready') throw httpError(503, 'Goose ist nicht verbunden');
      // Unterchat mit eigenem Arbeitszweig: eigener Worktree <projekt>.wt/chat-<id> auf Zweig chat/<id>, ausgehend vom aktuellen Stand
      let inFolder: string | undefined;
      if (b.branch && b.projectId) {
        const bp = db.project(String(b.projectId));
        if (!bp) throw httpError(404, 'Projekt nicht gefunden');
        const cid = Date.now().toString(36);
        const wt = bp.folder.replace(/[\\/]+$/, '') + '.wt' + path.sep + 'chat-' + cid;
        try { await raeumeArbeitsordner(bp.folder, wt); await git(bp.folder, ['-c', 'core.autocrlf=false', 'worktree', 'add', '-b', 'chat/' + cid, wt, 'HEAD'], 60000); }
        catch (e: any) { throw httpError(409, 'Der eigene Arbeitszweig lieÃŸ sich nicht anlegen (braucht ein Git Repository mit mindestens einem Commit): ' + String(e?.message || e).slice(0, 300)); }
        inFolder = wt;
      }
      const c = createChat(b.projectId || null, !!b.recipe, b.folder ? String(b.folder) : undefined, inFolder);
      const wunsch = typeof b.title === 'string' ? b.title.trim().slice(0, 120) : '';
      if (wunsch) { db.setTitle(c.id, wunsch); (L(c.id) as any).wunschTitel = wunsch; }
      pushChat(c.id);
      return json(res, 201, { chat: chatView(c) });
    }
    { const rw = await routenWerkzeuge(haupt, req, res, url, m, parts); if (rw !== WEITER) return; }
    { if (await routenDoc(req, res, url, m, parts) !== WEITER) return; const r = await routenChats(req, res, url, m, parts); if (r !== WEITER) return; }
  } catch (e: any) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) json(res, status, { error: e.message || String(e) });
  }
});

server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Goose WebUI: http://127.0.0.1:${PORT}`);
  if (LAN) for (const a of lanAdressen()) console.log(`Im Heimnetz: http://${a}:${PORT}`);
  console.log(`Goose: ${GOOSE_BIN}`);
});
goose.start().then(() => {
  console.log(`Goose ${goose.version} verbunden${goose.versionMismatch ? ` (getestet ist ${TESTED_GOOSE_VERSION})` : ''}`);
  void wiedervorholenStarten(); for (const pr of db.projects()) void raeumeProjektAuf(String(pr.folder)).then((n) => { if (n) console.log('Arbeitsordner aufgeraeumt: ' + n + ' Reste in ' + pr.folder); }).catch(() => { /* kein Git */ });
  commitwache.starten({ projekte: () => db.projects().map((p: any) => ({ id: p.id, folder: p.folder })), git, stand: () => standInfo(), chatTitel: (id) => db.chat(id)?.title || '', zuordnen: chatZuCommit, geaendert: (id) => broadcast({ type: 'plan', projectId: id }), log: (t) => console.log(t) });
}).catch((e) => console.error('Goose konnte nicht gestartet werden:', e.message));

// Nach Updates sehen: kurz nach dem Start einmal und danach taeglich. Fehler bleiben still,
// die Einstellungen zeigen sie. Der Start wird dadurch nicht aufgehalten.
update.starten(); pruefstand.takt(haupt); // Prüfstand misst im Leerlauf

// Zweiter, unsichtbarer Browser nur fuer die eigene Oberflaeche. Er darf ausschliesslich diesen Server oeffnen,
// damit ein Agent die Oberflaeche selbst pruefen kann (Bild, Text, Klick nach Text).
const pb = new WorkspaceBrowser({ headless: true, breite: 1440, hoehe: 900, leerlaufMs: 5 * 60 * 1000, proxy: { erlaubteZiele: ['127.0.0.1:' + PORT, 'localhost:' + PORT] } });
const wb = new WorkspaceBrowser({ proxy: { erlaubteZiele: ['127.0.0.1:' + vorschau.PORT, 'localhost:' + vorschau.PORT] } });
function shutdown() { void wb.stop(); goose.stop(); server.close(); setTimeout(() => process.exit(0), 1500); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

