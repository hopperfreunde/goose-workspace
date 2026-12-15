---
name: "chat-anlegen-rolle"
description: "In der Goose Weboberfläche eigenständig einen Chat anlegen und dabei das Modell bzw. die Rolle (Stufe schnell, mittel oder stark) wählen, dazu Titel setzen, Chat verschieben, anheften oder in einem eigenen Arbeitszweig starten. Immer nutzen, wenn der Nutzer sagt «leg einen neuen Chat an», «neuer Chat im Projekt», «Chat mit der Rolle Mitte», «nimm dafür das Modell schnell/stark», «Chat umbenennen oder verschieben» oder wenn eine Aufgabe einen eigenen, getrennt laufenden Chat braucht."
---

# Chat anlegen und die Rolle wählen

Die Weboberfläche legt Chats über ihre Schnittstelle an, nicht über die Goose-Kommandozeile. Wer einen Chat als Agent anlegt, muss drei Dinge wissen: welcher Ordner dahinter hängt, welche Rollen in einem Chat überhaupt wählbar sind, und dass die Sitzung erst kurz nach dem Anlegen entsteht.

## Was ein Chat ist

Ein Chat ist eine Goose-Sitzung in einem Ordner. Gehört er zu einem Projekt, arbeitet er im Ordner dieses Projekts; ein loser Chat arbeitet im Ordner `GooseProjekte\_lose`. Der Ordner bestimmt, welche Dateien der Agent sieht — ein Chat im falschen Ordner arbeitet an den falschen Dateien.

Neben normalen Chats gibt es zwei Sonderformen. Der **Arbeitsverlauf** eines Projekts ist der Chat, in dem die Vorhabenliste ihre Schritte zeigt; er hat keine Goose-Sitzung und nimmt keine Rolle an. **Vorhabenläufe** erscheinen als Chats mit dem Titel `Nr. 12 · …`; sie gehören fest zu ihrem Projekt.

## Rollen: was im Chat wählbar ist

Die Rollenliste kommt aus LiteLLM (`GET /api/rollen`) und trägt je Rolle eine Art:

- `frei` — die Stufen `rolle-schnell`, `rolle-mittel`, `rolle-stark` (Anzeige «schnell», «mittel», «stark»). Nur diese sind in einem Chat wählbar. `rolle-mittel` ist die vernünftige Vorgabe: sie denkt nach und ist bezahlbar.
- `rezept` — `rolle-planer`, `rolle-umsetzer`, `rolle-pruefer`, `rolle-einschaetzer`, `rolle-quickfix`, `rolle-standard`, `rolle-orchestrator`. Diese gehören zu Rezepten und lassen sich in einem normalen Chat **nicht** setzen.
- `frei` mit Sonderaufgabe — `rolle-vision` und `rolle-vision-gemini` für Bildmodelle.

Ohne eigene Wahl nimmt ein neuer Chat die Einstellung `chatModel.global`, und wenn die fehlt, `rolle-mittel`.

## Der Weg in vier Schritten

**1. Projekt bestimmen.** `GET /api/state` liefert `projects` mit Kennung, Name und Ordner. Der Name muss nicht eindeutig sein, die Kennung ist es. Ohne Projekt entsteht ein loser Chat; mit `folder` im Rumpf kann man ihn in einen beliebigen Ordner setzen.

**2. Chat anlegen.**

```
POST /api/chats
{ "projectId": "<kennung>", "title": "Tiefenlauf Nr. 1" }
```

Der Rumpf kennt vier weitere Felder: `recipe: true` legt einen Orchestrator-Rezeptchat an (je Projekt nur einer, sonst 409), `branch: true` legt einen eigenen Arbeitsordner `<projekt>.wt/chat-<id>` auf dem Zweig `chat/<id>` an, `folder` setzt bei losen Chats den Ordner, `title` den Namen. Die Antwort ist `201` mit `{ chat }`, darin eine neue Kennung, aber meist noch **keine** `session_id`: Goose legt Sitzungen in einer Warteschlange an.

