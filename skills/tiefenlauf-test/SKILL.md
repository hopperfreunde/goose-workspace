---
name: "tiefenlauf-test"
description: "Ein Vorhaben durch die Deep Architecture (Ablauf mit Planer, Umsetzer je Paket, Prüfer, Zusammenführen) laufen lassen und dabei möglichst wenige Token für die Überwachung verbrauchen: Einrichtung prüfen, Lauf starten, mit einem einzigen kurzen Befehl alle paar Minuten nachsehen, bei Stillstand oder Eskalation eingreifen, abbrechen und sauber wiederholen. Immer nutzen, wenn der Nutzer «Deep Architecture testen», «das Rezept prüfen», «das Vorhaben im Ablauf laufen lassen», «Tiefenlauf», «Ablauf starten und sparsam überwachen» oder «schau nach, ob der Lauf noch arbeitet» sagt."
---

# Tiefenlauf: Deep Architecture prüfen und sparsam überwachen

Deep Architecture ist der einzige Weg der Weboberfläche, auf dem mehrere Agenten zusammenarbeiten: ein Planer zerlegt das Vorhaben in Pakete, je Paket arbeitet ein Umsetzer in einem eigenen Arbeitsordner und Zweig, ein Prüfer sieht auf Wunsch gegen, danach wird zusammengeführt. Alles andere (Quick Fix, Standard) ist ein einzelner Lauf.

Ein Tiefenlauf ist teuer, langsam und empfindlich. Deshalb gilt für die Überwachung eine harte Regel: **nicht im Chat nachfragen, nicht die Live-Ansicht dauernd neu lesen, sondern alle paar Minuten einen kurzen Blick auf zwei Dateien.** Jeder Chataufruf kostet ein paar tausend Token, ein Blick auf den Laufzustand ein paar hundert.

## 1. Vor dem Start prüfen (fünf Punkte, alle in einer Minute)

**a) Arbeitet der Lauf im richtigen Ordner?** Der Treiber setzt `repo = p.folder`, also den Ordner des Projektchats. Dort entstehen `plan/state.json`, `plan/lauf/`, `plan/rezepte/` und die Arbeitsordner unter `../<Ordnername>.wt/<paket-id>`. Der Planer und die Umsetzer lesen und ändern ausschließlich Dateien in diesem Repository. Ein Vorhaben, das Code in einem anderen Ordner betrifft, kann dort nicht gelingen — vor dem Start muss der Projektordner das Repository sein, in dem der Code liegt. Ein Vorhaben lässt sich nicht per Einstellung in ein fremdes Repository schicken.

**b) Liegen die Agentenbausteine?** `agentsDir()` sucht `agentctl.py` in dieser Reihenfolge: `<projekt>/.goose-agents/scripts/`, dann `%APPDATA%\Block\goose\config\recipes\agentensystem_v2/scripts/`, dann die Vorlage `GooseProjekte\_vorlage\.goose-agents`. Fehlt sie überall, bricht der Lauf mit «Keine Agentenbausteine gefunden» ab.

**c) Trägt die Mechanik?** Der Selbsttest legt ein Wegwerf-Repository an und prüft Init, zwei parallele Arbeitsordner, Schreibschutz, Abnahme, Merge, Fremddateierkennung:

```
python <projekt>\.goose-agents\scripts\selbsttest_agentctl.py
```

Erwartet wird am Ende `SELBSTTEST BESTANDEN`. Das ist der einzige Test, der schnell und kostenlos sagt, ob die Architektur überhaupt zusammenspielt.

**d) Antworten die Rollen?** Die Rezepte fahren `goose_model: rolle-planer`, `rolle-umsetzer`, `rolle-pruefer` (Eskalation wieder `rolle-planer`). Ohne LiteLLM läuft nichts, und die Rollen brauchen den Hauptschlüssel. Prüfen mit `GET /health/liveliness` auf LiteLLM und einem winzigen Aufruf je Rolle (Modellname = Rollenname, Kopfzeile `Authorization: Bearer <LITELLM_MASTER_KEY>`). Achtung: eine Antwort in drei Sekunden mit leerem Text heißt nur, dass die Rolle erreichbar ist, nicht dass sie brauchbar plant.

