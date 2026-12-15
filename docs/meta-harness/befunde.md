# Befunde aus dem bestehenden Code (Aufgabe 0)

Stand: 12.12.2026. Gelesen wurde der Code, der in der laufenden Weboberfläche wirklich ausgeführt wird, nicht die
Kopien unter `.rueckfall/` oder `.runtime/` (das sind Sicherungen und Zwischenstände).

**Gelesen wurde in:** `<Arbeitsordner>/goose-workspace` (dort liegt `server/pruefung.ts`, `server/laeufer/runner.ts`,
`server/laeufer/zustand.ts` — genau die drei Dateien, die der Auftrag nennt).

## 1. Wo liegt der Servercode der Werkstatt und wo der Läufercode?

Es ist **ein** Ordner, ein Git-Repository: `<Arbeitsordner>/goose-workspace`.

- Hüter: `server/hueter.ts` (Regler und Stand, Zeilen 1–40 und 87–125).
- Prüfstand: `server/pruefstand/` mit 26 Dateien; Einstieg `server/pruefstand/index.ts`, Laufsteuerung
  `server/pruefstand/lauf.ts`, Ablage `server/pruefstand/ablage.ts`.
- Werkstatt (Rezepte, Aufgabenkorb): `server/werkstatt.ts`.
- Routen `/api/werkstatt` und `/api/pruefstand`: `server/routen/werkstatt.ts`, `server/routen/pruefstand.ts`.
- Läufer: `server/laeufer/` (22 Dateien), Hauptsteuerung `server/laeufer/runner.ts` (599 Zeilen), Zustand
  `server/laeufer/zustand.ts`.

Der Agent kann in diesem Ordner schreiben (Git-Repository mit Schreibrecht; diese Datei wurde dort angelegt). Ein
zweiter Ordner mit ausführbarem Servercode existiert nicht; `data/` und `plan/` enthalten nur Daten.

## 2. Sieht der Läufer die einzelnen Werkzeugaufrufe, oder nur das Ergebnis?

Er **sieht sie live**, wertet sie aber nicht aus, und er hat **kein dauerhaftes Protokoll je Aufruf**.

- Goose meldet jeden Schritt als Ereignis; `sessionUpdate` mit `tool_call` / `tool_call_update` wird in
  `server/main.ts:689` erkannt und landet über `server/main.ts:693` im laufenden Ereignispuffer `l.events`.
  Die Sitzungen der Unterrollen werden über `registerSub` (`server/main.ts:611–638`) ebenso mitgeschnitten.
- Der Läufer selbst greift nur auf den Text zu (`server/laeufer/zustand.ts:128–130` liest die letzten
  `agent_message_chunk`), nicht auf Werkzeugnamen oder Argumente.
- Dauerhaft mitwachsend ist nur `plan/lauf/verlauf.jsonl` im jeweiligen Projekt
  (`server/laeufer/verlauf.ts:36` definiert den Pfad, `:102` schreibt jede Zeile). Dort stehen **nur Texte der
  Rolle**, keine Werkzeugaufrufe. Nach Prozessende kommt die Ausgabe gesammelt in `plan/lauf/<kennung>.log`
  (`server/laeufer/runner.ts:544`).
- Goose selbst legt seine Sitzungen in `~/.local/share/goose/sessions/sessions.db` (SQLite) ab. Ein wachsender
  Text-Log wie `llm_request.log` wird von der Anwendung **NICHT GEFUNDEN** (gesucht wurde nach `llm_request`,
  `usage.jsonl` und Protokolldateien im Projekt; `usage.jsonl` schreibt nur der LiteLLM-Container, siehe Frage 5).

Folge für die Schleifenbremse: Die Ereignisse sind im Speicher vorhanden (`l.events`, je Chat), also ist eine
Auswertung während des Laufs möglich, ohne Goose zu ändern. Nötig ist ein Mitleser, der `tool_call`-Ereignisse
mit Name, Argumenten und Ergebnis mitzählt.

## 3. Wo wird der Initialprompt zusammengesetzt, wo der Abschlussbericht gelesen?

**Initialprompt (Direktlauf):**

- Der Auftrag wird als Datei geschrieben: `plan/lauf/<kennung>-direkt.md` (`server/laeufer/runner.ts:506`,
  Pfadregel in `server/auftrag.ts:1`).
- Der Vorspann (Kontext, Schutz- und Größenhinweis) entsteht in `server/laeufer/runner.ts:540`:
  `kontext.fuerDirekt(wt.path, tText)`.
- Der eigentliche Prompt steht im Teilrezept und wird über `ablauf.runRecipe` gesetzt:
  `server/laeufer/runner.ts:541` mit dem Parameter `{ auftrag: task }`. Der Prompt-Text des Rezepts steht in
  `server/ablauf.ts:169–186` (Zeile 179: «Setze den Auftrag aus der Datei {{ auftrag }} um …»).
- Im Ablauf mit mehreren Rollen setzt das Rezept seinen Startprompt selbst; fehlt er, sendet der Läufer den
  Auftrag nach (`server/laeufer/runner.ts:256–257`).

