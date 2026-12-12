# Umsetzungsauftrag: Läufer Gates, Modellstand und Fehlerklassen für den Goose Workspace

Dieses Dokument ist ein Arbeitsauftrag für einen Coding Agenten (Goose, Rolle Umsetzer). Alle Entscheidungen sind getroffen. Der Agent arbeitet die Aufgaben in der angegebenen Reihenfolge ab, ohne Rückfragen. Wo etwas nicht eindeutig ist, steht in diesem Dokument, was zu tun ist. Wo das Dokument nichts regelt, gilt die Haltepflicht aus Abschnitt 2.

Hintergrund und Begründungen stehen in `Aenderungsplan_Werkstatt_Meta-Harness.md`. Der Agent muss diese Datei nicht lesen.

Spec: dieses Dokument selbst.

## 1. Ziel und Umfang

Ziel: Die Läufer sollen mechanische Fehler selbst abfangen (Endlosschleifen, ungültiges JSON, behauptete aber nicht vorhandene Änderungen, vermeidbare Erkundungsschritte wegen Zeilenenden) und die Messung der Werkstatt soll nur vergleichbare Versuche vergleichen (gleicher Modellstand, Infrastrukturfehler getrennt von Modellfehlern). Das ist Code, keine neuen Prompt Regeln.

Gebaut wird in dieser Reihenfolge: Phase 0 (lesen und festhalten), Phase 1 (Modellstand und Fehlerklassen), Phase 2 (vier Gates und ihre Verdrahtung), Phase 3 (Messung), Phase 4 (Bericht und Halt).

Ausdrücklich nicht Teil dieses Auftrags, auch nicht teilweise: rohe Traces für den Hüter, Kriterienebene und Pareto Umbau im Prüfstand, Vorabprüfung der Hüter Entwürfe, verdecktes Testset, Erweiterung der Leiter, jede Änderung an Rezepten oder Prompts. Diese Pakete werden erst nach Freigabe durch Chris gebaut, siehe Abschnitt 9.

## 2. Globale Regeln (gelten für jede Aufgabe)

1. Kein Claude und kein Abo. Der Agent startet und nutzt keine Claude CLI, keine Copilot Anmeldung und keinen anderen Abo Zugang, weder für Messläufe noch für Hilfsaufrufe. Alle Modellaufrufe dieses Auftrags laufen, falls überhaupt nötig, über LiteLLM Rollen. Ist das für einen Schritt nicht sicherzustellen, wird der Schritt übersprungen und im Protokoll als «übersprungen, Abo nicht ausschließbar» vermerkt.
2. Haltepflicht. Der Agent hält an und schreibt `docs/meta-harness/FRAGE.md` (Befund, betroffene Datei, was er stattdessen vorschlägt), wenn: ein Befund aus Phase 0 einer Annahme dieses Dokuments widerspricht, eine Änderung eine Schutzdatei berühren müsste, ein Test nach drei Reparaturversuchen weiter scheitert, der Läufer Code deutlich anders aufgebaut ist als hier beschrieben, oder ein Schritt Zugangsdaten verlangt. Nach dem Schreiben von FRAGE.md endet die Arbeit; bereits abgeschlossene Aufgaben bleiben committet.
3. Keine Einspielung. Der Agent führt `einspielen.mjs`, Installer, Neustart der laufenden App und jede Änderung unter `app` (der laufenden Installation) nicht aus. Er arbeitet nur im Entwicklungsstand.
4. Schutzdateien und Geheimnisse. Die bestehende Liste der Schutzdateien (siehe Phase 0, Frage 6) wird nicht geändert. `.env`, Schlüsseldateien und alles unter `data/` außer den ausdrücklich genannten neuen Dateien werden nicht beschrieben. Werte aus `.env` erscheinen nie in Protokollen, Tests oder Commits.
5. Zeilenenden. Viele Dateien haben CRLF und manche eine BOM. Vor jeder Textersetzung die Datei einlesen, Zeilenenden und BOM feststellen, mit LF patchen und am Ende exakt das Original Format wiederherstellen. Neue Dateien bekommen LF ohne BOM, außer die Nachbardateien im selben Ordner haben CRLF, dann CRLF.
6. Ein Commit je Aufgabe, nur wenn Typprüfung und alle Tests grün sind. Commit Befehl: `git -c user.name="Goose WebUI" -c user.email="goose-webui@localhost" commit -m "<Aufgabe>: <Kurzbeschreibung>"`. Nie mit `--no-verify`, nie `git push`.
7. Kleine Schritte. Pro Aufgabe nur die genannten Dateien ändern. Keine Umbenennungen, keine Aufräumarbeiten an Code, den die Aufgabe nicht berührt.
8. Protokoll. Nach jeder Aufgabe eine Zeile in `docs/meta-harness/protokoll.md`: Datum, Aufgabe, Ergebnis (fertig oder gehalten), Commit Hash, Abweichungen. Abweichungen von diesem Dokument sind erlaubt, wenn sie nötig sind, aber sie werden dort benannt.
9. Sprache. Code Bezeichner, Kommentare, Protokoll und Berichte auf Deutsch, mit den hier vorgegebenen Namen. Kommentare erklären das Warum.
10. Wiederholbarkeit. Die Tests dürfen weder Netzzugriff noch Modellaufrufe noch echte Wartezeiten benutzen. Wartezeit wird als Parameter hereingegeben.

## 3. Festgelegte Entscheidungen

