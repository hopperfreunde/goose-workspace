// Prüft das Eigenschaften-Panel: erst die reinen Rechenwege (Werte, Farben, Worte für den Auftrag), dann in einem
// echten Browser, dass der Begleiter jede Eigenschaft sofort anwendet und alles wieder zurücknimmt.
// Aufruf: node --experimental-strip-types tools/stil.test.mjs
import assert from 'node:assert/strict';
import { WorkspaceBrowser } from '../server/browser.ts';
import { MITMACH } from '../web/src/artefaktMitarbeit.ts';

const { zahl, hexFarbe, farbe, istAusgang, aenderungen, ausgangswerte, hatStil, kurzStil, LEERE_MASSE } =
  await import('../web/src/artefaktStilWerte.ts');

// P1: Der Regler zeigt den eingestellten Wert, sonst den tatsächlichen, sonst einen sinnvollen Ausgangswert.
assert.equal(zahl({ abstand: 20 }, { abstand: 8, ecken: 4, schrift: 14 }, 'abstand'), 20);
assert.equal(zahl({}, { abstand: 8, ecken: 4, schrift: 14 }, 'abstand'), 8);
assert.equal(zahl({}, undefined, 'schrift'), 16);
assert.equal(zahl({}, { abstand: 0, ecken: 0, schrift: 14, staerke: 700 }, 'staerke'), 700);

// P2: Farben aus dem Browser werden zu Hex, damit der Farbwähler sie annimmt.
assert.equal(hexFarbe('rgb(17, 24, 39)'), '#111827');
assert.equal(hexFarbe('rgba(17, 24, 39, 0.5)'), '#111827');
assert.equal(hexFarbe('#ABC'), '#aabbcc');
assert.equal(hexFarbe('#111827'), '#111827');
assert.equal(hexFarbe('transparent', '#ffffff'), '#ffffff');
assert.equal(farbe({}, { ...LEERE_MASSE, fuellung: 'rgba(0, 0, 0, 0)' }, 'fuellung'), '#ffffff');
assert.equal(farbe({ fuellung: 'rgb(248, 250, 252)' }, LEERE_MASSE, 'fuellung'), '#f8fafc');

// P3: Ein Wert, der wieder dem Ausgang entspricht, verlässt die Liste.
assert.equal(istAusgang('abstand', 8, { abstand: 8 }), true);
assert.equal(istAusgang('abstand', 9, { abstand: 8 }), false);
assert.equal(istAusgang('farbe', '#000000', { abstand: 0, ecken: 0, schrift: 14, farbe: 'rgb(0, 0, 0)' }), true);
assert.equal(istAusgang('ausricht', 'left', { abstand: 0, ecken: 0, schrift: 14, ausricht: 'start' }), true);
assert.equal(istAusgang('ausricht', 'center', { abstand: 0, ecken: 0, schrift: 14, ausricht: 'start' }), false);

// P4: Die Änderungen stehen in fester Reihenfolge und in Worten, die im Auftrag verständlich sind.
assert.deepEqual(aenderungen({ breite: 240, abstand: 20 }).map((x) => x.text), ['Innenabstand 20px', 'Breite 240px']);
assert.deepEqual(aenderungen({ farbe: '#111827', ausricht: 'center', staerke: 700 }).map((x) => x.text),
  ['Schriftstärke 700', 'Schriftfarbe #111827', 'Ausrichtung mittig']);
assert.deepEqual(ausgangswerte({ abstand: 20, farbe: '#111827' }, { abstand: 8, ecken: 4, schrift: 14, farbe: 'rgb(0, 0, 0)' }),
  ['Innenabstand 8px', 'Schriftfarbe #000000']);
assert.equal(hatStil({}), false);
assert.equal(hatStil({ abstand: 20 }), true);
assert.equal(kurzStil({}), 'unverändert');