**Abschlussbericht (Umsetzer):**

- Aus dem JSON, das agentctl am Ende ausgibt: `x.json.zusammenfassung` (`server/laeufer/runner.ts:547`), die
  Meldung «blockiert» aus `x.json.status === 'BLOCKIERT'` (`:546`).
- Die Rohausgabe des Kindprozesses wird zusätzlich nach `plan/lauf/<kennung>.log` geschrieben (`:544`).

## 4. Wo wird die JSON-Antwort des Prüfers geparst, was passiert bei einem Parse-Fehler?

- Einsammeln und Reparieren: `server/laeufer/pruefen.ts:63` (`objekteImText`: entfernt Codezäune, liest jedes
  vollständige `{…}`-Objekt, überspringt kaputte Stücke) und `:81` (`urteilAusJson`: führt mehrere Objekte
  zusammen, verlangt ein Urteil und alle Kriterien-Kennungen).
- Drei Anläufe: `server/laeufer/pruefen.ts:175–180` — erst `rolle-pruefer` mit vollem Diff-Fenster, dann
  `rolle-pruefer` mit halbem Fenster und Nachfassen, dann **Rückfall auf `rolle-planer`** mit einem Viertel des
  Fensters (Rolle aus der Einstellung `planRole`, `:149`).
- Bleibt es ohne Urteil, wirft die Funktion einen Fehler (`server/laeufer/pruefen.ts:196`); der Läufer hält den
  Lauf an (`server/laeufer/runner.ts:581`).
- Heute schon vorhanden ist damit ein Teil der JSON-Reparatur (Zäune, mehrere Objekte, Text davor und danach).
  **NICHT GEFUNDEN** ist eine Behandlung von Kommafehlern am Ende («trailing comma») und von abgeschnittenen
  Objekten; solche Antworten fallen heute durch bis zum Rückfall auf den Planer.

## 5. Wie sehen die gespeicherten Datensätze aus?

**Prüfstand, je Lauf:** `data/pruefstand/laeufe.jsonl`, eine Zeile je Lauf. Beispiel (gekürzt):
`{"at","key","quelle","automatisch","abgebrochen","ergebnisse":[{"variante","slug","herkunft","ok","punkte","dauer","versuche","pakete","treffer","tokens","umfang","fehler","beleg"}]}`
(Schreiber: `server/pruefstand/lauf.ts:121–140`).

**Prüfstand, je Versuch:** `data/pruefstand/versuche.jsonl` über `merke` (`server/pruefstand/versuche.ts:38`) und
`lies` (`:48`); Felder im Typ `Versuch` (`:12`).

**Prüfstand, Gesamtstand:** `data/pruefstand/stand.json`, `belege.jsonl`, `offen.json`, `solo.json`,
`rueckprobe.json` (Ablage: `server/pruefstand/ablage.ts`).

**Läufer, je Umsetzerlauf:** im jeweiligen Projekt `plan/lauf/verlauf.jsonl` (Textzeilen, Frage 2), das
Auftragslog `plan/lauf/<kennung>.log` (Frage 3) und der Vorhabenstand `plan/state.json`.

**`usage.jsonl`:** liegt in `webui_usage/usage.jsonl` im Projektordner (`server/usage.ts:16`). Feldnamen laut Typ
`Row` in `server/usage.ts:15`: `t` (Zeit), `ok`, `group`, `model`, `kh` (Hash des Schlüssels), `pt`
(Eingabetokens), `ct` (Ausgabetokens), `cost`, `status`. Eine ausdrückliche **Rolle** steht nicht darin:
**NICHT GEFUNDEN** (gesucht in `server/usage.ts`, `tools/zyklus.test.mjs:135`, `tools/usage-preise.test.mjs:15`;
ein `usage_logger.py` liegt nicht im Repository, es läuft im LiteLLM-Container). Die Rolle muss deshalb aus
`model` (Alias der Rolle) und dem Zeitfenster des Versuchs abgeleitet werden.

## 6. Welche Dateien sind Schutzdateien, und wo steht die Liste?

`server/pruefung.ts:78` (`SCHUTZ_STANDARD`): `tools/einspielen.mjs`, `start-app.mjs`, `start-app.bat`,
`start.bat`, `server/pruefung.ts`, `plan/pruefung.json`, `plan/groesse-grenzen.json`. Eigene Einträge kommen aus
`plan/pruefung.json` unter `"schutz"` (`server/pruefung.ts:79–86`). Geprüft wird in
`server/pruefung.ts:96` (`schutzBeruehrt`), aufgerufen aus `server/laeufer/pruefen.ts:33`.
In diesem Projekt existiert `plan/pruefung.json` derzeit nicht, es gilt allein die Standardliste.

## 7. Welcher Befehl führt Tests und Typprüfung aus?

