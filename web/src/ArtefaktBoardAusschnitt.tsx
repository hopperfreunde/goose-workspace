// Der Ausschnitt auf dem Whiteboard: ein Rahmen, den man aufzieht, und die Frage darunter.
// Damit lässt sich gezielt nach einer Stelle der Skizze fragen, statt das ganze Board zu erklären.
import React from 'react';
import { css } from './css';
import type { Ausschnitt } from './artefaktBoardAuftrag';

// Der gestrichelte Rahmen liegt im Koordinatenraum des Bretts und lässt Klicks durch.
export function AusschnittRahmen({ a }: { a: Ausschnitt | null }) {
  if (!a || a.w < 1 || a.h < 1) return null;
  return (
    <div aria-hidden="true" data-ausschnitt="1" style={css('position:absolute;left:' + a.x + 'px;top:' + a.y + 'px;width:' + a.w + 'px;height:' + a.h + 'px;border:1.5px dashed var(--acc);border-radius:4px;background:color-mix(in srgb, var(--acc) 9%, transparent);pointer-events:none;z-index:2')} />
  );
}

export type FrageProps = {
  a: Ausschnitt | null;
  onFrage: (text: string) => void;
  onWeg: () => void;
};

// Die Frage erscheint unter dem Brett, sobald ein Ausschnitt steht.
export function AusschnittFrage(p: FrageProps) {
  const [text, setText] = React.useState('');
  if (!p.a) return null;
  // Der Wert wird beim Absenden direkt aus dem Feld gelesen, damit ein schneller Klick auf Enter
  // nicht am noch nicht gesetzten Zustand hängt.
  const frage = (t: string) => { p.onFrage(t); setText(''); };
  return (
    <div data-frage="ausschnitt" style={css('position:absolute;left:50%;bottom:44px;transform:translateX(-50%);z-index:5;display:flex;gap:6px;align-items:center;width:min(560px,calc(100% - 20px));padding:7px 8px;border:1px solid var(--acc);border-radius:12px;background:var(--pan);box-shadow:0 10px 30px rgba(0,0,0,.25)')}>
      <span style={css('font-size:11px;color:var(--mu);white-space:nowrap')}>Ausschnitt</span>
      <input value={text} autoFocus onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') frage((e.target as HTMLInputElement).value); if (e.key === 'Escape') p.onWeg(); }}
        placeholder="Was soll hier passieren?" aria-label="Frage zum Ausschnitt"
        style={css('flex:1 1 0;min-width:0;height:28px;padding:0 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px;outline:none')} />
      <button onClick={() => frage(text)} title="Frage mit dem Ausschnitt in den Chat legen" style={css('height:28px;padding:0 12px;border:0;border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:12px;font-weight:600')}>Fragen</button>
      <button onClick={p.onWeg} aria-label="Ausschnitt verwerfen" title="Verwerfen" style={css('width:28px;height:28px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>
    </div>
  );
}