Weg 1: Der Hüter bleibt ein Modell der Werkstatt, Claude ist nicht beteiligt. Die Gates gelten für alle Modelle und Rollen, nicht pro Profil, werden aber je Gate über eine Einstellung ein und ausgeschaltet. Voreinstellung nach dem Bau: alle vier Gates aus. Sie werden erst in Phase 3 für die Messung eingeschaltet und bleiben danach aus, bis Chris sie freigibt. So kann mit und ohne Gate gemessen werden und ein fehlerhaftes Gate beschädigt keinen laufenden Betrieb.

Schleifenbremse: zwei Stufen statt drei. Die dritte Stufe (Häufigkeit eines Werkzeugs) entfällt, weil sie bei legitimem Erkunden oft falsch anschlägt. Schwellwerte: gleiche Signatur dreimal innerhalb der letzten zwölf Aufrufe löst eine Warnung aus, fünfmal den Abbruch. Gleiches Ergebnis (Hash) viermal hintereinander bei wechselnden Argumenten löst eine Warnung «Stillstand» aus, achtmal den Abbruch.

Wiederholung bei Infrastrukturfehlern: höchstens zwei Wiederholungen, mit Wartezeiten 20 000 und 60 000 Millisekunden. Das Limit der Hochschule beträgt acht Aufrufe pro Minute; die Wartezeiten sind so gewählt, dass die Wiederholung das Limit nicht selbst erneut auslöst.

Modellstand: Zeichenkette `<rolle>:<modell1>+<modell2>...` mit den tatsächlich benutzten LiteLLM Modellkennungen, alphabetisch sortiert, ohne Duplikate. Fehlt die Angabe, gilt der Wert `unbekannt`, und solche Versuche werden mit nichts verglichen.

Fehlerklassen: `INFRA` (Antwort 429 oder 5xx, Netzabbruch, Prozessende vor dem ersten Modellaufruf, null Ausgabetokens bei leerem Inhalt), `MODELL` (Modell hat gearbeitet, Prüfbefehl scheitert), `UNKLAR` (Stillewächter Abbruch). INFRA wird bis zu zweimal wiederholt und danach als «nicht gewertet» geführt, nie als Fehlschlag. UNKLAR wird einmal wiederholt, danach zählt der Versuch als Fehlschlag mit Kennzeichen `unklar`.

Mechanischer Fehler für die Messung in Phase 3: alle INFRA und UNKLAR sowie alle MODELL Fehlschläge, deren Belegtext einen der Ausdrücke `CRLF`, `BOM`, `ENOENT`, `JSON`, `Schleife`, `Stillewächter`, `429`, `Timeout` enthält (Groß und Kleinschreibung ignoriert).

Entscheidungsregel am Ende von Phase 3: liegt der Anteil mechanischer Fehler an allen Fehlschlägen der ausgewerteten Läufe bei mindestens 25 Prozent, empfiehlt der Bericht die Freigabe der Gates und der Pakete aus Abschnitt 9. Liegt er darunter, empfiehlt der Bericht, es bei den Gates zu belassen und keine weiteren Pakete zu bauen. Der Wert 25 Prozent ist ein Richtwert von Chris und dem Plan, kein belegter Schwellwert.

Testwerkzeug: Tests liegen in `server/test/<name>.test.ts`, benutzen `node:test` und `node:assert/strict` und laufen mit dem Testbefehl, den Phase 0, Frage 7 festhält. Gibt es dort keinen Testbefehl, gilt `npx tsx --test server/test/<name>.test.ts`; ist `tsx` nicht installiert, wird es als Entwicklungsabhängigkeit hinzugefügt, und das wird im Protokoll vermerkt.

Neuer Ordner für alle neuen Gate Module: `server/laeufer/gates/`. Neuer Ordner für Berichte: `docs/meta-harness/`.

## 4. Review Focus

Die folgenden fünf Fälle stehen nicht im Wortlaut der Aufgaben, werden aber vom Code verlangt. Jeder hat in der Aufgabe, die den Code besitzt, einen Test.

1. Eine mehrzeilige Ersetzung in einer Datei mit CRLF trifft nie (der dokumentierte Fehler Nr. 2). Erwartung: Der Schnappschuss nennt die Datei vorab als CRLF, und die Schleifenbremse bricht die Wiederholung desselben Fehlers nach der Warnung ab.
2. Ein langer, legitimer Build oder Test läuft ohne Dateiänderung und ohne Ausgabe. Erwartung: Die Schleifenbremse zählt nur Werkzeugaufrufe mit gleicher Signatur, nicht Zeit; der Stillewächter bleibt unverändert zuständig. Kein Gate erzeugt neue Abbrüche wegen Zeit.
3. Eine JSON Antwort enthält Klammern oder Anführungszeichen innerhalb von Zeichenketten. Erwartung: Die Reparatur zerlegt sie nicht und liefert den gleichen Wert wie ein gültiges Parsen.
4. Der Abschlussbericht nennt Dateien, die nur im Text vorkommen (Beispielpfade, Dateien, die ausdrücklich nicht geändert wurden). Erwartung: Nur Dateien in Sätzen mit Änderungsverben werden gegen den Diff geprüft, und das Gate gibt höchstens eine Korrektur, nie einen Abbruch.
5. Alte Datensätze und Konfigurationen kennen die neuen Felder nicht. Erwartung: Fehlende Gate Einstellungen bedeuten «aus», fehlende `modellstand` Felder bedeuten `unbekannt`, und kein bestehender Lauf, Test oder Anzeige bricht.

## 5. Phase 0: Befunde festhalten (nur lesen)

Die Werkstatt Oberfläche existiert in der Linie des Thin Client (v0.053), der Läufer Code in `app-dev` (v0.073) mit den Dateien `server/pruefung.ts`, `server/laeufer/runner.ts` und `server/laeufer/zustand.ts`. Welche Ordner der Agent tatsächlich erreicht, stellt er zuerst fest.

