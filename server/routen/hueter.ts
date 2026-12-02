// Hüter der Architektur: welche Stellschrauben gelten, was er zuletzt geändert hat, was gerade gemessen wird und was
// er dem Menschen vorschlägt. Reine Leseansicht; gedreht wird nur im Lauf, nie von hier aus.
// Der Hüter arbeitet für alle Projekte an einem Rezeptsatz; deshalb liest er die Messungen aller Projektordner und
// hängt an keinem einzelnen Projekt mehr.
import fs from 'node:fs';
import path from 'node:path';
import * as hueter from '../hueter.ts';
import * as werkstatt from '../werkstatt.ts';
import * as pruefstand from '../pruefstand/index.ts';

// Die Rezepte, an denen der Hüter schreiben darf, mit der Rolle, zu der sie gehören. Nur Anzeige.
function rezepte() {
  return werkstatt.dateien().filter((d) => !!werkstatt.anweisung(d.text))
    .map((d) => ({ key: d.key, rolle: hueter.rolleVon(d.key), fassungen: d.fassungen, anweisung: (werkstatt.anweisung(d.text) || '').length }));
}

export function uebersicht(folders: string[]) {
  const l = hueter.lage(folders);
  return {
    werte: hueter.werte(),
    stand: hueter.stand(),
    verlauf: hueter.verlauf(12).reverse(),
    vorschlaege: hueter.vorschlaege(),
    // Die Lage in einer Zahl: wie viele Umsetzerversuche gemessen wurden und wie viele davon erfolgreich waren.
    lage: { versuche: l.versuche, quote: l.quote, urteile: l.letzte.slice(-6) },
    // Was der Hüter selbst entworfen hat und was der Prüfstand damit gemacht hat.
    rezepte: rezepte(),
    pruefstand: { entwuerfe: pruefstand.entwuerfe(), ablehnungen: pruefstand.ablehnungen(), letzterLauf: pruefstand.stand().letzterLauf, gewaehlt: pruefstand.stand().gewaehlt },
    ordner: path.join(werkstatt.daten(), 'hueter'),
  };
}

// Die Erinnerung an alte, projektbezogene Hüterstände einmal an den gemeinsamen Platz holen.
export function oeffnen(folders: string[]) { try { hueter.oeffnen(folders); } catch { /* Hüter ist Beiwerk */ } }

export function gibtEs(): boolean { try { return fs.existsSync(path.join(werkstatt.daten(), 'hueter')); } catch { return false; } }
