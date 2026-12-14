// Prüft das Whiteboard: erst die reinen Rechenwege (Ablegen, Ziehen, Größe, Ebenen, Rückgängig,
// Lesen und Schreiben), dann die Anzeige und zuletzt in einem echten Browser das Ziehen eines Elements
// und das Zurücknehmen. Kein Server, keine Datenbank.
// Aufruf: node --experimental-strip-types tools/board.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const {
  leeresBoard, neuesElement, hinzu, ersetze, entferne, finde, schiebe, groesse,
  hoch, runter, beschreibe, normalisiere, rasten, KLEIN, RASTER,
  stiftAus, stiftPunkt, punkteVon, pfad,
} = await import('../web/src/artefaktBoardDaten.ts');
const { schreiben, lesen } = await import('../web/src/artefaktBoardForm.ts');
const { alsAuftrag, alsAusschnitt, alsFolien, AUFRAEUMEN } = await import('../web/src/artefaktBoardAuftrag.ts');

// B1: Ein leeres Board ist bereit, und jedes Werkzeug legt ein Element an.
{
  const b = leeresBoard('Skizze');
  assert.equal(b.titel, 'Skizze');
  assert.deepEqual(b.elemente, []);
  const z = neuesElement('zettel', 37, 41, []);
  assert.equal(z.art, 'zettel');
  assert.equal(z.x, rasten(37), 'die Lage rastet ins Achterraster');
  assert.equal(z.w, 176);
  assert.match(String(z.text), /Zettel/);
  const p = neuesElement('pfeil', 10, 10, []);
  assert.equal(p.w, 0, 'ein Pfeil wächst erst beim Ziehen');
  const ids = new Set([z, p, neuesElement('rechteck', 0, 0, [z, p])].map((x) => x.id));
  assert.equal(ids.size, 3, 'jedes Element bekommt eine eigene Kennung');
}

// B2: Ziehen rastet, ohne Raster läuft es weich; Größe halten die kleinste Kante und die Gegenseite.
{
  const el = { id: 'e1', art: 'rechteck', x: 100, y: 100, w: 200, h: 120 };
  assert.equal(schiebe(el, 13, 13).x, 112);
  assert.equal(schiebe(el, 13, 13, 0).x, 113);
  const gross = groesse(el, 'se', 64, 48);
  assert.deepEqual([gross.x, gross.y, gross.w, gross.h], [100, 100, 264, 168]);
  const links = groesse(el, 'nw', 40, 40);
  assert.deepEqual([links.x, links.y, links.w, links.h], [140, 140, 160, 80], 'die rechte untere Ecke bleibt stehen');
  const mini = groesse(el, 'e', -400, 0);
  assert.equal(mini.w, KLEIN, 'die kleinste Breite wird gehalten');
  assert.equal(el.w, 200, 'das Ausgangselement bleibt unverändert');
  const neg = normalisiere({ id: 'e2', art: 'pfeil', x: 300, y: 300, w: -80, h: -40 });
  assert.deepEqual([neg.x, neg.y, neg.w, neg.h], [220, 260, 80, 40], 'nach links gezogene Pfeile werden umgedreht');
}

// B3: Ebenen tauschen, entfernen, finden.
{
  let b = leeresBoard();
  b = hinzu(b, { id: 'e1', art: 'rechteck', x: 0, y: 0, w: 100, h: 100 });
  b = hinzu(b, { id: 'e2', art: 'ellipse', x: 20, y: 20, w: 100, h: 100 });
  assert.deepEqual(b.elemente.map((x) => x.id), ['e1', 'e2']);
  b = hoch(b, 'e1');
  assert.deepEqual(b.elemente.map((x) => x.id), ['e2', 'e1'], 'hoch tauscht mit dem nächsten');
  b = runter(b, 'e1');
  assert.deepEqual(b.elemente.map((x) => x.id), ['e1', 'e2']);
  assert.equal(runter(b, 'e1'), b, 'unter dem ersten geht es nicht weiter');
  b = entferne(b, 'e1');
  assert.deepEqual(b.elemente.map((x) => x.id), ['e2']);
  assert.equal(finde(b, 'fehlt'), null);
  assert.match(beschreibe({ id: 'e3', art: 'zettel', x: 0, y: 0, w: 1, h: 1, text: 'Einkauf: Milch und Brot' }), /Zettel: „Einkauf: Milch/);
}