### Aufgabe 0: Befunde schreiben

**Dateien:**
- Erstellen: `docs/meta-harness/befunde.md`

Der Agent beantwortet die folgenden Fragen, jede unter eigener Überschrift, mit Dateipfad und Zeilennummern als Beleg. Kann er eine Frage nicht beantworten, schreibt er `NICHT GEFUNDEN` und was er gesucht hat.

1. Wo liegen Servercode der Werkstatt (Hüter, Prüfstand, Aufgabenkorb, Routen `/api/werkstatt`, `/api/pruefstand`) und Läufer Code, und sind das ein oder zwei Ordner? In welchem Ordner kann der Agent schreiben?
2. Sieht der Läufer die einzelnen Werkzeugaufrufe des Modells während des Laufs (Ereignisstrom, Streaming Ausgabe von Goose), oder nur das Ergebnis am Ende? Wenn nur am Ende: gibt es ein Sitzungsprotokoll oder Log, das während des Laufs wächst und gelesen werden kann (etwa das llm_request Log von Goose)? Pfad und Format festhalten.
3. Wo wird der Initialprompt eines Umsetzer Laufs zusammengesetzt (Stelle in `runner.ts`)? Wo wird der Abschlussbericht des Umsetzers ausgelesen?
4. Wo wird die JSON Antwort des Prüfers geparst, und was passiert heute bei einem Parse Fehler (Rückfall auf die Planer Rolle)?
5. Wie sehen die gespeicherten Datensätze aus, die der Prüfstand je Versuch und die Läufer je Umsetzerlauf ablegen (Dateien, Felder, Beispiel)? Wie sieht eine Zeile in `usage.jsonl` aus (Feldnamen, besonders Modellkennung und Rolle)?
6. Welche Dateien sind Schutzdateien, und wo steht diese Liste?
7. Welcher Befehl in `package.json` führt Tests und Typprüfung aus (`typecheck`, `test`)? Gibt es schon Tests, und wo liegen sie?
8. Wo liegen die Einstellungen der Läufer (Konfigurationsdatei, Schlüssel, Standardwerte), und wie wird ein neuer Schalter dort angelegt?
9. Wie klassifiziert der Prüfstand heute einen Versuch ohne Modellantwort (0 Tokens, 429, Stillewächter Abbruch)? Wie viele Durchgänge fährt ein Kandidat, und nach welcher Regel entscheidet die Bewertung der Hüter Änderung nach drei weiteren Läufen?
10. Welche Zugänge einer Rolle sind Abo Zugänge, und wie lässt sich ein Messlauf auf LiteLLM Zugänge beschränken?

Schritt 1: Alle Fragen beantworten und die Datei schreiben.
Schritt 2: Prüfen, ob eine Haltebedingung aus Abschnitt 2, Regel 2 eintritt. Insbesondere hält der Agent bei Frage 1, wenn er den Läufer Code nicht schreiben kann.
Schritt 3: Protokollzeile schreiben, commit `Aufgabe 0: Befunde`.

Die Antworten auf Fragen 2, 3, 4, 5 und 8 bestimmen die Verdrahtung in Aufgabe 8. Wo dieses Dokument unten «Stelle aus Befund 3» sagt, meint es die dort festgehaltene Stelle.

## 6. Phase 1: Modellstand und Fehlerklassen

### Aufgabe 1: Fehlerklassifikation und Wiederholung

**Dateien:**
- Erstellen: `server/laeufer/gates/fehlerklasse.ts`
- Test: `server/test/fehlerklasse.test.ts`

**Interfaces:**
- Liefert für spätere Aufgaben:

```ts
export type Fehlerklasse = 'INFRA' | 'MODELL' | 'UNKLAR';

export type VersuchRoh = {
  httpStatus?: number;          // letzter Status des Modellaufrufs, falls bekannt
  tokensAus: number;
  modellaufrufe: number;        // Anzahl Modellaufrufe im Versuch
  inhaltLeer: boolean;
  abbruch?: 'stillewaechter' | 'zeitlimit' | 'prozessfehler';
  pruefbefehlExit?: number;     // Exitcode des Prüfbefehls, falls er lief
};

export function klassifiziere(v: VersuchRoh): Fehlerklasse | null; // null = kein Fehlschlag

export async function mitWiederholung<T>(
  lauf: () => Promise<T>,
  klasseVon: (ergebnis: T) => Fehlerklasse | null,
  opts?: { wartezeitenMs?: number[]; schlafe?: (ms: number) => Promise<void> },
): Promise<{ ergebnis: T; versuche: number; gewertet: boolean }>;
```

- [ ] **Schritt 1: Test schreiben.** Fälle für `klassifiziere`, jeweils mit `assert.equal`:
  `{httpStatus: 429, tokensAus: 0, modellaufrufe: 1, inhaltLeer: true}` ergibt `'INFRA'`;
  `{httpStatus: 503, tokensAus: 0, modellaufrufe: 1, inhaltLeer: true}` ergibt `'INFRA'`;
  `{tokensAus: 0, modellaufrufe: 0, inhaltLeer: true, abbruch: 'prozessfehler'}` ergibt `'INFRA'` (Prozess endet vor dem ersten Modellaufruf);
  `{tokensAus: 0, modellaufrufe: 3, inhaltLeer: true}` ergibt `'INFRA'`;
  `{tokensAus: 900, modellaufrufe: 4, inhaltLeer: false, abbruch: 'stillewaechter'}` ergibt `'UNKLAR'`;
  `{tokensAus: 12000, modellaufrufe: 6, inhaltLeer: false, pruefbefehlExit: 1}` ergibt `'MODELL'`;
  `{tokensAus: 12000, modellaufrufe: 6, inhaltLeer: false, pruefbefehlExit: 0}` ergibt `null`.
  Fälle für `mitWiederholung` mit eingespritztem `schlafe`, das die Wartezeiten aufzeichnet: ein Lauf, der zweimal `INFRA` und dann `null` liefert, ergibt `versuche === 3`, `gewertet === true`, Wartezeiten `[20000, 60000]`; ein Lauf, der dreimal `INFRA` liefert, ergibt `versuche === 3` und `gewertet === false`; ein Lauf mit `UNKLAR` wird genau einmal wiederholt (`versuche === 2`) und bleibt `gewertet === true`; ein Lauf mit `MODELL` wird nie wiederholt (`versuche === 1`).
