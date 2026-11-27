// Kontextmenü an der Mausposition (Rechtsklick, Menütaste oder Umschalt+F10). Schließt bei Klick daneben, Escape, Scrollen und Fokusverlust.
// Bedienung mit Pfeiltasten, Enter und Escape.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { css } from './css';

export type MenuEntry = { label: string; run?: () => void; danger?: boolean; disabled?: boolean; hint?: string; sep?: boolean };
export type MenuAt = { x: number; y: number; entries: MenuEntry[] };

// Position für Tastaturöffnung: unten links am Element
export function anchorOf(el: Element): { x: number; y: number } { const r = el.getBoundingClientRect(); return { x: r.left + 12, y: r.bottom - 4 }; }

export function ContextMenu({ at, onClose }: { at: MenuAt; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: at.x, y: at.y });
  const [idx, setIdx] = useState(-1);
  const act = at.entries.map((e, i) => ({ e, i })).filter((x) => !x.e.sep && !x.e.disabled && x.e.run);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return; const r = el.getBoundingClientRect();
    setPos({ x: Math.max(6, Math.min(at.x, window.innerWidth - r.width - 6)), y: Math.max(6, Math.min(at.y, window.innerHeight - r.height - 6)) });
    el.focus();
  }, [at]);
  useEffect(() => {
    const close = () => onClose();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); window.removeEventListener('keydown', key); };
  }, [onClose]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!act.length) return;
      const cur = act.findIndex((x) => x.i === idx); const n = e.key === 'ArrowDown' ? (cur + 1) % act.length : (cur <= 0 ? act.length - 1 : cur - 1); setIdx(act[n].i);
    } else if (e.key === 'Enter' && idx >= 0) { e.preventDefault(); const en = at.entries[idx]; onClose(); en.run?.(); }
  };
  return (
    <>
      <div onMouseDown={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} style={css('position:fixed;inset:0;z-index:60')} />
      <div ref={ref} role="menu" tabIndex={-1} onKeyDown={onKey} style={css('position:fixed;left:' + pos.x + 'px;top:' + pos.y + 'px;z-index:61;min-width:200px;max-width:280px;padding:4px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);box-shadow:0 8px 28px rgba(0,0,0,.32);outline:none;animation:plPop .1s ease-out')}>
        <style>{'@keyframes plPop{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}'}</style>
        {at.entries.map((e, i) => e.sep
          ? <div key={i} role="separator" style={css('height:1px;margin:4px 6px;background:var(--bd)')} />
          : <button key={i} role="menuitem" disabled={e.disabled || !e.run} onMouseEnter={() => setIdx(i)} onClick={() => { onClose(); e.run?.(); }}
            style={css('display:flex;justify-content:space-between;gap:12px;width:100%;text-align:left;border:0;cursor:' + (e.disabled || !e.run ? 'default' : 'pointer') + ';padding:6px 10px;font-size:12.5px;border-radius:6px;background:' + (idx === i ? 'var(--bg)' : 'transparent') + ';color:' + (e.danger ? 'var(--err)' : 'var(--tx)') + ';opacity:' + (e.disabled || !e.run ? '.45' : '1'))}>
            <span>{e.label}</span>{e.hint && <span style={css('font-size:11px;color:var(--mu)')}>{e.hint}</span>}
          </button>)}
      </div>
    </>
  );
}
