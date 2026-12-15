# Diktat in der Weboberfläche: Verlauf und Rückweg

Diese Datei hält fest, wie das Diktat in der Goose Weboberfläche früher war, wie es heute ist und wie man
zum alten Stand zurückkommt. Sie ist absichtlich ausführlich: Wer in einem halben Jahr auf die alte Fassung
zurück will, soll sie hier vollständig finden, ohne im Git suchen zu müssen.

## Stand seit dem 8. Dezember 2026: Schnitt in der Sprechpause

Die Stückelung bleibt, aber die Grenzen sind jetzt weich. Ein Stück endet in einer Sprechpause: Der Pegel wird
alle 100 ms gemessen, ist es 400 ms lang still und läuft das Stück schon mindestens 20 Sekunden, wird geschnitten.
Spätestens nach 40 Sekunden wird hart geschnitten, damit die Anfrage unter der Grenze von 1,9 MB bleibt, ab der
Azure nicht mehr gefragt wird. Das erste Stück endet weiter nach 12 Sekunden. Weil in aller Regel in einer Pause
geschnitten wird, zerschneidet der Schnitt kein Wort mehr.

Dazu kommt ein zweiter Punkt: Der nächste Recorder wird gestartet, **bevor** der alte stoppt. Beide laufen kurz
gleichzeitig auf demselben Mikrofonstrom. Vorher vergingen zwischen Stopp und Neustart einige Millisekunden, in
denen Ton verloren ging — bei jedem Stück ein paar Silben.

Die Bereinigungsfrist steht jetzt bei 20 statt 12 Sekunden (`DIKTAT_FRIST_MS` in `server/sprache.ts`). Gemessen
braucht das Modell je Block 1 bis 3 Sekunden, beim ersten Aufruf über 7, und wenn nebenher ein Agent arbeitet,
auch 15. Jeder Ablauf endete bisher still im Rohtext, deshalb kamen Stotterer und Versprecher ungefiltert an:
Das war der Grund, warum dasselbe Diktat einmal sauber und einmal abgehackt aussah.

Der ElevenLabs-Fehler wurde bisher als Schlüsselproblem gedeutet. Tatsächlich war das Guthaben aufgebraucht; die
API meldet beides mit 401. Jetzt wird der Text der Antwort ausgewertet: Bei `quota`/`credit` gilt der Schlüssel
als in Ordnung, ElevenLabs wird sechs Stunden nicht mehr gefragt, und im Protokoll steht „Guthaben
aufgebraucht". Fällt auch Azure aus, steht der Rückfall auf das lokale Whisper mit seinem Modellnamen im
Protokoll (`Diktat: lokales Whisper als Rückfall (Modell …)`).

## Stand seit dem 28. November 2026: stückweise, ohne Zeitgrenze

Die Aufnahme endet nicht mehr nach einer festen Zeit. Während gesprochen wird, beendet die Oberfläche die
Aufnahme alle 30 Sekunden, startet sie sofort auf demselben Mikrofonstrom neu und schickt das abgeschlossene
Stück an den Server. Der erkannte Text erscheint fortlaufend im Eingabefeld, sodass man beim Sprechen mitlesen
kann. Das erste Stück ist kürzer (12 Sekunden), damit nicht eine halbe Minute lang nichts zu sehen ist.

Beteiligte Dateien:

- `web/src/diktatStueckel.ts` nimmt auf, teilt in Stücke, schreibt sie nacheinander ab und meldet den Text je Stück. Es gibt keine Obergrenze; die Länge wächst nur mit dem Mikrofon und dem Gedächtnis des Browsers.
- `web/src/workspaceDiktat.ts` ist die Brücke zum Hauptchat: Pegelanzeige der Wellenlinie, Anhängen in den Entwurf, Zustände `rec` und `transcribing`.
- `web/src/diktatAufnahme.ts` enthält nur noch das Versenden: Blob in WAV 16 kHz wandeln, als base64 an `/api/dictation/transcribe` schicken.
- `web/src/planTeile.tsx` (Diktatfelder im Reiter Vorhaben) nutzt denselben Weg über `stueckelStarten`.

