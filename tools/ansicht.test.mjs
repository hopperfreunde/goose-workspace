// Prüft den Feinschliff der Leinwand: Ansicht-Verlauf (zurück und vor), Navigator-Rechnung und Vollbild.
// Dazu eine Quelltextprüfung, dass Bühne, Panel, Werkzeuge und Diktat wirklich verdrahtet sind.
// Aufruf: node --experimental-strip-types tools/ansicht.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const {
  gleich, neuMerken, nimmZurueck, nimmVor,
  karteMasse, sichtFenster, imInhalt, versatzFuerPunkt, inhaltMasse,
  vollbildMoeglich, vollbildUmschalten, imVollbild,
} = await import('../web/src/artefaktAnsicht.ts');

const A = (zoom, x = 0, y = 0) => ({ zoom, versatz: { x, y } });

// V1: Der Verlauf merkt sich Stände, aber keine Wiederholungen und nicht mehr als die Obergrenze.
{
  let l = [];
  l = neuMerken(l, A(1));
  l = neuMerken(l, A(1, 0.2, 0.2), 40);        // so gut wie derselbe Stand
  assert.equal(l.length, 1, 'fast gleiche Stände werden nicht doppelt gemerkt');
  l = neuMerken(l, A(1, 40, 0));
  assert.equal(l.length, 2, 'ein echter Schritt kommt dazu');
  assert.equal(gleich(A(1.0001), A(1)), true, 'winzige Zoom-Unterschiede zählen nicht');
  const eng = neuMerken(neuMerken(neuMerken([], A(1)), A(2)), A(3), 2);
  assert.deepEqual(eng.map((x) => x.zoom), [2, 3], 'die Obergrenze schneidet die ältesten Stände ab');
}

// V2: Zurück und vor ergeben zusammen wieder den Ausgangsstand.
{
  assert.equal(nimmZurueck([], [], A(1)), null, 'ohne Verlauf gibt es nichts zurückzunehmen');
  assert.equal(nimmVor([], [], A(1)), null, 'ohne Vorgriff gibt es nichts vorzuholen');
  const alt = [A(1), A(2)];
  const r = nimmZurueck(alt, [], A(3));
  assert.equal(r.jetzt.zoom, 2);
  assert.deepEqual(r.zurueck.map((x) => x.zoom), [1]);
  assert.deepEqual(r.vor.map((x) => x.zoom), [3], 'der verlassene Stand liegt für «vor» bereit');
  const v = nimmVor(r.zurueck, r.vor, r.jetzt);
  assert.equal(v.jetzt.zoom, 3, 'vor holt den verlassenen Stand zurück');
  assert.equal(v.vor.length, 0);
  // Die Stände werden kopiert: Ein späteres Schieben verändert den Verlauf nicht rückwirkend.
  const stand = A(1);
  const kopie = neuMerken([], stand)[0];
  stand.versatz.x = 99;
  assert.equal(kopie.versatz.x, 0);
}

// V3: Der sichtbare Ausschnitt folgt Zoom und Verschiebung, so wie die Bühne rechnet.
{
  const inhalt = { w: 1000, h: 800 };
  const ganz = sichtFenster({ platte: inhalt, inhalt, zoom: 1, versatz: { x: 0, y: 0 } });
  assert.deepEqual(ganz, { x: 0, y: 0, w: 1000, h: 800 }, 'bei 100 Prozent ist alles zu sehen');
  const halb = sichtFenster({ platte: inhalt, inhalt, zoom: 2, versatz: { x: 0, y: 0 } });
  assert.deepEqual(halb, { x: 250, y: 200, w: 500, h: 400 }, 'doppelter Zoom zeigt die halbe Fläche, mittig');
  const rechts = sichtFenster({ platte: inhalt, inhalt, zoom: 2, versatz: { x: 100, y: 0 } });
  assert.equal(rechts.x, 200, 'nach rechts geschoben beginnt der Ausschnitt weiter rechts');
  assert.equal(rechts.w, 500);
  const begrenzt = imInhalt(rechts, inhalt);
  assert.equal(begrenzt.w, 500);
  assert.deepEqual(imInhalt({ x: -800, y: -800, w: 200, h: 200 }, inhalt), { x: 0, y: 0, w: 0, h: 0 }, 'außerhalb bleibt nichts übrig');
}

// V4: Ein Klick auf die Übersichtskarte holt den Punkt in die Mitte.
{
  const inhalt = { w: 1000, h: 800 };
  assert.deepEqual(versatzFuerPunkt({ inhalt, zoom: 2, punkt: { x: 500, y: 400 } }), { x: 0, y: 0 });
  assert.deepEqual(versatzFuerPunkt({ inhalt, zoom: 2, punkt: { x: 0, y: 0 } }), { x: 1000, y: 800 },
    'die linke obere Ecke braucht den größten Versatz');
  assert.deepEqual(versatzFuerPunkt({ inhalt, zoom: 1, punkt: { x: 750, y: 400 } }), { x: -250, y: 0 }, 'rechts der Mitte wird negativ geschoben');
}

// V5: Maßstab der Karte, Inhalt der Bühne und Vollbild ohne Browser.
{
  const k = karteMasse({ w: 1000, h: 800 }, { w: 156, h: 108 });
  assert.ok(k > 0.13 && k < 0.14, 'die Karte passt in ihren Platz: ' + k);
  assert.equal(karteMasse({ w: 40, h: 30 }, { w: 156, h: 108 }), 1, 'kleine Flächen werden nicht vergrößert');
  assert.deepEqual(inhaltMasse(3, 390, 780, 20), { w: 1210, h: 780 });
  assert.deepEqual(inhaltMasse(1, 834, 1112), { w: 834, h: 1112 });
  assert.equal(vollbildMoeglich(), false, 'ohne Browser gibt es kein Vollbild');
  assert.equal(imVollbild(), false);
  assert.equal(await vollbildUmschalten(null), false, 'ohne Browser schaltet Vollbild nicht');
}

