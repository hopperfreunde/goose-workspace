/* Wischen am Griff des Vollbild-Fensters:
   - nach unten ziehen schließt das Fenster (Leser und Seitenbereich),
   - nach links oder rechts wischen wechselt den Reiter, wenn ein Wechsel angemeldet ist.
   Der Finger zieht das Fenster mit; lässt man früh los, federt es zurück.
   So kann man einen versehentlichen Wisch noch mit dem Finger umkehren. */
import React from 'react';

/* Ab so vielen Pixeln nach unten gilt der Wisch als „weg“ … */
const SCHWELLE = 110;
/* … oder ab dieser Geschwindigkeit in Pixeln je Millisekunde (kurzer, schneller Wisch). */
const SCHNELL = 0.55;
/* Waagerecht: ab hier ist der Reiterwechsel deutlich gewollt. */
const SCHWELLE_X = 55;
const SCHNELL_X = 0.45;
/* Wie weit das Fenster dem Finger waagerecht folgt (gedämpft, damit es nicht aus dem Bild läuft). */
const ZUG_X = 0.55;
const MAX_X = 90;
/* Dauer des Weg- und Zurückfederns; muss zur CSS-Transition passen. */
const FEDER = 240;

/* Dieselbe Grenze wie im Stylesheet: dort wird der Leser zum Vollbildfenster. */
const VOLL = '(max-width:900px), (max-height:560px)';

export function useWischZu(offen: boolean, onZu: () => void, onWeiter?: (richtung: number) => void) {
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
  const setzeX = (dx: number) => {
    const el = ref.current;
    if (el) el.style.setProperty('--wischx', Math.round(dx) + 'px');
  };

  // Fenster wurde anders geschlossen: Versatz zurückstellen, sonst startet es beim nächsten Öffnen verschoben.
  React.useEffect(() => {
    if (!aktiv) {
      zug.current = null;
      setZieht(false);
      setze(0);
      setzeX(0);
      const el = ref.current;
      if (el) el.classList.remove('wischt-zieht', 'wischt-x');
    }
  }, [aktiv]);

  const runter = (e: React.PointerEvent) => {
    if (!aktiv) return;
    const el = ref.current;
    if (!el) return;
    // Noch nicht festhalten: ein Tippen auf einen Knopf in der Kopfzeile soll normal klicken.
    zug.current = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0, achse: '', id: e.pointerId };
    setZieht(true);
  };

  const bewege = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    const el = ref.current;
    if (!el) return;
    const dx = e.clientX - z.x;
    const dy = Math.max(0, e.clientY - z.y); // nach oben ziehen verkleinert den Versatz wieder
    // Erst ab ein paar Pixeln entscheiden, welche Richtung gemeint ist. Sonst zittert das Fenster
    // bei jedem leichten Schrägzug, und ein senkrechter Scrollversuch würde es seitlich verschieben.
    if (!z.achse) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > dy * 1.15) {
        z.achse = 'x';
        if (onWeiter) el.classList.add('wischt-x');
      } else if (dy > 8 && dy > Math.abs(dx) * 1.15) {
        z.achse = 'y';
        el.classList.add('wischt-zieht');
      }
      // Erst wenn die Richtung feststeht, geht die Zeigerfolge an die Kopfzeile.
      if (z.achse) { try { (e.currentTarget as any).setPointerCapture(e.pointerId); } catch { /* ältere Browser */ } }
    }
    if (z.achse === 'x') {
      if (!onWeiter) return; // im Leser gibt es keine Nachbarreiter
      z.dx = dx;
      setzeX(Math.max(-MAX_X, Math.min(MAX_X, dx * ZUG_X)));
      if (Math.abs(dx) > 6 && e.cancelable) e.preventDefault();
      return;
    }
    if (z.achse !== 'y') return;
    z.dy = dy;
    setze(dy);
    if (z.dy > 6 && e.cancelable) e.preventDefault();
  };

  const los = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    zug.current = null;
    setZieht(false);
    const el = ref.current;
    if (!el) return;
    el.classList.remove('wischt-zieht', 'wischt-x');
    const dauer = Math.max(1, performance.now() - z.t);

    if (z.achse === 'x') {
      if (!onWeiter) { setzeX(0); return; }
      const schnell = Math.abs(z.dx) / dauer;
      if (Math.abs(z.dx) > SCHWELLE_X || schnell > SCHNELL_X) {
        const richtung = z.dx < 0 ? 1 : -1; // nach links: nächster Reiter
        // Neuen Inhalt von der Gegenseite hereingleiten lassen: kurz auf die andere Seite setzen.
        el.classList.add('springt');
        setzeX(richtung * MAX_X);
        onWeiter(richtung);
        requestAnimationFrame(() => {
          el.classList.remove('springt');
          requestAnimationFrame(() => setzeX(0));
        });
      } else {
        setzeX(0); // zu wenig: zurückfedern
      }
      return;
    }

    // Kaum bewegt oder nur seitlich gezupft: nichts tun.
    if (z.achse !== 'y' || !z.dy) { setze(0); setzeX(0); return; }
    const schnell = z.dy / dauer;
    if (z.dy < 24 && schnell < SCHNELL) { setze(0); return; }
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