Der Server brauchte keine Änderung. Jedes Stück ist eine vollständige, für sich abspielbare Aufnahme von 30
Sekunden, also etwa 960 KB WAV; das liegt weit unter der Grenze von 8 MB je Anfrage, und der Azure-Weg greift
weiterhin für Stücke unter 1,9 MB.

## Stand seit dem 7. Dezember 2026: Nahtstelle und Frist der Textbereinigung

Zwei Ursachen für schlecht zusammengesetzte Sätze sind behoben:

- **Nahtstelle.** Bisher bekam die Textbereinigung jedes Stück allein zu sehen. Ein Satz, der über eine
  Stückgrenze lief, wurde zweimal bereinigt und zerfiel in zwei Sätze; an der Nahtstelle standen doppelte
  Wörter. Jetzt bleibt der noch offene Satz am Ende eines Stücks außerhalb des Eingabefelds, geht als Feld
  `rest` an den Server und wird zusammen mit dem nächsten Stück bereinigt. Der Server gibt immer den ganzen
  Text aus `rest` und neuem Stück zurück; die Oberfläche setzt nur die vollständigen Sätze ein und behält den
  Rest zurück. Wächst der Rest über 320 Zeichen, wird er doch eingesetzt, damit beim Sprechen nichts hängt.
  Die Zerlegung macht `teileSatz` in `web/src/diktatStueckel.ts`.
- **Frist.** Die Bereinigung hatte eine Frist von drei Sekunden und fiel bei Überschreitung still auf den
  Rohtext zurück. Gemessen braucht das Modell für ein 30-Sekunden-Stück 2,5 bis 3 Sekunden, beim ersten
  Aufruf länger; ein erheblicher Teil der Stücke kam deshalb unbereinigt mit Stotterern und Versprechern an.
  Die Frist ist jetzt `DIKTAT_FRIST_MS` = 12 Sekunden in `server/sprache.ts`, und jeder Rückfall steht mit
  Grund im Serverprotokoll.

Dazu wird ein abgelehnter ElevenLabs-Schlüssel (Antwort 401) zehn Minuten lang nicht mehr gefragt; die
Erkennung geht dann sofort an Azure und die Einstellungsseite sagt, dass der Schlüssel abgelehnt wird.

Bewusste Kompromisse:

- An den Stückgrenzen bleibt der offene Satz bis zu einen Block lang unsichtbar. Dafür passen die Sätze danach zusammen.
- Je Stück fallen ein Erkennungsaufruf und ein Aufruf der Textbereinigung an. Bei 30 Sekunden Stücken ist das unauffällig, bei sehr kurzen Stücken wäre es Verschwendung.
- Die Umwandlung bei ElevenLabs hat in `server/sprache.ts` ein Zeitlimit von 60 Sekunden je Anfrage. Für 30-Sekunden-Stücke genügt das mit Abstand; würde man die Stücke deutlich vergrößern, müsste dieses Limit mitwachsen.
- Scheitert ein Stück, meldet die Oberfläche es und macht mit dem nächsten weiter. Das Diktat ist dann an dieser Stelle lückenhaft, aber nicht verloren.

Die Stücklängen stehen als Vorgabewerte in `stueckelStarten` in `web/src/diktatStueckel.ts` (`stueckMs` 30000,
`erstesMs` 12000, Untergrenze 5 Sekunden).

## Stand bis zum 28. November 2026: eine Aufnahme, Grenze zwei Minuten

Damals wurde eine einzige Aufnahme gestartet und nach genau 120.000 Millisekunden von selbst beendet. Die
Meldung dazu lautete „Aufnahme nach zwei Minuten beendet". Erst danach wurde die ganze Aufnahme in WAV
gewandelt, in einem Zug an den Server geschickt und der fertige Text ans Ende des Eingabefelds gehängt.

