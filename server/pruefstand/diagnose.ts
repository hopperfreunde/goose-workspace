// Die Deutung eines Fehlschlags. Bisher bekam der Hüter nur den rohen Beleg zu sehen («FEHLER rabatt(10000, …) = 10000,
// erwartet 9000») und musste daraus selbst schließen, ob der Planer, der Umsetzer oder der Prüfer gemeint war. Er riet
// deshalb wiederholt auf die Antwortform, obwohl der Fehler in der Sache lag. Hier wird aus dem Beleg ein Satz mit vier
// Teilen: welche Stufe gescheitert ist, zu welcher Fehlerklasse der Fall gehört, was die Ursache ist und an welcher
// Stelle ein Rezept ansetzen kann. Reine Textarbeit, kein Modellaufruf, damit die Deutung bei jeder Messung gleich ist.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';

export type Stufe = 'planer' | 'umsetzer' | 'pruefer' | 'zusammenfuehren' | 'werkzeug' | 'abbruch' | 'abnahme' | 'unbekannt';
export type Befund = { stufe: Stufe; klasse: string; symptom: string; ursache: string; hebel: string };

const NAME: Record<Stufe, string> = {
  planer: 'Planer', umsetzer: 'Umsetzer', pruefer: 'Prüfer', zusammenfuehren: 'Zusammenführen',
  werkzeug: 'Werkzeug', abbruch: 'Abbruch', abnahme: 'Abnahme', unbekannt: 'Unbekannt',
};

export const stufeName = (s: Stufe) => NAME[s] || 'Unbekannt';

const kurz = (s: string, n = 160) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

// Was ein Lauf an Fehlertexten hergibt. Nur diese Felder werden gelesen; ein Lauf mit Teilaufgaben liefert den
// ersten Fehlschlag, weil dort der Grund steht, an dem sich etwas ändern lässt.
export type Spur = { ok?: boolean; abgebrochen?: boolean; fehler?: string; beleg?: string; aufgaben?: { name?: string; ok?: boolean; fehler?: string; beleg?: string }[] };

const spur = (e: Spur): { text: string; beleg: string; teil?: string } => {
  const t = (e.aufgaben || []).find((a) => !a.ok && (a.fehler || a.beleg));
  return { text: String((e.fehler || t?.fehler || '') || ''), beleg: String((e.beleg || t?.beleg || '') || ''), teil: t?.name };
};

// Die Stufe, die den Fehlschlag zu verantworten hat. Die Reihenfolge zählt: der erste Treffer gewinnt, denn die
// Meldungen bauen aufeinander auf (erst der Planer, dann der Umsetzer, dann die Abnahme).
const STUFEN: { test: RegExp; stufe: Stufe; klasse: string; ursache: string; hebel: string }[] = [
  {
    test: /Abgebrochen/i, stufe: 'abbruch', klasse: 'abbruch',
    ursache: 'Der Lauf hat Platz gemacht, weil wieder Arbeit da war; es liegt kein Urteil über das Rezept vor.',
    hebel: 'keiner – die Messung wird beim nächsten Leerlauf wiederholt.',
  },
  {
    test: /Planer lieferte kein auswertbares|Plan nicht importierbar/i, stufe: 'planer', klasse: 'plan',
    ursache: 'Der Planer hat keinen verwertbaren Plan abgeliefert; die Aufgabe wurde nie in Pakete zerlegt.',
    hebel: 'Planer: kleinere Pakete zuschneiden, die Pflichtfelder vollständig ausfüllen und den Plan als Datei schreiben, nicht als Antworttext.',
  },
  {
    test: /liess sich nicht starten/i, stufe: 'werkzeug', klasse: 'werkzeug',
    ursache: 'Ein Arbeitsordner oder ein Werkzeug fehlt; das betrifft die Umgebung, nicht den Auftrag.',
    hebel: 'keiner am Rezept – der Sandkasten ist unvollständig.',
  },
  {
    test: /Umsetzer lieferte kein auswertbares/i, stufe: 'umsetzer', klasse: 'umsetzerantwort',
    ursache: 'Der Umsetzer hat sein Paket nicht mit einem verwertbaren Ergebnis abgeschlossen.',
    hebel: 'Umsetzer: Arbeit in kleinen Schritten, den Prüfbefehl des eigenen Pakets selbst laufen lassen und erst dann melden.',
  },
  {
    test: /blockiert/i, stufe: 'umsetzer', klasse: 'blockade',
    ursache: 'Der Umsetzer hielt sich für blockiert – meist fehlt im Auftrag eine Stelle, ein Name oder eine Vorgabe.',
    hebel: 'Planer: die betroffenen Dateien und Schnittstellen im Paket benennen; Umsetzer: vorhandene Dateien zuerst lesen, nichts erfinden.',
  },
  {
    test: /^Pruefer:|Pruefer: /i, stufe: 'pruefer', klasse: 'prueferurteil',
    ursache: 'Der Prüfer hat das Paket abgelehnt; die Umsetzung erfüllt die Abnahmekriterien nicht.',
    hebel: 'Umsetzer: die Kriterien des Pakets Punkt für Punkt abarbeiten; Prüfer: nur belegbare Verstöße nennen.',
  },
  {
    test: /Merge:/i, stufe: 'zusammenfuehren', klasse: 'merge',
    ursache: 'Das Zusammenführen der Arbeitsordner ist gescheitert, meist wegen derselben Datei in zwei Paketen.',
    hebel: 'Planer: Pakete so schneiden, dass keine zwei dieselbe Datei ändern.',
  },
];

