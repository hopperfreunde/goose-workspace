// Wiedervorholen: Loest ein Agent eine Aktion aus, die seinen eigenen Durchgang beendet (Einspielen der
// laufenden App, Neustart von LiteLLM), merkt sich der Server den betroffenen Chat.
// Anstupshelfer an: Der Chat wird nach dem Neustart mit einem Fortsetzungstext wieder angestossen
//   (.runtime/wiedervorholen.json), damit ein unbeaufsichtigter Lauf weiterarbeitet.
// Anstupshelfer aus: Der Chat bleibt angehalten. Der Server merkt ihn nur vor (.runtime/unterbrochen.json)
//   und zeigt im Chat einen Hinweis; fortgesetzt wird erst, wenn der Nutzer es ausloest.
import fs from 'node:fs';
import path from 'node:path';

export type Art = 'einspielen' | 'litellm' | 'sonstiges';
export type Eintrag = { chatId: string; titel?: string; art: Art; at: string };

// Zu alt heisst: der Neustart ist lange her, der Chat arbeitet laengst an etwas anderem. Dann nicht mehr anstossen.
const HOECHSTENS_MS = 30 * 60 * 1000;
// Hinweise duerfen laenger liegen: im Normalmodus entscheidet der Nutzer selbst, wann er fortsetzt.
const HINWEIS_MS = 24 * 60 * 60 * 1000;

const datei = (root: string) => path.join(root, '.runtime', 'wiedervorholen.json');
const hinweisDatei = (root: string) => path.join(root, '.runtime', 'unterbrochen.json');

function liesDatei(file: string, maxMs: number): Eintrag[] {
  try {
    const roh = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    const j = JSON.parse(roh);
    const liste: any[] = Array.isArray(j) ? j : Array.isArray(j?.liste) ? j.liste : [j];
    const jetzt = Date.now();
    return liste
      .filter((e: any) => e && typeof e.chatId === 'string' && e.chatId)
      .map((e: any) => ({ chatId: String(e.chatId), titel: typeof e.titel === 'string' ? e.titel : '', art: (e.art === 'litellm' ? 'litellm' : e.art === 'einspielen' ? 'einspielen' : 'sonstiges') as Art, at: String(e.at || '') }))
      .filter((e: Eintrag) => { const t = Date.parse(e.at); return !t || jetzt - t <= maxMs; });
  } catch { return []; }
}

function schreibDatei(file: string, liste: Eintrag[]): boolean {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!liste.length) { try { fs.unlinkSync(file); } catch { /* war nicht da */ } return true; }
    fs.writeFileSync(file, JSON.stringify({ liste }, null, 2) + '\n', 'utf8');
    return true;
  } catch { return false; }
}

const lies = (root: string): Eintrag[] => liesDatei(datei(root), HOECHSTENS_MS);
const schreib = (root: string, liste: Eintrag[]): boolean => schreibDatei(datei(root), liste);

// Einen Chat vormerken. Derselbe Chat wird nicht doppelt gefuehrt, die juengste Meldung gewinnt.
export function merken(root: string, e: Eintrag): boolean {
  const liste = lies(root).filter((x) => x.chatId !== e.chatId);
  liste.push(e);
  return schreib(root, liste.slice(-20));
}

export function liegen(root: string): Eintrag[] {
  return lies(root);
}

// Normalmodus: Nur vormerken. Angestossen wird erst, wenn der Nutzer im Chat auf "Fortsetzen" klickt.
export function merkenHinweis(root: string, e: Eintrag): boolean {
  const liste = liesDatei(hinweisDatei(root), HINWEIS_MS).filter((x) => x.chatId !== e.chatId);
  liste.push(e);
  return schreibDatei(hinweisDatei(root), liste.slice(-20));
}

export function hinweise(root: string): Eintrag[] {
  return liesDatei(hinweisDatei(root), HINWEIS_MS);
}

export function vergessen(root: string, chatId: string): void {
  schreib(root, lies(root).filter((x) => x.chatId !== chatId));
  schreibDatei(hinweisDatei(root), liesDatei(hinweisDatei(root), HINWEIS_MS).filter((x) => x.chatId !== chatId));
}

// Text, mit dem der unterbrochene Chat wieder angestossen wird. Kurz, damit der Agent sofort weiterarbeiten kann.
export function fortsetzung(e: Eintrag): string {
  const was = e.art === 'litellm' ? 'Der Neustart von LiteLLM' : e.art === 'einspielen' ? 'Das Einspielen der laufenden App' : 'Ein Neustart';
  return '[' + was + ' hat deinen laufenden Durchgang unterbrochen. Der Dienst ist wieder da.] '
    + 'Pruefe kurz, ob deine letzte Aktion vollstaendig abgeschlossen ist, und arbeite dann dort weiter, wo du warst. '
    + 'Hast du das Einspielen selbst ausgeloest, pruefe jetzt am neuen Stand, ob es geklappt hat (app/.runtime/helfer.log, einspielen.log, stand.json). '
    + 'Wenn du mit deiner Aufgabe schon fertig warst, antworte nur kurz, dass nichts mehr offen ist.';
}