Die Zahl zwei war kein Zufall: Der Server nimmt höchstens 8 MB je Anfrage an, und WAV mit 16 kHz braucht
32 KB je Sekunde. Zwei Minuten sind 3,8 MB, ab etwa drei Minuten wäre die Anfrage zu groß geworden. Dazu kamen
drei weitere Deckel im Server: Azure wird nur für Aufnahmen unter 1,9 MB benutzt (etwa eine Minute), die
Umwandlung bei ElevenLabs hatte 60 Sekunden Zeit, das lokale Whisper 120 Sekunden.

So sah der Hauptchat aus (`web/src/workspace.ts`, ersetzen den heutigen Block `toggleRecording` und
`cancelRecording`):

```ts
  // Diktat: Aufnahme im Browser, Abschrift lokal über Goose (Whisper), Text landet im Eingabefeld zum Prüfen.
  async toggleRecording() {
    if (this._rec) { this._rec.stop(); return; }
    if (this.state.transcribing) return;
    const c = this.data.chats[this.data.current]; if (!c) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { this.notify('Dieser Browser kann nicht aufnehmen'); return; }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { this.notify('Kein Zugriff auf das Mikrofon. Bitte in der Adressleiste erlauben.'); return; }
    const chatId = c.id; const chunks = []; const mr = new MediaRecorder(stream); let timer = 0;
    // Pegel für die Wellenlinie: Lautstärke (Effektivwert) alle 50 ms, ohne React Zustand
    let actx: any = null; let lvTimer = 0;
    try {
      actx = new ((window as any).AudioContext || (window as any).webkitAudioContext)(); const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an);
      const lv = new Float32Array(an.fftSize);
      lvTimer = window.setInterval(() => { an.getFloatTimeDomainData(lv); let q = 0; for (let i = 0; i < lv.length; i++) q += lv[i] * lv[i]; micLevels.cb?.(Math.sqrt(q / lv.length)); }, 50);
    } catch { /* Aufnahme geht auch ohne Pegelanzeige */ }
    this._txCancel = false;
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = async () => {
      clearTimeout(timer); clearInterval(lvTimer); try { actx && actx.close(); } catch { /* */ } stream.getTracks().forEach((t) => t.stop()); this._rec = null;
      if (this._recCancel) { this._recCancel = false; this.setState({ rec: false }); return; }
      this.setState({ rec: false, transcribing: true });
      try {
        if (!chunks.length) throw new Error('Es wurde nichts aufgenommen');
        const wav = await toWav16k(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }));
        const r = await api('/api/dictation/transcribe', { body: { audio: b64(wav), mimeType: 'audio/wav' } });
        if (this._txCancel) { this._txCancel = false; return; }
        const t = String(r.text || '').trim();
        if (!t) this.notify('Es wurde keine Sprache erkannt');
        else { const cur = this.getDraft(chatId) || ''; this.setDraft(chatId, cur ? cur.replace(/\s+$/, '') + ' ' + t : t); }
      } catch (e) { this.notify(e.message || 'Die Abschrift ist fehlgeschlagen'); }
      finally { this.setState({ transcribing: false }); }
    };
    this._rec = mr; mr.start();
    timer = setTimeout(() => { if (mr.state === 'recording') { this.notify('Aufnahme nach zwei Minuten beendet'); mr.stop(); } }, 120000);
    this.setState({ rec: true, recStart: Date.now() });
  }

  // Abbrechen: eine laufende Aufnahme wird verworfen, eine laufende Abschrift wird ignoriert
  cancelRecording() {
    if (this._rec) { this._recCancel = true; this._rec.stop(); }
    else if (this.state.transcribing) { this._txCancel = true; this.setState({ transcribing: false }); }
  }
```

Dazu gehörten diese beiden Importe in `web/src/workspace.ts`:

```ts
import { DiktatLeiste, micLevels } from './Diktat';
import { toWav16k, b64, ST, PRI, ...
```

Und dieser Baustein am Ende von `web/src/diktatAufnahme.ts`, den die Diktatfelder im Reiter Vorhaben
benutzten:

