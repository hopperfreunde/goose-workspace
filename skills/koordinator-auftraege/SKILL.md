---
name: "koordinator-auftraege"
description: "Wie der Koordinator Aufträge und Beschreibungen an seine Chats übergibt: lange Aufträge als Paketdatei im Projekt (eine je Paket, maßgeblich statt der Chat-Nachricht), im Chat nur drei funktionelle Sätze, keine Befehlskette und kein Nachdenken im Chat. Immer nutzen, wenn ein Koordinator einen Chat startet (chat_starten), eine Nachricht schickt (nachricht_senden), eine Nachbesserung verlangt, einen Auftrag an mehrere Chats verteilt oder wenn es heißt «der Koordinator schickt zu viel mit», «zu lange Nachrichten im Chat», «Auftrag zu groß»."
---

# Aufträge übergeben: Datei statt Roman

Ein Chat mit einem Subchat ist ein Arbeitsblatt, kein Notizbuch. Was ein Chat wissen muss, steht in einer Datei im
Projekt; im Chat stehen nur die Sätze, die eine Entscheidung oder einen Handgriff auslösen.

## Die eine Regel

**Der Auftrag gehört in eine Datei, der Chat bekommt den Verweis.** Ausnahmen gibt es nur für Kleinigkeiten
(bis etwa acht Zeilen, ein einziger Handgriff, keine Abnahmekriterien). Mehr als das wird immer eine Datei.

Die Datei ist maßgeblich, die Nachricht nur der Wegweiser. Widersprechen sich beide, gilt die Datei – und du
korrigierst sie, statt in der Nachricht etwas anderes zu behaupten. Je Paket genau eine Datei: beim Nachbessern
wird dieselbe Datei geändert, nicht eine zweite daneben gelegt.

## Klein oder groß

| Lage | Was du tust |
| --- | --- |
| Ein Handgriff, ein Satz Ziel, nichts zu prüfen | direkt in `chat_starten` (oder `nachricht_senden`), höchstens acht Zeilen |
| Mehrere Schritte, Abnahmekriterien, Nachschlagewerk | Paketdatei anlegen (eine je Paket), im Chat drei Sätze |
| Nachbesserung an einem laufenden Chat | nur der fehlende Punkt, zwei bis fünf Sätze, Verweis auf dieselbe Datei |
| Auftrag an drei Chats verteilt | eine Datei je Chat, gemeinsamer Teil einmal in `plan/` und nur verweisen |

## Die Paketdatei (Wegwerfplan)

Ort und Name: `<projekt>/auftraege/JJJJ-MM-TT_<thema>.md` (Ordner anlegen, wenn er fehlt).
Sie wird mitcommittet, damit der Auftrag nachvollziehbar bleibt.

Der Name «Wegwerfplan» täuscht ein wenig: solange das Paket läuft, ist die Datei nicht wegwerfbar, sondern der
geltende Stand des Auftrags. Der Chat trägt dort seinen Fortschritt ein, du besserst dort nach. Wegwerfbar wird
sie erst am Ende, dann nach `plan/` überführen oder löschen.

Je Paket eine Datei. Ein weiterer Auftrag zum selben Thema ändert die vorhandene Datei; eine neue Datei gibt es
nur für ein neues Paket.

Aufbau, nicht mehr als nötig:

```md
# Auftrag: <Thema>

## Ziel
Zwei bis vier Sätze: was am Ende anders ist als jetzt.

## Stand vorher
Nur was der Chat wissen muss, um nicht doppelt zu arbeiten: was schon läuft, was gemessen wurde, was offen ist.

## Schritte
1. …
2. …

## Abnahmekriterien
- prüfbar, nicht «schön»: Messwert, Test, sichtbares Verhalten

## Nicht
Was ausdrücklich nicht dazugehört.
```

## Die drei Sätze im Chat

Vorlage für `chat_starten` (oder `nachricht_senden`), wörtlich so kurz:

