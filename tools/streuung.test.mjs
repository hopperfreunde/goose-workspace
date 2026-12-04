// Urteil über einen Prüfstandslauf: nicht die Punkte entscheiden, sondern wie oft eine Aufgabe in mehreren
// Durchgängen bestand. Aufruf: node tools/streuung.test.mjs
// Die Fälle sind aus der Nacht vom 1. auf den 2. Dezember nachgebaut, in der fünf Übernahmen aus reinem Rauschen
// entstanden sind: dieselbe Fassung schwankte zwischen 33 und 346 Punkten.
import assert from 'node:assert/strict';
import * as streuung from '../server/pruefstand/streuung.ts';

const NAMEN = ['Leicht: Rabatt', 'Schwer: Warenkorb', 'Prüfer: Fehler', 'Sehr schwer: Parkhaus'];

// Eine Messung: «besteht» sagt je Aufgabe, ob sie in diesem Durchgang bestand.
const erg = (slug, besteht, punkte = 0) => ({
  variante: slug, slug, ok: besteht.every(Boolean), punkte, dauer: 1000, versuche: 1, pakete: 1,
  aufgaben: besteht.map((ok, i) => ({ id: 'a' + i, name: NAMEN[i], ok, punkte: ok ? 100 : -20, dauer: 1000, versuche: 1, pakete: 1 })),
});
const mehrfach = (slug, liste) => liste.map((b, i) => erg(slug, b, 200 + i));

// K1: Ein Punktevorsprung von einem Punkt bei gleicher Trefferlage ist kein Fortschritt. Genau so sind in der Nacht
// 239 gegen 240 Punkte zu einer Übernahme geworden.
{
  const ist = mehrfach('ist', [[1, 0, 1, 0], [1, 0, 1, 0], [1, 0, 1, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 0, 1, 0], [1, 0, 1, 0], [1, 0, 1, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'bleibt', 'gleiche Trefferlage ist kein Sieg');
  assert.equal(streuung.lage(ist).treffer, 2, 'zwei von vier Aufgaben je Durchgang');
}

// K2: Eine Aufgabe, die vorher nie bestand, besteht nun immer – das ist echter Fortschritt und wird übernommen.
// Vier Durchgänge, weil vier gewonnene Vergleiche nötig sind: bei nur drei Siegen erklärt die Münze den Vorsprung
// in jedem achten Fall selbst.
{
  const ist = mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 0, 1, 0], [1, 0, 1, 0], [1, 0, 1, 0], [1, 0, 1, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'uebernehmen', 'eine zusätzlich bestandene Aufgabe zählt');
  assert.match(u.grund, /Prüfer/, 'der Grund nennt die Aufgabe');
  assert.equal(u.vorsprung, 1, 'eine Aufgabe je Durchgang Vorsprung');
}

// K3: Ein Rückfall wiegt schwerer als jeder Vorsprung: wer eine sichere Aufgabe verliert, ist keine Verbesserung,
// auch wenn er eine andere gewinnt.
{
  const ist = mehrfach('ist', [[1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 0, 1, 1], [1, 0, 1, 1], [1, 0, 1, 1]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'bleibt', 'ein Rückfall verhindert die Übernahme');
  assert.match(u.grund, /fällt zurück/, 'der Grund nennt den Rückfall');
}

// K4: Ein einzelner besserer Durchgang bei gleich bleibendem Rest ist zu dünn – es wird nachgemessen, nicht
// übernommen.
{
  const ist = mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 1, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'nachmessen', 'ein Glückstreffer wird nachgemessen');
}

// K5: Nach der letzten Runde wird entschieden – bleibt der Vorsprung unter einer ganzen Aufgabe, bleibt es beim
// Alten. Ein einzelner Glückstreffer über fünf Durchgänge ist kein Fortschritt, auch wenn er der letzte mögliche
// Messpunkt war.
{
  const ist = mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 1, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'bleibt', 'nach der letzten Runde wird mit demselben Maß entschieden');
  assert.match(u.grund, /zu dünn/, 'der Grund sagt, dass der Vorsprung nicht reicht');
}

// K6: Eine einzelne Messung genügt nie für ein Urteil.
{
  const u = streuung.urteil(mehrfach('ist', [[true, false, false, false]]), mehrfach('k', [[true, true, false, false]]));
  assert.equal(u.art, 'nachmessen', 'eine Messung allein sagt nichts');
}

