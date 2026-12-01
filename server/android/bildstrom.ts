// Bildstrom als Folge einzelner Fotos: screenrecord liefert H.264 vom Gerät, ffmpeg macht daraus JPEG-Bilder,
// die jeder Browser ohne Videodecoder anzeigen kann. Mehrere Fenster teilen sich eine Aufnahme; das Gerät
// verkraftet nämlich nur eine gleichzeitige Bildschirmaufnahme.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import * as adb from './adb.ts';

const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);

// Schneidet aus einem beliebigen Teil des JPEG-Stroms die vollständigen Bilder heraus. Ein angefangenes Bild
// bleibt als Rest liegen und wird mit dem nächsten Stück vollendet.
export function trenne(d: Buffer): { bilder: Buffer[]; rest: Buffer } {
  const bilder: Buffer[] = [];
  let p = 0;
  for (; ;) {
    const a = d.indexOf(SOI, p);
    // Nichts Vollständiges mehr: nur ein einzelnes Schlussbyte aufheben, weil daraus ein Bildanfang werden kann.
    if (a < 0) { const ab = d.length && d[d.length - 1] === 0xff ? d.length - 1 : d.length; return { bilder, rest: d.subarray(ab) }; }
    const e = d.indexOf(EOI, a + 2);
    if (e < 0) return { bilder, rest: d.subarray(a) };
    bilder.push(d.subarray(a, e + 2));
    p = e + 2;
  }
}

export type Zuschauer = (jpeg: Buffer) => void;

export class Sender {
  private adbProzess: ChildProcess | null = null;
  private ffProzess: ChildProcess | null = null;
  private kunden = new Set<Zuschauer>();
  private puffer: Buffer = Buffer.alloc(0);
  private läuft = false;
  private fehler = '';
  private seit = 0;
  private anzahl = 0;
  private letztes: Buffer | null = null;
  private letzteZeit = 0;
  private rohbytes = 0;
  private ausbytes = 0;
  private sdk: string;
  private geraet: string;
  private ffmpeg: string;
  constructor(sdk: string, geraet: string, ffmpeg: string) { this.sdk = sdk; this.geraet = geraet; this.ffmpeg = ffmpeg; }

  stand() { return { laeuft: this.läuft, kunden: this.kunden.size, fehler: this.fehler, bilder: this.anzahl, rohbytes: this.rohbytes, ausbytes: this.ausbytes, seit: this.seit }; }
  bildhilfe() { return this.ffmpeg; }

  // Ein neues Fenster bekommt sofort das letzte fertige Bild, damit die Fläche nicht erst schwarz ist.
  anhaengen(fn: Zuschauer): () => void {
    this.kunden.add(fn); // zuerst eintragen: starten() beginnt nur, wenn jemand zusieht
    this.starten();
    if (this.letztes) { try { fn(this.letztes); } catch { /* Fenster schon weg */ } }
    return () => { this.kunden.delete(fn); if (!this.kunden.size) this.stoppen(); };
  }

