// Android-Werkzeuge finden: Das SDK liegt bei diesem Rechner unter ~/Android/Sdk, wurde aber nie in die Umgebung
// eingetragen. Gradle, adb und der Emulator suchen es in ANDROID_HOME; ohne das schlaegt jeder Android-Lauf fehl
// («SDK location not found»). Dieses Modul sucht den Ordner einmal und setzt die Variablen fuer alle Kindprozesse.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Reihenfolge: was von aussen gesetzt ist, gilt; danach die ueblichen Orte. GOOSE_ANDROID_SDK erzwingt einen Ordner.
export function kandidaten(env: NodeJS.ProcessEnv = process.env): string[] {
  const ausEnv = [env.GOOSE_ANDROID_SDK, env.ANDROID_HOME, env.ANDROID_SDK_ROOT];
  const ueblich = [path.join(os.homedir(), 'Android', 'Sdk'), path.join(os.homedir(), 'Library', 'Android', 'sdk'), '/usr/lib/android-sdk'];
  return [...ausEnv, ...ueblich].filter((x): x is string => !!x && !!x.trim()).map((x) => x.trim());
}

// Ein Ordner gilt als SDK, wenn er die Werkzeuge enthaelt, an denen Gradle sich festhaelt.
export function istSdk(ordner: string): boolean {
  try {
    const p = path.join(ordner, 'platform-tools');
    return fs.existsSync(path.join(p, process.platform === 'win32' ? 'adb.exe' : 'adb'));
  } catch { return false; }
}

export function findeSdk(k: string[] = kandidaten()): string | null {
  for (const x of k) { if (istSdk(x)) return path.resolve(x); }
  return null;
}

// Was im SDK liegt, entscheidet ueber die Moeglichkeiten der Vorschau: ohne Emulator kein Android-Bild,
// ohne Systemabbild kein Start. Fehlende Teile werden benannt, damit die Oberflaeche sagen kann, was fehlt.
export type Bestand = { ordner: string; adb: boolean; emulator: boolean; abbilder: string[]; geraete: string[] };
export function bestand(ordner: string): Bestand {
  const da = (p: string) => fs.existsSync(p);
  const exe = (n: string) => process.platform === 'win32' ? n + '.exe' : n;
  const abbilder: string[] = [];
  const basis = path.join(ordner, 'system-images');
  try {
    for (const a of fs.readdirSync(basis)) for (const b of fs.readdirSync(path.join(basis, a))) for (const c of fs.readdirSync(path.join(basis, a, b))) abbilder.push(`${a};${b};${c}`);
  } catch { /* kein Systemabbild vorhanden */ }
  const geraete: string[] = [];
  try { const d = path.join(ordner, 'platforms'); for (const x of fs.readdirSync(d)) if (x.startsWith('android-')) geraete.push(x); } catch { /* keine Plattform */ }
  return { ordner, adb: da(path.join(ordner, 'platform-tools', exe('adb'))), emulator: da(path.join(ordner, 'emulator', exe('emulator'))), abbilder: [...new Set(abbilder)], geraete };
}

// Gradle braucht einen Java-Compiler, nicht nur eine Laufzeit. Auf diesem Rechner war nur ein JRE installiert,
// und Gradle brach mit «does not provide the required capabilities: [JAVA_COMPILER]» ab – ein Fehler, der wie ein
// Projektfehler aussieht, aber keiner ist. Deshalb wird das JDK genauso gesucht wie das SDK und als JAVA_HOME gesetzt.
export function jdkKandidaten(env: NodeJS.ProcessEnv = process.env): string[] {
  const b: string[] = [env.GOOSE_JAVA_HOME || '', env.JAVA_HOME || ''];
  const heim = os.homedir();
  b.push(path.join(heim, 'android-studio', 'jbr'), path.join(heim, 'Android', 'android-studio', 'jbr'),
    '/opt/android-studio/jbr', '/usr/local/android-studio/jbr', '/snap/android-studio/current/jbr');
  // Die ueblichen Ablagen enthalten je einen Ordner pro JDK; gesucht wird im Ordner selbst und eine Ebene darunter.
  for (const basis of ['/usr/lib/jvm', path.join(heim, '.jdks'), path.join(heim, '.sdkman', 'candidates', 'java'), path.join(heim, 'opt'), 'C:\\Program Files\\Java', 'C:\\Program Files\\Eclipse Adoptium']) {
    try { for (const x of fs.readdirSync(basis)) b.push(path.join(basis, x)); } catch { /* Ablage fehlt */ }
  }
  return [...new Set(b.filter((x) => !!x && !!x.trim()).map((x) => x.trim()))];
}

// Ein Ordner ist ein JDK, wenn darin ein Compiler liegt. Das unterscheidet ihn von einem reinen JRE.
export function istJdk(ordner: string): boolean {
  try { return fs.existsSync(path.join(ordner, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac')); } catch { return false; }
}

export function findeJdk(k: string[] = jdkKandidaten()): string | null {
  for (const x of k) { if (istJdk(x)) return path.resolve(x); }
  return null;
}

// Einmal beim Serverstart aufrufen: danach erben Kindprozesse (Gradle, agentctl, Pruefstand) die Variablen.
export function richtetEin(k: string[] = kandidaten(), env: NodeJS.ProcessEnv = process.env): { ordner: string | null; gesetzt: string[]; jdk: string | null } {
  const jdk = findeJdk();
  const gesetzt: string[] = [];
  if (jdk && env.JAVA_HOME !== jdk) {
    env.JAVA_HOME = jdk; gesetzt.push('JAVA_HOME');
    // Der Compiler muss vor einer bloßen Laufzeit im PATH stehen, sonst nimmt Gradle wieder das JRE.
    const jbin = path.join(jdk, 'bin');
    const teileJ = String(env.PATH || '').split(path.delimiter).filter(Boolean).filter((x) => x !== jbin);
    env.PATH = [jbin, ...teileJ].join(path.delimiter);
  }
  const ordner = findeSdk(k);
  if (!ordner) return { ordner: null, gesetzt, jdk };
  for (const n of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) {
    if (env[n] !== ordner) { env[n] = ordner; gesetzt.push(n); }
  }
  const teile = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  let neu = false;
  for (const u of [path.join(ordner, 'emulator'), path.join(ordner, 'platform-tools'), path.join(ordner, 'cmdline-tools', 'latest', 'bin')]) {
    if (fs.existsSync(u) && !teile.includes(u)) { teile.unshift(u); neu = true; }
  }
  if (neu) { env.PATH = teile.join(path.delimiter); gesetzt.push('PATH'); }
  return { ordner, gesetzt, jdk };
}

// Beim Laden gleich die Umgebung richten: Gradle und die Vorschau brauchen ANDROID_HOME ab dem ersten Aufruf,
// sonst scheitert jeder Android-Lauf mit «SDK location not found».
richtetEin();
