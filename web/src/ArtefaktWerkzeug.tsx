// Die Werkzeuge der Leinwand, unten rechts als schwebende Karte: markieren, feinjustieren, Bausteine.
// Nichts davon ändert den Quelltext. Die Vorschau zeigt jede Änderung sofort; erst der Auftrag im Chat schreibt sie fest.
import React, { useState } from 'react';
import { css } from './css';
import { BAUSTEINE, kurz, type Baustein, type Marker } from './artefaktLeinwand';
import { kurzLage, type GestaltAenderung } from './artefaktGestaltWerte.ts';

export type WerkzeugProps = {
  marker: Marker[];
  aktiv: Marker | null;
  markierModus: boolean;
  texte: { selector: string; alt: string; neu: string }[];
  onMarkieren: (an: boolean) => void;
  onNotiz: (nr: number, text: string) => void;
  onWeg: (nr: number) => void;
  onStil: (nr: number, feld: 'abstand' | 'ecken' | 'schrift', wert: number) => void;
  onText: (selector: string, alt: string, neu: string) => void;
  onZurueck: () => void;
  onBaustein: (b: Baustein) => void;
  bausteine: Baustein[];
  gestalt: GestaltAenderung[];
  onGestaltWeg: (selector: string) => void;
};

type Reiter = 'marker' | 'fein' | 'bausteine' | 'aenderungen' | null;

const knopf = 'height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const chip = (an: boolean) => 'height:28px;padding:0 10px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;';

