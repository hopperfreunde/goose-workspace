// Der Einzelgänger im Prüfstand. Aufruf: node tools/solo.test.mjs
// Die Frage dahinter: Rechnet sich die Aufteilung in Planer, Umsetzer und Prüfer überhaupt gegenüber einem einzelnen
// Agenten mit dem Standardprofil? Damit die Antwort etwas wert ist, muss der Einzelgänger dieselbe Aufgabe im selben
// Sandkasten spielen, mit derselben unveränderten Prüfdatei – und darf niemals selbst zur Wahl stehen. Sonst würde
// aus der Vergleichsmessung ein Kandidat, und die Aufteilung ließe sich durch ihr eigenes Messinstrument ersetzen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROBE = fs.mkdtempSync(path.join(os.tmpdir(), 'solo-'));
process.env.GOOSE_PRUEFSTAND_DATEN = PROBE;

const solo = await import('../server/pruefstand/solo.ts');
const laufQuelle = fs.readFileSync(new URL('../server/pruefstand/lauf.ts', import.meta.url), 'utf8');
const indexQuelle = fs.readFileSync(new URL('../server/pruefstand/index.ts', import.meta.url), 'utf8');

// S1: Die Vergleichsvariante ist als solche gekennzeichnet und bringt keine Rezeptdateien mit – sie ändert also
// nichts am Rezept, sondern nur die Art, wie die Aufgabe gespielt wird.
assert.equal(solo.VARIANTE.slug, 'solo', 'die Kennung ist stabil, daran hängt die Anzeige');
assert.equal(solo.VARIANTE.herkunft, 'vergleich', 'sie zählt als Vergleich, nicht als Kandidat');
assert.equal(solo.VARIANTE.solo, true, 'der Lauf erkennt sie am Merkmal');
assert.deepEqual(Object.keys(solo.VARIANTE.dateien), [], 'sie bringt keine Rezeptdatei mit');

