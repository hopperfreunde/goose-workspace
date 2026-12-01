// Die App eines Projekts auf dem Vorschau-Geraet sichtbar machen: bauen, installieren, starten.
// Gebaut wird nur auf Anforderung; ein Build dauert Minuten und wuerde eine Vorschau sonst dauernd blockieren.
import fs from 'node:fs';
import path from 'node:path';
import * as adb from './adb.ts';
import { findeJdk } from './sdk.ts';

const zuletzt = new Map<string, { apk: string; paket: string; zeit: number }>();
const baut = new Map<string, boolean>();

// Was zuletzt auf dem Geraet landete, muss einen Serverneustart ueberleben: sonst steht nach jedem Einspielen
// «zuletzt installiert» leer da und die App wird nach einem Geraetestart nicht mehr von selbst geoeffnet.
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const ABLAGE = process.env.GOOSE_ANDROID_ABLAGE?.trim() || path.join(ROOT, 'data', 'android');
const DATEI = path.join(ABLAGE, 'zuletzt.json');

function merke(ordner: string, eintrag: { apk: string; paket: string; zeit: number }) {
  zuletzt.set(ordner, eintrag);
  try {
    fs.mkdirSync(ABLAGE, { recursive: true });
    const alle: Record<string, unknown> = {};
    try { Object.assign(alle, JSON.parse(fs.readFileSync(DATEI, 'utf8'))); } catch { /* erste Datei */ }
    alle[ordner] = eintrag;
    fs.writeFileSync(DATEI, JSON.stringify(alle, null, 2));
  } catch { /* Die Anzeige kommt auch ohne Datei aus. */ }
}

function lade() {
  try {
    const alle = JSON.parse(fs.readFileSync(DATEI, 'utf8'));
    for (const [k, v] of Object.entries(alle)) {
      const e = v as { apk?: string; paket?: string; zeit?: number };
      if (e?.paket) zuletzt.set(k, { apk: String(e.apk || ''), paket: String(e.paket), zeit: Number(e.zeit) || 0 });
    }
  } catch { /* noch nichts gemerkt */ }
}
lade();

export function istAndroidProjekt(ordner: string): boolean {
  try {
    const wrapper = process.platform === 'win32' ? 'gradlew.bat' : 'gradlew';
    const manifest = ['app/src/main/AndroidManifest.xml', 'src/main/AndroidManifest.xml'].some((x) => fs.existsSync(path.join(ordner, x)));
    const bau = ['app/build.gradle.kts', 'app/build.gradle', 'build.gradle.kts', 'build.gradle'].some((x) => fs.existsSync(path.join(ordner, x)));
    return fs.existsSync(path.join(ordner, wrapper)) && manifest && bau;
  } catch { return false; }
}

// In den Bauordnern liegen oft auch aeltere APKs; das neueste gewinnt, denn nur das gehoert zum Code von jetzt.
export function neuestesApk(ordner: string): string | null {
  const treffer: { p: string; t: number }[] = [];
  const suche = (d: string, tiefe: number) => {
    if (tiefe > 6 || treffer.length > 40) return;
    let eintraege: fs.Dirent[] = [];
    try { eintraege = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of eintraege) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!/^(node_modules|\.gradle|\.git)$/.test(e.name)) suche(p, tiefe + 1); }
      else if (/\.apk$/i.test(e.name)) { try { treffer.push({ p, t: fs.statSync(p).mtimeMs }); } catch { /* weg */ } }
    }
  };
  suche(path.join(ordner, 'app'), 0);
  treffer.sort((a, b) => b.t - a.t);
  return treffer[0]?.p || null;
}

