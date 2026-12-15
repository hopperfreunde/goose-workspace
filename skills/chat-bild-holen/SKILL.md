---
name: "chat-bild-holen"
description: "Bilder, die im Chat als Screenshot hängen, für den Agenten sichtbar machen: abgelegte Dateien unter app\\data\\bilder\\<chatId>\\ lesen oder über GET /api/bilder/... holen, ältere Bilder über GET /api/chats/<id>, und mit bildblick ansehen. Immer nutzen, wenn der Nutzer «das Bild», «der Screenshot», «das Element auf dem Bild» meint oder wenn ein Bild aus dem Chatverlauf ausgewertet werden soll."
---

# Bilder aus dem Chat holen

## Wo Bilder jetzt liegen
Seit dem Umbau der Anhang-Behandlung in server/main.ts legt die App jedes Bild aus einer Nachricht als Datei ab:

```
<app>\data\bilder\<chatId>\<jjjj-mm-ttThh-mm-ss-sssZ>-<zufall>.png
```

Dazu kommt eine Zeile in `app\data\app.db`, Tabelle `bilder`: `id`, `chat_id`, `message_id`, `text_key` (Anfang des Nachrichtentexts), `datei`, `mime`, `name`, `ts`. Die Datei bleibt liegen, also ist das Bild auch nach einem Neustart der App noch da. Der Verlauf hängt das Bild beim Neuladen selbst wieder hinter die passende Nachricht (Funktion `bilderAnhaengen` in server/main.ts), weil Goose nur den Text speichert.

## Abruf
1. Dateien ansehen: `dir "<app>\data\bilder\<chatId>"`, dann mit bildblick bild_ansehen auswerten. Der Pfad steht auch in der Liste unten als `pfad`.
2. Liste je Chat, mit Pfad und URL: `GET http://127.0.0.1:4777/api/bilder/<chatId>` mit Kopf `x-token: <appToken>`.
3. Einzelnes Bild: `GET /api/bilder/<chatId>/<datei>?token=<appToken>`. Der Token darf als Abfragewert kommen, damit `<img>`-Tags laden.
4. Token und Chat-IDs: `select value from settings where key = 'appToken'` und `select id, title from chats where deleted_at is null order by created desc` in app\data\app.db (nur lesend öffnen).

Im Verlauf selbst steht ein Bild als Ereignis `content.type === 'image'` mit `content.url` (und bei kleinen Bildern zusätzlich `content.data` als base64). Beim Ansehen also `content.url` nehmen, wenn vorhanden.

## Ältere Bilder (vor dem Umbau)
Bilder aus Nachrichten, die vor diesem Umbau geschickt wurden, liegen nur im Arbeitsspeicher der laufenden App. Dann:
1. `GET http://127.0.0.1:4777/api/chats/<id>` mit `x-token` und `origin: http://127.0.0.1:4777` (ohne Origin 403 «Origin nicht erlaubt»).
2. In `events` die Einträge mit `content.type === 'image'` nehmen, `content.data` ist base64.
3. base64 nach `%TEMP%\chatbild-<zeitstempel>.png` schreiben und ansehen. Das Skript `scripts/chatbild.mjs` macht das für alle letzten Chats.

## Grenzen
- Ohne laufende App und ohne Datei ist ein sehr altes Bild verloren. Der Umbau hilft nur für Nachrichten ab dem Einspielen.
- Beim Löschen eines Chats verschwinden die Zeilen; die Dateien im Ordner bleiben liegen.
- Große Screenshots gehen jetzt auch (kein 1,5-Millionen-Zeichen-Limit mehr für die Anzeige), weil die Datei maßgeblich ist.
- Für die Optikprüfung ist ein Ausschnitt besser als das Vollbild.
