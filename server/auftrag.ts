// Gemeinsamer Baustein für die Auftragsdatei (plan/lauf/<id>.md, beim Direktlauf plan/lauf/<id>-direkt.md) aller Laufarten:
// Orchestrator im Chat, Ablauf als Code und Direktlauf. Beschreibung, Slice Kontext, Einschätzung, Schutzhinweis und
// Gedächtniszeile kommen so überall gleich an. Die Datei wird bei jedem Durchgang frisch geschrieben, nie fortgeschrieben:
// Hinweise von Chris und die jüngste Rückmeldung des Prüfers stehen als Laufnotizen am Vorhaben und als Block «Nachbesserungsauftrag».
// Konzept: plan/konzepte/vertical-slices.md (Abschnitt 2 und 4), plan/konzepte/pruefbericht-slices-agentic.md (B3), Fahrplan S2.
import fs from 'node:fs';
import path from 'node:path';
import type { Item, Plan } from './plan.ts';
import * as plan from './plan.ts';
import { kinder } from './slices.ts';
import { auftragsZeile } from './gedaechtnis.ts';
import * as laufnotizen from './laufnotizen.ts';
import * as pruefweg from './pruefweg.ts';
import type { NotizArt } from './laufnotizen.ts';

export type Modus = 'orchestrator' | 'ablauf' | 'direkt';
export type DirektInfo = { arbeitsordner: string; schutz: string };

const schichtName = (k: 'daten' | 'logik' | 'ui') => (k === 'daten' ? 'Daten' : k === 'logik' ? 'Server/Logik' : 'Oberfläche');

// Was der Agent über die Lage im Feature wissen muss: Position, Happy Path, Schichten, bewusste Lücken, Tor.
export function sliceBlock(it: Item, pl: Plan): string {
  if (!it.eltern) return '';
  const g = pl.items.find((x) => x.id === it.eltern);
  if (!g || !g.gruppe) return '';
  const teile = kinder(pl, g);
  const pos = teile.findIndex((k) => k.id === it.id) + 1;
  const zeilen: string[] = [`Das ist Slice ${pos} von ${teile.length} des Features «${g.titel}».`];
  // Das Leitziel sagt, wohin der ganze Verbund will; daran wird der Zuschnitt gemessen, nicht an der einzelnen Scheibe.
  if (g.leitziel) zeilen.push(`Leitziel des Verbunds, also das gemeinsame Ziel aller Scheiben: ${g.leitziel}`);
  else if (g.kurz) zeilen.push(`Der Verbund im Ganzen: ${g.kurz}`);
  const sc = it.slice;
  if (sc?.happy) zeilen.push(`Happy Path, also das, was am Ende klickbar funktionieren muss: ${sc.happy}`);
  const an = sc ? (['daten', 'logik', 'ui'] as const).filter((k) => sc.schichten[k]).map(schichtName) : [];
  if (an.length) zeilen.push(`Diese Scheibe berührt: ${an.join(', ')}. Sie muss vom Klick in der Oberfläche bis zur gespeicherten Wirkung reichen; eine Scheibe nur in einer Schicht ist nicht fertig.`);
  if (sc?.nogos?.length) zeilen.push(`Bewusst nicht Teil dieser Scheibe (nicht mitbauen, auch nicht «nebenbei»): ${sc.nogos.join('; ')}.`);
  // Die ganze Leiter in Reihenfolge: der Umsetzer soll die späteren Ziele kennen (damit seine Schnitte dazu passen),
  // aber nur seine eigene Scheibe bauen. Ohne diesen Blick entstehen halbe Vorlagen für Scheiben, die es noch nicht gibt.
  if (teile.length > 1) {
    const leiter = teile.map((k) => `${k.teil ?? '?'}. ${k.titel}${k.slice?.happy ? ' — ' + k.slice.happy : ''}`);
    zeilen.push(`Alle Scheiben dieses Verbunds in Reihenfolge:\n${leiter.join('\n')}`);
    const spaeter = teile.slice(pos).filter((k) => k.status === 'offen').map((k) => `Nr. ${k.id.slice(2)} ${k.titel}`);
    if (spaeter.length) zeilen.push(`Spätere Scheiben folgen erst nach dem Tor: ${spaeter.join(', ')}. Nimm nichts davon vorweg und bereite nichts davon vor.`);
    zeilen.push(`Du baust ausschließlich Slice ${pos}, vom Klick bis zum sichtbaren Ergebnis.`);
  }
  return zeilen.join('\n');
}

