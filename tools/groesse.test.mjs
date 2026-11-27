// Test des Größenwächters für alle Projekte: node tools/groesse.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as g from '../server/groesse.ts';

const cfg = { aus: false, hinweis: 300, sperre: 600 };
assert.equal(g.zeilen(''), 0);
assert.equal(g.zeilen('a\nb\n'), 2);
assert.equal(g.zeilen('a\r\nb'), 2);

// neue Datei über der Sperre: Verstoß; zwischen 301 und 600: nur Hinweis
let r = g.bewerten({ 'src/neu.ts': 601, 'src/mittel.ts': 450, 'src/klein.ts': 120 }, {}, cfg);
assert.deepEqual(r.verstoesse.map((v) => v.datei), ['src/neu.ts']);
assert.deepEqual(r.hinweise.map((v) => v.datei), ['src/mittel.ts']);

// Altdatei darf ihre Länge halten, aber nicht wachsen
assert.equal(g.bewerten({ 'server/main.ts': 1905 }, { 'server/main.ts': 1905 }, cfg).verstoesse.length, 0);
r = g.bewerten({ 'server/main.ts': 1906 }, { 'server/main.ts': 1905 }, cfg);
assert.equal(r.verstoesse.length, 1); assert.equal(r.verstoesse[0].altlast, true);

// Nur geänderte Dateien zählen im Lauf
assert.equal(g.bewerten({ 'a.ts': 900 }, {}, cfg, new Set(['b.ts'])).verstoesse.length, 0);

// Fremdes Projekt ohne Einrichtung: erster Blick legt die Liste an, Wachstum fällt durch, Schrumpfen senkt die Grenze
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'groesse-'));
const zeilenText = (n) => Array.from({ length: n }, (_, i) => 'const x' + i + ' = ' + i + ';').join('\n') + '\n';
fs.mkdirSync(path.join(tmp, 'src')); fs.mkdirSync(path.join(tmp, 'node_modules', 'x'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'src', 'Main.kt'), zeilenText(800));
fs.writeFileSync(path.join(tmp, 'src', 'Hilfe.ts'), zeilenText(350));
fs.writeFileSync(path.join(tmp, 'node_modules', 'x', 'riesig.js'), zeilenText(5000));
fs.writeFileSync(path.join(tmp, 'daten.json'), zeilenText(5000));
let s = g.status(tmp, true);
assert.equal(s.ueberSperre, 1); assert.equal(s.ueberHinweis, 2); assert.equal(s.altlasten, 1);
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'plan', 'groesse-grenzen.json'), 'utf8')).altlasten, { 'src/Main.kt': 800 });
assert.equal(g.pruefen(tmp, tmp, '').ok, true);
assert.match(g.pruefen(tmp, tmp, '').hinweis, /Hilfe\.ts hat 350 Zeilen/);
fs.writeFileSync(path.join(tmp, 'src', 'Main.kt'), zeilenText(801));
assert.equal(g.pruefen(tmp, tmp, '').ok, false);
fs.writeFileSync(path.join(tmp, 'src', 'Neu.ts'), zeilenText(650));
fs.writeFileSync(path.join(tmp, 'src', 'Main.kt'), zeilenText(700));
const p = g.pruefen(tmp, tmp, ''); assert.equal(p.ok, false); assert.match(p.text, /Neu\.ts 650/);
fs.rmSync(path.join(tmp, 'src', 'Neu.ts'));
s = g.status(tmp, true);
assert.equal(s.dateien.find((d) => d.datei === 'src/Main.kt').grenze, 700);
fs.writeFileSync(path.join(tmp, 'src', 'Main.kt'), zeilenText(750));
assert.equal(g.pruefen(tmp, tmp, '').ok, false, 'nach dem Senken darf sie nicht wieder wachsen');

// Einstellbar und abschaltbar je Projekt
fs.writeFileSync(path.join(tmp, 'plan', 'pruefung.json'), JSON.stringify({ groesse: { hinweis: 200, sperre: 1000 } }));
assert.deepEqual(g.konfig(tmp), { aus: false, hinweis: 200, sperre: 1000 });
fs.writeFileSync(path.join(tmp, 'plan', 'pruefung.json'), JSON.stringify({ groesse: { aus: true } }));
assert.equal(g.pruefen(tmp, tmp, '').ok, true); assert.equal(g.umsetzerHinweis(tmp), '');
fs.rmSync(tmp, { recursive: true, force: true });

// Auftrag an den Umsetzer nennt die Regel in jedem Projekt
assert.match(g.umsetzerHinweis(os.tmpdir()), /600 Zeilen/);

// Kürzen-Vorhaben hat prüfbare Kriterien mit Kennung
const v = g.kuerzenVorhaben('server/main.ts', 1905, cfg);
assert.match(v.beschreibung, /- K1 /); assert.match(v.titel, /main\.ts/);

// Kürzen bestätigen im Dashboard: legt genau ein Vorhaben an, beim zweiten Klick kein weiteres
{
  const plan = await import('../server/plan.ts'); const route = await import('../server/routen/groesse.ts');
  const t2 = fs.mkdtempSync(path.join(os.tmpdir(), 'groesse-k-'));
  fs.mkdirSync(path.join(t2, 'src')); fs.writeFileSync(path.join(t2, 'src', 'Main.kt'), zeilenText(700));
  const pl = plan.loadPlan(t2);
  const a = route.kuerzenAnlegen(t2, pl, 'src/Main.kt'); plan.savePlan(t2, pl);
  assert.equal(a.neu, true); assert.match(plan.readDoc(t2, a.id), /- K1 /);
  const pl2 = plan.loadPlan(t2);
  assert.deepEqual(route.kuerzenAnlegen(t2, pl2, 'src/Main.kt'), { id: a.id, neu: false });
  assert.equal(route.uebersicht(t2, pl2, true).vorgemerkt['src/Main.kt'], a.id);
  assert.throws(() => route.kuerzenAnlegen(t2, pl2, 'src/gibtsnicht.kt'));
  fs.rmSync(t2, { recursive: true, force: true });
}

// Der echte Bestand der Weboberfläche hält die Regel ein
const echt = g.status(path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..'), true);
assert.equal(echt.dateien.filter((d) => d.zeilen > d.grenze).length, 0);

console.log('groesse.test: alle Fälle bestanden');