- [ ] **Schritt 2: Test ausführen, er muss scheitern** (Modul fehlt).
- [ ] **Schritt 3: Implementieren** gemäß den Signaturen. Reihenfolge der Regeln in `klassifiziere`: zuerst INFRA (Status 429 oder 5xx; `modellaufrufe === 0`; `tokensAus === 0 && inhaltLeer`), dann UNKLAR (`abbruch === 'stillewaechter'`), dann MODELL (`pruefbefehlExit` ungleich 0 oder `abbruch === 'zeitlimit'`), sonst `null`. `mitWiederholung`: Standardwartezeiten `[20000, 60000]`, Standard für `schlafe` ist `setTimeout`. UNKLAR wird einmal wiederholt, INFRA bis zu zweimal, MODELL nie. Bleibt INFRA nach der letzten Wiederholung, ist `gewertet` falsch.
- [ ] **Schritt 4: Test ausführen, er muss bestehen.** Typprüfung ausführen.
- [ ] **Schritt 5: Commit** `Aufgabe 1: Fehlerklassen und Wiederholung`.

### Aufgabe 2: Modellstand

**Dateien:**
- Erstellen: `server/laeufer/gates/modellstand.ts`
- Test: `server/test/modellstand.test.ts`

**Interfaces:**

```ts
export function modellstand(rolle: string, modelle: string[]): string;
export function vergleichbar(a: string | undefined, b: string | undefined): boolean;
export function nurGleicherModellstand<T extends { modellstand?: string }>(
  versuche: T[],
  referenz: string,
): T[];
```

- [ ] **Schritt 1: Test schreiben.** `modellstand('rolle-umsetzer', ['b', 'a', 'a'])` ist `'rolle-umsetzer:a+b'`; `modellstand('rolle-umsetzer', [])` ist `'rolle-umsetzer:unbekannt'`; `vergleichbar('x:a', 'x:a')` ist wahr, `vergleichbar('x:a', 'x:a+b')` falsch, `vergleichbar(undefined, undefined)` falsch, `vergleichbar('x:unbekannt', 'x:unbekannt')` falsch; `nurGleicherModellstand([{modellstand:'x:a'},{modellstand:'x:a+b'},{}], 'x:a')` liefert genau das erste Element.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** Ein Modell mit leerer Zeichenkette zählt nicht. Die Funktionen sind rein, ohne Dateizugriff.
- [ ] **Schritt 4: Test bestehen lassen**, Typprüfung.
- [ ] **Schritt 5: Commit** `Aufgabe 2: Modellstand`.

### Aufgabe 3: Modellstand und Fehlerklasse in die Datensätze und in die Wirkungsmessung einbauen

**Dateien:** die in Befund 5 und Befund 9 genannten Dateien (Ablage der Prüfstand Versuche, Ablage der Umsetzerläufe, Wirkungsmessung des Hüters).
- Test: `server/test/messung_gleich_zu_gleich.test.ts`

**Interfaces:**
- Verbraucht: `modellstand`, `nurGleicherModellstand`, `klassifiziere`, `mitWiederholung` aus Aufgaben 1 und 2.
- Neue optionale Felder in Datensätzen: `modellstand: string`, `fehlerklasse: 'INFRA' | 'MODELL' | 'UNKLAR'` und `gewertet: boolean`. Optional heißt: Alte Datensätze ohne die Felder bleiben gültig und werden als `unbekannt` und `gewertet: true` gelesen.

- [ ] **Schritt 1: Test schreiben.** Aufbau mit Datensätzen aus drei Versuchen: zwei mit `modellstand` `'rolle-umsetzer:a'` (ein Erfolg, ein Fehlschlag), einer mit `'rolle-umsetzer:a+b'` (Fehlschlag, Ausweichmodell eingesprungen). Erwartung: Die Erfolgsquote der laufenden Hüter Änderung berücksichtigt nur die zwei Versuche mit `'rolle-umsetzer:a'` (Quote 0,5). Ein Versuch mit `gewertet === false` erscheint in keiner Quote und nicht in Treffer. Ein alter Datensatz ohne Felder bricht nichts und wird nicht mit anderen verglichen.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** (a) Der Prüfstand speichert je Versuch `modellstand`, `fehlerklasse`, `gewertet`; die Modellkennungen stammen aus den Aufrufen dieses Versuchs (Quelle: Befund 5, `usage.jsonl`). Der Prüfstand ruft den Versuch über `mitWiederholung` auf. (b) Der Läufer speichert bei jedem Umsetzerlauf `modellstand`. (c) Die Berechnung «Erfolgsquote vorher gegen nachher» bildet die Vergleichsmengen mit `nurGleicherModellstand` gegen den Modellstand der Fassung, die bewertet wird. (d) Wechselt das Hauptmodell einer Rolle (Modellstand ändert sich dauerhaft), zeigt der Hüter «neues Profil, noch keine Messung» an, statt zu vergleichen; es wird dabei kein Rezept geändert oder zurückgenommen. (e) Der Belegkasten (die letzten Fehlschläge) enthält nur Versuche mit `fehlerklasse === 'MODELL'`; UNKLAR erscheint mit dem Zusatz `unklar` und wird vom Hüter nicht als Rezeptlehre verwendet.
- [ ] **Schritt 4: Test bestehen lassen**, alle bestehenden Tests, Typprüfung.
- [ ] **Schritt 5: Commit** `Aufgabe 3: Gleich zu gleich messen`.