  private starten() {
    if (this.adbProzess || this.kunden.size === 0) return;
    const exe = this.sdk + '/platform-tools/' + (process.platform === 'win32' ? 'adb.exe' : 'adb');
    this.fehler = '';
    const ff = spawn(this.ffmpeg, [
      '-hide_banner', '-v', process.env.BILDSTROM_DEBUG ? 'info' : 'error',
      // Ohne Grenze prüft ffmpeg die Röhre fünf Sekunden und fünf Megabyte lang, bevor es loslegt; live kommt
      // das nie zusammen und es bliebe für immer still. «-fflags nobuffer» hilft nicht, das liest gar nichts.
      '-probesize', '40000', '-analyzeduration', '0', '-f', 'h264', '-i', '-',
      // Kein fps-Filter: der rohe H.264-Strom hat keine brauchbaren Zeitstempel, ffmpeg wirft damit alles weg.
      // Gebremst wird stattdessen beim Verteilen.
      '-vf', 'scale=432:-2', '-f', 'mjpeg', '-q:v', '8', '-fps_mode', 'passthrough', '-',
    ], { windowsHide: true });
    const ad = spawn(exe, ['-s', this.geraet, 'exec-out', 'screenrecord', '--time-limit', '30', '--size', '540x1200', '--bit-rate', '4000000', '--output-format=h264', '-'], { windowsHide: true });
    this.ffProzess = ff; this.adbProzess = ad;
    this.läuft = true; this.seit = Date.now(); this.puffer = Buffer.alloc(0);
    ad.stdout?.on('data', (d: Buffer) => {
      this.rohbytes += d.length;
      if (process.env.BILDSTROM_DEBUG) { try { fs.appendFileSync('/tmp/roh.h264', d); } catch { /* egal */ } }
      try { const ok = ff.stdin?.write(d); if (process.env.BILDSTROM_DEBUG) fs.appendFileSync('/tmp/schreib.log', String(ok) + ' ' + d.length + '\n'); }
      catch (e: any) { this.fehler = 'Schreiben an ffmpeg: ' + String(e?.message || e); }
    });
    ad.stderr?.on('data', (d: Buffer) => { const t = String(d).trim(); if (t) this.fehler = t.slice(0, 300); });
    ff.stdout?.on('data', (d: Buffer) => this.verteilen(d));
    ff.stdin?.on('error', (e: any) => { this.fehler = 'ffmpeg-Eingabe: ' + String(e?.message || e); });
    ff.stderr?.on('data', (d: Buffer) => { const t = String(d).trim(); if (process.env.BILDSTROM_DEBUG) { try { fs.appendFileSync('/tmp/ffmpeg.err', String(d)); } catch { /* egal */ } } if (t) this.fehler = t.slice(0, 300); });
    const ende = (grund: string) => {
      // Nur der eigene Durchgang darf aufräumen; eine schon laufende neue Aufnahme bleibt unberührt.
      if (this.adbProzess !== ad && this.ffProzess !== ff) return;
      if (!this.fehler) this.fehler = grund;
      this.aufraeumen();
      if (this.kunden.size) setTimeout(() => this.starten(), 900);
    };
    ad.on('close', () => { try { ff.stdin?.end(); } catch { /* schon zu */ } });
    ad.on('error', (e: any) => ende('adb: ' + String(e?.message || e)));
    ff.on('close', (code: number) => ende(code ? 'ffmpeg endet mit Code ' + code : ''));
    ff.on('error', (e: any) => ende('ffmpeg: ' + String(e?.message || e)));
  }

  private aufraeumen() {
    for (const p of [this.adbProzess, this.ffProzess]) { try { p?.kill(); } catch { /* schon tot */ } }
    this.adbProzess = null; this.ffProzess = null; this.läuft = false; this.puffer = Buffer.alloc(0);
  }

  private verteilen(d: Buffer) {
    this.ausbytes += d.length;
    const alle = Buffer.concat([this.puffer, d]);
    const { bilder, rest } = trenne(alle);
    this.puffer = rest;
    if (this.puffer.length > 2 * 1024 * 1024) { this.stoppen(); this.starten(); return; }
    for (const b of bilder) {
      this.anzahl++;
      this.letztes = b;
      // Rund vierzehn Bilder je Sekunde genügen fürs Auge und halten die Leitung frei.
      const jetzt = Date.now();
      if (jetzt - this.letzteZeit < 70) continue;
      this.letzteZeit = jetzt;
      for (const k of this.kunden) { try { k(b); } catch { this.kunden.delete(k); } }
    }
  }

  stoppen() {
    this.aufraeumen();
    // Ein alter screenrecord kann dem Gerät im Weg stehen; er wird mit beendet.
    void adb.adb(this.sdk, ['shell', 'pkill', '-f', 'screenrecord'], { geraet: this.geraet, zeit: 5000 }).catch(() => null);
  }
}

const sender = new Map<string, Sender>();
export function stromFuer(sdk: string, geraet: string, ffmpeg: string): Sender {
  const alt = sender.get(geraet);
  if (alt && alt.bildhilfe() === ffmpeg) return alt;
  if (alt) alt.stoppen();
  const s = new Sender(sdk, geraet, ffmpeg);
  sender.set(geraet, s);
  return s;
}

// Stand ohne Nebenwirkung: die Anzeige darf keine Aufnahme starten, nur weil jemand nachsieht.
export function standFuer(geraet: string) {
  const s = sender.get(geraet);
  return s ? s.stand() : { laeuft: false, kunden: 0, fehler: '', bilder: 0, rohbytes: 0, ausbytes: 0, seit: 0 };
}
