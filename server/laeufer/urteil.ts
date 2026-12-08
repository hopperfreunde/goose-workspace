// Die drei Urteile über ein Vorhaben: PASS, FAIL, UNGEPRUEFT.
// Bisher gab es nur zwei. Was nicht geprüft werden konnte, galt als PASS, sobald der Text plausibel aussah; genau
// daran sind mehrere Vorhaben gescheitert, deren Funktion es hinterher nicht gab. UNGEPRUEFT ist kein Fehlschlag und
// blockiert nichts: das Vorhaben geht durch, ist aber als «nicht bewiesen» gekennzeichnet, damit niemand es für
// geprüft hält. PASS bedeutet ab jetzt: jedes Abnahmekriterium wurde von der Maschine belegt.
// Reine Rechnung ohne Datei- oder Modellzugriff, damit Server und Tests dieselbe Regel benutzen.
export type Urteil = 'PASS' | 'FAIL' | 'UNGEPRUEFT';

// Wie eine Gegenprobe ausging: «stark» heißt, der Befehl fasst an, was sich geändert hat (er beweist also diese
// Änderung). «schwach» heißt, er lief an der Änderung vorbei und hätte auch vorher bestanden (er beweist nur, dass
// etwas schon vorher lief). «unmoeglich» heißt, er konnte im Basisstand nicht laufen (fehlendes Werkzeug).
export type Gegenprobe = 'stark' | 'schwach' | 'unmoeglich';

export type Lage = {
  k: string;
  erfuellt: boolean | null;
  beleg?: string; // maschine, diff, browser oder keiner (siehe pruefkarte.ts)
  gegenprobe?: Gegenprobe | null;
  einwand?: boolean; // der Prüfer widerspricht, ohne dass ein fester Befehl es belegt
  art?: 'neu' | 'bestand'; // neu: der Befehl muss die Änderung treffen; bestand: er prüft, dass Altes weiter läuft
};

const kurz = (t: string, n = 160) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Gilt ein Kriterium als bewiesen? Nur die Maschine zählt: ein gelaufener Befehl. Ein Diff ist ein Hinweis, kein Beweis.
// Eine schwache Gegenprobe zählt nur, wenn das Kriterium ausdrücklich Bestehendes prüft.
export function bewiesen(k: Lage): boolean {
  if (k.erfuellt !== true) return false;
  if (k.beleg !== 'maschine' && k.beleg !== 'browser') return false;
  return k.gegenprobe !== 'schwach' || k.art === 'bestand';
}

export type Entscheidung = { urteil: Urteil; grund: string };

// Das Urteil aus den Lagen der Kriterien. Reihenfolge der Regeln, damit das Ergebnis nicht von der Laune eines Modells
// abhängt: ein widerlegtes Kriterium ist immer FAIL, sonst entscheidet der schwächste Beleg.
export function entscheide(ks: Lage[], opts: { vorhanden?: boolean } = {}): Entscheidung {
  const vorhanden = opts.vorhanden !== false && ks.length > 0;
  if (!vorhanden) return { urteil: 'UNGEPRUEFT', grund: 'keine Abnahmekriterien beschrieben' };
  const falsch = ks.filter((k) => k.erfuellt === false);
  if (falsch.length) return { urteil: 'FAIL', grund: falsch.length + (falsch.length === 1 ? ' Kriterium ist' : ' Kriterien sind') + ' nicht erfüllt: ' + falsch.map((k) => k.k).join(', ') };
  const offen = ks.filter((k) => !bewiesen(k));
  if (!offen.length) return { urteil: 'PASS', grund: 'jedes Kriterium von der Maschine belegt' };
  // Was fehlt, wird benannt: nicht beantwortet, nur im Diff gelesen, oder der Beweis lief an der Änderung vorbei.
  const teile = offen.slice(0, 4).map((k) => {
    if (k.einwand) return k.k + ' Einwand des Prüfers ohne Beweis';
    if (k.erfuellt === null || k.erfuellt === undefined) return k.k + ' nicht beantwortet';
    if (k.gegenprobe === 'schwach') return k.k + ' Beweis lief an der Änderung vorbei';
    if (k.beleg === 'diff') return k.k + ' nur im Diff gesehen';
    if (k.beleg === 'browser') return k.k + ' nur als Browserbehauptung';
    return k.k + ' ohne Maschinenbeleg';
  });
  return { urteil: 'UNGEPRUEFT', grund: kurz(teile.join(' · '), 300) };
}