- Typprüfung: `npm run typecheck` → `tsc -p tsconfig.json --noEmit` (`package.json`, Skript `typecheck`).
- Tests: **NICHT GEFUNDEN** als Skript (`package.json` hat `start`, `build`, `typecheck`, `groesse`; kein
  `test`). Es gibt aber 71 Testdateien `tools/*.test.mjs`, die einzeln mit `node --test <datei>` laufen
  (Kopfzeile `tools/ablauf.test.mjs:1`). Für die Aufgaben 1–8 wird ein Skript `test` gebraucht, das
  `node --test tools/` aufruft; das ist keine Schutzdatei und darf ergänzt werden.

## 8. Wo liegen die Einstellungen der Läufer, und wie legt man einen Schalter an?

Zwei Orte:

1. **Freie Einstellungen** in der Datenbank `data/app.db`, Tabelle `settings` (`server/db.ts:27`), lesen/schreiben
   über `db.getSetting` / `db.setSetting` (`server/db.ts:66–69`). Werte sind Text, meist JSON. Beispiele im Code:
   `planRole` (`server/laeufer/pruefen.ts:147`), `zugang`, `zugangPos` (`server/main.ts:291–292`).
   Ein neuer Schalter ist ein neuer Schlüssel, z. B. `db.setSetting('gates', JSON.stringify({…}))`; fehlt der
   Schlüssel, liefert `getSetting` leer und der Schalter gilt als aus.
2. **Zahlen mit harten Grenzen:** `data/werkstatt/hueter/regler.json`, gelesen über `hueter.wert`
   (`server/hueter.ts:87–94`), Liste der erlaubten Schlüssel `REGLER` (`server/hueter.ts:32–50`). Nur für Zahlen
   gedacht, die der Hüter selbst drehen darf.

Für die vier Gates (Aufgabe 8) ist Ort 1 richtig: ein JSON-Wert unter dem Schlüssel `gates`, ohne den Schlüssel
sind alle vier aus. Keine Schutzdatei ist dafür zu ändern.

## 9. Wie behandelt der Prüfstand heute einen Versuch ohne Modellantwort?

**Er unterscheidet die Fälle nicht.** Es gibt keine Erkennung von 429, 0 Tokens oder Stillewächter-Abbruch im
Prüfstand: `server/pruefstand/lauf.ts` nimmt das Ergebnis von agentctl, prüft die Abnahme und schreibt bei
Misserfolg einen Freitext in `fehler` (`:330` «agentctl meldet …», `:218`/`:348` «Abnahme nicht bestanden»).
Die Tokens kommen aus dem Zeitfenster der `usage.jsonl`, unabhängig davon, ob eine Antwort kam
(`server/pruefstand/lauf.ts:110–124`). Ein Lauf ohne Modellantwort zählt damit wie ein fachlicher Fehlschlag.

**Durchgänge je Kandidat:** `server/pruefstand/streuung.ts:137` (`urteil`, `maxRunden = 5`), gesättigt bei
`GESAETTIGT_AB = 3` (`:131`): nach drei Durchgängen ohne neuen Befund wird nicht weiter gemessen.

**Regel der Hüter-Änderung:** eine Änderung wird nur behalten, wenn der Vorsprung auch nach weiteren Läufen steht;
bei dünnem Vorsprung wird nachgemessen statt übernommen (`server/pruefstand/streuung.ts:137–160`), und ein
Rückfall zählt schwerer als jeder Vorsprung. Dazu die Prüfung, ob der Rückfall nicht Zufall ist
(`server/hueter.ts:200–207`, Binomialtest mit `IRRTUM`-Schwelle).

## 10. Welche Zugänge sind Abo-Zugänge, und wie beschränkt man eine Messung auf LiteLLM?

- Abo-Zugänge: Liste `ABOS` in `server/zugang.ts:21–35` (Claude Code, Gemini CLI, Codex), erkannt an der
  Umgebungsvariable `ABO:…`. Je Rolle wählbar; der Schlüssel ist der Rollenname ohne `rolle-`
  (`server/zugang.ts:35`), die Position in der Rangfolge steht in `zugangPos` (`:43–55`).
- Die Entscheidung «Abo oder LiteLLM» fällt zentral in `server/main.ts:290–312` (`lauf`): Position 0 heißt Abo
  zuerst, Position hinter den Zugängen heißt LiteLLM zuerst mit Abo als Rückfall, und bei Abo-Ausfall wird die
  Rolle 60 Minuten gesperrt (`:303`).
- Eine Messung lässt sich auf LiteLLM beschränken, indem die Rolle kein Abo bekommt oder das Abo hinter alle
  Zugänge gelegt wird; der Prüfstand übergibt den Zugang nicht selbst, sondern ruft `h.lauf(name, …)`
  (`server/pruefstand/lauf.ts:186`). Sauber und nachprüfbar ist ein eigener Messlauf, der in `lauf` einen
  leeren Abo-Stand erzwingt (Aufgabe 3/10), statt sich auf die gespeicherte Einstellung zu verlassen.

## Haltepflicht

Keine Haltebedingung aus Abschnitt 2, Regel 2 ist eingetreten: Der Läufercode liegt in `server/laeufer/`, ist
lesbar und beschreibbar, und die vorgesehenen Dateien (`server/laeufer/gates/`, `docs/meta-harness/`) sind keine
Schutzdateien.
