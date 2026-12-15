# Fortschritt Endausbau – Stand und Koordinator

Stand: 13.12.2026, Beginn im Arbeitszweig `endausbau` (Worktree `<Arbeitsordner>/goose-workspace.wt/endausbau`), Basiscommit `c11e40a` (master).

## Erledigt (aus früheren Bauschritten)
- Bauschritt 1: Machbarkeit – Werkzeuge je Sitzung mit eigenem Bereich (abgenommen).
- Bauschritt 2: Register mit Erstbefüllung, Reiter Stand lesend, Zielzeile, Fenster mit Plan/Ankern (eingearbeitet auf master, Commit `ef0cce5` → `c11e40a`).

## Erledigt: Bauschritt 3 – Ideen festhalten, Einordnung durch Einschätzer, Eingang, verschieben, Zustände

### Ziel
- Einzelnes Eingabefeld im Reiter Stand (Idee, Frage, Auftrag) → Deutung (Idee / Frage / Auftrag), rückgängig machbar.
- Ideen landen in `plan/ideen.json` (bereits: `server/ideen.ts`).
- Einschätzer (`server/planner.ts`) ordnet ein: Thema, Welle, Gewicht, Vorhaben oder neue Etappe.
- Eingang: unsichere Eingaben sammeln, per Knopf einem Thema zuordnen oder ignorieren.
- Einträge im Register: Zustand ändern (Idee → geplant → inArbeit → wartet → abgenommen / zurückgestellt / verworfen / ersetzt), Gewicht setzen, Thema ändern, Ausführer reservieren.
- Drag&Drop in der Liste (Ziehen zwischen Gruppen, in Vorhaben, auf Chats/Koordinator).
- Buttons an Einträgen: „Im Chat“, „In Vorhaben“, „Abnehmen“, „Herausnehmen“, „Zurückstellen“, „Verwerfen“.

### Server (Prio 1)
- [x] `server/routen/register.ts`: POST/PATCH für Registereinträge anlegen, aktualisieren, löschen.
- [x] Reservierungslogik: `ausfuehrer` wird vom Server vergeben, zweite Zuweisung wird abgelehnt.
- [x] Eingang-Route: `/api/projects/<id>/register/eingang` für unsichere Eingaben.
- [x] Ideen-Integration: Eingabe → `ideen.add()` → optional Einschätzer → Register-Eintrag.

### Frontend (Prio 1)
- [x] `Stand.tsx`: Eingabefeld oben (wie Entwurf), Deutung anzeigen, „Rückgängig“.
- [x] `Stand.tsx`: Buttons an Zeilen je nach Zustand (Im Chat / In Vorhaben / Abnehmen / Herausnehmen / Zurückstellen / Verwerfen).
- [x] `Stand.tsx`: Drag&Drop der Einträge (Grip-Symbol) zwischen Gruppen, in „Als Nächstes“ sortierbar.
- [x] `Stand.tsx`: Eingang-Bereich unter „Als Nächstes“ (falls Einträge da).
- [x] `standModel.ts`: Helfer für Buttons, Deutung, Drag-Typen.

### Test / Abnahme Bauschritt 3
- [x] Typprüfung: `npm run typecheck` (oder `tsc --noEmit`).
- [x] Testinstanz auf Port 8448 mit Kopie des Tamagotchi-Ordners starten, manueller Rauchtest: Eingabe → Idee erscheint → Zuordnung → Registereintrag → Zustand ändern → Buttons funktionieren.

### Ergebnis Bauschritt 3
- Eingabefeld oben deutet jede Eingabe; Frage → Trefferliste, Auftrag → Eintrag, Idee → Einschätzer oder Eingang.
- Rückgängig macht genau das, was die Eingabe angelegt hat.
- Liste mit drei Gruppen, Ziehen zwischen den Gruppen, Reihenfolge in «Als Nächstes» wird gespeichert.
- Buttons je Zustand: Abnehmen, Herausnehmen, Im Chat, In Vorhaben, Zurückstellen, Verwerfen.
- «Alles andere» mit Ansicht nach Zustand oder Thema und Filter für Thema und Welle.
- Geprüft: `npm run typecheck` grün, `npm run build` grün, `tools/register.test.mjs` bestanden,
  Rauchtest auf Port 8448 gegen die Kopie des Tamagotchi-Ordners (Eingabe, PATCH, Ordnung, Löschen).

---

## Erledigt: Bauschritt 4 – Koordinationsrahmen in der Seitenleiste
- Rahmen „Koordinator“ oben in der Seitenleiste, nur wenn das Projekt einen Koordinator hat.
- Darin der Koordinator-Chat und die Chats, die er leitet; die Zahl daneben zählt die Registereinträge,
  die er führt.
