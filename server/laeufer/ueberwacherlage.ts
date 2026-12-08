// Die Lage eines stockenden Vorhabens: was im Auftrag steht und was danach darauf aufbaut. Getrennt von der
// Entscheidung selbst (ueberwacher.ts), weil das Lesen von Beschreibung und Plan eigenes Handwerk ist und weil der
// Überwacher ohne diese Lage nicht beurteilen kann, ob das Vorhaben überhaupt erfüllbar ist.
import fs from 'node:fs';
import path from 'node:path';
import * as plan from '../plan.ts';

const AUSZUG = 4000;

// Beschreibung und Abnahmekriterien des Vorhabens. Der Abschnitt «Abnahmekriterien» wird immer mitgenommen: dort steht,
// woran der Lauf scheitert, und oft genug ist der Fehler genau dort zu finden (widersprüchlich, unprüfbar, oder etwas
// verlangt, das die Grenzen ausdrücklich ausschließen).
export function beschreibung(folder: string, itemId: string): string {
  try {
    const t = fs.readFileSync(path.join(folder, 'plan', 'vorhaben', itemId + '.md'), 'utf8').replace(/\r/g, '');
    const i = t.search(/^##\s*Abnahmekriterien/m);
    if (i < 0) return t.slice(0, AUSZUG).trim();
    const kopf = t.slice(0, i).trim();
    const halb = Math.floor(AUSZUG / 2);
    return (kopf.length > halb ? kopf.slice(0, halb) + '\n…' : kopf) + '\n\n' + t.slice(i, i + halb).trim();
  } catch { return ''; }
}

// Was nach diesem Vorhaben kommt und darauf aufbaut: die unmittelbaren und mittelbaren Abhängigkeiten (Feld «abhaengig»)
// und die späteren Teile desselben Verbunds. Erledigte zählen nicht mehr, sie bauen auf nichts mehr auf.
export type Nachfolger = { id: string; titel: string; status: string; abhaengig: string[] };
export function nachfolger(folder: string, itemId: string): Nachfolger[] {
  let p: plan.Plan;
  try { p = plan.loadPlan(folder); } catch { return []; }
  const offen = p.items.filter((x) => !x.gruppe && x.status !== 'fertig' && x.status !== 'umgesetzt' && x.status !== 'verworfen');
  const it = p.items.find((x) => x.id === itemId);
  const treffer = new Set<string>();
  const schlange = [itemId];
  while (schlange.length) {
    const jetzt = schlange.pop()!;
    for (const x of offen) {
      if (x.id === itemId || treffer.has(x.id)) continue;
      if ((x.abhaengig || []).includes(jetzt)) { treffer.add(x.id); schlange.push(x.id); }
    }
  }
  if (it && it.eltern) for (const x of offen) if (x.id !== itemId && x.eltern === it.eltern && x.teil && it.teil && x.teil > it.teil) treffer.add(x.id);
  return [...treffer].map((id) => { const x = p.items.find((i) => i.id === id)!; return { id, titel: x.titel, status: x.status, abhaengig: x.abhaengig || [] }; });
}

// Die Nachfolger als Text für den Modellaufruf. Ohne sie könnte das Modell nicht sagen, ob ein Ausfall Folgen hat.
export function text(n: Nachfolger[]): string {
  if (!n.length) return '(keine: dieses Vorhaben ist das letzte seiner Reihe)';
  return n.map((x) => '- Nr. ' + x.id.slice(2) + ' «' + x.titel + '» (' + x.status + ', hängt an ' + (x.abhaengig.length ? x.abhaengig.map((a) => 'Nr. ' + a.slice(2)).join(', ') : 'nichts') + ')').join('\n');
}

// Die Nummern der Nachfolger, die auf einer kaputten Grundlage stehen würden. Nur diese dürfen gesperrt werden, damit ein
// Modell keine fremden Vorhaben stilllegt (etwa eine Nummer, die es im Auszug gar nicht gesehen hat).
export function bekannte(n: Nachfolger[]): string[] { return n.map((x) => x.id); }
