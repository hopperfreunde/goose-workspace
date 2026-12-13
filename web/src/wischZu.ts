/* Wischen nach unten schließt auf dem Handy das Vollbild-Fenster (Leser).
   Der Finger zieht das Fenster mit; lässt man früh los, federt es zurück.
   So kann man einen versehentlichen Wisch noch mit dem Finger umkehren. */
import React from 'react';

/* Ab so vielen Pixeln nach unten gilt der Wisch als „weg“ … */
const SCHWELLE = 110;
/* … oder ab dieser Geschwindigkeit in Pixeln je Millisekunde (kurzer, schneller Wisch). */
const SCHNELL = 0.55;
/* Dauer des Weg- und Zurückfederns; muss zur CSS-Transition passen. */
const FEDER = 240;

/* Dieselbe Grenze wie im Stylesheet: dort wird der Leser zum Vollbildfenster. */
const VOLL = '(max-width:900px), (max-height:560px)';

export function useWischZu(offen: boolean, onZu: () => void) {
  const ref = React.useRef<any>(null);
  const [voll, setVoll] = React.useState(() => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(VOLL).matches);
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(VOLL);
    const an = () => setVoll(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', an); else (mq as any).addListener(an);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', an); else (mq as any).removeListener(an); };
  }, []);
  const aktiv = offen && voll;
  const [zieht, setZieht] = React.useState(false);
  const zug = React.useRef<any>(null);

  const setze = (dy: number) => {
    const el = ref.current;
    if (el) el.style.setProperty('--wisch', Math.round(dy) + 'px');
  };

  // Fenster wurde anders geschlossen: Versatz zurückstellen, sonst startet es beim nächsten Öffnen verschoben.
  React.useEffect(() => {
    if (!aktiv) { zug.current = null; setZieht(false); setze(0); }
  }, [aktiv]);

  const runter = (e: React.PointerEvent) => {
    if (!aktiv) return;
    const el = ref.current;
    if (!el) return;
    try { (e.currentTarget as any).setPointerCapture(e.pointerId); } catch { /* ältere Browser */ }
    zug.current = { y: e.clientY, t: performance.now(), dy: 0, id: e.pointerId };
    el.classList.add('wischt-zieht');
    setZieht(true);
  };

  const bewege = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    z.dy = Math.max(0, e.clientY - z.y); // nach oben ziehen verkleinert den Versatz wieder
    setze(z.dy);
    if (z.dy > 6 && e.cancelable) e.preventDefault();
  };

  const los = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    zug.current = null;
    setZieht(false);
    const el = ref.current;
    if (!el) return;
    el.classList.remove('wischt-zieht');
    const dauer = Math.max(1, performance.now() - z.t);
    const schnell = z.dy / dauer;
    if (!z.dy || (z.dy < 24 && schnell < SCHNELL)) { setze(0); return; } // kaum bewegt: nichts tun
    if (z.dy > SCHWELLE || schnell > SCHNELL) {
      setze((el.getBoundingClientRect().height || window.innerHeight) * 1.05);
      window.setTimeout(() => {
        onZu();
        // Erst nach dem Schließen den Versatz löschen, sonst zuckt das Fenster kurz zurück.
        requestAnimationFrame(() => setze(0));
      }, FEDER);
    } else {
      setze(0); // zu wenig: zurückfedern
    }
  };

  return { ref, zieht, aktiv, griff: { onPointerDown: runter, onPointerMove: bewege, onPointerUp: los, onPointerCancel: los } };
}
