// Die Stopplinie: Ist das Vorhaben über der roten Linie durch, hält der Lauf hier an. Aus runner.ts ausgelagert,
// weil die Datei an ihrer Größengrenze steht.
//
// Der Fehler aus Vorhaben Nr. 5: Ein im Nachtbetrieb liegen gelassenes Vorhaben behält den Status «offen», wird von
// der Wahl des nächsten Vorhabens aber übersprungen. Die Stopplinie fragte nur nach dem Status und ließ den Lauf
// deshalb über die Linie hinweg weiterlaufen. Jetzt fragt sie dieselbe Regel wie die Auswahl (server/reihe.ts).
import * as plan from '../plan.ts';
import { inReihe, durchGrund } from '../reihe.ts';
import { RS, setStopLinie, setNote } from './zustand.ts';
import { post } from './verlauf.ts';

// true heißt: der Lauf ist angehalten und darf nichts weiter starten.
export function angehalten(pid: string, p: { folder: string }): boolean {
  const r = RS(pid);
  if (!r.stopNach) return false;
  const pl = plan.loadPlan(p.folder);
  if (inReihe(pl, r.stopNach)) return false;
  const warum = durchGrund(pl, r.stopNach);
  r.active = false; r.stopNach = null; setStopLinie(pid, { an: true, nach: null });
  setNote(pid, 'Angehalten an der Stopplinie (' + warum + ')');
  post(pid, '■ Angehalten an der Stopplinie: ' + warum + '. Es startet nichts weiter, bis du «Abarbeiten» drückst.');
  return true;
}
