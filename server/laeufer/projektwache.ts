// Die Projektwache vor einem Lauf. Beim Anlegen eines Vorhabens weist schon server/routen/vorhaben.ts darauf hin, wenn die
// Beschreibung ein anderes Projekt nennt; hier steht es noch einmal im Auftrag selbst, weil der Hinweis über der
// Einschätzung leicht überlesen wird – so ist er bei Nr. 5 verloren gegangen.
//
// Wichtig: Sie sperrt den Lauf nicht. «Die Stopplinie lässt sich im Projekt Tamagotchi nicht setzen» beschreibt einen
// Fehler der Weboberfläche, und die liegt im Projekt Goose Workspace: Ein Wortfilter, der hier abweist, hätte die
// richtige Arbeit verhindert. Er verlangt deshalb nur eine Prüfung – vorhandene Stelle ja oder nein – und bei «nein»
// eine Rückfrage statt einer erfundenen Datei.
import fs from 'node:fs';
import * as plan from '../plan.ts';
import * as einschaetzerwache from '../einschaetzerwache.ts';
import { post } from './verlauf.ts';
import type { Haupt } from '../main.ts';

const BLOCK = '## Hinweis des Programms zum Projekt\n';

// Hängt den Hinweis an die Auftragsdatei an und meldet ihn im Verlauf. Gibt den Pfad unverändert zurück, damit der
// Aufrufer die Datei wie gewohnt lesen kann.
export function haengen(haupt: Haupt, p: { id: string; name: string }, id: string, datei: string | null): string | null {
  if (!datei || !fs.existsSync(datei)) return datei;
  const text = fs.readFileSync(datei, 'utf8');
  if (text.includes(BLOCK)) return datei;
  const pr = haupt.db.project(p.id); if (!pr) return datei;
  const fremd = einschaetzerwache.anderesProjekt(plan.readDoc(pr.folder, id), p.name, haupt.db.projects());
  if (!fremd) return datei;
  const hinweis = 'Die Beschreibung nennt das Projekt «' + fremd + '», gearbeitet wird aber in «' + p.name + '». '
    + 'Prüfe zuerst, ob die beschriebene Stelle in diesem Programm überhaupt vorkommt. Wenn nicht, brich mit einer Rückfrage ab: '
    + 'Erfinde weder Dateien noch Namen, und lege nichts an, was es hier nicht gibt. Ist es nur die Bezeichnung des Projekts in der '
    + 'Beschreibung, etwa weil eine Funktion der Oberfläche gemeint ist, arbeite normal weiter und schreibe es in den Abschluss.';
  fs.writeFileSync(datei, text.replace(/\s+$/, '') + '\n\n' + BLOCK + hinweis + '\n');
  post(p.id, '⚠ Die Beschreibung nennt das Projekt «' + fremd + '». Gearbeitet wird in «' + p.name + '»; der Agent prüft die Stelle zuerst und fragt nach, statt sie zu erfinden.');
  return datei;
}
