// Fortsetzen statt von vorne. Der Grund steht im Protokoll der Nacht vom 1. auf den 2. Dezember: Von 53 Läufen brachen
// 43 ab, weil ein Vorhaben oder ein Chat dazwischenkam. Jeder neue Anlauf begann wieder bei der jetzigen Fassung und
// spielte deren acht Pakete durch die ganze Architektur – zwanzig Minuten für eine Messung, die schon vorlag. Der
// Kandidat kam in dem knappen Leerlauf fast nie an die Reihe, und ohne ihn gibt es keinen Vergleich.
//
// Deshalb gehört ein angefangener Lauf zusammen: Er hat eine Laufkennung, und alle Messungen daraus behalten sie. Wird
// derselbe Lauf im nächsten Leerlauf fortgesetzt, gilt die Kennung weiter, und eine schon vollständig gemessene
// Fassung wird nicht noch einmal gespielt. Nur so bleibt die Paarung ehrlich (server/pruefstand/streuung.ts paart
// über die Kennung) und die knappe Leerlaufzeit geht an die Fassung, die noch fehlt.
import type { Ergebnis } from './lauf.ts';

// Eine Messung zählt als fertig, wenn sie vollständig ist: Ein Teillauf (nur die strittigen Stufen) ist für die
// Anzeige und für die Paarung brauchbar, ersetzt aber nicht den Durchgang durch die ganze Architektur.
// Zweitens muss sie den heutigen Stand der Leiter abdecken. Am 4. Dezember wurde eine Messung aus einem früheren
// Durchgang wiederverwendet, die noch vor der sechsten Stufe entstanden war: die jetzige Fassung stand mit «5 von 5»
// da, der Einzelgänger mit «6 von 6», und der Vergleich lautete «6 von 5 Aufgaben» – eine Zahl, die es nicht gibt,
// weil die beiden nicht dieselben Stufen gespielt hatten.
export function decktAb(r: Ergebnis, ids: string[]): boolean {
  if (!ids.length) return true;
  const hat = new Set((r.aufgaben || []).map((t) => t.id));
  return ids.every((id) => hat.has(id));
}

export function istFertig(rs: Ergebnis[] | undefined, lauf: string | undefined, ids: string[] = []): boolean {
  if (!lauf || !rs?.length) return false;
  return rs.some((r) => r.lauf === lauf && !r.teilweise && decktAb(r, ids));
}

// Die Fassungen, die in diesem Lauf schon durchgemessen sind. «ist» steht für die jetzige Fassung.
export function fertige(messungen: Map<string, Ergebnis[]>, lauf: string | undefined, ids: string[] = []): Set<string> {
  const out = new Set<string>();
  if (!lauf) return out;
  for (const [slug, rs] of messungen) if (istFertig(rs, lauf, ids)) out.add(slug);
  return out;
}

// Die Kennung, unter der ein Lauf fortgesetzt wird. Ein gemerkter Lauf bringt seine eigene mit; nur wenn keiner
// gemerkt ist oder der Rezeptstand sich geändert hat, beginnt ein neuer.
export function kennung(gemerkt: { lauf?: string; basis?: string } | null, basisJetzt: string, jetzt = new Date()): string {
  if (gemerkt?.lauf && gemerkt.basis === basisJetzt) return gemerkt.lauf;
  return jetzt.toISOString().replace(/[:.]/g, '-');
}

// Die Kennung für diesen Durchgang. Ein angefangener Lauf behält sie, damit seine halben Messungen weiter zählen.
// Ist unter ihr aber schon jede Fassung einmal vollständig gemessen, ist der Durchgang fertig: dann beginnt ein
// neuer mit neuer Kennung. Ohne diesen Wechsel würde jeder weitere Leerlauf denselben vollständigen Satz nur noch
// beurteilen und nie wieder messen – der Kandidat käme nie über einen Durchgang hinaus, und «nachmessen» bliebe
// eine Ankündigung.
export function kennungFuer(slugs: string[], messungen: Map<string, Ergebnis[]>, gemerkt: { lauf?: string; basis?: string } | null, basisJetzt: string, jetzt = new Date()): string {
  const k = kennung(gemerkt, basisJetzt, jetzt);
  if (!slugs.length) return k;
  const alt = fertige(messungen, k);
  return alt.size >= slugs.length ? kennung(null, basisJetzt, jetzt) : k;
}
