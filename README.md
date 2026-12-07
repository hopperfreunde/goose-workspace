# Goose WebUI, Scheibe 1

Start: `start.bat` doppelklicken. Das Backend läuft auf http://127.0.0.1:4777 und startet selbst `goose acp`.

Voraussetzungen: Node 23.6 oder neuer (führt die TypeScript Dateien des Backends direkt aus), Goose Desktop installiert. Pfad zu goose.exe: Umgebungsvariable `GOOSE_BIN`, sonst `D:\Programme\Goose\resources\bin\goose.exe`.

Aufbau: `server/goose.ts` ist der Adapter zu Goose (einzige Stelle, die das Protokoll kennt), `server/db.ts` die SQLite Datenbank (`data/app.db`), `server/main.ts` HTTP, Ereignisse per Server Sent Events und Sicherheit (nur 127.0.0.1, Zufallstoken, Prüfung von Host und Origin). `web/` ist die React Oberfläche, gebaut nach `web/dist`. Neu bauen nur nach Änderungen an `web/src`: `npm install` und `npm run build`.

Enthalten: Projekte aus vorhandenen Ordnern hinzufügen, lose Chats, Chats mit und ohne Rezept (Parameter fragt Goose ab), Streaming, Aktivitätsleiste, Freigabedialog mit vier Optionen, Stopp, Nachschieben während eines Laufs, Statuspunkte mit Ereignismerker, Modellwahl, Modus, Erweiterungen je Chat, Kontextleiste, Tokenzähler je Chat, Verlauf nach Neustart aus Goose. Nicht enthalten (Scheibe 2 und 3): neue Ordner anlegen, Ordnerauswahl, Umbenennen in der Oberfläche, Verschieben, Archiv, Löschen, Suche, Dashboard.

## Datenhaltung (Architektur-Steckbrief)

Im Projekt gibt es zwei Ablagen, und sie sind klar getrennt. Zentral in SQLite liegt die App-Datenbank `data/app.db`, angelegt und gelesen in `server/db.ts`. Sie hat genau drei Tabellen: `projects` für die Projektliste mit Ordner, Rezept und Sortierung, `chats` für die Chats mit Projektzuordnung `project_id`, Goose-Sitzung, Titel, Rezept, Sortierung, Anheftung, Ergebnis und Token-Zählern und `settings` für Schlüssel-Wert-Paare wie `appToken`, `chatModel.global` oder `planStopLinie.<projektId>`.

Alles rund um die Vorhaben liegt dagegen dateibasiert im Projektordner unter `plan/`, nicht in der Datenbank. `plan/vorhaben.json` hält die Liste, die Reihenfolge, die Priorität und die Arbeitspakete, dazu kommt je Vorhaben `plan/vorhaben/<id>.md` mit Beschreibung und Abnahmekriterien, und `plan/ideen.json` sammelt die Ideen. Eine SQL-Tabelle für Vorhaben gibt es nicht. Wer ein Feld an einem Vorhaben ergänzt, muss es deshalb an vier Stellen tun: im Typ in `server/plan.ts`, in der Whitelist von `loadPlan`, in `view()` und in den Typen von `web/src/PlanPanel.tsx`.

Der Agentenlauf schreibt ebenfalls in Dateien: `plan/state.json` hält die Pakete, `plan/entwurf.json` den Planentwurf, `plan/agentlog.jsonl` und `plan/lauf/<id>.log` das Protokoll, `plan/rezepte/` die Kopien der benutzten Rezepte je Lauf. Die Notizen des Projekts stehen in `plan/gedaechtnis.md`, `plan/entscheidungen.md` und `plan/konzepte/`. Der eingespielte Stand steht in `stand.json`, die Sicherungen liegen in `.rueckfall/`. Der Zustand der Oberfläche (offene Reiter, Filter) lebt nur im Browser im localStorage.

Kurz gesagt: Chats und Projekte in SQLite, Vorhaben und alles, was der Agentenlauf berührt, in JSON- und Markdown-Dateien unter `plan/`.
## Eigene Ansichten im Vorschau-Reiter (`data/ansichten`)

Seiten, die der Assistent herstellt (Übersichten, Vergleichsbilder, kleine Auswertungen), legt er nicht in `web/dist` ab: ein neuer Bau würde sie löschen, und eine Adresse mit `127.0.0.1` zeigt am Handy auf das Handy selbst, also ins Leere. Stattdessen veröffentlicht er den Ordner mit `node tools/ansicht.mjs <Quellordner> [Name]` nach `data/ansichten/<name>`. Von dort liefert sie der Server selbst unter `/ansichten/<name>/` aus (Pfad in `server/main.ts`, Funktion `serveAnsicht`), samt Bildern und Beilagen, mit `no-store` und ohne Zugriff von außerhalb des Ordners.

Als Vorschauadresse trägt er die relative Adresse `/ansichten/<name>/` ein. Sie gilt in jedem Browser und auf jedem Gerät, weil sie immer auf den Rechner zeigt, auf dem die Oberfläche gerade läuft, und sie übersteht einen Neubau der Oberfläche. Der Rahmen erlaubt das Einbetten nur für die eigene Seite (`x-frame-options: SAMEORIGIN`, `frame-ancestors 'self'`); fremde Seiten bleiben ausgesperrt.

Für Entwicklungsserver anderer Projekte (Vite, Next, ein eigener Server) gilt weiter `http://127.0.0.1:<port>`. Am Handy schreibt der Vorschau-Reiter eine solche Adresse auf den Namen um, unter dem die Oberfläche gerade geöffnet ist; der Entwicklungsserver muss dafür im Netz erreichbar sein.

