// Prüft die Folien: Lesen des Foliensatzes (JSON, Text mit Trennern, Zäune), Blättern und Zählen,
// den Vorlagenauftrag, die gezeichneten Blätter und zuletzt im echten Browser das Weiterblättern.
// Aufruf: node --experimental-strip-types tools/folien.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const {
  leseFolien, blaettern, zaehlText, vorlagenAuftrag, istFolienArt, leererSatz, VORLAGEN,
} = await import('../web/src/artefaktFolienDaten.ts');
const { folienHtml } = await import('../web/src/artefaktFolienHtml.ts');

const DATEN = JSON.stringify({
  titel: 'Zukunft der Arbeit',
  untertitel: 'Ein Ausblick',
  fuss: 'Intern · 2026',
  folien: [
    { titel: 'Zukunft der Arbeit', untertitel: 'Wie wir morgen arbeiten' },
    { titel: 'Drei Beobachtungen', punkte: ['Erstens', 'Zweitens', 'Drittens'] },
    { titel: 'Nicht ganz so', punkte: ['a', 'b'], vorlage: 'zitat' },
    { titel: 'Vergleich', vorlage: 'zwei', punkte: ['links 1', 'links 2', 'rechts 1'] },
    { titel: 'Schluss', vorlage: 'gibtsnicht' },
  ],
});

// F1: JSON wird gelesen, Vorlagen werden gesetzt und geprüft.
{
  const s = leseFolien(DATEN);
  assert.equal(s.titel, 'Zukunft der Arbeit');
  assert.equal(s.fuss, 'Intern · 2026');
  assert.equal(s.folien.length, 5, 'fünf Folien');
  assert.equal(s.folien[0].vorlage, 'titel', 'die erste Folie ist ein Deckblatt');
  assert.equal(s.folien[1].vorlage, 'inhalt');
  assert.deepEqual(s.folien[1].punkte, ['Erstens', 'Zweitens', 'Drittens']);
  assert.equal(s.folien[2].vorlage, 'zitat', 'eine genannte Vorlage bleibt');
  assert.equal(s.folien[3].vorlage, 'zwei');
  assert.equal(s.folien[4].vorlage, 'inhalt', 'eine unbekannte Vorlage wird zur Inhaltsfolie');
  assert.equal(leseFolien('{ "folien": [] }').folien.length, 0, 'ohne Folien bleibt es leer statt zu brechen');
  assert.equal(leseFolien('').folien.length, 0);
}

// F2: Zäune und erklärender Text davor stören nicht.
{
  const s = leseFolien('Hier ist der Foliensatz:\n```json\n' + DATEN + '\n```\nViel Spaß.');
  assert.equal(s.folien.length, 5);
  assert.equal(s.folien[0].titel, 'Zukunft der Arbeit');
}

// F3: Ohne JSON wird der Text an Zeilen mit «---» geteilt; Markdown-Zeichen fallen weg.
{
  const s = leseFolien('## Erste Folie\n- Punkt A\n* Punkt B\n\n---\n\n## Zweite Folie\n1. Eins\n\n---\nDritte Folie');
  assert.equal(s.folien.length, 3);
  assert.equal(s.folien[0].titel, 'Erste Folie');
  assert.deepEqual(s.folien[0].punkte, ['Punkt A', 'Punkt B']);
  assert.equal(s.folien[0].vorlage, 'titel');
  assert.deepEqual(s.folien[1].punkte, ['Eins']);
  assert.equal(s.folien[2].titel, 'Dritte Folie');
  assert.ok(s.folien[2].vorlage !== 'titel');
}

// F4: HTML-Seiten werden erkannt und getrennt aufbewahrt.
{
  const s = leseFolien('<div class="a">Eins</div>\n---\n<div class="b">Zwei</div>');
  assert.equal(s.folien.length, 2);
  assert.match(s.folien[0].html, /class="a"/);
  assert.match(s.folien[1].html, /class="b"/);
}

