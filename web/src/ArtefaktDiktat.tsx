// Diktat für ein Textfeld der Leinwand: ein kleiner Mikrofon-Knopf, der die vorhandene stückweise Aufnahme
// des Hauptchats nutzt (workspaceDiktat.ts). Der erkannte Text wird laufend an das Feld angehängt.
// Hier steckt kein eigener Aufnahmeweg; der Knopf ist nur die Bedienung dafür.
import React, { useEffect, useRef, useState } from 'react';
import { css } from './css';
import { diktatStarten, type DiktatGriff } from './workspaceDiktat';

export type DiktatProps = {
  wert: string;
  onText: (text: string) => void;
  notify?: (text: string) => void;
  // Kurze Beschriftung im Knopf; ohne Angabe zeigt er nur das Mikrofon.
  text?: string;
};

export function DiktatKnopf(p: DiktatProps) {
  const [laeuft, setLaeuft] = useState(false);
  const [schreibt, setSchreibt] = useState(false);
  const griff = useRef<DiktatGriff | null>(null);
  // Der aktuelle Feldinhalt und der Empfänger liegen in Refs: Das Diktat läuft minutenlang und darf
  // dabei nicht auf einen alten Stand aus dem ersten Rendern zugreifen.
  const wert = useRef(p.wert); wert.current = p.wert;
  const text = useRef(p.onText); text.current = p.onText;
  const melde = useRef(p.notify); melde.current = p.notify;

  // Verlässt man die Stelle, während diktiert wird, wird die Aufnahme sauber verworfen.
  useEffect(() => () => { try { griff.current?.abbrechen(); } catch { /* schon beendet */ } }, []);

  const start = async () => {
    if (griff.current) return;
    setLaeuft(true);
    try {
      griff.current = await diktatStarten({
        entwerfen: () => wert.current,
        setzen: (t) => { wert.current = t; text.current(t); },
        notify: (m) => melde.current?.(m),
        zustand: (z) => setSchreibt(!!z.transcribing),
        beiEnde: () => { griff.current = null; setLaeuft(false); setSchreibt(false); },
      });
    } catch (e: any) {
      griff.current = null; setLaeuft(false); setSchreibt(false);
      melde.current?.(e?.message || 'Das Diktat ließ sich nicht starten');
    }
  };
  const stopp = () => { griff.current?.stop(); };

  const titel = laeuft
    ? (schreibt ? 'Wird noch abgeschrieben …' : 'Aufnahme beenden')
    : 'Diktieren: sprich, was hier stehen soll';

  return (
    <button type="button" onClick={laeuft ? stopp : start} aria-pressed={laeuft} title={titel} aria-label={titel}
      style={css('flex:0 0 auto;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 8px;border:1px solid ' + (laeuft ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:' + (laeuft ? 'color-mix(in srgb, var(--acc) 16%, transparent)' : 'transparent') + ';color:' + (laeuft ? 'var(--acc)' : 'var(--mu)') + ';cursor:pointer;font-size:11.5px')}>
      <span aria-hidden="true" style={css('display:inline-flex;width:9px;height:9px;border-radius:50%;background:' + (laeuft ? 'var(--acc)' : 'currentColor') + (laeuft ? ';animation:gpulse 1.2s ease-in-out infinite' : ''))} />
      {p.text || 'Diktat'}
    </button>
  );
}
