// Tor nach einem Slice im laufenden Betrieb. Reine Weiterleitung an tor.toreWeiterOhneFragen: Bleibt der Lauf
// vor einem offenen Tor stehen, obwohl ohne Rückfragen gearbeitet wird, entscheidet er selbst «weiter».
// Mit Rückfragen bleibt das Tor eine Sicherheitsfrage; dann gibt es hier ebenfalls nichts zu tun.
import * as plan from '../plan.ts';
import * as tor from '../tor.ts';

export function naechsterOhneTor(folder: string, pl: plan.Plan, melden?: (text: string) => void): ReturnType<typeof plan.nextItem> {
  const zu = tor.toreWeiterOhneFragen(folder, pl);
  if (!zu.length) return null;
  melden?.('↻ Tor ohne Rückfragen geschlossen, der nächste Slice ist frei: ' + zu.join(', ') + '.');
  return plan.nextItem(pl);
}
