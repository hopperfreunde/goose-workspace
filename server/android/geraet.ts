// Das Vorschau-Geraet: ein einzelner Android-Emulator, den die Oberflaeche starten, ansehen und bedienen kann.
// Er laeuft ohne Fenster (die Bildausgabe geht an die Oberflaeche, nicht an den Schreibtisch) und wird nur auf
// Anforderung gestartet, damit er nicht dauerhaft Speicher belegt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as adb from './adb.ts';
import { bestand } from './sdk.ts';

export const AVD = 'goose-vorschau';
export const ABBILD = 'system-images;android-36;google_apis;x86_64';

export function emulatorExe(sdk: string): string {
  return path.join(sdk, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator');
}
export function avdmanagerExe(sdk: string): string {
  return path.join(sdk, 'cmdline-tools', 'latest', 'bin', process.platform === 'win32' ? 'avdmanager.bat' : 'avdmanager');
}

// Der angelegte Emulator liegt im Benutzerprofil, nicht im Projekt: er ueberlebt jeden Neubau der Oberflaeche.
export function avdOrdner(): string {
  return process.env.ANDROID_AVD_HOME || path.join(os.homedir(), '.android', 'avd');
}
export function avdVorhanden(): boolean {
  try { return fs.existsSync(path.join(avdOrdner(), AVD + '.avd')); } catch { return false; }
}

// In der Datei config.ini des Emulators steht, wie breit und hoch das Bild ist; daraus ergibt sich die Umrechnung
// von Klicks in Geraetepunkte. Fehlt sie, gelten die Werte des Standardschemas.
export function aufloesung(): { breite: number; hoehe: number } {
  try {
    const t = fs.readFileSync(path.join(avdOrdner(), AVD + '.avd', 'config.ini'), 'utf8');
    const zahl = (n: string) => Number((new RegExp('^' + n + '\\s*=\\s*(\\d+)', 'm').exec(t) || [])[1]) || 0;
    const breite = zahl('hw.lcd.width');
    const hoehe = zahl('hw.lcd.height');
    if (breite && hoehe) return { breite, hoehe };
  } catch { /* noch nicht angelegt */ }
  return { breite: 1080, hoehe: 2400 };
}

// Ein Tippen in der Oberflaeche kommt in Bildpunkten des Rahmens; das Geraet erwartet seine eigenen Punkte.
export function aufGeraet(x: number, y: number, rahmenBreite: number, rahmenHoehe: number, geraet = aufloesung()) {
  if (!rahmenBreite || !rahmenHoehe) return { x: 0, y: 0 };
  return {
    x: Math.round((x / rahmenBreite) * geraet.breite),
    y: Math.round((y / rahmenHoehe) * geraet.hoehe),
  };
}

export type Stand = {
  sdk: string | null; emulator: boolean; abbilder: string[]; avd: boolean;
  geraete: string[]; fremd: string[]; laeuft: boolean; seit: number; meldung: string;
};

let gestartet = 0;
let meldung = '';
let prozess: ReturnType<typeof spawn> | null = null;

export async function stand(sdk: string | null): Promise<Stand> {
  const leer: Stand = { sdk, emulator: false, abbilder: [], avd: false, geraete: [], fremd: [], laeuft: false, seit: 0, meldung };
  if (!sdk) { leer.meldung = 'Kein Android-SDK gefunden.'; return leer; }
  leer.emulator = fs.existsSync(emulatorExe(sdk));
  leer.avd = avdVorhanden();
  try { leer.abbilder = bestand(sdk).abbilder.map((a) => a.replace(/;/g, ':')); } catch { leer.abbilder = []; }
  const d = await adb.adb(sdk, ['devices'], { zeit: 8000 });
  if (d.ok) { const g = adb.geraeteAus(d.text); leer.geraete = g.serien; leer.fremd = g.fremd; leer.laeuft = g.serien.length > 0; }
  else leer.meldung = d.text || meldung;
  leer.seit = leer.laeuft ? gestartet : 0;
  return leer;
}

// Der Emulator wird als eigener Prozess gestartet, damit ein Neustart der Oberflaeche ihn nicht mitreisst.
export async function anlegen(sdk: string, abbild = ABBILD): Promise<{ ok: boolean; meldung: string }> {
  if (avdVorhanden()) return { ok: true, meldung: 'Der Emulator ist schon angelegt.' };
  const r = await adb.ruf(avdmanagerExe(sdk), ['create', 'avd', '-n', AVD, '-k', abbild, '-d', 'pixel_6', '--force'], { zeit: 120000, eingabe: 'no\n' });
  if (!r.ok && !avdVorhanden()) return { ok: false, meldung: 'Emulator anlegen fehlgeschlagen: ' + r.text.slice(0, 400) };
  return { ok: true, meldung: 'Emulator angelegt.' };
}

export async function starten(sdk: string): Promise<{ ok: boolean; meldung: string }> {
  const s = await stand(sdk);
  if (s.laeuft) return { ok: true, meldung: 'Der Emulator läuft schon.' };
  if (!s.emulator) return { ok: false, meldung: 'Der Emulator ist nicht installiert. Im SDK fehlt das Paket «emulator».' };
  if (!s.avd) { const a = await anlegen(sdk); if (!a.ok) return a; }
  const args = ['-avd', AVD, '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot-save', '-gpu', 'swiftshader_indirect', '-memory', '1536', '-cores', '2', '-netdelay', 'none', '-netspeed', 'full'];
  try {
    prozess = spawn(emulatorExe(sdk), args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: process.env });
    const datei = path.join(os.tmpdir(), 'goose-emulator.log');
    const fd = fs.openSync(datei, 'a');
    prozess.stdout?.on('data', (d) => { try { fs.writeSync(fd, d); } catch { /* Protokoll voll */ } });
    prozess.stderr?.on('data', (d) => { try { fs.writeSync(fd, d); } catch { /* Protokoll voll */ } });
    prozess.on('exit', (c) => { meldung = 'Der Emulator wurde beendet (Code ' + c + ').'; gestartet = 0; });
    prozess.unref();
    gestartet = Date.now();
  } catch (e: any) { return { ok: false, meldung: 'Start fehlgeschlagen: ' + e.message }; }
  return { ok: true, meldung: 'Emulator startet. Das dauert beim ersten Mal ein bis zwei Minuten.' };
}