**e) Landet das Vorhaben wirklich im Ablauf?** Zwei Wege führen dorthin. Entweder steht beim Vorhaben `profil: "deep"`, oder die Auswahlregel aus der Einschätzung kommt auf `deep` (mehr als fünf Schritte oder mehr als 400.000 Token), oder das Setting `planSteuerung` steht auf `ablauf` und erzwingt den Ablauf für alle. `quick` und `standard` gehen am Ablauf vorbei (`weg: 'direkt'`). Nachsehen lohnt, weil ein einziges Feld in `plan/vorhaben.json` den ganzen Weg ändert.

Zusätzlich sinnvoll: Der Projektordner ist ein Git-Repository ohne ungesicherte Änderungen, und im Ordner liegt kein fremder, unfertiger Auftrag — `plan/state.json` führt genau einen Auftrag; ein anderer Auftrag darin blockiert den Start mit einer Meldung.

## 2. Starten

In der Oberfläche: Reiter Vorhaben, beim Vorhaben den Startknopf. Über die Schnittstelle derselbe Weg in einem Aufruf:

```
POST /api/projects/<id>/plan/lauf   { "action": "start" }
```

Weitere Aktionen an derselben Stelle: `stop` (nach dem laufenden Schritt anhalten), `stopnow` (sofort, beendet den Prozessbaum), `pruefen` (Abnahmekriterien erneut prüfen), `option` (Einstellungen wie `steuerung`). Kopfzeile `x-token` mit dem App-Token nicht vergessen.

Nach dem Start legt der Treiber `plan/lauf/<vorhaben>.md` mit dem Auftrag an, ruft `agentctl init`, lässt den Planer laufen und importiert `plan/entwurf.json`. Erst danach beginnt die Paketschleife.

## 3. Sparsam überwachen

Der eine Befehl, der alles Nötige auf acht Zeilen bringt:

```
node <skill>\scripts\lauf-blick.mjs --projekt <projektordner> [--id v-1] [--stille 20]
```

Er liest nur `plan/state.json` und die letzten Zeilen von `plan/lauf/<vorhaben>.log`: Auftrag, Zählung der Paketstände, Umsetzerläufe, offene Pakete mit Versuchen und letztem Fehler, dazu Alter und letzte Zeile des Protokolls. Ist ein Paket in Arbeit und das Protokoll seit mehr als `--stille` Minuten unverändert, meldet er `STILLE` und endet mit Code 2. Das ist die ganze Überwachung; mehr braucht es nicht.

Takt: nach dem Start einmal nach zwei Minuten, danach alle fünf bis zehn Minuten. Ein Planer braucht typisch fünf bis fünfzehn Minuten, ein Umsetzer je Paket zehn bis fünfundzwanzig. Wer im Minutentakt nachsieht, verbrennt Token ohne Erkenntnis.

Wenn doch ein Blick in die Oberfläche nötig ist, dann der kleinste: `GET /api/plan/laeufe` liefert je Projekt nur `zustand` (ruht, arbeitet, wartet), Nummer und Notiz. Nicht `GET /api/projects/<id>/plan` — das ist die vollständige Liste mit allen Einschätzungen und kostet ein Vielfaches.

Grundsätze, die Token sparen:

- Das Protokoll nie ganz lesen. `plan/lauf/<id>.log` wächst auf Hunderttausende Zeichen; immer nur die letzten Zeilen (`Get-Content ... -Tail 20`).
- Nicht nach jeder Meldung im Chat berichten. Sammeln und einmal sagen, was sich geändert hat.
- Die Rezepte schreiben ihre Ausgabe selbst nach `plan/rezepte/`; dort nachsehen statt den Agenten im Chat zu fragen.
- Der Chat des Laufs (Arbeitsverlauf) ist zum Lesen gedacht, nicht zum Steuern: Während der Treiber läuft, landet eine Nachricht nur als Hinweis für die nächste Rückfrage in `plan/lauf/<id>.md`.