// K7: Der Rückfall bei einer schwankenden Aufgabe: bestand die Ist-Fassung sie zweimal von drei, der Kandidat nie,
// bleibt alles beim Alten.
{
  const ist = mehrfach('ist', [[1, 1, 0, 0], [1, 0, 0, 0], [1, 1, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 0, 1, 0], [1, 0, 1, 0], [1, 0, 1, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'bleibt', 'zwei verlorene Treffer bei «Schwer» wiegen den Gewinn bei «Prüfer» nicht auf');
}

// K9: Eine Nachmessung auf einer einzelnen Stufe ist mit den vollen Läufen vergleichbar, weil Quoten verglichen
// werden und nicht Trefferzahlen. Fehlt eine Stufe im Teillauf, zählt sie dort nicht mit – sonst sähe eine Fassung
// so aus, als hätte sie «Leicht» in der Hälfte der Durchgänge verloren, obwohl sie dort nie gespielt wurde.
{
  const ist = mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const voll = mehrfach('k', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  // Vier Nachmessungen, die nur die zweite Stufe spielen. Beide Fassungen werden in denselben Läufen nur auf dieser
  // Stufe gemessen – nur so ist der Vergleich gepaart und damit belastbar.
  const teile = (ok) => [0, 1, 2, 3].map(() => ({
    variante: 'k', slug: 'k', ok: false, punkte: 0, dauer: 1000, versuche: 1, pakete: 1, teilweise: true,
    aufgaben: [{ id: 'a1', name: NAMEN[1], ok, punkte: 100, dauer: 1000, versuche: 1, pakete: 1 }],
  }));
  const istReihe = [...ist, ...teile(false)];
  const kandReihe = [...voll, ...teile(true)];
  const u = streuung.urteil(istReihe, kandReihe);
  assert.equal(streuung.lage(istReihe).je.find((x) => x.id === 'a1').n, 7, 'die nachgemessene Stufe hat sieben Messungen');
  assert.equal(streuung.lage(istReihe).je.find((x) => x.id === 'a0').n, 3, 'die nicht gespielte Stufe behält ihre drei');
  assert.equal(u.art, 'uebernehmen', 'vier gewonnene Nachmessungen auf einer Stufe sind ein Vorsprung');
  assert.equal(u.vorsprung, 0.57, 'die Quote zählt: vier von sieben gegen null von sieben');
}

// K8: Die Kennzahlen, an denen das Urteil hängt, sind auch die, die die Anzeige zeigt.
{
  const l = streuung.lage(mehrfach('ist', [[1, 0, 1, 0], [1, 1, 1, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean))));
  assert.equal(l.n, 3, 'drei Durchgänge');
  assert.equal(l.treffer, 2, 'sechs Treffer auf drei Durchgänge, also zwei je Durchgang');
  assert.equal(l.je.find((x) => x.id === 'a1').treffer, 1, 'Schwer bestand einmal von drei');
  assert.equal(l.instabil, 2, 'zwei Aufgaben schwanken');
  assert.match(streuung.beschreibung(l), /von 4 Aufgaben in 3 Durchgängen/);
}

// K9: Ein klarer Vorsprung über mehrere Runden wird übernommen, auch wenn er nicht in jedem Durchgang auftritt –
// die Trefferquote zählt, nicht ein einzelner Lauf.
{
  const ist = mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'uebernehmen', 'vier gewonnene Vergleiche bei gleicher Lage im Übrigen sind ein Fortschritt');
  assert.ok(u.vorsprung >= 1, 'der Vorsprung erreicht eine ganze Aufgabe');
}

// K10: Ein vorab abgebrochener Lauf darf die übrigen Aufgaben nicht aus dem Urteil nehmen. Sonst hinge die Bewertung
// an der Reihenfolge der Messungen: endet der erste Durchgang nach der leichtesten Stufe, verglich das Urteil nur
// diese eine Stufe, und echter Fortschritt bei den schweren Aufgaben bliebe unsichtbar.
{
  const kurz = {
    variante: 'ist', slug: 'ist', ok: false, punkte: 0, dauer: 100, versuche: 1, pakete: 1, vorab: true,
    aufgaben: [{ id: 'a0', name: NAMEN[0], ok: false, punkte: 0, dauer: 100, versuche: 1, pakete: 1 }],
  };
  const ist = [kurz, ...mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)))];
  const kand = mehrfach('k', [[1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0]].map((b) => b.map(Boolean)));
  const l = streuung.lage(ist);
  assert.equal(l.je.length, 4, 'alle Aufgaben bleiben im Vergleich');
  assert.equal(l.je.find((x) => x.id === 'a1').treffer, 0, 'eine nicht gemessene Aufgabe zählt nicht als bestanden');
  assert.equal(streuung.urteil(ist, kand).art, 'uebernehmen', 'der Fortschritt bei der zweiten Aufgabe wird gesehen');
}

