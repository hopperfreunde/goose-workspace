---
name: "tiefenlauf-protokoll"
description: "Erkenntnisse aus einem Tiefenlauf (Deep Architecture) festhalten, auswerten und in Verbesserungen überführen: Kennzahlen je Lauf, Ereignisse mit Symptom und Wirkung, Auswertung am Morgen und der Weg zurück in Rezepte, Grenzen und Skills. Immer nutzen, wenn ein Lauf beendet ist oder abgebrochen wurde, wenn es heißt «was hat der Lauf gebracht», «Lauf auswerten», «Testverfahren verbessern» oder «Erkenntnisse festhalten»."
---

# Tiefenlauf protokollieren und das Verfahren verbessern

Ein Tiefenlauf kostet Geld und Stunden. Der Gewinn entsteht nicht im Lauf, sondern danach: Man weiß, wo das Rezept hakt. Ohne Protokoll wiederholt man denselben Fehler mit dem nächsten Vorhaben.

## 1. Drei Dateien, drei Zwecke

Alle drei liegen in `<Arbeitsordner>/_protokolle\`, nicht im Projektordner — dort würden sie den Merge blockieren.

`nacht-<stempel>.log` enthält eine Zeile je Runde: Uhrzeit, Laufzustand, Notiz, offene Vorhaben, Paketzählung, Alter des Protokolls. Dazu jede Entscheidung des Wächters. Diese Datei beantwortet «wann ist was passiert».

`erkenntnisse-<stempel>.md` enthält je Ereignis einen Block: Symptom, Beleg, Griff, Wirkung. Der Wächter schreibt sie selbst, sobald er eingreift. Sie beantwortet «was hat geholfen».

`bericht-<stempel>.md` ist die Zusammenfassung am Ende: Grund des Endes, Zahl der Runden und Eingriffe, letzter Zustand, offene Vorhaben.

Wer von Hand protokolliert (Lauf ohne Wächter), legt dieselben drei Dateien an. Ein Lauf ohne diese drei Dateien ist kein Test, sondern nur Arbeit.

## 2. Was ein Eintrag enthalten muss

Ein Eintrag ohne Beleg ist wertlos. Jeder Block trägt fünf Zeilen:

- **Symptom** — was zu sehen war, in einem Satz, mit Zahl: «Paket P2 seit 34 Minuten IN_ARBEIT, Protokoll 31 Minuten alt».
- **Beleg** — wo es steht: `plan/state.json`, letzte Zeilen aus `plan/lauf/<id>.log`, Rückgabewert eines Aufrufs. Immer mit Zeilenanfang, damit man es wiederfindet.
- **Ursache** — was tatsächlich dahintersteckte, oder ausdrücklich «unbekannt, Verdacht: …». Ein Verdacht wird als Verdacht geschrieben, nie als Befund.
- **Griff** — was getan wurde, notfalls «nichts».
- **Wirkung** — was danach geschah, mit Zeitangabe: «nach 6 Minuten lief P3». Blieb die Wirkung aus, gehört auch das hin.

Zwei Erkenntnisse zum selben Thema werden zusammengefasst, sobald sie sich wiederholen. Aus «Stille trat dreimal auf» wird eine Zeile mit drei Belegen, keine drei Blöcke.

## 3. Die vier Kennzahlen

Nach jedem Lauf, ob gelungen oder nicht, aus `plan/state.json` und dem Protokoll ablesen:

1. **Umsetzerläufe je erledigtem Paket** — eins ist gut, mehr als zwei heißt unklare Pakete.
2. **Widersprüche des Prüfers** — jeder kostet eine Revision; gehäufte Widersprüche an einem Paket heißen meist unprüfbare Abnahmekriterien.
3. **Rückfragen an den Nutzer** — jede hält den Lauf an. Mehr als eine je zwei Pakete ist zu viel.
4. **Zeit von Start bis Abschluss** — getrennt nach Planen, Umsetzen, Prüfen, Zusammenführen. Nur so sieht man, welcher Schritt der teure ist.

Dazu zwei Hilfszahlen, die Fehldiagnosen verhindern: wie oft der Wächter eingreifen musste und wie viele Läufe ohne erledigtes Paket vergingen (`laeufe_seit_fortschritt`).

## 4. Auswerten am Morgen, in fünf Schritten

Zuerst den Bericht lesen, dann die Erkenntnisdatei, dann nur die betroffenen Stellen im Protokoll. Nicht das ganze Protokoll lesen; es hat Hunderttausende Zeichen.

Dann in dieser Reihenfolge fragen: Kam der Lauf überhaupt in Gang, und wenn nicht, woran lag es — Stopplinie, unfertiger Auftrag, fehlende Bausteine? Hat der Planer brauchbare Pakete geliefert, oder waren sie zu groß, zu klein oder voneinander abhängig? Hat der Umsetzer die Abnahme verstanden, oder scheiterte er an der Formulierung? Und erst zuletzt: lag es am Modell?

Die Reihenfolge ist wichtig, weil fast alle Fehlschläge in den ersten beiden Fragen stecken. Wer mit «das Modell ist zu schwach» anfängt, ändert das Teuerste zuerst.

## 5. Wohin die Erkenntnis fließt

Jede Erkenntnis gehört an genau eine Stelle, sonst verpufft sie:

- **Rezepttexte** (`subrecipes/*.yaml`, Auftrag in `plan/lauf/<id>.md`) — wenn Pakete zu groß waren oder der Umsetzer die Abnahme nicht verstand. Das ist der wirksamste Ort.
- **Grenzen in `config.json`** — `pruefer_ab_diff_zeilen`, `max_umsetzer_laeufe`, `stillstand_nach_laeufen`, `befehl_timeout_sek`. Zu kleine Werte erzeugen Abbrüche, zu große lassen einen Lauf stundenlang irren.
- **Dieses Skill und `tiefenlauf-test`** — wenn der Fehler im Verfahren lag, nicht im Rezept: falscher Ordner, fehlende Vorprüfung, zu früher Abbruch.
- **Vorhabenliste** — wenn der Fehler im Vorhaben selbst lag: unprüfbare Kriterien, unklarer Umfang. Dann als neues Vorhaben «Abnahmekriterien schärfen» eintragen, nicht stillschweigend ändern.

Nach jeder Änderung am Rezept gilt: Der nächste Lauf ist der Beweis. Eine Änderung ohne folgenden Lauf ist eine Vermutung mit Datum.

## 6. Regeln

Nichts beschönigen. Ein Lauf, der nur mit vier Eingriffen durchkam, ist kein Erfolg, sondern ein Befund. Zahlen statt Adjektive, Belege statt Erinnerungen. Und: Der Bericht an den Nutzer bleibt kurz — vier Sätze, danach die Zahlen, dann die eine Änderung, die daraus folgt.
