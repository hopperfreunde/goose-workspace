// Die Rückprobe gegen einen Glückstreffer. Ein Prüfstandssieg ist ein Verdacht: bei einer Streuung, in der dieselbe
// Fassung zwischen 33 und 346 Punkten schwankt, kann eine Übernahme auch ein guter Zufall sein. Darum tritt jede
// übernommene Fassung im nächsten Leerlauf noch einmal an, diesmal gegen ihren eigenen Vorgänger. Fällt sie dort
// durch, wird sie zurückgenommen – aus fünf Siegen in einer Nacht werden dann höchstens fünf bestätigte Siege.
// Hier steht immer nur die letzte Übernahme, denn eine Rückprobe nach der anderen genügt.
import fs from 'node:fs';
import path from 'node:path';
import * as werkstatt from '../werkstatt.ts';
import { daten } from './pfade.ts';
import type { Variante } from './lauf.ts';

export type Offen = { at: string; key: string; name: string; von?: number; nach: number };

const datei = () => path.join(daten(), 'rueckprobe.json');

export function merke(o: Offen): void {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true });
    fs.writeFileSync(datei(), JSON.stringify(o, null, 2) + '\n', 'utf8');
  } catch { /* ohne Notiz bleibt die Probe aus, der Lauf geht weiter */ }
}

export function lies(): Offen | null {
  try {
    const j = JSON.parse(fs.readFileSync(datei(), 'utf8'));
    if (!j || typeof j.key !== 'string' || !Number.isFinite(Number(j.nach))) return null;
    return { at: String(j.at || ''), key: j.key, name: String(j.name || ''), von: Number.isFinite(Number(j.von)) ? Number(j.von) : undefined, nach: Number(j.nach) };
  } catch { return null; }
}

export function loesche(): void {
  try { fs.rmSync(datei(), { force: true }); } catch { /* nichts zu löschen */ }
}

// Die Variante, mit der der Vorgänger antritt – oder null, wenn die Probe nicht mehr zum Stand passt. Das ist der
// Fall, wenn der Schlüssel inzwischen weitergeschrieben wurde: dann ist die Übernahme nicht mehr die jüngste, und
// eine Probe gegen einen überholten Vorgänger wäre nur eine weitere Messung ohne Aussage.
export function variant(o: Offen): Variante | null {
  if (o.von == null) return null;
  const jetzt = werkstatt.lies(o.key);
  const letzte = werkstatt.listeFassungen(o.key).slice(-1)[0];
  const nachText = werkstatt.fassungstext(o.key, o.nach);
  const vorherText = werkstatt.fassungstext(o.key, o.von);
  if (!vorherText || !nachText || jetzt !== nachText || letzte?.n !== o.nach) return null;
  return {
    slug: 'rueck', name: 'Vorherige Fassung (' + o.name + ')', herkunft: 'rueckprobe', key: o.key,
    dateien: { [o.key + '.yaml']: vorherText },
  };
}

// Die Übernahme zurücknehmen: der Vorgänger wird wieder die jüngste Fassung, aber als neue Fassung, damit der
// Verlauf lückenlos bleibt.
export function zuruecknehmen(o: Offen, grund: string): { nach?: number } | null {
  if (o.von == null) return null;
  return werkstatt.zurueck(o.key, o.von, 'Rückprobe: «' + o.name + '» hält sich nicht gegen ihren Vorgänger: ' + grund);
}