// ---------- Gegenprobe: beweist der Befehl diese Änderung? ----------
// Statt den Befehl im Basisstand ein zweites Mal laufen zu lassen (kostet Zeit, scheitert ohne Abhängigkeiten),
// wird gelesen, woran er greift. Nennt er eine geänderte oder neu angelegte Datei, trifft er die Änderung; nennt er
// nur alte Dateien, hätte er auch vorher bestanden. Das ist die billige, aber ehrliche Form der Gegenprobe.
export type Stand = { geaendert: Set<string>; neu: Set<string> };

// Dateinamen aus einem Diff lesen (git diff zeigt «+++ b/pfad» je Datei, «new file mode» markiert neue).
export function dateienAusDiff(diff: string): Stand {
  const geaendert = new Set<string>(); const neu = new Set<string>();
  let letzteNeu = false;
  for (const roh of String(diff || '').split(/\r?\n/)) {
    if (/^new file mode/.test(roh)) letzteNeu = true;
    const m = /^\+\+\+ b\/(.+)$/.exec(roh);
    if (m) { const f = m[1].trim(); if (f && f !== '/dev/null') { geaendert.add(f); if (letzteNeu) neu.add(f); } letzteNeu = false; continue; }
    if (/^deleted file mode/.test(roh)) letzteNeu = false;
  }
  return { geaendert, neu };
}

const PFAD = /[\w./\\-]*[\w-]\.[A-Za-z][A-Za-z0-9]{1,5}\b/g;

// Die Dateien, die ein Befehl nennt (Pfade mit Endung). Reine Wörter wie «test» fallen weg.
export function dateienImBefehl(befehl: string): string[] {
  const treffer = String(befehl || '').match(PFAD) || [];
  return [...new Set(treffer.map((x) => x.replace(/\\/g, '/').replace(/^\.\//, '')))].slice(0, 20);
}

const trifft = (datei: string, stand: Stand) => {
  const d = datei.replace(/^.*\//, '');
  for (const f of [...stand.geaendert, ...stand.neu]) {
    if (f === datei || f.endsWith('/' + datei) || datei.endsWith('/' + f)) return true;
    if (d && f.replace(/^.*\//, '') === d) return true;
  }
  return false;
};

// Ausgang der Gegenprobe. Ohne erkennenbare Datei im Befehl ist sie «schwach»: ein Sammelbefehl beweist nicht,
// dass gerade diese Änderung wirkt. Prüft das Kriterium Bestehendes (art «bestand»), zählt er trotzdem (siehe bewiesen).
export function probe(befehl: string, stand: Stand): Gegenprobe | null {
  const dateien = dateienImBefehl(befehl);
  if (!dateien.length) return 'schwach';
  return dateien.some((d) => trifft(d, stand)) ? 'stark' : 'schwach';
}

// Prüft ein Kriterium Bestehendes (Regression) oder etwas Neues? Die Wortwahl im Kriterium entscheidet, nicht das Modell.
const BESTAND = /weiterhin|weiter funktioniert|unverändert|unveraendert|darf nicht|nicht kaputt|bisher|regression|bleibt erhalten|nach wie vor/i;
export const artVon = (text: string): 'neu' | 'bestand' => (BESTAND.test(String(text || '')) ? 'bestand' : 'neu');

// Für die Anzeige: ein kurzes Wort statt des Rohwerts.
export const NAME: Record<Urteil, string> = { PASS: 'bestanden', FAIL: 'nicht bestanden', UNGEPRUEFT: 'ungeprüft' };

// Was am laufenden Vorhaben vom Urteil hängen bleibt, damit der Abschluss es ehrlich benennen kann.
export function nimmUrteil(c: object, v: { urteil: Urteil; einwand?: boolean }) { Object.assign(c, { urteil: v.urteil, einwand: !!v.einwand }); }

// Nur ein PASS darf «bestätigt» heissen. Ungeprüft Übernommenes muss am Vorhaben stehen, sonst hält es am Morgen
// niemand für geprüft.
export function abschlussSatz(c: { prueferAus?: { grund?: string }; urteil?: Urteil; einwand?: boolean }): string {
  if (c.prueferAus) return 'Umgesetzt, aber ungeprüft übernommen: der Überwacher hat den Prüfer für dieses Vorhaben abgeschaltet. ' + c.prueferAus.grund;
  if (c.urteil === 'PASS') return 'Umgesetzt, Abnahmekriterien bestätigt';
  return c.einwand ? 'Umgesetzt, aber mit Einwand des Prüfers: bitte selbst entscheiden' : 'Umgesetzt, aber nicht vollständig geprüft';
}