- Chat in den Rahmen ziehen → übergeben; × an einer Zeile löst ihn wieder.
- Projektmenü (Rechtsklick oder ⋯) → „Koordinator erstellen“ bzw. „Koordinator öffnen“;
  am Handy derselbe Menüeintrag, weil es dasselbe Menü ist.
- Geleitete Chats verschwinden aus ihrer Projektliste und aus „Angepinnt“/„Lose“, damit sie nur einmal stehen.
- Geprüft: `npm run typecheck` grün, `npm run build` grün, an der Testinstanz 8448
  (Koordinator anlegen liefert beim zweiten Mal denselben Chat, Übergeben trägt den Chat ein,
  sich selbst leiten wird mit 409 abgelehnt, Lösen nimmt ihn wieder heraus).

## Erledigt: Bauschritt 5 – Schreiben aus Eintrag in Chat
- Fenster mit zwei Reitern «Plan» und «Details», wie im Entwurf.
- Plan: links die Kapitelspalte (bei weniger als 540 Pixeln eine waagrechte Leiste oben), rechts der Text.
  Klick auf ein Kapitel rollt sanft an die Stelle und jeder Anker landet oben; beim Lesen wandert die
  Markierung mit. Die Spalte rollt allein, die Seite nicht.
- Details: Eintragstext und das verknüpfte Vorhaben mit Tor, Parkplatz, Abnahme und Slices.
- Unten ein Eingabefeld. Es schreibt in den Chat des Eintrags und stellt das gelesene Kapitel voran
  («Zu <Eintrag>, <Kapitel>: …»). Gibt es noch keinen Chat, wird einer mit eigenem Zweig angelegt und
  der Eintrag ihm übergeben. Über «Chat öffnen» springt die App in den Chat.
- Fragen an den Stand: dieselbe Deutung wie in Bauschritt 3; eine Frage liefert die passenden Einträge.
- Geprüft: `npm run typecheck` grün, `npm run build` grün, an der Testinstanz 8448
  (sieben Kapitel für Welle 8 mit gefundenen Stellen, PATCH des Ausführers, echte Nachricht an einen Chat
  mit Antwort des Modells).

## Erledigt: Bauschritt 6 – Koordinator liest und antwortet
- Der Koordinator-Chat bekommt beim Anlegen und bei jedem Öffnen einen eigenen Schlüssel mit der Rolle
  «koordinator». Die Rolle vergibt der Server, nicht der Aufrufer: nur der eingetragene Koordinator eines
  Projekts bekommt sie, ein gewöhnlicher Chat kann sich nicht dafür ausgeben.
- Der Werkzeugserver kennt mit `--rolle koordinator` vier weitere Werkzeuge: `stand_lesen` (Ziel, Register nach
  Gruppen, offene Aufträge, geleitete Chats), `anhalten`, `chat_starten` (folgt in Bauschritt 7), `an_chris_berichten`.
- Die Grenze wird bei jeder Anfrage frisch aus dem Projekt gelesen: eigener Chat und geleitete Chats. Ein fremder
  Chat ist weder in der Liste noch beschreibbar; ein gelöster oder gelöschter verschwindet sofort.
- Die `developer`-Erweiterung wird dem Koordinator beim Anhängen abgenommen (Terminal, Schreiben auf Platte weg).
  Andere Erweiterungen bleiben.
- Berichte an Chris liegen beim Projekt (die letzten 30), damit eine Frage nicht im Chatverlauf untergeht.
- Geprüft: `npm run typecheck` grün, `npm run build` grün, `tools/koordinator.test.mjs` 6 von 6 bestanden,
  an der Testinstanz 8448 mit echtem Modell: `stand_lesen` lieferte 14 Einträge «Als Nächstes» und das Ziel,
  `an_chris_berichten` hinterlegte die Meldung, `nachricht_senden` an einen fremden Chat wurde abgelehnt
  («Dieser Chat liegt nicht im Bereich dieses Schlüssels»), `anhalten` ebenso; ein gewöhnlicher Chat bekommt
  weiterhin nur seine zwei Werkzeuge und keinen Stand.

## Erledigt: Bauschritt 7 – Koordinator verteilt und startet Chats (Code fertig, Live-Probe offen)
- Freigabe: (in Bauschritt 9 wieder aufgehoben: heute entscheidet allein die Autonomiestufe) Chris gibt im Rahmen in der Seitenleiste frei (Knopf «Freigeben», darunter die Zahl offener Fragen).
  Das Ja liegt beim Projekt, gilt 30 Minuten und nur einmal (`freigabeVerbrauchen`), lässt sich mit «×» zurücknehmen.
  Ohne geltendes Ja antwortet `chat_starten` mit 409 und es entsteht kein Chat.