// V6: Die Teile sind wirklich eingebaut und nicht nur vorhanden.
{
  const lies = (p) => fs.readFile(new URL('../web/src/' + p, import.meta.url), 'utf8');
  const buehne = await lies('ArtefaktBuehne.tsx');
  assert.match(buehne, /ArtefaktNavigator/, 'der Navigator fehlt in der Bühne');
  assert.match(buehne, /vollbildUmschalten/, 'der Vollbildknopf fehlt');
  assert.match(buehne, /onAnsichtZurueck/, 'Ansicht zurück fehlt');
  assert.match(buehne, /e\.key === ','/, 'die Taste für Ansicht zurück fehlt');
  const panel = await lies('ArtefaktPanel.tsx');
  assert.match(panel, /useAnsichtVerlauf/, 'der Verlauf ist nicht angeschlossen');
  assert.match(panel, /kannZurueck=\{ansicht\.kannZurueck\}/, 'die Bühne erfährt nichts vom Verlauf');
  const nav = await lies('ArtefaktNavigator.tsx');
  assert.match(nav, /versatzFuerPunkt/, 'der Navigator springt nicht auf Klicks');
  assert.match(nav, /sichtFenster/, 'der Navigator zeigt den Ausschnitt nicht');
  const diktat = await lies('ArtefaktDiktat.tsx');
  assert.match(diktat, /diktatStarten/, 'das Diktat nutzt nicht die vorhandene Aufnahme');
  assert.match(diktat, /abbrechen/, 'das Diktat wird beim Verlassen nicht verworfen');
  for (const datei of ['ArtefaktWerkzeug.tsx', 'ArtefaktEigenschaften.tsx']) {
    const s = await lies(datei);
    assert.match(s, /DiktatKnopf/, 'das Diktat fehlt in ' + datei);
  }
}

// V7: Anzeige ohne Browser: Übersichtskarte, Zurück-Knöpfe und Diktat stehen im Markup.
{
  const { build } = await import('esbuild');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const React = (await import('react')).default;
  const ziel = new URL('../.runtime/ansicht-anzeige.mjs', import.meta.url);
  await build({
    entryPoints: [new URL('../web/src/ArtefaktBuehne.tsx', import.meta.url).pathname],
    bundle: true, format: 'esm', outfile: ziel.pathname, jsx: 'automatic', platform: 'node',
    external: ['react', 'react-dom', 'react-dom/server'], logLevel: 'silent',
  });
  const { ArtefaktBuehne } = await import(ziel.href);
  const artefakt = { key: 'k', titel: 'Kasse', art: 'html', fassungen: [{ nr: 1, code: '<b>x</b>' }, { nr: 2, code: '<b>y</b>' }] };
  const html = renderToStaticMarkup(React.createElement(ArtefaktBuehne, {
    artefakt, seiten: { 1: '<b>x</b>', 2: '<b>y</b>' }, nr: 2, nebeneinander: true, geraet: 'breit',
    zoom: 0.8, versatz: { x: 10, y: -20 }, markierModus: false, marker: [], wahlIndex: 1,
    rahmen: { current: [] }, onZoom: () => {}, onVersatz: () => {}, onWahlIndex: () => {}, onGeraet: () => {},
    onNebeneinander: () => {}, onMarkieren: () => {}, onGestalten: () => {}, gestalten: false, onBereit: () => {},
    nonce: 1, kannZurueck: true, kannVor: false, onAnsichtZurueck: () => {}, onAnsichtVor: () => {},
  }));
  assert.match(html, /Letzte Ansicht zurück/, 'der Zurück-Knopf fehlt');
  assert.match(html, /Ansicht wieder vor/, 'der Vor-Knopf fehlt');
  assert.match(html, /v1 ·/, 'die Fassungen stehen auf der Bühne');
  assert.match(html, /width:\s*1180px/, 'die Gerätegröße wird gesetzt');
  assert.doesNotMatch(html, /Vollbild/, 'ohne Browser gibt es keinen Vollbildknopf');

  // Die Übersichtskarte ist ein eigenes Stück Anzeige; sie kennt keine Messung und lässt sich allein prüfen.
  const ziel2 = new URL('../.runtime/navigator-anzeige.mjs', import.meta.url);
  await build({
    entryPoints: [new URL('../web/src/ArtefaktNavigator.tsx', import.meta.url).pathname],
    bundle: true, format: 'esm', outfile: ziel2.pathname, jsx: 'automatic', platform: 'node',
    external: ['react', 'react-dom', 'react-dom/server'], logLevel: 'silent',
  });
  const { ArtefaktNavigator } = await import(ziel2.href);
  const karte = renderToStaticMarkup(React.createElement(ArtefaktNavigator, {
    anzahl: 2, breite: 390, hoehe: 780, platte: { w: 1000, h: 700 }, zoom: 1, versatz: { x: 0, y: 0 }, onVersatz: () => {},
  }));
  assert.match(karte, /Übersicht/, 'die Beschriftung der Karte fehlt');
  assert.match(karte, /Klicken oder ziehen/, 'die Bedienung der Karte fehlt');
  assert.match(karte, /border:1.5px solid var\(--acc\)/, 'der sichtbare Ausschnitt ist nicht gezeichnet');
  assert.match(karte, /touch-action:none/, 'die Karte nimmt keine Fingerzüge an');
  assert.equal((karte.match(/aria-hidden="true"/g) || []).length, 3, 'zwei Fassungen und der Ausschnitt werden gezeichnet');
}

console.log('ansicht.test.mjs: alle Prüfungen bestanden');