// Warten, bis Android wirklich hochgefahren ist: das Geraet erscheint frueher als das Betriebssystem.
export async function warteAufStart(sdk: string, sekunden = 180): Promise<{ ok: boolean; meldung: string }> {
  const bis = Date.now() + sekunden * 1000;
  let letzte = '';
  while (Date.now() < bis) {
    const d = await adb.adb(sdk, ['devices'], { zeit: 6000 });
    const g = adb.geraeteAus(d.text);
    const geraet = g.serien.find((x) => x.startsWith('emulator-'));
    if (geraet) {
      const b = await adb.adb(sdk, ['shell', 'getprop', 'sys.boot_completed'], { zeit: 6000, geraet });
      if (/1/.test(b.text)) { await entsperren(sdk, geraet); return { ok: true, meldung: 'Android ist bereit.' }; }
      letzte = 'Android fährt noch hoch.';
    } else letzte = g.fremd.length ? 'Das Gerät meldet sich, ist aber noch nicht bereit (' + g.fremd.join(', ') + ').' : 'Der Emulator meldet sich noch nicht.';
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { ok: false, meldung: letzte || 'Der Emulator ist nicht rechtzeitig bereit geworden.' };
}

export async function entsperren(sdk: string, geraet: string) {
  await adb.adb(sdk, ['shell', 'wm', 'dismiss-keyguard'], { geraet, zeit: 6000 });
  await adb.adb(sdk, ['shell', 'input', 'keyevent', '82'], { geraet, zeit: 6000 });
}

export async function stoppen(sdk: string): Promise<{ ok: boolean; meldung: string }> {
  const s = await stand(sdk);
  for (const g of s.geraete) await adb.adb(sdk, ['emu', 'kill'], { geraet: g, zeit: 8000 });
  gestartet = 0; meldung = 'Der Emulator wurde beendet.';
  return { ok: true, meldung: 'Emulator beendet.' };
}

// Ein Bildschirmfoto als PNG. screencap braucht rund eine Viertelsekunde; mehr als vier Bilder je Sekunde
// sind damit nicht drin, und mehr braucht eine Vorschau auch nicht.
export async function bild(sdk: string, geraet: string): Promise<{ ok: boolean; png: Buffer; meldung: string }> {
  const r = await adb.adb(sdk, ['exec-out', 'screencap', '-p'], { geraet, zeit: 15000 });
  if (!r.ok || r.roh.length < 100) return { ok: false, png: Buffer.alloc(0), meldung: r.text || 'Kein Bild erhalten.' };
  return { ok: true, png: r.roh, meldung: '' };
}
