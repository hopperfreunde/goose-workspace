// Diktierleiste im Eingabefeld: lebendige Wellenlinie, Zeit, Abbrechen und Fertig.
// Die Pegelwerte kommen aus workspace.ts (micLevels.cb) und werden ohne React Zustand direkt in die Balken geschrieben,
// damit die Oberfläche nicht mehrmals pro Sekunde neu zeichnet.
import React, { useEffect, useRef } from 'react';
import { css } from './css';

export const micLevels: { cb: ((v: number) => void) | null } = { cb: null };
const N = 56;

function Welle() {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const buf = useRef<number[]>(Array(N).fill(0));
  useEffect(() => {
    micLevels.cb = (v) => { const b = buf.current; b.push(v); b.shift(); };
    let raf = 0;
    const draw = () => {
      const b = buf.current;
      refs.current.forEach((el, i) => { if (el) { el.style.height = (4 + Math.min(1, b[i] * 5) * 26) + 'px'; } });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { micLevels.cb = null; cancelAnimationFrame(raf); };
  }, []);
  return (
    <div aria-hidden="true" style={css('flex:1 1 0;min-width:0;height:34px;display:flex;align-items:center;justify-content:space-between;overflow:hidden')}>
      {Array.from({ length: N }, (_, i) => <span key={i} ref={(el) => { refs.current[i] = el; }} style={css('display:block;width:3px;height:4px;border-radius:2px;background:var(--acc);opacity:' + (0.3 + 0.7 * (i / N)).toFixed(2))} />)}
    </div>
  );
}

const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const Pi = ({ d }: { d: string }) => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;

export function DiktatLeiste({ rec, ms, onCancel, onDone }: { rec: boolean; ms: number; onCancel: () => void; onDone: () => void }) {
  const knopf = 'display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;padding:0;border-radius:999px;cursor:pointer;flex:0 0 auto;';
  return (
    <div role="group" aria-label={rec ? 'Aufnahme läuft' : 'Abschrift läuft'} style={css('display:flex;align-items:center;gap:12px;min-height:44px')}>
      <button onClick={onCancel} title="Abbrechen: Aufnahme verwerfen" aria-label="Aufnahme abbrechen und verwerfen" style={css(knopf + 'border:1px solid var(--bd);background:transparent;color:var(--tx)')}><Pi d='<path d="M6 6l12 12M18 6L6 18"/>' /></button>
      {rec ? (
        <>
          <Welle />
          <span style={css("font-family:'JetBrains Mono',monospace;font-size:13px;min-width:34px;text-align:right;flex:0 0 auto")}>{mmss(ms)}</span>
          <button onClick={onDone} title="Bestätigen: Text einfügen" aria-label="Aufnahme bestätigen und Text einfügen" style={css(knopf + 'border:0;background:var(--acc);color:var(--onacc)')}><Pi d='<path d="M5 12l5 5 9-10"/>' /></button>
        </>
      ) : (
        <>
          <span style={css('display:inline-flex;align-items:center;gap:10px;flex:1 1 0;color:var(--mu);font-size:13px')}><span style={css('display:inline-flex;gap:4px')}><span className="gd" /><span className="gd" /><span className="gd" /></span>Wird abgeschrieben</span>
        </>
      )}
    </div>
  );
}
