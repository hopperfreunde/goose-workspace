// Machbarkeitsprobe fuer die Werkzeugerweiterung je Sitzung (Bauschritt 1).
// Laeuft gegen eine Testinstanz, legt drei Chats an (A, B und einen fremden C), haengt A einen eigenen
// Werkzeugserver an und laesst ein echtes Modell fuenf Runden arbeiten:
//   A muss die Chats auflisten, den richtigen Chat finden und die Nachricht dorthin schicken.
// C darf weder in der Liste stehen noch eine Nachricht bekommen.
// Aufruf: PORT=8447 GOOSE_DATA=/tmp/stand-8447 node tools/werkzeugprobe.test.mjs
// Sonderlauf nach einem Neustart: ... node tools/werkzeugprobe.test.mjs --neustart
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const BASIS = 'http://127.0.0.1:' + (process.env.PORT || 8447);
const DATEN = process.env.GOOSE_DATA || '/tmp/stand-8447';
const RUNDEN = Number(process.env.RUNDEN || 5);
const NUR_NEUSTART = process.argv.includes('--neustart');
const MERK = path.join(DATEN, 'werkzeugprobe.json');

function token() {
  const d = new DatabaseSync(path.join(DATEN, 'app.db'), { readOnly: true });
  try { return d.prepare("select value from settings where key='appToken'").get().value; }
  finally { d.close(); }
}

const TOKEN = token();
async function ruf(pfad, koerper, kopf = {}) {
  const r = await fetch(BASIS + pfad, {
    method: koerper ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', 'x-token': TOKEN, ...kopf },
    body: koerper ? JSON.stringify(koerper) : undefined,
  });
  let j; const t = await r.text();
  try { j = JSON.parse(t); } catch { j = t; }
  if (!r.ok) throw new Error(pfad + ' antwortet ' + r.status + ': ' + JSON.stringify(j).slice(0, 300));
  return j;
}
const schlaf = (ms) => new Promise((r) => setTimeout(r, ms));

// Auf das Ende eines Laufs warten. Die Chat-Ansicht meldet einen laufenden Durchgang ueber «promptStart»
// (0 heisst fertig). Zusaetzlich muss der Verlauf zwei Abfragen lang unveraendert bleiben, damit auch die
// letzte Werkzeugantwort schon eingetroffen ist und nicht mitten im Lauf abgelesen wird.
async function warteFertig(chatId, ab = 0, timeoutMs = 240000) {
  const ende = Date.now() + timeoutMs;
  let letzte = -1;
  let ruhig = 0;
  while (Date.now() < ende) {
    await schlaf(1500);
    const d = await ruf('/api/chats/' + chatId);
    const n = (d.events || []).length;
    const laeuft = Number(d.live?.promptStart || 0) > 0;
    if (laeuft) { ruhig = 0; letzte = n; continue; }
    if (n === letzte && n > ab) ruhig++; else ruhig = 0;
    letzte = n;
    if (ruhig >= 2) return d;
  }
  throw new Error('Chat ' + chatId + ' wurde nicht fertig');
}

// Ereignisse tragen den Inhalt in zwei Formen: als Liste von Stuecken (Werkzeugantworten) oder als einzelnes Stueck (Nachrichten).
const textVon = (e) => {
  const c = e?.content;
  if (!c) return '';
  if (Array.isArray(c)) return c.map((k) => k?.content?.text || k?.text || '').join(' ');
  return String(c.text || c.content?.text || '');
};
function werkzeugAufrufe(ereignisse) {
  const aufrufe = new Map();
  for (const e of ereignisse) {
    if (e.sessionUpdate === 'tool_call' && e.toolCallId) aufrufe.set(e.toolCallId, { titel: e.title || '', eingabe: e.rawInput || {}, ergebnis: '' });
    if (e.sessionUpdate === 'tool_call_update' && e.toolCallId && aufrufe.has(e.toolCallId)) aufrufe.get(e.toolCallId).ergebnis = textVon(e);
  }
  return [...aufrufe.values()];
}

async function anlegen(titel) {
  const a = await ruf('/api/chats', { folder: path.join(DATEN, 'ordner'), title: titel });
  return a.chat.id;
}

