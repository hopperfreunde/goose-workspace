// Haengt den Werkzeugserver an eine Sitzung. Goose nimmt Erweiterungen je Sitzung an (session/extensions/add).
// Der Eintrag traegt den Schluessel und die Adresse der Instanz in der Umgebung, damit der Prozess nur diese Instanz anspricht.
// Ist der Chat der Koordinator seines Projekts, kommt die Rolle mit: dann kennt der Werkzeugserver seine zusaetzlichen
// Werkzeuge (Stand lesen, anhalten, Chat starten, an Chris berichten) und die developer-Erweiterung wird entfernt.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Bereich } from './schluessel.ts';

export type GooseLike = {
  sessionExtensions(sessionId: string): Promise<any>;
  addExtension(sessionId: string, extension: unknown): Promise<any>;
  removeExtension(sessionId: string, extensionKey: string): Promise<any>;
};

const HIER = path.dirname(fileURLToPath(import.meta.url));
export const SKRIPT = path.join(HIER, 'werkzeugserver.mjs');

// Die Adresse der laufenden Instanz. Der Werkzeugserver spricht nur sie an.
export const basisUrl = () => 'http://127.0.0.1:' + (process.env.PORT || 4777);

// Die Erweiterung, wie Goose sie annimmt: ein MCP-Server mit Befehl und Argumenten.
// Goose lehnt Geheimnisse in der Umgebung ab («env values must be passed via envKeys»), deshalb kommt der Schluessel
// als Aufrufargument mit. Das ist fuer die Machbarkeit ausreichend; die Sichtbarkeit in der Prozessliste steht im Bericht.
export function erweiterung(bereich: Bereich, basis: string): Record<string, unknown> {
  const koordinator = bereich.rolle === 'koordinator';
  const args = [SKRIPT, '--basis', basis, '--schluessel', bereich.schluessel];
  if (koordinator) args.push('--rolle', 'koordinator');
  return {
    type: 'mcp',
    server: {
      name: 'chatwerkzeuge',
      command: process.execPath,
      args,
      env: [],
    },
    description: koordinator
      ? 'Stand lesen, Chats auflisten, Nachrichten senden, anhalten, an Chris berichten'
      : 'Chats auflisten und Nachrichten senden, nur im eigenen Bereich',
    timeout: 300,
  };
}

const istUnser = (e: any) => /chatwerkzeuge/i.test(String(e?.extension?.name || e?.extensionKey || e?.configKey || ''));
const istDeveloper = (e: any) => /developer/i.test(String(e?.extension?.name || e?.extensionKey || e?.configKey || ''));

// Der Koordinator soll nichts auf der Platte können: kein Terminal, kein Schreiben. Der Server liefert ihm, was er
// wissen muss (Stand, Dateien laut Git). Klappt das Entfernen nicht, bleibt es beim Versuch; der Bericht nennt den Grund.
export async function ohneDeveloper(goose: GooseLike, sessionId: string): Promise<'weg' | 'nicht da' | string> {
  let liste: any[] = [];
  try {
    const r = await goose.sessionExtensions(sessionId);
    liste = r?.extensions || [];
  } catch (e: any) { return 'Liste nicht lesbar: ' + String(e?.message || e); }
  const dev = liste.filter(istDeveloper);
  if (!dev.length) return 'nicht da';
  const fehler: string[] = [];
  for (const d of dev) {
    const key = d.extensionKey || d.configKey || d?.extension?.name;
    if (!key) continue;
    try { await goose.removeExtension(sessionId, key); } catch (e: any) { fehler.push(String(e?.message || e)); }
  }
  return fehler.length ? 'Fehler: ' + fehler.join('; ') : 'weg';
}

// Einmal je Sitzung anhaengen. Schlaegt es fehl, wird der Grund zurueckgegeben und nicht geworfen:
// ein Chat soll auch ohne Werkzeuge aufgehen. Mit ersetzen wird eine vorhandene Fassung zuerst entfernt,
// damit ein neuer Schluessel nicht neben einem alten stehen bleibt.
// Beim Schnitt: der alte Koordinator-Chat soll seine Werkzeuge verlieren. Nur die Erweiterung weg,
// der Verlauf bleibt stehen und ist für Chris weiter lesbar.
export async function abhaengen(goose: GooseLike, sessionId: string): Promise<boolean> {
  try {
    const liste = await goose.sessionExtensions(sessionId);
    const v = (liste?.extensions || []).find(istUnser);
    if (v && v.extensionKey) { await goose.removeExtension(sessionId, v.extensionKey); return true; }
  } catch { /* Sitzung nicht erreichbar: der Schluessel ist ohnehin geloescht */ }
  return false;
}

export async function anhaengen(goose: GooseLike, sessionId: string, bereich: Bereich, basis: string, ersetzen = false): Promise<'da' | 'angehaengt' | string> {
  let vorhanden: any = null;
  try {
    const liste = await goose.sessionExtensions(sessionId);
    vorhanden = (liste?.extensions || []).find(istUnser) || null;
    if (vorhanden && !ersetzen) {
      // Auch bei schon haengender Erweiterung: der Koordinator bleibt ohne developer.
      if (bereich.rolle === 'koordinator') await ohneDeveloper(goose, sessionId);
      return 'da';
    }
  } catch { /* Liste nicht lesbar, dann wird angehaengt und Goose entscheidet */ }
  if (vorhanden && vorhanden.extensionKey) {
    try { await goose.removeExtension(sessionId, vorhanden.extensionKey); } catch { /* dann bleibt die alte Fassung */ }
  }
  try {
    await goose.addExtension(sessionId, erweiterung(bereich, basis));
    if (bereich.rolle === 'koordinator') await ohneDeveloper(goose, sessionId);
    return 'angehaengt';
  } catch (e: any) {
    return 'Fehler: ' + String(e?.message || e);
  }
}
