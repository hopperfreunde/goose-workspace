// Prueft das stueckweise Diktat (web/src/diktatStueckel.ts) ohne Browser und ohne Mikrofon:
// Reihenfolge der Stuecke, kein Verlust bei einem Fehler, Verwerfen, Aufraeumen des Mikrofons.
// Der Recorder und die Mikrofonabfrage sind Attrappen; Umwandlung und Versand werden ersetzt.
import assert from 'node:assert/strict';

// --- Attrappen fuer Browser-Teile ---
let mikroGestoppt = 0;
const strom = { getTracks: () => [{ stop: () => { mikroGestoppt++; } }] };
let mikroFehler = null;

class FakeRecorder {
  static selbstStoppen = 3;   // so oft beendet sich der Recorder von allein, danach laeuft er weiter
  static gestartet = 0;
  static beiStart = null;     // Haken, um die Reihenfolge von Start und Stopp mitzuschreiben
  static beiStop = null;
  constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'audio/webm'; this.nr = ++FakeRecorder.gestartet; }
  start() {
    this.state = 'recording';
    FakeRecorder.beiStart?.(this.nr);
    if (this.nr <= FakeRecorder.selbstStoppen) setTimeout(() => this.stop(), 2);
  }
  stop() {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    FakeRecorder.beiStop?.(this.nr);
    setTimeout(() => {
      this.ondataavailable?.({ data: new Blob(['ton-' + this.nr]) });
      this.onstop?.();
    }, 0);
  }
}

// Attrappe fuer den AudioContext: liefert einen Pegel, den der Test vorgibt (globalThis.__pegel).
class FakeAnalyser {
  fftSize = 1024;
  getFloatTimeDomainData(arr) { const v = globalThis.__pegel ?? 0; for (let i = 0; i < arr.length; i++) arr[i] = v; }
}
class FakeAudioContext {
  createAnalyser() { return new FakeAnalyser(); }
  createMediaStreamSource() { return { connect() { /* nichts */ } }; }
  close() { /* nichts */ }
}

Object.defineProperty(globalThis, 'navigator', {
  value: { mediaDevices: { getUserMedia: async () => { if (mikroFehler) throw new Error('verweigert'); return strom; } } },
  configurable: true
});
globalThis.window = { MediaRecorder: FakeRecorder };

const { stueckelStarten, anhaengen, teileSatz } = await import('../web/src/diktatStueckel.ts');
const { DIKTAT_PFAD } = await import('../web/src/diktatAufnahme.ts');

let fails = 0; const t = (n, f) => { try { f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };
const ta = async (n, f) => { try { await f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

// Frischer Zustand vor jedem Fall
function neu(selbstStoppen = 3) { FakeRecorder.selbstStoppen = selbstStoppen; FakeRecorder.gestartet = 0; mikroGestoppt = 0; mikroFehler = null; }

// Ein Versand, der die Anfragen mitschreibt, nebenlaeufige Aufrufe zaehlt und nummerierten Text liefert.
function versand(opts = {}) {
  const rufe = []; let gleichzeitig = 0; let hoechste = 0;
  const senden = async (pfad, body) => {
    gleichzeitig++; hoechste = Math.max(hoechste, gleichzeitig);
    try {
      rufe.push({ pfad, body });
      if (opts.fehlerBei && rufe.length === opts.fehlerBei) throw new Error('Netz weg');
      return { text: opts.text ? opts.text(rufe.length) : 'Teil' + rufe.length, roh: '', quelle: 'whisper' };
    } finally { gleichzeitig--; }
  };
  return { rufe, senden, hoechste: () => hoechste };
}

// --- anhaengen: reine Textregel ---
t('anhaengen trennt mit genau einem Leerzeichen und verdoppelt keines', () => {
  assert.equal(anhaengen('Hallo', 'Welt'), 'Hallo Welt');
  assert.equal(anhaengen('Hallo ', 'Welt'), 'Hallo Welt');
  assert.equal(anhaengen('', 'Welt'), 'Welt');
  assert.equal(anhaengen('Hallo', '  Welt  '), 'Hallo Welt');
});
t('anhaengen laesst den Text bei leerem Zusatz unveraendert', () => {
  assert.equal(anhaengen('Hallo', ''), 'Hallo');
  assert.equal(anhaengen('Hallo', '   '), 'Hallo');
  assert.equal(anhaengen('', ''), '');
});

// --- Aufnahme in Stuecken ---
await ta('Mehrere Stuecke werden in der Reihenfolge der Aufnahme abgeschrieben', async () => {
  neu(3);
  const v = versand(); const texte = [];
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8), beiText: (x) => texte.push(x) });
  await warten(80);           // der Recorder beendet sich dreimal von allein
  a.stop();
  const r = await a.fertig;
  assert.ok(v.rufe.length >= 4, 'mindestens vier Stuecke, waren: ' + v.rufe.length);
  assert.deepEqual(texte, v.rufe.map((_, i) => 'Teil' + (i + 1)), 'Text kommt in der Reihenfolge der Aufnahme');
  assert.equal(r.stuecke, texte.length, 'Ergebnis zaehlt die Stuecke mit Text');
  assert.equal(r.fehler, 0);
  assert.equal(v.hoechste(), 1, 'Stuecke werden nacheinander abgeschrieben, nie gleichzeitig');
  assert.ok(v.rufe.every((x) => x.pfad === DIKTAT_PFAD), 'alle Stuecke gehen an den Diktat-Endpunkt');
  assert.ok(v.rufe.every((x) => x.body.mimeType === 'audio/wav' && x.body.audio.length > 0), 'jedes Stueck als WAV');
});

