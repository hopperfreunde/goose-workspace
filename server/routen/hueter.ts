// Hüter im Dashboard: welche Stellschrauben gelten, was er zuletzt geändert hat, was gerade gemessen wird und was er
// dem Menschen vorschlägt. Reine Leseansicht; gedreht wird nur im Lauf, nie von hier aus.
import * as hueter from '../hueter.ts';

export function uebersicht(folder: string) {
  const l = hueter.lage(folder);
  return {
    werte: hueter.werte(folder),
    stand: hueter.stand(folder),
    verlauf: hueter.verlauf(folder, 12).reverse(),
    vorschlaege: hueter.vorschlaege(folder),
    // Die Lage in einer Zahl: wie viele Umsetzerversuche gemessen wurden und wie viele davon erfolgreich waren.
    lage: { versuche: l.versuche, quote: l.quote, urteile: l.letzte.slice(-6) },
  };
}