```ts
export type AufnahmeOptionen = { wandeln?: Wandeln; senden?: Sender; maxMs?: number };

// Eine laufende Aufnahme. fertig loest sich mit der Abschrift, stop beendet und liefert sie,
// abbrechen verwirft die Aufnahme und laesst fertig mit einem Fehler enden.
export type Aufnahme = {
  stream: MediaStream;
  fertig: Promise<Diktat>;
  stop: () => Promise<Diktat>;
  abbrechen: () => void;
};

// Aufnahme starten. Der Mikrofonzugriff wird hier erbeten, damit der Aufrufer nur noch stop oder abbrechen braucht.
export async function aufnahmeStarten(opts: AufnahmeOptionen = {}): Promise<Aufnahme> {
  if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('Dieser Browser kann nicht aufnehmen');
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { throw new Error('Kein Zugriff auf das Mikrofon. Bitte in der Adressleiste erlauben.'); }

  const chunks: Blob[] = [];
  const mr = new MediaRecorder(stream);
  let verworfen = false;

  const fertig = new Promise<Diktat>((erfuellen, ablehnen) => {
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (verworfen) return ablehnen(new Error('Aufnahme abgebrochen'));
      try {
        if (!chunks.length) throw new Error('Es wurde nichts aufgenommen');
        erfuellen(await diktatAusBlob(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }), opts));
      } catch (e) { ablehnen(e); }
    };
  });

  // Nach der Hoechstdauer von selbst beenden, damit niemand eine offene Aufnahme stehen laesst.
  const uhr = setTimeout(() => { if (mr.state === 'recording') mr.stop(); }, opts.maxMs ?? 120000);
  fertig.then(() => clearTimeout(uhr), () => clearTimeout(uhr));

  mr.start();
  return {
    stream,
    fertig,
    stop: () => { if (mr.state !== 'inactive') mr.stop(); return fertig; },
    abbrechen: () => { verworfen = true; if (mr.state !== 'inactive') mr.stop(); }
  };
}
```

In `web/src/planTeile.tsx` stand damals `const a = await aufnahmeStarten();`, der Import war
`import { aufnahmeStarten, type Aufnahme } from './diktatAufnahme';`, und `beenden` holte den Text über
`const r = await a.stop();`.

## Drei Wege zurück zum alten Stand

1. Über Git. Der Stand vor dieser Änderung ist der Commit `fef6588`. Einzelne Dateien zurückholen mit
   `git checkout fef6588 -- web/src/workspace.ts web/src/planTeile.tsx web/src/diktatAufnahme.ts`, danach
   `web/src/diktatStueckel.ts` und `web/src/workspaceDiktat.ts` löschen und `npm run build` laufen lassen.
   Wer die Änderung als Ganzes rückgängig machen will, nimmt `git revert` auf den Commit, der dieses Dokument
   eingeführt hat.

2. Aus der Sicherung. Bei jedem Einspielen legt der Einspieler vorher eine vollständige Kopie an, im Ordner
   `.rueckfall/<Zeitstempel>/`. Die Änderung am Diktat betraf nur die Oberfläche und brauchte kein Einspielen,
   deshalb gibt es für sie keine eigene Sicherung. Die jüngste vorhandene Sicherung
   `.rueckfall/2026-11-28T21-44-50-186Z/` stammt aber noch vom Stand davor und enthält `web/src/workspace.ts`,
   `web/src/diktatAufnahme.ts` und `web/src/planTeile.tsx` mit der alten Aufnahme samt Zwei-Minuten-Grenze.

3. Von Hand. Die Codeblöcke oben zurück in die genannten Dateien einsetzen, die beiden neuen Dateien löschen,
   `npm run build`. Die Tests `tools/diktat-aufnahme.test.mjs` erwarten den alten Stand dann nicht mehr und
   müssen angepasst oder gelöscht werden.

## Was in jedem Fall gleich bleibt