## 7. Phase 2: Gates

Alle vier Gates sind reine Module in `server/laeufer/gates/` ohne Seiteneffekte beim Import. Verdrahtet werden sie erst in Aufgabe 8.

### Aufgabe 4: Schleifenbremse

**Dateien:**
- Erstellen: `server/laeufer/gates/schleifenbremse.ts`
- Test: `server/test/schleifenbremse.test.ts`

**Interfaces:**

```ts
export type Werkzeugereignis = {
  name: string;
  args: unknown;
  ergebnisHash: string;   // Hash des Ergebnistexts, Berechnung durch den Aufrufer
  fehler: boolean;
};

export type Befund =
  | { stufe: 'warnung' | 'abbruch'; art: 'gleiche_signatur' | 'stillstand'; text: string }
  | null;

export class Schleifenbremse {
  constructor(opts?: {
    fenster?: number;              // Standard 12
    signaturWarnung?: number;      // Standard 3
    signaturAbbruch?: number;      // Standard 5
    stillstandWarnung?: number;    // Standard 4
    stillstandAbbruch?: number;    // Standard 8
  });
  pruefe(e: Werkzeugereignis): Befund;
  zuruecksetzen(): void;
}
```

Die Signatur eines Ereignisses ist `name`, die Argumente als schlüsselsortiertes JSON und das Kennzeichen `fehler`. Das Fenster zählt die letzten `fenster` Ereignisse. Stillstand zählt Ereignisse in Folge mit gleichem `ergebnisHash` und verschiedener Signatur; ein Ereignis mit anderem Hash setzt den Zähler zurück. Jede Stufe meldet nur beim Überschreiten der Schwelle selbst, nicht bei jedem weiteren Ereignis (Warnung höchstens einmal je Signatur).

- [ ] **Schritt 1: Test schreiben.** Drei Aufrufe mit gleichem fehlgeschlagenem Ereignis: die ersten zwei liefern `null`, der dritte `{stufe:'warnung', art:'gleiche_signatur'}`; der vierte liefert wieder `null`; der fünfte `{stufe:'abbruch'}`. Gleiche Argumente in anderer Schlüsselreihenfolge gelten als gleiche Signatur. Zwischen die Wiederholungen eingestreute andere Aufrufe, die das Fenster von zwölf nicht verlassen, ändern nichts; liegen zwischen zwei gleichen Ereignissen mehr als zwölf andere, zählt die alte Wiederholung nicht mehr. Ein erfolgreicher Aufruf mit gleichen Argumenten wie ein vorheriger fehlgeschlagener ist eine andere Signatur. Vier Ereignisse mit verschiedenen Argumenten, aber gleichem `ergebnisHash`, liefern beim vierten `{art:'stillstand', stufe:'warnung'}`, acht liefern `stufe:'abbruch'`. Review Focus 2: fünfzig Aufrufe mit lauter verschiedenen Argumenten und Hashes liefern nie einen Befund.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** Der Text des Befunds nennt Werkzeugname, Anzahl der Wiederholungen und die Anweisung «Wiederhole diesen Aufruf nicht. Lies die Datei neu, prüfe Zeilenenden (CRLF) und ändere das Vorgehen.» für Warnungen, für Abbruch den Hinweis, dass der Schritt beendet wird.
- [ ] **Schritt 4: Test bestehen lassen**, Typprüfung.
- [ ] **Schritt 5: Commit** `Aufgabe 4: Schleifenbremse`.

### Aufgabe 5: JSON Reparatur

**Dateien:**
- Erstellen: `server/laeufer/gates/jsonReparatur.ts`
- Test: `server/test/jsonReparatur.test.ts`

**Interfaces:**

```ts
export type JsonErgebnis =
  | { ok: true; wert: unknown; repariert: boolean }
  | { ok: false; grund: string };

export function leseJsonRobust(text: string): JsonErgebnis;
```

Reparaturen, und nur diese: BOM am Anfang entfernen, umgebende Codezäune entfernen (drei Backticks, optional mit `json`), Text vor dem ersten `{` oder `[` und nach der passenden schließenden Klammer abschneiden (Klammerzählung, die Zeichenketten und Escapes beachtet), nachgestellte Kommas vor `}` oder `]` entfernen. Keine inhaltlichen Korrekturen, keine Anführungszeichen Umwandlung, keine ergänzten Felder.

- [ ] **Schritt 1: Test schreiben.** Gültiges JSON ergibt `ok: true, repariert: false`. Mit Codezaun ergibt `repariert: true` und denselben Wert. Mit einleitendem Satz («Hier ist das Ergebnis:») und nachfolgendem Text ergibt den Wert. Mit Trailing Komma im Objekt und im Array ergibt den Wert. Review Focus 3: `{"a": "klammer } und \" anführungszeichen"}` im Codezaun ergibt den gleichen Wert wie reines Parsen der gültigen Fassung. Abgeschnittenes JSON `{"a": 1,` ergibt `ok: false` mit nichtleerem `grund`. Leere Zeichenkette ergibt `ok: false`.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** Zuerst `JSON.parse` auf dem Rohtext; nur bei Fehler die Reparaturen in der genannten Reihenfolge, danach erneut parsen. Kein `eval`, kein Nachladen von Paketen.
- [ ] **Schritt 4: Test bestehen lassen**, Typprüfung.
- [ ] **Schritt 5: Commit** `Aufgabe 5: JSON Reparatur`.