- `chat_starten` legt den Chat erst nach der Freigabe an: eigener Arbeitszweig `<projekt>.wt/chat-<id>` auf Zweig
  `chat/<id>` von HEAD, Titel aus dem Auftrag, sofort in den Rahmen übergeben, Eintrag reserviert (Ausführer Chat),
  erster Auftrag enthält Ziel aus `plan/ziel.md`, den Auftrag und die Bedingungen (ein Paket, ein Commit,
  nichts zusammenführen, nichts einspielen, keine Freigaben erteilen).
- Grenzen: höchstens drei gleichzeitig laufende Chats, höchstens zwei ungeprüfte Wellen (gezählt über die
  reservierten Einträge der geleiteten Chats). Beides wird mit 409 und Begründung abgelehnt.
- Stopp wirkt sofort: `anhalten` ruft denselben Abbruch wie der Stopp-Knopf im Chat (aus Bauschritt 6 geprüft).
- Geprüft: `npm run typecheck` grün, `npm run build` grün, `tools/koordinator.test.mjs` 9 von 9 (neu: Freigabe
  setzen/einlösen, abgelaufen, zurücknehmen), `tools/register.test.mjs` grün.
- Offen: der Start mit echtem Modell an der Testinstanz. Die laufende Instanz 8448 hat noch den Stand vor diesen
  Änderungen und wird auf Wunsch von Chris neu gestartet, nicht vom Agenten.

## Erledigt: Bauschritt 8 – Chronist, Wiedervorlage, Abnahmezettel, Anker (Code fertig, UI eingebunden)
- **Anker im Dokument** (`<!-- stand:w8e2 -->`): `server/registertext.ts` erkennt sie im Absatz und liefert die
  darüber stehende Überschrift (`absatz`, `ueberschriftVon`). Getestet.
- **Chronist** (`server/chronist.ts`): läuft gedrosselt (10 Min) beim Stand-Aufruf, ergänzt fehlende Verweise
  (`verknuepfen` mit Überschriften aus `plan/*.md`), meldet Verweise, die ins Leere zeigen (`ueberholt`), und
  offene Punkte, an denen sich lange nichts bewegt (`wiedervorlage`, Standard 7 Tage). Er verschiebt nichts;
  alle Änderungen landen im Register (versioniert) und sind damit rückgängig. Getestet (7 Tests grün).
- **Wiedervorlage im Stand** (`web/src/StandWiedervorlage.tsx`): über der Liste eine kompakte Zeile „Wiedervorlage · N“
  mit Chips pro Fund (Art: liegt/überholt/verknüpft). Klick öffnet den Eintrag. Geliefert in `Ansicht.vorschlaege`.
- **Abnahmezettel** (`server/zettel.ts` + Detailfenster Tab „Details“): nur bei `zustand === 'inArbeit'`, Punkte aus
  den offenen Schritten, Ort (Chat-Zweig / Vorhabenliste), verlinkte Textstellen. Im Fenster sichtbar.
- **Commitwache** (`server/commitwache.ts`) überwacht schon alle Chat-Zweige und den Hauptzweig der App.
  Neu: keine Änderungen nötig; es läuft bereits.
- **Stufe «bis zur Abnahme durcharbeiten»**: bewusst nicht gebaut, weil sie den Koordinator selbsttätig wiederholen
  lässt – dafür brauchen wir eine explizite Entscheidung von dir, ob und wie automatisiert das laufen darf.
- Geprüft: `npm run typecheck` grün, `npm run build` grün, alle drei Testsuiten (register, koordinator, chronist) grün.

## Erledigt: Bauschritt 9 – Schnitt im Chat, Autonomie in drei Stufen, keine Freigabe mehr
- **Schnitt statt neuer Chat**: Der Knopf im Chatkopf des Koordinators beendet einen Abschnitt im *selben* Chat.
  Alles bis dahin bleibt für Chris lesbar, geht aber nicht mehr ans Modell. Technisch: Verlauf nach
  `DATA/schnitte/<chatId>/<n>.json` ablegen, Sitzung exportieren, darin nur das Übergabeprotokoll als eine
  Nachricht setzen, importieren und den Chat auf die neue Sitzung umhängen (`schnittMachen` in `server/main.ts`).
  Der Chat behält Kennung, Titel und Werkzeugschlüssel; es entsteht kein zweiter Chat.
- **Protokoll nur für die Maschine**: Beim Laden wird die erste Nachricht der neuen Sitzung wieder weggenommen
  (`schnitt.ohneProtokoll`), damit sie nicht als Sprechblase im Chat steht. Der alte Verlauf wird davorgestellt
  (`schnitt.archiv`) und in der Anzeige als `alt` geführt; alte Nachrichten lassen sich nicht mehr bearbeiten.
