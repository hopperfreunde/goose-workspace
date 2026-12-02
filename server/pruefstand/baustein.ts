// Bausteinwechsel: eine Änderung an genau einer Stelle statt am ganzen Rezept.
//
// Bisher musste der Hüter die vollständige Anweisung neu schreiben. Das ist ein großer, ungenauer Schnitt: Beim
// Umschreiben geht leicht eine Regel verloren, die mit dem Fehlschlag nichts zu tun hatte, und die Werkstattprüfung
// lehnt den ganzen Entwurf ab – der eigentliche Gedanke war vielleicht gut. Gemessen an den Fassungen 1 bis 6 des
// Umsetzers hat genau das passiert: Die Anweisung wurde bei jeder Runde länger und verlor dabei den VERBOTEN-Block.
//
// Deshalb darf der Hüter jetzt stattdessen eine Stelle benennen: alten Wortlaut exakt zitieren, neuen daneben legen.
// Alles andere bleibt Zeichen für Zeichen stehen, samt Platzhaltern und Schutzregeln. Die Prüfung danach ist dieselbe
// wie beim ganzen Text (server/werkstatt.ts, pruefenText); hier wird nur verhindert, dass eine Ersetzung mehrdeutig
// ist oder den Text sprengt. Reine Textarbeit ohne Zustand.
export type Ersetzung = { alt: string; neu: string };
export type Stelle = { alt: string; neu: string };
export type Ergebnis = { ok: true; text: string; stellen: string[] } | { ok: false; grund: string };

// Grenzen: eine Stelle ist ein Satz bis ein Absatz, kein halbes Rezept. Der neue Wortlaut darf höchstens doppelt so
// lang sein wie der alte – wer das Dreifache braucht, beschreibt eine neue Aufgabe und nicht eine Korrektur.
export const GRENZE = { stellen: 4, min: 12, maxAlt: 900, maxNeu: 1400, faktor: 2 };

const zahl = (alt: string, teil: string) => alt.split(teil).length - 1;

// Eine Stelle im Anweisungstext ersetzen. Gesucht wird der exakte Wortlaut; kommt er mehrfach vor, wird die
// Ersetzung abgelehnt, weil nicht feststeht, welche Stelle gemeint ist – raten wäre schlimmer als fragen.
export function ersetze(anweisung: string, ersetzungen: Ersetzung[], g = GRENZE): Ergebnis {
  if (!Array.isArray(ersetzungen) || !ersetzungen.length) return { ok: false, grund: 'keine Stelle genannt' };
  if (ersetzungen.length > g.stellen) return { ok: false, grund: 'höchstens ' + g.stellen + ' Stellen je Variante' };
  let text = String(anweisung || '').replace(/\r\n/g, '\n');
  const stellen: string[] = [];
  for (const e of ersetzungen) {
    const alt = String(e?.alt ?? '').replace(/\r\n/g, '\n').trim();
    const neu = String(e?.neu ?? '').replace(/\r\n/g, '\n').trim();
    if (alt.length < g.min) return { ok: false, grund: 'die zitierte Stelle ist zu kurz (mindestens ' + g.min + ' Zeichen)' };
    if (alt.length > g.maxAlt) return { ok: false, grund: 'die zitierte Stelle ist zu lang (höchstens ' + g.maxAlt + ' Zeichen)' };
    if (neu.length > g.maxNeu || neu.length > alt.length * g.faktor) {
      return { ok: false, grund: 'der neue Wortlaut ist zu lang für diese Stelle (höchstens das Doppelte)' };
    }
    if (neu === alt) return { ok: false, grund: 'der neue Wortlaut ist gleich dem alten' };
    const wieoft = zahl(text, alt);
    if (wieoft === 0) return { ok: false, grund: 'die zitierte Stelle kommt im Rezept nicht vor: ' + kurz(alt) };
    if (wieoft > 1) return { ok: false, grund: 'die zitierte Stelle kommt ' + wieoft + '× vor und ist damit mehrdeutig: ' + kurz(alt) };
    text = text.replace(alt, neu);
    stellen.push(kurz(alt));
  }
  return { ok: true, text, stellen };
}

// Kurzform für Anzeige und Beleg: die erste Zeile, damit ein Entwurf in einer Zeile lesbar bleibt.
export function kurz(t: string, n = 70): string {
  const z = String(t || '').replace(/\s+/g, ' ').trim();
  return z.length > n ? z.slice(0, n - 1) + '…' : z;
}