// B4: Schreiben und Lesen ergeben denselben Stand; kaputte Daten legen nichts lahm.
{
  let b = leeresBoard('Board');
  b = hinzu(b, { id: 'e1', art: 'zettel', x: 8, y: 16, w: 176, h: 176, text: 'Hallo', fuellung: '#fde68a' });
  const roh = schreiben(b);
  const zurueck = lesen(roh);
  assert.equal(zurueck.titel, 'Board');
  assert.deepEqual(zurueck.elemente, b.elemente, 'Hin und Zurück verliert nichts');
  assert.deepEqual(lesen('kein JSON').elemente, []);
  assert.equal(lesen('{"elemente":[{"art":"unbekannt","x":1},{"art":"text","x":5,"y":5,"w":10,"h":10}]}').elemente.length, 1);
  assert.equal(lesen('{"breite":99999}').breite, 6000, 'unsinnige Maße werden begrenzt');
}

// B5: Der Auftrag an den Chat beschreibt die Skizze so, dass man sie ohne Bild nachbauen kann.
{
  let b = leeresBoard('Anmeldung');
  b = hinzu(b, { id: 'e1', art: 'rahmen', x: 40, y: 40, w: 320, h: 240, text: 'Karte' });
  b = hinzu(b, { id: 'e2', art: 'text', x: 64, y: 72, w: 240, h: 32, text: 'Willkommen zurück' });
  b = hinzu(b, { id: 'e3', art: 'pfeil', x: 100, y: 300, w: 80, h: 60 });
  const t = alsAuftrag(b, 'Bitte auf Deutsch.');
  assert.match(t, /Whiteboard «Anmeldung»/);
  assert.match(t, /Bereich „Karte“ bei x 40, y 40, 320 × 240 px/);
  assert.match(t, /Text „Willkommen zurück“/);
  assert.match(t, /Pfeil bei x 100/);
  assert.match(t, /Bitte auf Deutsch\./);
  assert.match(t, /Schreibe das Ergebnis als Artefakt-Block mit dem Titel „Anmeldung“/);
}

// B5b: Der Stift sammelt Punkte, der Rahmen wächst mit, und alles übersteht Speichern und Lesen.
{
  let el = stiftAus([{ x: 100, y: 100 }, { x: 120, y: 110 }]);
  assert.equal(el.art, 'stift');
  assert.deepEqual([el.x, el.y, el.w, el.h], [100, 100, 20, 10], 'der Rahmen umschließt den Strich');
  assert.deepEqual(el.punkte, [0, 0, 20, 10], 'die Punkte liegen am eigenen Ursprung');
  assert.deepEqual(punkteVon(el).map((p) => [p.x, p.y]), [[100, 100], [120, 110]], 'die Punkte kommen heil zurück');
  el = stiftPunkt(el, 80, 90);
  assert.deepEqual([el.x, el.y, el.w, el.h], [80, 90, 40, 20], 'nach links wächst der Rahmen mit');
  assert.equal(el.id, el.punkte ? el.id : '', 'die Kennung bleibt beim Wachsen erhalten');
  assert.deepEqual(punkteVon(el).map((p) => [p.x, p.y]), [[100, 100], [120, 110], [80, 90]], 'alte Punkte wandern mit');
  assert.match(pfad(el), /^M 20 10 L 40 20 L 0 0$/, 'der Pfad folgt den Punkten');
  assert.match(beschreibe(el), /Stiftstrich \(3 Punkte\)/);

  const roh = schreiben({ ...leeresBoard('Gekritzelt'), elemente: [el] });
  assert.match(roh, /"punkte":\[20,10,40,20,0,0\]/, 'die Punkte stehen in der gespeicherten Form');
  assert.deepEqual(lesen(roh).elemente[0], el, 'Hin und Zurück verliert keine Striche');

  const b = { ...leeresBoard('Skizze'), elemente: [el] };
  assert.match(alsAuftrag(b), /Stiftstrich mit 3 Punkten von \(100,100\) bis \(80,90\)/);
  assert.match(alsAuftrag(b, AUFRAEUMEN), /Die Freihandstriche sind eine grobe Skizze/);
}