> Lies `auftraege/2026-12-14_figur-pakete.md`. Arbeite die Abschnitte der Reihe nach ab, ein Commit je
> Abschnitt. Trage den Stand am Ende in die Paketdatei ein und melde in fünf Zeilen, was fertig ist.

Mehr nicht. Ziel, Registereintrag und Plandokumente hängt der Server selbst an den Startauftrag; du musst
sie nicht abschreiben und nicht wiederholen.

## Nachbessern

Nur der Punkt, der fehlt, in zwei bis fünf Sätzen, mit Verweis:

> Abschnitt 3 ist nicht erfüllt: die Figur bleibt beim Sprung in der Wand hängen. Miss die Kollision wie in
> der Datei beschrieben und behebe sie. Der Rest bleibt. Stand danach in die Datei eintragen.

Keine Wiederholung des ganzen Auftrags, keine Aufzählung dessen, was schon passt, keine Vorgeschichte.

## Anstoßen nie als Kurzbefehl

Ein Anstoß wie «arbeite weiter wie beauftragt» ist gefährlich. Der Chat hält seinen Auftrag nicht verlässlich
im Gedächtnis; ist die Nachricht leer, erfindet er Arbeit – er liest irgendwelche Dateien im Projekt, die zum
Thema passen könnten, und berichtet über eine fremde Aufgabe. Genau das ist schon passiert.

Ein Anstoß ist deshalb ein winziger Auftrag, kein Zuruf. Drei Sätze:

1. Was jetzt zu tun ist, im Klartext, nicht als Verweis auf früher Gesagtes.
2. Wo es steht, falls es ausführlich ist (Pfad und Abschnitt).
3. Woran man erkennt, dass es fertig ist – steht das schon in der Datei, genügt «Abnahmekriterien wie in
   Abschnitt 4».

> Abschnitt 3 der Datei auftraege/2026-12-14_figur-pakete.md ist noch offen: die Kollision beim Sprung.
> Miss wie dort beschrieben und behebe sie. Fertig ist es, wenn das Prüfskript ohne Fehler durchläuft.

Kurz bleiben heißt: kein Verlauf, keine Vorgeschichte, keine Ermutigung – aber nie so kurz, dass der Chat
raten muss, worum es geht.

## Verbote

- **Kein Anstoß ohne Auftrag.** «Weiter», «mach wie besprochen», «arbeite weiter» ist keine Nachricht, sondern
  eine Einladung zum Erfinden. Siehe oben.
- **Keine Befehlskette.** Nicht den bisherigen Verlauf, nicht den ganzen Plan, nicht alle früheren Aufträge
  erneut mitschicken. Der Chat kann lesen; gib ihm den Pfad.
- **Kein Nachdenken über mehrere Nachrichten.** Eine Erwägung ist ein Satz, dann handelst du. Wer eine Frage
  zu klären hat, stellt sie in einer Nachricht mit zwei Möglichkeiten.
- **Keine Zwischenmeldungen an Unterchats.** Sie brauchen keine Ermutigung und keine Lagebilder; sie sollen
  arbeiten und am Ende berichten.
- **Keine Romane im Register.** Ein Registereintrag ist eine Zeile Titel plus zwei bis fünf Sätze. Die
  Ausführung steht in der Paketdatei.
- **Keine Plandokumente auf Vorrat.** Ein bis zwei Dateien, die der Chat wirklich braucht. Der Server kappt
  bei 8.000 Zeichen; verlass dich nicht darauf, sondern wähle aus.

## Prüfliste vor dem Absenden

1. Steht im Chat nur, was der Chat sofort tun soll?
2. Steht alles Ausführliche in einer Datei mit Pfad?
3. Ist die Nachricht kürzer als die Hälfte der Datei, auf die sie zeigt?
4. Ist jedem Schritt ein Abnahmekriterium zugeordnet?
5. Würde Chris beim Mitlesen verstehen, was passiert, ohne nachzufragen?

Wenn eine Antwort «nein» ist, kürze weiter oder lege die Datei an.
