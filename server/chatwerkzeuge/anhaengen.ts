// Haengt den Werkzeugserver an eine Sitzung. Goose nimmt Erweiterungen je Sitzung an (session/extensions/add).
// Der Eintrag traegt den Schluessel und die Adresse der Instanz in der Umgebung, damit der Prozess nur diese Instanz anspricht.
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

// Die Erweiterung, wie Goose sie annimmt: ein MCP-Server mit Befehl und Argumenten.
// Goose lehnt Geheimnisse in der Umgebung ab («env values must be passed via envKeys»), deshalb kommt der Schluessel
// als Aufrufargument mit. Das ist fuer die Machbarkeit ausreichend; die Sichtbarkeit in der Prozessliste steht im Bericht.
export function erweiterung(bereich: Bereich, basis: string): Record<string, unknown> {
  return {
    type: 'mcp',
    server: {
      name: 'chatwerkzeuge',
      command: process.execPath,
      args: [SKRIPT, '--basis', basis, '--schluessel', bereich.schluessel],
      env: [],
    },
    description: 'Chats auflisten und Nachrichten senden, nur im eigenen Bereich',
    timeout: 300,
  };
}

const istUnser = (e: any) => /chatwerkzeuge/i.test(String(e?.extension?.name || e?.extensionKey || e?.configKey || ''));

// Einmal je Sitzung anhaengen. Schlaegt es fehl, wird der Grund zurueckgegeben und nicht geworfen:
// ein Chat soll auch ohne Werkzeuge aufgehen. Mit ersetzen wird eine vorhandene Fassung zuerst entfernt,
// damit ein neuer Schluessel nicht neben einem alten stehen bleibt.
export async function anhaengen(goose: GooseLike, sessionId: string, bereich: Bereich, basis: string, ersetzen = false): Promise<'da' | 'angehaengt' | string> {
  let vorhanden: any = null;
  try {
    const liste = await goose.sessionExtensions(sessionId);
    vorhanden = (liste?.extensions || []).find(istUnser) || null;
    if (vorhanden && !ersetzen) return 'da';
  } catch { /* Liste nicht lesbar, dann wird angehaengt und Goose entscheidet */ }
  if (vorhanden && vorhanden.extensionKey) {
    try { await goose.removeExtension(sessionId, vorhanden.extensionKey); } catch { /* dann bleibt die alte Fassung */ }
  }
  try {
    await goose.addExtension(sessionId, erweiterung(bereich, basis));
    return 'angehaengt';
  } catch (e: any) {
    return 'Fehler: ' + String(e?.message || e);
  }
}