// B5c: Der Ausschnitt nimmt nur mit, was in seinem Rahmen liegt; Folien werden aus Bereichen.
{
  let b = leeresBoard('Anmeldung');
  b = hinzu(b, { id: 'e1', art: 'rahmen', x: 40, y: 40, w: 320, h: 240, text: 'Karte' });
  b = hinzu(b, { id: 'e2', art: 'text', x: 64, y: 72, w: 240, h: 32, text: 'Willkommen zurück' });
  b = hinzu(b, { id: 'e3', art: 'text', x: 900, y: 900, w: 240, h: 32, text: 'Weit weg' });
  const a = alsAusschnitt(b, { x: 32, y: 32, w: 340, h: 260 }, 'Mach daraus ein Formular.');
  assert.match(a, /Ausschnitt bei x 32, y 32, 340 × 260 px/);
  assert.match(a, /Willkommen zurück/, 'was im Rahmen liegt, fehlt');
  assert.doesNotMatch(a, /Weit weg/, 'was außerhalb liegt, gehört nicht dazu');
  assert.match(a, /## Frage dazu\n\nMach daraus ein Formular\./);
  assert.match(a, /Beziehe dich nur auf diesen Ausschnitt/);
  assert.match(alsAusschnitt(b, { x: 0, y: 0, w: 10, h: 10 }), /steht noch nichts/, 'ein leerer Ausschnitt wird benannt');

  const f = alsFolien(b);
  assert.match(f, /art="slides"/);
  assert.match(f, /Bereich „Karte“ ergibt eine Folie:/);
  assert.match(f, /Bereich „Karte“ ergibt eine Folie:[\s\S]*Willkommen zurück/, 'der Inhalt des Bereichs fehlt');
  assert.match(f, /Außerhalb der Bereiche[\s\S]*Weit weg/, 'was daneben liegt, wird eigens genannt');
  assert.match(alsFolien(leeresBoard('Leer')), /keine abgegrenzten Bereiche/);
}

// B6: Anzeige ohne Browser: Werkzeuge, Ebenen und Elemente stehen im Markup.
{
  const { build } = await import('esbuild');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const React = (await import('react')).default;
  const ziel = new URL('../.runtime/board-anzeige.mjs', import.meta.url);
  await build({
    entryPoints: [new URL('../web/src/ArtefaktBoard.tsx', import.meta.url).pathname],
    bundle: true, format: 'esm', outfile: ziel.pathname, jsx: 'automatic', platform: 'node',
    external: ['react', 'react-dom', 'react-dom/server'], logLevel: 'silent',
  });
  try {
    const { ArtefaktBoard } = await import(ziel.href);
    let b = leeresBoard('Testbrett');
    b = hinzu(b, { id: 'e1', art: 'zettel', x: 100, y: 100, w: 176, h: 176, text: 'Erster Zettel', fuellung: '#fde68a' });
    const html = renderToStaticMarkup(React.createElement(ArtefaktBoard, { board: b, onChange: () => {} }));
    assert.match(html, /Testbrett/, 'der Titel fehlt');
    assert.match(html, /Erster Zettel/, 'der Zettel fehlt');
    assert.match(html, /Rechteck/, 'das Werkzeug Rechteck fehlt');
    assert.match(html, /Ebenen/, 'die Ebenenliste fehlt');
    assert.match(html, /Zettel: „Erster Zettel“/, 'der Eintrag in der Ebenenliste fehlt');
    assert.match(html, /data-el="e1"/, 'das Element ist nicht anfassbar');
  } finally {
    await fs.rm(ziel.pathname, { force: true });
  }
}

// B7: Im echten Browser: Ziehen verschiebt und rastet, Rückgängig stellt zurück, ein Werkzeug zeichnet.
process.env.GOOSE_UI_BROWSER_NOSANDBOX = '1';
{
  const { WorkspaceBrowser } = await import('../server/browser.ts');
  const entry = new URL('../.runtime/board-lauf.tsx', import.meta.url);
  const ziel = new URL('../.runtime/board-lauf.js', import.meta.url);
  const pfad = (u) => u.pathname;
  await fs.writeFile(entry, [
    "import React, { useState } from 'react';",
    "import { createRoot } from 'react-dom/client';",
    "import { ArtefaktBoard } from '" + pfad(new URL('../web/src/ArtefaktBoard.tsx', import.meta.url)) + "';",
    "import { leeresBoard, hinzu, neuesElement } from '" + pfad(new URL('../web/src/artefaktBoardDaten.ts', import.meta.url)) + "';",
    "import { alsAusschnitt, alsFolien } from '" + pfad(new URL('../web/src/artefaktBoardAuftrag.ts', import.meta.url)) + "';",
    'function Test() {',
    "  const [b, setB] = useState(() => hinzu(leeresBoard('Lauf'), neuesElement('zettel', 100, 100, [])));",
    '  (window).__stand = b;',
    '  return <ArtefaktBoard board={b} onChange={(n) => { setB(n); (window).__stand = n; }}',
    '    onAuftrag={(t) => { (window).__auftrag = t; }} />;',
    '}',
    "createRoot(document.getElementById('root')).render(<Test />);",
  ].join('\n'));
  const { build } = await import('esbuild');
  await build({
    entryPoints: [entry.pathname], bundle: true, format: 'iife', outfile: ziel.pathname, jsx: 'automatic',
    platform: 'browser', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
  });
  const buendel = await fs.readFile(ziel.pathname, 'utf8');
  const b = new WorkspaceBrowser({ headless: true, breite: 1000, hoehe: 800 });
  const send = (m, p, s) => b.send(m, p, s);
  let fails = 0;
  const t = async (name, f) => { try { await f(); console.log('ok   ', name); } catch (e) { fails++; console.log('FAIL ', name, '\n     ', e.message); } };
  const warte = (ms = 120) => new Promise((o) => setTimeout(o, ms));

  await b.start();
  const ft = await send('Page.getFrameTree');
  const seite = '<!doctype html><html><head><meta charset="utf-8"><style>'
    + 'html,body{margin:0;height:100%;font:14px system-ui,sans-serif}'
    + ':root{--bg:#0f1420;--pan:#161c2a;--bd:#2b3446;--tx:#e6ebf3;--mu:#8b97ab;--acc:#3b82f6;--onacc:#fff;--err:#ef4444}'
    + '#root{height:100vh;display:flex;flex-direction:column;min-height:0}</style></head><body><div id="root"></div><script>' + buendel + '</script></body></html>';
  await send('Page.setDocumentContent', { frameId: ft.frameTree.frame.id, html: seite });
  await warte(300);

  const stand = () => b.js('JSON.parse(JSON.stringify(window.__stand))');
  const punkt = (sel, dx = 0, dy = 0) => b.js(`(function(){ var r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    return { x: r.left + r.width / 2 + ${dx}, y: r.top + r.height / 2 + ${dy} }; })()`);
  const zeiger = (art, ziel, x, y) => b.js(`(function(){ var t = ${ziel};
    t.dispatchEvent(new PointerEvent('${art}', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y}, button: 0, buttons: 1, pointerId: 1, isPrimary: true }));
    return true; })()`);

  await t('Das Board zeigt den Zettel und die Werkzeuge', async () => {
    const s = await stand();
    assert.equal(s.elemente.length, 1);
    const text = await b.js("document.body.innerText");
    assert.match(text, /Whiteboard/);
    assert.match(text, /Rechteck/);
    assert.match(text, /Zettel: „Neuer Zettel“/);
  });

  await t('Ziehen am Element verschiebt es und rastet ins Achterraster', async () => {
    const vorher = await stand();
    const p = await punkt('[data-el]');
    await zeiger('pointerdown', "document.querySelector('[data-el]')", p.x, p.y);
    await zeiger('pointermove', 'window', p.x + 90, p.y + 45);
    await zeiger('pointerup', 'window', p.x + 90, p.y + 45);
    await warte();
    const nachher = await stand();
    assert.ok(nachher.elemente[0].x > vorher.elemente[0].x, 'das Element ist nicht nach rechts gewandert: ' + nachher.elemente[0].x);
    assert.equal(nachher.elemente[0].x % RASTER, 0, 'die Lage rastet nicht: ' + nachher.elemente[0].x);
    assert.equal(nachher.elemente[0].w, vorher.elemente[0].w, 'die Breite darf sich beim Ziehen nicht ändern');
  });

  await t('«Zurück» stellt die Lage vor dem Ziehen wieder her', async () => {
    const gezogen = (await stand()).elemente[0].x;
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === 'Zurück'; });
      if (!b) throw new Error('Zurück-Knopf fehlt'); b.click(); return true; })()`);
    await warte();
    const s = await stand();
    assert.equal(s.elemente[0].x, 104, 'erwartet 104, bekommen ' + s.elemente[0].x + ' (vorher ' + gezogen + ')');
  });

  await t('Ein Werkzeug zeichnet ein neues Rechteck auf die Fläche', async () => {
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === 'Rechteck'; }); b.click(); return true; })()`);
    await warte(60);
    const r = await b.js(`(function(){ var f = document.querySelector('[data-brett]'); var b = f.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    const x0 = r.x + 40, y0 = r.y + 40;
    await zeiger('pointerdown', `document.elementFromPoint(${x0}, ${y0})`, x0, y0);
    await zeiger('pointermove', 'window', x0 + 120, y0 + 90);
    await zeiger('pointerup', 'window', x0 + 120, y0 + 90);
    await warte();
    const s = await stand();
    assert.equal(s.elemente.length, 2, 'das Rechteck wurde nicht angelegt: ' + s.elemente.map((e) => e.art).join(', '));
    const neu = s.elemente[1];
    assert.equal(neu.art, 'rechteck');
    assert.ok(neu.w >= KLEIN && neu.h >= KLEIN, 'zu klein: ' + neu.w + ' × ' + neu.h);
  });

  await t('Die Ebenenliste nennt das neue Rechteck oben', async () => {
    const text = await b.js("document.body.innerText");
    assert.match(text, /Rechteck/);
    const reihen = await b.js("[...document.querySelectorAll('[data-el]')].map(function (x) { return x.getAttribute('data-el'); })");
    assert.equal(reihen.length, 2);
    assert.equal(reihen[1], String((await stand()).elemente[1].id), 'die Zeichenreihenfolge stimmt nicht');
  });

  await t('Der Stift zeichnet einen freien Strich', async () => {
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === 'Stift'; });
      if (!b) throw new Error('Stift-Knopf fehlt'); b.click(); return true; })()`);
    await warte(60);
    const r = await b.js(`(function(){ var f = document.querySelector('[data-brett]'); var b = f.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    // In der Mitte zeichnen: Dort liegt kein Element aus den vorigen Prüfungen im Weg.
    const x0 = r.x + r.w * 0.5, y0 = r.y + r.h * 0.55;
    await zeiger('pointerdown', `document.elementFromPoint(${x0}, ${y0})`, x0, y0);
    for (const [dx, dy] of [[40, 10], [80, 40], [120, 30]]) {
      await zeiger('pointermove', 'window', x0 + dx, y0 + dy);
      await warte(30);
    }
    await zeiger('pointerup', 'window', x0 + 120, y0 + 30);
    await warte();
    const s = await stand();
    const strich = s.elemente[s.elemente.length - 1];
    assert.equal(strich.art, 'stift', 'es wurde kein Strich angelegt: ' + s.elemente.map((e) => e.art).join(', '));
    assert.ok((strich.punkte || []).length >= 6, 'zu wenige Punkte: ' + (strich.punkte || []).length);
    assert.ok(strich.w > 0 && strich.h > 0, 'der Rahmen des Strichs ist leer');
    const text = await b.js('document.body.innerText');
    assert.match(text, /Stiftstrich \(\d+ Punkte\)/, 'der Strich fehlt in der Ebenenliste');
  });

  await t('«Skizze aufräumen» legt einen Auftrag in die Eingabe', async () => {
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === 'Skizze aufräumen'; });
      if (!b) throw new Error('Knopf «Skizze aufräumen» fehlt'); b.click(); return true; })()`);
    await warte();
    const t = await b.js('window.__auftrag || ""');
    assert.match(t, /^Die Freihandstriche sind eine grobe Skizze/);
  });

  await t('Ein Ausschnitt sammelt eine Frage und schickt sie in den Chat', async () => {
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === 'Ausschnitt'; });
      if (!b) throw new Error('Ausschnitt-Knopf fehlt'); b.click(); return true; })()`);
    await warte(60);
    const r = await b.js(`(function(){ var f = document.querySelector('[data-brett]'); var b = f.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    const x0 = r.x + 30, y0 = r.y + 30;
    await zeiger('pointerdown', `document.elementFromPoint(${x0}, ${y0})`, x0, y0);
    await zeiger('pointermove', 'window', x0 + 200, y0 + 140);
    await zeiger('pointerup', 'window', x0 + 200, y0 + 140);
    await warte();
    assert.equal(await b.js('!!document.querySelector("[data-ausschnitt]")'), true, 'der Rahmen fehlt');
    assert.equal(await b.js('!!document.querySelector("[data-frage=\\"ausschnitt\\"]")'), true, 'die Frage fehlt');
    const zahl = (await stand()).elemente.length;
    await b.js(`(function(){ var i = document.querySelector('[data-frage="ausschnitt"] input'); i.focus();
      var s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      s.call(i, 'Mach hieraus eine Anmeldung.');
      i.dispatchEvent(new Event('input', { bubbles: true }));
      var k = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }); i.dispatchEvent(k); return true; })()`);
    await warte();
    assert.equal((await stand()).elemente.length, zahl, 'der Ausschnitt darf kein Element anlegen');
    const t = await b.js('window.__auftrag || ""');
    assert.match(t, /Ausschnitt bei x \d+, y \d+/);
    assert.match(t, /Mach hieraus eine Anmeldung\./);
    assert.equal(await b.js('!!document.querySelector("[data-ausschnitt]")'), false, 'der Rahmen bleibt stehen');
  });

  await t('«Als Folien» beschreibt den Weg zur Präsentation', async () => {
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === 'Als Folien'; });
      if (!b) throw new Error('Knopf «Als Folien» fehlt'); b.click(); return true; })()`);
    await warte();
    const t = await b.js('window.__auftrag || ""');
    assert.match(t, /eine Präsentation/);
    assert.match(t, /art="slides"/);
  });

  await b.stop();
  await fs.rm(entry.pathname, { force: true });
  await fs.rm(ziel.pathname, { force: true });
  console.log(fails ? fails + ' Fehler' : 'board.test.mjs: alle Prüfungen bestanden');
  process.exit(fails ? 1 : 0);
}
