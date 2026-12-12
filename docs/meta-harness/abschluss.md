# Abschlussbericht Meta-Harness

## Was gebaut wurde

**Aufgabe 0 (Befunde, `8eaa3b9`).** Zehn Fragen zum bestehenden Code wurden beantwortet und in `docs/meta-harness/befunde.md` festgehalten, darunter wo der Läufercode liegt, wie die gespeicherten Datensätze aussehen und dass der Stillewächter im Prüfstand nicht vorkommt.

**Aufgabe 1 (Fehlerklassen, `210135c`).** Jeder Versuch wird vor der Bewertung als INFRA, UNKLAR oder MODELL eingeordnet; Infrastrukturfehler werden bis zu zweimal mit 20 und 60 Sekunden Pause wiederholt und danach als nicht gewertet geführt, statt als Fehlschlag zu zählen.

**Aufgabe 2 (Modellstand, `c8de8f4`).** Jeder Lauf trägt den Stand seiner Modelle als Zeichenkette `<rolle>:<modell1>+<modell2>`, und nur Läufe mit gleichem Stand dürfen als Erfolgsquote verglichen werden; fehlt die Angabe, gilt der Lauf als `unbekannt`.

**Aufgabe 3 (Gleich zu gleich messen, `1d58d6e`).** Modellstand und Fehlerklasse sind in Prüfstand, Versuchsgedächtnis und Wirkungsmessung eingebaut, und alte Zeilen ohne diese Felder bleiben gültig.

**Aufgabe 4 (Schleifenbremse, `4f45d19`).** Ein wiederholter Werkzeugaufruf mit gleicher Signatur warnt beim dritten Mal und bricht beim fünften ab; ein gleiches Ergebnis bei wechselnden Argumenten warnt beim vierten Mal und bricht beim achten ab.

**Aufgabe 5 (JSON-Reparatur, `7bc8c10`).** Eine Prüferantwort mit Codezaun, BOM, Kommas am Ende oder Text drumherum wird repariert gelesen, statt auf die Planer-Rolle zurückzufallen; unlösbare Fälle fallen wie bisher zurück.

**Aufgabe 6 (Abschlussgate, `9db853d`).** Der Läufer vergleicht die im Abschlussbericht behaupteten Dateien mit dem tatsächlichen Diff und gibt höchstens eine Korrektur, nie einen Abbruch.

**Aufgabe 7 (Umgebungsschnappschuss, `0e0f67d`).** Vor dem Lauf werden Git-Stand, Branch und Zeilenenden der Dateien erfasst, damit ein CRLF-Problem vorab im Prompt steht statt später als Fehlversuch.

**Aufgabe 8 (Verdrahtung, `20a4b38`).** Alle vier Gates hängen hinter Schaltern unter dem Einstellungsschlüssel `gates`; fehlt der Schlüssel, gelten alle als aus. Die Schleifenbremse läuft über einen Beobachter, der den Ereignispuffer im Takt des Stillewächters liest.

**Aufgabe 9 (Fehleranalyse, `61963a8`).** Das Skript `server/scripts/fehlerklassen.ts` liest die vorhandenen Läufe, ordnet jeden Fehlschlag einer Klasse zu und schreibt die Anteile nach `docs/meta-harness/messung.md`; es ruft kein Modell auf und ändert keine Daten.

## Abweichungen von diesem Dokument

Es war kein Testskript vorhanden; die Tests laufen mit `node --test <datei>`, und `tsx` brauchte nicht ergänzt zu werden, weil Node die Typen selbst entfernt. Der Stillewächter kommt im Prüfstand nicht vor, deshalb kann dort nie UNKLAR entstehen; das ist als Kommentar im Code vermerkt und keine Behauptung. Die Rolle im Modellstand wird aus dem LiteLLM-Protokoll abgeleitet, weil `usage.jsonl` keine Rolle führt. Für die Schleifenbremse gilt der Beobachterweg, weil der Rezeptlauf ein Kindprozess ist und seine Werkzeugaufrufe den Server nicht als Ereignisstrom erreichen; bei einem reinen Kindprozesslauf ohne Sitzung bleibt der Puffer leer und die Bremse meldet nichts. Wegen der Größensperre wurden zwei Teile ausgelagert: die Gate-Logik je Lauf nach `server/laeufer/gates/laufgates.ts` und das Zusammenführen nach bestandener Prüfung nach `server/laeufer/merge.ts`, beide verhaltensgleich. In der Fehleranalyse kommt die Klasse aus dem Text, weil kein Altlauf `fehlerklasse` oder `modellstand` speichert; dabei zählt eine 5xx-Zahl nur mit HTTP-Bezug, sonst hätte eine Testzahl «500» aus einem Beleg als Serverfehler gegolten.