// K11: Der Fall, der die Nächte gekostet hat: drei Glückstreffer auf einer Münzwurf-Aufgabe und im Übrigen
// Gleichstand. Nach der alten Quotenrechnung war das ein Vorsprung von 62 Punkten; hier wird weiter gemessen, und
// nach der letzten Runde bleibt es beim Alten.
{
  const ist = mehrfach('ist', [[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]].map((b) => b.map(Boolean)));
  const kand = mehrfach('k', [[1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0]].map((b) => b.map(Boolean)));
  const u = streuung.urteil(ist, kand, 3);
  assert.equal(u.art, 'bleibt', 'drei Siege allein sind kein Beleg');
  assert.match(u.grund, /zu dünn/, 'der Grund sagt, dass die Beweislage nicht reicht');
  assert.ok(u.vorsprung >= 0.9, 'die Quote selbst sieht groß aus – genau das war die Falle');
}

// K12: Gepaart wird nach Lauf. Alte Messungen aus anderen Läufen dürfen einen Vergleich nicht verwässern: dort
// herrschten andere Bedingungen. Nur die vier gemeinsamen Läufe zählen.
{
  const alt = [0, 1, 2, 3, 4].map((i) => ({ ...erg('ist', [true, true, true, true], 300), lauf: 'alt' + i }));
  const ist = [...alt, ...[0, 1, 2, 3].map((i) => ({ ...erg('ist', [true, false, false, false], 90), lauf: 'r' + i }))];
  const kand = [0, 1, 2, 3].map((i) => ({ ...erg('k', [true, true, false, false], 180), lauf: 'r' + i }));
  const ps = streuung.paare(ist, kand);
  assert.equal(ps.length, 16, 'vier gemeinsame Läufe mit vier Aufgaben, die alten Läufe zählen nicht');
  const u = streuung.urteil(ist, kand);
  assert.equal(u.art, 'uebernehmen', 'vier gewonnene Vergleiche in den gemeinsamen Läufen tragen das Urteil');
  assert.ok(!/alt/.test(JSON.stringify(ps)), 'keine Vergleichszeile stammt aus einem fremden Lauf');
}

// K13: Die Wahrscheinlichkeitsrechnung selbst: vier Siege ohne Niederlage liegen unter dem Maßstab, vier von fünf
// nicht mehr.
{
  assert.equal(Math.round(streuung.zufallsWahrscheinlichkeit(4, 0) * 1000) / 1000, 0.063, 'vier aus vier');
  assert.equal(streuung.zufallsWahrscheinlichkeit(3, 0), 0.125, 'drei aus drei reicht nicht');
  assert.ok(streuung.zufallsWahrscheinlichkeit(4, 1) > 0.1, 'vier aus fünf reicht nicht');
  assert.ok(streuung.zufallsWahrscheinlichkeit(5, 0) < 0.1, 'fünf aus fünf reicht');
}

// K14: Eine gesättigte Leiter trennt nicht mehr. Bestehen beide Fassungen in drei Durchgängen jede Stufe, sagt das
// Urteil, dass eine härtere Stufe fehlt – statt weiter zumessen, was sich nicht mehr ändern kann.
{
  const alle = [true, true, true, true];
  const ist = mehrfach('ist', [alle, alle, alle]);
  const kand = mehrfach('k', [alle, alle, alle]);
  const u = streuung.urteil(ist, kand, 8);
  assert.equal(u.art, 'bleibt', 'Gleichstand bleibt Gleichstand');
  assert.equal(u.satt, true, 'die Leiter gilt als gesättigt');
  assert.match(u.grund, /härtere Stufe/, 'der Grund nennt den Weg heraus');
  // Zwei Durchgänge sind noch kein Befund: weniger wäre ein einzelner guter Tag.
  const kurz = streuung.urteil(mehrfach('ist', [alle, alle]), mehrfach('k', [alle, alle]));
  assert.notEqual(kurz.satt, true, 'zwei Durchgänge belegen keine Sättigung');
  // Und wer eine Stufe verliert, ist nicht gesättigt, sondern schlechter.
  const verliert = streuung.urteil(mehrfach('ist', [alle, alle, alle]), mehrfach('k', [alle, alle, [true, true, true, false]].map((b) => b.map(Boolean))));
  assert.notEqual(verliert.satt, true, 'ein Rückfall ist keine Sättigung');
}

