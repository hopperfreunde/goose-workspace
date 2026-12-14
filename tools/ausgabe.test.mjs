// Prüft die Ausgabe: PDF und PNG aus dem Wegwerf-Browser, PowerPoint aus einem Foliensatz,
// dazu die reine Seite für die Datei (ohne Mitmach-Skripte) und die Druckfassung der Folien.
// Aufruf: node --experimental-strip-types tools/ausgabe.test.mjs
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

process.env.GOOSE_UI_BROWSER_NOSANDBOX = '1';

const { alsPdf, alsPng } = await import('../server/ausgabe.ts');
const { alsPowerPoint } = await import('../server/ausgabeFolien.ts');
const { dateiname } = await import('../server/routen/ausgabe.ts');
const { baueAusgabeseite, baueSeite } = await import('../web/src/artefaktModell.ts');
const { folienHtml } = await import('../web/src/artefaktFolienHtml.ts');
const { leseFolien } = await import('../web/src/artefaktFolienDaten.ts');
const { baueAnfrage } = await import('../web/src/artefaktAusgabe.ts');

let fails = 0;
const t = async (name, f) => { try { await f(); console.log('ok   ', name); } catch (e) { fails++; console.log('FAIL ', name, '\n     ', e.message); } };

// Ein Eintrag aus einem ZIP lesen: PowerPoint-Dateien sind ZIP-Archive, der Inhalt steckt gepackt darin.
function ausZip(buf, gesucht) {
  const ende = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(ende > 0, 'kein ZIP-Ende gefunden');
  const anzahl = buf.readUInt16LE(ende + 10);
  let p = buf.readUInt32LE(ende + 16);
  for (let i = 0; i < anzahl; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50, 'zentraler Eintrag erwartet');
    const verfahren = buf.readUInt16LE(p + 10);
    const gepackt = buf.readUInt32LE(p + 20);
    const nameLaenge = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const kommentar = buf.readUInt16LE(p + 32);
    const start = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLaenge).toString('utf8');
    if (name === gesucht) {
      assert.equal(buf.readUInt32LE(start), 0x04034b50, 'lokaler Kopf erwartet');
      const n = buf.readUInt16LE(start + 26); const e = buf.readUInt16LE(start + 28);
      const roh = buf.subarray(start + 30 + n + e, start + 30 + n + e + gepackt);
      return (verfahren === 8 ? zlib.inflateRawSync(roh) : roh).toString('utf8');
    }
    p += 46 + nameLaenge + extra + kommentar;
  }
  return null;
}

const SEITE = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head>'
  + '<body><div style="width:400px;height:300px;background:#2563eb;color:#fff;font:28px system-ui;padding:20px">Hallo Ausgabe</div></body></html>';

const SATZ = {
  titel: 'Zukunft der Arbeit', fuss: 'Intern · 2026',
  folien: [
    { titel: 'Zukunft der Arbeit', untertitel: 'Wie wir morgen arbeiten', vorlage: 'titel' },
    { titel: 'Drei Beobachtungen', punkte: ['Erstens', 'Zweitens', 'Drittens'], vorlage: 'inhalt', notiz: 'Hier ruhig etwas erzählen' },
    { titel: 'Weniger, aber besser', untertitel: 'Peter Drucker', vorlage: 'zitat' },
  ],
};

await t('Ein Dateiname entsteht aus dem Titel ohne Umlaute und Sonderzeichen', () => {
  assert.equal(dateiname('Prüfung: Kasse & Kunden', 'pdf'), 'Pruefung-Kasse-Kunden.pdf');
  assert.equal(dateiname('', 'png'), 'Vorschau.png');
  assert.equal(dateiname('Notizen 2026', 'pptx'), 'Notizen-2026.pptx');
});

await t('Die Ausgabeseite bringt kein Mitmach-Skript und kein Gestalten mit', () => {
  const seite = baueAusgabeseite('<h1>Kasse</h1><p>Offen: 12 €</p>', 'html');
  assert.ok(seite.startsWith('<!doctype html'));
  assert.match(seite, /Kasse/);
  assert.doesNotMatch(seite, /gooseArtefakt/);
  assert.doesNotMatch(seite, /gestalten/);
  const buehne = baueSeite('<h1>Kasse</h1>', 'html');
  assert.match(buehne, /gooseArtefakt/, 'die Vorschau selbst behält ihre Skripte');
});

await t('React-Code wird auch für die Ausgabe übersetzt', () => {
  const seite = baueAusgabeseite("const {useState} = React;\nfunction A(){return <div className=\"p-4\">Hallo</div>}\nReactDOM.createRoot(document.getElementById('root')).render(<A/>);", 'react');
  assert.match(seite, /type="text\/babel"/);
  assert.match(seite, /unpkg\.com\/react@18/);
  assert.match(seite, /cdn\.tailwindcss\.com/, 'Tailwind kommt aus dem Netz, nicht aus /artefakt');
});

