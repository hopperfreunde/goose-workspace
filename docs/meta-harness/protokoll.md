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
| 2026-12-12 | Aufgabe 6: Abschlussgate | fertig | 9db853d | eine Auslegung: nur Sätze mit Änderungsverb gelten als Behauptung, verneinte Sätze und bloße Beispiele lösen nichts aus |
| 2026-12-12 | Aufgabe 7: Umgebungsschnappschuss | fertig | 0e0f67d | eine Auslegung: ein Fehler im Schnappschuss darf den Lauf nicht aufhalten, der Vorspann bleibt dann unverändert |
| 2026-12-12 | Aufgabe 8: Verdrahtung hinter Schaltern | fertig | 20a4b38 | Auslegungen siehe unten |

## Auslegungen zu Aufgabe 8

1. **Welcher Weg für die Schleifenbremse gilt: der Beobachter, nicht der Ereignisstrom.** Der Rezeptlauf startet
   Goose als Kindprozess (`goose run --recipe … -q`). Dessen Werkzeugaufrufe erreichen den Server nicht als
   Ereignisstrom; `l.events` füllt sich nur bei Sitzungen, die der Server selbst führt (Befund 2). Der Beobachter
   (`server/laeufer/gates/beobachter.ts`) liest deshalb im Takt des Stillewächters (alle 10 Sekunden) den
   Ereignispuffer des Arbeitsverlaufs und erzeugt daraus `Werkzeugereignis`-Objekte. Grenze, ehrlich benannt: Für
   einen reinen Kindprozesslauf ohne Sitzung im Server bleibt der Puffer leer, dann meldet die Bremse nichts.
2. **Abbruch statt Warnung.** Der Stillewächter hat dafür ein Feld `abbruch` bekommen (`server/ablauf.ts`): liefert es
   einen Grund, wird der Schritt wie bei der Stille beendet, und `Res.abbruch` trägt den Grund. Im Läufer endet der
   Lauf dann mit „Schleifenbremse (Abbruchart schleife)"; gewertet wird das als Modellfehler, nicht als Infrastruktur.
3. **Kein Abbruch durch das Abschlussgate.** Es gibt höchstens eine Korrektur je Lauf, über den vorhandenen
   Nachbesserungsweg. Ohne Bericht oder ohne Behauptung passiert nichts.
4. **Ein Lesezeitpunkt je Lauf.** Die Schalter werden einmal beim Start des Direktlaufs gelesen; ein Umschalten mitten
   im Lauf wirkt erst beim nächsten.
5. **Zwei neue Dateien wegen der Größensperre.** Die Gate-Logik je Lauf liegt in `gates/laufgates.ts`, das
   Zusammenführen nach bestandener Prüfung in `laeufer/merge.ts` (verhaltensgleich ausgelagert). `runner.ts` bleibt
   damit bei 600 Zeilen, der Sperre entsprechend.
6. **Prüflauf.** `npx tsc --noEmit` sauber; `node --test server/test/*.test.ts` 79 Tests grün, darunter der Beweis,
   dass bei ausgeschaltetem Gate die Gate-Funktion nicht aufgerufen wird, und ein echter Prozessabbruch durch die
   Schleifenbremse (rund 10 Sekunden Laufzeit). `node tools/groesse.mjs` meldet nur noch die bekannte Altlast
   `server/main.ts` (1915 Zeilen bei Grenze 1889), unabhängig von dieser Aufgabe.
| 2026-12-12 | Aufgabe 9: Rückblickende Fehleranalyse | fertig | 61963a8 | Auslegungen siehe unten |

## Auslegungen zu Aufgabe 9

1. **Woher die Fehlschläge kommen.** Gelesen werden `data/pruefstand/laeufe.jsonl` (je gescheitertem Ergebnis ein
   Fehlschlag) und `data/pruefstand/versuche.jsonl` sowie `plan/leiter.jsonl` des übergebenen Projekts, soweit
   vorhanden. Die Umsetzerläufe aus `plan/leiter.jsonl` tragen keinen Belegtext; sie zählen deshalb als Modellfehler
   ohne mechanisches Kennzeichen.
2. **Klasse ohne gespeicherte Klasse.** Kein Altlauf führt `modellstand` oder `fehlerklasse`; die Einordnung kommt
   daher aus dem Text. `429` gilt für sich, eine 5xx Zahl nur mit HTTP Bezug – sonst wurde eine Testzahl «500» aus
   einem Beleg fälschlich als Serverfehler gelesen (beim ersten Lauf genau so passiert, danach geschärft).
3. **Ein Modellstand, zwanzig Fehlschläge.** Alle Altläufe gelten als `unbekannt` und bilden damit eine Gruppe. Die
   vorgeschriebene Grenze von zwanzig je Modellstand greift, von 108 Fehlschlägen in den Ablagen werden die jüngsten
   20 ausgewertet. Ergebnis: 0 mechanisch (0,0 Prozent); die Gruppe liegt mit 20 über der Mindestzahl von 8, ist aber
   nur ein Ausschnitt. Das ist der Stand vor Aufgabe 10 und keine Aussage über die Gates.
4. **Prüflauf.** `npx tsc --noEmit` sauber; `node --test server/test/*.test.ts` 85 Tests grün (6 davon neu);
   `node --test tools/*.test.mjs` nur die bekannte Altlast `server/main.ts` rot (1915 Zeilen bei Grenze 1889).
| 2026-12-12 | Aufgabe 10: Prüfstand mit und ohne Gates | übersprungen | – | Bedingung (b) fehlt: keine abrufbare Kostenschätzung für den Messknopf (`web/src/Pruefstand.tsx` nennt keine Zahl, `server/pruefstand/` rechnet keine). Bedingung (a) wäre erfüllbar, (c) erfüllt. Ohne Schätzung keine 24 Läufe auf Kosten des Nutzers |
| 2026-12-12 | Aufgabe 11: Abschlussbericht | fertig | 655415b | Empfehlung nach Entscheidungsregel: 0,0 Prozent mechanisch, also Gates beibehalten und keine weiteren Pakete bauen |
| 2026-12-12 | Nachtrag: Kostenschätzung für den Messknopf | fertig | e8616e1 | Aufgabe 10 bleibt ungemessen; Bedingung (b) ist mit `server/pruefstand/kosten.ts` erfüllt (Median der bisherigen Läufe, Preis aus dem Verbrauchsprotokoll, sonst Obergrenze). `npx tsc --noEmit` sauber, 92 Servertests grün (7 neu), `node --test tools/*.test.mjs` nur die bekannte Altlast `server/main.ts` rot, `npm run build` ohne Fehler. In der Entwicklungsumgebung kein Verbrauchsprotokoll, dort steht «ein Preis ist nicht eingetragen» |