// Bauen braucht das SDK, sonst bricht Gradle mit «SDK location not found» ab. Der Wrapper wird ausgefuehrt,
// nicht mit «sh» aufgerufen, damit er auf beiden Systemen gleich funktioniert.
export async function bauen(ordner: string, sdk: string, zusatz: string[] = [], melden?: (t: string) => void): Promise<{ ok: boolean; meldung: string; apk?: string }> {
  if (baut.get(ordner)) return { ok: false, meldung: 'Es läuft schon ein Bau für dieses Projekt.' };
  // Ohne Compiler scheitert Gradle erst nach einer halben Minute mit einer Meldung, die wie ein Projektfehler aussieht.
  // Besser gleich sagen, was fehlt: ein JDK, keine bloße Laufzeit.
  if (!findeJdk()) return { ok: false, meldung: 'Auf diesem Rechner fehlt ein Java-Compiler (JDK); vorhanden ist nur eine Laufzeit. Gradle kann so nichts bauen. Abhilfe: ein JDK installieren (Android Studio bringt eines mit) oder GOOSE_JAVA_HOME auf einen JDK-Ordner setzen.' };
  baut.set(ordner, true);
  try {
    const wrapper = path.join(ordner, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
    if (process.platform !== 'win32') { try { fs.chmodSync(wrapper, 0o755); } catch { /* schon ausführbar */ } }
    // Nur die App bauen, nicht jedes Beiprojekt daneben: ein Wurzelaufruf baut auch Testmodule und dauert dadurch
    // unnötig lange. Ein kalter Bau dieses Projekts hat die frühere Grenze von 15 Minuten überschritten.
    const ziel = fs.existsSync(path.join(ordner, 'app', 'build.gradle.kts')) || fs.existsSync(path.join(ordner, 'app', 'build.gradle'))
      ? ':app:assembleDebug' : 'assembleDebug';
    // Gradle meldet jede Aufgabe in einer Zeile «> Task :app:…». Diese Zeilen gehen an die Oberfläche, damit ein
    // langer Bau nicht wie ein hängender Knopf aussieht.
    let rest = '';
    const beiDaten = (t: string) => {
      if (!melden) return;
      rest += t;
      const zeilen = rest.split(/\r?\n/);
      rest = zeilen.pop() || '';
      for (const z of zeilen) { const m = /^> Task (\S+)/.exec(z.trim()); if (m) melden('Gradle: ' + m[1]); }
    };
    const r = await adb.ruf(wrapper, [ziel, '--console=plain', ...zusatz], { zeit: 2700000, cwd: ordner, beiDaten });
    if (!r.ok) return { ok: false, meldung: 'Der Bau ist gescheitert: ' + letzteZeilen(r.text) };
    const apk = neuestesApk(ordner);
    if (!apk) return { ok: false, meldung: 'Der Bau lief durch, aber ich finde keine APK.' };
    return { ok: true, meldung: 'Gebaut: ' + path.relative(ordner, apk), apk };
  } finally { baut.set(ordner, false); }
}

function letzteZeilen(t: string, n = 6): string {
  const z = String(t || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return z.slice(-n).join(' | ').slice(0, 600);
}

// Der Paketname steht im Manifest der APK. apkanalyzer liest ihn aus, ohne dass die APK installiert sein muss.
export async function paketname(sdk: string, apk: string): Promise<string> {
  const exe = path.join(sdk, 'cmdline-tools', 'latest', 'bin', process.platform === 'win32' ? 'apkanalyzer.bat' : 'apkanalyzer');
  const r = await adb.ruf(exe, ['manifest', 'application-id', apk], { zeit: 60000 });
  const name = r.text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).pop() || '';
  return /^[a-zA-Z0-9_.]+$/.test(name) ? name : '';
}

export async function installieren(sdk: string, geraet: string, apk: string): Promise<{ ok: boolean; meldung: string }> {
  const r = await adb.adb(sdk, ['install', '-r', '-t', apk], { geraet, zeit: 300000 });
  const text = r.text || '';
  if (!r.ok || (/Failure|Error/i.test(text) && !/Success/i.test(text))) return { ok: false, meldung: 'Installieren gescheitert: ' + text.slice(0, 400) };
  return { ok: true, meldung: 'App installiert.' };
}

// Starten ueber den Launcher-Eintrag, damit wir keine Activity-Namen raten muessen.
export async function starten(sdk: string, geraet: string, paket: string): Promise<{ ok: boolean; meldung: string }> {
  if (!paket) return { ok: false, meldung: 'Ohne Paketnamen kann ich die App nicht starten.' };
  const r = await adb.adb(sdk, ['shell', 'monkey', '-p', paket, '-c', 'android.intent.category.LAUNCHER', '1'], { geraet, zeit: 30000 });
  if (/No activities found/i.test(r.text)) return { ok: false, meldung: 'Die App hat keinen Startbildschirm für den Launcher.' };
  await new Promise((x) => setTimeout(x, 1500));
  return { ok: true, meldung: 'App gestartet.' };
}

// Bauen, installieren, starten in einem Zug. Das Ergebnis nennt jeden Schritt, damit ein Fehlschlag zuzuordnen ist.
export async function aufsGeraet(ordner: string, sdk: string, geraet: string, zusatz: string[] = [], melden?: (t: string) => void): Promise<{ ok: boolean; schritte: string[]; paket: string; apk: string }> {
  const schritte: string[] = [];
  if (!istAndroidProjekt(ordner)) return { ok: false, schritte: ['Im Projektordner liegt kein Android-Projekt mit Gradle-Wrapper.'], paket: '', apk: '' };
  const b = await bauen(ordner, sdk, zusatz, melden);
  schritte.push(b.meldung);
  if (!b.ok || !b.apk) return { ok: false, schritte, paket: '', apk: '' };
  const paket = await paketname(sdk, b.apk);
  schritte.push(paket ? 'Paket: ' + paket : 'Paketname konnte nicht gelesen werden.');
  const i = await installieren(sdk, geraet, b.apk);
  schritte.push(i.meldung);
  if (!i.ok) return { ok: false, schritte, paket, apk: b.apk };
  const s = await starten(sdk, geraet, paket);
  schritte.push(s.meldung);
  if (s.ok) merke(ordner, { apk: b.apk, paket, zeit: Date.now() });
  return { ok: s.ok, schritte, paket, apk: b.apk };
}

// Auch ein Start von Hand zaehlt: sonst steht nach einem Geraetestart «zuletzt installiert» leer da und die App
// kommt nicht von selbst auf den Schirm, obwohl sie installiert ist.
export function merkeStart(ordner: string, paket: string) {
  if (!paket) return;
  const alt = zuletzt.get(ordner);
  merke(ordner, { apk: alt?.apk || '', paket, zeit: Date.now() });
}

// Welche App zu einem Projekt gehoert, steht in seinem Gradle-Bau. Damit findet die Vorschau die App auch dann,
// wenn sie nicht ueber «Bauen» installiert wurde und deshalb kein Vermerk ueber sie existiert.
export function paketImProjekt(ordner: string): string {
  for (const k of ['app/build.gradle.kts', 'app/build.gradle', 'build.gradle.kts', 'build.gradle']) {
    try {
      const t = fs.readFileSync(path.join(ordner, k), 'utf8');
      const m = /applicationId\s*=?\s*["']([A-Za-z0-9_.]+)["']/.exec(t) || /namespace\s*=?\s*["']([A-Za-z0-9_.]+)["']/.exec(t);
      if (m) return m[1];
    } catch { /* naechste Datei */ }
  }
  return '';
}

export async function istInstalliert(sdk: string, geraet: string, paket: string): Promise<boolean> {
  if (!paket) return false;
  const r = await adb.adb(sdk, ['shell', 'pm', 'list', 'packages', paket], { geraet, zeit: 15000 });
  return r.ok && r.text.includes('package:' + paket);
}

export function zuletztInstalliert(ordner: string) { return zuletzt.get(ordner) || null; }
export function bautGerade(ordner: string) { return !!baut.get(ordner); }

// Absturzspuren: die letzten Zeilen von logcat, gefiltert auf Fehler und Abstuerze der App.
export async function logcat(sdk: string, geraet: string, paket: string, zeilen = 120): Promise<string> {
  const r = await adb.adb(sdk, ['shell', 'logcat', '-d', '-t', String(zeilen * 4)], { geraet, zeit: 20000 });
  const wichtig = r.text.split(/\r?\n/).filter((z) => /FATAL|Exception|AndroidRuntime|Error/i.test(z) && (!paket || z.includes(paket) || /FATAL|AndroidRuntime/.test(z)));
  return wichtig.slice(-zeilen).join('\n') || 'Keine Fehlerzeilen im Protokoll.';
}
