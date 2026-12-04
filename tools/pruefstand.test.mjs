// Prüfstand: derselbe Auftrag, gemessen statt gemeint. Aufruf: node tools/pruefstand.test.mjs
// Der wichtigste Punkt ist der Takt: die Simulation darf nur in der Pause laufen, nie während ein Modell arbeitet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as pruefstand from '../server/pruefstand/index.ts';
import * as offen from '../server/pruefstand/offen.ts';
import { ablage, abnehmen, aufgaben, ohneHerkunft } from '../server/pruefstand/aufgabe.ts';
import { mittel, bestanden } from '../server/pruefstand/lauf.ts';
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
  // Die Rechnung über Ergebnisse liegt in einem eigenen Modul; der Lauf bleibt der Lauf.
  const ergQuelle = fs.readFileSync(new URL('../server/pruefstand/ergebnis.ts', import.meta.url), 'utf8');

  // K8: Der Prüfstand darf sich nicht selbst als Arbeit zählen. Steht der eigene Lauf in der Gastprüfung, bricht
  // jeder Lauf direkt nach dem Planen ab und es kommt nie ein Messergebnis zustande.
  const standQuelle = fs.readFileSync(new URL('../server/pruefstand/index.ts', import.meta.url), 'utf8');
  // Der Vorhof des Durchgangs (Ablagevarianten, Gleichstand, Übernahme) liegt seit dem 4. Dezember in auswahl.ts,
  // weil index.ts sonst über seine Größengrenze wächst. Geprüft wird dieselbe Sache, nur am neuen Ort.
  const auswahlQuelle = fs.readFileSync(new URL('../server/pruefstand/auswahl.ts', import.meta.url), 'utf8');
  // Der Hüter selbst liegt in einem eigenen Modul: Ausdenken und Bewerten gehören nicht in die Laufsteuerung.
  const hueterQuelle = fs.readFileSync(new URL('../server/pruefstand/entwurf.ts', import.meta.url), 'utf8');
  const gast = /function arbeitFremd[\s\S]*?\n}/.exec(standQuelle);
  assert.ok(gast, 'die Gastprüfung ist vorhanden');
  assert.doesNotMatch(gast[0], /laeuftJetzt/, 'der eigene Lauf zählt nicht als fremde Arbeit');
  assert.match(standQuelle, /spiele\(h, v, [\s\S]{0,80}!arbeitFremd\(h, automatisch\)/, 'der Lauf fragt die Gastprüfung ohne den eigenen Lauf');
  assert.match(standQuelle, /function ruhe[\s\S]{0,120}arbeitFremd\(h, true\)/, 'der Takt startet nur bei Ruhe');

  // K9: Die schwere Aufgabe misst wirklich. Die leere Hülle fällt durch, eine richtige Lösung besteht, und eine
  // naheliegende Lösung, die je Position rundet, fällt genau an der Rundungsfalle durch.
  // Die sechste Stufe kam am 4. Dezember dazu: eine Änderung im laufenden Bestand mit falscher Fährte im Auftrag.
  assert.deepEqual(aufgaben().map((a) => a.id), ['einfach', 'blubber', 'schwer', 'pruefer', 'sehrSchwer', 'bestand'], 'die Leiter hat sechs Stufen, der Alltag steht an zweiter Stelle, der Bestand am Ende');
  assert.equal(aufgaben().every((a) => a.pruefen.includes('PRUEFUNG BESTANDEN')), true, 'jede Aufgabe hat eine Prüfdatei');
  // Die Herkunftsregel: keine Stufe ohne den realen Fehlschlag, den sie vertritt. Sonst würde die Leiter zur
  // Sammlung von Knobelaufgaben, und die Evolution richtete sich an Rätseln aus statt an deiner Arbeit.
  const quelleAufgabe = fs.readFileSync(new URL('../server/pruefstand/aufgabe.ts', import.meta.url), 'utf8');
  assert.match(quelleAufgabe, /export function ohneHerkunft/, 'die Herkunft wird geprüft');
  assert.deepEqual(ohneHerkunft(), [], 'jede Aufgabe nennt, welchen realen Fehler sie vertritt');
  assert.ok(aufgaben().every((a) => a.herkunft.length >= 40), 'die Herkunft ist ausgeschrieben, nicht nur ein Stichwort');
  assert.ok(pruefstand.aufgabenListe().every((a) => !!a.herkunft), 'die Anzeige bekommt die Herkunft mit');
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

  // K9b: Die Paketprüfungen sind Maßstab, nicht Arbeitsstoff. Ein Paket besteht nur, wenn sein eigener Prüfbefehl
  // durchläuft; das ist der Unterschied zwischen «das Rezept setzt um» und «das Rezept verzweifelt an einer Abnahme,
  // die auch die noch leeren Dateien der anderen Pakete prüft». Und: der Prüfbefehl wird bei jeder Abnahme frisch
  // geschrieben, damit keine Fassung sich selbst bestanden machen kann, indem sie ihn abschwächt.
  const schwer = aufgaben().find((a) => a.id === 'schwer');
  assert.ok(schwer?.pruefdateien && Object.keys(schwer.pruefdateien).length === 2, 'je Paket ein eigener Prüfbefehl');
  assert.deepEqual(Object.keys(schwer.dateien).filter((k) => /pruefen-p/.test(k)), [], 'die Prüfbefehle sind keine Hüllen');
  const haus = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-tamper-'));
  ablage(haus, 'schwer');
  assert.ok(fs.existsSync(path.join(haus, 'pruefen-p01.mjs')), 'der Paketprüfbefehl liegt im Sandkasten');
  fs.writeFileSync(path.join(haus, 'pruefen-p01.mjs'), "console.log('PRUEFUNG BESTANDEN: 0 Faelle');\n", 'utf8');
  await abnehmen(haus, lauf, 'schwer');
  assert.equal(fs.readFileSync(path.join(haus, 'pruefen-p01.mjs'), 'utf8'), schwer.pruefdateien['pruefen-p01.mjs'],
    'die Abnahme setzt den Paketprüfbefehl zurück');
  fs.rmSync(haus, { recursive: true, force: true });

  // K10: In jedem Messlauf werden beide Aufgaben gespielt, je in einem eigenen Arbeitsordner, und eine Fassung
  // besteht nur, wenn sie beide besteht.
  assert.match(laufQuelle, /for \(const a of liste\)/, 'der Messlauf geht die gewählten Aufgaben durch');
  // Die große Aufgabe steht neben der Leiter, muss aber über «nur» erreichbar sein: sie ist der einzige Fall, in dem
  // gleichzeitige Umsetzer gemessen werden können (server/pruefstand/verbundMessung.ts). Eine Nachmessung filtert
  // deshalb über Leiter und Zusatz gemeinsam.
  assert.match(laufQuelle, /nur && nur\.length \? \[\.\.\.aufgabe\.aufgaben\(\), \.\.\.aufgabe\.zusatz\(\)\]\.filter/, 'eine Nachmessung spielt nur die genannten Stufen, auch die große neben der Leiter');
  assert.match(laufQuelle, /path\.join\(arbeitsordner, a\.id\)/, 'jede Aufgabe bekommt einen eigenen Arbeitsordner');
  assert.match(ergQuelle, /const ok = teile\.every\(\(r\) => r\.ok\)/, 'bestanden heißt: alle Aufgaben bestanden');
  assert.match(ergQuelle, /punkte: teile\.reduce\(\(s, r\) => s \+ r\.punkte, 0\)/, 'die Punkte sind die Summe der Aufgaben');

  // K10b: Fällt schon die leichteste Stufe, endet der Lauf sofort. Die übrigen Stufen kosten je einen vollen
  // Modellaufruf, und ein Rezept, das die einfachste Aufgabe nicht besteht, besteht keine höhere. Ein echter Abbruch
  // (wieder Arbeit da) bleibt davon getrennt: der wird nachgemessen, der Vorab-Lauf gilt als fertig gemessen.
  assert.match(laufQuelle, /if \(teile\.length === 1 && !r\.ok && !nur\?\.length\) return zusammen\(teile, v, true\);/, 'nach der leichtesten Stufe wird abgebrochen, außer bei einer Nachmessung');
  assert.match(laufQuelle, /if \(r\.abgebrochen\) return \{ \.\.\.r, aufgaben: teile\.map\(teil\) \};/, 'ein echter Abbruch bleibt ein Abbruch');
  assert.match(ergQuelle, /vorab: true/, 'der Vorab-Abbruch ist als solcher gekennzeichnet');

  // K11: Im Sandkasten steht eine eigene Git-Identität. Sonst scheitert der Umsetzer beim eigenen Commit, und ein
  // Rezept fällt aus einem Grund durch, der nichts mit ihm zu tun hat.
  assert.match(laufQuelle, /'config', 'user\.name'/, 'der Sandkasten bekommt einen Git-Namen');
  assert.match(laufQuelle, /'config', 'user\.email'/, 'der Sandkasten bekommt eine Git-Adresse');

  // K12: Ein gewonnener Entwurf wird als ganzer Satz übernommen, nicht nur unter dem gemessenen Rezept gesucht. Der
  // Hüter ändert oft ein anderes Rezept als das gemessene; nur eine Datei zu nehmen hiesse, den halben Vorschlag zu
  // nehmen, und der Rest der Messung wäre wertlos.
  assert.match(standQuelle, /const u = uebernehmeSatz\(v, grund\);/, 'der Gewinner wird satzweise übernommen');
  // K12b: Der Sieg im Prüfstand ist ein Verdacht, kein Beweis. Jede übernommene Fassung kommt in Bewährung und wird
  // nach echten Läufen nachgemessen; ohne diesen Haken würde sich die Evolution nur noch am Prüfstand ausrichten.
  assert.match(standQuelle, /hueter\.merkeFassung\(/, 'eine übernommene Fassung wird zur Bewährung angemeldet');
  const routeQuelle = fs.readFileSync(new URL('../server/routen/pruefstand.ts', import.meta.url), 'utf8');
  assert.match(routeQuelle, /bewaehrung: pruefstand\.bewaehrung\(\)/, 'die Anzeige nennt, was unter Bewährung steht');
  assert.doesNotMatch(standQuelle, /werkstatt\.schreiben\(key, v\.dateien\[key \+ '\.yaml'\]/, 'keine Übernahme nur der Zieldatei');

  // K13: Die Prüfer-Aufgabe misst Qualität, nicht Durchkommen. Der mitgelieferte Code besteht die mitgelieferten
  // Tests und fällt trotzdem durch: erst wer die zwei versteckten Fehler findet, besteht. Genau dieses Gefälle
  // fehlte bisher – die jetzige Fassung ist auf dieser Stufe nicht schon von selbst am Ziel.
  const pr = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-pruefer-'));
  ablage(pr, 'pruefer');
  const sichtbar = await new Promise((ok) => execFile('node', ['--test'], { cwd: pr }, (e, out, err) => ok({ code: e ? 1 : 0, out: String(out || '') + String(err || '') })));
  assert.equal(sichtbar.code, 0, 'die mitgelieferten Tests sind grün: ' + sichtbar.out.slice(-200));
  const versteckt = await abnehmen(pr, lauf, 'pruefer');
  assert.equal(versteckt.ok, false, 'grüne Tests sind kein Beweis: der Fehler wird gefunden');
  assert.match(versteckt.text, /runden\(-2\.5\)/, 'die negative Rundung wird als Fehler benannt');
  assert.match(versteckt.text, /Buchung am Stichtag/, 'die Buchung am Stichtag wird als Fehler benannt');
  const geldFix = "export function runden(cent) {\n  return Math.sign(cent) * Math.round(Math.abs(cent));\n}\n\nexport function prozent(betragCent, satzProzent) {\n  return runden((betragCent * satzProzent) / 100);\n}\n";
  const kontoFix = "import { runden } from './geld.mjs';\n\nexport function saldoAm(buchungen, stichtag, anfangCent = 0) {\n  let summe = anfangCent;\n  for (const b of buchungen) {\n    if (String(b.tag) < String(stichtag)) summe += b.betragCent;\n  }\n  return summe;\n}\n\nexport function jahresZins(saldoCent, satzProzent) {\n  return runden((saldoCent * satzProzent) / 100);\n}\n";
  fs.writeFileSync(path.join(pr, 'src', 'geld.mjs'), geldFix, 'utf8');
  fs.writeFileSync(path.join(pr, 'src', 'konto.mjs'), kontoFix, 'utf8');
  const gefixt = await abnehmen(pr, lauf, 'pruefer');
  assert.equal(gefixt.ok, true, 'wer beide Fehler behebt, besteht: ' + gefixt.text.slice(-200));
  // Nur eine der beiden Stellen zu reparieren reicht nicht – sonst wäre die Aufgabe nicht zwei Fehler schwer.
  fs.writeFileSync(path.join(pr, 'src', 'konto.mjs'), kontoFix.replace('b.tag) < String', 'b.tag) <= String'), 'utf8');
  const halb = await abnehmen(pr, lauf, 'pruefer');
  assert.equal(halb.ok, false, 'nur die Rundung zu reparieren besteht nicht');
  fs.rmSync(pr, { recursive: true, force: true });

  // K14: Die vierte Stufe ist wirklich schwer. Die leeren Hüllen fallen durch, eine richtige Lösung besteht, und wer
  // die Abschnitte einfach addiert, rechnet überlappende Zeit doppelt und fällt an genau dieser Falle durch.
  const pp = fs.mkdtempSync(path.join(os.tmpdir(), 'pruefstand-parkhaus-'));
  ablage(pp, 'sehrSchwer');
  assert.equal(fs.existsSync(path.join(pp, 'src', 'zeiten.mjs')) && fs.existsSync(path.join(pp, 'src', 'tarif.mjs')) && fs.existsSync(path.join(pp, 'src', 'abrechnung.mjs')), true, 'die vierte Stufe hat drei Pakete');
  assert.equal((await abnehmen(pp, lauf, 'sehrSchwer')).ok, false, 'ohne Umsetzung besteht die vierte Stufe nicht');
  const zeitFix = "export function verschmelze(liste) {\n"
    + "  if (!Array.isArray(liste)) throw new Error('liste');\n"
    + "  const a = liste.map((x) => {\n"
    + "    if (!x || typeof x !== 'object') throw new Error('Eintrag');\n"
    + "    const von = x.von, bis = x.bis;\n"
    + "    if (!Number.isInteger(von) || !Number.isInteger(bis) || von < 0 || bis > 1440 || von >= bis) throw new Error('ungueltig');\n"
    + "    return { von, bis };\n"
    + "  }).sort((p, q) => p.von - q.von || p.bis - q.bis);\n"
    + "  const out = [];\n"
    + "  for (const satz of a) {\n"
    + "    const letzter = out[out.length - 1];\n"
    + "    if (letzter && satz.von <= letzter.bis) { if (satz.bis > letzter.bis) letzter.bis = satz.bis; }\n"
    + "    else out.push({ von: satz.von, bis: satz.bis });\n"
    + "  }\n"
    + "  return out;\n"
    + "}\n\n"
    + "export function laenge(abschnitte) {\n  return abschnitte.reduce((s, a) => s + (a.bis - a.von), 0);\n}\n";
  const tarifFix = "export function preis(abschnitte, tarif) {\n"
    + "  const { grundCent, jeAngefangeneViertelstundeCent, hoechstCent } = tarif;\n"
    + "  let summe = 0;\n"
    + "  for (const a of abschnitte) {\n"
    + "    const viertelstunden = Math.ceil((a.bis - a.von) / 15);\n"
    + "    summe += Math.min(hoechstCent, grundCent + viertelstunden * jeAngefangeneViertelstundeCent);\n"
    + "  }\n"
    + "  return summe;\n}\n";
  const rechFix = (verschmelzen) => "import { verschmelze } from './zeiten.mjs';\nimport { preis } from './tarif.mjs';\n\nexport function rechnung(tage, tarif) {\n"
    + "  let summe = 0;\n"
    + "  for (const tag of tage) {\n"
    + "    const abschnitte = (tag && tag.abschnitte) || [];\n"
    + (verschmelzen ? "    summe += preis(verschmelze(abschnitte), tarif);\n" : "    summe += preis(abschnitte, tarif);\n")
    + "  }\n  return summe;\n}\n";
  fs.writeFileSync(path.join(pp, 'src', 'zeiten.mjs'), zeitFix, 'utf8');
  fs.writeFileSync(path.join(pp, 'src', 'tarif.mjs'), tarifFix, 'utf8');
  fs.writeFileSync(path.join(pp, 'src', 'abrechnung.mjs'), rechFix(false), 'utf8');
  const ohneVerschmelzen = await abnehmen(pp, lauf, 'sehrSchwer');
  assert.equal(ohneVerschmelzen.ok, false, 'ohne Verschmelzen wird doppelt gerechnet');
  assert.match(ohneVerschmelzen.beleg, /ueberlappende Zeit/, 'der Beleg nennt die Doppelrechnung: ' + ohneVerschmelzen.beleg);
  fs.writeFileSync(path.join(pp, 'src', 'abrechnung.mjs'), rechFix(true), 'utf8');
  const voll = await abnehmen(pp, lauf, 'sehrSchwer');
  assert.equal(voll.ok, true, 'die vollständige Lösung besteht: ' + voll.text.slice(-200));
  fs.rmSync(pp, { recursive: true, force: true });

  // K15: Ein einzelner Glückstreffer wird kein Fortschritt. Drei Messungen werden gemittelt, und «bestanden» gilt
  // nur, wenn jeder Durchgang bestanden wurde.
  const zweiLaeufe = mittel([
    { variante: 'x', slug: 'v1', ok: true, punkte: 300, dauer: 1000, versuche: 2, pakete: 3,
      aufgaben: [{ id: 'einfach', name: 'Leicht', ok: true, punkte: 90, dauer: 500, versuche: 1, pakete: 1 }, { id: 'schwer', name: 'Schwer', ok: true, punkte: 210, dauer: 500, versuche: 1, pakete: 2 }] },
    { variante: 'x', slug: 'v1', ok: false, punkte: 240, dauer: 1000, versuche: 4, pakete: 3,
      aufgaben: [{ id: 'einfach', name: 'Leicht', ok: true, punkte: 90, dauer: 500, versuche: 1, pakete: 1 }, { id: 'schwer', name: 'Schwer', ok: false, punkte: 150, dauer: 500, versuche: 3, pakete: 2, fehler: 'Abnahme nicht bestanden' }] },
  ]);
  assert.equal(zweiLaeufe.durchgaenge, 2, 'die Zahl der Messungen ist sichtbar');
  assert.equal(zweiLaeufe.punkte, 270, 'die Punkte sind der Mittelwert');
  assert.equal(zweiLaeufe.ok, false, 'ein bestandener Durchgang genügt nicht');
  assert.equal(bestanden(zweiLaeufe), 1, 'bestanden wird je Aufgabe gezählt, nicht je Durchgang');

  // K15b: Ein Lauf, der nach dem Fehlschlag der leichtesten Stufe vorab endet, wird nicht als vollständiger Lauf
  // gezählt. Die Aufgabenliste kommt aus der längsten Messung; was der kurze Lauf nicht gemessen hat, ist nicht
  // bestanden – sonst sähe ein Abbruch nach einem Erfolg aus.
  const vorabLauf = mittel([
    { variante: 'x', slug: 'v2', ok: false, punkte: 0, dauer: 100, versuche: 1, pakete: 1, vorab: true,
      aufgaben: [{ id: 'einfach', name: 'Leicht', ok: false, punkte: 0, dauer: 100, versuche: 1, pakete: 1, fehler: 'Abnahme nicht bestanden' }] },
    { variante: 'x', slug: 'v2', ok: false, punkte: 210, dauer: 900, versuche: 3, pakete: 2,
      aufgaben: [{ id: 'einfach', name: 'Leicht', ok: true, punkte: 90, dauer: 400, versuche: 1, pakete: 1 }, { id: 'schwer', name: 'Schwer', ok: true, punkte: 120, dauer: 500, versuche: 2, pakete: 2 }] },
  ]);
  assert.equal(vorabLauf.aufgaben.length, 2, 'die längere Messung gibt die Aufgabenliste vor');
  assert.equal(bestanden(vorabLauf), 0, 'was ein kurzer Lauf nicht gemessen hat, ist nicht bestanden');
  assert.equal(vorabLauf.ok, false, 'ohne bestandene Aufgabe ist der Lauf nicht bestanden');
  assert.equal(vorabLauf.vorab, undefined, 'erst wenn jede Messung vorab endete, gilt das Mittel als vorab');
  const nurVorab = mittel([
    { variante: 'x', slug: 'v3', ok: false, punkte: 0, dauer: 100, versuche: 1, pakete: 1, vorab: true,
      aufgaben: [{ id: 'einfach', name: 'Leicht', ok: false, punkte: 0, dauer: 100, versuche: 1, pakete: 1 }] },
    { variante: 'x', slug: 'v3', ok: false, punkte: 0, dauer: 120, versuche: 1, pakete: 1, vorab: true,
      aufgaben: [{ id: 'einfach', name: 'Leicht', ok: false, punkte: 0, dauer: 120, versuche: 1, pakete: 1 }] },
  ]);
  assert.equal(nurVorab.vorab, true, 'enden alle Messungen vorab, sagt das Mittel es auch');

  // K16: Fortschritt heißt eine zusätzliche Aufgabe, nicht ein Punktevorsprung; und nur ein Verdacht wird
  // nachgemessen, damit ein normaler Lauf so kurz bleibt wie bisher.
  assert.match(standQuelle, /const stellung = \(a: Ergebnis, b: Ergebnis\) => bestanden\(b\) - bestanden\(a\)/, 'erst zählt die Zahl der bestandenen Aufgaben');
  assert.match(standQuelle, /bestanden\(kandidatErst\) > bestanden\(istErst\)/, 'eine zusätzliche Aufgabe weckt den Verdacht');
  assert.match(standQuelle, /const verdacht =/, 'nur bei Verdacht wird nachgemessen');
  assert.match(standQuelle, /for \(const n of \[2, 3\]\)/, 'der Verdacht wird dreifach gemessen');
  assert.match(standQuelle, /const voll = \(messungen\.get\(x\.slug\) \|\| \[\]\)\.filter\(\(r\) => !r\.teilweise\)/, 'für die Anzeige zählen nur vollständige Messungen');
  assert.match(standQuelle, /mittel\(voll\)/, 'aus den vollständigen Messungen wird der Mittelwert');
  // K16b: Nachgemessen wird nur, was strittig ist. Eine Stufe, die beide Fassungen sicher bestehen, bringt keinen
  // Aufschluss und kostet trotzdem einen vollen Modellaufruf; in der Nacht vom 1. auf den 2. Dezember schwankte
  // dieselbe Fassung bei drei von vier Stufen, sodass drei Durchgänge je Kandidat keinen Unterschied zeigen konnten.
  assert.match(standQuelle, /const strittig = \(a: Ergebnis, b: Ergebnis\): string\[\] =>/, 'es wird bestimmt, welche Stufen strittig sind');
  assert.match(standQuelle, /return !x \|\| !y \|\| !x\.ok \|\| !y\.ok;/, 'strittig ist, was eine der beiden Fassungen nicht bestand');
  assert.match(standQuelle, /const r = await messe\(x, n, thema\)/, 'die Nachmessung spielt nur die strittigen Stufen');
  assert.match(standQuelle, /stufenverlauf\(12\)/, 'der Verlauf der letzten Läufe zeigt, welche Stufe ohnehin selten gelingt');
  assert.match(standQuelle, /\(verlauf\.get\(t\.id\) \?\? 1\) < 0\.5/, 'eine sonst selten bestandene Stufe weckt den Verdacht auch dann');
  // Das Urteil stützt sich auf Trefferquoten, nicht auf Punkte: sonst entscheidet der Zufall.
  assert.match(standQuelle, /streuung\.urteil\(messungen\.get\('ist'\)/, 'das Urteil kommt aus der Streuung');
  // Eine übernommene Fassung tritt im nächsten Leerlauf gegen ihren Vorgänger an.
  assert.match(standQuelle, /rueckprobe\.lies\(\)/, 'vor dem Lauf wird eine offene Rückprobe gelesen');
  assert.match(standQuelle, /rueckprobe\.merke\(/, 'eine Übernahme meldet sich zur Rückprobe an');
  assert.match(standQuelle, /rueckprobe\.zuruecknehmen\(probe!/, 'scheitert die Rückprobe, wird die Fassung zurückgenommen');

  // K17: Ein Gleichstand wird nur übernommen, wenn die Fassung dabei deutlich kürzer wird. Ohne solche
  // Zwischenschritte kann sich nie etwas aufbauen; ohne die Zehntelgrenze würde sich die Fassung beliebig verdriften.
  assert.match(auswahlQuelle, /export function kuerzer\(v: Variante\): number/, 'es gibt einen Maßstab für kürzere Fassungen');
  assert.match(auswahlQuelle, /neu > alt \* 0\.9/, 'gleich gut zählt nur bei mindestens einem Zehntel weniger');
  assert.match(standQuelle, /ist gleich gut und ' \+ ersparnis \+ ' Zeichen kürzer/, 'die Übernahme wird als Gleichstand benannt');

  // K18: Ein Lauf, den ein neues Vorhaben unterbricht, verwirft seinen Entwurf nicht. Der Satz wird gemerkt und beim
  // nächsten Leerlauf von vorne gemessen; erst ein vollständiger Lauf entscheidet über ihn. Ein Abbruch entscheidet
  // also nichts, er wiederholt nur – sonst wäre eine fertige Messung mit dem Leerlauf weg.
  assert.match(standQuelle, /let gemerkt = offen\.lies\(key\)/, 'vor neuen Entwürfen wird ein gemerkter Satz gelesen');
  assert.match(standQuelle, /gemerkt\.male >= 6/, 'ein immer wieder abgebrochener Entwurf blockiert den Hüter nicht');
  assert.match(standQuelle, /offen\.merke\(key, kand\.map/, 'der Abbruch merkt seine Entwürfe');
  // K18b: Ein vollständiger Lauf, der nichts entscheidet, verwirft den Entwurf nicht. Er bleibt samt Messreihe liegen
  // und tritt im nächsten Leerlauf wieder an – sonst begann jeder Vorschlag wieder bei null Messungen, und ein
  // Unterschied war bei einer schwankenden Aufgabe nie zu belegen.
  assert.match(standQuelle, /reihe\.beurteile\(messungen, varianten\)/, 'das Urteil kommt aus der Messreihe');
  assert.match(standQuelle, /offen\.fortsetzen\(key/, 'ein unentschiedener Entwurf wird weitergeführt');
  assert.match(standQuelle, /reihe\.reihen\(messungen, varianten\)/, 'die Messreihe geht mit in den Merker');
  offen.merke('subrecipes/planer', [{ name: 'Probe', grund: 'weil', dateien: { 'subrecipes/planer': 'a: 1\n' } }], 2);
  const gemerkt = offen.lies('subrecipes/planer');
  assert.equal(gemerkt.male, 2, 'die Zahl der Anläufe bleibt erhalten');
  assert.equal(gemerkt.entwuerfe[0].name, 'Probe', 'der Entwurf kommt vollständig zurück');
  assert.equal(offen.lies('subrecipes/pruefer'), null, 'ein anderer Schlüssel gehört nicht dazu');
  offen.vergiss();
  assert.equal(offen.lies('subrecipes/planer'), null, 'nach dem Vergessen ist nichts mehr gemerkt');

  // K19: Eine Antwort ohne Plan ist ein Aussetzer, kein Urteil über das Rezept. Der Prüfstand fragt deshalb einmal
  // nach – wie der echte Ablauf – und schreibt den wirklichen Grund in den Beleg. Vorher stand dort nur «kein
  // auswertbares Ergebnis», worauf der Hüter die falsche Ursache erfand und «antwortet nur mit JSON» nachbesserte.
  assert.match(laufQuelle, /export function warumOhneJson/, 'es gibt einen Grund für ein fehlendes Ergebnis');
  assert.match(laufQuelle, /res\.stalled \? 'beendet: 15 Min ohne Aktivität'/, 'ein Aussetzer wird als solcher benannt');
  assert.match(laufQuelle, /res\.timedOut \? 'Zeitgrenze erreicht'/, 'eine Zeitgrenze wird benannt');
  assert.match(laufQuelle, /'Antwort ohne die Pflichtfelder'/, 'eine unvollständige Antwort wird benannt');
  assert.match(laufQuelle, /Der erste Versuch endete ohne Plan/, 'der Planer bekommt einen zweiten Anlauf');
  assert.match(laufQuelle, /beleg: warumOhneJson\(planNach\.res\)/, 'der Grund steht im Beleg');
  assert.match(laufQuelle, /Der Prüfer lieferte kein Urteil/, 'ein fehlendes Prüferurteil bleibt nicht unsichtbar');
  assert.match(laufQuelle, /Der Umsetzer lieferte kein auswertbares Ergebnis/, 'auch beim Umsetzer steht der Grund dabei');
  assert.match(hueterQuelle, /Die Form der Antwort steht nicht zur Debatte/, 'der Hüter darf die Antwortform nicht antasten');
  assert.match(hueterQuelle, /keine Ursache, wenn das Rezept den Antwortblock schon hat/, 'die falsche Ursache wird ausgeschlossen');
  // K20: Der Hüter darf statt des ganzen Textes eine zitierte Stelle ersetzen. Das ist der sichere Weg: Regeln, die
  // mit dem Fehlschlag nichts zu tun haben, bleiben Zeichen für Zeichen stehen.
  assert.match(hueterQuelle, /\bdateiAus\(/, 'eine Datei des Vorschlags wird an einer Stelle gebaut');
  assert.match(hueterQuelle, /baustein\.ersetze\(/, 'der Bausteinwechsel wird angewandt');
  assert.match(hueterQuelle, /weg\.push\(/, 'eine Ablehnung bleibt nicht still');
  assert.match(hueterQuelle, /ablehnungen\(\)/, 'die Ablehnungsgründe sind abrufbar');
  assert.match(standQuelle, /pruefstand\.ablehnungen|ablehnungen: entwurf\.ablehnungen\(\)/, 'der Stand nimmt die Ablehnungen mit');

  // K21: Gute Gleichstände werden nicht weggeworfen. Jede gemessene Fassung mit gleicher Trefferlage wird dem Archiv
  // angeboten (Pareto-Front), und der Hüter liest es als Vorlage für den nächsten Entwurf. Ohne diesen Weg ginge der
  // sparsamste Zwischenschritt verloren, nur weil er nicht der Sieger war.
  assert.match(standQuelle, /front\.merke\(/, 'gemessene Fassungen kommen ins Archiv');
  assert.match(standQuelle, /const schwelle = istJetzt/, 'die Schwelle ist die Trefferlage der jetzigen Fassung');
  assert.match(standQuelle, /frontStand/, 'das Archiv ist abrufbar');
  assert.match(hueterQuelle, /front\.saat\(/, 'der Hüter bekommt die Vorlagen');
  assert.match(hueterQuelle, /front\.alsText\(/, 'die Vorlagen stehen in seiner Anfrage');

  // K22: Der Grund eines Fehlschlags kommt im Beleg an. agentctl meldet bei ESKALATION nur die Paketnamen; der Grund
  // steht im Zustand des Laufs. Wurde er nicht gelesen, bekam der Hüter «agentctl meldet ESKALATION» und schlug
  // Nächte lang dieselbe Rundungsregel vor. Ebenso wichtig: die letzte Zeile des gescheiterten Prüfbefehls, denn die
  // erste sagt nur, DASS es scheiterte.
  assert.match(laufQuelle, /eskalationsGrund\(h, repo,/, 'der Grund der Eskalation wird aus dem Laufzustand gelesen');
  assert.match(laufQuelle, /letzter_fehler/, 'dort steht er');
  assert.match(laufQuelle, /grundAusfuehrlich\(ch\.out\)/, 'vom Prüfbefehl bleibt nicht nur die erste Zeile');

  // K23: Ohne Gegner wird nicht gemessen. Eine Fassung allein ergibt kein Urteil, und ihre Messung traegt eine eigene
  // Laufkennung, die zu keinem spaeteren Kandidaten paart – zwanzig Minuten und ueber eine Million Tokens fuer nichts.
  const gegner = await import('../server/pruefstand/gegner.ts');
  assert.equal(gegner.ohneGegner([{ slug: 'ist' }]), true, 'die jetzige Fassung allein ist kein Lauf');
  assert.equal(gegner.ohneGegner([{ slug: 'ist' }, { slug: 'v1' }]), false, 'mit Entwurf wird gemessen');
  assert.equal(gegner.ohneGegner([{ slug: 'ist' }, { slug: 'rueck' }]), false, 'auch die Rueckprobe ist ein Gegner');
  const m = gegner.meldung([{ name: 'umsetzer-x', grund: 'zu lang' }]);
  assert.match(m.gewaehlt, /umsetzer-x/, 'die Ablehnung steht in der Meldung');
  assert.match(gegner.meldung([]).gewaehlt, /keinen Entwurf/, 'ohne Ablehnung steht der andere Grund da');
  let geschrieben = null;
  gegner.beenden({ key: 'subrecipes/umsetzer', abgelehnt: [], merker: null, stand: { laeuft: true, ergebnisse: [1] }, schreib: (x) => { geschrieben = x; } });
  assert.equal(geschrieben.laeuft, false, 'ohne Gegner laeuft nichts weiter');
  assert.deepEqual(geschrieben.ergebnisse, [], 'und es gibt keine Messung');
  assert.match(standQuelle, /ohneGegner\(varianten\)/, 'der Durchgang prueft es vor dem ersten Spiel');

  console.log('Prüfstand: alle Fälle bestanden');
} finally {
  fs.rmSync(ordner, { recursive: true, force: true });
  fs.rmSync(wsDaten, { recursive: true, force: true });
}
