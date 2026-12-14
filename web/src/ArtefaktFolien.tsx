// Die Leinwand für Foliensätze: ein Blatt zur Zeit, Blättern mit Pfeilen oder Knöpfen, eine Übersicht aller
// Seiten und ein Kasten mit Vorlagen. Eine neue Folie entsteht nie still im Quelltext: Der Wunsch geht als
// Auftrag in die Eingabe des Chats, der Agent liefert den Foliensatz als neue Fassung zurück.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { blaettern, leseFolien, vorlagenAuftrag, zaehlText, VORLAGEN } from './artefaktFolienDaten';
import { ArtefaktFolienBlatt, BLATT_BREITE, BLATT_HOEHE } from './ArtefaktFolienBlatt';

export type FolienProps = {
  titel: string;
  code: string;
  nr: number;
  schmal: boolean;
  onAuftrag: (text: string) => void;
  // Meldet die offene Seite nach oben, damit die Ausgabe das Bild dieser Folie machen kann.
  onSeite?: (i: number) => void;
};

const knopf = 'height:28px;min-width:28px;padding:0 9px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px;';
const chip = (an: boolean) => 'height:28px;padding:0 10px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12.5px;';
const imFeld = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  if (!e || !e.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable === true;
};

export function ArtefaktFolien({ titel, code, nr, schmal, onAuftrag, onSeite }: FolienProps) {
  const satz = useMemo(() => leseFolien(code), [code]);
  const anzahl = satz.folien.length;
  const [seite, setSeite] = useState(0);
  const [uebersicht, setUebersicht] = useState(false);
  const [vorlagen, setVorlagen] = useState(false);
  const [notizen, setNotizen] = useState(true);
  const [mass, setMass] = useState({ w: 900, h: 500 });
  const flaeche = useRef<HTMLDivElement>(null);

  // Neue Fassung, neues Blatt: Bei einer anderen Fassung wieder vorne anfangen.
  useEffect(() => { setSeite(0); setUebersicht(false); setVorlagen(false); }, [code, nr]);
  useEffect(() => { setSeite((s) => Math.max(0, Math.min(anzahl - 1, s))); }, [anzahl]);
  useEffect(() => { onSeite?.(seite); }, [seite, onSeite]);

  // Das Blatt füllt die Fläche, ohne sie zu überragen.
  useEffect(() => {
    const el = flaeche.current; if (!el) return;
    const messen = () => {
      const r = el.getBoundingClientRect();
      setMass({ w: Math.max(240, r.width - 40), h: Math.max(160, r.height - 40) });
    };
    messen();
    const beobachter = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(messen) : null;
    beobachter?.observe(el);
    window.addEventListener('resize', messen);
    return () => { beobachter?.disconnect(); window.removeEventListener('resize', messen); };
  }, []);

  const skala = Math.min(mass.w / BLATT_BREITE, mass.h / BLATT_HOEHE, 1);
  const folie = satz.folien[Math.max(0, Math.min(anzahl - 1, seite))];
  const weiter = (d: number) => setSeite((s) => blaettern(s, d, anzahl));

  // Tasten: Pfeile und Bild auf/ab blättern, Pos1 und Ende springen. In Feldern bleibt alles beim Feld.
  useEffect(() => {
    const runter = (e: KeyboardEvent) => {
      if (imFeld(e.target)) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); weiter(1); return; }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); weiter(-1); return; }
      if (e.key === 'Home') { e.preventDefault(); setSeite(0); return; }
      if (e.key === 'End') { e.preventDefault(); setSeite(Math.max(0, anzahl - 1)); return; }
      if (e.key === 'Escape') { setUebersicht(false); setVorlagen(false); }
    };
    window.addEventListener('keydown', runter);
    return () => window.removeEventListener('keydown', runter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anzahl]);

  if (!anzahl) {
    return (
      <div style={css('flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center;padding:24px;color:var(--mu);font-size:13px')}>
        In diesem Foliensatz steht noch keine Seite.
      </div>
    );
  }

  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;position:relative')}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--bd);background:var(--pan)')}>
        <button onClick={() => weiter(-1)} disabled={seite === 0} title="Eine Folie zurück (Pfeil links)" style={css(knopf + (seite === 0 ? 'opacity:.4;' : ''))}>‹</button>
        <span style={css('min-width:106px;text-align:center;font-size:12.5px;color:var(--mu);font-variant-numeric:tabular-nums')}>{zaehlText(seite, anzahl)}</span>
        <button onClick={() => weiter(1)} disabled={seite >= anzahl - 1} title="Eine Folie vor (Pfeil rechts)" style={css(knopf + (seite >= anzahl - 1 ? 'opacity:.4;' : ''))}>›</button>
        <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
        <button onClick={() => { setUebersicht((x) => !x); setVorlagen(false); }} aria-pressed={uebersicht} title="Alle Folien als kleine Bilder" style={css(chip(uebersicht))}>Übersicht</button>
        <button onClick={() => { setVorlagen((x) => !x); setUebersicht(false); }} aria-pressed={vorlagen} title="Eine Folie nach einer Vorlage ergänzen lassen" style={css(chip(vorlagen))}>Folie einfügen</button>
        {!!folie?.notiz && <button onClick={() => setNotizen((x) => !x)} aria-pressed={notizen} title="Notizen zu dieser Folie zeigen" style={css(chip(notizen))}>Notizen</button>}
        <span style={css('flex:1 1 0')} />
        <span style={css('font-size:11.5px;color:var(--mu);white-space:nowrap')}>{Math.round(skala * 100)} %</span>
      </div>

      <div ref={flaeche} style={css('position:relative;flex:1 1 0;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--mu) 22%, transparent) 1px, transparent 0) 0 0/18px 18px, var(--bg)')}>
        {uebersicht ? (
          <div style={css('position:absolute;inset:0;overflow:auto;padding:16px;display:grid;grid-template-columns:repeat(auto-fill,196px);gap:14px;align-content:start;justify-content:center')}>
            {satz.folien.map((x, i) => (
              <button key={i} onClick={() => { setSeite(i); setUebersicht(false); }}
                title={'Folie ' + (i + 1) + ' zeigen'}
                style={css('display:flex;flex-direction:column;gap:6px;padding:0;border:0;background:transparent;cursor:pointer;text-align:left')}>
                <div style={css('position:relative;width:100%;aspect-ratio:16/9;border-radius:8px;overflow:hidden;border:2px solid ' + (i === seite ? 'var(--acc)' : 'var(--bd)') + ';background:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)')}>
                  <div style={css('position:absolute;left:0;top:0;width:' + BLATT_BREITE + 'px;height:' + BLATT_HOEHE + 'px;transform:scale(' + (1 / 6.53) + ');transform-origin:top left;pointer-events:none')}>
                    <ArtefaktFolienBlatt folie={x} nr={i} anzahl={anzahl} satz={satz} />
                  </div>
                </div>
                <span style={css('font-size:11.5px;color:' + (i === seite ? 'var(--acc)' : 'var(--mu)') + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>
                  {(i + 1) + '. ' + (x.titel || 'ohne Titel')}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div style={css('width:' + Math.round(BLATT_BREITE * skala) + 'px;height:' + Math.round(BLATT_HOEHE * skala) + 'px;position:relative;flex:0 0 auto')}>
            <div style={css('position:absolute;left:0;top:0;transform:scale(' + skala + ');transform-origin:top left;box-shadow:0 22px 48px rgba(0,0,0,.30);border-radius:6px;overflow:hidden;background:#fff')}>
              <ArtefaktFolienBlatt folie={folie} nr={seite} anzahl={anzahl} satz={satz} />
            </div>
          </div>
        )}

        {/* Klickflächen links und rechts blättern, ohne die Folie selbst anzufassen. */}
        {!uebersicht && seite > 0 && (
          <button onClick={() => weiter(-1)} aria-label="Vorherige Folie" title="Vorherige Folie"
            style={css('position:absolute;left:12px;top:50%;transform:translateY(-50%);width:40px;height:64px;border:1px solid var(--bd);border-radius:10px;background:color-mix(in srgb, var(--pan) 88%, transparent);color:var(--tx);cursor:pointer;font-size:22px;line-height:1')}>‹</button>
        )}
        {!uebersicht && seite < anzahl - 1 && (
          <button onClick={() => weiter(1)} aria-label="Nächste Folie" title="Nächste Folie"
            style={css('position:absolute;right:12px;top:50%;transform:translateY(-50%);width:40px;height:64px;border:1px solid var(--bd);border-radius:10px;background:color-mix(in srgb, var(--pan) 88%, transparent);color:var(--tx);cursor:pointer;font-size:22px;line-height:1')}>›</button>
        )}

        {vorlagen && (
          <div style={css('position:absolute;right:14px;top:14px;z-index:6;width:min(320px,calc(100% - 28px));max-height:calc(100% - 28px);overflow:auto;padding:12px;border:1px solid var(--bd);border-radius:12px;background:var(--pan);box-shadow:0 18px 40px rgba(0,0,0,.35)')}>
            <div style={css('display:flex;align-items:center;gap:8px;margin-bottom:8px')}>
              <div style={css('flex:1 1 0;font-size:12.5px;font-weight:600')}>Folie nach einer Vorlage</div>
              <button onClick={() => setVorlagen(false)} aria-label="Schließen" title="Schließen" style={css('width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>
            </div>
            <div style={css('display:flex;flex-direction:column;gap:6px')}>
              {VORLAGEN.map((v) => (
                <button key={v.key} onClick={() => { setVorlagen(false); onAuftrag(vorlagenAuftrag(titel, seite, anzahl, v.key)); }}
                  title={'Auftrag für eine Folie «' + v.name + '» in die Eingabe legen'}
                  style={css('display:flex;flex-direction:column;gap:2px;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;text-align:left')}>
                  <span style={css('font-size:12.5px;font-weight:600')}>{v.name}</span>
                  <span style={css('font-size:11.5px;color:var(--mu)')}>{v.zweck}</span>
                </button>
              ))}
            </div>
            <div style={css('margin-top:10px;font-size:11px;color:var(--mu);line-height:1.45')}>
              Die Vorlage wird nicht still eingebaut. Der Auftrag liegt danach in der Eingabe, du entscheidest über das Absenden.
            </div>
          </div>
        )}
      </div>

      {notizen && !!folie?.notiz && !uebersicht && (
        <div style={css('border-top:1px solid var(--bd);background:var(--pan);padding:8px 12px;font-size:12px;color:var(--mu);display:flex;gap:8px;align-items:' + (schmal ? 'flex-start' : 'center'))}>
          <span style={css('flex:0 0 auto;font-weight:600;color:var(--tx)')}>Notiz</span>
          <span style={css('flex:1 1 0;min-width:0;line-height:1.45')}>{folie.notiz}</span>
        </div>
      )}
    </div>
  );
}
