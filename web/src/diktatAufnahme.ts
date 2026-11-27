/* Wiederverwendbares Diktat fuer die Oberflaeche: Aufnahme im Browser, Umwandlung in WAV 16 kHz,
   Abschrift ueber den Server. Der Hauptchat (workspace.ts) nutzt denselben Endpunkt; dieses Modul
   kapselt ihn fuer weitere Stellen, ohne den Hauptchat anzufassen. */

import { toWav16k, b64 } from './workspaceKlein.ts';

// Der Endpunkt, den auch toggleRecording() im Hauptchat benutzt.
export const DIKTAT_PFAD = '/api/dictation/transcribe';

// Ergebnis einer Abschrift: bereinigter Text, Rohfassung und Herkunft (whisper, azure, elevenlabs).
export type Diktat = { text: string; roh: string; quelle: string };

// Absender fuer den Server. Austauschbar, damit der Test ohne Netz und ohne Browser laeuft.
export type Sender = (pfad: string, body: unknown) => Promise<any>;

// Wandelt eine Aufnahme in WAV. Austauschbar, damit der Test ohne AudioContext laeuft.
export type Wandeln = (blob: Blob) => Promise<ArrayBuffer>;

// Standardweg zum Server: Token aus der index.html wie in api.ts, aber ohne Modulzustand.
export const serverSender: Sender = async (pfad, body) => {
  const token = (document.querySelector('meta[name="app-token"]') as HTMLMetaElement | null)?.content || '';
  const r = await fetch(pfad, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-token': token },
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText || 'Die Abschrift ist fehlgeschlagen');
  return j;
};

// Antwort des Servers in die feste Form bringen: Text getrimmt, Rohfassung und Herkunft immer als Zeichenkette.
export function diktatAusAntwort(j: any): Diktat {
  return { text: String(j?.text ?? '').trim(), roh: String(j?.roh ?? ''), quelle: String(j?.quelle ?? '') };
}

// Fertige Audiodaten (base64) abschicken und die Abschrift zurueckgeben.
export async function diktatSenden(audio: string, mimeType = 'audio/wav', senden: Sender = serverSender): Promise<Diktat> {
  if (!audio) throw new Error('Keine Aufnahme');
  return diktatAusAntwort(await senden(DIKTAT_PFAD, { audio, mimeType }));
}

// Aufnahme als Blob in WAV wandeln und abschicken.
export async function diktatAusBlob(blob: Blob, opts: { wandeln?: Wandeln; senden?: Sender } = {}): Promise<Diktat> {
  const wav = await (opts.wandeln || toWav16k)(blob);
  return diktatSenden(b64(wav), 'audio/wav', opts.senden || serverSender);
}

export type AufnahmeOptionen = { wandeln?: Wandeln; senden?: Sender; maxMs?: number };

// Eine laufende Aufnahme. fertig loest sich mit der Abschrift, stop beendet und liefert sie,
// abbrechen verwirft die Aufnahme und laesst fertig mit einem Fehler enden.
export type Aufnahme = {
  stream: MediaStream;
  fertig: Promise<Diktat>;
  stop: () => Promise<Diktat>;
  abbrechen: () => void;
};

// Aufnahme starten. Der Mikrofonzugriff wird hier erbeten, damit der Aufrufer nur noch stop oder abbrechen braucht.
export async function aufnahmeStarten(opts: AufnahmeOptionen = {}): Promise<Aufnahme> {
  if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('Dieser Browser kann nicht aufnehmen');
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { throw new Error('Kein Zugriff auf das Mikrofon. Bitte in der Adressleiste erlauben.'); }

  const chunks: Blob[] = [];
  const mr = new MediaRecorder(stream);
  let verworfen = false;

  const fertig = new Promise<Diktat>((erfuellen, ablehnen) => {
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (verworfen) return ablehnen(new Error('Aufnahme abgebrochen'));
      try {
        if (!chunks.length) throw new Error('Es wurde nichts aufgenommen');
        erfuellen(await diktatAusBlob(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }), opts));
      } catch (e) { ablehnen(e); }
    };
  });

  // Nach der Hoechstdauer von selbst beenden, damit niemand eine offene Aufnahme stehen laesst.
  const uhr = setTimeout(() => { if (mr.state === 'recording') mr.stop(); }, opts.maxMs ?? 120000);
  fertig.then(() => clearTimeout(uhr), () => clearTimeout(uhr));

  mr.start();
  return {
    stream,
    fertig,
    stop: () => { if (mr.state !== 'inactive') mr.stop(); return fertig; },
    abbrechen: () => { verworfen = true; if (mr.state !== 'inactive') mr.stop(); }
  };
}
