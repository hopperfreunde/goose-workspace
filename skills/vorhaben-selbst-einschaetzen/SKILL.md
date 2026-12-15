---
name: "vorhaben-selbst-einschaetzen"
description: "Vorhaben, Ideen oder Arbeitspakete in die Vorhabenliste eines Goose-Projektchats eintragen, ohne den Einschätzer-Agenten zu bemühen: eigene Einschätzung (Machbarkeit, Schritte, Tokenspannen, Risiko, Dauer) direkt über die Annahme-Route der App anlegen. Immer nutzen, wenn der Nutzer sagt «schätz das selbst ein», «ohne Einschätzer», «Einschätzer überspringen», «trag das als Vorhaben ein», oder wenn keine Einschätzer-Rolle belegt ist, der Einschätzer Unsinn liefert oder die Einschätzung offensichtlich falsch ist."
---

# Vorhaben selbst einschätzen und eintragen

Die Weboberfläche kennt für einen ```vorhaben-Block nur drei Wege: «Einschätzen lassen» (Modell), «Nur notieren» (landet in den Ideen) und «Nicht übernehmen». Es gibt keinen Knopf für «ich schätze das selbst». Der Weg daran vorbei ist die Annahme-Route der App: dieselbe Liste, dieselbe Nummerierung, nur ohne Modell dazwischen.

Der Nutzer will das ausdrücklich, wenn er sagt «kannst du nicht selbst einschätzen». Wichtig ist dann, dass die Einschätzung ehrlich und nachprüfbar bleibt: nicht schmeicheln, Unsicherheit benennen, offene Fragen als solche kennzeichnen und in der Liste sichtbar machen, dass kein Einschätzer beteiligt war.

## Ablauf

### 1. Projekt finden

Der Projektchat ist ein Eintrag in der Tabelle `projects` der App-Datenbank (`app/data/app.db`, Feld `folder`). Die Kennung holt man am einfachsten über `GET /api/state` und vergleicht `folder` oder `name`. Der Projektordner selbst enthält danach `plan/vorhaben.json`, `plan/gedaechtnis.md` und `plan/ideen.json`; fehlt `vorhaben.json`, ist die Liste leer und die Nummerierung beginnt bei `v-1`.

Das Token steht in der Einstellung `appToken` derselben Datenbank und wird als Kopfzeile `x-token` gesendet. Die laufende App hört auf Port 4777, der Entwicklungsstand auf 4791 — nimm den Stand, in dessen Datenbank der Projektchat steht, sonst schreibt man in eine andere Liste.

### 2. Einträge schreiben

Ein Aufruf nimmt ein bis acht Einträge. Je Eintrag:

- `art`: `feature` oder `fehler`. Bei `fehler` zusätzlich `schwere` mit `blockiert`, `stoert` oder `kosmetisch`.
- `titel`: kurz, ohne Anführungszeichen, höchstens 70 Zeichen.
- `beschreibung`: Markdown mit den Abschnitten `## Ziel`, `## Warum`, `## Hinweise zur Umsetzung`, `## Abnahmekriterien`. Die Abnahmekriterien sind drei bis sechs Punkte, die ein Prüfer mit Ja oder Nein beantworten kann, ohne Geschmacksurteil. Was ungeklärt ist, gehört unter `## Offen`.
- `bereich`: ein kurzes Schlagwort.
- `tags`: ein bis drei aus `UI, Funktion, Server, Agenten, Einspielen, Daten, Aufräumen, Sonstiges`.
- `schaetzung.machbarkeit`: `machbar`, `vorbehalt` oder `unklar`.
- `schaetzung.rueckmeldung`: zwei bis vier Sätze. Hier steht auch die eigene Zeitangabe in Alltagssprache, weil die Liste die Dauer aus den Tokens rechnet (siehe unten).
- `schaetzung.schritte`: Liste aus `{ titel, rolle, ein: [min,max], aus: [min,max] }`. `rolle` muss ein echter Rollenname aus der LiteLLM-Konfiguration sein, sonst landet der Schritt stillschweigend bei `rolle-umsetzer`.
- `schaetzung.problemrisiko`: Zahl von 0 bis 1.
- `schaetzung.planer`: «Claude (ohne Einschätzer)» oder ähnlich. Wird **nur aus dem ersten Eintrag** gelesen und gilt für alle — deshalb einmal oben setzen, nicht je Eintrag unterschiedlich.
- `abhaengig_von_neu`: Liste von Positionen (ab 0) anderer Einträge derselben Antwort, auf die dieser Eintrag wartet. Im Rumpf der Annahme-Route heißt das Feld `abhaengigNeu` — das Skript in `scripts/` übersetzt das, wer von Hand sendet, muss es wissen.

### 3. Senden und prüfen

