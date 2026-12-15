---
name: "goose-webui-entwicklung"
description: "Beim Ändern der Goose Weboberfläche (app-dev, Node/TS Server, React/Vite): Patchen, Prüfen, Committen, Einspielen. Spart Erkundung und Fehlversuche."
---

# Goose Weboberfläche ändern

Ordner unter <App-Ordner>: app-dev ist der Entwicklungsstand (git, Zweig master), app ist die laufende Installation. Server: server/main.ts (Port 4777), Oberfläche: web/src (React 18, Vite).

## Werkzeuge, die funktionieren
- Lesen und Patchen: device_bash (Linux VM, Pfad ~/mnt/Cowork/Goose WebUI/app-dev). Nur Dateien ändern, nicht committen.
- Committen, bauen, einspielen: Desktop Commander start_process mit shell powershell.exe im Windows Ordner. git commit scheitert in device_bash (keine Identität, kein Löschrecht). Commit immer mit -c user.name="Goose WebUI" -c user.email="goose-webui@localhost" und den Attributionszeilen aus dem System Hinweis.
- npm run typecheck läuft in device_bash, npm run build (Vite) nur unter Windows.

## Patchen
- Kleine Node Skripte mit exakter Textersetzung: sub(alt, neu) bricht ab, wenn alt nicht genau einmal vorkommt. Vor dem Patchen CRLF zu LF normalisieren und danach wiederherstellen (transcriptModel.ts, Transcript.tsx, workspace.ts, main.ts können CRLF haben).
- Design.tsx hat wenige riesige Zeilen (JSX in Zeile 6). Mit indexOf Markern arbeiten, nie zeilenweise.
- Datenfluss Oberfläche: App.tsx, useWorkspace() in workspace.ts (@ts-nocheck, Rückgabeobjekt v.xxx), Design.tsx rendert, Transcript.tsx zeigt den Verlauf. CSS Variablen: --bg --pan --pan2 --tx --mu --bd --acc --onacc --ok --warn --err.
- Dock.tsx: Dialoge über dem Eingabefeld (Freigabe, Frage, Rückfrage, Fertig Block). Chat Routen im Server unter /api/chats/:id/<aktion>.

## Ablauf
1. Aufgabenliste anlegen, nur lesen was nötig ist.
2. Patchen, dann npm run typecheck, dann Build und Commit unter Windows.
3. Einspielen nur nach ausdrücklicher Bestätigung in dieser Runde, und niemals mit dem direkten Aufruf von tools/einspielen.mjs: der stoppt den Server, in dem der Agent selbst läuft, und stirbt mit ihm. Immer den Helfer nehmen (cd app; node tools/einspielen-spaeter.mjs "<app-dev>" 30), vorher die veraltete Sperre .runtime/einspielen.lock prüfen. Einzelheiten im Skill einspielen-verzoegert. Sicherung landet in .rueckfall.
   Das Ziel des Helfers ist der Ordner ueber dem Skript. Aus app heraus aufgerufen stimmt das; aus app-dev heraus aufgerufen ist die Quelle gleich dem Ziel und der Lauf bricht mit «Quelle und Installation sind derselbe Ordner» ab, ohne etwas zu tun. Dann ausdruecklich --ziel "<Installation>" mitgeben. Die Wartezeit nicht mit einem langen blockierenden Befehl ueberbruecken: wird der Werkzeugaufruf abgebrochen, stirbt der Helfer mit und es sieht aus, als haette er versagt. Stattdessen in Schritten von 15 bis 20 Sekunden das Protokoll <Installation>/.runtime/helfer.log lesen und erst nach der Zeile «Neuer Stand antwortet wieder» zufrieden sein.
4. Dem Nutzer sagen, was committet bzw. eingespielt ist und dass nichts im Browser gesehen wurde.

## Regeln des Nutzers
- Deutsch, ausformulierte Prosa, ohne Tabellen und Bindestrich Sätze.
- Gestaltung folgt dem Design Artifact Hauptchat Gestaltung (Boards Main, Status, Lauf, Diktat, Bilder, Bloecke, Dialoge). Vor UI Änderungen das passende Board lesen und die Reihenfolge der Elemente übernehmen.
- Kein Abo in normalen Chats: Die Rangfolge Abo oder LiteLLM wirkt nur bei Rezeptläufen (Funktion lauf in main.ts).