// Die Ausgabe als kleines Menü in der Kopfleiste: PDF, PNG und – bei Foliensätzen – PowerPoint.
// Der Server rendert im Wegwerf-Browser; hier wird nur gewartet und die Datei abgelegt.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { knopf as btn } from './artefaktStil';
import { istFolienArt, leseFolien } from './artefaktFolienDaten';
import { baueAnfrage, holeAusgabe, sichern, type AusgabeFormat } from './artefaktAusgabe';

export type AusgabeProps = {
  titel: string;
  art: string;
  code: string;
  // Bei Foliensätzen die gerade offene Seite (0-basiert).
  folie?: number;
  notify: (m: string) => void;
};

type Posten = { format: AusgabeFormat; name: string; zweck: string; nurFolien?: boolean };

const POSTEN: Posten[] = [
  { format: 'pdf', name: 'PDF', zweck: 'Zum Drucken und Weitergeben' },
  { format: 'png', name: 'PNG', zweck: 'Als Bild' },
  { format: 'pptx', name: 'PowerPoint', zweck: 'Bearbeitbare Folien', nurFolien: true },
];

export function ArtefaktAusgabe({ titel, art, code, folie = 0, notify }: AusgabeProps) {
  const [offen, setOffen] = useState(false);
  const [laeuft, setLaeuft] = useState<AusgabeFormat | null>(null);
  const [fehler, setFehler] = useState('');
  const kasten = useRef<HTMLDivElement>(null);
  const folien = istFolienArt(art);
  // Ein leeres Blatt hat nichts auszugeben; das Menü bleibt dann zu.
  const leer = useMemo(() => !String(code || '').trim() || (folien && !leseFolien(code).folien.length), [code, folien]);

  // Klick daneben oder Escape schließt das Menü. Solange eine Datei entsteht, bleibt es offen und zeigt den Fortschritt.
  useEffect(() => {
    if (!offen) return;
    const runter = (e: Event) => {
      if (laeuft) return;
      if (kasten.current && e.target instanceof Node && kasten.current.contains(e.target)) return;
      setOffen(false);
    };
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape' && !laeuft) setOffen(false); };
    document.addEventListener('pointerdown', runter, true);
    document.addEventListener('keydown', taste);
    return () => { document.removeEventListener('pointerdown', runter, true); document.removeEventListener('keydown', taste); };
  }, [offen, laeuft]);

  const tun = async (format: AusgabeFormat) => {
    if (laeuft) return;
    setLaeuft(format); setFehler('');
    try {
      const a = baueAnfrage(format, { titel, art, code, folie });
      const blob = await holeAusgabe(a.koerper);
      sichern(blob, a.name);
      notify(a.name + ' liegt im Download-Ordner');
      setOffen(false);
    } catch (e: any) {
      const m = String(e?.message || 'Die Ausgabe hat nicht geklappt');
      setFehler(m); notify(m);
    } finally { setLaeuft(null); }
  };

  return (
    <div ref={kasten} style={css('position:relative')}>
      <button onClick={() => setOffen((x) => !x)} disabled={leer} aria-pressed={offen}
        title={leer ? 'Diese Vorschau hat noch nichts zum Ausgeben' : 'Als PDF, PNG oder PowerPoint ablegen'}
        style={css(btn + (leer ? 'opacity:.5;' : '') + (offen ? 'border-color:var(--acc);color:var(--acc);' : ''))}>
        Ausgabe {laeuft ? '…' : '▾'}
      </button>

      {offen && (
        <div style={css('position:absolute;right:0;top:32px;z-index:30;width:min(268px,calc(100vw - 24px));padding:6px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);box-shadow:0 18px 40px rgba(0,0,0,.35)')}>
          {POSTEN.filter((x) => !x.nurFolien || folien).map((x) => {
            const an = laeuft === x.format;
            const gesperrt = !!laeuft;
            return (
              <button key={x.format} onClick={() => { void tun(x.format); }} disabled={gesperrt}
                title={x.zweck} style={css('display:flex;flex-direction:column;gap:1px;width:100%;padding:7px 9px;border:0;border-radius:7px;background:transparent;color:var(--tx);cursor:' + (gesperrt ? 'wait' : 'pointer') + ';text-align:left;' + (gesperrt && !an ? 'opacity:.5;' : ''))}>
                <span style={css('font-size:12.5px;font-weight:600')}>{an ? 'Wird erzeugt …' : x.name}</span>
                <span style={css('font-size:11px;color:var(--mu)')}>
                  {x.format === 'pdf' && folien ? 'Eine Seite je Folie' : x.format === 'png' && folien ? 'Die offene Folie als Bild' : x.zweck}
                </span>
              </button>
            );
          })}
          {!folien && (
            <div style={css('margin:4px 4px 2px;font-size:10.5px;line-height:1.4;color:var(--mu)')}>
              PowerPoint gibt es nur zu Foliensätzen (art="slides"). Aus einer HTML-Vorschau nehmen PDF oder PNG.
            </div>
          )}
          {fehler && <div style={css('margin:4px;font-size:11px;line-height:1.4;color:#e11d48')}>{fehler}</div>}
        </div>
      )}
    </div>
  );
}
