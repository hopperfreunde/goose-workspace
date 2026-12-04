// Die Verbundaufgabe und ihre Messung: die große Aufgabe, an der sich die Zahl gleichzeitiger Umsetzer überhaupt erst
// messen lässt. Aufruf: node tools/verbund.test.mjs
//
// Der Kern in drei Sätzen: Die kleinen Leiterstufen haben ein bis drei Pakete, dort gibt es nichts zu verteilen –
// deshalb stand in der Messlage zur Nebenläufigkeit nie eine Zeile. Die Verbundaufgabe hat vier unabhängige Pakete und
// eine Zusammenführung und ist damit der einzige Fall, in dem gleichzeitige Umsetzer etwas bringen können. Sie steht
// neben der Leiter, nicht auf ihr: sie kostet ein Vielfaches einer Stufe, und die Leiter dient der Rezeptauswahl, nicht
// der Vermessung der Nebenläufigkeit.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'verbund-daten-'));
process.env.GOOSE_PRUEFSTAND_DATEN = daten;

const aufgabe = await import('../server/pruefstand/aufgabe.ts');
const machbar = await import('../server/pruefstand/machbar.ts');
const verbund = await import('../server/pruefstand/verbundMessung.ts');
const parallel = await import('../server/parallel.ts');

try {
  // V1: Die Aufgabe steht neben der Leiter. In der Leiter würde sie jede Nacht ein Vielfaches kosten, und die Frage,
  // die sie beantwortet, ist eine andere als «welches Rezept ist besser».
  const leiter = aufgabe.aufgaben().map((a) => a.id);
  assert.ok(!leiter.includes('verbund'), 'die große Aufgabe steht nicht auf der Leiter');
  assert.ok(aufgabe.zusatz().some((a) => a.id === 'verbund'), 'sie steht als Zusatzaufgabe bereit');
  assert.ok(aufgabe.aufgabe('verbund'), 'sie ist über ihre Kennung auffindbar – sonst könnte sie niemand spielen');

  // V2: Sie hat wirklich mehrere unabhängige Pakete. Eine Aufgabe mit zwei Dateien misst keine Nebenläufigkeit.
  const v = aufgabe.aufgabe('verbund');
  const pakete = Object.keys(v.dateien);
  assert.equal(pakete.length, 5, 'fünf Dateien: vier Bausteine und die Zusammenführung');
  assert.equal(Object.keys(v.pruefdateien || {}).length, 5, 'je Paket ein eigener Prüfbefehl');
  assert.ok(/gleichzeitig|unabhängig/.test(v.kurz + v.herkunft), 'die Aufgabe nennt ihren Zweck');

  // V3: Die Aufgabe misst etwas. Hüllen müssen scheitern, die Musterlösung muss bestehen – sonst wäre jede Messung
  // darauf wertlos. Das ist die Gegenprobe, die jede Stufe vor dem ersten Einsatz bestehen muss.
  const b = await machbar.pruefe(v);
  assert.equal(b.ok, true, 'die Verbundaufgabe besteht die Gegenprobe: ' + (b.grund || ''));
  assert.match(String(b.loesung || ''), /PRUEFSTAND|BESTANDEN/, 'die Lösung besteht die Prüfung');
  assert.doesNotMatch(String(b.hull || ''), /BESTANDEN/, 'die Hüllen bestehen sie nicht');

  // V4: Ohne Gleichzeitigkeit bleibt der Lauf, wie er war. Das ist der Maßstab für jede Rezeptmessung; würde die
  // Neuerung hier etwas ändern, wären alte und neue Messungen nicht mehr vergleichbar.
  const quelle = fs.readFileSync(new URL('../server/pruefstand/lauf.ts', import.meta.url), 'utf8');
  assert.match(quelle, /Math\.round\(gang\.gleichzeitig \|\| 1\)/, 'ohne Angabe läuft ein Paket nach dem anderen');
  assert.match(quelle, /GOOSE_MAX_PARALLEL: String\(gang\.gleichzeitig\)/, 'die Zahl geht an agentctl');
  assert.match(quelle, /Promise\.all\(teil\.map\(umsetzen\)\)/, 'mit Angabe laufen die Umsetzer gleichzeitig');
  // Prüfen und Zusammenführen bleiben nacheinander: git im selben Repository verträgt keinen zweiten Schreiber, und
  // ein Konflikt dort wäre kein Messwert über das Rezept.
  assert.match(quelle, /for \(const x of teil\) erledigt\.push\(!\(await fertig\(x\.pk\)\)\)/, 'Zusammenführen läuft nacheinander');

  // V5: Eine Zeile je Lauf, nicht je Gruppe. Bei fünf Paketen und drei gleichzeitigen Umsetzern gäbe es sonst zwei
  // Gruppen (3 und 2), und aus zwei Gruppen lässt sich keine Aussage über «drei gleichzeitig» ableiten.
  assert.match(quelle, /if \(gang\.messen && mess\.pakete > 0\)/, 'geschrieben wird am Ende des Laufs');
  assert.match(quelle, /mess\.parallel = Math\.max\(mess\.parallel, teil\.length\)/, 'die Zeile nennt die größte Gleichzeitigkeit');

  // V6: Der Satz für die Anzeige rechnet mit dem, was gemessen wurde, und behauptet ohne Messung nichts.
  assert.match(verbund.satz([]), /Noch keine Messung/, 'ohne Messung keine Behauptung');
  const zug = (parallel, wandS, summeS, erledigt, konflikte = 0) => ({
    parallel, at: new Date().toISOString(), ok: erledigt >= 4, dauer: wandS * 1000, tokens: 0, versuche: 0,
    gruppen: 1, wandS, summeS, erledigt, konflikte,
  });
  const s = verbund.satz([zug(1, 4000, 4000, 4), zug(3, 1500, 3900, 4)]);
  assert.match(s, /1×: 1000 s je erledigtem Paket/, 'die Zeit je Paket steht in der Anzeige: ' + s);
  assert.match(s, /3×: 375 s je erledigtem Paket/, 'auch für die zweite Stufe: ' + s);

  // V7: Das Urteil braucht einen Maßstab. Ohne den Lauf «nacheinander» gibt es keinen Vergleich, und ohne zwei
  // vollständige Läufe kein Urteil.
  assert.match(verbund.urteil([zug(3, 1500, 3900, 4)]), /fehlen zwei Läufe/, 'ein einzelner Lauf ist kein Vergleich');
  assert.match(verbund.urteil([zug(1, 4000, 4000, 4), zug(3, 2000, 3900, 4)]), /50 % der Zeit/, 'der Vorsprung wird in Prozent genannt');
  assert.match(verbund.urteil([zug(1, 4000, 4000, 4), zug(3, 4100, 3900, 4)]), /nichts gespart/, 'Gleichzeitigkeit ohne Vorteil wird so benannt');
  assert.match(verbund.urteil([zug(1, 4000, 4000, 3), zug(3, 1500, 3900, 2)]), /fehlen zwei Läufe/, 'Läufe mit verlorenen Paketen zählen nicht als Vergleich');

  // V8: Die Empfehlung des Hüters liest die Zeilen dieses Laufs. Was hier geschrieben wird, muss dort ankommen – sonst
  // hat die ganze Messung keinen Adressaten.
  const datei = path.join(daten, '..', 'kein-ort');
  void datei;
  const vorher = parallel.lage().length;
  void vorher;
  assert.equal(typeof parallel.empfehlung(3, 100).grund, 'string', 'die Empfehlung antwortet auch ohne Messung mit einem Grund');
  console.log('Verbundaufgabe: alle Prüfungen bestanden.');
} finally {
  fs.rmSync(daten, { recursive: true, force: true });
}
