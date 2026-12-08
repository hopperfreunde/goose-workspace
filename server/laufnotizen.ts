// Laufnotizen eines Vorhabens: Hinweise von Chris, Antworten auf Rückfragen und Rückmeldungen des Prüfers während eines Laufs.
// Sie stehen am Vorhaben (plan/vorhaben.json, Feld laufnotizen), damit die Detailansicht sie zeigt, und speisen den Block
// «Nachbesserungsauftrag», mit dem die Auftragsdatei bei jedem Durchgang frisch erzeugt wird (nie fortgeschrieben).
// Konzept: plan/konzepte/pruefbericht-slices-agentic.md, B3; Fahrplan S2.

export type NotizArt = 'start' | 'chris' | 'antwort' | 'pruefer' | 'ueberwacher';
export type Laufnotiz = { art: NotizArt; text: string; at: string };

const ARTEN: NotizArt[] = ['start', 'chris', 'antwort', 'pruefer', 'ueberwacher'];
const MAX = 40;

export function clean(raw: unknown): Laufnotiz[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((n: any) => n && ARTEN.includes(n.art) && typeof n.text === 'string')
    .map((n: any) => ({ art: n.art as NotizArt, text: String(n.text).slice(0, 4000), at: String(n.at || '') }))
    .slice(-MAX);
}

// Fügt eine Notiz an. Gleiche Notiz direkt hintereinander (Doppelklick, Wiederholung) wird nicht doppelt gespeichert.
export function add(it: { laufnotizen?: Laufnotiz[] }, art: NotizArt, text: string): void {
  const t = String(text || '').trim(); if (!t) return;
  const l = clean(it.laufnotizen);
  const last = l[l.length - 1];
  if (last && last.art === art && last.text === t.slice(0, 4000)) return;
  l.push({ art, text: t.slice(0, 4000), at: new Date().toISOString() });
  it.laufnotizen = l.slice(-MAX);
}

// Notizen seit dem letzten Laufbeginn (Notiz der Art start). Ältere Läufe zählen für den aktuellen Auftrag nicht.
export function aktuell(it: { laufnotizen?: Laufnotiz[] }): Laufnotiz[] {
  const l = clean(it.laufnotizen);
  let ab = 0; l.forEach((n, i) => { if (n.art === 'start') ab = i + 1; });
  return l.slice(ab);
}

// Block für die Auftragsdatei. Vom Prüfer zählt nur die jüngste Rückmeldung: sie ersetzt frühere, statt sie zu stapeln.
export function block(it: { laufnotizen?: Laufnotiz[] }): string {
  const l = aktuell(it);
  const pr = [...l].reverse().find((n) => n.art === 'pruefer');
  // Vom Überwacher zählt ebenfalls nur die jüngste Anweisung: sie gilt für den nächsten Versuch und ersetzt die vorige.
  const uw = [...l].reverse().find((n) => n.art === 'ueberwacher');
  const chris = [...new Set(l.filter((n) => n.art === 'chris').map((n) => n.text))];
  const antw = [...new Set(l.filter((n) => n.art === 'antwort').map((n) => n.text))];
  if (!pr && !uw && !chris.length && !antw.length) return '';
  const teile = ['## Nachbesserungsauftrag'];
  if (pr) teile.push('Rückmeldung des Prüfers zum letzten Durchgang. Bessere genau diese Punkte nach, ändere nichts darüber hinaus:\n' + pr.text);
  if (uw) teile.push('Der Überwacher hat den stehen gebliebenen Lauf von außen angesehen. Seine Anweisung gilt für diesen Versuch; wiederhole nicht denselben Weg:\n' + uw.text);
  if (chris.length) teile.push('Hinweise von Chris zu diesem Lauf:\n' + chris.map((t) => '- ' + t.replace(/\n+/g, ' ')).join('\n'));
  if (antw.length) teile.push('Antworten von Chris auf Rückfragen:\n' + antw.join('\n\n'));
  return teile.join('\n\n');
}
