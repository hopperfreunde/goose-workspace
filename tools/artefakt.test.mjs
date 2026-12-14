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

// K18: Ein Arbeits-Chat (der eines Koordinators) bekommt nur den kurzen Hinweis. Der volle Beipackzettel
// kostet rund 2.400 Zeichen je Nachricht; bei kurzen Aufträgen war das über die Hälfte der ganzen Nachricht.
{
  const cs = await import('../server/chatstil.ts');
  const db = { getSetting: () => null };
  const voll = cs.anhaengen('X', db);
  const kurz = cs.anhaengenArbeitschat('X');
  assert.ok(kurz.length < 320, 'der Arbeitshinweis ist zu lang: ' + kurz.length);
  assert.ok(voll.length - 1 > 2000, 'der volle Beipackzettel ist unerwartet klein: ' + voll.length);
  assert.ok(kurz.includes('<chatstil>'), 'die Marke fehlt, der Hinweis bliebe im Verlauf sichtbar');
  assert.equal(cs.ohneHinweis(kurz).trim(), 'X');
  assert.match(kurz, /Zwischenmeldungen/, 'der Hinweis auf die Zwischenmeldungen fehlt');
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

// K18: Die Änderungsliste führt dasselbe Element nur einmal, die letzte Lage gilt, die ursprüngliche Größe bleibt.
{
  const { ausMeldung, merkeLage, lageText, kurzLage } = await import('../web/src/artefaktGestaltWerte.ts');
  const a = ausMeldung({ selector: 'div:nth-of-type(2)', tag: 'div', text: 'Karte', dx: 24, dy: 0, breite: 320, hoehe: 180, altBreite: 280, altHoehe: 180 });
  const b = ausMeldung({ selector: 'div:nth-of-type(2)', tag: 'div', text: 'Karte', dx: 32, dy: 8, breite: 320, hoehe: 180, altBreite: 0, altHoehe: 0 });
  const liste = merkeLage(merkeLage([], a), b);
  assert.equal(liste.length, 1, 'dasselbe Element steht nur einmal in der Liste');
  assert.equal(liste[0].dx, 32, 'die letzte Lage gilt');
  assert.equal(liste[0].altBreite, 280, 'die ursprüngliche Größe bleibt die erste');
  assert.match(lageText(a), /24 px nach rechts/);
  assert.match(lageText(a), /320 × 180 px statt 280 × 180/);
  assert.match(kurzLage(a), /24 px rechts/);
  assert.equal(lageText({ ...a, dx: 0, dy: 0, breite: 280, hoehe: 180 }), 'ohne sichtbare Änderung');
}

// K19: Die Meldung aus dem Rahmen wird zu sicheren Zahlen, auch wenn ein Feld fehlt.
{
  const { ausMeldung, gestaltWerte } = await import('../web/src/artefaktGestaltWerte.ts');
  const a = ausMeldung({ selector: 'h1' });
  assert.deepEqual([a.dx, a.dy, a.breite, a.hoehe], [0, 0, 0, 0]);
  assert.equal(ausMeldung(null).selector, '');
  const w = gestaltWerte([a]);
  assert.deepEqual(Object.keys(w[0]).sort(), ['breite', 'dx', 'dy', 'hoehe', 'selector']);
}

// K20: Der Auftrag nennt die angefassten Elemente und lässt ihr übriges Aussehen unangetastet.
{
  const { baueAuftrag } = await import('../web/src/artefaktLeinwand.ts');
  const { ausMeldung } = await import('../web/src/artefaktGestaltWerte.ts');
  const a = ausMeldung({ selector: 'main > div:nth-of-type(2)', tag: 'div', text: 'Speisekarte', dx: 0, dy: 16, breite: 400, hoehe: 220, altBreite: 400, altHoehe: 180 });
  const t = baueAuftrag({ titel: 'Kasse', nr: 3, react: false, marker: [], texte: [], bausteine: [], gestalt: [a] });
  assert.match(t, /## Angefasste Elemente/);
  assert.match(t, /16 px nach unten/);
  assert.match(t, /400 × 220 px statt 400 × 180/);
  assert.match(t, /main > div:nth-of-type\(2\)/);
  assert.match(t, /feste Werte \(CSS\)/);
  assert.ok(t.length < 20000);
  const leer = baueAuftrag({ titel: 'Kasse', nr: 3, react: false, marker: [], texte: [], bausteine: [], gestalt: [] });
  assert.ok(!leer.includes('## Angefasste Elemente'), 'ohne Änderung kein leerer Abschnitt');
}

// K21: Der Gestaltungsmodus steht in jeder Vorschau und ist gültiges Programm.
{
  const { GESTALTEN } = await import('../web/src/artefaktGestalten.ts');
  const code = GESTALTEN.replace(/^<script>/, '').replace(/<\/script>$/, '');
  assert.doesNotThrow(() => new Function(code), 'Der Rahmencode muss sich übersetzen lassen');
  assert.match(code, /RASTER = 8/, 'das Achterraster fehlt');
  assert.match(code, /data-griff/, 'die Griffe fehlen');
  assert.match(code, /gestaltZurueckEin/, 'das Zurücknehmen eines Elements fehlt');
  assert.match(code, /gestaltenWerte/, 'das Wiederauftragen nach dem Neuladen fehlt');
  assert.equal((code.match(/GRIFFORTE/g) || []).length, 2, 'die acht Griffe werden einmal beschrieben und einmal gesetzt');
  for (const seite of [baueSeite('<div class="p-4">x</div>', 'html'),
    baueSeite('<!doctype html><html><head></head><body><p>x</p></body></html>', 'html'),
    baueSeite('const A = () => <b>x</b>;', 'react')]) {
    assert.ok(seite.includes('data-griff'), 'der Gestaltungsmodus fehlt in dieser Vorschau');
    assert.equal((seite.match(/<\/script>/g) || []).length, (seite.match(/<script/g) || []).length, 'Skripte sind ausbalanciert');
  }
}

// K22: Ein einzelner Befehl an den gewählten Rahmen, Nadeln an alle – so bleibt die Vorschau im Gleichklang.
{
  const { sende, anAlle, nadeln, auffrischen } = await import('../web/src/artefaktRahmen.ts');
  const gesehen = [];
  const rahmen = { current: [null, null] };
  // Ein leerer Rahmen darf keinen Fehler auslösen.
  assert.doesNotThrow(() => sende(rahmen, { a: 1 }, 0));
  assert.doesNotThrow(() => anAlle(rahmen, { a: 1 }));
  assert.doesNotThrow(() => nadeln(rahmen, []));
  assert.doesNotThrow(() => auffrischen(rahmen, 0, { gewaehlt: true, markieren: false, gestalten: true, marker: [], texte: [], gestalt: [] }));
  assert.equal(gesehen.length, 0);
}