Der Endpunkt `/api/dictation/transcribe`, seine Antwortform `{ text, roh, quelle }` und die Rangfolge der
Erkennung (ElevenLabs, sonst Azure, sonst Groq, sonst lokales Whisper) sind unverändert. Die Einstellungen im Reiter
„Sprache" unter Diktat gelten für beide Wege.

## Stand seit dem 8. Dezember 2026, morgens: Rückfall über Groq

Eine Messung am laufenden System hat ergeben, warum das Diktat manchmal gut und manchmal unbrauchbar war.

1. ElevenLabs ist aufgebraucht. Das Guthaben des Schlüssels steht bei 0 von 131.000 Zeichen, frei wird es
   erst am 22. Dezember 2026. ElevenLabs meldet das als 401, also wie einen falschen Schlüssel. Deshalb
   stand im Protokoll immer nur „Schlüssel prüfen", und alle zehn Minuten wurde es erneut versucht.
   Jetzt wird der Antworttext ausgewertet: steht dort `quota` oder `credit`, gilt das Guthaben als
   aufgebraucht und der Anbieter wird sechs Stunden nicht mehr gefragt.

2. Der letzte Rückfall war tot. `voice_dictation_provider` steht in der Goose-Konfiguration leer, das
   lokale Whisper im Goose ist also gar nicht eingeschaltet. Jeder Aufruf lief deshalb in die Zeitgrenze
   von 120 Sekunden und endete mit HTTP 500. Fiel Azure einmal aus, war die Aufnahme verloren und der
   Nutzer sah einen Fehler statt Text. Das ist das „manchmal gar nicht".

3. Die Bereinigung lief 16-mal in die Frist. Die Frist war 12 Sekunden; gemessen braucht sie im Leerlauf
   0,1 bis 0,8 Sekunden, unter Last aber mehr. Jeder Ablauf lässt den Rohtext mit allen Stotterern stehen.
   Die Frist steht jetzt bei 20 Sekunden.

Gemessen mit einer 35 Sekunden langen deutschen Aufnahme (Azure-Sprachausgabe, WAV 16 kHz mono):

| Weg | Zeit | Ergebnis |
| --- | --- | --- |
| Azure Erkenntnis | 10,1 s (erster Aufruf, danach 5–6 s) | Wort für Wort richtig |
| Groq `whisper-large-v3-turbo` | 0,7 s | Wort für Wort richtig, identisch zu Azure |
| lokales Whisper im Goose | nach 120 s Abbruch | kein Ergebnis |

Die Rangfolge ist deshalb jetzt: ElevenLabs, dann Azure, dann Groq, dann lokales Whisper.

Der Schlüssel für Groq wird aus `GROQ_API_KEY` in der Umgebung oder aus der `.env` des LiteLLM-Ordners
gelesen; dort liegt er ohnehin schon. Fällt auch Groq aus, antwortet der Server mit einem verständlichen
Hinweis statt mit einem stummen Fehler.

## Warum die Frist nicht die Ursache war

Die Frist wurde zweimal angehoben, erst von 3 auf 12, dann auf 20 Sekunden, und das Diktat blieb
schlecht. Die Messung am 8. Dezember zeigt warum: Die Bereinigung ist nicht langsam, sie bekommt
gar keine Antwort. `rolle-diktat` lief auf dem TUDA-Anbieter und dort kamen nacheinander:

    Rate limit exceeded: user 10s request limit reached (10 of 10)
    No instance available for service 'gemma-4-31b-it'

Beides nach 16 bis 20 Sekunden. In der Antwort stand zusätzlich: „Fallbacks are configured for:
… Add a fallbacks entry for that model group." Für `rolle-diktat` war keiner eingetragen. Jede
Anhebung der Frist hat also nur länger auf denselben Fehler gewartet; danach blieb der Rohtext
stehen, und genau der klang abgehackt.

Seit dem 8. Dezember steht in `litellm_config.yaml` ein eigener Ausweichweg:

    - {"rolle-diktat": ["rolle-diktat-groq", "rolle-diktat-openrouter", "smart-free"]}