**3. Auf die Sitzung warten.** `GET /api/chats/<id>` gibt `{ chat, events, live }`. Solange `chat.session_id` leer ist, ist der Chat noch nicht bereit; `live.error` sagt, wenn es schiefging. Typisch dauert das zwei bis zehn Sekunden. Einstellungen nimmt der Chat erst mit Sitzung an, vorher kommt `409` «Der Chat wird noch angelegt».

**4. Rolle setzen.**

```
POST /api/chats/<id>/config
{ "configId": "model", "value": "rolle-mittel" }
```

Danach gegenlesen: `GET /api/chats/<id>`, dort steht unter `live.configOptions` der Eintrag mit `id: "model"` und `currentValue`. Stimmt der Wert nicht überein, hat die Sitzung die Rolle abgelehnt.

Das Helferskript macht alle vier Schritte und prüft die Rolle zurück:

```
node scripts/chat-anlegen.mjs --projekt "Goose WebUI Entwicklung" --titel "Tiefenlauf Nr. 1" --rolle rolle-mittel
```

Mit `--probe` wird nur aufgelöst und geprüft, nichts angelegt. Mit `--zweig` bekommt der Chat einen eigenen Arbeitsordner und Zweig, mit `--rezept` einen Rezeptchat.

## Weitere Griffe am Chat

- **Umbenennen und anheften**: `PATCH /api/chats/<id>` mit `{ title }` oder `{ pinned: true }`. Der Titel wird auch in Goose umbenannt.
- **Nachricht senden**: `POST /api/chats/<id>/prompt` mit `{ text }`. Im Arbeitsverlauf landet die Nachricht stattdessen beim laufenden Vorhaben als Hinweis oder Antwort auf eine Rückfrage.
- **Verschieben**: `POST /api/chats/<id>/move` mit `{ projectId }`. Der Chat wechselt dabei auch den Arbeitsordner seiner Sitzung. Arbeitsverlauf und Vorhabenläufe lassen sich nicht verschieben, Rezeptchats nur mit `dropRecipe: true` (und verlieren das Rezept).
- **Löschen**: `DELETE /api/chats/<id>`; der letzte Chat eines Projekts reißt das Projekt mit.
- **Arbeitsverlauf öffnen**: `POST /api/projects/<id>/verlauf` legt ihn bei Bedarf an und liefert seine Kennung.

## Fallen aus der Praxis

- **Rezeptrollen im Chat** schlagen nicht laut fehl, sie werden von Goose ignoriert oder abgelehnt. Immer gegen `live.configOptions` prüfen.
- **Rolle setzen ändert die Vorgabe für neue Chats mit.** Bei einem normalen Chat schreibt die App den Wert zusätzlich nach `chatModel.global`. Wer nur einen einzelnen Chat umstellen will, muss das wissen; für Arbeitsverlauf, Vorhabenläufe und Rezeptchats passiert das nicht.
- **Anlegen ist asynchron.** Wer sofort eine Nachricht schickt, bekommt «Der Chat wird noch angelegt». Erst auf `session_id` warten, dann schreiben.
- **Der Ordner entscheidet, nicht der Projektname.** Ein Chat im Projekt «Goose WebUI Entwicklung» arbeitet in `app-dev`, egal wie das Projekt heißt.
- **Token nicht vergessen.** Jeder Aufruf braucht die Kopfzeile `x-token` mit der Einstellung `appToken` aus der App-Datenbank. Die laufende App hört auf 4777, der Entwicklungsstand auf 4791 — nimm den Stand, dessen Datenbank du meinst.
- **Nichts einspielen.** Einen Chat anzulegen ändert nur die Datenbank der App, keinen Code. Einspielen in die laufende Installation bleibt eine eigene Entscheidung des Nutzers.