### Aufgabe 6: Abschlussgate

**Dateien:**
- Erstellen: `server/laeufer/gates/abschluss.ts`
- Test: `server/test/abschluss.test.ts`

**Interfaces:**

```ts
export function behaupteteDateien(bericht: string): string[];

export function pruefeAbschluss(
  bericht: string,
  diffDateien: string[],       // Ausgabe von git diff --name-only plus nicht verfolgte neue Dateien
): { fehlend: string[]; korrektur: string | null };
```

`behaupteteDateien` liefert Pfade (Muster: Zeichen aus Buchstaben, Ziffern, `.`, `_`, `/`, `\`, `-` mit einer der Endungen `ts`, `tsx`, `js`, `mjs`, `json`, `md`, `css`, `html`, `yml`, `yaml`), die in einem Satz oder einer Zeile mit einem Änderungsverb stehen (`geändert`, `angepasst`, `erstellt`, `hinzugefügt`, `aktualisiert`, `entfernt`, `ersetzt`, `changed`, `updated`, `created`, `added`, `modified`, `removed`). Zeilen, die ein Verneinungswort enthalten (`nicht`, `kein`, `not`, `unchanged`, `unverändert`), werden ausgelassen. Pfade werden mit `/` normalisiert und ohne führendes `./` verglichen; der Vergleich gilt auch, wenn der behauptete Pfad nur das Ende eines Diff Pfads ist.

- [ ] **Schritt 1: Test schreiben.** Bericht «Ich habe `web/src/App.tsx` angepasst und `server/main.ts` geändert.» mit Diff `['web/src/App.tsx']` ergibt `fehlend: ['server/main.ts']` und `korrektur` nichtleer, mit dem Dateinamen im Text. Beide im Diff ergeben `fehlend: []` und `korrektur: null`. Review Focus 4: «`server/main.ts` wurde nicht geändert.» und «Beispiel: `docs/x.md`» (ohne Änderungsverb) ergeben `fehlend: []`. Backslash Pfade `web\src\App.tsx` entsprechen `web/src/App.tsx`. Doppelt genannte Dateien erscheinen einmal in `fehlend`.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** Der Text von `korrektur` benennt die fehlenden Dateien und verlangt, sie entweder tatsächlich zu ändern oder den Bericht zu berichtigen. Das Gate gibt nie einen Abbruch zurück; es ist eine Korrektur.
- [ ] **Schritt 4: Test bestehen lassen**, Typprüfung.
- [ ] **Schritt 5: Commit** `Aufgabe 6: Abschlussgate`.

### Aufgabe 7: Umgebungsschnappschuss mit Zeilenenden

**Dateien:**
- Erstellen: `server/laeufer/gates/schnappschuss.ts`
- Test: `server/test/schnappschuss.test.ts`

**Interfaces:**

```ts
export async function erzeugeSchnappschuss(
  arbeitsverzeichnis: string,
  auftragsText: string,
): Promise<string>;   // höchstens 1500 Zeichen
```

Inhalt: Arbeitsverzeichnis, Zahl der geänderten Dateien laut `git status --short`, die ersten 40 Einträge der obersten Ebene, Versionen von Node und npm, Art der Sperrdatei (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock` oder keine), und für jede im `auftragsText` genannte Datei (Pfadmuster wie in Aufgabe 6), die im Arbeitsverzeichnis existiert, die Angabe `CRLF` oder `LF` und `BOM` falls vorhanden, mit einem Satz «Bei CRLF Dateien müssen mehrzeilige Ersetzungen \r\n enthalten oder die Datei muss zeilenweise bearbeitet werden.» Das ist die direkte Gegenmaßnahme zum dokumentierten Fehler Nr. 2.

- [ ] **Schritt 1: Test schreiben.** In einem temporären Verzeichnis eine Datei `a.ts` mit CRLF und `b.ts` mit LF anlegen. Aufruf mit `auftragsText = 'Ändere a.ts und b.ts'` liefert Text, der `a.ts` mit `CRLF` und `b.ts` mit `LF` enthält, den Satz zu mehrzeiligen Ersetzungen und höchstens 1500 Zeichen. Eine genannte, nicht vorhandene Datei erzeugt keinen Fehler und keine Zeile. Review Focus 1 ist damit abgedeckt. Ein Verzeichnis ohne Git Repository liefert ebenfalls einen Text (ohne Statuszeile), ohne Ausnahme.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** Git Befehle über `execFile` ohne Shell, mit Zeitlimit von 5000 Millisekunden; bei Fehler wird die Zeile weggelassen. Dateien werden nur gelesen, nie verändert; Dateien größer als 2 MB werden nicht geprüft und stehen als «zu groß» da.
- [ ] **Schritt 4: Test bestehen lassen**, Typprüfung.
- [ ] **Schritt 5: Commit** `Aufgabe 7: Umgebungsschnappschuss`.

### Aufgabe 8: Verdrahtung hinter Schaltern

**Dateien:** die in Befund 2, 3, 4 und 8 genannten Stellen in `server/laeufer/runner.ts`, in der Prüfer Auswertung und in der Konfiguration.
- Test: `server/test/gates_verdrahtung.test.ts`

**Interfaces:**
- Verbraucht: `Schleifenbremse`, `leseJsonRobust`, `pruefeAbschluss`, `erzeugeSchnappschuss`.
- Neue Einstellungen unter einem gemeinsamen Schlüssel `gates`, je Gate ein boolescher Wert: `gates.schleifenbremse`, `gates.jsonReparatur`, `gates.abschluss`, `gates.schnappschuss`. Fehlt ein Wert, gilt `false`. Die Voreinstellung in der Konfigurationsdatei ist für alle vier `false`.

