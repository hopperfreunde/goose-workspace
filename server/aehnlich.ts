// Ähnlichkeitsprüfung für Vorhaben: findet Einträge, die einem neuen Vorschlag inhaltlich nahekommen.
// Reine Rechnung über Wörter, kein Modell: billig, wiederholbar und ohne Wartezeit. Der Einschätzer bekommt
// das Ergebnis als Hinweis, damit er nicht doppelt vorschlägt, und die Oberfläche zeigt es am Vorschlag an.
// Geprüft wird gegen jede Liste außer den abgeschlossenen (fertig, verworfen).
import type { Item } from './plan.ts';

// Häufige Wörter tragen keine Bedeutung und würden jede Ähnlichkeit verwischen
const STOPP = new Set((
  'und oder aber der die das den dem des ein eine einen einem eines einer ist sind war waren wird werden wurde wurden ' +
  'wenn dann dass nicht auch noch sich mit von für auf aus bei nach über unter vor zum zur als es er sie man soll sollen ' +
  'kann können muss müssen wieder mehr schon nur wie was wer wo durch gegen ohne um zu hat haben hatte beim vom ins im in am an ' +
  'diese dieser dieses jede jeder jedes alle allem allen etwa dann dabei dafür damit dazu jedoch sowie sowohl'
).split(' '));

// Wörter klein schreiben, Umlaute auflösen, alles Trennende zu Leerzeichen, kurze Wörter und Füllwörter weg.
// Lange Wörter werden auf fünf Zeichen gestutzt, damit «Eingabefeld» und «Eingabefelder» zusammenfallen.
export function woerter(s: string): string[] {
  const roh = String(s ?? '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const out: string[] = [];
  for (let w of roh.split(' ')) {
    if (w.length < 3 || STOPP.has(w)) continue;
    if (w.length > 5) w = w.slice(0, 5);
    out.push(w);
  }
  return out;
}

export type Treffer = { id: string; nr: string; titel: string; status: string; wert: number };

// Nur diese Listen werden geprüft: alles, was noch nicht abgeschlossen ist
export const offenFuerPruefung = (i: Item) => !i.gruppe && i.status !== 'fertig' && i.status !== 'verworfen';

// Ähnlichkeit zweier Texte als Jaccard-Wert über die Wortmengen (0 bis 1)
export function wert(a: string, b: string): number {
  const x = new Set(woerter(a)); const y = new Set(woerter(b));
  if (x.size < 2 || y.size < 2) return 0;
  let gemeinsam = 0; for (const w of x) if (y.has(w)) gemeinsam++;
  return gemeinsam / (x.size + y.size - gemeinsam);
}

// Die nächsten vorhandenen Vorhaben zu einem Text. Schwelle bewusst niedrig: lieber ein Hinweis zu viel
// als eine Doppelung, die niemand sieht.
export function finde(text: string, items: Item[], hoechstens = 3, schwelle = 0.24): Treffer[] {
  const a = woerter(text);
  if (a.length < 2) return [];
  const out: Treffer[] = [];
  for (const it of items.filter(offenFuerPruefung)) {
    const v = wert(text, it.titel + ' ' + (it.bereich || '') + ' ' + (it.tags || []).join(' '));
    if (v >= schwelle) out.push({ id: it.id, nr: it.id.slice(2), titel: it.titel, status: it.status, wert: Math.round(v * 100) / 100 });
  }
  return out.sort((x, y) => y.wert - x.wert).slice(0, hoechstens);
}

// Doppelungen in der vorhandenen Liste: Paare, die sich stark ähneln. Für den Bericht an den Nutzer.
export function paare(items: Item[], schwelle = 0.5): { a: Treffer; b: Treffer; wert: number }[] {
  const xs = items.filter(offenFuerPruefung);
  const out: { a: Treffer; b: Treffer; wert: number }[] = [];
  const zeile = (i: Item): Treffer => ({ id: i.id, nr: i.id.slice(2), titel: i.titel, status: i.status, wert: 0 });
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const v = wert(xs[i].titel + ' ' + (xs[i].bereich || ''), xs[j].titel + ' ' + (xs[j].bereich || ''));
      if (v >= schwelle) out.push({ a: zeile(xs[i]), b: zeile(xs[j]), wert: Math.round(v * 100) / 100 });
    }
  }
  return out.sort((x, y) => y.wert - x.wert);
}
