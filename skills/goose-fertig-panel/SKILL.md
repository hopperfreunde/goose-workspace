---
name: "goose-fertig-panel"
description: "Das Feld «Goose ist fertig» im Chat wieder auf den Schirm bringen oder den Änderungsserver starten, damit der Nutzer «Testen» drücken kann. Immer nutzen, wenn es heißt «zeig mir das Feld», «ich will auf Testen klicken», «das Bedienfeld ist weg», «Goose ist fertig» oder wenn ein Zweig im Änderungsserver angesehen werden soll."
---

# Feld «Goose ist fertig»

## Was das Feld ist
Eine Karte über dem Eingabefeld mit dem Titel «Goose ist fertig», der Zeile «N Dateien geändert … Sie liegen auf einem eigenen Zweig und berühren den Hauptzweig erst nach Übernehmen» und den Knöpfen Testen, Übernehmen, Änderungen ansehen und Später. Gebaut wird sie in web/src/Dock.tsx (FertigBlock, ab Zeile 110), eingehängt in web/src/workspace.ts (dock, ab Zeile 1041).

«Testen» startet den Änderungsserver auf Port 4790 mit einer Kopie der Daten (POST /api/chats/<id>/zweig/vorschau) und öffnet die Seite danach selbst.

## Wann es erscheint
Drei Bedingungen müssen gleichzeitig gelten:
1. Der Chat hat einen eigenen Arbeitszweig (`chat.eigenerZweig`), also beim Anlegen mit «eigener Arbeitszweig».
2. Der Chat läuft gerade nicht (`status !== 'run'`).
3. Das Feld wurde für diese letzte Nachricht nicht weggeklickt. Wegklicken setzt `fertigWeg[chatId:letzteNachricht]` nur im Zustand des Browsers, nicht in localStorage.
4. Der Zweig hat offene Änderungen: GET /api/chats/<id>/zweig liefert `{ da: true, offen: true, anzahl: n }`.

## Wie es zurückkommt
Das Feld verschwindet durch X, «Später», «Übernehmen» oder wenn eine neue Nachricht den Schlüssel ändert. Zurück kommt es in zwei Fällen:
- Eine neue Nachricht trifft ein. Dann ist der Schlüssel ein anderer und das Feld erscheint von selbst.
- Die Seite wird neu geladen (Strg+R im Chat). Der Zustand ist dann leer, das Feld kommt zurück, solange der Zweig offen ist.

Von außen lässt sich der Browserzustand nicht zurücksetzen. Der schnellste Weg ist deshalb: prüfen, ob der Zweig offen ist, und dem Nutzer sagen, er soll die Seite neu laden. Wer nicht klicken will, startet den Änderungsserver direkt (POST /api/chats/<id>/zweig/vorschau) und nennt die URL.

## Prüfen und starten
`node scripts/zweig.mjs` sieht die letzten Chats durch und meldet, welcher Chat das Feld hat, mit Zweig, Basis, Anzahl der Dateien und Konfliktstatus. `--testen` startet den Änderungsserver und gibt die URL aus, `--beenden` stoppt ihn. Kopfzeilen brauchen `x-token` (aus app/data/app.db, settings.appToken) und `origin: http://127.0.0.1:4777`, sonst 403.

## Regeln
- Nicht «Übernehmen» auslösen, ohne dass der Nutzer es sagt: das führt den Zweig in den Hauptzweig zusammen.
- Der Änderungsserver teilt Projektordner und LiteLLM mit der Hauptanwendung. Darin keine Läufe starten, nur ansehen.
- Ist `konflikt` gesetzt, lässt sich nicht übernehmen. Dann erst den Hauptzweig in den Zweig einarbeiten (POST /api/chats/<id>/zweig/basis), danach erneut testen.
