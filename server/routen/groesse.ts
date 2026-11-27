// Größenwächter im Dashboard: Übersicht der großen Dateien eines Projekts und «Kürzen bestätigen».
// Gekürzt wird nie automatisch. Ein Klick legt nur ein Vorhaben an, das danach den normalen Weg geht.
import * as plan from '../plan.ts';
import * as groesse from '../groesse.ts';
import { kennungenSetzen } from '../kriterien.ts';

const BEREICH = 'Größe';

// Offene Kürzen-Vorhaben je Datei (erkannt am Bereich und am Pfad in der Beschreibung), damit statt des Knopfs «vorgemerkt» erscheint
function offene(folder: string, pl: plan.Plan): Record<string, string> {
  const out: Record<string, string> = {};
  for (const it of pl.items) {
    if (it.gruppe || it.bereich !== BEREICH || it.status === 'fertig' || it.status === 'verworfen') continue;
    const m = /^Die Datei `([^`]+)`/m.exec(plan.readDoc(folder, it.id) || '');
    if (m) out[m[1]] = it.id;
  }
  return out;
}

export type Uebersicht = groesse.Status & { vorgemerkt: Record<string, string> };

export function uebersicht(folder: string, pl?: plan.Plan, frisch = false): Uebersicht {
  const s = groesse.status(folder, frisch);
  let vorgemerkt: Record<string, string> = {};
  try { vorgemerkt = offene(folder, pl || plan.loadPlan(folder)); } catch { /* ohne Liste keine Markierung */ }
  return { ...s, vorgemerkt };
}

// Kurzform für die Projektkarte: nur wenn etwas über dem Hinweiswert liegt
export function kurz(folder: string, pl: plan.Plan): Uebersicht | null {
  try { const u = uebersicht(folder, pl); return u.aus || !u.ueberHinweis ? null : u; } catch { return null; }
}

// Vorhaben «Datei kürzen» anlegen. Liegt schon eines offen vor, wird keines doppelt angelegt.
export function kuerzenAnlegen(folder: string, pl: plan.Plan, datei: unknown): { id: string; neu: boolean } {
  const d = String(datei ?? '').replace(/\\/g, '/').trim();
  const s = groesse.status(folder, true);
  const f = s.dateien.find((x) => x.datei === d);
  if (!f) throw new plan.PlanError(404, 'Diese Datei liegt nicht über dem Hinweiswert von ' + s.hinweis + ' Zeilen');
  const schon = offene(folder, pl)[d]; if (schon) return { id: schon, neu: false };
  const v = groesse.kuerzenVorhaben(d, f.zeilen, s);
  const it = plan.createItem(folder, pl, { art: 'feature', titel: v.titel, beschreibung: kennungenSetzen(v.beschreibung, true), bereich: BEREICH });
  return { id: it.id, neu: true };
}
