// Prüft das Lesen der Artefakt-Blöcke aus dem Chat und das Bauen der Vorschauseite: node tools/artefakt.test.mjs
// Der Rahmen selbst (iframe) wird hier nicht geprüft, nur der Text, der in ihm landet.
import assert from 'node:assert/strict';

const { sammle, baueSeite, attribut, schluessel, istJsx, vorhabenText, ohneImporte } = await import('../web/src/artefaktModell.ts');

// K1: Ein Block wird gelesen, Titel und Art kommen aus dem Kopf, der Code bleibt vollständig.
{
  const text = 'Schau:\n```artefakt titel="Kasse" art="html"\n<div class="p-4">Hallo</div>\n```\nFertig.';
  const a = sammle([{ kind: 'agent', text }]);
  assert.equal(a.length, 1);
  assert.equal(a[0].titel, 'Kasse');
  assert.equal(a[0].art, 'html');
  assert.equal(a[0].key, 'kasse');
  assert.equal(a[0].fassungen[0].code, '<div class="p-4">Hallo</div>');
}

// K2: Derselbe Titel in einer späteren Antwort ergibt eine neue Fassung, keine zweite Karte.
{
  const a = sammle([
    { kind: 'agent', text: '```artefakt titel="Kasse"\n<div>eins</div>\n```' },
    { kind: 'user', text: 'größer bitte' },
    { kind: 'agent', text: '```artefakt titel="Kasse"\n<div>zwei</div>\n```' },
  ]);
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].fassungen.map((f) => f.nr), [1, 2]);
  assert.equal(a[0].fassungen[1].code, '<div>zwei</div>');
  assert.equal(a[0].fassungen[1].nachricht, 1);
}

// K3: Ohne Titel wird ein Name vergeben, damit die Karte nicht ohne Beschriftung dasteht.
{
  const a = sammle([{ kind: 'agent', text: '```artefakt\n<p>x</p>\n```' }]);
  assert.equal(a.length, 1);
  assert.match(a[0].titel, /^Artefakt /);
}

// K4: Angaben im Kopf dürfen in Anführungszeichen stehen oder nicht.
{
  assert.equal(attribut(' titel="Kasse"', 'titel'), 'Kasse');
  assert.equal(attribut(" art='react'", 'art'), 'react');
  assert.equal(attribut(' titel=Kasse art=html', 'titel'), 'Kasse');
  assert.equal(attribut('', 'titel'), '');
}

// K5: JSX wird erkannt, volle HTML Seiten aber nicht.
{
  assert.equal(istJsx('const App = () => <div>x</div>;'), true);
  assert.equal(istJsx('<div class="p-4">x</div>'), false);
  assert.equal(istJsx('<!doctype html><html><body><App /></body></html>'), false);
  assert.equal(istJsx('<script type="text/babel">x</script>'), true);
  // Ein fertiges HTML-Stück mit eigenem Skript bleibt HTML, auch wenn darin ein Pfeil vorkommt.
  assert.equal(istJsx('<div id="a">x</div><script>document.getElementById("a").onclick = () => { x = 1 < 2; };</script>'), false);
}

// K6: Die gebaute Seite enthält den Code, die Fehlerwache und bei Bedarf Tailwind.
{
  const seite = baueSeite('<div class="p-4">Hallo</div>', 'html');
  assert.match(seite, /^<!doctype html>/);
  assert.match(seite, /<div class="p-4">Hallo<\/div>/);
  assert.ok(seite.includes('gooseArtefakt'), 'die Fehlerwache fehlt');
  assert.ok(seite.includes('cdn.tailwindcss.com'), 'Tailwind fehlt bei Klassen ohne eigenes Aussehen');
  assert.ok(!baueSeite('<style>.a{}</style><div class="a">x</div>', 'html').includes('cdn.tailwindcss.com'), 'mit eigenem Aussehen kein Tailwind');
}

// K7: Eine volle HTML Seite bleibt erhalten; Wache und Kopf werden in den head gesetzt, nichts wird verdoppelt.
{
  const seite = baueSeite('<!doctype html><html><head><title>Kasse</title></head><body><p>x</p></body></html>', 'html');
  assert.ok(seite.includes('<title>Kasse</title>'));
  assert.equal(seite.match(/<meta charset/g)?.length, 1);
  assert.ok(seite.indexOf('gooseArtefakt') < seite.indexOf('<body>'));
}

// K8: JSX bekommt React, ReactDOM und Babel, der Code steht als text/babel darin.
{
  const seite = baueSeite('const App = () => <div>x</div>;\nReactDOM.createRoot(document.getElementById("root")).render(<App />);', '');
  assert.ok(seite.includes('react.production.min.js'));
  assert.ok(seite.includes('react-dom.production.min.js'));
  assert.ok(seite.includes('babel.min.js'));
  assert.ok(seite.includes('type="text/babel"'));
  assert.ok(seite.includes('<div id="root"></div>'));
}

