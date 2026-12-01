// ffmpeg als Bildhilfe: Es nimmt den H.264-Strom des Geräts an und gibt einzelne Fotos (JPEG) heraus.
// Warum das nötig ist: Die Vorschau lief bisher über den Videodecoder des Browsers (WebCodecs). Auf diesem
// Rechner können das weder Chromium noch Firefox: beide melden «Decoding error» beziehungsweise «The given
// encoding is not supported» und die Fläche bleibt schwarz. Ein JPEG kann dagegen jeder Browser zeigen.
// Ist ffmpeg nicht vorhanden, wird es einmalig geholt und unter data/werkzeuge abgelegt.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HIER = path.dirname(fileURLToPath(import.meta.url));
export const ABLAGE = path.resolve(HIER, '../../data/werkzeuge');
export const ZIEL = path.join(ABLAGE, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const PAKET = 'https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz';

export function kandidaten(env: NodeJS.ProcessEnv = process.env): string[] {
  const b = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const liste = [ZIEL, path.join(ABLAGE, b)];
  for (const d of String(env.PATH || '').split(path.delimiter)) if (d) liste.push(path.join(d, b));
  for (const d of ['/usr/bin', '/usr/local/bin', '/opt/ffmpeg', path.join(env.HOME || '', 'opt/ffmpeg')]) liste.push(path.join(d, b));
  return liste;
}

// Nur eine ausführbare Datei zählt; ob sie wirklich läuft, sagt erst ein Probelauf.
export function istFfmpeg(pfad: string): boolean {
  try {
    if (!pfad || !fs.statSync(pfad).isFile()) return false;
    fs.accessSync(pfad, fs.constants.X_OK);
    const r = spawnSync(pfad, ['-version'], { timeout: 8000, windowsHide: true });
    return r.status === 0 && String(r.stdout).includes('ffmpeg version');
  } catch { return false; }
}

export function finde(k: string[] = kandidaten()): string | null {
  for (const p of k) if (p && fs.existsSync(p) && istFfmpeg(p)) return p;
  return null;
}

let holt = false;
let meldung = '';

export function stand() { return { pfad: finde(), holt, meldung }; }

// Einmalig holen. Der Rückgabewert ist der Pfad, sobald ffmpeg bereitsteht, sonst null; der Aufruf blockiert
// nicht beim zweiten Mal, sondern meldet nur, dass es noch läuft.
export async function sicherstellen(): Promise<string | null> {
  const da = finde();
  if (da) return da;
  if (holt) return null;
  if (process.platform !== 'linux' && process.platform !== 'darwin') { meldung = 'Für dieses Betriebssystem wird ffmpeg nicht selbst geholt.'; return null; }
  holt = true; meldung = 'ffmpeg wird geholt (rund 40 MB, einmalig) …';
  try {
    fs.mkdirSync(ABLAGE, { recursive: true });
    const r = await fetch(PAKET);
    if (!r.ok || !r.body) throw new Error('Download antwortet ' + r.status);
    const roh = path.join(ABLAGE, 'ffmpeg.tar.xz');
    const datei = fs.openSync(roh, 'w');
    const leser = (r.body as any).getReader();
    for (; ;) {
      const { value, done } = await leser.read();
      if (done) break;
      if (value) fs.writeSync(datei, Buffer.from(value));
    }
    fs.closeSync(datei);
    meldung = 'ffmpeg wird entpackt …';
    const ent = spawnSync('tar', ['-xJf', roh, '-C', ABLAGE], { timeout: 120000 });
    if (ent.status !== 0) throw new Error('Entpacken fehlgeschlagen: ' + String(ent.stderr || '').slice(0, 200));
    const ordner = fs.readdirSync(ABLAGE).filter((n) => /^ffmpeg-.*-static$/.test(n)).sort().pop();
    if (!ordner) throw new Error('Im Paket war kein ffmpeg-Ordner.');
    fs.copyFileSync(path.join(ABLAGE, ordner, 'ffmpeg'), ZIEL);
    fs.chmodSync(ZIEL, 0o755);
    fs.rmSync(path.join(ABLAGE, ordner), { recursive: true, force: true });
    fs.rmSync(roh, { force: true });
    if (!istFfmpeg(ZIEL)) throw new Error('Die geholte Datei läuft nicht.');
    meldung = 'ffmpeg ist bereit.';
    return ZIEL;
  } catch (e: any) {
    meldung = 'ffmpeg konnte nicht geholt werden: ' + String(e?.message || e);
    return null;
  } finally { holt = false; }
}
