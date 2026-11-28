// Prueft die reinen Anteile des Diktat-Moduls (web/src/diktatAufnahme.ts) ohne Browser:
// Antwortform, Versand an den Endpunkt, Fehlerfaelle und die Umwandlung eines Blobs in WAV-base64.
// Import der .ts-Datei direkt ueber Node-Typstripping (node >= 23.6, siehe package.json engines).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIKTAT_PFAD, diktatAusAntwort, diktatSenden, diktatAusBlob } from '../web/src/diktatAufnahme.ts';

let fails = 0; const t = (n, f) => { try { f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };
const ta = async (n, f) => { try { await f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };

// Ein Absender, der die Anfrage mitschreibt und eine feste Antwort liefert.
function merker(antwort = { text: '  Hallo Welt  ', roh: 'Hallo Welt', quelle: 'whisper' }) {
  const rufe = [];
  const senden = async (pfad, body) => { rufe.push({ pfad, body }); return antwort; };
  return { rufe, senden };
}

// --- Antwortform ---
t('Antwort wird auf text, roh und quelle gebracht, Text getrimmt', () => {
  assert.deepEqual(diktatAusAntwort({ text: '  Hallo Welt \n', roh: 'Hallo Welt', quelle: 'azure' }), { text: 'Hallo Welt', roh: 'Hallo Welt', quelle: 'azure' });
});

t('Fehlende Felder werden zu leeren Zeichenketten, kein Absturz', () => {
  assert.deepEqual(diktatAusAntwort({}), { text: '', roh: '', quelle: '' });
  assert.deepEqual(diktatAusAntwort(null), { text: '', roh: '', quelle: '' });
  assert.deepEqual(diktatAusAntwort({ text: null, roh: 7 }), { text: '', roh: '7', quelle: '' });
});

// --- Versand ---
await ta('diktatSenden schickt base64-WAV an den Diktat-Endpunkt und gibt die Abschrift zurueck', async () => {
  const m = merker();
  const r = await diktatSenden('QUJD', 'audio/wav', m.senden);
  assert.equal(m.rufe.length, 1, 'genau eine Anfrage');
  assert.equal(m.rufe[0].pfad, '/api/dictation/transcribe');
  assert.deepEqual(m.rufe[0].body, { audio: 'QUJD', mimeType: 'audio/wav' });
  assert.deepEqual(r, { text: 'Hallo Welt', roh: 'Hallo Welt', quelle: 'whisper' });
});

await ta('Ohne Aufnahme wird nicht gesendet, sondern ein klarer Fehler geworfen', async () => {
  const m = merker();
  await assert.rejects(() => diktatSenden('', 'audio/wav', m.senden), /Keine Aufnahme/);
  assert.equal(m.rufe.length, 0, 'kein Netzaufruf ohne Daten');
});

await ta('Ein Fehler des Servers kommt beim Aufrufer an', async () => {
  const senden = async () => { throw new Error('Ungueltiger Audiotyp'); };
  await assert.rejects(() => diktatSenden('QUJD', 'audio/wav', senden), /Ungueltiger Audiotyp/);
});

// --- Blob-Weg: Umwandlung und base64 ---
await ta('diktatAusBlob wandelt in WAV, schickt base64 und meldet audio/wav', async () => {
  const bytes = new Uint8Array([82, 73, 70, 70, 0, 1, 2, 3]);
  const m = merker({ text: 'Text', roh: 'Text', quelle: 'whisper' });
  let gesehen = null;
  const wandeln = async (blob) => { gesehen = blob; return bytes.buffer; };
  const r = await diktatAusBlob(new Blob(['roh'], { type: 'audio/webm' }), { wandeln, senden: m.senden });
  assert.ok(gesehen instanceof Blob, 'die Aufnahme wird gewandelt');
  assert.equal(m.rufe[0].body.mimeType, 'audio/wav');
  assert.equal(m.rufe[0].body.audio, Buffer.from(bytes).toString('base64'), 'base64 der WAV-Daten');
  assert.equal(r.text, 'Text');
});

await ta('Scheitert die Umwandlung, wird nichts gesendet', async () => {
  const m = merker();
  const wandeln = async () => { throw new Error('Kein Ton'); };
  await assert.rejects(() => diktatAusBlob(new Blob(['x']), { wandeln, senden: m.senden }), /Kein Ton/);
  assert.equal(m.rufe.length, 0);
});

// --- Regression: derselbe Endpunkt wie im Hauptchat, und die alte Zeitgrenze bleibt verschwunden ---
t('Der Endpunkt ist derselbe, den der Hauptchat benutzt', () => {
  assert.equal(DIKTAT_PFAD, '/api/dictation/transcribe');
  const ws = readFileSync(new URL('../web/src/workspace.ts', import.meta.url), 'utf8');
  assert.ok(ws.includes("from './workspaceDiktat'"), 'workspace.ts nimmt ueber workspaceDiktat.ts auf');
  const st = readFileSync(new URL('../web/src/diktatStueckel.ts', import.meta.url), 'utf8');
  assert.ok(st.includes('DIKTAT_PFAD') || st.includes('diktatAusBlob'), 'das stueckweise Diktat nutzt diktatAufnahme.ts');
});

t('Die Grenze von zwei Minuten ist aus dem Diktat verschwunden', () => {
  for (const datei of ['../web/src/workspace.ts', '../web/src/workspaceDiktat.ts', '../web/src/diktatStueckel.ts', '../web/src/diktatAufnahme.ts', '../web/src/planTeile.tsx']) {
    const s = readFileSync(new URL(datei, import.meta.url), 'utf8');
    assert.ok(!s.includes('120000'), datei + ' hat keine Zwei-Minuten-Grenze mehr');
    assert.ok(!s.includes('Aufnahme nach zwei Minuten'), datei + ' meldet die alte Grenze nicht mehr');
  }
});

console.log(fails ? '\n' + fails + ' Test(s) fehlgeschlagen' : '\nAlle Tests bestanden');
process.exit(fails ? 1 : 0);
