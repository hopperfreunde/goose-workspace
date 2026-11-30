// Prüfstand: derselbe Auftrag, gemessen statt gemeint. Aufruf: node tools/pruefstand.test.mjs
// Der wichtigste Punkt ist der Takt: die Simulation darf nur in der Pause laufen, nie während ein Modell arbeitet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as pruefstand from '../server/pruefstand/index.ts';
import { ablage, abnehmen, aufgaben } from '../server/pruefstand/aufgabe.ts';
import { execFile } from 'node:child_process';

// Rezepte gelten fuer alle Projekte; der Pruefstand ist deshalb global und arbeitet hier in einem eigenen Ordner.
const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-daten-'));
process.env.GOOSE_PRUEFSTAND_DATEN = ordner;
// Auch die Werkstatt bleibt aussen vor: der Pruefstand liest ihre Rezepte, soll aber nicht vom echten Stand abhaengen.
const wsDaten = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-werkstatt-'));
process.env.GOOSE_WERKSTATT_DATEN = wsDaten;

// Ein Haupt mit genau den Feldern, die der Takt und die Anzeige anfassen.
const haupt = (o = {}) => ({
  goose: { status: o.bereit === false ? 'starting' : 'ready' },
  live: new Map([['c1', { prompting: !!o.arbeitet }]]),
  db: { project: () => null, projects: () => (o.einschaetzer ? [{ id: 'p1' }] : []) },
  planerLaufOffen: () => (o.einschaetzer ? {} : null),
  templatePath: () => '',
});

