/* Bausteine des Diktats: Aufnahme als Blob in WAV 16 kHz wandeln und an den Server schicken.
   Aufgenommen wird in diktatStueckel.ts (Stuecke ohne Zeitgrenze), angezeigt in Diktat.tsx.
   Der frueher hier stehende Weg mit einer einzigen Aufnahme und einer Grenze von zwei Minuten
   ist in docs/diktat.md vollstaendig dokumentiert und kann von dort zurueckgeholt werden. */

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
