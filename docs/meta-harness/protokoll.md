# Protokoll der Umsetzung (Meta-Harness)

| Datum | Aufgabe | Ergebnis | Commit | Abweichungen |
|---|---|---|---|---|
| 2026-12-12 | Aufgabe 0: Befunde schreiben | fertig | 8eaa3b9 | keine Haltebedingung; `usage.jsonl` führt keine Rolle (nur `model`), siehe Befund 5 |
| 2026-12-12 | Aufgabe 1: Fehlerklassen und Wiederholung | fertig | 210135c | kein Testskript in `package.json`; Tests laufen direkt mit `node --test <datei>` (Node 24 mit Typentfernung, `tsx` nicht nötig). `tools/groesse.test.mjs` ist schon vor dieser Aufgabe rot: `server/main.ts` 1915 Zeilen bei Altlast-Grenze 1889 |
| 2026-12-12 | Aufgabe 2: Modellstand | fertig | c8de8f4 | keine |
| 2026-12-12 | Aufgabe 3: Gleich zu gleich messen | fertig | 1d58d6e | siehe unten |

## Abweichungen und Befunde zu Aufgabe 3

1. **Stillewächter im Prüfstand.** Der Prüfstand unterscheidet keinen Stillewächter-Abbruch (Befund 9). `klasse()`
   setzt deshalb `pruefbefehlExit = 1`; damit kommt dort nur INFRA (kein Modellaufruf, leere Antwort) oder MODELL
   vor, nie UNKLAR. Das ist eine Lücke im Prüfstand, keine Behauptung im Code, und steht als Kommentar dort.
2. **Rolle im Modellstand.** `usage.jsonl` führt keine Rolle. Der Modellstand eines Prüfstand-Versuchs nennt deshalb
   die Rolle mit den meisten Aufrufen im Zeitfenster und alle Modelle, die in dieser Rolle geantwortet haben; sprang
   ein Ausweichmodell ein, stehen zwei Namen darin (wie im Beispiel des Auftrags `rolle-umsetzer:a+b`).
3. **Belegkasten.** Als Belegkasten gilt `versuche.hinweis()`, die Liste der letzten Versuche, die der Hüter beim
   Entwerfen liest. Infrastrukturfehler bleiben daraus weg, unklare erscheinen mit dem Zusatz «unklar».
4. **Alte Zeilen ohne Modellstand.** Sie werden nie mit einer bekannten Modellbesetzung verglichen, wohl aber unter
   ihresgleichen. Ohne diese Ausnahme wäre der gesamte Altbestand unbrauchbar, und `tools/hueter.test.mjs` (arbeitet
   mit Läufen ohne Standangabe) fiele aus – gegen Review Focus 5.
5. **Wiederholung im Prüfstand.** Wiederholt wird der ganze Paketlauf einer Aufgabe (Sandkasten wird neu angelegt).
   Die Zeile für den Aufbau (`server/aufbau.ts`) entsteht dabei je Versuch; bei einem wiederholten Infrastrukturfehler
   steht sie damit zweimal in der Datei. Bewusst in Kauf genommen: INFRA ist selten, und die Zeile beschreibt einen
   echten Versuch.
6. **Zahlenstellschraube.** Auch die Bewertung einer gedrehten Zahl vergleicht jetzt nur gleichen Modellstand. Der
   Hüter meldet dort keinen Profilwechsel, sondern fällt auf die gespeicherte Quote vor der Änderung zurück.
7. **Prüflauf.** `npx tsc --noEmit` sauber; `node --test server/test/*.test.ts` 22 Tests grün; `node --test
   tools/*.test.mjs` 87 von 88 grün. Der eine Fehlschlag ist die bekannte Altlast `server/main.ts` (1915 Zeilen bei
   Grenze 1889), unabhängig von dieser Aufgabe.
| 2026-12-12 | Aufgabe 4: Schleifenbremse | fertig | b020fb4 | eine Auslegung: nur fehlerhafte Aufrufe zählen in die Schwellen (Erfolge haben eine eigene Signatur, damit «wiederhole das nicht» nicht auf normaler Arbeit anschlägt) |
| 2026-12-12 | Aufgabe 5: JSON Reparatur | fertig | 0ae807f | Reparaturen werden schrittweise angewandt und nach jeder Stufe erneut geparst; dadurch wird eine gültige Zeichenkette nie durch eine weitere Stufe beschädigt |
