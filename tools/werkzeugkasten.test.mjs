// Werkzeugkasten der Vorschau: node tools/werkzeugkasten.test.mjs
// Prüft, dass React, Babel, Symbole, Schriften und die Helfer örtlich liegen, dass die Vorschauseite sie
// einbindet und dass Symbol, Diagramm und Bildmuster ohne Netz etwas Brauchbares liefern.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const WURZEL = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ART = path.join(WURZEL, 'web/public/artefakt');

// 1. Die Dateien liegen im eigenen Ordner und sind nicht leer.
for (const datei of ['react.js', 'react-dom.js', 'babel.js', 'lucide.js', 'werkzeug.js', 'schriften.css',
  'inter-latin-400-normal.woff2', 'inter-latin-600-normal.woff2', 'source-serif-4-latin-400-normal.woff2']) {
  const p = path.join(ART, datei);
  assert.ok(fs.existsSync(p), datei + ' fehlt unter web/public/artefakt');
  assert.ok(fs.statSync(p).size > 300, datei + ' ist verdächtig klein');
}

// 2. Die Vorschau holt React, Babel, Symbole und Schriften aus dem eigenen Ordner; das Netz bleibt Rückfall.
const { baueSeite, baueAusgabeseite } = await import('../web/src/artefaktSeite.ts');
const jsx = baueSeite('const A = () => <b>Hallo</b>;', 'react');
for (const teil of ['/artefakt/react.js', '/artefakt/react-dom.js', '/artefakt/babel.js', '/artefakt/schriften.css',
  '/artefakt/lucide.js', '/artefakt/werkzeug.js']) {
  assert.ok(jsx.includes(teil), 'die Vorschau bindet ' + teil + ' nicht ein');
}
assert.ok(jsx.includes('https://unpkg.com/react@18'), 'der Netzweg bleibt als Rückfall erhalten');
const html = baueSeite('<div class="p-4">x</div>', 'html');
assert.ok(html.includes('/artefakt/schriften.css') && html.includes('/artefakt/werkzeug.js'), 'auch HTML-Vorschauen bekommen den Werkzeugkasten');
const aus = baueAusgabeseite('<h1>Kasse</h1>', 'html', 'http://127.0.0.1:4777');
assert.ok(aus.includes('http://127.0.0.1:4777/artefakt/schriften.css'), 'die Ausgabe holt die Schriften vom eigenen Server');
assert.ok(!/Mitmach|gestalt/i.test(aus), 'die Ausgabe trägt keine Werkzeuge der Leinwand');

// 3. Symbol, Diagramm und Muster rechnen ohne Netz. Dafür laufen lucide und werkzeug.js in einer Sandkiste.
const box = { console, setTimeout, clearTimeout };
box.window = box; box.globalThis = box; box.self = box;
box.document = {
  readyState: 'complete', addEventListener() {}, querySelectorAll: () => [],
  createElement: () => ({ style: {}, appendChild() {} }), head: { appendChild() {} },
};
vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(ART, 'lucide.js'), 'utf8'), box, { filename: 'lucide.js' });
vm.runInContext(fs.readFileSync(path.join(ART, 'werkzeug.js'), 'utf8'), box, { filename: 'werkzeug.js' });

const Goose = box.Goose;
assert.ok(Goose && typeof Goose.symbol === 'function', 'Goose.symbol fehlt');
const stern = Goose.symbol('star', { size: 24 });
assert.match(stern, /^<svg[^>]*width="24"/, 'das Symbol ist ein SVG in der gewünschten Größe');
assert.match(stern, /<path|<circle|<rect/, 'das Symbol hat Zeichnung');
assert.match(Goose.symbol('gibt-es-nicht'), /^<svg/, 'ein unbekannter Name ergibt ein Ersatzsymbol');

const balken = Goose.diagramm({ art: 'balken', daten: [{ name: 'Mo', wert: 3 }, { name: 'Di', wert: 5 }] });
assert.match(balken, /^<svg/, 'das Diagramm ist ein SVG');
assert.equal((balken.match(/<rect/g) || []).length, 2, 'je Wert ein Balken');
assert.ok(balken.includes('Mo') && balken.includes('Di'), 'die Beschriftungen stehen im Diagramm');
for (const art of ['linie', 'kreis', 'fortschritt']) {
  assert.match(Goose.diagramm({ art, daten: [2, 4, 3] }), /^<svg/, 'die Art ' + art + ' zeichnet');
}
assert.match(Goose.muster({ art: 'punkte', farbe: '#000' }), /^url\("data:image\/svg\+xml,/, 'das Muster ist eine Bildadresse');

// 4. Fünfzehn Bausteine, jeder mit eigenem Schlüssel und brauchbarem Inhalt.
const { BAUSTEINE } = await import('../web/src/artefaktBausteine.ts');
assert.ok(BAUSTEINE.length >= 15, 'es sind mindestens fünfzehn Bausteine (' + BAUSTEINE.length + ')');
assert.equal(new Set(BAUSTEINE.map((b) => b.key)).size, BAUSTEINE.length, 'die Schlüssel sind eindeutig');
for (const b of BAUSTEINE) {
  assert.ok(b.name && b.zweck && b.code.trim().length > 40, 'Baustein ' + b.key + ' ist vollständig');
}

// 5. Der Hinweis für den Chat bleibt kurz: unter etwa 130 zusätzlichen Wörtern.
const { WERKZEUG_HINWEIS } = await import('../server/artefaktHinweis.ts');
const woerter = WERKZEUG_HINWEIS.split(/\s+/).filter(Boolean).length;
assert.ok(woerter <= 130, 'der Hinweis ist zu lang: ' + woerter + ' Wörter');
assert.ok(WERKZEUG_HINWEIS.includes('Icon') && WERKZEUG_HINWEIS.includes('Diagramm') && WERKZEUG_HINWEIS.includes('Muster'),
  'der Hinweis nennt Symbol, Diagramm und Muster');

console.log('werkzeugkasten.test.mjs: alle Prüfungen bestanden (' + woerter + ' Wörter im Hinweis)');
