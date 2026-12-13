# Prüfweg für dieses Projekt

Diese Datei sagt dem Prüfer, wie die Goose Weboberfläche wirklich geprüft wird. Sie ersetzt geratene Einzeiler.

## Feste Prüfungen (laufen schon vor dem Prüfer)

- `npx tsc -p tsconfig.json --noEmit` – Typprüfung des Backends, muss ohne Ausgabe durchlaufen.
- `npm run build` – baut die Oberfläche aus `web/src` nach `web/dist`.
- `node tools/groesse.mjs` – Größenwächter: keine Datei über ihrer Grenze, keine neuen Riesen.
- `node --experimental-strip-types --test tools/register.test.mjs` – die Regeln des Registers (Erstbefüllung aus der Vorhabenliste, Gruppen und Reihenfolge, Aufräumen) und die Textauslese für Plan und Anker, ohne Server.
- `node --test tools/update-einspielen.test.mjs` – der ganze Update-Weg in einer Wegwerf-Installation: nachsehen, Zip laden, einspielen, neu starten; prüft auch, dass Chats und Datenbank dabei unberührt bleiben (Dauer etwa eine Minute).
- `node --test tools/paket.test.mjs` – Paketregeln: was darf in ein Zip, was niemals, und stimmt die Prüfsumme.

## Was der Prüfer je Kriterium ausprobieren kann

- Server starten: `node server/main.ts` (Port 4777, Token aus `data/app.db`, Einstellung `appToken`). Nur kurz starten und wieder beenden, nie dauerhaft laufen lassen.
- Endpunkte lesen: `curl -s -H "authorization: Bearer <token>" http://127.0.0.1:4777/api/...`
- Vorhabenliste eines Projekts: `GET /api/projects/<id>/plan`, Abnahmekriterien stehen in `plan/vorhaben/<id>.md`.
- Reine Rechenwege ohne Server prüfen, wenn sie als Modul vorliegen: `node --experimental-strip-types -e "import('./server/<datei>.ts').then(m => ...)"`.

## Feste Befehle je Kriterium (optional)

Weil die Kriterien K1, K2 … je Vorhaben anders lauten, stehen feste Befehle nicht hier, sondern in einer Datei
zum Vorhaben: `plan/vorhaben/<id>-pruefen.md` (alternativ `plan/lauf/<id>-pruefen.md`). Aufbau:

```text
Befehle je Kriterium für dieses Vorhaben

- K1: npx tsc -p tsconfig.json --noEmit
- K2: node --experimental-strip-types tools/pruefen-k2.ts
- K4: sh tools/pruefen-k4.sh
```

Nennt diese Datei zu einem Kriterium einen Befehl, gilt dessen Ergebnis: Ausgang 0 heißt erfüllt, alles andere nicht.
Ein Befehl, der selbst nicht laufen kann (fehlendes Werkzeug, Syntaxfehler, Zeitgrenze), zählt als «nicht geprüft»;
dann entscheidet der Diff. Grenzen: 90 Sekunden je Befehl, höchstens sechs Befehle, nichts Dauerhaftes, nichts
Gefährliches (`sudo`, Löschen, Neustart).

## Was hier nicht geht

- Kein Browser, keine echte Goose-Sitzung, kein LiteLLM-Aufruf im Prüfbefehl: das dauert zu lange und braucht Zugänge.
  Solche Kriterien belegt der Diff, und der Prüfer schreibt das ehrlich als `beleg: diff` hin.
- Kein Bezug auf Namen, die nicht im Diff oder in dieser Datei stehen. Wer einen Namen braucht, sieht in `docs/` nach.