## Einspielen aus dem Chat (Einspiel-Karte)

Sagt jemand im Chat „spiel ein“, gibt der Assistent keine Shell-Anweisung aus, sondern schreibt in seine Antwort einen Block:

```einspielen
Ein bis drei Zeilen, was eingespielt wird.
```

Die Oberfläche ersetzt diesen Block durch eine Karte mit zwei Stufen. „Prüfen“ ruft `GET /api/projects/<id>/plan/einspielen/pruefen` und zeigt Zweig, letzten Commit und jeden Grund, der gegen ein Einspielen spricht: unsauberer Projektordner, anderer Zweig als `master` oder `main`, laufendes Vorhaben, laufendes Einspielen, fehlender Einspieler in der Installation. „Jetzt einspielen“ wird erst danach aktiv und ruft `POST /api/projects/<id>/plan/einspielen` mit `warten: 45` auf. Der Server startet daraufhin `tools/einspielen-spaeter.mjs`, damit der Neustart die laufende Antwort nicht mitten im Satz abreißt; ohne `warten` startet er `tools/einspielen.mjs` sofort, wie der Reiter „Einspielen“. Die Karte liest danach `.runtime/einspielen.json`, meldet Ergebnis und Grund und lädt die Seite nach dem Neustart selbst neu.

Der Server prüft dieselben Bedingungen noch einmal, bevor er irgendetwas startet: Ein Einspielen ohne bestandene Vorabprüfung ist nicht möglich, auch nicht über einen direkten Aufruf des Endpunkts. Der Reiter „Einspielen“ bleibt der zweite Weg, mit Versionsverlauf und Rückfall auf einen gesicherten Stand.

## Updates für andere Installationen (Einstellungen > Updates)

Wer den Stand weitergibt, gibt nicht seinen Ordner weiter, sondern ein Paket. `node tools/paket.mjs v0.048 "Was neu ist"` prüft den Stand, baut die Oberfläche in einem Zwischenordner (die laufende Installation bleibt dabei unberührt) und legt `.runtime/pakete/goose-webui-v0.048.zip` samt Prüfsumme und einer Hinweisdatei ab. Im Paket stehen nur Programmdateien; `data` (Chats, Datenbank, Schlüssel), `plan`, `.env`, `.runtime` und `.rueckfall` bleiben zurück, und der Paketbauer weist den Lauf ab, wenn doch etwas davon hineingerät.

Verteilt wird über ein öffentliches GitHub-Repository: dort ein Release mit genau dem Tag anlegen (zum Beispiel `v0.048`) und die Zip als Anhang hochladen. Das muss niemand von Hand tun: die mitgelieferte Aktion in `.github/workflows/release.yml` baut bei jedem Push auf `master` das Paket und stellt es als Release bereit (Tag `v0.<Nummer des Laufs>`). Wer veröffentlichen will, committet und schiebt — mehr nicht. Der Text des Releases erscheint später in den Einstellungen. In der App des Empfängers wird unter Einstellungen > Updates das Repository in der Form `Besitzer/Name` eingetragen; danach sieht die App beim Start und einmal am Tag von selbst nach. „Jetzt suchen“ fragt sofort, „Update einspielen“ lädt die Zip, übergibt sie dem vorhandenen Einspieler und startet die App neu; die Seite lädt nach dem Neustart selbst neu. Vorher wird der alte Stand gesichert, und startet der neue nicht, kehrt die App von selbst zurück.

Zwei Angaben steuern den Weg ohne Eintrag in der Oberfläche: `GOOSE_UPDATE_REPO` (Repository) und `GOOSE_UPDATE_API` (andere Adresse als `https://api.github.com`, etwa ein Spiegelserver). Bringt ein Paket ein `repo` in seiner `stand.json` mit, findet eine frische Installation den Kanal von allein.

## Diktat

Das Diktat nimmt im Browser auf und schickt die Abschrift an `/api/dictation/transcribe`. Es gibt keine Zeitgrenze mehr: Die Aufnahme wird während des Sprechens alle 30 Sekunden abgeschlossen, sofort neu gestartet und stückweise abgeschrieben, der Text erscheint fortlaufend im Eingabefeld. Der Weg dorthin, der frühere Stand mit einer Grenze von zwei Minuten und der Rückweg zu ihm stehen in `docs/diktat.md`.

## Prüfweg je Projekt (PRUEFEN.md)

Der Prüfer soll nicht raten, wie man ein Projekt ausprobiert. Er liest deshalb zuerst den Prüfweg: `PRUEFEN.md` im Projektordner (oder `plan/PRUEFEN.md`), dazu die im Projekt gefundenen Prüfskripte (`pruefen.sh`, `test…`, `tests/…`, `npm test`, `npm run build`, `npm run typecheck`). Beides steht im Prüfauftrag, und der Prüfer soll genau diese Befehle benutzen, statt eigene Einzeiler zu erfinden. Namen, die weder im Diff noch im Prüfweg stehen, darf er nicht verwenden.

Feste Befehle je Kriterium stehen nicht in der projektweiten Datei, weil K1, K2 … je Vorhaben anders lauten, sondern in `plan/vorhaben/<id>-pruefen.md` (alternativ `plan/lauf/<id>-pruefen.md`). Zeilen der Form `- K1: <befehl>` werden gelesen und gehen dem Vorschlag des Prüfers vor: Ausgang 0 heißt erfüllt. Ein Befehl, der selbst nicht laufen kann (fehlendes Werkzeug, Syntaxfehler, erfundener Name, Zeitgrenze), gilt als «nicht geprüft» und nicht als Fehlschlag; dann entscheidet der Diff. Gelesen und geparst wird das in `server/pruefweg.ts`.
