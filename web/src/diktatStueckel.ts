/* Diktat ohne Zeitgrenze: Die Aufnahme läuft weiter, während sie in Stücken abgeschrieben wird.
   Ein Stück endet in einer Sprechpause (mindestens 20 Sekunden, spätestens nach 40), das erste schon
   nach 12 Sekunden, damit früh etwas erscheint. Der nächste Recorder läuft bereits, bevor der alte
   stoppt – so geht an der Stückgrenze kein Ton verloren und kein Wort wird zerschnitten.

   Warum in Stücken: Der Server nimmt höchstens 8 MB je Anfrage an, und WAV mit 16 kHz braucht
   32 KB je Sekunde. Eine einzelne Aufnahme wäre deshalb nach etwa drei Minuten zu groß. Gestückelt
   gibt es keine Obergrenze, und ein Fehler kostet nur das eine Stück, nicht das ganze Diktat.

   Der alte Weg (eine Aufnahme, höchstens zwei Minuten) steht in docs/diktat.md beschrieben. */

import { diktatAusBlob, type Sender, type Wandeln } from './diktatAufnahme.ts';

export type StueckelOptionen = {
  // Umwandlung in WAV und Versand; austauschbar, damit der Test ohne Browser läuft.
  wandeln?: Wandeln;
  senden?: Sender;
  // Länge der Stücke in Millisekunden. 0 oder negativ wird auf die Untergrenze gehoben.
  stueckMs?: number;       // harte Obergrenze eines Stücks, Vorgabe 40 Sekunden
  erstesMs?: number;       // Ende des ersten Stücks, Vorgabe 12 Sekunden
  minMs?: number;          // eher wird nicht geschnitten, Vorgabe 20 Sekunden
  pauseMs?: number;        // so lange muss es still sein, Vorgabe 400 ms
  pegelSchwelle?: number;  // Effektivwert, darunter gilt es als still, Vorgabe 0,012
  // Wird je erkanntem Stück aufgerufen, in der Reihenfolge der Aufnahme.
  beiText?: (text: string, quelle: string) => void;
  // Wird aufgerufen, wenn ein Stück nicht abgeschrieben werden konnte; die Aufnahme läuft weiter.
  beiFehler?: (fehler: Error) => void;
};

export type StueckelErgebnis = { stuecke: number; fehler: number };

export type Stueckel = {
  stream: MediaStream;
  // Löst sich, wenn das letzte Stück abgeschrieben ist oder die Aufnahme verworfen wurde.
  fertig: Promise<StueckelErgebnis>;
  // Aufnahme beenden: das laufende Stück wird noch abgeschrieben.
  stop: () => void;
  // Alles verwerfen: laufende und wartende Stücke werden nicht mehr angehängt.
  abbrechen: () => void;
};

// Text an bereits vorhandenen Text hängen: trimmt das Neue, trennt mit einem Leerzeichen und
// verdoppelt kein vorhandenes Leerzeichen am Ende. Leerer Zusatz ändert nichts.
export function anhaengen(bisher: string, neu: string): string {
  const a = String(bisher || '');
  const b = String(neu || '').trim();
  if (!b) return a;
  if (!a) return b;
  return /\s$/.test(a) ? a + b : a + ' ' + b;
}

// Zerlegt einen Text in vollständige Sätze und den noch offenen Rest.
// Der offene Rest bleibt außerhalb des Eingabefelds und wird beim nächsten Block als Anschluss mitgeschickt,
// damit ein Satz über die Blockgrenze hinweg als ein Satz bereinigt wird und nicht in zwei zerfällt.
export function teileSatz(text: string): { fertig: string; rest: string } {
  const t = String(text || '').trim();
  if (!t) return { fertig: '', rest: '' };
  const re = /[.!?…]["'»)\]]*(\s|$)/g;
  let ende = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(t))) ende = m.index + m[0].length;
  if (ende <= 0) return { fertig: '', rest: t };
  return { fertig: t.slice(0, ende).trim(), rest: t.slice(ende).trim() };
}