Anbindung je Gate, so schmal wie möglich:

1. Schnappschuss: An der Stelle aus Befund 3 wird dem Initialprompt, wenn `gates.schnappschuss` wahr ist, der Text von `erzeugeSchnappschuss(arbeitsverzeichnis, auftragsText)` als eigener Abschnitt «Umgebung» vorangestellt.
2. JSON Reparatur: An der Stelle aus Befund 4 wird, wenn `gates.jsonReparatur` wahr ist, vor dem bisherigen Parse Fehler Pfad `leseJsonRobust` aufgerufen; nur bei `ok: false` greift der bisherige Rückfall (Planer Rolle). Ein repariertes Ergebnis wird im Lauf als `jsonRepariert: true` vermerkt.
3. Abschlussgate: Nach dem Abschlussbericht des Umsetzers (Stelle aus Befund 3) ruft der Läufer, wenn `gates.abschluss` wahr ist, `pruefeAbschluss` mit dem Bericht und dem Diff auf. Ist `korrektur` nicht leer, wird sie über den vorhandenen einmaligen Nachbesserungsweg an die Sitzung gegeben; ein zweites Mal wird sie nicht gegeben, und es gibt keinen Abbruch.
4. Schleifenbremse: Ist laut Befund 2 der Ereignisstrom verfügbar, wird je Werkzeugaufruf `pruefe` aufgerufen; bei `warnung` wird der Text einmal an die Sitzung gegeben (über den im Läufer vorhandenen Weg für Zwischennachrichten; gibt es keinen, wird die Warnung nur protokolliert und im Abschlussbericht des Laufs vermerkt), bei `abbruch` wird der Schritt wie beim Stillewächter beendet, mit Abbruchart `schleife`, und der Versuch zählt als `MODELL`. Ist der Ereignisstrom nicht verfügbar, wertet ein Beobachter, der im Takt des Stillewächters läuft, das wachsende Sitzungsprotokoll aus Befund 2 aus und erzeugt daraus `Werkzeugereignis` Objekte; Warnung nur protokollieren, Abbruch wie oben. Welcher der beiden Wege gilt, hält der Agent im Protokoll fest.

- [ ] **Schritt 1: Test schreiben.** Mit allen Schaltern aus ist das Verhalten des Läufers identisch zu vorher (bestehende Tests grün, und je Gate ein Test, dass das Gate nicht aufgerufen wird). Mit `gates.jsonReparatur` an und einer Prüferantwort im Codezaun liefert die Auswertung den Wert ohne Rückfall auf den Planer; mit unreparierbarer Antwort greift der Rückfall wie bisher. Mit `gates.abschluss` an und behaupteter, nicht geänderter Datei wird genau eine Korrektur über den Nachbesserungsweg gegeben, beim zweiten Mal keine. Mit `gates.schnappschuss` an enthält der Initialprompt den Abschnitt «Umgebung»; mit Schalter aus nicht. Mit `gates.schleifenbremse` an und fünf gleichen fehlgeschlagenen Ereignissen wird der Schritt mit Abbruchart `schleife` beendet. Review Focus 5: Eine Konfiguration ohne den Schlüssel `gates` lädt ohne Fehler, alle vier gelten als aus.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren** gemäß den vier Anbindungen. Keine Änderung am Stillewächter selbst, keine Änderung an Schutzdateien. Müsste eine Schutzdatei geändert werden, gilt Haltepflicht.
- [ ] **Schritt 4: Alle Tests und Typprüfung bestehen lassen.** Zusätzlich `git diff --stat` ins Protokoll schreiben, um zu zeigen, dass nur die vorgesehenen Dateien berührt wurden.
- [ ] **Schritt 5: Commit** `Aufgabe 8: Gates verdrahtet, alle aus`.

## 8. Phase 3: Messung

### Aufgabe 9: Rückblickende Fehleranalyse (kostet keine Tokens)

**Dateien:**
- Erstellen: `server/scripts/fehlerklassen.ts`
- Test: `server/test/fehlerklassen_skript.test.ts`
- Erstellen (Ausgabe): `docs/meta-harness/messung.md`

Das Skript liest die vorhandenen Umsetzer und Prüfstandläufe der letzten Zeit aus den Ablagen von Befund 5 (höchstens die jüngsten 20 Fehlschläge je Modellstand, ohne Modellstand gruppiert unter `unbekannt`), bildet je Fehlschlag mit `klassifiziere` bzw. den Textmustern aus Abschnitt 3 die Klasse und schreibt `messung.md` mit: Zahl der Läufe und Fehlschläge je Modellstand, Anteil INFRA, UNKLAR und MODELL, Anteil mechanischer Fehler nach der Definition aus Abschnitt 3, und je mechanischem Fehler eine Zeile mit Datum, Lauf und Ausdruck, der ihn als mechanisch kennzeichnete. Es verändert keine Daten und ruft kein Modell auf.

- [ ] **Schritt 1: Test schreiben.** Mit einem kleinen eingebauten Beispieldatensatz (sechs Fehlschläge: zwei mit Text `CRLF`, einer `429`, einer `Stillewächter`, zwei ohne mechanisches Muster) liefert die Auswertung 4 von 6 mechanisch (66,7 Prozent). Mit null Fehlschlägen liefert sie «keine Fehlschläge» ohne Division durch null.
- [ ] **Schritt 2: Test ausführen, er muss scheitern.**
- [ ] **Schritt 3: Implementieren.** Anteile auf eine Nachkommastelle runden. Ist die Zahl der Fehlschläge je Modellstand kleiner als 8, schreibt das Skript «zu wenig Daten (n)» zu diesem Modellstand und nimmt ihn nicht in die Gesamtquote auf.
- [ ] **Schritt 4: Test bestehen lassen**, Typprüfung. Skript einmal gegen die echten Ablagen ausführen, `messung.md` ablegen.
- [ ] **Schritt 5: Commit** `Aufgabe 9: Fehleranalyse`.