`POST /api/projects/<id>/plan/accept` mit `{ entries: [...] }` liefert `201` und `{ created: ["v-1", …] }`. Danach `GET /api/projects/<id>/plan` gegenlesen: Titel, Machbarkeit, `kosten.secMin`/`secMax`, `abhaengig`, `planer`. Erst dann dem Nutzer berichten, und zwar mit den angelegten Nummern und der Einschätzung in Alltagssprache.

Das Helferskript `scripts/vorhaben-anlegen.mjs` macht Schritt 1 bis 3 in einem Rutsch:

```
node vorhaben-anlegen.mjs --datei eintraege.json [--probe]
```

Die Datei enthält `{ "project": "<Ordner oder Name oder Kennung>", "entries": [ … ] }`. Mit `--probe` wird nur gerechnet und geprüft, nichts gesendet; das ist der sichere erste Lauf.

## Dauer ehrlich angeben

Die Liste zeigt keine selbst eingetragene Zeit. Sie rechnet aus den Tokenspannen:

```
Sekunden je Schritt = 15 + ein/1500 + aus/35
Gesamt             = Summe × 1/(1 − Problemrisiko)
```

Für eine gewünschte Zeit also rückwärts rechnen: `aus ≈ (Wunschsekunden × (1 − Risiko) − 15×Schritte − ein/1500) × 35`. Ankerwerte aus der Praxis: ein halber bis ganzer Arbeitstag entspricht vier Schritten mit je 87.000 bis 175.000 Ausgabe-Token bei Risiko 0,3; zwei bis vier Stunden entsprechen vier Schritten mit je 50.000 bis 105.000 Ausgabe-Token bei Risiko 0,2. Solche Größen sind bei Agentenläufen realistisch, nicht geschönt — ein einzelner entgleister Aufruf hat schon 518.000 Ausgabe-Token erzeugt.

Weil die Anzeige trotzdem eine Rechnung ist und keine Zusage, gehört die eigene Zeitangabe zusätzlich in `schaetzung.rueckmeldung`. Wenn jemand später die Zahl in der Liste mit der Erfahrung vergleicht, soll er sehen, was gemeint war.

## Fallen aus der Praxis

- **Abhängigkeiten auf neue Einträge** gehen nur über `abhaengig_von_neu` (Positionen). `abhaengig_von` wird gegen die bereits vorhandenen Kennungen gefiltert; Verweise auf Einträge derselben Antwort verschwinden stillschweigend.
- **Das Planer-Feld** kommt aus `entries[0].schaetzung.planer`. Fehlt es, steht dort «Planer» und niemand erkennt mehr, dass kein Modell beteiligt war.
- **Rollen prüfen**: erlaubt sind die `model_name`-Einträge aus `litellm_config.yaml` (typisch `rolle-umsetzer`, `rolle-pruefer`, `rolle-planer`, `rolle-orchestrator`, `rolle-standard`, `rolle-stark`, `rolle-schnell`, `rolle-mittel`, `rolle-quickfix`). Ein Tippfehler fällt nicht auf, der Schritt bekommt einfach eine andere Rolle.
- **Die Route braucht LiteLLM**, nicht aber den Einschätzer: Sie liest Rollenliste und Preise, um Kosten zu rechnen. Ist LiteLLM nicht erreichbar oder fehlt der Hauptschlüssel, kommt `409` — dann ist das kein Grund, doch den Einschätzer zu nehmen, sondern ein Hinweis, dass die Preise fehlen.
- **Kosten erscheinen als gratis**, wenn der erste Zugang einer Rolle als frei oder Abo abgerechnet wird. Das ist keine Aussage über den Aufwand, nur über den Tarif.
- **Nie nebenher committen oder einspielen.** Das Eintragen von Vorhaben ändert nur `plan/vorhaben.json` im Projektordner, sonst nichts.

## Nachbessern ohne Neuaufruf

Der Plan wird bei jeder Anfrage frisch von der Platte gelesen. Solange kein Lauf aktiv ist (`lauf.active` ist `false`), lassen sich einzelne Felder in `plan/vorhaben.json` direkt korrigieren — mit Sicherung, atomarem Schreiben über eine `.tmp`-Datei, Formatierung `JSON.stringify(plan, null, 2) + "\n"` und anschließender Gegenprüfung über `GET …/plan`. Für inhaltliche Änderungen eines Vorhabens (neue Einschätzung, Gespräch) ist dagegen der Weg über die Oberfläche gedacht, weil dort Dokumentation und Gesprächsverlauf mitgeführt werden.

## Berichten

Dem Nutzer am Ende sagen: welche Nummern angelegt wurden, die Einschätzung je Paket in einem Satz, welche Abhängigkeiten gesetzt sind, dass der Einschätzer nicht beteiligt war, und welche Fragen vor dem Start zu entscheiden sind. Keine Codestücke im Chat, keine Tabellen, wenn der Nutzer Prosa bevorzugt.