## 4. Wann eingreifen

| Beobachtung | Bedeutung | Handlung |
| --- | --- | --- |
| `STILLE` über 20 Minuten, Prozess lebt | hängender Modellaufruf oder Warteschlange | `stopnow`, dann Abschnitt 6 |
| `ESKALIERT` in der Zählung | Umsetzer kommt nicht weiter, Treiber hält an | Zustand lesen, Entscheidung im Chat treffen; der Treiber setzt fort, wenn der Auftrag es hergibt |
| Meldung «kein auswertbares Ergebnis» | Rezept lieferte kein JSON (Modell antwortet leer oder in Prosa) | Rollen prüfen (Punkt 1d), sonst abbrechen und Rolle wechseln |
| zweimal `ERGEBNIS=FAIL` an einem Paket | Abnahme scheitert (`max_versuche: 2`) | Paket-Beschreibung und Abnahmekriterien ansehen; oft sind sie unprüfbar formuliert |
| `STOPP` mit «Stillstand» | vier Läufe ohne erledigtes Paket | Abbruch, Ursache im Protokoll suchen |
| Zählung steht zehn Minuten still, Protokoll wächst aber | Agent liest Code, das ist normal | nichts tun |

Die Abnahmekriterien sind der häufigste Grund für Fehlschläge: Ein Kriterium wie «fühlt sich flüssig an» kann kein Prüfer beantworten. Beim nächsten Anlauf gehört es in einen prüfbaren Satz umgeschrieben.

## 5. Abschluss

Nach dem letzten Paket ruft der Treiber `agentctl abschluss` und prüft die Abnahmekriterien des Vorhabens selbst. Bei Erfolg wird der Integrationszweig in den Basiszweig übernommen — aber nur, wenn der Kopf des Basiszweigs unverändert ist, der Arbeitsbaum sauber ist und `autoMerge` nicht auf `off` steht. Sonst bleibt es bei «Zweig … wartet auf Übernahme». Das ist kein Fehler, sondern der Sicherheitsgurt.

Bericht an den Nutzer danach in vier Sätzen: welche Pakete erledigt wurden, wie viele Umsetzerläufe es gebraucht hat, was der Prüfer gesagt hat, und ob der Zweig übernommen wurde oder wartet.

## 6. Abbrechen und wiederholen

Abbrechen: in der Oberfläche `stopnow`, oder `POST …/plan/lauf { "action": "stopnow" }`. Der Treiber beendet den ganzen Prozessbaum (`taskkill /T /F`) und setzt den Lauf auf ruhend.

Danach aufräumen, sonst steht der abgebrochene Versuch im Weg:

```
python <projekt>\.goose-agents\scripts\agentctl.py aufraeumen
```

Das entfernt die Arbeitsordner nicht erledigter Pakete, setzt `IN_ARBEIT` zurück auf `OFFEN` und räumt verwaiste Arbeitsordner auf. Mit `--alles` verschwindet auch der Integrationsarbeitsordner. Ohne diesen Schritt bleibt ein Paket in `IN_ARBEIT` hängen und die nächste Runde startet es nicht neu.

Ein neuer Anlauf beginnt entweder mit `start` erneut (der Treiber setzt den Auftrag fort, wenn `plan/state.json` denselben Auftrag führt) oder, wenn wirklich von vorn begonnen werden soll, nach Löschen von `plan/state.json` und `plan/entwurf.json`. Vorher den alten Stand sichern: `plan/lauf/<id>.log` und `plan/entwurf.json` sind die einzige Spur, was der Planer gedacht hat.