try {
  // K1: Ohne Datei ist der Prüfstand eingeschaltet, aber es läuft nichts
  const s0 = pruefstand.stand();
  assert.equal(s0.an, true, 'im Leerlauf messen ist voreingestellt');
  assert.equal(s0.laeuft, false);
  assert.deepEqual(s0.ergebnisse, []);
  assert.deepEqual(s0.belege, []);

  // K2: Der Schalter wirkt und überlebt das Neuladen
  pruefstand.setAn(false);
  assert.equal(pruefstand.stand().an, false, 'der Schalter wird gespeichert');
  pruefstand.setAn(true);
  assert.equal(pruefstand.stand().an, true);

  // K3: Der Belegkasten liefert den jüngsten Fehlschlag zuerst – dort steht, woran es lag
  fs.writeFileSync(path.join(ordner, 'belege.jsonl'), [
    JSON.stringify({ at: '2026-11-30T08:00:00Z', variante: 'Jetzige Fassung', ok: false, beleg: 'Pruefer: Kriterium fehlt' }),
    JSON.stringify({ at: '2026-11-30T08:05:00Z', variante: 'Vorschlag 1', ok: true }),
    JSON.stringify({ at: '2026-11-30T08:10:00Z', variante: 'Vorschlag 2', ok: false, beleg: 'Merge: Konflikt' }),
  ].join('\n') + '\n', 'utf8');
  const b = pruefstand.belege();
  assert.equal(b.length, 3);
  assert.equal(b[0].beleg, 'Merge: Konflikt', 'neuester Beleg zuerst');
  assert.match(b[2].beleg || '', /Kriterium fehlt/, 'der älteste Beleg bleibt erhalten');

  // K4: Ruhe heißt: Goose verbunden, kein Chat arbeitet, kein Lauf läuft
  assert.equal(pruefstand.leerlauf(haupt()).ruhe, true, 'ohne Arbeit ist Ruhe');
  assert.equal(pruefstand.leerlauf(haupt({ arbeitet: true })).ruhe, false, 'ein laufender Chat ist keine Ruhe');
  assert.equal(pruefstand.leerlauf(haupt({ bereit: false })).ruhe, false, 'ohne Goose wird nicht gemessen');
  assert.equal(pruefstand.leerlauf(haupt({ einschaetzer: true })).ruhe, false, 'eine laufende Einschätzung ist keine Ruhe');

  // K5: Ohne Werkstatt startet nichts, und der Takt hält still an
  assert.equal(pruefstand.zielRezept(haupt()), 'subrecipes/umsetzer', 'ohne Werkstatt gilt der Umsetzer');
  assert.equal(pruefstand.starten(haupt(), { key: 'gibtsnicht' }).ok, false);
  assert.doesNotThrow(() => pruefstand.takt(haupt()), 'der Takt darf nie etwas anhalten');

  // K6: Der Maßstab selbst stimmt – die leere Hülle fällt durch, eine richtige Lösung besteht
  const sand = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-sand-'));
  const lauf = (cmd, args, cwd) => new Promise((ok) => execFile(cmd, args, { cwd }, (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || '') })));
  ablage(sand);
  const leer = await abnehmen(sand, lauf);
  assert.equal(leer.ok, false, 'ohne Umsetzung besteht die Aufgabe nicht');
  assert.match(leer.beleg, /noch nicht umgesetzt/, 'der Beleg nennt den konkreten Fehler');
  fs.writeFileSync(path.join(sand, 'src', 'rabatt.mjs'), "export function rabatt(preisCent, kunde) {\n  let p = preisCent;\n  if (p >= 10000) p = Math.round(p * 0.9);\n  if (kunde && kunde.stammkunde) p = Math.round(p * 0.95);\n  return Math.max(0, p);\n}\n", 'utf8');
  const gut = await abnehmen(sand, lauf);
  assert.equal(gut.ok, true, 'eine richtige Lösung besteht: ' + gut.text.slice(-200));
  fs.rmSync(sand, { recursive: true, force: true });

  // K7: Der Rezeptsatz muss im Sandkasten liegen. Liegt er daneben, hält agentctl das Hauptprogramm für sein
  // Repository, legt Zweige und Arbeitsordner dort an, und der nächste Lauf scheitert an «Branch existiert bereits».
  const laufQuelle = fs.readFileSync(new URL('../server/pruefstand/lauf.ts', import.meta.url), 'utf8');
  assert.match(laufQuelle, /const rezepte = path\.join\(repo, '\.goose-agents'\)/, 'der Rezeptsatz liegt im Sandkasten-Repo');

  // K8: Der Prüfstand darf sich nicht selbst als Arbeit zählen. Steht der eigene Lauf in der Gastprüfung, bricht
  // jeder Lauf direkt nach dem Planen ab und es kommt nie ein Messergebnis zustande.
  const standQuelle = fs.readFileSync(new URL('../server/pruefstand/index.ts', import.meta.url), 'utf8');
  const gast = /function arbeitFremd[\s\S]*?\n}/.exec(standQuelle);
  assert.ok(gast, 'die Gastprüfung ist vorhanden');
  assert.doesNotMatch(gast[0], /laeuftJetzt/, 'der eigene Lauf zählt nicht als fremde Arbeit');
  assert.match(standQuelle, /spiele\(h, v, [\s\S]{0,80}!arbeitFremd\(h, automatisch\)/, 'der Lauf fragt die Gastprüfung ohne den eigenen Lauf');
  assert.match(standQuelle, /function ruhe[\s\S]{0,120}arbeitFremd\(h, true\)/, 'der Takt startet nur bei Ruhe');

  // K9: Die schwere Aufgabe misst wirklich. Die leere Hülle fällt durch, eine richtige Lösung besteht, und eine
  // naheliegende Lösung, die je Position rundet, fällt genau an der Rundungsfalle durch.
  assert.deepEqual(aufgaben().map((a) => a.id), ['einfach', 'schwer'], 'beide Aufgaben gehören zum Prüfstand');
  assert.equal(aufgaben().every((a) => a.pruefen.includes('PRUEFUNG BESTANDEN')), true, 'jede Aufgabe hat eine Prüfdatei');
  const hart = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-schwer-'));
  ablage(hart, 'schwer');
  assert.equal(fs.existsSync(path.join(hart, 'src', 'preis.mjs')) && fs.existsSync(path.join(hart, 'src', 'warenkorb.mjs')), true, 'die schwere Aufgabe hat zwei Pakete');
  assert.match(fs.readFileSync(path.join(hart, 'AUFGABE.md'), 'utf8'), /Warenkorb/, 'die Aufgabe beschreibt den Warenkorb');
  const leerHart = await abnehmen(hart, lauf, 'schwer');
  assert.equal(leerHart.ok, false, 'ohne Umsetzung besteht die schwere Aufgabe nicht');

  const loesungPreis = "export function brutto(nettoCent, steuersatzProzent) {\n"
    + "  if (!Number.isInteger(nettoCent) || nettoCent < 0) throw new Error('netto');\n"
    + "  if (typeof steuersatzProzent !== 'number' || !(steuersatzProzent >= 0 && steuersatzProzent <= 30)) throw new Error('satz');\n"
    + "  return Math.round((nettoCent * (100 + steuersatzProzent)) / 100);\n}\n";
  const loesungSumme = (jePosten) => "export function summe(postens, kunde) {\n"
    + "  if (!Array.isArray(postens)) throw new Error('postens');\n"
    + "  const stamm = !!(kunde && kunde.stammkunde);\n"
    + "  let zaehler = 0; let cents = 0;\n"
    + "  for (const p of postens) {\n"
    + "    if (!p || typeof p.preisCent !== 'number') throw new Error('ohne Preis');\n"
    + "    if (!Number.isInteger(p.preisCent) || p.preisCent < 0) throw new Error('Preis');\n"
    + "    if (!Number.isInteger(p.menge) || p.menge < 1) throw new Error('Menge');\n"
    + "    let rabatt = p.menge >= 10 ? 12 : p.menge >= 3 ? 5 : 0;\n"
    + "    if (stamm) rabatt += 3;\n"
    + "    rabatt = Math.min(14, rabatt);\n"
    + "    const betrag = p.preisCent * p.menge * (100 - rabatt);\n"
    + "    zaehler += betrag; cents += Math.round(betrag / 100);\n"
    + "  }\n"
    + (jePosten ? "  return cents;\n" : "  return Math.round(zaehler / 100);\n")
    + "}\n";
  fs.writeFileSync(path.join(hart, 'src', 'preis.mjs'), loesungPreis, 'utf8');
  fs.writeFileSync(path.join(hart, 'src', 'warenkorb.mjs'), loesungSumme(true), 'utf8');
  const naiv = await abnehmen(hart, lauf, 'schwer');
  assert.equal(naiv.ok, false, 'je Position gerundet fällt durch');
  assert.match(naiv.beleg, /Rundung erst am Ende/, 'der Beleg nennt die Rundungsfalle: ' + naiv.beleg);
  fs.writeFileSync(path.join(hart, 'src', 'warenkorb.mjs'), loesungSumme(false), 'utf8');
  const richtig = await abnehmen(hart, lauf, 'schwer');
  assert.equal(richtig.ok, true, 'die richtige Lösung besteht: ' + richtig.text.slice(-200));
  fs.rmSync(hart, { recursive: true, force: true });

  // K10: In jedem Messlauf werden beide Aufgaben gespielt, je in einem eigenen Arbeitsordner, und eine Fassung
  // besteht nur, wenn sie beide besteht.
  assert.match(laufQuelle, /for \(const a of aufgabe\.aufgaben\(\)\)/, 'der Messlauf geht alle Aufgaben durch');
  assert.match(laufQuelle, /path\.join\(arbeitsordner, a\.id\)/, 'jede Aufgabe bekommt einen eigenen Arbeitsordner');
  assert.match(laufQuelle, /const ok = teile\.every\(\(r\) => r\.ok\)/, 'bestanden heißt: alle Aufgaben bestanden');
  assert.match(laufQuelle, /punkte: teile\.reduce\(\(s, r\) => s \+ r\.punkte, 0\)/, 'die Punkte sind die Summe der Aufgaben');

  // K11: Im Sandkasten steht eine eigene Git-Identität. Sonst scheitert der Umsetzer beim eigenen Commit, und ein
  // Rezept fällt aus einem Grund durch, der nichts mit ihm zu tun hat.
  assert.match(laufQuelle, /'config', 'user\.name'/, 'der Sandkasten bekommt einen Git-Namen');
  assert.match(laufQuelle, /'config', 'user\.email'/, 'der Sandkasten bekommt eine Git-Adresse');

  // K12: Ein gewonnener Entwurf wird als ganzer Satz übernommen, nicht nur unter dem gemessenen Rezept gesucht. Der
  // Hüter ändert oft ein anderes Rezept als das gemessene; nur eine Datei zu nehmen hiesse, den halben Vorschlag zu
  // nehmen, und der Rest der Messung wäre wertlos.
  assert.match(standQuelle, /const u = uebernehmeSatz\(v, grund\);/, 'der Gewinner wird satzweise übernommen');
  assert.doesNotMatch(standQuelle, /werkstatt\.schreiben\(key, v\.dateien\[key \+ '\.yaml'\]/, 'keine Übernahme nur der Zieldatei');

  console.log('Prüfstand: alle Fälle bestanden');
} finally {
  fs.rmSync(ordner, { recursive: true, force: true });
  fs.rmSync(wsDaten, { recursive: true, force: true });
}