await ta('Der fortlaufende Text ergibt aneinandergehaengt das ganze Diktat', async () => {
  neu(2);
  const v = versand({ text: () => 'Wort' });
  let text = '';
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8), beiText: (x) => { text = anhaengen(text, x); } });
  await warten(50);
  a.stop(); await a.fertig;
  assert.equal(text, new Array(text.split(' ').length).fill('Wort').join(' '), 'Woerter mit einfachen Leerzeichen verbunden');
  assert.ok(!text.endsWith(' '), 'kein Leerzeichen am Ende');
});

await ta('Ein gescheitertes Stueck verliert nur dieses Stueck, die Aufnahme laeuft weiter', async () => {
  neu(3);
  const v = versand({ fehlerBei: 2 }); const texte = []; const fehler = [];
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8), beiText: (x) => texte.push(x), beiFehler: (e) => fehler.push(e.message) });
  await warten(80);
  a.stop();
  const r = await a.fertig;
  assert.deepEqual(fehler, ['Netz weg'], 'genau ein Fehler gemeldet');
  assert.equal(r.fehler, 1);
  assert.ok(texte.length >= 2, 'die uebrigen Stuecke kommen an, waren: ' + texte.length);
  assert.ok(!texte.includes('Teil2'), 'das gescheiterte Stueck fehlt im Text');
});

await ta('Verwerfen haengt nichts mehr an und gibt das Mikrofon frei', async () => {
  neu(2);
  const v = versand(); const texte = [];
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8), beiText: (x) => texte.push(x) });
  await warten(20);
  const bis = texte.length;
  a.abbrechen();
  const r = await a.fertig;
  await warten(30);
  assert.equal(texte.length, bis, 'nach dem Verwerfen kommt kein Text mehr an');
  assert.equal(mikroGestoppt, 1, 'das Mikrofon wird genau einmal freigegeben');
  assert.equal(r.stuecke, texte.length, 'Ergebnis passt zum angehaengten Text');
});

await ta('Nach dem Beenden ist das Mikrofon frei und das Ergebnis steht', async () => {
  neu(1);
  const v = versand();
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8) });
  await warten(20);
  a.stop();
  const r = await a.fertig;
  assert.equal(mikroGestoppt, 1, 'Mikrofon genau einmal freigegeben');
  assert.ok(r.stuecke >= 1);
  const vorher = v.rufe.length;
  await warten(30);
  assert.equal(v.rufe.length, vorher, 'nach dem Abschluss wird nichts mehr gesendet');
});

await ta('Ohne Mikrofonzugriff kommt ein klarer Hinweis', async () => {
  neu(0); mikroFehler = new Error('verweigert');
  await assert.rejects(() => stueckelStarten({ senden: async () => ({ text: 'x' }) }), /Kein Zugriff auf das Mikrofon/);
});