// S2: Der Einzelgänger spielt das Profil «Standard» mit demselben Auftragstext und wird mit derselben Prüfdatei
// abgenommen wie die Fassungen. Fehlt eines davon, misst er etwas anderes als sie.
assert.match(laufQuelle, /if \(v\.solo\)/, 'der Messlauf kennt den Einzelgänger');
assert.match(laufQuelle, /'profile', 'standard\.yaml'/, 'er startet mit dem Profil Standard, also einem Modell');
assert.match(laufQuelle, /subrecipes', 'solo\.yaml'/, 'das Profil wird für den Aufruf unter eigenem Namen bereitgelegt');
assert.match(laufQuelle, /aufgabe\.abnehmen\(repo,/, 'abgenommen wird im Sandkasten mit der unveränderten Prüfdatei');
assert.match(laufQuelle, /umfang\.miss\(repo, start/, 'der Umfang wird wie bei den Fassungen gemessen');

// S3: Seine Zeile kommt erst nach dem Urteil in die Anzeige. Stünde sie vorher in den Ergebnissen, würde sie als
// Kandidat gelesen, nachgemessen und im schlimmsten Fall übernommen – die Aufteilung würde sich selbst abschaffen.
const urteil = indexQuelle.indexOf("const kandidatErst =");
const zeigt = indexQuelle.indexOf('ergebnisse.push(einzeln)');
assert.ok(urteil > 0 && zeigt > 0, 'beide Stellen sind da');
assert.ok(zeigt > urteil, 'der Einzelgänger wird erst nach dem Urteil gezeigt');
assert.doesNotMatch(indexQuelle, /varianten\.push\([^)]*solo/, 'er tritt nicht als Variante an');
assert.match(indexQuelle, /solo\.gemerkt\(laufId\)/, 'ein abgebrochener Lauf bezahlt ihn nicht doppelt');
assert.match(indexQuelle, /ohneGegner\(varianten\) && solo\.steht\(meta\.basis\)/, 'ohne Entwurf wird trotzdem einmal verglichen, danach greift die Bremse wieder');

// S4: Der Merkzettel gehört zu genau einem Lauf. Eine Zeile aus einem früheren Lauf wäre mit den heutigen Messungen
// nicht vergleichbar – dieselbe Regel wie beim gepaarten Vergleich der Fassungen.
assert.equal(solo.gemerkt('lauf-a'), null, 'am Anfang ist nichts gemerkt');
assert.equal(solo.steht('rezept-1'), false, 'vor der Messung steht der Vergleich nicht');
solo.merke({ variante: 'Ein Agent allein', slug: 'solo', ok: true, punkte: 300, dauer: 1000, versuche: 1, pakete: 1, treffer: 5, lauf: 'lauf-a' }, 'rezept-1');
assert.equal(solo.gemerkt('lauf-a')?.treffer, 5, 'die Zeile desselben Laufs wird gefunden');
assert.equal(solo.gemerkt('lauf-b'), null, 'eine Zeile aus einem anderen Lauf zählt nicht');
// S4b: Der Vergleich gilt je Rezeptstand. Ändert sich das Rezept, ist er neu fällig – sonst behauptete die Anzeige
// eine Messung für eine Fassung, die es so nicht mehr gibt.
assert.equal(solo.steht('rezept-1'), true, 'für denselben Stand ist der Vergleich erledigt');
assert.equal(solo.steht('rezept-2'), false, 'nach einer Rezeptänderung wird neu gemessen');

// S5: Der Satz für die Anzeige nennt den Unterschied beim Namen: mehr Aufgaben, weniger Aufgaben, oder gleich gut
// mit weniger Verbrauch. Ohne diesen Satz sähe die Zeile aus wie ein weiterer Verlierer.
const e = (treffer, tokens) => ({ variante: 'x', slug: 'solo', ok: treffer > 0, punkte: 0, dauer: 0, versuche: 1, pakete: 0, treffer, tokens, aufgaben: [{}, {}, {}, {}, {}, {}] });
const mehr = solo.vergleichText(e(6, 300000), e(4, 900000));
assert.match(mehr, /der Einzelgänger besteht mehr/, 'ein Vorsprung des Einzelgängers wird benannt');
const weniger = solo.vergleichText(e(3, 300000), e(5, 900000));
assert.match(weniger, /die Aufteilung besteht mehr/, 'ein Vorsprung der Aufteilung wird benannt');
const gleich = solo.vergleichText(e(5, 450000), e(5, 900000));
assert.match(gleich, /50 % der Tokens/, 'bei Gleichstand zählt der Verbrauch, in Prozent der Aufteilung');
assert.equal(solo.vergleichText(null, e(5, 1)), '', 'ohne Messung kein Satz');

// S6: Der Nenner ist die ganze Leiter, nicht die kürzere Messung. Am 4. Dezember stand in der Anzeige «6 von 5
// Aufgaben», weil die jetzige Fassung aus einem Durchgang ohne die sechste Stufe übernommen worden war.
const stufe = (id, ok) => ({ id, ok });
const kurz = { variante: 'x', slug: 'ist', ok: true, punkte: 0, dauer: 0, versuche: 1, pakete: 0, treffer: 5,
  aufgaben: ['a', 'b', 'c', 'd', 'e'].map((i) => stufe(i, true)) };
const lang = { ...e(6, 300000), aufgaben: ['a', 'b', 'c', 'd', 'e', 'f'].map((i) => stufe(i, true)) };
const text = solo.vergleichText(lang, kurz);
assert.ok(text.includes('6 von 6 Aufgaben') && text.includes('5 von 6 Aufgaben'), 'beide Messungen am selben Nenner: ' + text);
assert.ok(!text.includes('von 5'), 'kein Nenner aus der kürzeren Messung');

console.log('Einzelgänger: alle Prüfungen bestanden.');
