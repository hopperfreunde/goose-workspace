---
name: "einspielen-verzoegert"
description: "Einen geprüften Stand der Goose Weboberfläche zeitversetzt in die laufende App einspielen, ohne den eigenen Prozessbaum zu verlieren: Sperre prüfen, Helfer tools/einspielen-spaeter.mjs starten, Neustart über die Protokolle verfolgen. Immer nutzen, wenn es heißt «einspielen», «in die laufende App bringen», «der direkte Aufruf bricht ab» oder wenn nach dem Einspielen geprüft werden soll, ob der neue Stand läuft."
---

# Zeitversetzt einspielen

Zwei Ordner: app-dev ist der Entwicklungsstand, app die laufende Installation auf Port 4777. In app liegen die Werkzeuge tools/einspielen.mjs und tools/einspielen-spaeter.mjs.

## Warum der direkte Aufruf scheitert
Der Agent läuft im Serverprozess der App. tools/einspielen.mjs stoppt beim Einspielen diesen Server über POST /api/shutdown und startet ihn neu. Damit stirbt der eigene Prozessbaum samt Shell. Das Protokoll bricht nach «Gesichert nach .rueckfall/...» ab, die Dateien werden nicht ersetzt, und die Sperre .runtime/einspielen.lock bleibt mit der PID des toten Prozesses liegen. Das ist kein Fehler des Skripts, sondern die Folge des Aufrufwegs.

Deshalb niemals tools/einspielen.mjs direkt aus dem Agenten starten. Immer der Helfer.

## Ablauf
1. Prüfen, ob der Stand wirklich fertig ist: in app-dev git status ohne fremde Änderungen, Typprüfung und Build bestanden (node tools/einspielen.mjs <app-dev> --nur-pruefen verändert nichts). Einspielen nur nach ausdrücklicher Bestätigung des Nutzers.
2. Veraltete Sperre entfernen: die Datei app/.runtime/einspielen.lock darf nur existieren, solange ein Einspielen läuft. PID darin prüfen, bei totem Prozess löschen.
3. Helfer starten, aus dem Ordner app: node tools/einspielen-spaeter.mjs "<App-Ordner>\app-dev" 30 . Die Zahl sind Sekunden Wartezeit, mindestens 5, ohne Angabe 30. Der Helfer plant sich über WMI außerhalb des Prozessbaums ein, wartet, startet tools/einspielen.mjs, überwacht den Neustart und holt bei fehlendem Server nach 180 Sekunden die neueste Sicherung aus .rueckfall zurück. Nach der festen Wartezeit fragt er /api/state und wartet zusätzlich, solange noch ein Chat arbeitet, höchstens drei Minuten. Die feste Wartezeit muss also nur den Satz abdecken, den der Agent gerade schreibt, nicht die ganze Arbeit.
4. Der Aufruf kehrt sofort zurück und meldet «Helfer läuft getrennt weiter». Gleich danach hält der Server den eigenen Chat an: der Durchgang endet, das ist gewollt. Deshalb vorher alle Dateiarbeiten abschließen und dem Nutzer sagen, dass die Prüfung erst nach dem Neustart möglich ist. Nach dem Absetzen nichts mehr warten (kein ping, kein sleep, kein Log lesen), das würde nur abgerissen.
5. Anhalten oder anstupsen: Ohne weitere Angabe bleibt der eigene Chat nach dem Einspielen angehalten. Soll der Agent nach dem Neustart weitermachen, hängt man --anstupsen an: node tools/einspielen-spaeter.mjs "<app-dev>" 30 --anstupsen. Das ist richtig, wenn er noch etwas Wichtiges bearbeitet, das Einspielen zu seinem noch nicht abgeschlossenen Vorhaben gehört (er will danach prüfen oder weiterbauen) oder der Nutzer darum gebeten hat. Dann kommt nach dem Neustart ein Fortsetzungstext, und er prüft am neuen Stand. Andere Chats, die nebenbei arbeiten, werden immer angehalten und wieder angestoßen. Über die Oberfläche (POST /plan/einspielen) gilt das Gleiche, dort wird standardmäßig angestupst.
6. Nach dem Neustart prüfen, nicht raten (nur wenn angestupst wurde oder der Nutzer wieder schreibt).

## Prüfen
- app/.runtime/helfer.log: «Helfer eingeplant (wmi)», «Warte …», «Starte Einspielen», danach «Server ist aus, warte auf den neuen Stand» und «Neuer Stand antwortet wieder».
- app/.runtime/einspielen.log: «Quelle», «Typprüfung bestanden», «Build bestanden», «Gesichert nach .rueckfall/…», «Dateien ersetzt», «FERTIG: Neuer Stand läuft».
- app/.runtime/einspielen.json: ok, grund, ende. app/stand.json: commit, betreff, nummer, eingespielt.
- Am neuen Stand selbst: die geänderte Datei muss vorhanden sein, ein neuer Endpunkt muss antworten. Die bloße Antwort 200 der App beweist nichts.

## Regeln
- Einspielen nur nach ausdrücklicher Bestätigung durch den Nutzer, nie beiläufig.
- Die Sperre .runtime/einspielen.lock nicht während eines laufenden Einspielens löschen.
- Fremde, uncommittete Arbeit in app-dev (plan/gedaechtnis.md, plan/vorhaben.json) weder committen noch zurücksetzen. plan/ ist aus Git ausgeschlossen und wird nicht mitgespielt.
- Änderungen an tools/einspielen-spaeter.mjs in app-dev machen und von dort nach app kopieren, sonst überschreibt das nächste Einspielen die Änderung.