await t('Die Druckfassung der Folien steht in voller Größe ohne Skalierung', () => {
  const satz = leseFolien(JSON.stringify(SATZ));
  const druck = folienHtml(satz, SATZ.titel, { druck: true });
  assert.doesNotMatch(druck, /<script>/, 'kein Skript, das die Blätter verkleinert');
  assert.match(druck, /1280px/);
  assert.match(druck, /<div class="blatt/, 'die Blätter stehen untereinander');
  const anzeige = folienHtml(satz, SATZ.titel);
  assert.match(anzeige, /scale\(/, 'die Vorschau verkleinert weiterhin im Fenster');
});

await t('Die Anfrage an den Server passt zur Art der Vorschau', () => {
  const seite = baueAnfrage('pdf', { titel: 'Kasse', art: 'html', code: '<h1>Kasse</h1>' });
  assert.equal(seite.koerper.papier, 'a4');
  assert.equal(seite.name, 'Kasse.pdf');
  const bild = baueAnfrage('png', { titel: 'Kasse', art: 'html', code: '<h1>Kasse</h1>' });
  assert.equal(bild.koerper.skala, 1);

  const folien = baueAnfrage('pdf', { titel: 'Zukunft der Arbeit', art: 'slides', code: JSON.stringify(SATZ) });
  assert.equal(folien.koerper.papier, 'folien');
  const eine = baueAnfrage('png', { titel: 'Zukunft der Arbeit', art: 'slides', code: JSON.stringify(SATZ), folie: 1 });
  assert.equal(eine.koerper.breite, 1280);
  assert.equal(eine.koerper.skala, 2);
  assert.equal(eine.name, 'Zukunft-der-Arbeit-Folie-2.png');
  const deck = baueAnfrage('pptx', { titel: 'Zukunft der Arbeit', art: 'slides', code: JSON.stringify(SATZ) });
  assert.equal(deck.koerper.format, 'pptx');
  assert.equal(deck.koerper.satz.folien.length, 3);
});

await t('PDF entsteht als echte PDF-Datei', async () => {
  const buf = await alsPdf(SEITE, { papier: 'folien' });
  assert.ok(Buffer.isBuffer(buf));
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(buf.length > 1000, 'die Datei hat Inhalt (' + buf.length + ' Bytes)');
  assert.match(buf.toString('latin1'), /\/Type\s*\/Page[^s]/, 'mindestens eine Seite');
});

await t('PNG entsteht als Bild in der Größe der Seite', async () => {
  const z = await alsPng(SEITE, { breite: 460, hoehe: 360 });
  assert.equal(z.bild.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG-Kennung');
  // Breite und Höhe stehen im IHDR-Block, gleich hinter der Kennung.
  const breite = z.bild.readUInt32BE(16), hoehe = z.bild.readUInt32BE(20);
  assert.equal(breite, 460);
  assert.ok(hoehe >= 340 && hoehe <= 400, 'die Höhe folgt dem Inhalt (' + hoehe + ')');
});

await t('PowerPoint wird ein Deck mit einer Folie je Seite und lesbarem Text', async () => {
  const buf = await alsPowerPoint(SATZ, 'Zukunft der Arbeit');
  assert.ok(Buffer.isBuffer(buf) && buf.length > 5000, 'die Datei hat Inhalt (' + buf.length + ' Bytes)');
  assert.equal(buf.subarray(0, 2).toString(), 'PK');
  const eins = ausZip(buf, 'ppt/slides/slide1.xml');
  assert.ok(eins && eins.includes('Zukunft der Arbeit'), 'Folie 1 trägt den Titel');
  const drei = ausZip(buf, 'ppt/slides/slide3.xml');
  assert.ok(drei && drei.includes('Weniger, aber besser'), 'Folie 3 trägt das Zitat');
  // Die Sprechernotiz liegt an der Folie, zu der sie gehört: erst alle Notizblätter durchsehen.
  const notizen = [1, 2, 3].map((i) => ausZip(buf, 'ppt/notesSlides/notesSlide' + i + '.xml') || '').join(' ');
  assert.ok(notizen.includes('Hier ruhig etwas erzählen'), 'die Sprechernotiz ist mitgekommen');
  const inhalte = ausZip(buf, 'ppt/presentation.xml');
  // Die Maße stehen in der Datei in EMU: 12192000 × 6858000 ist 16:9 bei 13,333 × 7,5 Zoll.
  assert.ok(inhalte && /<p:sldSz[^>]*cx="1219[0-9]{4}"[^>]*cy="6858000"/.test(inhalte), 'die Folien sind 16:9 breit');
});

console.log(fails ? fails + ' Fehler' : 'ausgabe.test.mjs: alle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
