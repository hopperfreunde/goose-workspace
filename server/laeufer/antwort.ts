// Eine Eingabe im Arbeitsverlauf (aus runner.ts ausgelagert): verweist sie auf ein Vorhaben, wird sie dort geheftet,
// sonst gilt sie dem laufenden Lauf. Neben der Verarbeitung hält sie fest, an welches Vorhaben die Nachricht geheftet
// wurde und wie sie aufgenommen wurde: daraus entsteht die Leiste über dem Eingabefeld (nur Anzeige, der gegliederte
// Verlauf bleibt, wie er ist). Der Lauf selbst bleibt in runner.ts; hier steht die Zuordnung des Textes.
import * as plan from '../plan.ts';
import * as eingabe from './eingabe.ts';
import * as auftrag from '../auftrag.ts';
import { RS, setNote, direktInfo } from './zustand.ts';
import { ablaufChat, post } from './verlauf.ts';
import type { Haupt } from '../main.ts';

// Was der Lauf von hier aus anstoßen darf (die Methoden aus runner.ts, damit kein Ringbezug entsteht).
export type Lauf = {
  aktionWeg(pid: string): void;
  adopt(pid: string): boolean;
  drive(pid: string): Promise<any>;
  driveDirect(pid: string): Promise<any>;
  halt(pid: string, why: string): void;
};

export function verarbeiten(haupt: Haupt, lauf: Lauf, pid: string, text: string) {
  lauf.aktionWeg(pid);
  const ac = ablaufChat(pid);
  const r = RS(pid); const c = r.cur; const p = haupt.db.project(pid);
  const pl = (() => { try { return p ? plan.loadPlan(p.folder) : null; } catch { return null; } })();
  const lbl = (id: string) => { const it = pl ? pl.items.find((x) => x.id === id) : null; return it ? eingabe.titelVon(it) : 'Nr. ' + id.slice(2); };
  const merken = (vorhaben: string | null, status: 'aufgenommen' | 'notiert' | 'antwort' | 'revision' | 'wartet', hinweis: string) => {
    haupt.L(ac).letzteEingabe = { text: String(text).slice(0, 4000), ts: Date.now(), vorhaben, status, hinweis };
    haupt.pushChat(ac);
  };
  const nr = eingabe.verweisNummer(text);
  const ziel = eingabe.itemZu(pl, nr);
  const zusatz = nr !== null && pl && !ziel ? ' Den Verweis auf Nr. ' + nr + ' gibt es in der Vorhabenliste nicht.' : '';
  post(pid, text, 'user');
  // Ausdrücklicher Verweis auf ein anderes Vorhaben: als Notiz dort ablegen, statt den laufenden Lauf zu stören.
  if (ziel && (!c || c.itemId !== ziel.id)) {
    if (p && pl) { plan.addTalk(ziel, 'du', text); try { plan.savePlan(p.folder, pl); } catch { /* die Liste bleibt, wie sie ist */ } }
    merken(eingabe.titelVon(ziel), 'notiert', 'Ausdrücklich an dieses Vorhaben geheftet; gilt, sobald es bearbeitet wird. Im Verlauf steht die Nachricht wie sonst.');
    return;
  }
  if (c && c.modus === 'direkt' && p) {
    if (c.driving) post(pid, 'Der Direktlauf arbeitet gerade. Deine Nachricht gilt für die nächste Runde.');
    // Hinweis als Laufnotiz am Vorhaben; die Auftragsdatei wird daraus frisch erzeugt, nie fortgeschrieben
    if (text.trim().length > 3 && c.wt) auftrag.erneuern(p.folder, c.itemId, 'direkt', { notiz: { art: 'chris', text }, direkt: direktInfo(p.folder, c.wt.path) });
    if (!c.driving) {
      c.wait = null; (c as any).needRun = true; setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
      merken(lbl(c.itemId), 'aufgenommen', 'Liegt als Hinweis am Vorhaben und geht in die nächste Runde des Direktlaufs.');
      lauf.driveDirect(pid).catch((e) => lauf.halt(pid, String(e?.message || e)));
    } else merken(lbl(c.itemId), 'notiert', 'Der Direktlauf arbeitet noch; die Nachricht liegt als Hinweis am Vorhaben für die nächste Runde.');
    return;
  }
  if (!c || c.modus !== 'ablauf' || !p) {
    if (!c && lauf.adopt(pid) && RS(pid).cur?.modus === 'ablauf') {
      merken(lbl(RS(pid).cur!.itemId), 'aufgenommen', 'Der Lauf wurde damit aufgenommen und arbeitet los.');
      lauf.drive(pid).catch((e) => lauf.halt(pid, String(e?.message || e))); return;
    }
    post(pid, 'Gerade läuft kein Ablauf. Starte die Abarbeitung in der Vorhabenliste.');
    merken(null, 'wartet', 'Kein Lauf offen: die Nachricht steht nur im Verlauf und wird nicht verarbeitet.' + zusatz);
    return;
  }
  if (c.driving) {
    post(pid, 'Der Ablauf arbeitet gerade. Deine Nachricht ist notiert und gilt für die nächste Rückfrage.');
    c.revision = text;
    merken(lbl(c.itemId), 'notiert', 'Der Ablauf arbeitet gerade; die Nachricht ist notiert und gilt für die nächste Rückfrage.' + zusatz);
    return;
  }
  const w = c.wait; c.wait = null;
  if (w?.kind === 'fragen') { auftrag.erneuern(p.folder, c.itemId, 'ablauf', { notiz: { art: 'antwort', text } }); merken(lbl(c.itemId), 'antwort', 'Als Antwort auf die Rückfrage des Planers übernommen.' + zusatz); }
  else if (w?.kind === 'eskalation') { c.revision = text; merken(lbl(c.itemId), 'revision', 'Als Entscheidung übernommen; der Planer überarbeitet den Plan damit.' + zusatz); }
  else if (text.trim().length > 3) { auftrag.erneuern(p.folder, c.itemId, 'ablauf', { notiz: { art: 'chris', text } }); merken(lbl(c.itemId), 'notiert', 'Als Hinweis an das laufende Vorhaben geheftet.' + zusatz); }
  else merken(lbl(c.itemId), 'aufgenommen', 'Der Lauf setzt damit seine Arbeit fort.' + zusatz);
  setNote(pid, 'Arbeitet weiter an Nr. ' + c.itemId.slice(2));
  lauf.drive(pid).catch((e) => lauf.halt(pid, 'Fehler im Ablauf: ' + String(e?.message || e).slice(0, 300)));
}