export function ArtefaktWerkzeug(p: WerkzeugProps) {
  const [offen, setOffen] = useState<Reiter>(null);
  const [text, setText] = useState('');
  const [bSehen, setBSehen] = useState<string | null>(null);
  const umschalten = (k: Reiter) => setOffen((x) => (x === k ? null : k));

  const schieber = (feld: 'abstand' | 'ecken' | 'schrift', name: string, von: number, bis: number) => {
    if (!p.aktiv) return;
    const wert = p.aktiv.stil[feld] != null ? (p.aktiv.stil[feld] as number) : (p.aktiv.masse[feld] as number);
    return (
      <label style={css('display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--mu)')}>
        <span style={css('display:flex;justify-content:space-between')}><span>{name}</span><span style={css('color:var(--tx);font-family:\'JetBrains Mono\',monospace')}>{wert} px</span></span>
        <input type="range" min={von} max={bis} step={1} value={wert} onChange={(e) => p.onStil(p.aktiv!.nr, feld, Number(e.target.value))}
          style={css('width:100%;accent-color:var(--acc)')} />
      </label>
    );
  };

  const reiter = (k: Reiter, text2: string) => (
    <button onClick={() => umschalten(k)} aria-pressed={offen === k} style={css(chip(offen === k))}>{text2}</button>
  );

  return (
    <div style={css('position:absolute;right:12px;bottom:12px;z-index:6;display:flex;flex-direction:column;align-items:flex-end;gap:8px;max-width:min(380px,calc(100% - 24px))')}>
      {offen && (
        <div style={css('width:100%;max-height:min(62vh,520px);overflow:auto;background:var(--pan);border:1px solid var(--bd);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.4);padding:12px;display:flex;flex-direction:column;gap:10px;font-size:12.5px')}>
          {offen === 'marker' && (
            <>
              <div style={css('display:flex;align-items:center;gap:8px')}>
                <div style={css('flex:1 1 0;font-weight:600')}>Markierungen</div>
                <button onClick={() => p.onMarkieren(!p.markierModus)} aria-pressed={p.markierModus} style={css(chip(p.markierModus))}>{p.markierModus ? 'Beenden' : 'Markieren'}</button>
              </div>
              <div style={css('color:var(--mu)')}>{p.markierModus ? 'Klicke in die Vorschau auf das Element, das geändert werden soll.' : 'Starte das Markieren und klicke dann in die Vorschau.'}</div>
              {p.marker.length === 0 && <div style={css('color:var(--mu)')}>Noch nichts markiert.</div>}
              {p.marker.map((m) => (
                <div key={m.nr} style={css('border:1px solid var(--bd);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--bg)')}>
                  <div style={css('display:flex;align-items:center;gap:6px')}>
                    <span style={css('flex:0 0 auto;width:20px;height:20px;border-radius:50%;background:var(--acc);color:var(--onacc);font-size:11px;font-weight:600;display:inline-flex;align-items:center;justify-content:center')}>{m.nr}</span>
                    <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:\'JetBrains Mono\',monospace;font-size:11.5px')}>{'<' + m.tag + '>' + (m.text ? ' ' + kurz(m.text, 26) : '')}</span>
                    <button onClick={() => p.onWeg(m.nr)} title="Markierung entfernen" aria-label={'Markierung ' + m.nr + ' entfernen'} style={css('width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>
                  </div>
                  <textarea value={m.notiz} onChange={(e) => p.onNotiz(m.nr, e.target.value)} rows={2}
                    placeholder="Was soll hier anders werden? Zum Beispiel: mehr Luft zum Rand"
                    style={css('width:100%;box-sizing:border-box;resize:vertical;padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);font:inherit;font-size:12.5px')} />
                </div>
              ))}
            </>
          )}

          {offen === 'fein' && (
            <>
              <div style={css('font-weight:600')}>Feinjustierung</div>
              {!p.aktiv && <div style={css('color:var(--mu)')}>Wähle zuerst ein Element: Markieren starten und in die Vorschau klicken.</div>}
              {p.aktiv && (
                <>
                  <div style={css('padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);font-family:\'JetBrains Mono\',monospace;font-size:11.5px;overflow-wrap:anywhere')}>{'<' + p.aktiv.tag + '> ' + kurz(p.aktiv.selector, 48)}</div>
                  {schieber('abstand', 'Innenabstand', 0, 64)}
                  {schieber('ecken', 'Ecken abrunden', 0, 40)}
                  {schieber('schrift', 'Schriftgröße', 10, 40)}
                  <label style={css('display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--mu)')}>
                    <span>Text an dieser Stelle</span>
                    <input value={text || p.aktiv.text} onChange={(e) => setText(e.target.value)} placeholder={p.aktiv.text}
                      style={css('width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font:inherit;font-size:12.5px')} />
                  </label>
                  <div style={css('display:flex;gap:6px;flex-wrap:wrap')}>
                    <button onClick={() => p.onText(p.aktiv!.selector, p.aktiv!.text, text || p.aktiv!.text)} style={css(knopf)}>Text übernehmen</button>
                    <button onClick={p.onZurueck} title="Alle Vorschau-Änderungen zurücknehmen" style={css(knopf)}>Zurücknehmen</button>
                  </div>
                </>
              )}
              {p.texte.length > 0 && (
                <div style={css('display:flex;flex-direction:column;gap:4px')}>
                  <div style={css('font-weight:600;font-size:12px')}>Geänderte Texte</div>
                  {p.texte.map((t) => (
                    <div key={t.selector} style={css('display:flex;gap:6px;align-items:center;color:var(--mu)')}>
                      <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>„{t.alt}“ → „{t.neu}“</span>
                      <button onClick={() => p.onText(t.selector, t.neu, t.alt)} title="Textänderung zurücknehmen" aria-label="Textänderung zurücknehmen" style={css('width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {offen === 'aenderungen' && (
            <>
              <div style={css('font-weight:600')}>Angefasste Elemente</div>
              <div style={css('color:var(--mu)')}>Was du im Gestaltungsmodus verschoben oder in der Größe verändert hast. Es geht als Auftrag in den Chat; der Quelltext bleibt unberührt.</div>
              {p.gestalt.length === 0 && <div style={css('color:var(--mu)')}>Noch nichts angefasst. Werkzeug «Gestalten» wählen und ein Element ziehen oder an den Griffen skalieren.</div>}
              {p.gestalt.map((a) => (
                <div key={a.selector} style={css('border:1px solid var(--bd);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:3px;background:var(--bg)')}>
                  <div style={css('display:flex;align-items:center;gap:6px')}>
                    <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:\'JetBrains Mono\',monospace;font-size:11.5px')}>{'<' + a.tag + '>' + (a.text ? ' ' + kurz(a.text, 24) : '')}</span>
                    <button onClick={() => p.onGestaltWeg(a.selector)} title="Änderung zurücknehmen" aria-label="Änderung zurücknehmen" style={css('width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>
                  </div>
                  <div style={css('color:var(--mu);font-size:11.5px')}>{kurzLage(a)}</div>
                </div>
              ))}
            </>
          )}

          {offen === 'bausteine' && (
            <>
              <div style={css('font-weight:600')}>Bausteine</div>
              <div style={css('color:var(--mu)')}>Fertige Stücke mit Tailwind. Sie werden dem Auftrag an den Chat beigelegt und dort eingebaut.</div>
              {BAUSTEINE.map((b) => (
                <div key={b.key} style={css('border:1px solid ' + (p.bausteine.some((x) => x.key === b.key) ? 'var(--acc)' : 'var(--bd)') + ';border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--bg)')}>
                  <div style={css('display:flex;align-items:center;gap:6px')}>
                    <div style={css('flex:1 1 0;min-width:0')}>
                      <div style={css('font-weight:600')}>{b.name}</div>
                      <div style={css('color:var(--mu);font-size:11.5px')}>{b.zweck}</div>
                    </div>
                    <button onClick={() => setBSehen((x) => (x === b.key ? null : b.key))} style={css(knopf)}>{bSehen === b.key ? 'Zuklappen' : 'Ansehen'}</button>
                    <button onClick={() => p.onBaustein(b)} style={css(chip(p.bausteine.some((x) => x.key === b.key)))}>{p.bausteine.some((x) => x.key === b.key) ? 'Beigelegt' : 'Beilegen'}</button>
                  </div>
                  {bSehen === b.key && (
                    <pre style={css('margin:0;max-height:180px;overflow:auto;padding:8px;border-radius:8px;background:var(--pan);border:1px solid var(--bd);font-family:\'JetBrains Mono\',monospace;font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere')}>{b.code}</pre>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <div style={css('display:flex;gap:6px;padding:6px;border:1px solid var(--bd);border-radius:12px;background:var(--pan);box-shadow:0 10px 30px rgba(0,0,0,.35)')}>
        {reiter('marker', 'Markieren' + (p.marker.length ? ' · ' + p.marker.length : ''))}
        {reiter('fein', 'Fein')}
        {reiter('bausteine', 'Bausteine' + (p.bausteine.length ? ' · ' + p.bausteine.length : ''))}
        {reiter('aenderungen', 'Änderungen' + (p.gestalt.length ? ' · ' + p.gestalt.length : ''))}
      </div>
    </div>
  );
}