// Innerhalb der Abnahme sagt erst der konkrete Fehlersatz, worum es geht. Diese Klassen sind der Kern des Lernens:
// eine Rezeptänderung soll auf die Fehlerklasse zielen, nicht auf den einen Testfall.
const ARTEN: { test: RegExp; klasse: string; ursache: string; hebel: string }[] = [
  {
    test: /Rundung|gerundet|Runden/i, klasse: 'rundung',
    ursache: 'Es wird zu früh oder an der falschen Stelle gerundet; die Abweichung entsteht aus aufaddierten Resten.',
    hebel: 'Umsetzer: Zwischenwerte ungerundet rechnen und erst das Endergebnis einmal runden; bei Geld in ganzen Cent bleiben.',
  },
  {
    test: /ueberlapp|überlapp/i, klasse: 'ueberlappung',
    ursache: 'Abschnitte überschneiden sich und werden doppelt gezählt.',
    hebel: 'Umsetzer: gleichartige Abschnitte vor dem Rechnen zusammenführen, erst danach summieren.',
  },
  {
    test: /ENOENT|Pfad|existiert nicht|nicht gefunden|fehlt:/i, klasse: 'pfad',
    ursache: 'Ein angegebener Pfad oder eine Datei existiert nicht; der Fehler kommt als rohe Ausnahme an.',
    hebel: 'Umsetzer: vor dem Zugriff prüfen, ob die Datei existiert, den fehlenden Pfad in der Meldung nennen und keine Datei erfinden.',
  },
  {
    test: /noch nicht umgesetzt|nicht umgesetzt|undefined is not|is not a function/i, klasse: 'unvollstaendig',
    ursache: 'Ein beschriebener Teil ist gar nicht oder nur als Hülle umgesetzt.',
    hebel: 'Umsetzer: alle im Auftrag genannten Funktionen umsetzen, auch die unscheinbaren; Hüllen nicht stehen lassen.',
  },
  {
    test: /Import|export|SyntaxError|Unexpected token/i, klasse: 'schnittstelle',
    ursache: 'Eine Datei exportiert nicht, was eine andere erwartet, oder der Code ist syntaktisch kaputt.',
    hebel: 'Umsetzer: nach jeder Änderung den eigenen Prüfbefehl laufen lassen; Namen und Ausfuhren an den Aufrufstellen abgleichen.',
  },
  // Zuletzt: ein Fehlschlag, dessen Einzelheit gar nicht im Beleg steht. Früher landete so etwas in «pruefung», und
  // der Hüter bekam den Rat, den Prüfbefehl vor der Fertigmeldung laufen zu lassen – jede Nacht derselbe Rat, weil
  // die Meldung jede Nacht dieselbe war. Besser ist die Wahrheit: hier ist nichts zu lernen, solange der Grund fehlt.
  {
    test: /ESKALATION|Stillstand|Budget an Umsetzerlaeufen|meldet STOPP/i, klasse: 'ohne-beleg',
    ursache: 'Der Lauf ist gescheitert, ohne dass die Einzelheit im Beleg ankam; über die Ursache ist damit nichts gesagt.',
    hebel: 'keiner am Rezept – erst muss der Grund aus dem Laufzustand im Beleg stehen, sonst rät der Hüter.',
  },
];

