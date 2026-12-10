// Die Verbindung zwischen dem Überwacher und dem Lauf. Die Entscheidung selbst steht in ueberwacher.ts; hier steht nur,
// wann er gerufen wird, was er zu sehen bekommt und wie es danach im Lauf weitergeht. Ausgelagert aus runner.ts, damit
// der Lauf schlank bleibt; die Verbindung wuchs, als der Direktlauf dazukam.
import * as plan from '../plan.ts';
import * as auftrag from '../auftrag.ts';
import * as ueberwacher from './ueberwacher.ts';
import { STILLE_KILL, direktInfo, setNote, type RunCur } from './zustand.ts';
import { post } from './verlauf.ts';
import type { Haupt } from '../main.ts';

// Lohnt sich ein Blick? Schalter an und ein Grund, bei dem Nachdenken etwas hilft. Eine feste Zahl von Eingriffen gibt es
// nicht: die Grenze ist die Wiederholung. Solange der Überwacher eine neue Ursache mit einem neuen Beleg benennt, darf er
// eingreifen; sagt er dasselbe noch einmal, bleibt das Vorhaben liegen (siehe ueberwacher.starten).
export function lohnt(h: Haupt, c: RunCur | null | undefined, why: string) {
  return !!c && ueberwacher.an(h) && ueberwacher.sinnvoll(why);
}

export type Weiter = {
  aktiv: () => boolean;
  weiter: () => void;
  // Liegen lassen, mit den Vorhaben, die darauf aufbauen und deshalb mit warten müssen.
  liegen: (grund: string, sperren?: string[]) => void;
  // Den Prüfer für dieses eine Vorhaben abschalten und das Vorhaben ungeprüft übernehmen.
  abschalten: (begruendung: string, pruefung: string) => void;
  // Die Prüfung anpassen und neu prüfen, ohne neu zu bauen.
  pruefungAnpassen: (a: ueberwacher.Aenderung, begruendung: string) => void;
  zurueck: () => void;
};

// Der Überwacher wird gerufen. Sein Titel kommt aus dem Plan, seine einzige Zusatzbeobachtung aus dem Stillewächter:
// ein Vorhaben, das nicht an einer Fehlermeldung, sondern an einem hängenden Aufruf stand, zeigt im Verlauf nur «kein
// auswertbares Ergebnis». Ohne diesen Satz fehlt dem Modell der eigentliche Grund.
export function rufen(h: Haupt, pid: string, c: RunCur, folder: string, why: string, w: Weiter) {
  const titel = (() => { try { return plan.loadPlan(folder).items.find((x) => x.id === c.itemId)?.titel || ''; } catch { return ''; } })();
  const stille = c.stilleAbbruch && Date.now() - c.stilleAbbruch.at < 30 * 60000
    ? c.stilleAbbruch.name + ' wurde nach ' + Math.round(STILLE_KILL / 60) + ' Minuten ohne Aktivität beendet' + (c.stilleAbbruch.paket ? ' (Paket ' + c.stilleAbbruch.paket + ')' : '')
    : undefined;
  c.wait = null; // keine Wartekarte: der Lauf steht sichtbar still, aber er wartet auf niemanden
  ueberwacher.starten({
    haupt: h, pid, c, folder, itemId: c.itemId, titel: titel || 'Nr. ' + c.itemId.slice(2), why, stille,
    post: (t) => post(pid, t), setNote: (t) => setNote(pid, t),
    aktiv: w.aktiv, weiter: w.weiter, liegen: w.liegen, abschalten: w.abschalten, pruefungAnpassen: w.pruefungAnpassen, zurueck: w.zurueck,
  });
}

export type Antrieb = { drive: (pid: string) => Promise<unknown>; driveDirect: (pid: string) => Promise<unknown>; halt: (pid: string, why: string) => void };

// Nach der Nachbesserung. Im Ablauf steht die Anweisung in c.revision und der Planer überarbeitet den Plan damit. Im
// Direktlauf gibt es keinen Planer: dort wird die Anweisung zum Nachbesserungsauftrag des nächsten Versuchs, und der
// eingebaute Einzelversuch gilt als verbraucht, sonst prüfte der Agent unverändert dieselbe Stelle noch einmal.
export function weiter(h: Haupt, pid: string, c: RunCur, a: Antrieb) {
  c.wait = null;
  setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
  if (c.modus === 'direkt') {
    const pd = h.db.project(pid);
    try { if (pd) auftrag.erneuern(pd.folder, c.itemId, 'direkt', { notiz: { art: 'ueberwacher', text: c.revision || '' }, direkt: direktInfo(pd.folder, c.wt?.path || pd.folder) }); } catch { /* der Auftrag bleibt, wie er ist */ }
    c.revision = undefined; (c as any).needRun = true; (c as any).retried = true;
    if (c.driving) { (c as any).nachbessern = true; return; }
    a.driveDirect(pid).catch((e) => a.halt(pid, 'Fehler nach der Nachbesserung des Überwachers: ' + String(e?.message || e).slice(0, 300)));
    return;
  }
  // Läuft der Ablauf noch, übernimmt ihn sein Ende selbst; sonst wird er hier neu gestartet.
  if (c.driving) { (c as any).nachbessern = true; return; }
  a.drive(pid).catch((e) => a.halt(pid, 'Fehler nach der Nachbesserung des Überwachers: ' + String(e?.message || e).slice(0, 300)));
}