// Der Auftragstext. orchestrator hängt die Abschlussregel mit SIGNAL an, ablauf lässt sie weg (dort führt der Code die
// Schrittfolge), direkt enthält die Beschreibung selbst, weil der Arbeitsordner des Direktlaufs plan/ nicht enthält.
export function text(it: Item, pl: Plan, modus: Modus, doc = '', d?: DirektInfo): string {
  const nr = it.id.slice(2); const e = it.schaetzung || {}; const k = e.kosten || {};
  const steps = (e.schritte || []).map((s: any, i: number) => `${i + 1}. ${s.titel} (${s.rolle})`).join('\n') || 'keine';
  const zu = it.zu ? pl.items.find((x) => x.id === it.zu) : null;
  const direkt = modus === 'direkt';
  return [
    direkt ? `# Nr. ${nr} · ${it.titel}` : '',
    `Auftrag aus der Vorhabenliste: Nr. ${nr} «${it.titel}» (Kennung ${it.id}, ${it.art === 'fehler' ? 'Fehler' : 'Feature'}).`,
    direkt ? 'Die vollständige Beschreibung mit den Abnahmekriterien steht unten im Abschnitt «Beschreibung». Lies sie zuerst.' : `Die vollständige Beschreibung mit den Abnahmekriterien steht in plan/vorhaben/${it.id}.md. Lies sie zuerst.`,
    zu ? `Das ist eine Nachbesserung zu Nr. ${zu.id.slice(2)} «${zu.titel}»${direkt ? '' : `, dessen Beschreibung in plan/vorhaben/${zu.id}.md steht`}. Behebe nur, was die Nachbesserung beschreibt.` : '',
    sliceBlock(it, pl),
    `Einschätzung des Planers, als Ausgangspunkt und nicht als Vorschrift (du liest den Code genauer):\n${steps}\nGeschätzt ${k.tokensMin ?? '?'} bis ${k.tokensMax ?? '?'} Tokens, Problemrisiko ${Math.round((Number(e.problemrisiko) || 0) * 100)} Prozent.`,
    direkt
      ? 'Plane selbst kurz und setze um. Die Abnahmekriterien sind verbindlich: nach deinem Durchgang prüft die Anwendung jedes einzeln gegen deine Änderungen.'
      : 'Arbeite nach deinem Ablauf: Arbeitspakete planen, umsetzen lassen, prüfen lassen. Die Abnahmekriterien sind verbindlich: übernimm sie in die Abnahme der Pakete, der Prüfer bestätigt jedes einzeln.',
    modus === 'orchestrator' ? `Bearbeite nur dieses Vorhaben. Beende deine letzte Antwort mit genau einer Zeile SIGNAL=ERFOLG, wenn alle Pakete erledigt und alle Abnahmekriterien bestätigt sind. Sonst schreibe kurz, was fehlt oder welche Entscheidung du von mir brauchst, und ende mit SIGNAL=BLOCKIERT.` : '',
    d ? `Arbeitsordner: ${d.arbeitsordner}` : '',
    d ? d.schutz : '',
    direkt ? '## Beschreibung\n' + (doc.slice(0, 12000) || '(leer)') : '',
  ].filter(Boolean).join('\n\n');
}

export const dateiVon = (folder: string, id: string, modus: Modus) => path.join(folder, 'plan', 'lauf', id + (modus === 'direkt' ? '-direkt' : '') + '.md');

// Schreibt die Auftragsdatei. Die Gedächtniszeile verweist nur auf plan/gedaechtnis.md, sie enthält keine Inhalte.
export function schreibe(folder: string, id: string, inhalt: string, modus: Modus = 'ablauf'): string {
  const f = dateiVon(folder, id, modus);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, inhalt + '\n\n' + auftragsZeile(folder) + '\n', 'utf8');
  return f;
}

// Auftrag samt Nachbesserungsauftrag aus dem aktuellen Stand der Vorhabenliste neu erzeugen. start beginnt einen neuen Lauf
// (ältere Laufnotizen zählen dann nicht mehr), notiz hält einen Hinweis oder eine Rückmeldung am Vorhaben fest.
// pl: bereits geladene Liste des Aufrufers, damit ein späteres Speichern seines Stands die Notizen nicht überschreibt.
export function erneuern(folder: string, id: string, modus: Modus, o: { start?: boolean; notiz?: { art: NotizArt; text: string }; direkt?: DirektInfo; pl?: Plan } = {}): string | null {
  const pl = o.pl || plan.loadPlan(folder); const it = pl.items.find((x) => x.id === id); if (!it) return null;
  if (o.start) laufnotizen.add(it, 'start', 'Lauf gestartet');
  if (o.notiz) laufnotizen.add(it, o.notiz.art, o.notiz.text);
  if (o.start || o.notiz) plan.savePlan(folder, pl);
  let inhalt = text(it, pl, modus, modus === 'direkt' ? plan.readDoc(folder, id) : '', o.direkt);
  const fest = pruefweg.sammeln(folder, id).befehle;
  if (fest.size) inhalt += '\n\n## Feste Abnahmebefehle\nDiese Befehle führt die Anwendung nach deinem Durchgang im Arbeitsordner aus (je höchstens 90 Sekunden), allein der Ausgangscode entscheidet:\n' + [...fest].map(([k, b]) => k + ': ' + b).join('\n');
  const nb = laufnotizen.block(it); if (nb) inhalt += '\n\n' + nb;
  return schreibe(folder, id, inhalt, modus);
}