// F5: Blättern bleibt an den Enden stehen, Zählen ist ehrlich.
{
  assert.equal(blaettern(0, -1, 5), 0, 'vor der ersten Folie geht es nicht weiter');
  assert.equal(blaettern(0, 1, 5), 1);
  assert.equal(blaettern(4, 1, 5), 4, 'nach der letzten Folie ist Schluss');
  assert.equal(blaettern(3, 0, 5), 3, 'ohne Richtung bleibt es stehen');
  assert.equal(blaettern(2, 1, 1), 0, 'bei einer einzigen Folie bleibt es bei 0');
  assert.equal(zaehlText(0, 5), 'Folie 1 von 5');
  assert.equal(zaehlText(9, 5), 'Folie 5 von 5', 'die Anzeige läuft nicht über');
  assert.equal(istFolienArt('slides'), true);
  assert.equal(istFolienArt('Folien'), true);
  assert.equal(istFolienArt('react'), false);
  assert.equal(leererSatz('Probe').folien.length, 2);
}

// F6: Der Vorlagenauftrag nennt Vorlage, Stelle und die Artefaktangabe.
{
  const t = vorlagenAuftrag('Zukunft der Arbeit', 2, 5, 'zitat');
  assert.match(t, /Zitat/);
  assert.match(t, /Stelle 4 von 6/);
  assert.match(t, /art="slides"/);
  assert.match(t, /Zukunft der Arbeit/);
  const alle = VORLAGEN.map((v) => vorlagenAuftrag('X', 0, 2, v.key));
  assert.equal(new Set(alle).size, VORLAGEN.length, 'jede Vorlage ergibt einen eigenen Auftrag');
}

