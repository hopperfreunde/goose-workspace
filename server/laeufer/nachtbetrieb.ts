// Nachtbetrieb: ein Vorhaben, das im Lauf ohne Rückfragen nicht durchkommt, wird liegen gelassen statt zur Frage an
// den Nutzer zu werden. Es bleibt offen (die Arbeit bleibt am Zweig), die Reihenfolge überspringt es aber, bis jemand
// «Abarbeiten» drückt. Diese Datei hält das Listen-Handwerk dafür; den Lauf selbst steuert runner.ts.
import * as plan from '../plan.ts';

const now = () => new Date().toISOString();
// Wie oft ein Lauf nach einem Anhalten von selbst weitermacht, bevor ein Vorhaben liegen bleibt.
export const SELBST_VERSUCHE = 4;

// Darf der Lauf von selbst weitermachen? Ja, solange Versuche übrig sind und der Grund nicht derselbe ist wie zuletzt.
// Zweimal derselbe Grund heißt: dieselbe Lage ohne neuen Hinweis – dann liegen lassen, statt Tokens zu wiederholen.
export function selbstWeiter(c: any, why: string): boolean {
  const sig = String(why || '').slice(0, 200);
  const gleich = c.letzterHalt === sig ? Number(c.haltGleich || 0) + 1 : 0;
  c.letzterHalt = sig; c.haltGleich = gleich;
  return Number(c.selbstHalt || 0) < SELBST_VERSUCHE && gleich < 2;
}

// Ein Vorhaben liegen lassen: den Grund am Vorhaben festhalten, Status zurück auf offen, die Arbeit bleibt am Zweig.
export function liegenLassen(folder: string, itemId: string, why: string) {
  const pl = plan.loadPlan(folder); const it = pl.items.find((x) => x.id === itemId);
  if (!it) return;
  plan.addTalk(it, 'du', 'Im Nachtbetrieb liegen gelassen: ' + why);
  if (it.status === 'bearbeitung') plan.setStatus(pl, it, 'offen');
  it.nachtPause = { at: now(), grund: String(why || '').slice(0, 600) }; it.geaendert = now();
  plan.savePlan(folder, pl);
}

// Vorhaben, die auf einem liegen gelassenen aufbauen, werden mit gesperrt: sie warten sichtbar auf eine Entscheidung,
// statt auf einer kaputten Grundlage weitergebaut zu werden. «Abarbeiten» gibt sie zusammen mit dem Grund wieder frei.
export function sperren(folder: string, ids: string[], wegen: string): string[] {
  if (!ids.length) return [];
  const pl = plan.loadPlan(folder); const weg: string[] = [];
  for (const id of ids) {
    const it = pl.items.find((x) => x.id === id);
    if (!it || it.status === 'fertig' || it.status === 'umgesetzt' || it.status === 'verworfen' || it.nachtPause) continue;
    plan.addTalk(it, 'du', 'Wartet auf eine Entscheidung: ' + String(wegen || '').slice(0, 400));
    it.nachtPause = { at: now(), grund: String(wegen || '').slice(0, 600) }; it.geaendert = now(); weg.push(id);
  }
  if (weg.length) plan.savePlan(folder, pl);
  return weg;
}

// «Abarbeiten» gibt liegen gelassene Vorhaben wieder frei; sie waren nur für den Nachtbetrieb aus der Reihe.
export function freigeben(folder: string): string[] {
  const pl = plan.loadPlan(folder); const weg: string[] = [];
  for (const i of pl.items) if (i.nachtPause) { delete i.nachtPause; i.geaendert = now(); weg.push(i.id); }
  if (weg.length) plan.savePlan(folder, pl);
  return weg;
}

// Am Ende, wenn nichts mehr startbar ist: die liegen gelassenen Vorhaben mit Grund nennen, statt «nichts startbar».
export function schlussText(liegen: plan.Item[]): string {
  const liste = liegen.map((i) => 'Nr. ' + i.id.slice(2) + ' (' + String(i.nachtPause?.grund || '').slice(0, 180) + ')').join('; ');
  return '☾ Nachtbetrieb beendet. Liegen gelassen: ' + liste + '. Ein Klick auf «Abarbeiten» stellt sie wieder in die Reihe.';
}
export function schlussNote(liegen: plan.Item[]): string {
  return 'Liegen gelassen: ' + liegen.map((i) => 'Nr. ' + i.id.slice(2)).join(', ') + '. Nichts mehr startbar.';
}