// P5: Der Auftrag an den Chat nennt alten und neuen Stand jeder Eigenschaft.
{
  const { baueAuftrag, beschreibe } = await import('../web/src/artefaktLeinwand.ts');
  const m = { nr: 1, selector: '#karte', tag: 'div', text: 'Karte', notiz: '',
    masse: { abstand: 8, ecken: 4, schrift: 14, farbe: '#000000' },
    stil: { abstand: 20, farbe: '#111827', ausricht: 'center' } };
  const t = baueAuftrag({ titel: 'Kasse', nr: 2, react: false, marker: [m], texte: [], bausteine: [] });
  assert.match(t, /So sieht es jetzt aus: Innenabstand 8px, Schriftfarbe #000000, Ausrichtung links\./);
  assert.match(t, /So soll es aussehen: Innenabstand 20px, Schriftfarbe #111827, Ausrichtung mittig\./);
  assert.match(beschreibe(m), /#karte/);
}

// P6: Der Begleiter kennt alle Eigenschaften und ist gültiges Programm.
{
  const code = MITMACH.replace(/^<script>/, '').replace(/<\/script>$/, '');
  assert.doesNotThrow(() => new Function(code), 'Der Rahmencode muss sich übersetzen lassen');
  for (const feld of ['abstand', 'rand', 'ecken', 'rahmen', 'schatten', 'schrift', 'staerke', 'farbe', 'fuellung', 'ausricht', 'breite', 'hoehe']) {
    assert.match(code, new RegExp('\\b' + feld + ': \\["'), 'die Eigenschaft ' + feld + ' fehlt');
  }
  assert.match(code, /boxSizing = "border-box"/, 'Breite und Höhe rechnen mit dem Rahmen');
}

// P7: Das Panel zeichnet ohne Absturz und zeigt den tatsächlichen Wert des Elements.
{
  const { build } = await import('esbuild');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const React = (await import('react')).default;
  const fs = await import('node:fs/promises');
  const ziel = new URL('../.runtime/stil-panel.mjs', import.meta.url);
  await build({
    entryPoints: [new URL('../web/src/ArtefaktEigenschaften.tsx', import.meta.url).pathname],
    bundle: true, format: 'esm', outfile: ziel.pathname, jsx: 'automatic', platform: 'node',
    external: ['react', 'react-dom', 'react-dom/server'], logLevel: 'silent',
  });
  try {
    const { ArtefaktEigenschaften } = await import(ziel.href);
    const m = { nr: 1, selector: '#karte', tag: 'div', text: 'Hallo', notiz: '',
      masse: { abstand: 8, ecken: 4, schrift: 14, rand: 0, rahmen: 1, schatten: 0, staerke: 400,
        farbe: '#000000', fuellung: '#ffffff', ausricht: 'left', breite: 200, hoehe: 80 },
      stil: { abstand: 20, farbe: '#111827' } };
    const teile = { markierModus: false, texte: [], onMarkieren: () => {}, onStil: () => {}, onStilZurueck: () => {}, onText: () => {}, onZurueck: () => {} };
    const html = renderToStaticMarkup(React.createElement(ArtefaktEigenschaften, { ...teile, aktiv: m }));
    assert.match(html, /Innenabstand/, 'der Regler fehlt');
    assert.match(html, />20 px</, 'der Regler zeigt nicht den eingestellten Wert');
    assert.match(html, /value="20"/, 'der Schieberegler steht nicht auf 20');
    assert.match(html, /Geändert an diesem Element/, 'die Liste der Änderungen fehlt');
    assert.match(html, /Schriftfarbe #111827/, 'die Farbe steht nicht in der Liste');
    const leer = renderToStaticMarkup(React.createElement(ArtefaktEigenschaften, { ...teile, aktiv: null }));
    assert.match(leer, /Klicke in die Vorschau/, 'ohne Auswahl fehlt die Erklärung');
  } finally {
    await fs.rm(ziel.pathname, { force: true });
  }
}

process.env.GOOSE_UI_BROWSER_NOSANDBOX = '1';
const b = new WorkspaceBrowser({ headless: true, breite: 900, hoehe: 700 });
const send = (m, p, s) => b.send(m, p, s);
let fails = 0;
const t = async (name, f) => { try { await f(); console.log('ok   ', name); } catch (e) { fails++; console.log('FAIL ', name, '\n     ', e.message); } };

const seite = `<!doctype html><html><head><meta charset="utf-8"><style>
 body { margin: 0; font: 16px system-ui, sans-serif; }
 #karte { padding: 8px; border: 1px solid #ddd; font-size: 14px; width: 200px; height: 80px; box-sizing: border-box; margin: 0; }
</style></head><body>
<div id="karte"><h2 id="titel">Hallo</h2></div>
<script>
  window.__meldungen = [];
  window.addEventListener('message', function (e) {
    if (e.data && e.data.gooseArtefakt) window.__meldungen.push(e.data);
  });
</script>
${MITMACH}
</body></html>`;

const befehl = (d) => `(function(){ window.postMessage(Object.assign({ gooseArtefakt: 'befehl' }, ${JSON.stringify(d)}), '*'); return true; })()`;

await b.start();
const ft = await send('Page.getFrameTree');
await send('Page.setDocumentContent', { frameId: ft.frameTree.frame.id, html: seite });

await t('Klick meldet die tatsächlichen Werte des Elements', async () => {
  await b.js(befehl({ art: 'markieren', an: true }));
  await b.js(`(function(){ document.getElementById('karte').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; })()`);
  await new Promise((o) => setTimeout(o, 100));
  const m = await b.js(`window.__meldungen.filter(function (x) { return x.gooseArtefakt === 'ziel'; }).pop()`);
  assert.equal(m.tag, 'div');
  assert.match(m.selector, /#karte/);
  assert.equal(m.masse.abstand, 8);
  assert.equal(m.masse.schrift, 14);
  assert.equal(m.masse.rahmen, 1);
  assert.equal(m.masse.breite, 200);
  assert.equal(m.masse.hoehe, 80);
  assert.equal(m.masse.farbe, '#000000');
  assert.equal(m.masse.fuellung, '#ffffff');
  assert.equal(m.masse.ausricht, 'left');
});

await t('Jede Eigenschaft wirkt sofort im Rahmen', async () => {
  await b.js(befehl({ art: 'stil', selector: '#karte', werte: { abstand: 20, rand: 12, ecken: 10, rahmen: 3, schatten: 20,
    schrift: 22, staerke: 700, farbe: '#111827', fuellung: '#f8fafc', ausricht: 'center', breite: 240, hoehe: 120 } }));
  const s = await b.js(`(function(){ var el = document.getElementById('karte'), c = getComputedStyle(el), r = el.getBoundingClientRect();
    return { abstand: c.paddingTop, rand: c.marginTop, ecken: c.borderTopLeftRadius, rahmen: c.borderTopWidth, art: c.borderTopStyle,
      schatten: c.boxShadow, schrift: c.fontSize, staerke: c.fontWeight, farbe: c.color, fuellung: c.backgroundColor,
      ausricht: c.textAlign, breite: Math.round(r.width), hoehe: Math.round(r.height) }; })()`);
  assert.equal(s.abstand, '20px');
  assert.equal(s.rand, '12px');
  assert.equal(s.ecken, '10px');
  assert.equal(s.rahmen, '3px');
  assert.equal(s.art, 'solid', 'aus der dünnen Linie wird ein sichtbarer Rahmen');
  assert.match(s.schatten, /20px/, 'der Weichzeichner des Schattens: ' + s.schatten);
  assert.equal(s.schrift, '22px');
  assert.equal(s.staerke, '700');
  assert.equal(s.farbe, 'rgb(17, 24, 39)');
  assert.equal(s.fuellung, 'rgb(248, 250, 252)');
  assert.equal(s.ausricht, 'center');
  assert.equal(s.breite, 240, 'die Breite gilt samt Rahmen');
  assert.equal(s.hoehe, 120);
});

await t('Eine einzelne Eigenschaft lässt die anderen in Ruhe', async () => {
  await b.js(befehl({ art: 'stil', selector: '#karte', werte: { schrift: 18 } }));
  const s = await b.js(`(function(){ var c = getComputedStyle(document.getElementById('karte'));
    return [c.fontSize, c.paddingTop, c.borderTopWidth, c.textAlign]; })()`);
  assert.deepEqual(s, ['18px', '20px', '3px', 'center']);
});

await t('«zurueck» stellt den Stand des Quelltextes wieder her', async () => {
  await b.js(befehl({ art: 'zurueck' }));
  const s = await b.js(`(function(){ var el = document.getElementById('karte'), c = getComputedStyle(el), r = el.getBoundingClientRect();
    return [c.paddingTop, c.marginTop, c.borderTopLeftRadius, c.borderTopWidth, c.borderTopStyle, c.boxShadow,
      c.fontSize, c.fontWeight, c.textAlign, Math.round(r.width), Math.round(r.height), el.getAttribute('style')]; })()`);
  assert.deepEqual(s.slice(0, 8), ['8px', '0px', '0px', '1px', 'solid', 'none', '14px', '400']);
  assert.ok(['start', 'left'].includes(s[8]), 'Ausrichtung zurückgesetzt: ' + s[8]);
  assert.equal(s[9], 200);
  assert.equal(s[10], 80);
  assert.ok(!String(s[11] || '').includes('width'), 'kein Rest der gesetzten Breite: ' + s[11]);
});

await b.stop();
console.log(fails ? fails + ' Fehler' : 'stil.test.mjs: alle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