// K15: Die zweite Achse. Bei gleicher Trefferlage entscheidet der Aufwand, aber nur wenn er deutlich kleiner ist und
// der Kandidat nicht öfter nachbessern musste. Gepaart wird streng über die Laufkennung.
{
  const zeile = (lauf, tokens, dauer, versuche = 2) => ({
    variante: 'x', slug: 'v1', ok: true, punkte: 400, dauer, versuche, pakete: 1, tokens,
    aufgaben: [{ id: 'einfach', name: 'einfach', ok: true, punkte: 100, dauer, versuche, pakete: 1 }], lauf,
  });
  const ist = [zeile('a', 1000, 100), zeile('b', 1000, 100), zeile('c', 1000, 100)];
  const billig = [zeile('a', 700, 70), zeile('b', 700, 70), zeile('c', 700, 70)];
  const s1 = streuung.sparsamer(ist, billig);
  assert.equal(s1.sparsam, true, 'ein Drittel weniger ist sparsam');
  assert.match(s1.grund, /0,7/, 'der Faktor steht im Grund');

  // Ein paar Prozent sind Messtoleranz, kein Fortschritt.
  assert.equal(streuung.sparsamer(ist, [zeile('a', 960, 96), zeile('b', 960, 96), zeile('c', 960, 96)]).sparsam, false, 'vier Prozent reichen nicht');

  // Billiger, aber mit mehr Nachbesserungsschleifen: kein Fortschritt, der Umsetzer hat öfter danebengegriffen.
  const schlechter = streuung.sparsamer(ist, [zeile('a', 700, 70, 4), zeile('b', 700, 70, 4), zeile('c', 700, 70, 4)]);
  assert.equal(schlechter.sparsam, false, 'mehr Versuche schlagen den Preisvorteil');
  assert.match(schlechter.grund, /Versuchen/);

  // Ohne gemeinsame Laufkennung gibt es keinen Aufwandsvergleich: der Verbrauch hängt auch an Maschine und Tagesform.
  const ohneLauf = billig.map((r) => ({ ...r, lauf: undefined }));
  assert.equal(streuung.sparsamer(ist, ohneLauf).sparsam, false, 'ohne Paarung kein Vergleich');
  assert.equal(streuung.sparsamer([ist[0]], [billig[0]]).sparsam, false, 'ein Lauf ist keine Reihe');
}

// K16: Die dritte Achse – der Umfang. Tokens und Zeit streuen um zehn Prozent, die Zahl der geänderten Codezeilen
// nicht. Deshalb kann sie eine Übernahme tragen, wenn die Trefferlage gleich ist: dieselbe Arbeit mit halbem Aufwand
// im Code. In der Nacht vom 3. auf den 4. Dezember lag der Preis aller Kandidaten zwischen 0,92 und 1,08 – kein
// einziger war messbar billiger, und die Auswahl stand still.
{
  const zeile = (lauf, tokens, dauer, umfang, versuche = 9) => ({
    variante: 'x', slug: 'v1', ok: true, punkte: 400, dauer, versuche, pakete: 1, tokens, umfang,
    aufgaben: [{ id: 'einfach', name: 'einfach', ok: true, punkte: 100, dauer, versuche, pakete: 1 }], lauf,
  });
  const ist = [zeile('a', 1000, 100, 120), zeile('b', 1000, 100, 120)];
  const knapp = [zeile('a', 1000, 100, 60), zeile('b', 1000, 100, 60)];
  const s = streuung.sparsamer(ist, knapp);
  assert.equal(s.sparsam, true, 'halber Umfang bei gleichem Preis ist Fortschritt');
  assert.match(s.grund, /Codezeilen/);
  assert.match(s.grund, /2 gemeinsamen Läufen/);

  // Zehn Prozent weniger Code sind kein Fortschritt, und wer mehr Schleifen braucht, verliert auch hier.
  assert.equal(streuung.sparsamer(ist, [zeile('a', 1000, 100, 108), zeile('b', 1000, 100, 108)]).sparsam, false);
  assert.equal(streuung.sparsamer(ist, [zeile('a', 1000, 100, 40, 12), zeile('b', 1000, 100, 40, 12)]).sparsam, false,
    'billiger Code mit mehr Nachbesserungen zählt nicht');
}

console.log('Streuung: alle Pruefungen bestanden');
