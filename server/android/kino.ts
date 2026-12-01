// Bildübertragung vom Gerät in die Oberfläche. Ein Bildschirmfoto braucht auf diesem Emulator rund drei Sekunden
// (die Bildausgabe wird im Gastsystem zusammengesetzt), ein laufendes Video dagegen nur Sekundenbruchteile:
// screenrecord schickt einen H.264-Strom, den der Browser selbst entschlüsselt und auf eine Leinwand zeichnet.
// Diese Datei hält den Strom offen, damit mehrere Fenster dasselbe Video sehen, ohne das Gerät mehrfach zu belasten.
import { spawn } from 'node:child_process';
import * as adb from './adb.ts';

const START = Buffer.from([0, 0, 0, 1]);

// Ein H.264-Strom besteht aus NAL-Einheiten, jede beginnt mit 00 00 00 01. Die Art steht in den unteren
// fünf Bit des ersten Bytes: 7 ist die Bildbeschreibung, 8 die Tabellen dazu, 5 ein Schlüsselbild.
export function nals(d: Buffer): { typ: number; ab: number }[] {
  const treffer: { typ: number; ab: number }[] = [];
  let i = d.indexOf(START, 0);
  while (i >= 0) {
    if (i + 4 < d.length) treffer.push({ typ: d[i + 4] & 0x1f, ab: i });
    i = d.indexOf(START, i + 3);
  }
  return treffer;
}

// Ein Bild kann nur gezeigt werden, wenn ihm seine Beschreibung vorangeht; danach beginnt ein neuer Abschnitt.
export function abschnittStart(d: Buffer): number {
  const n = nals(d);
  let beschreibung = -1;
  for (const x of n) {
    if (x.typ === 7) beschreibung = x.ab;
    if (x.typ === 5 && beschreibung >= 0) return beschreibung;
  }
  return -1;
}

export type Zuschauer = (stueck: Buffer) => void;

// Ein Sender je Gerät: startet screenrecord, verteilt die Stücke an alle Fenster und merkt sich den letzten
// vollständigen Abschnitt, damit ein neu geöffnetes Fenster sofort ein Bild bekommt statt auf das nächste zu warten.
export class Sender {
  private proc: ReturnType<typeof spawn> | null = null;
  private kunden = new Set<Zuschauer>();
  private puffer: Buffer = Buffer.alloc(0);
  private läuft = false;
  private fehler = '';
  private seit = 0;
  private sdk: string;
  private geraet: string;
  private groesse: string;
  constructor(sdk: string, geraet: string, groesse = '540x1200') { this.sdk = sdk; this.geraet = geraet; this.groesse = groesse; }

  stand() { return { laeuft: this.läuft, kunden: this.kunden.size, fehler: this.fehler, seit: this.seit }; }

  anhaengen(fn: Zuschauer): () => void {
    this.starten();
    if (this.puffer.length) { try { fn(this.puffer); } catch { /* Fenster schon weg */ } }
    this.kunden.add(fn);
    return () => { this.kunden.delete(fn); };
  }

  private starten() {
    if (this.proc) return;
    const exe = this.sdk + '/platform-tools/' + (process.platform === 'win32' ? 'adb.exe' : 'adb');
    // Zeitgrenze 170 Sekunden: screenrecord beendet sich selbst, danach wird neu gestartet. Der Strom beginnt
    // jedes Mal mit einer neuen Bildbeschreibung, das verkraftet der Browser.
    const args = ['-s', this.geraet, 'exec-out', 'screenrecord', '--time-limit', '170', '--size', this.groesse, '--bit-rate', '4000000', '--output-format=h264', '-'];
    this.fehler = '';
    try { this.proc = spawn(exe, args, { windowsHide: true, env: process.env }); }
    catch (e: any) { this.fehler = 'Start fehlgeschlagen: ' + e.message; this.proc = null; return; }
    this.läuft = true; this.seit = Date.now();
    this.proc.stdout?.on('data', (d: Buffer) => this.verteilen(d));
    this.proc.stderr?.on('data', (d: Buffer) => { this.fehler = String(d).slice(0, 300); });
    const ende = () => {
      this.proc = null; this.läuft = false;
      if (this.kunden.size) setTimeout(() => this.starten(), 800);
    };
    this.proc.on('close', ende); this.proc.on('error', ende);
  }

  private verteilen(d: Buffer) {
    this.puffer = Buffer.concat([this.puffer, d]);
    const abschnitt = abschnittStart(this.puffer);
    if (abschnitt > 0) this.puffer = this.puffer.subarray(abschnitt);
    if (this.puffer.length > 6 * 1024 * 1024) this.puffer = Buffer.alloc(0);
    for (const k of this.kunden) { try { k(d); } catch { this.kunden.delete(k); } }
  }

  stoppen() {
    try { this.proc?.kill('SIGKILL'); } catch { /* schon weg */ }
    this.proc = null; this.läuft = false; this.puffer = Buffer.alloc(0);
  }

  // Ohne Zuschauer braucht niemand das Video; nach einer Minute Ruhe wird die Aufnahme beendet.
  aufraeumen(nachMs = 60000) {
    const t = setInterval(() => {
      if (this.kunden.size === 0 && Date.now() - this.seit > nachMs) { this.stoppen(); clearInterval(t); }
    }, 15000);
    t.unref?.();
  }
}

const sender = new Map<string, Sender>();
export function senderFuer(sdk: string, geraet: string, groesse?: string): Sender {
  const schluessel = geraet + '|' + (groesse || '');
  let s = sender.get(schluessel);
  if (!s) { s = new Sender(sdk, geraet, groesse); s.aufraeumen(); sender.set(schluessel, s); }
  return s;
}

// Die Bildgroesse des Geräts, damit Klicks richtig umgerechnet werden und das Video nicht verzerrt ist.
export async function geraeteGroesse(sdk: string, geraet: string): Promise<{ breite: number; hoehe: number }> {
  const r = await adb.adb(sdk, ['shell', 'wm', 'size'], { geraet, zeit: 8000 });
  const m = /(\d+)x(\d+)/.exec(r.text || '');
  return m ? { breite: Number(m[1]), hoehe: Number(m[2]) } : { breite: 1080, hoehe: 2400 };
}
