// Was nach dem Urteil des Überwachers im Lauf geschieht: den Prüfer für dieses eine Vorhaben abschalten oder das
// Vorhaben liegen lassen. Der Ablauf selbst und der Laufzustand bleiben in runner.ts, hier stehen nur die beiden Folgen.
// Ausgelagert, damit der Läufer unter der Größengrenze bleibt und jeder Teil für sich lesbar ist.
import * as plan from '../plan.ts';
import * as nacht from './nachtbetrieb.ts';
import type { RunCur } from './zustand.ts';
import type { Haupt } from '../main.ts';

// Was die Folgen vom Läufer brauchen. `fahre` macht weiter (Ablauf über drive, Direktlauf über driveDirect),
// `naechstes` schließt ab und holt das nächste Vorhaben (nur beim Liegenlassen).
export type Boden = {
  haupt: Haupt; pid: string; c: RunCur;
  post: (t: string) => void;
  setNote: (t: string) => void;
  fahre: (was: string) => void;
  naechstes: (notiz: string) => void;
};

// Der Prüfer wird für dieses Vorhaben abgeschaltet: die Arbeit ist da, nur sein Urteil ist falsch (etwa ein Befehl, der
// in dieser Umgebung gar nicht laufen kann). Das Vorhaben wird ungeprüft übernommen und der Lauf macht weiter; die
// Begründung bleibt am Vorhaben stehen, damit sie am Morgen nicht fehlt.
export function abschalten(d: Boden, begruendung: string, pruefung: string) {
  const p = d.haupt.db.project(d.pid); if (!p) return;
  const grund = [String(begruendung || '').trim(), String(pruefung || '').trim()].filter(Boolean).join(' ').slice(0, 600);
  d.c.prueferAus = { at: Date.now(), grund };
  d.c.wait = null;
  // Die Beanstandung darf nicht als Revisionsauftrag an den Planer weiterlaufen: sonst würde alles noch einmal geplant
  // und gebaut. Es geht nur noch ums Übernehmen.
  d.c.revision = undefined;
  d.post('⏻ Prüfer für Nr. ' + d.c.itemId.slice(2) + ' abgeschaltet. Die Arbeit wird übernommen und als ungeprüft geführt; der Grund steht am Vorhaben. Der Lauf macht weiter.');
  try {
    const pl = plan.loadPlan(p.folder); const it = pl.items.find((x) => x.id === d.c.itemId);
    if (it) { plan.addTalk(it, 'du', 'Überwacher: Prüfer für dieses Vorhaben abgeschaltet, die Arbeit wird ungeprüft übernommen. ' + grund); plan.savePlan(p.folder, pl); }
  } catch { /* Plan unlesbar: der Lauf läuft trotzdem weiter */ }
  d.setNote('Prüfer abgeschaltet, Nr. ' + d.c.itemId.slice(2) + ' wird ungeprüft übernommen');
  // Im Direktlauf ist schon gebaut und committet: es wird nicht neu gearbeitet, nur noch zusammengeführt.
  if (d.c.modus === 'direkt') (d.c as any).needRun = false;
  d.fahre('Fehler nach dem Abschalten des Prüfers');
}

// Liegen lassen: der Grund steht am Vorhaben, die Arbeit bleibt am Zweig, die Reihe läuft weiter. Was auf dem Vorhaben
// aufbaut, wird mit gesperrt, sonst entstünde auf einer kaputten Grundlage weiter Arbeit. «Abarbeiten» gibt beides frei.
export function liegenLassen(d: Boden, why: string, sperren: string[] = []) {
  const p = d.haupt.db.project(d.pid); const grund = String(why || '').slice(0, 600);
  d.post('↷ Nr. ' + d.c.itemId.slice(2) + ' bleibt liegen, der Lauf macht mit dem nächsten Vorhaben weiter.\nGrund: ' + grund);
  if (p) {
    try { nacht.liegenLassen(p.folder, d.c.itemId, grund); } catch { /* Liste unlesbar: der Lauf endet trotzdem nicht in einer Frage */ }
    try {
      const weg = nacht.sperren(p.folder, sperren, 'Wartet auf Nr. ' + d.c.itemId.slice(2) + ': ' + grund);
      if (weg.length) d.post('⏸ Mit gesperrt, weil es darauf aufbaut: ' + weg.map((id) => 'Nr. ' + id.slice(2)).join(', ') + '. «Abarbeiten» gibt beide wieder frei.');
    } catch { /* Plan unlesbar: der Lauf endet trotzdem nicht in einer Frage */ }
  }
  d.naechstes('Nr. ' + d.c.itemId.slice(2) + ' liegt (Nachtbetrieb), es geht mit dem nächsten weiter');
}
