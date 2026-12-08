// Die gemeinsame Regel für «steht noch in der Reihe». Sie liegt in einer eigenen Datei, weil plan.ts an seiner
// Zeilengrenze steht und weil genau hier der Fehler aus Vorhaben Nr. 5 saß: nextItem übersprang ein im Nachtbetrieb
// liegen gelassenes Vorhaben, die Stopplinie fragte aber nur nach dem Status «offen» – und der Lauf lief darüber hinweg.
import type { Plan } from './plan.ts';
import { blockReason } from './plan.ts';

// Steht das Vorhaben noch in der Reihe, die der Lauf als Nächstes abarbeitet? «Durch» heißt: erledigt, verworfen,
// liegen gelassen (nachtPause), gesperrt durch eine fehlende Voraussetzung – oder gar nicht mehr vorhanden.
export function inReihe(p: Plan, id: string): boolean {
  const it = p.items.find((i) => i.id === id);
  if (!it || it.gruppe) return false;
  if (it.status !== 'offen' && it.status !== 'bearbeitung') return false;
  if (it.nachtPause) return false;
  return !blockReason(p, it);
}

// Warum ist das Vorhaben für die Stopplinie «durch»? Der Satz steht so im Verlauf, damit niemand rätseln muss.
export function durchGrund(p: Plan, id: string): string {
  const it = p.items.find((i) => i.id === id);
  const nr = 'Nr. ' + id.slice(2);
  if (!it) return nr + ' gibt es nicht mehr';
  if (it.nachtPause) return nr + ' wurde liegen gelassen';
  if (it.status === 'fertig' || it.status === 'umgesetzt') return nr + ' ist durch';
  if (it.status === 'verworfen') return nr + ' wurde verworfen';
  return nr + ' ist gesperrt (' + (blockReason(p, it) || 'nicht in der Reihe') + ')';
}