Ein hängender Lauf blockiert keinen neuen Versuch, solange der Prozessbaum wirklich beendet ist. Prüfen mit `tasklist | findstr goose` und `dir <projekt>\..\<ordnername>.wt`. Bleibt ein Arbeitsordner liegen, meldet Git beim nächsten Start «already exists» — dann `agentctl aufraeumen` oder den Ordner von Hand entfernen.

## 7. Fallen aus der Praxis

- **Zeilenenden**: Rezepte und Vorlagen sind CRLF, die Arbeitsordner der Läufe bekommen LF (`core.autocrlf=false`). Ein Prüfer, der auf Zeilenenden sieht, meldet sonst Unterschiede, die keine sind. Der Treiber gleicht sie vor dem Prüfen an.
- **BOM**: Wird `plan/entwurf.json` von PowerShell mit `-Encoding UTF8` geschrieben, steht ein BOM davor und der Import scheitert («Unexpected token»). Beim Lesen immer `replace(/^\uFEFF/, '')`.
- **Ein Auftrag je Repository**: `plan/state.json` führt genau einen Auftrag. Ein alter, unfertiger Auftrag blockiert jedes neue Vorhaben im selben Ordner.
- **Profile und Token**: Die Auswahlregel kippt ein Vorhaben schon bei mehr als 400.000 geschätzten Token auf `deep`. Wer den Ablauf nicht will, muss das Profil ausdrücklich setzen.
- **Leere Modellantworten** sehen wie Erfolg aus (Code 0, kurze Laufzeit). Der Beweis ist immer `plan/state.json` und das Protokoll, nie der Rückgabewert allein.
- **Nichts einspielen, nichts committen** während eines Tests: Der Lauf arbeitet auf eigenen Zweigen, der Projektordner bleibt unberührt. Änderungen an der laufenden App nur nach ausdrücklicher Bestätigung.

## 8. Über Nacht laufen lassen

Für einen Lauf, der stundenlang selbsttätig weitergeht, gibt es den Nachtwächter. Er ersetzt jeden Chat-Aufruf durch eine Schleife ohne Modellaufruf und kostet deshalb nichts außer den Läufen selbst:

```
node <skill>\scripts\nachtwaechter.mjs --projekt "Agenten Strukturverbesserung" [--takt 4] [--stille 25] [--bis 08:00] [--max-runden 240] [--trocken] [--ausschalten] [--vorlauf 120]
```

Was er tut, jede Runde: offene Vorhaben im Projektordner zählen, den Laufzustand über die billigste Abfrage holen (`GET /api/plan/laeufe`), Alter und letzte Zeilen des Protokolls lesen, eine Zeile protokollieren. Dann entscheidet er nach diesen Regeln:

- **Vorhaben offen, Lauf ruht** — anstoßen (`start`).
- **Lauf wartet auf eine Antwort** (Notiz «Wartet auf dich») — der Wächter antwortet selbst: offene Rückfragekarte mit der empfohlenen Option, sonst die Anweisung «entscheide selbst, halte die Annahme im Plan fest, arbeite weiter». Bleibt die Notiz danach stehen, wird angehalten, aufgeräumt und neu gestartet. Jede Antwort landet in `erkenntnisse-<stempel>.md`, damit morgens prüfbar ist, was der Wächter entschieden hat.
- **Lauf ruht mit Notiz «Stopplinie»** — Linie lösen (`option`, `stopLinie.an=false`) und neu starten.
- **Lauf ruht mit Notiz «unfertiger Auftrag»** — `agentctl aufraeumen`, dann starten.
- **Lauf arbeitet, aber seit `--stille` Minuten keine Protokollzeile** — `stopnow`, aufräumen, neu starten.
- **Zweimal hintereinander ohne Fortschritt** — Steuerung auf `ablauf` zwingen, Stopplinie lösen, neu starten.
- **Dreimal hintereinander ohne Fortschritt** — das Vorhaben auf den Direktlauf umstellen (`profil: "standard"`, Sicherung `vorhaben.json.bak-nacht`).
- **Vier Griffe ohne Fortschritt** — aufgeben, Bericht schreiben, Code 3.
- **Alle Vorhaben erledigt** — Bericht schreiben, Code 0. **Alle Rollen gesperrt (401/402/403)** — Bericht, Code 4.

