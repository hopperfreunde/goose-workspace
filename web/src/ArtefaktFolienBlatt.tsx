// Ein einzelnes Folioblatt: immer 1280 × 720 Pixel, damit alle Vorlagen im gleichen Maß stehen.
// Die Leinwand skaliert das Blatt auf die verfügbare Fläche; hier gibt es keine Größenrechnung.
import React from 'react';
import { css } from './css';
import type { Folie, Foliensatz } from './artefaktFolienDaten';
import { baueSeite } from './artefaktModell';

export const BLATT_BREITE = 1280;
export const BLATT_HOEHE = 720;

const INK = '#0f172a';
const MU = '#64748b';
const LINIE = '#e2e8f0';
const ACC = '#2563eb';
const HELL = '#f8fafc';
const DUNKEL = 'linear-gradient(140deg,#0b1220 0%,#16233c 100%)';
const SCHRIFT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
const SERIFE = 'Georgia,"Iowan Old Style","Times New Roman",serif';

type BlattProps = { folie: Folie; nr: number; anzahl: number; satz: Foliensatz };

// Fußzeile: Satztitel links, Seitenzahl rechts. Auf dunklen Blättern in heller Schrift.
function Fuss({ satz, nr, anzahl, dunkel }: { satz: Foliensatz; nr: number; anzahl: number; dunkel?: boolean }) {
  const farbe = dunkel ? 'rgba(255,255,255,.62)' : MU;
  return (
    <div style={css('position:absolute;left:72px;right:72px;bottom:30px;display:flex;align-items:center;gap:12px;font-size:17px;color:' + farbe)}>
      <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{satz.fuss || satz.titel}</span>
      <span style={css('flex:0 0 auto;font-variant-numeric:tabular-nums')}>{nr + 1 + ' / ' + anzahl}</span>
    </div>
  );
}

function Deckblatt({ folie, satz, nr, anzahl }: BlattProps) {
  return (
    <div style={css('position:absolute;inset:0;background:' + DUNKEL + ';color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 96px')}>
      <div style={css('width:88px;height:6px;border-radius:3px;background:#60a5fa;margin-bottom:30px')} />
      <div style={css('font-size:64px;font-weight:700;line-height:1.08;letter-spacing:-.02em;max-width:1000px')}>{folie.titel || satz.titel}</div>
      {folie.untertitel && <div style={css('margin-top:22px;font-size:27px;line-height:1.4;color:#9fb3cd;max-width:900px')}>{folie.untertitel}</div>}
      <Fuss satz={satz} nr={nr} anzahl={anzahl} dunkel />
    </div>
  );
}

function Stichpunkte({ folie, satz, nr, anzahl, zweispaltig }: BlattProps & { zweispaltig?: boolean }) {
  const viele = folie.punkte.length;
  const gross = viele <= 4 ? 27 : viele <= 6 ? 24 : 21;
  const haelften = Math.ceil(viele / 2);
  const spalten = zweispaltig ? [folie.punkte.slice(0, haelften), folie.punkte.slice(haelften)] : [folie.punkte];
  return (
    <div style={css('position:absolute;inset:0;background:#fff;color:' + INK + ';display:flex;flex-direction:column;padding:64px 72px 88px')}>
      <div style={css('display:flex;align-items:center;gap:14px')}>
        <div style={css('width:34px;height:4px;border-radius:2px;background:' + ACC)} />
        <div style={css('font-size:44px;font-weight:700;letter-spacing:-.015em;line-height:1.15')}>{folie.titel}</div>
      </div>
      {folie.untertitel && <div style={css('margin-top:10px;font-size:21px;color:' + MU + ';line-height:1.4')}>{folie.untertitel}</div>}
      <div style={css('flex:1 1 0;min-height:0;display:flex;align-items:center;gap:' + (zweispaltig ? '56px' : '0') + ';margin-top:34px')}>
        {spalten.map((sp, si) => (
          <div key={si} style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:16px')}>
            {sp.map((p, i) => (
              <div key={i} style={css('display:flex;gap:14px;align-items:flex-start;font-size:' + gross + 'px;line-height:1.35')}>
                {zweispaltig
                  ? <span style={css('flex:0 0 auto;width:10px;height:10px;border-radius:50%;background:' + ACC + ';margin-top:' + (gross * 0.45) + 'px')} />
                  : <span style={css('flex:0 0 auto;width:30px;height:30px;border-radius:8px;background:#eff6ff;color:' + ACC + ';font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:2px')}>{i + 1 + (si ? haelften : 0)}</span>}
                <span style={css('flex:1 1 0;min-width:0')}>{p}</span>
              </div>
            ))}
            {!sp.length && <div style={css('font-size:20px;color:' + MU)}>Noch keine Stichpunkte.</div>}
          </div>
        ))}
      </div>
      <Fuss satz={satz} nr={nr} anzahl={anzahl} />
    </div>
  );
}

