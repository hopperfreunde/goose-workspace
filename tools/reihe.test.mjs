// Das Urteil über eine Messreihe. Aufruf: node tools/reihe.test.mjs
// Der wichtigste Punkt: Ein Entwurf wird über mehrere Leerläufe beurteilt, nicht über einen. Ein Vorsprung nach zwei
// Durchgängen ist noch kein Sieg, und ein Gleichstand nach fünf ist eine Niederlage.
import assert from 'node:assert/strict';
import * as reihe from '../server/pruefstand/reihe.ts';

const v = (name, herkunft = 'hueter') => ({ slug: name.toLowerCase(), name, herkunft, dateien: {} });
const mess = (id, ok, punkte = ok ? 100 : 0) => ({
  variante: 'x', slug: 'v1', ok: false, punkte, dauer: 1000, versuche: 1, pakete: 1,
  aufgaben: [{ id, name: id, ok, punkte, dauer: 1000, versuche: 1, pakete: 1 }],
});
const basis = { slug: 'ist', name: 'Jetzige Fassung', herkunft: 'jetzt', dateien: {} };

// K1: Eine einzige Messung sagt nichts – der Entwurf wird weitergeführt
{
  const m = new Map([['ist', [mess('einfach', true)]], ['planer-json', [mess('einfach', true)]]]);
  const u = reihe.beurteile(m, [basis, v('planer-json')]);
  assert.equal(u.wahl, null);
  assert.equal(u.nachmessbar.length, 1, 'nach einem Durchgang ist nichts entschieden');
}

// K2: Klarer Vorsprung über fünf Durchgänge wird übernommen (fünf gewonnene Vergleiche, keine Niederlage)
{
  const ist = [true, false, false, false, false].map((ok) => mess('schwer', ok));
  const kand = [true, true, true, true, true].map((ok) => mess('schwer', ok));
  const u = reihe.beurteile(new Map([['ist', ist], ['planer-json', kand]]), [basis, v('planer-json')]);
  assert.equal(u.wahl?.name, 'planer-json');
  assert.match(String(u.grund), /über 5 Läufe/, 'die Zahl der Durchgänge steht im Grund');
}

// K3: Ein dünner Vorsprung (drei gewonnene Vergleiche, zwei verlorene) überzeugt nach acht Durchgängen nicht.
// Nach der letzten Runde wird entschieden, nicht endlos weiter gemessen.
{
  const ist = [true, true, false, false, false, true, false, false].map((ok) => mess('schwer', ok));
  const kand = [true, true, true, true, false, false, false, false].map((ok) => mess('schwer', ok));
  const u = reihe.beurteile(new Map([['ist', ist], ['planer-json', kand]]), [basis, v('planer-json')]);
  assert.equal(u.wahl, null, 'ein Gleichstand mit Aussetzern ist kein Vorsprung');
  assert.equal(u.nachmessbar.length, 0, 'nach der letzten Runde wird nicht endlos weiter gemessen');
}

// K4: Ein Rückfall verwirft sofort – auch wenn der Entwurf anderswo glänzt
{
  const ist = [mess('einfach', true), mess('schwer', true)];
  const kand = [mess('einfach', true), mess('schwer', false), mess('einfach', true), mess('schwer', false)];
  const u = reihe.beurteile(new Map([['ist', ist], ['planer-json', kand]]), [basis, v('planer-json')]);
  assert.equal(u.wahl, null);
  assert.equal(u.nachmessbar.length, 0, 'wer eine sichere Stufe verliert, wird nicht weiter gemessen');
}

// K5: Frühere Durchgänge werden über den Namen wieder eingesammelt
{
  const varianten = [basis, v('planer-json'), v('umsetzer-rundung')];
  const gemerkt = { ist: [mess('einfach', true)], 'planer-json': [mess('schwer', true), mess('schwer', false)] };
  const m = reihe.ausMerker(varianten, gemerkt);
  assert.equal(m.get('planer-json').length, 2, 'die alte Reihe zählt weiter');
  assert.equal(m.get('umsetzer-rundung'), undefined, 'ohne Messung nichts');
  assert.equal(m.get('ist').length, 1);
}

// K6: Die Reihen werden über den Namen abgelegt, nicht über die Nummer der Variante
{
  const varianten = [basis, v('planer-json')];
  const m = new Map([['ist', [mess('einfach', true)]], ['planer-json', [mess('schwer', false)]]]);
  const r = reihe.reihen(m, varianten);
  assert.deepEqual(Object.keys(r).sort(), ['ist', 'planer-json']);
  assert.equal(r['planer-json'][0].aufgaben[0].ok, false);
}

// K7: Der Text für den Stand nennt den Entwurf und den Stand der Messung
{
  const m = new Map([['planer-json', [mess('schwer', true), mess('schwer', false)]]]);
  const t = reihe.weiterText([v('planer-json')], m);
  assert.match(t, /planer-json/);
  assert.match(t, /2 von 8/);
  assert.equal(reihe.weiterText([], m), '');
}

