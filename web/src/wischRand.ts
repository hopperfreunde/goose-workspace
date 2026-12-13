/* Leisten am Bildrand lassen sich mit dem Finger wegwischen.
   Die Projektleiste (links) schließt nach links, wenn man am rechten Rand der Leiste ansetzt und zieht.
   So bleibt das senkrechte Scrollen in der Liste unberührt, und kein System-Back-Geste am Bildrand dazwischen. */
import React from 'react';

/* Trefferzone am inneren Rand in Pixeln: nur dort beginnt der Wisch. */
const RAND = 40;
/* Ab dieser Geschwindigkeit in Pixeln je Millisekunde gilt ein kurzer, schneller Wisch als „weg“. */
const SCHNELL = 0.5;
/* Dauer des Weg- und Zurückfederns; muss zur CSS-Transition passen. */
const FEDER = 220;
/* Auf Fingergeräten und in schmalen Fenstern; am großen Rechner bleibt die Maus am Griff. */
const FINGER = '(pointer:coarse), (max-width:900px)';

export function useWischLinks(offen: boolean, onZu: () => void) {
  const ref = React.useRef<any>(null);
  const [finger, setFinger] = React.useState(() => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(FINGER).matches);
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(FINGER);
    const an = () => setFinger(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', an); else (mq as any).addListener(an);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', an); else (mq as any).removeListener(an); };
  }, []);
  const aktiv = offen && finger;

  const zug = React.useRef<any>(null);
  const setze = (dx: number) => {
    const el = ref.current;
    if (el) el.style.setProperty('--wischx', Math.round(dx) + 'px');
  };

  // Anders geschlossen: Versatz zurückstellen, sonst startet die Leiste beim nächsten Öffnen verschoben.
  React.useEffect(() => {
    if (!aktiv) { zug.current = null; setze(0); const el = ref.current; if (el) el.classList.remove('wischt-links', 'zieht'); }
  }, [aktiv]);

  const runter = (e: React.PointerEvent) => {
    if (!aktiv) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    // Nur am inneren Rand ansetzen: rechts an der Leiste, wo der Chat beginnt.
    if (r.right - e.clientX > RAND) return;
    try { (e.currentTarget as any).setPointerCapture(e.pointerId); } catch { /* ältere Browser */ }
    zug.current = { x: e.clientX, t: performance.now(), dx: 0, id: e.pointerId };
    el.classList.add('wischt-links', 'zieht');
  };

  const bewege = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    z.dx = Math.min(0, e.clientX - z.x); // nach rechts ziehen verkleinert den Versatz wieder
    setze(z.dx);
    if (z.dx < -6 && e.cancelable) e.preventDefault();
  };

  const los = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    zug.current = null;
    const el = ref.current;
    if (!el) return;
    el.classList.remove('zieht');
    const dauer = Math.max(1, performance.now() - z.t);
    const weg = -z.dx;
    const schnell = weg / dauer;
    const breite = el.getBoundingClientRect().width || 320;
    if (!weg || (weg < 20 && schnell < SCHNELL)) { setze(0); el.classList.remove('wischt-links'); return; }
    if (weg > breite * 0.32 || schnell > SCHNELL) {
      setze(-(breite + 40));
      window.setTimeout(() => {
        onZu();
        // Erst nach dem Schließen den Versatz löschen, sonst zuckt die Leiste kurz zurück.
        requestAnimationFrame(() => { setze(0); const k = ref.current; if (k) k.classList.remove('wischt-links'); });
      }, FEDER);
    } else {
      setze(0); // zu wenig: zurückfedern
      window.setTimeout(() => { const k = ref.current; if (k && !zug.current) k.classList.remove('wischt-links'); }, FEDER);
    }
  };

  return { ref, aktiv, griff: { onPointerDown: runter, onPointerMove: bewege, onPointerUp: los, onPointerCancel: los } };
}
