// Das Archiv der Gleichstände (Pareto-Front). Aufruf: node tools/front.test.mjs
// Der Prüfstand nimmt immer nur eine Fassung an; alles andere fiel bisher weg, auch wenn es genauso oft bestand und
// dabei deutlich weniger Zeit und Tokens brauchte. Hier wird geprüft, was aufbewahrt wird und was nicht.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROBE = fs.mkdtempSync(path.join(os.tmpdir(), 'front-'));
process.env.GOOSE_PRUEFSTAND_DATEN = PROBE;

const front = await import('../server/pruefstand/front.ts');

const KEY = 'subrecipes/umsetzer';
const e = (name, treffer, dauer, tokens = 0, text = 'Regel ' + name) => ({
  key: KEY, name, herkunft: 'hueter',
  masse: { treffer, dauer, tokens },
  dateien: { [KEY + '.yaml']: 'goose_model: x\ninstructions: |\n  ' + text + '\n' },
});

// K1: Wer genauso oft besteht und ein Zehntel weniger Zeit braucht, steht auf der Front; wer genauso oft besteht und
// ein Zehntel mehr braucht, wird geschlagen und kommt nicht hinein.
{
  const a = front.merke(e('schnell', 4, 500_000));
  const b = front.merke(e('langsam', 4, 700_000));
  assert.equal(a.aufgenommen, true, 'die sparsame Fassung kommt ins Archiv');
  assert.equal(b.aufgenommen, false, 'ohne Vorteil kein Archivplatz');
  assert.match(b.grund, /kein messbarer Vorteil/);
  const st = front.stand(KEY);
  assert.deepEqual(st.eintraege.map((x) => x.name), ['schnell']);
}

// K2: Ein Rückfall in der Trefferzahl ist kein Zwischenschritt, auch wenn er viel billiger ist. Qualität geht vor
// Preis; sonst füllte sich das Archiv mit Rezepten, die weniger Aufgaben bestehen.
{
  const r = front.merke(e('billig-aber-schlechter', 2, 100_000));
  assert.equal(r.aufgenommen, false);
  assert.match(r.grund, /seltener/);
  assert.equal(front.stand(KEY).eintraege.length, 1);
}

// K3: Eine Fassung mit mehr Treffern verdrängt die schwächeren aus dem Archiv: dort soll keine Vorlage liegen, die
// weniger kann als die beste. Innerhalb derselben Trefferlage bleibt der günstigste Vertreter stehen.
{
  const c = front.merke(e('gruendlich', 5, 900_000));
  assert.equal(c.aufgenommen, true);
  const namen = front.stand(KEY).eintraege.map((x) => x.name);
  assert.deepEqual(namen, ['gruendlich'], 'die Vier-Treffer-Fassung fällt heraus');
  const billiger = front.merke(e('gruendlich-knapp', 5, 500_000));
  assert.equal(billiger.aufgenommen, true);
  assert.deepEqual(front.stand(KEY).eintraege.map((x) => x.name), ['gruendlich-knapp'], 'bei gleicher Lage zählt der Aufwand');
}

// K4: Nur ein Zehntel günstiger zählt. Zwei Prozent sind Messtoleranz und machen keine Front.
{
  const vorher = front.stand(KEY).eintraege.length;
  const r = front.merke(e('fast-gleich', 5, 490_000));
  assert.equal(r.aufgenommen, false, 'zwei Prozent sind kein Vorsprung');
  assert.equal(front.stand(KEY).eintraege.length, vorher);
}

// K5: Eine erneute Messung derselben Fassung legt keinen zweiten Eintrag an, sondern trägt die neuen Zahlen nach.
{
  const r = front.merke(e('gruendlich-knapp', 5, 400_000));
  assert.equal(r.aufgenommen, true);
  assert.match(r.grund, /nachgetragen/);
  const es = front.stand(KEY).eintraege;
  assert.equal(es.filter((x) => x.name === 'gruendlich-knapp').length, 1);
  assert.equal(es.find((x) => x.name === 'gruendlich-knapp').masse.dauer, 400_000);
}

// K6: Die Vorlage für den Hüter nennt nur die geänderten Zeilen, nicht das ganze Rezept. Sonst kostet jede Anfrage
// ein Mehrfaches an Tokens für Text, den er schon kennt.
{
  const jetzt = 'goose_model: x\ninstructions: |\n  Regel A\n  Regel B\n';
  const saaten = front.saat(KEY, () => jetzt, { hoechstens: 2 });
  assert.ok(saaten.length >= 1, 'es gibt Vorlagen');
  const text = front.alsText(saaten);
  const s = saaten[0];
  assert.ok(s.stellen.some((x) => x.dazu.length || x.weg.length), 'mindestens eine geänderte Stelle');
  assert.doesNotMatch(text, /goose_model/, 'das Rezept selbst gehört nicht in die Vorlage');
  assert.match(text, /Aufgaben/, 'die Zahlen stehen dabei');
}

// K7: Eine Datei, die es im jetzigen Stand nicht gibt, wird als «neue Datei» genannt und nicht als Änderung
// ausgegeben – übernehmen ließe sie sich ohnehin nicht.
{
  const saaten = front.saat(KEY, () => undefined, { hoechstens: 1 });
  assert.ok(saaten.length === 0 || saaten[0].stellen.every((x) => x.weg.length === 0));
}

// K8: Ein kaputtes Archiv hält den Lauf nicht an: es wird wie ein leeres gelesen.
{
  fs.writeFileSync(path.join(PROBE, 'front.json'), '{kein json', 'utf8');
  assert.deepEqual(front.stand(KEY).eintraege, []);
  const r = front.merke(e('wieder-da', 5, 500_000));
  assert.equal(r.aufgenommen, true);
}

// K9: Unterschiede finden genau die Zeilen, die hinzukamen oder wegfielen, und kürzen lange Zeilen.
{
  const d = front.unterschiede('Regel A\nRegel B\nRegel C', 'Regel A\nRegel C\nRegel D');
  assert.deepEqual(d.weg, ['Regel B']);
  assert.deepEqual(d.dazu, ['Regel D']);
  const lang = front.unterschiede('Regel A', 'Regel A\n' + 'x'.repeat(400));
  assert.ok(lang.dazu[0].length <= 200 && lang.dazu[0].endsWith('…'), 'lange Zeilen werden gekürzt');
}

fs.rmSync(PROBE, { recursive: true, force: true });
console.log('front: 9 Fälle grün');
