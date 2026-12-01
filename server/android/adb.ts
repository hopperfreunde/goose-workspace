// Aufrufe an adb und an die anderen Android-Werkzeuge. Eine Stelle, damit Zeitgrenzen und Fehlertexte ueberall
// gleich sind: ein haengendes adb darf die Oberflaeche nicht mitnehmen, und ein Abbruch muss als solcher ankommen.
import { spawn } from 'node:child_process';

export type Aus = { code: number; ok: boolean; text: string; roh: Buffer };

// Fuehrt ein Werkzeug aus und sammelt Ausgabe als Rohbytes (Bildschirmfotos sind Binaerdaten).
// zeit in Millisekunden; nach Ablauf wird der Prozess beendet und code ist -1.
export function ruf(exe: string, args: string[], o: { zeit?: number; cwd?: string; eingabe?: string; beiDaten?: (t: string) => void } = {}): Promise<Aus> {
  const zeit = o.zeit ?? 20000;
  return new Promise((fertig) => {
    let p: ReturnType<typeof spawn>;
    try { p = spawn(exe, args, { cwd: o.cwd, windowsHide: true, env: process.env }); }
    catch (e: any) { fertig({ code: -1, ok: false, text: 'Start fehlgeschlagen: ' + e.message, roh: Buffer.alloc(0) }); return; }
    const teile: Buffer[] = [];
    let zeitgeber: NodeJS.Timeout | null = null;
    const ende = (code: number, zusatz = '') => {
      if (zeitgeber) { clearTimeout(zeitgeber); zeitgeber = null; }
      const roh = Buffer.concat(teile);
      fertig({ code, ok: code === 0, text: roh.toString('utf8').trim() + (zusatz ? '\n' + zusatz : ''), roh });
    };
    zeitgeber = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* schon weg */ } }, zeit);
    const bei = o.beiDaten;
    p.stdout?.on('data', (d: Buffer) => { teile.push(d); if (bei) { try { bei(d.toString('utf8')); } catch { /* Zuhörer stört nicht */ } } });
    p.stderr?.on('data', (d: Buffer) => { teile.push(d); if (bei) { try { bei(d.toString('utf8')); } catch { /* Zuhörer stört nicht */ } } });
    p.on('error', (e: any) => ende(-1, 'Start fehlgeschlagen: ' + e.message));
    p.on('close', (code: number | null) => ende(code ?? -1, code === null ? 'ohne Ergebnis abgebrochen (Zeitgrenze ' + zeit + ' ms)' : ''));
    if (o.eingabe !== undefined) { try { p.stdin?.write(o.eingabe); p.stdin?.end(); } catch { /* kein Eingabekanal */ } }
  });
}

// adb braucht immer das gleiche Gerät. Ohne Seriennummer nimmt es das einzige verbundene; mit suchen wir gezielt.
export function adb(sdk: string, args: string[], o: { zeit?: number; geraet?: string } = {}): Promise<Aus> {
  const exe = sdk + '/platform-tools/' + (process.platform === 'win32' ? 'adb.exe' : 'adb');
  const vorn = o.geraet ? ['-s', o.geraet] : [];
  return ruf(exe, [...vorn, ...args], { zeit: o.zeit });
}

// Verbundene Geräte aus «adb devices». Emulatoren melden sich als emulator-5554.
export function geraeteAus(text: string): { serien: string[]; fremd: string[] } {
  const serien: string[] = []; const fremd: string[] = [];
  for (const zeile of text.split(/\r?\n/).slice(1)) {
    const m = /^(\S+)\s+(\S+)/.exec(zeile.trim());
    if (!m) continue;
    if (m[2] === 'device') serien.push(m[1]);
    else if (m[2] !== 'offline') fremd.push(m[1] + ' (' + m[2] + ')');
  }
  return { serien, fremd };
}

// Tippen, Wischen und Tasten sind gewoehnliche adb-Befehle; sie brauchen keine weitere Vorbereitung.
export async function tippen(sdk: string, geraet: string, x: number, y: number): Promise<Aus> {
  return adb(sdk, ['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))], { geraet, zeit: 8000 });
}
export async function wischen(sdk: string, geraet: string, x1: number, y1: number, x2: number, y2: number, ms = 250): Promise<Aus> {
  return adb(sdk, ['shell', 'input', 'swipe', String(Math.round(x1)), String(Math.round(y1)), String(Math.round(x2)), String(Math.round(y2)), String(ms)], { geraet, zeit: 10000 });
}
// Text mit Leerzeichen muss als ein Argument ankommen, sonst tippt Android nur das erste Wort.
export async function schreiben(sdk: string, geraet: string, text: string): Promise<Aus> {
  return adb(sdk, ['shell', 'input', 'text', text.replace(/ /g, '%s')], { geraet, zeit: 10000 });
}
export async function taste(sdk: string, geraet: string, code: string): Promise<Aus> {
  const erlaubt: Record<string, string> = {
    zurueck: 'KEYCODE_BACK', home: 'KEYCODE_HOME', menu: 'KEYCODE_MENU', ein: 'KEYCODE_WAKEUP',
    aus: 'KEYCODE_POWER', lauter: 'KEYCODE_VOLUME_UP', leiser: 'KEYCODE_VOLUME_DOWN',
    enter: 'KEYCODE_ENTER', loeschen: 'KEYCODE_DEL',
  };
  const k = erlaubt[code];
  if (!k) return { code: 2, ok: false, text: 'Unbekannte Taste: ' + code, roh: Buffer.alloc(0) };
  return adb(sdk, ['shell', 'input', 'keyevent', k], { geraet, zeit: 8000 });
}
