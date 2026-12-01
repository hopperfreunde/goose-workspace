// Videos entschlüsseln für die Android-Vorschau: Der Server schickt einen H.264-Strom, der Browser entschlüsselt
// ihn selbst (WebCodecs) und zeichnet die Bilder auf eine Leinwand. Das ist der einzige Weg zu einer Vorschau,
// die wirklich flüssig ist: Ein Bildschirmfoto dauert auf dem Emulator Sekunden, ein Videobild Millisekunden.
// Der Strom besteht aus NAL-Einheiten mit Startcode 00 00 00 01; Bildbeschreibung und Tabellen (Typ 7 und 8)
// gehören nicht ins Bild, sondern in die Anmeldung des Entschlüsslers.

export function startcodeAn(d: Uint8Array, ab: number): boolean {
  return d[ab] === 0 && d[ab + 1] === 0 && d[ab + 2] === 0 && d[ab + 3] === 1;
}

// Zerlegt einen beliebigen Abschnitt des Stroms in NAL-Einheiten. Unvollständige Reste am Ende werden
// zurückgegeben und beim nächsten Stück vorne angehängt.
export function zerlegen(d: Uint8Array): { einheiten: Uint8Array[]; rest: Uint8Array } {
  const anfang: number[] = [];
  for (let i = 0; i + 3 < d.length; i++) if (startcodeAn(d, i)) { anfang.push(i); i += 3; }
  if (!anfang.length) return { einheiten: [], rest: d };
  const einheiten: Uint8Array[] = [];
  for (let k = 0; k < anfang.length - 1; k++) einheiten.push(d.subarray(anfang[k] + 4, anfang[k + 1]));
  return { einheiten, rest: d.subarray(anfang[anfang.length - 1]) };
}

export function typ(n: Uint8Array): number { return n[0] & 0x1f; }

// Aus Bildbeschreibung und Tabellen entsteht die Anmeldung des Entschlüsslers (avcC). Der Kennsatz darin
// (zum Beispiel avc1.42E01E) nennt Profil und Stufe und muss zum Bild passen, sonst lehnt der Browser ab.
export function beschreibung(sps: Uint8Array, pps: Uint8Array): { codec: string; avcC: Uint8Array } {
  const hex = (x: number) => x.toString(16).padStart(2, '0').toUpperCase();
  const codec = 'avc1.' + hex(sps[1]) + hex(sps[2]) + hex(sps[3]);
  const teile: number[] = [1, sps[1], sps[2], sps[3], 0xff, 0xe1, sps.length >> 8, sps.length & 0xff];
  const alle = [...teile, ...sps, 1, pps.length >> 8, pps.length & 0xff, ...pps];
  return { codec, avcC: new Uint8Array(alle) };
}

// Ein Bild in der Form, die der Entschlüssler erwartet: jede NAL-Einheit mit vorangestellter Länge statt Startcode.
export function alsBild(einheiten: Uint8Array[]): Uint8Array {
  let laenge = 0;
  for (const e of einheiten) laenge += 4 + e.length;
  const raus = new Uint8Array(laenge);
  let p = 0;
  for (const e of einheiten) {
    raus[p++] = (e.length >>> 24) & 0xff; raus[p++] = (e.length >>> 16) & 0xff;
    raus[p++] = (e.length >>> 8) & 0xff; raus[p++] = e.length & 0xff;
    raus.set(e, p); p += e.length;
  }
  return raus;
}

export function unterstuetzt(): boolean {
  return typeof (globalThis as any).VideoDecoder === 'function';
}

// Der Abspieler: nimmt Stücke des Stroms, entschlüsselt Bilder und zeichnet sie auf die Leinwand.
export class Film {
  private sps: Uint8Array | null = null;
  private pps: Uint8Array | null = null;
  private rest: Uint8Array = new Uint8Array(0);
  private bilder: Uint8Array[] = [];
  private hatBild = false;
  private hatSchluessel = false;
  private dec: any = null;
  private zeit = 0;
  private angemeldet = '';
  bilder2 = 0;
  fehler = '';
  private leinwand: HTMLCanvasElement;
  private melden: (m: string) => void;
  constructor(leinwand: HTMLCanvasElement, melden: (m: string) => void = () => { }) { this.leinwand = leinwand; this.melden = melden; }

  // Neue Bildbeschreibung heisst neuer Entschlüssler: die alte Anmeldung passt dann nicht mehr.
  private neuAnmelden() {
    if (!this.sps || !this.pps) return false;
    const { codec, avcC } = beschreibung(this.sps, this.pps);
    if (codec === this.angemeldet && this.dec && this.dec.state === 'configured') return true;
    try { this.dec?.close?.(); } catch { /* schon zu */ }
    const VD = (globalThis as any).VideoDecoder;
    const dec = new VD({
      output: (frame: any) => {
        try {
          const l = this.leinwand;
          if (l.width !== frame.displayWidth || l.height !== frame.displayHeight) { l.width = frame.displayWidth; l.height = frame.displayHeight; }
          const ctx = l.getContext('2d');
          ctx?.drawImage(frame, 0, 0, l.width, l.height);
          this.bilder2++;
        } catch { /* Zeichnen gescheitert */ }
        finally { try { frame.close(); } catch { /* schon zu */ } }
      },
      error: (e: any) => { this.fehler = String(e?.message || e); this.melden('Entschlüsseln gescheitert: ' + this.fehler); },
    });
    try { dec.configure({ codec, description: avcC, optimizeForLatency: true }); }
    catch (e: any) { this.fehler = String(e?.message || e); return false; }
    this.dec = dec; this.angemeldet = codec;
    return true;
  }

  private abgeben() {
    if (!this.bilder.length || !this.dec) return;
    if (!this.neuAnmelden()) return;
    const daten = alsBild(this.bilder);
    const schluessel = this.bilder.some((n) => typ(n) === 5);
    this.bilder = []; this.hatBild = false;
    try { this.dec.decode(new (globalThis as any).EncodedVideoChunk({ type: schluessel ? 'key' : 'delta', timestamp: this.zeit, data: daten })); }
    catch (e: any) { this.fehler = String(e?.message || e); }
    this.zeit += 33333;
  }

  stueck(d: Uint8Array) {
    let alle = new Uint8Array(this.rest.length + d.length);
    alle.set(this.rest, 0); alle.set(d, this.rest.length);
    const { einheiten, rest } = zerlegen(alle);
    this.rest = rest;
    // Ein Strom, der mitten im Bild beginnt (etwa wenn ein Fenster später dazukommt), ist ohne Beschreibung und
    // Schlüsselbild nicht zu entschlüsseln. Bis beides da ist, wird nichts an den Entschlüssler gegeben; sonst
    // meldet er «Decoding error» und die Vorschau bleibt schwarz.
    for (const n of einheiten) {
      const t = typ(n);
      if (t === 7) { this.sps = n; this.hatSchluessel = false; continue; }
      if (t === 8) { this.pps = n; continue; }
      if (t === 9 || t === 6) continue; // Zugriffseinheit-Grenze und Zusatzdaten braucht der Browser nicht
      if (t >= 1 && t <= 5) {
        if (!this.sps || !this.pps) continue;
        if (!this.hatSchluessel) { if (t !== 5) continue; this.hatSchluessel = true; }
        if (this.hatBild) this.abgeben();
        if (this.bilder.length > 60) this.bilder = []; // Bei einem Fehlschlag nicht endlos sammeln.
        this.bilder.push(n); this.hatBild = true;
      }
    }
  }
}