// F7: Die Blätter werden gezeichnet: Deckblatt, Stichpunkte, Seitenzahl.
{
  const { build } = await import('esbuild');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const React = (await import('react')).default;
  const ziel = new URL('../.runtime/folien-anzeige.mjs', import.meta.url);
  await fs.mkdir(new URL('../.runtime/', import.meta.url), { recursive: true });
  try {
    await build({
      entryPoints: [new URL('../web/src/ArtefaktFolienBlatt.tsx', import.meta.url).pathname],
      bundle: true, format: 'esm', outfile: ziel.pathname, jsx: 'automatic', platform: 'node',
      define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const { ArtefaktFolienBlatt } = await import(ziel.href);
    const s = leseFolien(DATEN);
    const deck = renderToStaticMarkup(React.createElement(ArtefaktFolienBlatt, { folie: s.folien[0], nr: 0, anzahl: 5, satz: s }));
    assert.match(deck, /Zukunft der Arbeit/);
    assert.match(deck, /Wie wir morgen arbeiten/);
    assert.match(deck, /1 \/ 5/, 'die Seitenzahl steht auf dem Blatt');
    const inhalt = renderToStaticMarkup(React.createElement(ArtefaktFolienBlatt, { folie: s.folien[1], nr: 1, anzahl: 5, satz: s }));
    assert.match(inhalt, /Drei Beobachtungen/);
    assert.match(inhalt, /Zweitens/);
    assert.match(inhalt, /2 \/ 5/);
    const zitat = renderToStaticMarkup(React.createElement(ArtefaktFolienBlatt, { folie: s.folien[2], nr: 2, anzahl: 5, satz: s }));
    assert.match(zitat, /Nicht ganz so/);
    const zwei = renderToStaticMarkup(React.createElement(ArtefaktFolienBlatt, { folie: s.folien[3], nr: 3, anzahl: 5, satz: s }));
    assert.match(zwei, /links 1/);
    assert.match(zwei, /rechts 1/);
  } finally {
    await fs.rm(ziel.pathname, { force: true });
  }
}

// F8: Die HTML-Fassung enthält alle Blätter und lässt sich drucken.
{
  const s = leseFolien(DATEN);
  const html = folienHtml(s, 'Zukunft der Arbeit');
  assert.equal((html.match(/class="blatt/g) || []).length, 5, 'jede Folie ist ein Blatt');
  assert.match(html, /Zukunft der Arbeit/);
  assert.match(html, /Intern · 2026/);
  assert.match(html, /@media print/, 'beim Drucken wird jede Folie eine Seite');
  assert.match(html, /<!doctype html>/i);
}

// F9: Im echten Browser: Blättern mit Knopf und Pfeiltaste, Übersicht springt zur Seite.
process.env.GOOSE_UI_BROWSER_NOSANDBOX = '1';
{
  const { WorkspaceBrowser } = await import('../server/browser.ts');
  const entry = new URL('../.runtime/folien-lauf.tsx', import.meta.url);
  const ziel = new URL('../.runtime/folien-lauf.js', import.meta.url);
  const pfad = (u) => u.pathname;
  await fs.writeFile(entry, [
    "import React from 'react';",
    "import { createRoot } from 'react-dom/client';",
    "import { ArtefaktFolien } from '" + pfad(new URL('../web/src/ArtefaktFolien.tsx', import.meta.url)) + "';",
    'const DATEN = ' + JSON.stringify(DATEN) + ';',
    "createRoot(document.getElementById('root')).render(<ArtefaktFolien titel=\"Zukunft der Arbeit\" code={DATEN} nr={1} schmal={false} onAuftrag={(t) => { (window).__auftrag = t; }} />);",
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

  const knopf = (text) => `(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === ${JSON.stringify(text)}; }); if (!b) throw new Error('Knopf fehlt: ' + ${JSON.stringify(text)}); b.click(); return true; })()`;

  await t('Der Foliensatz beginnt auf dem Deckblatt', async () => {
    const text = await b.js('document.body.innerText');
    assert.match(text, /Folie 1 von 5/);
    assert.match(text, /Zukunft der Arbeit/);
    assert.match(text, /1 \/ 5/);
  });

  await t('Ein Knopf blättert weiter, eine Pfeiltaste zurück', async () => {
    await b.js(knopf('›'));
    await warte();
    let text = await b.js('document.body.innerText');
    assert.match(text, /Folie 2 von 5/);
    assert.match(text, /Drei Beobachtungen/);
    assert.match(text, /Zweitens/, 'die Stichpunkte stehen auf dem Blatt');
    await b.js(`(function(){ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); return true; })()`);
    await warte();
    text = await b.js('document.body.innerText');
    assert.match(text, /Folie 1 von 5/);
    await b.js(`(function(){ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); return true; })()`);
    await warte();
    text = await b.js('document.body.innerText');
    assert.match(text, /Folie 5 von 5/, 'Ende springt zur letzten Folie');
  });

  await t('Die Übersicht zeigt alle Seiten und springt auf Klick', async () => {
    await b.js(knopf('Übersicht'));
    await warte();
    const text = await b.js('document.body.innerText');
    assert.match(text, /4\. Vergleich/);
    assert.match(text, /5\. Schluss/);
    await b.js(`(function(){ var bs = Array.from(document.querySelectorAll('button'));
      var b = bs.find(function (x) { var s = Array.from(x.querySelectorAll('span')).map(function (y) { return y.textContent.trim(); }); return s.indexOf('4. Vergleich') >= 0; });
      if (!b) throw new Error('Kachel fehlt'); b.click(); return true; })()`);
    await warte();
    const danach = await b.js('document.body.innerText');
    assert.match(danach, /Folie 4 von 5/);
    assert.match(danach, /rechts 1/);
  });

  await t('Eine Vorlage legt einen Auftrag in die Eingabe, ohne den Satz zu ändern', async () => {
    await b.js(knopf('Folie einfügen'));
    await warte();
    await b.js(`(function(){ var b = Array.from(document.querySelectorAll('button')).find(function (x) { return /Abschnitt/.test(x.textContent); }); if (!b) throw new Error('Vorlage fehlt'); b.click(); return true; })()`);
    await warte();
    const auftrag = await b.js('window.__auftrag || ""');
    assert.match(auftrag, /Abschnitt/);
    assert.match(auftrag, /art="slides"/);
    const text = await b.js('document.body.innerText');
    assert.match(text, /Folie 4 von 5/, 'die Vorschau bleibt, wo sie war');
  });

  await b.stop();
  await fs.rm(entry.pathname, { force: true });
  await fs.rm(ziel.pathname, { force: true });
  console.log(fails ? fails + ' Fehler' : 'folien.test.mjs: alle Prüfungen bestanden');
  process.exit(fails ? 1 : 0);
}