## Ergebnis der Entscheidungsregel

Ausgewertet wurden 20 Fehlschläge: alle Altläufe tragen keinen Modellstand und bilden deshalb die eine Gruppe `unbekannt`, und je Modellstand zählen laut Auftrag höchstens die jüngsten 20, obwohl in den Ablagen 108 Fehlschläge liegen. Davon waren 0 mechanisch, also 0,0 Prozent; INFRA 0, UNKLAR 0, MODELL 20. Die Mindestzahl von acht Fehlschlägen je Modellstand ist erreicht, ein Hinweis auf zu wenig Daten ist daher nicht nötig – wohl aber der Vorbehalt, dass die Gruppe nur einen Ausschnitt der vorhandenen Läufe darstellt und keine Modellbesetzung kennt. Damit liegt der Anteil klar unter 25 Prozent, und der Bericht empfiehlt, es bei den Gates zu belassen und die Pakete aus Abschnitt 9 nicht zu bauen. Diesen Vorschlag spricht der Bericht aus; entschieden wird er von Chris.

## Prüfstand mit und ohne Gates

Aufgabe 10 wurde nicht ausgeführt, weil die Bedingung (b) des Auftrags zunächst nicht erfüllt war: für den Messknopf gab es keine abrufbare Kostenschätzung. Im Prüfstand stand nur der Satz, dass ein Lauf ein Vielfaches einer Stufe kostet, aber keine Zahl, die sich ins Protokoll schreiben ließe. Bedingung (a) wäre mit einem eigenen Messlauf erfüllbar, der den Abo-Stand leert, und Bedingung (c) ist erfüllt, weil kein Haltegrund vorliegt.

Auf Wunsch von Chris wurde die fehlende Schätzung am 12. Dezember nachgerüstet (Commit `e8616e1`): `server/pruefstand/kosten.ts` rechnet vor jedem der drei Messknöpfe aus, wie viele Läufe es werden und was sie voraussichtlich kosten. Die Tokens kommen als Median der bisherigen Läufe, zuerst aus derselben Kombination aus Aufgabe und Aufbau, sonst aus derselben Vorhabensgröße, sonst aus derselben Aufgabe. Der Preis je Token stammt aus dem Verbrauchsprotokoll, also aus tatsächlich abgerechneten Kosten; fehlt es, gilt der teuerste eingetragene Preis als Obergrenze, und die Anzeige sagt das auch. Gibt es für einen geplanten Lauf keine Erfahrung, steht dort, dass keine Schätzung möglich ist, statt einer erfundenen Zahl. Die Zahlen mit und ohne Gates fehlen trotzdem, denn eine Messung wurde ausdrücklich noch nicht gestartet; Bedingung (b) ist damit erfüllt, sobald jemand den Knopf drückt, und dann steht die Schätzung im Protokoll.

## Gate-Schalter

Zurzeit ist keiner der vier Schalter an. Der Einstellungsschlüssel `gates` ist in `data/app.db` gar nicht gesetzt, und das heißt im Code: `schleifenbremse`, `jsonReparatur`, `abschluss` und `schnappschuss` sind alle aus. Das entspricht der Soll-Vorgabe.

## Was nicht gebaut wurde

Nicht gebaut wurden die Pakete C, D, E1 und F aus Abschnitt 9 des Auftrags, die Rolle «Claude als Vorschlagender» (Weg 2) und die Vorgaben für spätere Pakete: die Auswahlregel aus gepoolter Quote, All-Pass-Rate und Eingabetokens, die Rohdatenablage unter `data/pruefstand/laeufe/`, der verdeckte Schwesterordner je Fehlerklasse mit Leckage-Audit und die erweiterte Leiter mit rund zwölf billigen Aufgaben. Ebenfalls nicht gebaut ist Aufgabe 10, aus dem oben genannten Grund. Damit endet die Arbeit hier; Chris entscheidet, ob und was als Nächstes kommt.
