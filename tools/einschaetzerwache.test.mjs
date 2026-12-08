// Die Wache vor dem Einschätzen und die gemeinsame Regel für «durch». Aufruf: node tools/einschaetzerwache.test.mjs
// Der Anlass ist Vorhaben Nr. 5 im Projekt Goose Workspace: Es gehörte nach Tamagotchi, lag in einem Ordner ohne
// Programmcode, der Einschätzer erfand trotzdem Dateien, der Lauf scheiterte, und die Stopplinie wurde übersprungen,
// weil das liegen gelassene Vorhaben weiter «offen» hieß. Jeder dieser vier Punkte hat hier eine Prüfung.
import assert from 'node:assert/strict';
import * as wache from '../server/einschaetzerwache.ts';
import * as kontext from '../server/kontext.ts';
import * as reihe from '../server/reihe.ts';

const projekte = [{ name: 'Goose Workspace' }, { name: 'Tamagotchi' }, { name: 'Referenz Engine' }];

// K1: Das fremde Projekt wird erkannt, auch mit anderer Schreibweise und im Fließtext
assert.equal(wache.anderesProjekt('Im Projekt Tamagotchi soll die Stopplinie funktionieren', 'Goose Workspace', projekte), 'Tamagotchi');
assert.equal(wache.anderesProjekt('im projekt TAMAGOTCHI: Stopplinie', 'Goose Workspace', projekte), 'Tamagotchi');

// K2: Das eigene Projekt im Text ist kein Fehler – auch wenn ein anderes nebenbei vorkommt
assert.equal(wache.anderesProjekt('In Goose Workspace, nicht in Tamagotchi: Stopplinie', 'Goose Workspace', projekte), '');
// K3: Ohne Projektnamen im Text gibt es nichts zu meckern
assert.equal(wache.anderesProjekt('Die Stopplinie lässt sich nicht setzen', 'Goose Workspace', projekte), '');
// K4: Ein Wort, das nur zufällig wie ein Projektname klingt, reicht nicht («Tamagotchi-artig»)
assert.equal(wache.anderesProjekt('Tamagotchi-artige Anzeige im Reiter Vorhaben', 'Goose Workspace', projekte), '');

// K5: Eine erfundene Sondierung wird ersetzt, nicht nur ergänzt
const erfundene = '## Beschreibung\nText.\n\n## Sondierung\nDie Route `server/routen/x.ts` und die Schicht Y.\n\n## Schritte\n1. etwas';
const ehrlich = wache.sondierungOhneCode(erfundene);
assert.ok(ehrlich.includes('## Sondierung'), 'der Abschnitt bleibt stehen');
assert.ok(!ehrlich.includes('server/routen/x.ts'), 'die erfundene Fundstelle ist weg');
assert.ok(ehrlich.includes('## Schritte'), 'die folgenden Abschnitte bleiben');
assert.ok(ehrlich.includes('liegt kein Programmcode'));

// K6: Fehlt der Abschnitt, wird er angehängt statt erfunden
const ohne = wache.sondierungOhneCode('## Beschreibung\nNur Text.');
assert.ok(ohne.includes('## Sondierung') && ohne.includes('liegt kein Programmcode'));

// K7: Der ganze Entwurf wird behandelt, ohne die übrigen Felder zu verlieren; ohne Beschreibung passiert nichts
const e = wache.entwurfOhneCode({ titel: 'Stopplinie', beschreibung: '## Sondierung\nDatei a.ts' });
assert.equal(e.titel, 'Stopplinie');
assert.ok(!e.beschreibung.includes('a.ts'));
assert.ok(wache.entwurfOhneCode({ titel: 'x' }).beschreibung.includes('liegt kein Programmcode'));

// K8: hatCode erkennt, ob der Einschätzer überhaupt etwas zu lesen hatte
assert.equal(kontext.hatCode(''), false);
assert.equal(kontext.hatCode(kontext.KEIN_CODE), false);
assert.equal(kontext.hatCode('--- Dateien im Repository (Auswahl) ---\nserver/main.ts\nweb/src/App.tsx'), true);
assert.equal(kontext.hatCode('--- Dateien im Repository (Auswahl) ---\n(LEER)'), false);
// Der Hinweis darf auch mitten im Vorspann stehen (er wird bei leerem Ordner angehängt)
assert.equal(kontext.hatCode('Kopf\n--- Fundstellen ---\nfoo\n' + kontext.KEIN_CODE), false);

// K9: «In der Reihe» heisst dasselbe wie für die Wahl des nächsten Vorhabens – auch für die Stopplinie
const it = (o) => ({
  id: 'v-1', art: 'feature', titel: 'T', status: 'offen', bereich: '', eltern: null, teil: null, gruppe: false,
  abhaengig: [], angeheftet: false, zu: null, chat: null, erstellt: '', geaendert: '', umgesetzt: null, fertig: null,
  schaetzung: null, ...o,
});
const p = (items) => ({ version: 1, next: 9, items, order: items.map((x) => x.id), pakete: [], nextPaket: 1 });
const laufend = p([it({ id: 'v-1' }), it({ id: 'v-2', nachtPause: { at: '2026-12-08T02:00:00Z', grund: 'unfertig' } }), it({ id: 'v-3', status: 'fertig' }), it({ id: 'v-4', gruppe: true })]);
assert.equal(reihe.inReihe(laufend, 'v-1'), true, 'ein offenes Vorhaben steht in der Reihe');
assert.equal(reihe.inReihe(laufend, 'v-2'), false, 'ein liegen gelassenes ist für die Stopplinie durch');
assert.equal(reihe.inReihe(laufend, 'v-3'), false, 'ein erledigtes ist durch');
assert.equal(reihe.inReihe(laufend, 'v-4'), false, 'ein Sammelkopf ist kein Vorhaben');
assert.equal(reihe.inReihe(laufend, 'v-9'), false, 'ein gelöschtes Vorhaben gilt als durch');
// Eine fehlende Voraussetzung sperrt das Vorhaben ebenso – auch dann darf die Stopplinie nicht weiterlaufen
const gesperrt = p([it({ id: 'v-1', status: 'verworfen' }), it({ id: 'v-2', abhaengig: ['v-1'] })]);
assert.equal(reihe.inReihe(gesperrt, 'v-2'), false);

console.log('einschaetzerwache: alle Prüfungen bestanden');
