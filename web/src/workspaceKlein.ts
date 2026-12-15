/* Kleine Helfer der Workspace Oberfläche: Tonaufnahme nach WAV wandeln und Kennzeichen für den Zustand.
   Ausgelagert aus workspace.ts, damit die Datei unter ihrer Grenze bleibt. Nur verschoben, nichts umgebaut. */

// Aufnahme aus dem Browser (webm oder mp4) in WAV mit 16 kHz, mono, 16 Bit umwandeln. Das nimmt Whisper sicher an.
export async function toWav16k(blob: Blob): Promise<ArrayBuffer> {
  const ac = new (window.AudioContext || (window as any).webkitAudioContext)();
  let dec; try { dec = await ac.decodeAudioData(await blob.arrayBuffer()); } finally { ac.close(); }
  const oc = new OfflineAudioContext(1, Math.max(1, Math.ceil(dec.duration * 16000)), 16000);
  const src = oc.createBufferSource(); src.buffer = dec; src.connect(oc.destination); src.start();
  const pcm = (await oc.startRendering()).getChannelData(0);
  const ab = new ArrayBuffer(44 + pcm.length * 2); const v = new DataView(ab);
  const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return ab;
}
export function b64(ab: ArrayBuffer): string { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000) as unknown as number[]); return btoa(s); }
export const ST: Record<string, { c: string; t: string; pulse?: boolean; sq?: boolean }> = {
  run: { c: 'var(--acc)', t: 'Läuft', pulse: true },
  approval: { c: 'var(--warn)', t: 'Wartet auf Freigabe' },
  error: { c: 'var(--err)', t: 'Fehler', sq: true },
  done: { c: 'var(--ok)', t: 'Fertig' }
};
export const PRI: string[] = ['approval', 'error', 'run', 'done'];
export const LBL: Record<string, string> = { approval: 'wartet auf Freigabe', error: 'Fehler', run: 'läuft', done: 'fertig' };
export const dot = (k: string) => {
  const m = ST[k];
  if (!m) return 'display:none';
  return 'flex:0 0 auto;width:8px;height:8px;background:' + m.c + ';border-radius:' + (m.sq ? '2px' : '50%') + ';' + (m.pulse ? 'animation:gdp 1.2s infinite ease-in-out;' : '');
};
export const dotT = (k: string) => (ST[k] ? ST[k].t : '');
// Projektversion aus den Git Tags stand-<n> (Server liefert projects[].stand); getrennt von der Workspace Version oben rechts
export const standText = (p: any) => (p && p.stand ? ' · Stand ' + p.stand : '');
export const fmt = (n: number) => (n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + ' k' : String(n));
export const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// Die kleinen Helfer der Workspace Oberflaeche, die nicht zur Klasse gehoeren: Kennzeichen, Formate,
// Ableitungen aus dem Verlauf und die im Browser gemerkten Wahlen.
// Aus workspace.ts ausgelagert, damit die Datei unter ihrer Grenze bleibt. Nur verschoben, nichts umgebaut.

export const EMPTY_LIVE = { permission: null, recipeParams: null, configOptions: [], modes: null, usage: null, error: null, promptStart: 0 };
// Was Goose gerade tut, in einem Satz und ohne technische Angaben. Grundlage ist das letzte Stück des Verlaufs.
export const RAIL = ['act', 'br', 'ak', 'git', 'plan', 'lauf', 'files', 'netz'];
export function railReihenfolge(cur?: string[]): string[] {
  let l = cur; if (!l) { try { l = JSON.parse(localStorage.getItem('railOrder') || '[]'); } catch { l = []; } }
  const ok = (l || []).filter((x) => RAIL.includes(x)); return [...ok, ...RAIL.filter((x) => !ok.includes(x))];
}
export function railSeiten(): Record<string, string> { try { return JSON.parse(localStorage.getItem('railSide') || '{}'); } catch { return {}; } }
export function workVerb(it: any): string {
  if (!it) return 'Beginnt';
  if (it.kind === 'think') return 'Denkt nach';
  if (it.kind === 'agent') return 'Schreibt die Antwort';
  if (it.kind === 'tool') {
    const done = it.status === 'completed' || it.status === 'failed';
    if (done) return 'Wertet das Ergebnis aus';
    const n = String(it.tool || '').toLowerCase(); const last = n.split('__').pop() || '';
    if (/browser|playwright|navigate|screenshot|click/.test(n)) return 'Bedient den Browser';
    const map: Record<string, string> = { shell: 'Führt einen Befehl aus', bash: 'Führt einen Befehl aus', edit: 'Schreibt Code', write: 'Schreibt eine Datei', read: 'Liest Dateien', tree: 'Sieht sich das Projekt an', delegate: 'Gibt Arbeit an einen Helfer ab', read_image: 'Betrachtet ein Bild', todo_write: 'Plant die nächsten Schritte' };
    return map[last] || 'Arbeitet';
  }
  return 'Arbeitet';
}
// Lebenszeichen: Zeit seit dem letzten Ereignis. Läuft gerade ein Werkzeug (Build, Test), darf es länger still sein.
export function workPulse(items: any[], events: any[], now: number): { tone: 'ok' | 'warn' | 'err'; hint: string } {
  const lastEv = events.length ? events[events.length - 1] : null; const ts = lastEv ? Number(lastEv.ts) || 0 : 0;
  const idle = ts ? now - ts : 0; const li = items[items.length - 1];
  const toolRuns = !!li && li.kind === 'tool' && li.status !== 'completed' && li.status !== 'failed';
  const [slow, stuck] = toolRuns ? [90000, 300000] : [30000, 120000];
  if (idle > stuck) return { tone: 'err', hint: 'Reagiert nicht mehr. Stopp bricht ab.' };
  if (idle > slow) return { tone: 'warn', hint: 'Das dauert etwas länger' };
  return { tone: 'ok', hint: '' };
}