Die beiden neuen Modellgruppen `rolle-diktat-groq` (`groq/openai/gpt-oss-120b`) und
`rolle-diktat-openrouter` liegen bei anderen Anbietern und teilen sich das Kontingent der
TUDA-Kennung nicht. Sicherung der alten Datei:
`litellm_config.yaml.sicherung-vor-diktat-rueckfall-202612080859`.

Gemessen nach dem Umbau, fünf Bereinigungen hintereinander: 17,8 s, 6,2 s, 0,9 s, 0,7 s, 0,6 s,
alle fünf bereinigt. Vorher: fünfmal 429 oder 503 nach 16 bis 20 Sekunden und fünfmal Rohtext.

Die Frist in `server/sprache.ts` steht jetzt auf 120 Sekunden (`DIKTAT_FRIST_MS`). Sie ist ein
Notaus, keine Bremse: das Modell darf sich Zeit nehmen, und ein einzelner Aussetzer wird einmal
wiederholt. Dauert eine Bereinigung länger als 8 Sekunden, steht die Dauer im Protokoll.

## Warum „Vielen Dank" erschien, obwohl es niemand gesagt hat

Gemessen am 15. Dezember, indem vier Sekunden Stille und vier Sekunden leises Grundrauschen
durch die Erkennung geschickt wurden:

    Stille   -> Groq: "Vielen Dank."   Azure: HTTP 400
    Rauschen -> Groq: "Amen."          Azure: HTTP 400

Beides sind bekannte Halluzinationen von Whisper-artigen Modellen: ist in einem Abschnitt keine
Sprache, erfindet das Modell eine wahrscheinliche kurze Formel. Azure lehnt solche Abschnitte ab,
Groq antwortet mit einer Erfindung. Fällt Azure aus oder ist der Abschnitt zu lang für Azure, wird
der erfundene Satz übernommen.

Ebenso gemessen: ein sauberer deutscher Aussagesatz kommt bei Azure und Groq wortgleich und ohne
Fragezeichen zurück, und die Bereinigung macht daraus einen korrekten Text. Die Modelle selbst
sind also nicht schlecht; sie stolpern über Stille, Rauschen und Abschnitte ohne Sprache.

Dagegen steht jetzt dreierlei:

1. Vor dem Erkennen wird geprüft, ob in dem Abschnitt überhaupt Ton ist (`istStill`). Reine Stille
   und reines Rauschen gehen gar nicht erst an einen Anbieter; es kommt ein leerer Text zurück.
2. Führende und endlose Stille wird abgeschnitten (`entstille`), damit das Modell nur den sprechenden
   Teil hört.
3. Bekannte Schlussformeln werden nach der Erkennung verworfen, wenn der Abschnitt still oder kürzer
   als zwei Sekunden war (`halluzinationFiltern`).

Gemessen nach dem Umbau: vier Sekunden Stille und vier Sekunden Rauschen ergeben leeren Text, ein
echter Satz mit zwei Sekunden Stille davor und drei Sekunden danach wird auf 17,6 statt 23,6
Sekunden beschnitten und vollständig erkannt, ohne dass der Filter etwas wegwirft.

## Eigene Anweisung für die Textbereinigung

In den Einstellungen unter Diktat steht ein Feld „Eigene Anweisung für die Textbereinigung". Der
Text wird als `dictCleanPrompt` gespeichert (höchstens 2000 Zeichen) und beim Bereinigen an den
eingebauten Prompt angehängt, mit dem Vorrang „Zusätzliche Anweisung des Nutzers, sie geht den
Regeln oben vor". Leer lassen heißt: nur die eingebaute Regel.

Der eingebaute Prompt sagt jetzt ausdrücklich: ein Fragezeichen nur dort, wo wirklich eine Frage
gestellt wurde, eine Aussage endet mit einem Punkt, keine Ergänzungen, keine Begrüßung, keine
Schlussformel, und ein Satzfragment bleibt ein Fragment, damit der nächste Block anschließen kann.