- **Trennlinie im Verlauf**: `SchnittLinie` in `web/src/Transcript.tsx` zeigt «Schnitt · darüber nur noch zum
  Lesen» mit Knopf «Protokoll ansehen» (aufklappbar). Mehrfache Schnitte erscheinen als «Schnitt 2» usw.
- **Autonomie in drei Stufen**: `zuruf` (startet nur auf Zuruf), `selbst` (legt Chats selbst an, wird geweckt,
  wenn ein geleiteter Chat fertig ist), `voll` (dazu rund um die Uhr und Nachbesserung aus eigenem Antrieb).
  Jede Stufe darf alles, was die darunter darf. Alte Werte (`vorschlagen`, `freigabe`, `durcharbeiten`,
  `nachbessern`) werden beim Lesen übersetzt, damit vorhandene Projekte weiterlaufen.
- **Freigabe entfernt**: Die 30-Minuten-Freigabe samt Routen (`/koordinator/freigabe`), Einstellung und
  Oberflächenknöpfen ist gelöscht. `startErlaubt(modus)` hängt nur noch an der Stufe.
- **Chatkopf aufgeräumt**: Menü mit einer Spalte, drei Stufen untereinander, darunter der Schnitt. Ein Klick auf
  die Koordinator-Karte öffnet nur den Chat; das Menü springt nicht mehr von selbst auf.
- Geprüft: `npm run typecheck` grün, `npm run build` grün, alle `tools/*.test.mjs` grün (neu:
  `tools/schnitt.test.mjs` für Ablegen/Archiv/Protokoll, `tools/schnitt-ui.test.mjs` für die Trennlinie);
  `tools/koordinator.test.mjs` und `tools/uebergabe.test.mjs` auf die neuen Stufen umgestellt.
- Live-Probe an einer eigenen Instanz (Port 8548, eigenes Datenverzeichnis): Koordinator angelegt, zweimal
  Schnitt gedrückt, danach trug die Sitzung genau eine Nachricht (das Protokoll), die Anzeige zeigte zwei
  Trennlinien mit aufklappbarem Protokoll, und die Autonomie ließ sich im Chatkopf umstellen.

---

## Abweichungen / Offene Fragen
- Keine bislang.

## Bauschritt 10 — Aufträge ohne Befehlskette (14. Dezember 2026)

Gemessen an echten Nachrichten aus dem Projekt Tamagotchi: jede Nachricht trug 2.087 Zeichen feste Regeln mit
(Stilhinweis, Zwischenmeldungen, Artefakt-Regel, Werkzeugkasten). Bei kurzen Aufträgen des Koordinators war das
54 bis 77 Prozent der ganzen Nachricht. Dazu kamen Ziel (bis 3.000 Zeichen), Registereintrag (ungedeckelt) und
bis zu 24.000 Zeichen Plandokumente.

- Arbeits-Chats (die ein Koordinator führt) bekommen statt des vollen Beipackzettels einen Hinweis von 205 Zeichen:
  keine Zwischenmeldungen, am Ende zwei bis fünf Zeilen Bericht (`chatstil.anhaengenArbeitschat`, in `main.ts`
  über `koordinator.lies(...).geleitet` erkannt). Ersparnis rund 2.280 Zeichen je Nachricht.
- Ziel wird auf 700 Zeichen angebrochen (mit Verweis auf den Wortlaut), Registereintrag auf 700 Zeichen gekürzt.
- Plandokumente: 8.000 statt 24.000 Zeichen gesamt, 8.000 statt 20.000 je Datei. Die Grenze ist bewusst knapp:
  was fehlt, liest der Chat selbst im Projekt nach.
- Die Rolle des Koordinators (`uebergabe.ts`) hat zwei neue Regeln: lange Aufträge werden eine Wegwerfdatei unter
  `auftraege/JJJJ-MM-TT_thema.md`, im Chat stehen nur funktionelle Sätze, kein Nachdenken über mehrere Nachrichten.
- Die Werkzeugbeschreibungen von `chat_starten` und `nachricht_senden` sagen dasselbe kürzer.
- Neuer Skill `koordinator-auftraege` (in `~/.claude/skills`): wann Datei, wann Chat, Vorlage für die drei Sätze,
  Regeln fürs Nachbessern, Verbote und Prüfliste vor dem Absenden.
- Tests: `planmitgabe` auf die neuen Deckel umgestellt, neuer Fall K18 in `artefakt.test.mjs` für den kurzen Hinweis.

Offen: `tools/groesse.test.mjs` meldet weiter zwei Altlasten über der Grenze (`server/main.ts` 1949/1889,
`web/src/proto.ts` 973/912) — Wachstum kam beim Zusammenführen des Hauptzweigs, nicht aus diesem Schritt.