export const MODE = { smart_approve: 'Freigabe bei Bedarf', approve: 'Immer fragen', auto: 'Automatisch' };

// Denkprozess an oder aus: die Wahl liegt im Browser und gilt damit auch nach einem Neustart des Servers
export const lsDenken = () => { try { return localStorage.getItem('gw.thinkingOn') !== '0'; } catch { return true; } };
export const lsDenkenSet = (an: boolean) => { try { localStorage.setItem('gw.thinkingOn', an ? '1' : '0'); } catch { /* ohne Merken gilt die Wahl bis zum Neuladen */ } };
export const denken = (v?: boolean) => (v === undefined ? lsDenken() : v !== false);
// Koordinator-Chat: Gespräch mit dem Nutzer oder Protokoll des Betriebs? Die Wahl bleibt im Browser,
// damit sie beim Wechsel zwischen Chats und nach einem Neuladen stehen bleibt.
export const lsSpur = (): boolean => { try { return localStorage.getItem('gw.spur') === 'log'; } catch { return false; } };
export const lsSpurSet = (log: boolean) => { try { localStorage.setItem('gw.spur', log ? 'log' : 'chat'); } catch { /* ohne Merken gilt die Wahl bis zum Neuladen */ } };
export const istSpurLog = (v?: boolean) => (v === undefined ? lsSpur() : v === true);
// Reihenfolge der Aktivität: neueste oben (Standard) oder älteste oben; die Wahl bleibt im Browser
export const lsRev = (): boolean => { try { return localStorage.getItem('gw.actRev') !== '0'; } catch { return true; } };
export const lsRevSet = (an: boolean) => { try { localStorage.setItem('gw.actRev', an ? '1' : '0'); } catch { /* gilt bis zum Neuladen */ } };
export const slug = (n: unknown) => String(n || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Sprungmarken im Arbeitsverlauf: je Vorhaben ein Abschnitt, der mit «### ▶ Nr. N · Titel» beginnt; Zustand aus den späteren Meldungen
export function verlaufAnchors(events: any[]) { const out: any[] = [];
  const texts = events.filter((e) => e.sessionUpdate === 'agent_message_chunk').map((e) => ((e.content && e.content.text) || '').trimStart());
  
  texts.forEach((t, k) => {
    const m = /^(?:### )?▶ Nr\. (\d+) · (.*)$/m.exec(t); if (!m) return;
    const nr = m[1]; const rest = texts.slice(k + 1); const end = rest.findIndex((x) => /^(?:### )?▶ Nr\. /m.test(x)); const sec = end < 0 ? rest : rest.slice(0, end);
    const state = sec.some((x) => x.startsWith('✓ Nr. ' + nr + ' umgesetzt') || x.startsWith('#### Prüferbericht · Nr. ' + nr + ' ')) ? 'done' : sec.some((x) => x.startsWith('■ ')) ? 'stop' : sec.some((x) => /^(⏸|❓|⚠ Eskalation)/.test(x)) && end < 0 ? 'wait' : end < 0 ? 'run' : 'stop';
    out.push({ key: 'Nr. ' + nr, label: 'Nr. ' + nr, title: m[2], state });
  });
  return out;
}

// Bildschirmbreite: unter 900 px ist die Oberfläche schmal (Handy/Tablet), die Projektleiste wird dann zum Blatt.
export const SCHMAL = 900;
// Schmal heißt: hochkant gehalten und höchstens 900 Pixel breit. Quer gehalten gilt immer die gewohnte Ansicht,
// auch wenn das Gerät schmal ist (Handy liegend, Tablet liegend).
export function schmalBei(vw?: number, vh?: number): boolean {
  if (typeof window === 'undefined' && !vw) return false;
  const w = vw || window.innerWidth, h = vh || (typeof window !== 'undefined' ? window.innerHeight : 1200);
  return w < SCHMAL && h > w;
}
// Beim Größenwechsel den Zustand nachziehen: Platz prüfen und die Projektleiste schließen, statt den Chat einzuklemmen.
export function groessenPatch(vw: number, st: any, maxAct: (st: any) => number): any {
  const patch: any = { vw };
  if (st.sbOpen && st.actOpen && !st.actFull && maxAct(st) < 300) patch.sbOpen = false;
  if ((st.vw || 1200) >= SCHMAL && vw < SCHMAL) patch.sbOpen = false;
  return patch;
}
