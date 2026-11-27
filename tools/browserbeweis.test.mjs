// Prüft den Browserbeweis (Fahrplan S12, Spike): Schritte des Prüfers im Wegwerf-Browser, Bilder als Beleg,
// ein absichtlich falsches Kriterium bleibt «nicht belegt», und die Belegart macht die Prüfkarte grün.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { WorkspaceBrowser } from '../server/browser.ts';
import * as bb from '../server/browserbeweis.ts';
import * as pruefkarte from '../server/pruefkarte.ts';

let fails = 0; const t = async (n, f) => { try { await f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };

// Seite mit zwei Wegen und ohne jede Warnung: das dritte Kriterium sucht etwas, das es nicht gibt
const seite = '<!doctype html><html><head><meta charset="utf-8"><title>Notizen</title></head><body>'
  + '<h1>Notizen</h1><ul id="liste"></ul>'
  + '<button id="neu">Notiz anlegen</button>'
  + '<input id="feld"><button id="speichern">Speichern</button><p id="ausgabe"></p>'
  + '<script>'
  + 'document.getElementById("neu").onclick=()=>{const li=document.createElement("li");li.textContent="Neue Notiz";document.getElementById("liste").appendChild(li);};'
  + 'document.getElementById("speichern").onclick=()=>{document.getElementById("ausgabe").textContent="Gespeichert: "+document.getElementById("feld").value;};'
  + '</script></body></html>';

const web = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(seite); });
await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const port = web.address().port;
const bilder = fs.mkdtempSync(path.join(os.tmpdir(), 'beweis-'));
const b = new WorkspaceBrowser({ headless: true, breite: 900, hoehe: 620, proxy: { erlaubteZiele: ['127.0.0.1:' + port, 'localhost:' + port] } });

await t('Schritte lesen: nur Bekanntes kommt durch', () => {
  const roh = [
    { tu: 'gehe', url: '/' }, { tu: 'quatsch', text: 'x' }, { tu: 'klick', text: ' Notiz   anlegen ' },
    { tu: 'sieht' }, { tu: 'warte', ms: 999999 }, { tu: 'js', ausdruck: 'document.title', gleich: 'Notizen' },
  ];
  const st = bb.schritteLesen(roh);
  assert.deepEqual(st.map((x) => x.tu), ['gehe', 'klick', 'warte', 'js']);
  assert.equal(st[1].text, 'Notiz anlegen', 'Leerraum wird zusammengezogen');
  assert.equal(st[2].ms, 15000, 'Wartezeit ist gedeckelt');
  assert.deepEqual(bb.schritteLesen('unsinn'), []);
  assert.equal(bb.schritteLesen(Array.from({ length: 40 }, () => ({ tu: 'warte', ms: 1 }))).length, 20);
});

await t('Marke und Dateiname', () => {
  assert.equal(bb.brauchtBrowser('K1 [Oberfläche] Knopf erscheint'), true);
  assert.equal(bb.brauchtBrowser('K2 [Durchstich] Weg von Klick bis Datenbank'), true);
  assert.equal(bb.brauchtBrowser('K3 [Server] Endpunkt antwortet'), false);
  assert.equal(bb.dateiName(['v-67', 'K1']), 'v-67-K1.png');
  assert.equal(bb.dateiName(['../../etc', 'K 1']), 'etc-K-1.png', 'nichts bricht aus dem Ordner aus');
});

// Zwei Kriterien, die zutreffen, und eines, das absichtlich falsch ist
const adresse = 'http://127.0.0.1:' + port + '/';
const auftraege = [
  { k: 'K1', text: 'K1 [Oberfläche] Nach dem Klick auf «Notiz anlegen» steht «Neue Notiz» in der Liste', schritte: bb.schritteLesen([{ tu: 'gehe', url: '/' }, { tu: 'klick', text: 'Notiz anlegen' }, { tu: 'sieht', text: 'Neue Notiz' }]) },
  { k: 'K2', text: 'K2 [Durchstich] Eine eingetippte Notiz erscheint nach dem Speichern als gespeichert', schritte: bb.schritteLesen([{ tu: 'gehe', url: '/' }, { tu: 'klick', text: 'Speichern' }, { tu: 'tippe', text: 'Einkauf' }, { tu: 'klick', text: 'Speichern' }, { tu: 'sieht', text: 'Gespeichert: Einkauf' }]) },
  { k: 'K3', text: 'K3 [Oberfläche] Beim Anlegen erscheint die Warnung «Speicher voll»', schritte: bb.schritteLesen([{ tu: 'gehe', url: '/' }, { tu: 'klick', text: 'Notiz anlegen' }, { tu: 'sieht', text: 'Speicher voll' }]) },
];