const ART = (beleg: string, text: string) => ARTEN.find((a) => a.test.test(beleg) || a.test.test(text));

// Der Befund zu einem Lauf. Was bestanden ist, braucht keine Deutung; ein Abbruch ist kein Urteil.
export function deute(e: Spur): Befund {
  const s = spur(e);
  if (e.ok === true) return { stufe: 'unbekannt', klasse: 'keiner', symptom: 'bestanden', ursache: 'kein Fehlschlag', hebel: 'keiner' };
  if (e.abgebrochen || /Abgebrochen/i.test(s.text)) {
    const r = STUFEN[0];
    return { stufe: r.stufe, klasse: r.klasse, symptom: kurz(s.text || 'Der Lauf wurde unterbrochen'), ursache: r.ursache, hebel: r.hebel };
  }
  const zusammen = s.text + ' ' + s.beleg;
  const stufe = STUFEN.find((r) => r.test.test(zusammen));
  const symptom = kurz(s.beleg || s.text || 'ohne Angabe', 160);
  if (stufe && stufe.stufe !== 'abnahme') {
    return { stufe: stufe.stufe, klasse: stufe.klasse, symptom, ursache: stufe.ursache, hebel: stufe.hebel };
  }
  // Alles, was bis hierher kommt, ist an der Abnahme gescheitert oder hat keinen erkennbaren Urheber.
  const art = ART(s.beleg, s.text) || {
    klasse: s.beleg || s.text ? 'pruefung' : 'unbekannt',
    ursache: 'Die Umsetzung erfüllt die Abnahme nicht; der Fehlersatz nennt die Stelle.',
    hebel: 'Umsetzer: den Prüfbefehl des eigenen Pakets vor der Fertigmeldung selbst ausführen und genau dessen Fehler beheben.',
  };
  return { stufe: s.beleg || s.text ? 'abnahme' : 'unbekannt', klasse: art.klasse, symptom, ursache: art.ursache, hebel: art.hebel };
}

// Ein Satz für die Anzeige und für den Hüter. Das Muster ist immer gleich, damit zwei Befunde vergleichbar bleiben.
export function zeile(b: Befund): string {
  return '[' + stufeName(b.stufe) + (b.klasse && b.klasse !== 'keiner' ? ' · ' + b.klasse : '') + '] ' + b.symptom
    + ' — ' + b.ursache + ' Hebel: ' + b.hebel;
}

// Für den Hüter: je Fehlerklasse ein Befund, nicht jeder Durchgang einzeln. Sonst füllt dieselbe Ursache den ganzen
// Vorspann, und die zweite Ursache fällt unter den Tisch.
export function hinweisFuerHueter(ergebnisse: Spur[], hoechstens = 5): string {
  const out: string[] = []; const gesehen = new Set<string>();
  for (const e of ergebnisse) {
    const b = deute(e);
    if (b.stufe === 'abbruch' || b.stufe === 'unbekannt' || b.klasse === 'keiner') continue;
    // Ein Beleg ohne Einzelheit ist kein Rat an den Hüter, sondern eine Lücke in der Messung.
    if (b.klasse === 'ohne-beleg') continue;
    const k = b.stufe + '|' + b.klasse;
    if (gesehen.has(k)) continue;
    gesehen.add(k); out.push('- ' + zeile(b));
    if (out.length >= hoechstens) break;
  }
  return out.join('\n');
}

const datei = () => path.join(daten(), 'diagnosen.jsonl');

// Die letzten Befunde festhalten. Das ist kein Protokoll für den Lauf, sondern für den Menschen: er sieht, welche
// Fehlerklasse gerade überwiegt, ohne die Belege selbst lesen zu müssen.
export function merke(rs: Spur[], at = new Date().toISOString()): void {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true });
    const zeilen = rs.filter((e) => e.ok !== true && !e.abgebrochen).map((e) => JSON.stringify({ at, ...deute(e) })).join('\n');
    if (zeilen) fs.appendFileSync(datei(), zeilen + '\n', 'utf8');
  } catch { /* ohne Protokoll bleibt die Deutung im Lauf */ }
}

export function letzte(hoechstens = 6): (Befund & { at: string })[] {
  let roh = ''; try { roh = fs.readFileSync(datei(), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).reverse()
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean) as (Befund & { at: string })[];
}