// K8: Eine gemerkte Zeile trägt den Namen, unter dem der Entwurf jetzt antritt. Sonst sucht das Urteil die Fassung
// unter einem Namen, den es in diesem Lauf nicht gibt – daran ist der Prüfstand am 3. Dezember gescheitert, als ein
// Entwurf aus zwei Vorschlägen allein antrat und seine alte Zeile noch «v2» hiess.
{
  const gemerkt = { ist: [mess('einfach', true)], 'zweiter': [{ ...mess('schwer', false), slug: 'v2' }] };
  // Derselbe Entwurf tritt jetzt als «v1» an, gemerkt ist er unter seinem Namen «zweiter».
  const jetzt = { slug: 'v1', name: 'zweiter', herkunft: 'hueter', dateien: {} };
  const m = reihe.ausMerker([basis, jetzt], gemerkt);
  assert.equal(m.get('v1')?.[0]?.slug, 'v1', 'aus v2 wird v1, wenn der Entwurf jetzt allein antritt');
  assert.ok(m.get('ist'), 'die jetzige Fassung behaelt ihre Zeile');
  assert.equal(m.get('v2'), undefined, 'kein Eintrag unter einem Namen, den es nicht gibt');
}

// K9: Eine gesättigte Leiter wird gemeldet. Bestehen beide Fassungen in drei Durchgängen alles, ist der Entwurf nicht
// widerlegt – die Aufgabe ist zu leicht. Der Satz gehört in den Befund, sonst sieht es nach stillem Verwerfen aus.
{
  const alle = [true, true, true, true];
  const m = new Map([
    ['ist', [alle, alle, alle].map((b) => mess('einfach', b.every(Boolean)))],
    ['planer-json', [alle, alle, alle].map((b) => mess('einfach', b.every(Boolean)))],
  ]);
  const u = reihe.beurteile(m, [basis, v('planer-json')]);
  assert.equal(u.wahl, null, 'Gleichstand wird nicht übernommen');
  assert.equal(u.nachmessbar.length, 0, 'weiter messen bringt nichts');
  assert.match(String(u.gesaettigt), /härtere Stufe/, 'der Befund sagt, dass die Leiter zu leicht ist');
}

// K10: Der Deckeneffekt und die zweite Achse. Bestehen beide Fassungen alles, entscheidet der Aufwand: derselbe
// Erfolg mit deutlich weniger Tokens und Zeit ist ein Fortschritt, und ohne diese Regel stünde die Auswahl still.
{
  const istReihe = ['L1', 'L2', 'L3'].map((k) => ({
    variante: 'Jetzige', slug: 'ist', ok: true, punkte: 400, dauer: 1000, versuche: 2, pakete: 1, tokens: 1000,
    aufgaben: [{ id: 'einfach', name: 'einfach', ok: true, punkte: 100, dauer: 1000, versuche: 2, pakete: 1 }], lauf: k,
  }));
  const kandReihe = ['L1', 'L2', 'L3'].map((k) => ({
    variante: 'schlank', slug: 'schlank', ok: true, punkte: 400, dauer: 700, versuche: 2, pakete: 1, tokens: 700,
    aufgaben: [{ id: 'einfach', name: 'einfach', ok: true, punkte: 100, dauer: 700, versuche: 2, pakete: 1 }], lauf: k,
  }));
  const u = reihe.beurteile(new Map([['ist', istReihe], ['schlank', kandReihe]]), [basis, v('schlank')]);
  assert.equal(u.wahl?.name, 'schlank', 'gleiche Trefferlage, weniger Aufwand: wird übernommen');
  assert.match(String(u.grund), /besteht genauso oft/, 'der Grund nennt die zweite Achse');
  assert.equal(u.durchgaenge, 3, 'die Zahl der gemeinsamen Läufe steht im Befund');

  // Ein Rückfall schließt die Aufwandsachse aus: billiger ist kein Fortschritt, wenn dafür etwas verloren geht.
  const verliert = kandReihe.map((r, i) => ({ ...r, ok: i !== 1, aufgaben: [{ ...r.aufgaben[0], ok: i !== 1 }] }));
  const zurueck = reihe.beurteile(new Map([['ist', istReihe], ['schlank', verliert]]), [basis, v('schlank')]);
  assert.equal(zurueck.wahl, null, 'wer eine Stufe verliert, wird nicht übernommen');
}

// K11: Der erste Anlauf als eigene Achse. Gleiche Trefferlage, gleiche Tokens und Zeit – aber die Fassung braucht
// nur halb so viele Versuche. Weniger Nachbesserungsschleifen sind derselbe Erfolg zu geringerem Preis; ohne diese
// Regel bliebe eine solche Fassung für immer liegen, weil die Trefferquote gleich aussieht.
{
  const laeufe = (slug, versuche) => ['L1', 'L2', 'L3'].map((k) => ({
    variante: slug, slug, ok: true, punkte: 400, dauer: 1000, versuche, pakete: 1, tokens: 1000,
    aufgaben: [{ id: 'einfach', name: 'einfach', ok: true, punkte: 100, dauer: 1000, versuche, pakete: 1 }], lauf: k,
  }));
  const u = reihe.beurteile(
    new Map([['ist', laeufe('ist', 8)], ['sauber', laeufe('sauber', 4)]]),
    [basis, v('sauber')],
  );
  assert.equal(u.wahl?.name, 'sauber', 'wer dieselbe Arbeit mit weniger Schleifen schafft, wird übernommen');
  assert.match(String(u.grund), /Versuchen/, 'der Grund nennt die Nachbesserungen');
}

console.log('reihe: alle Prüfungen bestanden');
