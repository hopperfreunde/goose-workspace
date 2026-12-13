// Ein Menü, das über allem schwebt: Es hängt nicht in der Zeile, sondern direkt am Dokument.
// Dadurch kann es keine Liste oder ein zugeklapptes Projekt abschneiden und keine Nachbarzeile
// überdecken. Die Lage kommt beim Öffnen von der Maus oder vom Drei Punkte Knopf und wird
// am Bildrand eingepasst; reicht der Platz nach unten nicht, klappt das Menü nach oben.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { css } from './css';

export type MenueOrt = { x: number; y: number };

// Lage des Menüs aus einem Klick auf einen Knopf: unten links am Knopf, vier Pixel Abstand
export function ortAmKnopf(el: Element | null): MenueOrt {
  const r = el ? el.getBoundingClientRect() : { left: 40, bottom: 40 };
  return { x: r.left, y: r.bottom + 4 };
}

export function MenueFenster({ at, breite, onClose, children }: {
  at: MenueOrt | null; breite?: number; onClose?: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: at ? at.x : 0, y: at ? at.y : 0 });

  useLayoutEffect(() => {
    const el = ref.current; if (!el || !at) return;
    const r = el.getBoundingClientRect();
    const links = Math.max(6, Math.min(at.x, window.innerWidth - r.width - 6));
    // Reicht der Platz unter dem Anker nicht, klappt das Menü nach oben; in jedem Fall bleibt es im Bild
    const roh = at.y + r.height > window.innerHeight - 6 ? at.y - r.height - 4 : at.y;
    const oben = Math.max(6, Math.min(roh, Math.max(6, window.innerHeight - r.height - 6)));
    setPos({ x: links, y: oben });
    el.focus();
  }, [at]);

  useEffect(() => {
    if (!onClose) return;
    const daneben = (e: Event) => {
      const el = ref.current; const t = e.target as HTMLElement | null;
      if (el && t && el.contains(t)) return;
      // Der eigene Drei Punkte Knopf schaltet selbst um, er soll das Menü nicht erst schließen
      if (t && t.closest && t.closest('.more')) return;
      onClose();
    };
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const weg = () => onClose();
    document.addEventListener('mousedown', daneben, true);
    document.addEventListener('keydown', taste);
    window.addEventListener('resize', weg);
    window.addEventListener('scroll', weg, true);
    return () => {
      document.removeEventListener('mousedown', daneben, true);
      document.removeEventListener('keydown', taste);
      window.removeEventListener('resize', weg);
      window.removeEventListener('scroll', weg, true);
    };
  }, [onClose]);

  if (!at) return null;
  return createPortal(
    <div ref={ref} role="menu" tabIndex={-1}
      style={css('position:fixed;left:' + pos.x + 'px;top:' + pos.y + 'px;z-index:62;min-width:' + (breite || 150) + 'px;padding:4px;background:var(--pan2);border:1px solid var(--bd);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);outline:none;animation:mfPop .1s ease-out')}>
      <style>{'@keyframes mfPop{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}'}</style>
      {children}
    </div>, document.body);
}
