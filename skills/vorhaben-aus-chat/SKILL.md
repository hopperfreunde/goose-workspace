---
name: vorhaben-aus-chat
description: Eine Änderung, die ein Chat in einem Goose-Weboberflächen-Projekt selbst gemacht und committet hat (ohne Einschätzung, ohne Vorhabenliste), als markiertes «Direktvorhaben» in die Abnahme melden und für den Hauptzweig vormerken. Immer nutzen, wenn du in einem Projektchat (auch in einem Unterchat mit eigenem Zweig chat/<id>) Dateien geändert und committet hast, wenn der Nutzer «meld das der Abnahme», «für den Hauptzweig vormerken» oder «trag das als Vorhaben ein» sagt, oder wenn eine Änderung eingespielt wurde, ohne dass es dazu ein Vorhaben gibt.
---

# Vorhaben aus dem Chat melden

Änderungen, die direkt im Chat entstehen, laufen nicht über Einschätzer und Vorhabenliste. Damit sie in der Abnahme nicht untergehen, meldest du sie nach dem Commit selbst. Es entsteht ein Vorhaben mit kleiner Markierung «aus dem Chat», kurzem Text, Commit und Zweig. Es steht sofort als umgesetzt in der Abnahme und ist für den Hauptzweig vorgemerkt.

## Wann melden

Nach jedem Commit mit einer Änderung, die der Nutzer behalten soll. Eine Meldung je zusammenhängender Änderung, nicht je Commit. Nicht melden: reine Nachfragen, Experimente ohne Commit, Änderungen, die schon als Vorhaben (Nr.) in der Liste stehen, und Änderungen in plan/ oder .goosehints.

## Ablauf

1. Änderung committen (im Arbeitsordner des Chats, bei einem Unterchat also im Ordner `<projekt>.wt\chat-<id>`).
2. Titel und Text überlegen. Titel: höchstens ein knapper Satz, was der Nutzer jetzt hat. Text: zwei bis vier Sätze in Alltagssprache, was sich ändert und woran man es sieht.
3. Melden, im Arbeitsordner des Chats:

`node "<app-Ordner>\tools\vorhaben-direkt.mjs" --titel "…" --text "…"`

Den genauen Pfad nennt die .goosehints des Projekts (Zeile «Direktvorhaben»). Optionen: `--art fehler` bei einer Fehlerbehebung, `--bereich "…"`, `--commit <hash>` (sonst der letzte Commit), `--eingespielt` (die Änderung läuft schon in der laufenden App), `--probe` (Trockenlauf, sendet nichts).

4. Die Ausgabe nennt die Nummer. Dem Nutzer in einem Satz sagen: «Als Nr. N in der Abnahme gemeldet, für den Hauptzweig vorgemerkt.»

## Was die App daraus macht

- Das Projekt wird aus dem Ordner erkannt, auch aus einem Chat-Arbeitsordner.
- Das Vorhaben hat den Stand «umgesetzt», trägt die Markierung «aus dem Chat» und ist übernommen (für den Hauptzweig vorgemerkt) oder bei `--eingespielt` eingespielt und wartet auf «Passt».
- Läuft die Änderung in einem Unterchat-Zweig `chat/<id>`, merkt sich das Vorhaben diesen Zweig. Beim gemeinsamen Einspielen in der Abnahme wird er in den Hauptzweig gemerged. Auf dem Hauptzweig selbst ist nichts zu mergen, das Vorhaben wird nur vermerkt.
- Derselbe Commit lässt sich nicht zweimal melden. Der Nutzer kann ein Direktvorhaben wie jedes andere mit «Passt» abnehmen oder als Revision zurück in die Liste geben.

## Regeln

- Nichts in plan/vorhaben.json, plan/vorhaben/ oder plan/ideen.json schreiben. Immer das Skript oder die Route `POST /api/projects/<id>/plan/direkt` benutzen.
- Neue Ideen oder Aufgaben, die noch nicht gemacht sind, gehören weiterhin in einen ```vorhaben-Block. Das Direktvorhaben ist nur für bereits Erledigtes.
- Einspielen in die laufende App nur auf ausdrückliche Bestätigung und über den Skill einspielen-verzoegert. Das Melden allein spielt nichts ein.
- Schlägt das Skript fehl (Token, App nicht erreichbar), dem Nutzer den Fehler nennen und nicht auf Dateien ausweichen.