### Aufgabe 10: Prüfstand mit Gates aus und an (nur wenn die Regel erlaubt)

Diese Aufgabe läuft nur, wenn alle drei Bedingungen gelten: (a) laut Befund 10 lässt sich der Prüfstand auf LiteLLM Zugänge ohne Abo beschränken, (b) die Kostenschätzung des Messknopfs ist abrufbar und wird ins Protokoll geschrieben, (c) das Protokoll weist keinen Haltegrund aus. Sonst wird sie übersprungen und das im Protokoll vermerkt.

Vorgehen: Der Prüfstand läuft einmal mit allen Gates aus und einmal mit allen vier an, jeweils auf allen sechs Stufen, mit zwei Durchgängen je Stufe, in der Reihenfolge aus, an, aus, an (zweimal je Einstellung, um das Rauschen sichtbar zu machen), mit dem Standardmodell der Umsetzer Rolle. INFRA Versuche werden nach Aufgabe 1 wiederholt oder als nicht gewertet geführt. Die Ergebnisse (Treffer, Tokens, Dauer, Modellstand, Fehlerklassen je Versuch) kommen in `docs/meta-harness/messung.md` unter «Prüfstand mit und ohne Gates». Der Agent bewertet nicht, er berichtet Zahlen und die Streuung zwischen den zwei Wiederholungen derselben Einstellung. Nach der Messung werden die Gate Schalter auf `false` zurückgesetzt.

Commit: `Aufgabe 10: Prüfstand mit und ohne Gates`.

## 9. Phase 4: Bericht und Halt

### Aufgabe 11: Abschlussbericht

**Dateien:**
- Erstellen: `docs/meta-harness/abschluss.md`

Inhalt in dieser Reihenfolge, in ganzen Sätzen: Was gebaut wurde (je Aufgabe ein bis zwei Sätze, mit Commit Hash). Welche Abweichungen von diesem Dokument nötig waren. Ergebnis der Entscheidungsregel aus Abschnitt 3 (Anteil mechanischer Fehler, Zahl der Läufe, Hinweis, wenn weniger als acht Fehlschläge je Modellstand vorlagen). Falls Aufgabe 10 lief: die Zahlen mit und ohne Gates, ohne Wertung, mit dem Hinweis, dass sechs Stufen bei zwei Durchgängen nur große Effekte zeigen. Welche Gate Schalter an sind (Soll: alle aus). Eine Liste dessen, was nicht gebaut wurde.

Danach endet die Arbeit. Der Agent baut keine der folgenden Pakete, auch wenn die Entscheidungsregel die Freigabe empfiehlt. Chris entscheidet.

Vorgaben für spätere Pakete (nur festgehalten, nicht Teil dieses Auftrags): Die Auswahlregel im Prüfstand lautet gepoolte Quote plus 0,5 mal All Pass Rate minus 0,005 mal Millionen Eingabetokens; ein Kandidat wird erst übernommen, wenn er den Bestand um mehr als die gemessene Streuung übertrifft und keine stabil bestandene Aufgabe verliert; der Bestand wird bei jeder Bewertung aus den gespeicherten Rohmetriken unter der aktuellen Formel neu berechnet, nie aus einem gespeicherten Gesamtwert. Rohe Traces je Versuch unter `data/pruefstand/laeufe/` mit Entfernung der `.env` Werte und Bearer Tokens und außerhalb von Git; ein Hüter Vorschlag wird nur angenommen, wenn sein Sitzungsprotokoll einen Lesezugriff auf einen Trace eines MODELL Fehlschlags zeigt. Ein verdeckter Ordner mit je einer Schwestervariante je Fehlerklasse, den der Hüter weder lesen noch beschreiben kann, und ein Leckage Audit, das Iterationen ablehnt, die ihn berühren. Die Leiter wird auf etwa zwölf billige, per Befehl geprüfte Aufgaben erweitert. Wer die Schwesteraufgaben schreibt, ist noch offen und liegt bei Chris.

## 10. Selbstprüfung des Auftrags

Abdeckung: Alle vier Gates, Modellstand und Fehlerklassen aus dem Plan haben je eine Aufgabe mit Test (Aufgaben 1 bis 7); die Verdrahtung hinter Schaltern ist Aufgabe 8; Messung und Entscheidungsregel sind Aufgaben 9 bis 11. Die Pakete C, D, E1 und F sind ausgeschlossen und mit Vorgaben festgehalten. Die Weg 2 Rolle (Claude als Proposer) ist ausgeschlossen. Offen bleibt, was nur der Server Code der Werkstatt entscheiden kann; dafür ist Phase 0 da und die Haltepflicht.

Namenskonsistenz: `klassifiziere`, `mitWiederholung`, `Fehlerklasse`, `VersuchRoh` (Aufgabe 1); `modellstand`, `vergleichbar`, `nurGleicherModellstand` (Aufgabe 2); `Schleifenbremse`, `Werkzeugereignis`, `Befund` (Aufgabe 4); `leseJsonRobust`, `JsonErgebnis` (Aufgabe 5); `behaupteteDateien`, `pruefeAbschluss` (Aufgabe 6); `erzeugeSchnappschuss` (Aufgabe 7). Aufgabe 8 benutzt genau diese Namen.