function Zitat({ folie, satz, nr, anzahl }: BlattProps) {
  return (
    <div style={css('position:absolute;inset:0;background:' + HELL + ';color:' + INK + ';display:flex;flex-direction:column;justify-content:center;padding:0 120px 60px')}>
      <div style={css('font-family:' + SERIFE + ';font-size:150px;line-height:.7;color:#c7d2fe;margin-bottom:18px')} aria-hidden="true">“</div>
      <div style={css('font-family:' + SERIFE + ';font-style:italic;font-size:45px;line-height:1.32;letter-spacing:-.01em')}>
        {folie.titel || folie.punkte.join(' ')}
      </div>
      {(folie.untertitel || folie.punkte.length > 0) && (
        <div style={css('margin-top:28px;display:flex;align-items:center;gap:12px;font-size:21px;color:' + MU)}>
          <span style={css('width:36px;height:1px;background:' + MU)} />
          <span>{folie.untertitel || folie.punkte.join(' · ')}</span>
        </div>
      )}
      <Fuss satz={satz} nr={nr} anzahl={anzahl} />
    </div>
  );
}

function Bildseite({ folie, satz, nr, anzahl }: BlattProps) {
  return (
    <div style={css('position:absolute;inset:0;background:#fff;color:' + INK + ';display:flex;flex-direction:column;padding:58px 72px 88px')}>
      <div style={css('font-size:40px;font-weight:700;letter-spacing:-.015em;line-height:1.15')}>{folie.titel}</div>
      {folie.untertitel && <div style={css('margin-top:8px;font-size:20px;color:' + MU)}>{folie.untertitel}</div>}
      <div style={css('flex:1 1 0;min-height:0;margin-top:26px;border-radius:16px;overflow:hidden;background:' + HELL + ';border:1px solid ' + LINIE + ';display:flex;align-items:center;justify-content:center')}>
        {folie.bild
          ? <img src={folie.bild} alt={folie.titel} style={css('width:100%;height:100%;object-fit:cover;display:block')} />
          : <div style={css('display:flex;flex-direction:column;align-items:center;gap:10px;color:#94a3b8')}>
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-6 6-3-3-4 4" />
            </svg>
            <div style={css('font-size:20px')}>Hier kommt das Bild hin</div>
          </div>}
      </div>
      {!!folie.punkte.length && <div style={css('margin-top:18px;font-size:20px;color:' + MU + ';line-height:1.45')}>{folie.punkte.slice(0, 2).join(' · ')}</div>}
      <Fuss satz={satz} nr={nr} anzahl={anzahl} />
    </div>
  );
}

function Abschnitt({ folie, satz, nr, anzahl }: BlattProps) {
  return (
    <div style={css('position:absolute;inset:0;background:linear-gradient(140deg,#1d4ed8 0%,#2563eb 100%);color:#fff;overflow:hidden')}>
      <div style={css('position:absolute;right:64px;top:16px;font-size:300px;font-weight:800;line-height:1;color:rgba(255,255,255,.14);letter-spacing:-.05em')} aria-hidden="true">{nr + 1}</div>
      <div style={css('position:absolute;left:96px;top:50%;transform:translateY(-50%);max-width:800px')}>
        <div style={css('font-size:19px;letter-spacing:.14em;text-transform:uppercase;color:#bfdbfe;margin-bottom:16px')}>Abschnitt</div>
        <div style={css('font-size:56px;font-weight:700;line-height:1.12;letter-spacing:-.02em')}>{folie.titel}</div>
        {folie.untertitel && <div style={css('margin-top:16px;font-size:23px;color:#dbeafe;line-height:1.4')}>{folie.untertitel}</div>}
      </div>
      <Fuss satz={satz} nr={nr} anzahl={anzahl} dunkel />
    </div>
  );
}

// Eine Seite als fertiges HTML-Stück läuft abgeschottet, damit eigenes Aussehen und Skripte nicht stören.
function Htmlseite({ quelltext }: { quelltext: string }) {
  return (
    <iframe title="Folie" srcDoc={baueSeite(quelltext)} sandbox="allow-scripts allow-modals allow-forms"
      referrerPolicy="no-referrer" style={css('position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#fff')} />
  );
}

export function ArtefaktFolienBlatt({ folie, nr, anzahl, satz }: BlattProps) {
  const gemeinsam = { folie, nr, anzahl, satz };
  return (
    <div style={css('position:relative;width:' + BLATT_BREITE + 'px;height:' + BLATT_HOEHE + 'px;background:#fff;overflow:hidden;font-family:' + SCHRIFT + ';user-select:none')}>
      {folie.html ? <Htmlseite quelltext={folie.html} />
        : folie.vorlage === 'titel' ? <Deckblatt {...gemeinsam} />
        : folie.vorlage === 'zitat' ? <Zitat {...gemeinsam} />
        : folie.vorlage === 'bild' ? <Bildseite {...gemeinsam} />
        : folie.vorlage === 'trenn' ? <Abschnitt {...gemeinsam} />
        : folie.vorlage === 'zwei' ? <Stichpunkte {...gemeinsam} zweispaltig />
        : <Stichpunkte {...gemeinsam} />}
    </div>
  );
}
