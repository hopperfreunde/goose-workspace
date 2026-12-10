// Was nach dem Urteil des Überwachers im Lauf geschieht: den Prüfer für dieses eine Vorhaben abschalten oder das
// Vorhaben liegen lassen. Der Ablauf selbst und der Laufzustand bleiben in runner.ts, hier stehen nur die beiden Folgen.
// Ausgelagert, damit der Läufer unter der Größengrenze bleibt und jeder Teil für sich lesbar ist.
import fs from 'node:fs';
import path from 'node:path';
import * as plan from '../plan.ts';
import { konfig } from '../pruefung.ts';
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

// Die Prüfung anpassen: Befehle und Zeitgrenze (plan/pruefung.json) und der Wortlaut einzelner Kriterien. Danach wird das
// Vorhaben neu geprüft, ohne neu zu bauen. Der Anspruch an das Ergebnis bleibt: es wird nur ersetzt, nie gelöscht, und jede
// Änderung steht mit altem und neuem Wortlaut am Vorhaben. Höchstens dreimal je Vorhaben, danach entscheidet der Überwacher
// wieder frei (liegen lassen).
export type Aenderung = { kommandos?: string[]; timeoutSec?: number; kriterien?: { k: string; text: string }[] };
export function pruefungAnpassen(d: Boden, a: Aenderung, begruendung: string) {
  const p = d.haupt.db.project(d.pid); if (!p) return;
  const protokoll: string[] = [];
  try {
    const alt = konfig(p.folder);
    const datei = path.join(p.folder, 'plan', 'pruefung.json');
    let j: any = {};
    try { j = JSON.parse(fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, '')); } catch { j = {}; }
    if (a.kommandos?.length) { j.kommandos = a.kommandos.slice(0, 6); protokoll.push('Befehle ersetzt. Alt: ' + alt.kommandos.map((x: string, n: number) => '[' + (n + 1) + '] ' + x).join('   ') + '   Neu: ' + j.kommandos.map((x: string, n: number) => '[' + (n + 1) + '] ' + x).join('   ')); }
    else if (!Array.isArray(j.kommandos)) j.kommandos = alt.kommandos;
    if (a.timeoutSec) { j.timeoutSec = Math.min(900, Math.max(10, Math.round(a.timeoutSec))); protokoll.push('Zeitgrenze je Befehl ' + alt.timeoutSec + ' s auf ' + j.timeoutSec + ' s'); }
    else if (!j.timeoutSec) j.timeoutSec = alt.timeoutSec;
    delete j.aus; // die Prüfung bleibt an
    if (a.kommandos?.length || a.timeoutSec) fs.writeFileSync(datei, JSON.stringify(j, null, 2) + '\n', 'utf8');
  } catch (e: any) { protokoll.push('Konfiguration nicht geschrieben: ' + String(e?.message || e).slice(0, 120)); }
  try {
    const pl = plan.loadPlan(p.folder); const it = pl.items.find((x) => x.id === d.c.itemId);
    if (it && a.kriterien?.length) {
      let doc = plan.readDoc(p.folder, d.c.itemId); let geaendert = false;
      for (const kr of a.kriterien) {
        const re = new RegExp('^([ \\t]*(?:[-*][ \\t]+)?)' + kr.k + '\\b(.*)$', 'm');
        const m = re.exec(doc); if (!m) { protokoll.push(kr.k + ' nicht im Dokument gefunden, nicht geändert'); continue; }
        const neu = /^K\d+\b/i.test(kr.text) ? kr.text : kr.k + ' ' + kr.text;
        doc = doc.replace(re, (_x, pre) => pre + neu); geaendert = true;
        protokoll.push(kr.k + ' neu gefasst. Alt: ' + (kr.k + m[2]).trim().slice(0, 220) + ' | Neu: ' + neu.slice(0, 220));
      }
      if (geaendert) plan.writeDoc(p.folder, pl, d.c.itemId, doc);
    }
  } catch (e: any) { protokoll.push('Kriterien nicht geschrieben: ' + String(e?.message || e).slice(0, 120)); }
  (d.c as any).pruefungAngepasst = Number((d.c as any).pruefungAngepasst || 0) + 1;
  const text = 'Überwacher: Prüfung angepasst, nicht übergangen. ' + String(begruendung || '').trim().slice(0, 400) + (protokoll.length ? ' [' + protokoll.join('; ').slice(0, 900) + ']' : '');
  d.post('🛠 Prüfung für Nr. ' + d.c.itemId.slice(2) + ' angepasst: ' + (protokoll.join('; ').slice(0, 500) || 'keine Änderung nötig') + '. Es wird neu geprüft, nichts wird neu gebaut.');
  try {
    const pl = plan.loadPlan(p.folder); const it = pl.items.find((x) => x.id === d.c.itemId);
    if (it) { plan.addTalk(it, 'du', text); plan.savePlan(p.folder, pl); }
  } catch { /* Plan unlesbar: der Lauf läuft trotzdem weiter */ }
  d.c.wait = null;
  d.c.revision = undefined;
  d.setNote('Prüfung angepasst, Nr. ' + d.c.itemId.slice(2) + ' wird neu geprüft');
  if (d.c.modus === 'direkt') (d.c as any).needRun = false;
  d.fahre('Fehler nach der Anpassung der Prüfung');
}
