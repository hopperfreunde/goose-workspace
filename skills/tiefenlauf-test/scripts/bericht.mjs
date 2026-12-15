// Abschlussbericht eines Nachtlaufs.
import fs from 'node:fs';
import path from 'node:path';

export function berichtSchreiben({ datei, stempel, grund, stand, zettel, erkenntnisDatei, trocken, sag }) {
  const zeilen = [
    '# Nachtlauf ' + stempel,
    '',
    'Grund des Endes: ' + grund,
    'Projekt: ' + stand.projekt.name + ' (' + stand.projekt.folder + ')',
    'Runden: ' + stand.runden + ' · Eingriffe: ' + stand.eingriffe,
    'Offene Vorhaben zuletzt: ' + stand.offen.length + (stand.naechstes ? ' (nächstes ' + stand.naechstes + ')' : ''),
    'Letzter Laufzustand: ' + stand.zustand + ' · ' + (stand.note || 'ohne Notiz'),
    'Pakete: ' + (stand.pakete || 'noch kein Plan'),
    'Umsetzerläufe: ' + (stand.umsetzerlaeufe ?? '?') + ' · Läufe ohne Fortschritt: ' + (stand.ohneFortschritt ?? '?'),
    '',
    'Protokoll: ' + zettel,
    'Erkenntnisse: ' + erkenntnisDatei,
  ];
  const text = zeilen.join('\n') + '\n';
  if (!trocken) {
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, text, 'utf8');
  }
  sag('Bericht: ' + (trocken ? '(Trockenlauf, nicht geschrieben)' : datei));
  console.log(text);
}