Er schreibt drei Dateien nach `<Arbeitsordner>/_protokolle\`: `nacht-<stempel>.log` (eine Zeile je Runde, alle Eingriffe), `erkenntnisse-<stempel>.md` (Symptom, Griff, Wirkung — die Rohform für das Skill `tiefenlauf-protokoll`) und am Ende `bericht-<stempel>.md`. Bewusst außerhalb des Projektordners, damit sie keinen Merge blockieren.

### Rechner danach herunterfahren

Mit `--ausschalten` fährt der Rechner herunter, sobald der Bericht geschrieben ist; `--vorlauf` setzt die Frist in Sekunden (Vorgabe 120). Vorher beendet er alles, was noch läuft, und zwar in dieser Reihenfolge:

1. Lauf anhalten (`stopnow`), damit kein Paket weiterarbeitet.
2. `agentctl aufraeumen`: Arbeitsordner entfernen, Pakete von IN_ARBEIT auf OFFEN, damit morgens nichts hängt.
3. Übrige Ablaufprozesse beenden: `goose.exe run --recipe` aus diesem Projekt und alles, was in `<projekt>.wt\` läuft.
4. LiteLLM anhalten (`docker stop litellm`).
5. Weboberfläche beenden: laufende App (Port 4777), Änderungsserver (Port 4791) und der Startvater `start-app.mjs`.
6. `shutdown /s /t <vorlauf>` ankündigen.

Jeder Schritt steht als Zeile «Vor dem Ausschalten: …» im Protokoll. Angehalten werden kann das Herunterfahren innerhalb der Frist mit `shutdown /a`. Vorher sehen, was beendet würde, ohne etwas zu tun: `node probe-aus.mjs` in `scripts` listet die Treffer nur auf.

Starten im Hintergrund, damit die Sitzung enden kann:

```
powershell -NoProfile -Command "Start-Process node -ArgumentList @('nachtwaechter.mjs','--projekt','<Name>') -WorkingDirectory <skill>\scripts -WindowStyle Hidden"
```

**Ohne `-RedirectStandardOutput`.** Mit Umleitung friert der Prozess ein, sobald die aufrufende Sitzung endet: Node schreibt dann in einen Kanal, dessen Leser weg ist, und die Schleife steht still — im Protokoll sieht das aus wie «Runde 1 gelaufen, dann nichts mehr», obwohl der Prozess lebt. Der Nachtwächter schreibt seine Spur ohnehin selbst in die Protokolldatei, eine Umleitung braucht es nicht.

Vorher immer `--trocken` laufen lassen: eine Runde rechnen, nichts tun. Danach nach zwei Minuten einmal nachsehen, ob `plan/state.json` und `plan/lauf/<id>.log` entstanden sind — dann läuft es. Der Nachtwächter braucht laufende App und erreichbares LiteLLM; er beendet sich nicht, wenn der Rechner in den Ruhezustand geht, er pausiert dann nur.

Ein Nachtwächter ersetzt die Prüfung am Morgen nicht: Nach dem Aufwachen den Bericht lesen, die Erkenntnisse durchgehen und die Zahlen aus Abschnitt 8 auswerten.

## 9. Was der Test beweisen soll

Ein Tiefenlauf ist ein Test des Rezepts, nicht nur des Vorhabens. Nach dem Lauf lohnt der Blick auf vier Zahlen, die im Protokoll und in `plan/state.json` stehen: wie viele Umsetzerläufe je erledigtem Paket (eins ist gut, mehr als zwei heißt unklare Pakete), wie oft der Prüfer widersprochen hat, wie viele Rückfragen an den Nutzer nötig waren (jede kostet einen Halt) und wie viel Zeit zwischen Start und Abschluss lag. Diese vier Werte sind die Grundlage für die nächste Verbesserung des Rezepts.
