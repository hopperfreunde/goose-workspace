// Der Verlauf der Ansicht: Zoom und Verschiebung der Leinwand lassen sich schrittweise zurücknehmen,
// ohne dass dabei Inhalte oder gesammelte Änderungen angefasst werden.
// Ein Mausradschwung oder ein Zug gilt als ein Schritt: Erst wenn die Bewegung kurz ruht, wird sie gemerkt.
import { useEffect, useRef, useState } from 'react';
import { gleich, neuMerken, nimmVor, nimmZurueck, type Ansicht } from './artefaktAnsicht.ts';

export function useAnsichtVerlauf(zoom: number, versatz: { x: number; y: number }, setzen: (a: Ansicht) => void, ruheMs = 450) {
  const [zurueckStapel, setZurueckStapel] = useState<Ansicht[]>([]);
  const [vorStapel, setVorStapel] = useState<Ansicht[]>([]);
  const ruhe = useRef<Ansicht | null>(null);

  useEffect(() => {
    const uhr = setTimeout(() => {
      const jetzt: Ansicht = { zoom, versatz: { x: versatz.x, y: versatz.y } };
      const alt = ruhe.current;
      if (alt && !gleich(alt, jetzt)) {
        setZurueckStapel((l) => neuMerken(l, alt));
        setVorStapel([]);
      }
      ruhe.current = jetzt;
    }, Math.max(80, ruheMs));
    return () => clearTimeout(uhr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, versatz.x, versatz.y, ruheMs]);

  const zurueck = () => {
    const r = nimmZurueck(zurueckStapel, vorStapel, { zoom, versatz: { x: versatz.x, y: versatz.y } });
    if (!r) return;
    setZurueckStapel(r.zurueck); setVorStapel(r.vor); ruhe.current = r.jetzt; setzen(r.jetzt);
  };
  const vor = () => {
    const r = nimmVor(zurueckStapel, vorStapel, { zoom, versatz: { x: versatz.x, y: versatz.y } });
    if (!r) return;
    setZurueckStapel(r.zurueck); setVorStapel(r.vor); ruhe.current = r.jetzt; setzen(r.jetzt);
  };

  return { zurueck, vor, kannZurueck: zurueckStapel.length > 0, kannVor: vorStapel.length > 0 };
}