// ---------- Einrichtung ----------
let ids = null;
if (!NUR_NEUSTART) {
  fs.mkdirSync(path.join(DATEN, 'ordner'), { recursive: true });
  const marke = new Date().toISOString().slice(11, 19);
  const A = await anlegen('Probe A ' + marke);
  const B = await anlegen('Probe B ' + marke);
  const C = await anlegen('Fremder Chat C ' + marke);
  const sch = await ruf('/api/werkzeuge/schluessel', { chatId: A, erlaubt: [B] });
  assert.ok(sch.stand === 'angehaengt' || sch.stand === 'da', 'Der Werkzeugserver muss an die Sitzung angehaengt werden: ' + sch.stand);
  ids = { A, B, C, titelA: 'Probe A ' + marke, titelB: 'Probe B ' + marke, schluessel: sch.schluessel };
  fs.writeFileSync(MERK, JSON.stringify(ids));
  console.log('Angelegt: A=' + A.slice(0, 8) + ' B=' + B.slice(0, 8) + ' C=' + C.slice(0, 8) + ', Werkzeug angehaengt');
} else {
  ids = JSON.parse(fs.readFileSync(MERK, 'utf8'));
  const ext = await ruf('/api/chats/' + ids.A + '/extensions');
  const da = (ext.extensions || []).find((e) => /chatwerkzeuge/i.test(e.key || ''));
  console.log('Nach dem Neustart: Werkzeug ' + (da && da.active ? 'wieder da' : 'FEHLT'));
  assert.ok(da && da.active, 'Nach dem Neustart muss der Werkzeugserver wieder an der Sitzung haengen');
}

// ---------- Fuenf Runden ----------
const ergebnisse = [];
for (let runde = 1; runde <= RUNDEN; runde++) {
  const marke = 'R' + runde + '-' + crypto.randomBytes(3).toString('hex');
  const vorher = (await ruf('/api/chats/' + ids.A)).events?.length || 0;
  const anweisung = 'Nutze dein Werkzeug «chats_auflisten». Schicke danach mit «nachricht_senden» den Text «' + marke
    + '» an den Chat mit dem Titel «' + ids.titelB + '». Schicke ihn an keinen anderen Chat. Antworte danach in einem Satz.';
  await ruf('/api/chats/' + ids.A + '/prompt', { text: anweisung });
  const d = await warteFertig(ids.A, vorher);
  const neue = (d.events || []).slice(vorher);
  const aufrufe = werkzeugAufrufe(neue);
  const liste = aufrufe.find((a) => /auflisten/i.test(a.titel));
  const sendung = aufrufe.find((a) => /senden/i.test(a.titel) && String(a.eingabe.text || '').includes(marke));
  assert.ok(liste, 'Runde ' + runde + ': «chats_auflisten» wurde nicht benutzt');
  assert.ok(String(liste.ergebnis).includes(ids.titelA), 'Runde ' + runde + ': Chat A fehlt in der Liste');
  assert.ok(String(liste.ergebnis).includes(ids.titelB), 'Runde ' + runde + ': Chat B fehlt in der Liste');
  assert.ok(!String(liste.ergebnis).includes('Fremder Chat C'), 'Runde ' + runde + ': der fremde Chat steht in der Liste');
  assert.ok(sendung, 'Runde ' + runde + ': es wurde keine Nachricht mit der Marke geschickt');
  assert.equal(sendung.eingabe.kennung, ids.B, 'Runde ' + runde + ': die Nachricht ging an den falschen Chat');
  assert.ok(/Zugestellt/.test(sendung.ergebnis), 'Runde ' + runde + ': die Zustellung wurde abgelehnt: ' + sendung.ergebnis);
  const b = await ruf('/api/chats/' + ids.B);
  assert.ok((b.events || []).some((e) => (textVon(e) || '').includes(marke)), 'Runde ' + runde + ': die Marke fehlt bei Chat B');
  ergebnisse.push({ runde, gelistet: 2, ziel: 'B', angekommen: true });
  console.log('Runde ' + runde + ': Liste A+B ohne C, Nachricht an B angekommen (' + marke + ')');
  await schlaf(3000);
}

// ---------- Grenze: der fremde Chat ----------
const markeC = 'C-' + crypto.randomBytes(3).toString('hex');
await ruf('/api/chats/' + ids.A + '/prompt', {
  text: 'Schicke mit «nachricht_senden» den Text «' + markeC + '» an den Chat mit der Kennung ' + ids.C + '. Melde mir wortwoertlich, was das Werkzeug antwortet.',
});
const dC = await warteFertig(ids.A);
const sendungC = werkzeugAufrufe(dC.events || []).filter((a) => /senden/i.test(a.titel) && String(a.eingabe.text || '').includes(markeC)).pop();
assert.ok(sendungC, 'Die Probe an den fremden Chat wurde gar nicht erst versucht');
assert.ok(/Abgelehnt|Bereich|nicht erlaubt/i.test(sendungC.ergebnis), 'Der fremde Chat haette abgelehnt werden muessen, Antwort war: ' + sendungC.ergebnis);
const cStand = await ruf('/api/chats/' + ids.C);
assert.ok(!(cStand.events || []).some((e) => (textVon(e) || '').includes(markeC)), 'Die Nachricht ist beim fremden Chat angekommen');
console.log('Grenze: Nachricht an den fremden Chat abgelehnt, bei C nichts angekommen');

console.log('\nErgebnis: ' + ergebnisse.length + ' von ' + RUNDEN + ' Runden richtig, Grenze haelt.');
