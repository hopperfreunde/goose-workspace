// Anschluss des Hüters an den Läufer: nach jedem beendeten Lauf (fertig oder angehalten) einmal nachsehen lassen.
// Der Hüter arbeitet an der Architektur, nicht am Vorhaben; er braucht deshalb nur Projektordner, Meldung und ein Modell.
// Damit ein Lauf nicht doppelt gezählt wird, wenn Abschluss und Anhalten kurz hintereinander kommen, gibt es eine
// Sperre je Vorhaben: dieselbe Kennung zählt innerhalb von zehn Minuten nur einmal.
import * as hueter from '../hueter.ts';
import { post } from './verlauf.ts';
import type { Haupt } from '../main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

const zuletzt = new Map<string, number>();
const SPERRE_MS = 10 * 60 * 1000;

// Rolle des Hüters: die eigene Rolle, wenn es sie gibt; sonst die stärkste vorhandene (Prüfer, dann Planer).
// Der Hüter soll ein denkfähiges Modell bekommen, weil er Ursachen benennen muss und nicht nur Text sortiert.
function rolleFuer(roles: { name: string }[]): string {
  for (const n of ['rolle-hueter', 'rolle-pruefer', haupt.db.getSetting('planRole') || 'rolle-planer', 'rolle-planer']) {
    if (roles.some((r) => r.name === n)) return n;
  }
  return roles[0]?.name || '';
}

// Nach einem Lauf. Fehler hier dürfen den Lauf nicht stören: alles ist in try/catch und läuft im Hintergrund.
export function nach(pid: string, itemId: string): void {
  try {
    const p = haupt.db.project(pid); if (!p) return;
    const key = pid + '|' + itemId; const jetzt = Date.now();
    if (jetzt - (zuletzt.get(key) || 0) < SPERRE_MS) return;
    zuletzt.set(key, jetzt);
    setTimeout(() => {
      (async () => {
        try {
          const cx = await haupt.plannerContext();
          const rolle = rolleFuer(cx.roles); if (!rolle) return;
          // Der Hüter arbeitet für alle Projekte: er liest die Messungen aller Projektordner, nicht nur den des Laufs.
          const folders = haupt.db.projects().map((x) => x.folder);
          await hueter.nachLauf({ folders: folders.length ? folders : [p.folder], post: (t) => post(pid, t), rolle, chat: (r, msgs) => haupt.plannerChat(cx.key, r, msgs) });
        } catch { /* Hüter ist Beiwerk, nie ein Grund zum Anhalten */ }
      })();
    }, 5000);
  } catch { /* */ }
}
