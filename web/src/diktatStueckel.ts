/* Diktat ohne Zeitgrenze: Die Aufnahme läuft weiter, während sie in Stücken abgeschrieben wird.
   Nach dem ersten Stück (standardmäßig 12 Sekunden, damit früh etwas erscheint) wird die Aufnahme
   alle 30 Sekunden beendet und sofort neu gestartet; jedes fertige Stück geht als eigene, vollständige
   Aufnahme an /api/dictation/transcribe und der Text wird fortlaufend gemeldet.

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
  stueckMs?: number;
  erstesMs?: number;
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

  const stueckMs = Math.max(5000, opts.stueckMs || 30000);
  const erstesMs = Math.max(3000, Math.min(opts.erstesMs || 12000, stueckMs));

  let recorder: any = null;
  let teile: Blob[] = [];
  let nummer = 0;          // wie viele Stücke bisher begonnen wurden
  let laeuft = true;       // nimmt noch auf
  let verworfen = false;
  let offen = 0;           // Stücke, die noch abgeschrieben werden
  let stuecke = 0;         // Stücke mit erkanntem Text
  let fehler = 0;
  let wecker: any = 0;
  let kette: Promise<void> = Promise.resolve();
  let melden!: (e: StueckelErgebnis) => void;
  const fertig = new Promise<StueckelErgebnis>((ok) => { melden = ok; });

  // Mikrofon freigeben, aber nur einmal, auch wenn danach noch ein Stück nachläuft.
  let geschlossen = false;
  const schliessen = () => {
    if (geschlossen) return;
    geschlossen = true;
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

  // Nächstes Stück beginnen. Ein beendeter Recorder liefert eine vollständige, für sich abspielbare
  // Aufnahme; deshalb wird nach jedem Stück ein neuer Recorder auf denselben Mikrofonstrom gesetzt.
  const weiter = () => {
    if (!laeuft || verworfen) return;
    const mr: any = new MR(stream);
    recorder = mr; teile = [];
    mr.ondataavailable = (e: any) => { if (e.data && e.data.size) teile.push(e.data); };
    mr.onstop = () => {
      clearTimeout(wecker);
      const blob = teile.length ? new Blob(teile, { type: mr.mimeType || 'audio/webm' }) : null;
      teile = [];
      if (blob && !verworfen) verarbeiten(blob);
      weiter();
      abschliessen();
    };
    mr.start();
    const dauer = nummer === 0 ? erstesMs : stueckMs;
    nummer++;
    wecker = setTimeout(() => { try { if (mr.state === 'recording') mr.stop(); } catch { /* schon beendet */ } }, dauer);
  };

  const stop = () => {
    if (!laeuft) return;
    laeuft = false; clearTimeout(wecker);
    // Das laufende Stück regulär beenden: onstop schickt es ab und schließt danach ab.
    try { if (recorder && recorder.state === 'recording') recorder.stop(); else abschliessen(); }
    catch { abschliessen(); }
  };

  const abbrechen = () => {
    if (verworfen) return;
    verworfen = true; laeuft = false; clearTimeout(wecker);
    try { if (recorder && recorder.state === 'recording') recorder.stop(); } catch { /* schon beendet */ }
    schliessen();
    melden({ stuecke, fehler });
  };

  weiter();
  return { stream, fertig, stop, abbrechen };
}
