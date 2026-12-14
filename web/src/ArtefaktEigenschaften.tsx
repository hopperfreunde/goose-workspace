// Das Eigenschaften-Panel: Regler für Abstand, Rahmen, Schatten, Schrift, Farben, Ausrichtung und Größe.
// Die Regler zeigen den tatsächlichen Wert des Elements, jede Bewegung wirkt sofort in der Vorschau und steht unten
// in der Liste. Nichts davon ändert den Quelltext; erst der Auftrag im Chat schreibt es fest.
import React, { useState } from 'react';
import { css } from './css';
import { kurz, type Marker, type Stil } from './artefaktLeinwand';
import { REGLER, FARBEN, AUSRICHT, zahl, farbe, aenderungen, istAusgang, ausrichtWert, type StilFeld } from './artefaktStilWerte';
import { DiktatKnopf } from './ArtefaktDiktat';

export type EigenschaftenProps = {
  aktiv: Marker | null;
  markierModus: boolean;
  texte: { selector: string; alt: string; neu: string }[];
  onMarkieren: (an: boolean) => void;
  onStil: (nr: number, werte: Stil) => void;
  onStilZurueck: (nr: number, feld: StilFeld) => void;
  onText: (selector: string, alt: string, neu: string) => void;
  onZurueck: () => void;
  notify?: (text: string) => void;
};

const knopf = 'height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const chip = (an: boolean) => 'height:26px;padding:0 9px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;';
const feld = 'width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font:inherit;font-size:12.5px';
const zeile = 'display:flex;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--mu)';
const weg = 'width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer';

export function ArtefaktEigenschaften(p: EigenschaftenProps) {
  const [text, setText] = useState('');
  if (!p.aktiv) {
    return (
      <div style={css('display:flex;flex-direction:column;gap:8px')}>
        <div style={css('font-weight:600')}>Eigenschaften</div>
        <div style={css('color:var(--mu)')}>Klicke in die Vorschau auf das Element, das du ändern willst. Dann zeigen die Regler seine tatsächlichen Werte.</div>
        <button onClick={() => p.onMarkieren(!p.markierModus)} aria-pressed={p.markierModus} style={css(chip(p.markierModus))}>
          {p.markierModus ? 'Auswahl beenden' : 'Element wählen'}
        </button>
      </div>
    );
  }

  const m = p.aktiv;
  const setzen = (feldName: StilFeld, wert: number | string) => p.onStil(m.nr, { [feldName]: wert } as Stil);
  const geaendert = aenderungen(m.stil);
  const ausrichtung = ausrichtWert(m.stil, m.masse);

  return (
    <div style={css('display:flex;flex-direction:column;gap:10px')}>
      <div style={css('display:flex;align-items:center;gap:8px')}>
        <div style={css('flex:1 1 0;font-weight:600')}>Eigenschaften</div>
        <button onClick={() => p.onMarkieren(!p.markierModus)} aria-pressed={p.markierModus} style={css(chip(p.markierModus))}>
          {p.markierModus ? 'Auswahl beenden' : 'Anderes Element'}
        </button>
      </div>
      <div style={css('padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);font-family:\'JetBrains Mono\',monospace;font-size:11.5px;overflow-wrap:anywhere')}>
        {'<' + m.tag + '> ' + kurz(m.selector, 48)}
      </div>

      <div style={css('display:grid;grid-template-columns:1fr 1fr;gap:8px 10px')}>
        {REGLER.map((r) => {
          const wert = zahl(m.stil, m.masse, r.feld);
          const an = !istAusgang(r.feld, wert, m.masse);
          return (
            <label key={r.feld} style={css('display:flex;flex-direction:column;gap:2px')}>
              <span style={css(zeile)}>
                <span>{r.name}</span>
                <span style={css('color:' + (an ? 'var(--acc)' : 'var(--tx)') + ';font-family:\'JetBrains Mono\',monospace')}>{wert}{r.feld === 'staerke' ? '' : ' px'}</span>
              </span>
              <input type="range" min={r.von} max={r.bis} step={r.schritt} value={wert} aria-label={r.name}
                onChange={(e) => setzen(r.feld, Number(e.target.value))} style={css('width:100%;accent-color:var(--acc)')} />
            </label>
          );
        })}
      </div>

      <div style={css('display:flex;flex-direction:column;gap:5px')}>
        {FARBEN.map((f) => {
          const wert = farbe(m.stil, m.masse, f.feld);
          return (
            <label key={f.feld} style={css('display:flex;align-items:center;gap:8px;font-size:12px;color:var(--mu)')}>
              <input type="color" value={wert} aria-label={f.name} onChange={(e) => setzen(f.feld, e.target.value)}
                style={css('width:26px;height:24px;padding:0;border:1px solid var(--bd);border-radius:6px;background:transparent;cursor:pointer')} />
              <span style={css('flex:1 1 0')}>{f.name}</span>
              <span style={css('font-family:\'JetBrains Mono\',monospace;color:var(--tx)')}>{wert}</span>
            </label>
          );
        })}
      </div>

      <div style={css('display:flex;align-items:center;gap:6px')}>
        <span style={css('flex:1 1 0;font-size:12px;color:var(--mu)')}>Ausrichtung</span>
        {AUSRICHT.map((a) => (
          <button key={a.wert} onClick={() => setzen('ausricht', a.wert)} aria-pressed={ausrichtung === a.wert}
            style={css(chip(ausrichtung === a.wert))}>{a.name}</button>
        ))}
      </div>

      <label style={css('display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--mu)')}>
        <span>Text an dieser Stelle</span>
        <input value={text || m.text} onChange={(e) => setText(e.target.value)} placeholder={m.text} style={css(feld)} />
      </label>
      <div style={css('display:flex;align-items:center;gap:6px;margin-top:-4px')}>
        <span style={css('flex:1 1 0;font-size:11px;color:var(--mu)')}>Neuen Text sprechen statt tippen</span>
        <DiktatKnopf wert={text} onText={setText} notify={p.notify} />
      </div>
      <div style={css('display:flex;gap:6px;flex-wrap:wrap')}>
        <button onClick={() => p.onText(m.selector, m.text, text || m.text)} style={css(knopf)}>Text übernehmen</button>
        <button onClick={p.onZurueck} title="Alle Vorschau-Änderungen zurücknehmen" style={css(knopf)}>Zurücknehmen</button>
      </div>

      {geaendert.length > 0 && (
        <div style={css('display:flex;flex-direction:column;gap:4px')}>
          <div style={css('font-weight:600;font-size:12px')}>Geändert an diesem Element</div>
          {geaendert.map((a) => (
            <div key={a.feld} style={css('display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mu)')}>
              <span style={css('flex:1 1 0;min-width:0')}>{a.text}</span>
              <button onClick={() => p.onStilZurueck(m.nr, a.feld)} title="Diese Eigenschaft zurücknehmen"
                aria-label={'Zurücknehmen: ' + a.text} style={css(weg)}>×</button>
            </div>
          ))}
        </div>
      )}

      {p.texte.length > 0 && (
        <div style={css('display:flex;flex-direction:column;gap:4px')}>
          <div style={css('font-weight:600;font-size:12px')}>Geänderte Texte</div>
          {p.texte.map((t) => (
            <div key={t.selector} style={css('display:flex;gap:6px;align-items:center;color:var(--mu);font-size:11.5px')}>
              <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>„{t.alt}“ → „{t.neu}“</span>
              <button onClick={() => p.onText(t.selector, t.neu, t.alt)} title="Textänderung zurücknehmen"
                aria-label="Textänderung zurücknehmen" style={css(weg)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