// --- Stueckgrenze ohne Luecke, Schnitt in der Pause ---
await ta('An der Stueckgrenze laeuft der naechste Recorder, bevor der alte stoppt', async () => {
  neu(0);                                  // keiner beendet sich von allein: geschnitten wird nach der Zeit
  const ereignisse = [];
  FakeRecorder.beiStart = (nr) => ereignisse.push('start' + nr);
  FakeRecorder.beiStop = (nr) => ereignisse.push('stop' + nr);
  const v = versand();
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8), erstesMs: 300, stueckMs: 300, minMs: 300 });
  await warten(800);
  a.stop(); await a.fertig;
  FakeRecorder.beiStart = null; FakeRecorder.beiStop = null;
  const iStop = ereignisse.indexOf('stop1');
  const iStart2 = ereignisse.indexOf('start2');
  assert.ok(iStop >= 0 && iStart2 >= 0, 'es gab mindestens zwei Stuecke: ' + ereignisse.join(' '));
  assert.ok(iStart2 < iStop, 'der zweite Recorder startet vor dem Stopp des ersten: ' + ereignisse.join(' '));
});

await ta('Geschnitten wird in der Sprechpause, nicht mitten im Wort', async () => {
  neu(0);
  globalThis.window.AudioContext = FakeAudioContext;
  globalThis.__pegel = 0.5;                // es wird gesprochen
  const v = versand();
  const a = await stueckelStarten({ senden: v.senden, wandeln: async () => new ArrayBuffer(8), erstesMs: 600, stueckMs: 5000, minMs: 300, pauseMs: 150, pegelSchwelle: 0.05 });
  await warten(900);                       // erstes Stueck faellt nach 600 ms, danach wird weiter gesprochen
  const beimSprechen = v.rufe.length;
  assert.equal(beimSprechen, 1, 'waehrend des Sprechens wird nur das erste Stueck geschnitten, waren: ' + beimSprechen);
  globalThis.__pegel = 0.001;              // Pause
  await warten(450);
  const nachDerPause = v.rufe.length;
  assert.ok(nachDerPause >= 2, 'in der Pause wird geschnitten, waren: ' + nachDerPause);
  a.stop(); await a.fertig;
  delete globalThis.window.AudioContext; delete globalThis.__pegel;
});

// --- Offener Satz an der Blockgrenze ---
t('teileSatz trennt den letzten vollstaendigen Satz vom offenen Rest', () => {
  assert.deepEqual(teileSatz('Erster Satz. Zweiter Satz'), { fertig: 'Erster Satz.', rest: 'Zweiter Satz' });
});

t('teileSatz laesst einen Text ohne Satzende ganz als Rest stehen', () => {
  assert.deepEqual(teileSatz('und dann wollte ich noch sagen'), { fertig: '', rest: 'und dann wollte ich noch sagen' });
});

t('teileSatz nimmt ein Satzende am Textende mit', () => {
  assert.deepEqual(teileSatz('Alles gesagt.'), { fertig: 'Alles gesagt.', rest: '' });
});

t('teileSatz zerlegt keine Zahlen mit Punkt und keine Abkuerzung mitten im Text', () => {
  assert.deepEqual(teileSatz('Es kostet 3.50 Euro und mehr'), { fertig: '', rest: 'Es kostet 3.50 Euro und mehr' });
  assert.deepEqual(teileSatz('Das ist z. B. so. Und weiter'), { fertig: 'Das ist z. B. so.', rest: 'Und weiter' });
});

t('teileSatz gibt bei leerem Text zwei leere Teile', () => {
  assert.deepEqual(teileSatz(''), { fertig: '', rest: '' });
  assert.deepEqual(teileSatz('   '), { fertig: '', rest: '' });
});

t('Aus zwei Teilen laesst sich der Text lueckenlos wiederherstellen', () => {
  const text = 'Erster Satz. Zweiter Satz mit Frage? Dritter Teil';
  const teile = teileSatz(text);
  assert.equal(anhaengen(teile.fertig, teile.rest), text);
});

console.log(fails ? '\n' + fails + ' Test(s) fehlgeschlagen' : '\nAlle Tests bestanden');
process.exit(fails ? 1 : 0);
