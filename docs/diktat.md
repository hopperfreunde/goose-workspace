# Diktat in der Weboberfläche: Verlauf und Rückweg

Diese Datei hält fest, wie das Diktat in der Goose Weboberfläche früher war, wie es heute ist und wie man
zum alten Stand zurückkommt. Sie ist absichtlich ausführlich: Wer in einem halben Jahr auf die alte Fassung
zurück will, soll sie hier vollständig finden, ohne im Git suchen zu müssen.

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
Erkennung (ElevenLabs, sonst Azure, sonst lokales Whisper) sind unverändert. Die Einstellungen im Reiter
„Sprache" unter Diktat gelten für beide Wege.
