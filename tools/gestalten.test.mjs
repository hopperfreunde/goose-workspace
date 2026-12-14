// Prüft den Gestaltungsmodus in einem echten Browser: Auswahl mit acht Griffen, Ziehen am Raster, Skalieren
// an der Ecke, Text im Element ändern und alles zurücknehmen. Startet dafür das mitgelieferte Kopflos-Chromium,
// setzt eine kleine Testseite ein und schickt echte Zeigerereignisse. Kein Server, keine Datenbank.
// Aufruf: node --experimental-strip-types tools/gestalten.test.mjs
import assert from 'node:assert/strict';
import { WorkspaceBrowser } from '../server/browser.ts';
import { GESTALTEN } from '../web/src/artefaktGestalten.ts';

process.env.GOOSE_UI_BROWSER_NOSANDBOX = '1';

const b = new WorkspaceBrowser({ headless: true, breite: 900, hoehe: 700 });
const send = (m, p, s) => b.send(m, p, s);
let fails = 0;
const t = async (name, f) => { try { await f(); console.log('ok   ', name); } catch (e) { fails++; console.log('FAIL ', name, '\n     ', e.message); } };

const seite = `<!doctype html><html><head><meta charset="utf-8"><style>
 body { margin: 0; font: 16px system-ui, sans-serif; }
 #buehne { position: relative; width: 800px; height: 400px; background: #f8fafc; }
 .karte { position: absolute; left: 40px; top: 40px; width: 200px; height: 100px; background: #fff; border: 1px solid #ddd; }
 #titel { margin: 8px; font-size: 20px; }
</style></head><body>
<div id="buehne">
  <div class="karte" id="karte"><h2 id="titel">Hallo</h2><p id="text">Welt</p></div>
</div>
<script>
  window.__meldungen = [];
  window.addEventListener('message', function (e) {
    if (e.data && e.data.gooseArtefakt) window.__meldungen.push(e.data);
  });
</script>
${GESTALTEN}
</body></html>`;

const zeiger = (art, ziel, x, y, opt = '') => `(function(){
  var t = ${ziel};
  t.dispatchEvent(new PointerEvent('${art}', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y},
    button: 0, buttons: 1, pointerId: 1, isPrimary: true${opt} }));
  return true;
})()`;

await b.start();
const ft = await send('Page.getFrameTree');
await send('Page.setDocumentContent', { frameId: ft.frameTree.frame.id, html: seite });

await t('Befehl «gestalten» schaltet den Modus ein', async () => {
  await b.js(`(function(){ window.postMessage({ gooseArtefakt: 'befehl', art: 'gestalten', an: true }, '*'); return true; })()`);
  await new Promise((o) => setTimeout(o, 100));
  assert.equal(await b.js('document.body.style.cursor'), 'default');
});

await t('Klick wählt ein Element, acht Griffe erscheinen', async () => {
  const r = await b.js(`(function(){ var b = document.getElementById('karte').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await b.js(zeiger('pointerdown', "document.getElementById('karte')", r[0], r[1]));
  await b.js(zeiger('pointerup', "window", r[0], r[1], ', button: 0, buttons: 0'));
  const n = await b.js(`document.querySelectorAll('[data-griff]').length`);
  assert.equal(n, 8, 'es müssen acht Griffe sein, gefunden: ' + n);
  const m = await b.js(`window.__meldungen.filter(function (x) { return x.gooseArtefakt === 'gestaltwahl'; }).pop()`);
  assert.equal(m.tag, 'div');
  assert.match(m.selector, /#karte/);
});

await t('Ziehen rastet am Achterraster ein und meldet die Lage', async () => {
  const r = await b.js(`(function(){ var b = document.getElementById('karte').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await b.js(zeiger('pointerdown', "document.getElementById('karte')", r[0], r[1]));
  await b.js(zeiger('pointermove', "window", r[0] + 37, r[1] + 13));
  await b.js(zeiger('pointerup', "window", r[0] + 37, r[1] + 13, ', button: 0, buttons: 0'));
  const tr = await b.js(`document.getElementById('karte').style.transform`);
  assert.equal(tr, 'translate(40px, 16px)', 'gezogen: ' + tr);
  const m = await b.js(`window.__meldungen.filter(function (x) { return x.gooseArtefakt === 'aenderung' && x.art === 'lage'; }).pop()`);
  assert.deepEqual([m.dx, m.dy, m.breite, m.hoehe, m.altBreite, m.altHoehe], [40, 16, 202, 102, 202, 102]);
});

await t('Skalieren am Eckgriff ändert Breite und Höhe', async () => {
  const r = await b.js(`(function(){ var b = document.getElementById('karte').getBoundingClientRect(); return [b.right, b.bottom]; })()`);
  await b.js(zeiger('pointerdown', "document.querySelector('[data-griff=\"se\"]')", r[0], r[1]));
  await b.js(zeiger('pointermove', "window", r[0] + 40, r[1] + 24));
  await b.js(zeiger('pointerup', "window", r[0] + 40, r[1] + 24, ', button: 0, buttons: 0'));
  const m = await b.js(`window.__meldungen.filter(function (x) { return x.gooseArtefakt === 'aenderung' && x.art === 'lage'; }).pop()`);
  assert.equal(m.breite, 240, 'Breite: ' + m.breite);
  assert.ok(m.hoehe > 100 && m.hoehe <= 136, 'Höhe: ' + m.hoehe);
  assert.equal(m.altBreite, 202, 'die ursprüngliche Breite bleibt gemerkt');
});

await t('Doppelklick schreibt den Text um', async () => {
  await b.js(`(function(){
    var el = document.getElementById('titel');
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    el.innerText = 'Servus';
    // Im Kopflos-Betrieb hat das Fenster keinen Fokus, deshalb wird blur von Hand ausgelöst.
    el.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
    return true;
  })()`);
  const m = await b.js(`window.__meldungen.filter(function (x) { return x.gooseArtefakt === 'aenderung' && x.art === 'text'; }).pop()`);
  assert.ok(m, 'keine Textänderung gemeldet');
  assert.equal(m.neuText, 'Servus');
  assert.equal(m.altText, 'Hallo');
});

await t('«gestaltenZurueck» stellt den Stand des Quelltextes wieder her', async () => {
  await b.js(`(function(){ window.postMessage({ gooseArtefakt: 'befehl', art: 'gestaltenZurueck' }, '*'); return true; })()`);
  const stand = await b.js(`(function(){ var el = document.getElementById('karte');
    return [el.style.transform, el.style.width, el.style.height, document.getElementById('titel').innerText]; })()`);
  assert.deepEqual(stand, ['', '', '', 'Hallo']);
  const n = await b.js(`document.querySelectorAll('[data-griff]').length`);
  assert.equal(n, 0, 'nach dem Zurücknehmen bleibt kein Rahmen stehen');
});

await t('Ohne Gestaltungsmodus bleibt die Seite unberührt', async () => {
  const r = await b.js(`(function(){
    window.postMessage({ gooseArtefakt: 'befehl', art: 'gestalten', an: false }, '*');
    var b = document.getElementById('karte').getBoundingClientRect();
    document.getElementById('karte').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: b.left + 5, clientY: b.top + 5, button: 0, buttons: 1, pointerId: 2, isPrimary: true }));
    return document.getElementById('karte').style.transform;
  })()`);
  assert.equal(r, '');
});

await b.stop();
console.log(fails ? fails + ' Fehler' : 'gestalten.test.mjs: alle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