let lauf = null;
await t('Lauf gegen die Seite, Messung und zwei Bilder mit Ergebnis', async () => {
  lauf = await bb.beweisen(b, { adresse, auftraege, bildOrdner: bilder, vorhaben: 'v-67', zeitgrenzeMs: 120000 });
  assert.equal(lauf.kriterien.length, 3);
  assert.ok(lauf.dauerMs > 0, 'Dauer in Millisekunden gemessen');
  const [k1, k2, k3] = lauf.kriterien;
  assert.equal(k1.ok, true); assert.equal(k1.beleg, 'browser');
  assert.equal(k2.ok, true); assert.equal(k2.beleg, 'browser');
  assert.equal(k3.ok, false, 'das falsche Kriterium besteht nicht');
  assert.equal(k3.beleg, 'keiner', 'und ist damit nicht belegt');
  assert.match(k3.grund, /nicht zu sehen: Speicher voll/);
  assert.ok(k1.dauerMs > 0 && k2.dauerMs > 0);
  assert.equal(lauf.ok, false, 'der ganze Lauf ist nicht bestanden, weil K3 fehlt');
});

await t('Bilder liegen als PNG im Ordner, je Kriterium eines', () => {
  const da = fs.readdirSync(bilder).filter((f) => f.endsWith('.png')).sort();
  assert.deepEqual(da, ['v-67-K1.png', 'v-67-K2.png', 'v-67-K3.png']);
  for (const f of da) { const buf = fs.readFileSync(path.join(bilder, f)); assert.equal(buf[0], 0x89); assert.equal(buf.toString('latin1', 1, 4), 'PNG'); assert.ok(buf.length > 2000, f + ' hat Inhalt'); }
  assert.equal(lauf.bilder.length, 3);
});

await t('Belegart browser macht die Prüfkarte grün, «keiner» bleibt grau', () => {
  const karte = pruefkarte.ausBericht({ urteil: 'FAIL', info: { mitPruefer: true, kriterien: lauf.kriterien.map((k, i) => ({ k: k.k, kriterium: k.k + ' ' + auftraege[i].text.replace(/^K\d /, ''), erfuellt: k.ok ? true : null, beleg: k.beleg, grund: k.grund })) } });
  const z = pruefkarte.zaehlen(karte, new Set());
  assert.equal(z.gruen, 2, 'zwei Kriterien mit Browserbeleg');
  assert.equal(z.grau, 1, 'das unbelegte bleibt grau');
  assert.equal(z.rot, 0, 'nichts wird rot, es ist nur nicht belegt');
});

await t('Ohne Schritte oder mit Browserfehler bleibt es «nicht belegt»', async () => {
  const e1 = await bb.beweisen(b, { adresse, auftraege: [{ k: 'K1', schritte: [] }], bildOrdner: bilder, vorhaben: 'leer' });
  assert.equal(e1.kriterien[0].ok, false); assert.equal(e1.kriterien[0].beleg, 'keiner'); assert.match(e1.kriterien[0].grund, /keine Schritte/);
  const e2 = await bb.beweisen(b, { adresse, auftraege: bb.schritteLesen ? [{ k: 'K2', schritte: bb.schritteLesen([{ tu: 'js', ausdruck: 'nichtVorhanden.x' }]) }] : [], bildOrdner: bilder, vorhaben: 'fehler' });
  assert.equal(e2.kriterien[0].ok, false); assert.equal(e2.kriterien[0].beleg, 'keiner'); assert.match(e2.kriterien[0].grund, /Browser Fehler/);
});

await t('Zeitgrenze bricht ab, ohne den Lauf zu blockieren', async () => {
  const e = await bb.beweisen(b, { adresse, auftraege: [{ k: 'K1', schritte: bb.schritteLesen([{ tu: 'warte', ms: 15000 }]) }, { k: 'K2', schritte: bb.schritteLesen([{ tu: 'sieht', text: 'Notizen' }]) }], bildOrdner: bilder, vorhaben: 'grenze', zeitgrenzeMs: 50 });
  assert.equal(e.kriterien.length, 2);
  assert.ok(e.kriterien.every((x) => x.ok === false));
  assert.ok(e.kriterien.some((x) => /Zeitgrenze/.test(String(x.grund))));
});

await b.stop(); web.close();
fs.rmSync(bilder, { recursive: true, force: true });
console.log(fails ? fails + ' Fehler' : 'browserbeweis: alle Proben bestanden');
process.exit(fails ? 1 : 0);