// K9: Der Text für die Vorhabenliste nennt Ziel, Abnahmekriterien und den Quelltext.
{
  const a = sammle([{ kind: 'agent', text: '```artefakt titel="Kasse"\n<div>x</div>\n```' }]);
  const t = vorhabenText(a[0], a[0].fassungen[0]);
  assert.match(t, /## Ziel/);
  assert.match(t, /## Abnahmekriterien/);
  assert.match(t, /```html/);
  assert.match(t, /v1/);
}

// K10: Der Schlüssel ist stabil und verträgt Umlaute.
{
  assert.equal(schluessel('Kassen-Übersicht'), 'kassen-uebersicht');
  assert.equal(schluessel('  A b  '), 'a-b');
}

// K11: Die Artefakt-Regel hängt an jeder Nachricht und verschwindet wieder aus dem angezeigten Text.
{
  const cs = await import('../server/chatstil.ts');
  const db = { getSetting: () => null };
  const mit = cs.anhaengen('Baue mir eine Kasse', db);
  assert.ok(mit.includes('Baue mir eine Kasse'), 'die Nachricht selbst bleibt vorn');
  assert.ok(mit.includes('artefakt titel='), 'die Regel fehlt');
  assert.equal(cs.ohneHinweis(mit).trim(), 'Baue mir eine Kasse', 'die Regel muss im Verlauf unsichtbar sein');
}

// K12: Die React-Vorschau muss laufen. Babel setzt beim Einsetzen die Art des Skripts aus dem Merkmal „data-type“;
// mit data-type="script" entsteht ein Element, das kein Browser ausführt, und die Fläche bleibt weiß.
{
  const seite = baueSeite('const a = <div className="p-4">hallo</div>;', 'react');
  assert.match(seite, /type="text\/babel"/, 'der JSX-Block fehlt');
  assert.ok(!/data-type=/.test(seite), 'data-type würde das Skript unausführbar machen');
  assert.match(seite, /ReactDOM|react-dom/, 'ReactDOM fehlt');
}

// K13: Übliche Import-Zeilen aus dem Modell werden zu Zugriffen auf das bereitgestellte React.
{
  assert.equal(ohneImporte("import React from 'react';"), '');
  assert.equal(ohneImporte("import React, { useState } from 'react';"), 'const { useState } = React;');
  assert.equal(ohneImporte("import { createRoot } from 'react-dom/client';"), 'const { createRoot } = ReactDOM;');
  assert.equal(ohneImporte('export default App;'), 'App;');
  const seite = baueSeite("import React from 'react';\nfunction App(){return <b>x</b>;}", 'react');
  assert.ok(!/\bimport\s+React/.test(seite), 'der Import steht noch in der Seite');
}

// K17: Der Artefakt-Hinweis lässt sich abschalten. Dann geht weniger Text mit, der Stil bleibt aber erhalten.
{
  const cs = await import('../server/chatstil.ts');
  const aus = { getSetting: (k) => (k === 'artefaktHinweis' ? 'off' : null) };
  const ohne = cs.anhaengen('Hallo', aus);
  assert.ok(!ohne.includes('artefakt titel='), 'der Artefakt-Hinweis geht trotzdem mit');
  assert.equal(cs.artefaktAn(aus), false);
  assert.equal(cs.artefaktAn({ getSetting: () => null }), true, 'Werkseinstellung ist an');
  assert.ok(ohne.includes('<chatstil>'), 'der Stilhinweis muss bleiben');
  assert.equal(cs.ohneHinweis(ohne).trim(), 'Hallo');
  const an = cs.anhaengen('Hallo', { getSetting: () => null });
  assert.ok(an.includes('artefakt titel='), 'eingeschaltet fehlt der Hinweis');
}

console.log('artefakt.test.mjs: alle Prüfungen bestanden');

// K14: Zoom bleibt in seinen Grenzen, «Passend» holt eine breite Seite in eine schmale Fläche.
{
  const { zoome, passend, ZOOM_MIN, ZOOM_MAX } = await import('../web/src/artefaktLeinwand.ts');
  assert.equal(zoome(1, 10), ZOOM_MAX);
  assert.equal(zoome(1, 0.01), ZOOM_MIN);
  assert.equal(zoome(1, 1.1), 1.1);
  const z = passend(900, 700, 1180, 900, 1);
  assert.ok(z > 0.2 && z <= 1, 'Zoom liegt im Rahmen: ' + z);
  assert.ok(passend(900, 700, 1180, 900, 3) < z, 'Drei Fassungen brauchen mehr Platz als eine');
  assert.equal(passend(2000, 2000, 390, 780, 1), 1, 'Kleine Geräte werden nicht künstlich vergrößert');
}

// K15: Der Auftrag an den Chat nennt Titel, Markierung, Text und Baustein und lässt alles Übrige unangetastet.
{
  const { baueAuftrag, BAUSTEINE, beschreibe } = await import('../web/src/artefaktLeinwand.ts');
  const m = { nr: 1, selector: 'div:nth-of-type(2)', tag: 'div', text: 'Speisekarte', notiz: 'mehr Luft zum Rand',
    masse: { abstand: 8, ecken: 4, schrift: 14 }, stil: { abstand: 18 } };
  const t = baueAuftrag({ titel: 'Kasse', nr: 2, react: false, marker: [m], texte: [{ selector: 'h1', alt: 'Hallo', neu: 'Willkommen' }], bausteine: [BAUSTEINE[0]] });
  assert.match(t, /Kasse/);
  assert.match(t, /Fassung v2/);
  assert.match(t, /mehr Luft zum Rand/);
  assert.match(t, /Innenabstand 18px/);
  assert.match(t, /„Hallo“ wird zu „Willkommen“/);
  assert.match(t, /### Karte/);
  assert.match(t, /bleibt unverändert/);
  assert.match(beschreibe(m), /div:nth-of-type\(2\)/);
  assert.ok(t.length < 20000, 'Der Auftrag bleibt kurz genug für die Eingabe');
}

// K16: Die fertige Seite bringt den Begleiter mit, damit Markierungen und Feinjustierung im Rahmen ankommen.
{
  const seite = baueSeite('<div class="p-4">Hallo</div>', 'html');
  assert.ok(seite.includes('gooseArtefakt'), 'Der Begleiter ist eingebaut');
  assert.ok(seite.includes('/artefakt/tailwind.js'), 'Tailwind kommt aus der eigenen App');
  assert.ok(!seite.includes('cdn.tailwindcss.com"><'), 'Der Umweg über das Netz ist nur der Rückfall');
}