// Aufnahme starten. Der Mikrofonzugriff wird hier erbeten, damit der Aufrufer nur stop oder abbrechen braucht.
export async function stueckelStarten(opts: StueckelOptionen = {}): Promise<Stueckel> {
  const MR = (window as any).MediaRecorder;
  if (!navigator.mediaDevices || !MR) throw new Error('Dieser Browser kann nicht aufnehmen');
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { throw new Error('Kein Zugriff auf das Mikrofon. Bitte in der Adressleiste erlauben.'); }

  // Die Untergrenzen fangen nur unsinnige kleine Werte ab; die App setzt sie nie selbst,
  // der Test nutzt sie, um Stuecke in Millisekunden statt in Sekunden zu fahren.
  const stueckMs = Math.max(300, opts.stueckMs || 40000);
  const erstesMs = Math.max(300, Math.min(opts.erstesMs || 12000, stueckMs));
  const minMs = Math.max(300, Math.min(opts.minMs || 20000, stueckMs));
  const pauseMs = Math.max(150, opts.pauseMs || 400);
  const schwelle = Math.max(0.001, opts.pegelSchwelle ?? 0.012);

  let recorder: any = null;      // der eine laufende Recorder
  let wecker: any = 0;           // harte Obergrenze dieses Recorders
  let beginn = 0;                // wann das laufende Stück begann
  let fruehStens = 0;            // vorher wird nicht in einer Pause geschnitten
  let stillSeit = 0;             // seit wann es still ist
  let nummer = 0;                // wie viele Stücke bisher begonnen wurden
  let laeuft = true;             // nimmt noch auf
  let verworfen = false;
  let offen = 0;                 // Stücke, die noch abgeschrieben werden
  let stuecke = 0;               // Stücke mit erkanntem Text
  let fehler = 0;
  let kette: Promise<void> = Promise.resolve();
  let melden!: (e: StueckelErgebnis) => void;
  const fertig = new Promise<StueckelErgebnis>((ok) => { melden = ok; });

  // Pegel messen, um Sprechpausen zu erkennen. Fehlt der AudioContext (Test, alter Browser),
  // wird nur nach der festen Zeit geschnitten.
  let analyser: any = null; let puffer: Float32Array | null = null; let tonAus: any = null; let abtast = 0;
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (AC) {
      tonAus = new AC(); analyser = tonAus.createAnalyser(); analyser.fftSize = 1024;
      tonAus.createMediaStreamSource(stream).connect(analyser); puffer = new Float32Array(analyser.fftSize);
    }
  } catch { analyser = null; puffer = null; tonAus = null; }

  // Mikrofon freigeben, aber nur einmal, auch wenn danach noch ein Stück nachläuft.
  let geschlossen = false;
  const schliessen = () => {
    if (geschlossen) return;
    geschlossen = true;
    clearInterval(abtast); clearTimeout(wecker);
    try { tonAus && tonAus.close(); } catch { /* schon zu */ }
    try { stream.getTracks().forEach((t) => t.stop()); } catch { /* Spur ist schon zu */ }
  };

  // Fertig sind wir erst, wenn nicht mehr aufgenommen wird und kein Stück mehr in Arbeit ist.
  const abschliessen = () => {
    if (laeuft || offen) return;
    schliessen();
    melden({ stuecke, fehler });
  };

  // Stücke nacheinander abschreiben, damit die Reihenfolge stimmt und immer nur eine Umwandlung läuft.
  const verarbeiten = (blob: Blob) => {
    offen++;
    kette = kette.then(async () => {
      try {
        if (verworfen) return;
        const d = await diktatAusBlob(blob, { wandeln: opts.wandeln, senden: opts.senden });
        if (verworfen || !d.text) return;
        stuecke++;
        opts.beiText?.(d.text, d.quelle);
      } catch (e: any) {
        if (!verworfen) { fehler++; opts.beiFehler?.(e instanceof Error ? e : new Error(String(e?.message || e))); }
      } finally { offen--; abschliessen(); }
    });
  };

  // Ein Stück beginnen. Ein beendeter Recorder liefert eine vollständige, für sich abspielbare
  // Aufnahme; deshalb bekommt jedes Stück einen eigenen Recorder auf demselben Mikrofonstrom.
  const naechstes = () => {
    if (!laeuft || verworfen) return;
    const mr: any = new MR(stream);
    const teile: Blob[] = [];
    const erstes = nummer === 0;
    const minCut = erstes ? Math.min(8000, erstesMs) : minMs;
    const maxCut = erstes ? erstesMs : stueckMs;
    nummer++;
    recorder = mr; beginn = Date.now(); fruehStens = minCut; stillSeit = 0;
    mr.ondataavailable = (e: any) => { if (e.data && e.data.size) teile.push(e.data); };
    mr.onstop = () => {
      const aktuell = mr === recorder;
      if (aktuell) { clearTimeout(wecker); wecker = 0; }
      const blob = teile.length ? new Blob(teile, { type: mr.mimeType || 'audio/webm' }) : null;
      teile.length = 0;
      // Endet der Recorder von selbst (Browser, Test), wird hier der Nachfolger gesetzt.
      if (aktuell && laeuft && !verworfen) naechstes();
      if (blob && !verworfen) verarbeiten(blob);
      abschliessen();
    };
    mr.start();
    wecker = setTimeout(() => { if (mr === recorder) schneiden(); }, maxCut);
  };

  // Ein Stück beenden. Der Nachfolger läuft schon, bevor der alte stoppt: so entsteht keine Lücke.
  const schneiden = () => {
    const alt = recorder;
    if (!alt || alt.state !== 'recording') return;
    clearTimeout(wecker); wecker = 0;
    if (laeuft && !verworfen) naechstes();
    try { alt.stop(); } catch { /* schon beendet */ }
  };

  // Alle 100 ms den Pegel prüfen: ist es lange genug still, endet das Stück in der Sprechpause.
  abtast = setInterval(() => {
    if (!analyser || !puffer || !recorder || recorder.state !== 'recording') { stillSeit = 0; return; }
    const jetzt = Date.now();
    if (jetzt - beginn < fruehStens) { stillSeit = 0; return; }
    analyser.getFloatTimeDomainData(puffer);
    let q = 0; for (let i = 0; i < puffer.length; i++) q += puffer[i] * puffer[i];
    if (Math.sqrt(q / puffer.length) >= schwelle) { stillSeit = 0; return; }
    if (!stillSeit) stillSeit = jetzt;
    else if (jetzt - stillSeit >= pauseMs) { stillSeit = 0; schneiden(); }
  }, 100) as any;

  const stop = () => {
    if (!laeuft) return;
    laeuft = false; clearTimeout(wecker); wecker = 0;
    // Das laufende Stück regulär beenden: onstop schickt es ab und schließt danach ab.
    try { if (recorder && recorder.state === 'recording') recorder.stop(); else abschliessen(); }
    catch { abschliessen(); }
  };

  const abbrechen = () => {
    if (verworfen) return;
    verworfen = true; laeuft = false; clearTimeout(wecker); wecker = 0;
    try { if (recorder && recorder.state === 'recording') recorder.stop(); } catch { /* schon beendet */ }
    schliessen();
    melden({ stuecke, fehler });
  };

  naechstes();
  return { stream, fertig, stop, abbrechen };
}
