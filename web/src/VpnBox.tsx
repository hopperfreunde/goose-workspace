// Reiter «TU VPN» in den Einstellungen: Verbindung zur TU Darmstadt mit Kennung, Passwort und Einmalcode.
// Passwort und Einmalcode bleiben im Browser, gehen nur einmal an die App und werden dort nicht gespeichert.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { css } from './css';

const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px 16px;';
const h3 = 'margin:0 0 6px;font-size:14px;font-weight:600;';
const mu = 'font-size:12.5px;color:var(--mu);';
const feld = 'width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font:inherit;';
const label = 'display:block;font-size:12px;color:var(--mu);margin:0 0 4px;';
const btn = 'padding:8px 14px;border:1px solid var(--bd);border-radius:9px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px;';

type Stand = { verbunden: boolean; helfer: boolean; beschriftung: string; hinweis: string; kennung: string; ergebnis?: { ok: boolean; meldung: string } };

export function VpnBox({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<Stand | null>(null);
  const [kennung, setKennung] = useState('');
  const [passwort, setPasswort] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const laufend = useRef(false);

  const laden = useCallback(() => api('/api/vpn').then((r: Stand) => { setD(r); setKennung((k) => k || r.kennung || ''); }).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { laden(); const t = setInterval(() => { if (!laufend.current) laden(); }, 10_000); return () => clearInterval(t); }, [laden]);

  const tu = async (aktion: 'verbinden' | 'trennen') => {
    if (busy) return;
    setBusy(aktion); setMeldung(null); laufend.current = true;
    try {
      const r: Stand = await api('/api/vpn', { body: aktion === 'trennen' ? { aktion } : { aktion, kennung, passwort, code } });
      setD(r); if (r.kennung) setKennung(r.kennung);
      setPasswort(''); setCode('');
      const e = r.ergebnis;
      if (e) setMeldung({ ok: e.ok, text: e.meldung });
    } catch (e: any) {
      setMeldung({ ok: false, text: e.message });
    } finally {
      setBusy(''); laufend.current = false;
    }
  };

  if (!d) return <div style={css(mu)}>Wird geladen …</div>;
  const farbe = d.verbunden ? 'var(--ok)' : d.helfer ? 'var(--warn)' : 'var(--err)';

  return (
    <div style={css('display:flex;flex-direction:column;gap:14px;max-width:640px')}>
      <section style={css(box)}>
        <h3 style={css(h3)}>TU Darmstadt, VPN</h3>
        <div style={css('display:flex;align-items:center;gap:8px;margin:6px 0 4px')}>
          <span style={css('width:9px;height:9px;border-radius:50%;background:' + farbe)} />
          <span style={css('font-size:13px;font-weight:600;color:' + farbe)}>{d.beschriftung}</span>
        </div>
        <div style={css(mu)}>{d.hinweis}</div>
      </section>

      {!d.verbunden && (
        <section style={css(box)}>
          <h3 style={css(h3)}>Anmelden</h3>
          <div style={css(mu + 'margin-bottom:12px')}>Profil extern. Die Kennung wird gemerkt, Passwort und Einmalcode nicht. Der Einmalcode kommt aus der Authenticator App der TU und gilt nur kurz.</div>
          <div style={css('display:flex;flex-direction:column;gap:10px')}>
            <div>
              <label htmlFor="vpnk" style={css(label)}>TU Kennung</label>
              <input id="vpnk" value={kennung} onChange={(e) => setKennung(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="zum Beispiel mueller@stud.tu-darmstadt.de" style={css(feld)} />
            </div>
            <div>
              <label htmlFor="vpnp" style={css(label)}>Passwort</label>
              <input id="vpnp" type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete="current-password" style={css(feld)} />
            </div>
            <div>
              <label htmlFor="vpno" style={css(label)}>Einmalcode</label>
              <input id="vpno" value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9 ]/g, ''))} inputMode="numeric" autoComplete="one-time-code" placeholder="sechs Ziffern" style={css(feld + 'letter-spacing:2px')} />
            </div>
          </div>
          <div style={css('display:flex;gap:8px;align-items:center;margin-top:12px')}>
            <button onClick={() => tu('verbinden')} disabled={!!busy || !kennung || !passwort || !/^\d{6,8}$/.test(code.replace(/\s+/g, ''))} style={css(btn + 'border-color:var(--acc);color:var(--acc);' + (busy ? 'opacity:.6;cursor:default' : ''))}>{busy === 'verbinden' ? 'Verbindet …' : 'Verbinden'}</button>
            {!d.helfer && <span style={css('font-size:12px;color:var(--err)')}>Der Helfer fehlt auf diesem Rechner.</span>}
          </div>
          {meldung && <div style={css('margin-top:10px;font-size:12.5px;color:' + (meldung.ok ? 'var(--ok)' : 'var(--err)'))}>{meldung.text}</div>}
        </section>
      )}

      {d.verbunden && (
        <section style={css(box)}>
          <h3 style={css(h3)}>Verbindung</h3>
          <div style={css(mu + 'margin-bottom:10px')}>Der Tunnel steht. Sobald die TU Dienste wieder ohne VPN erreichbar sind, laesst er sich hier trennen.</div>
          <button onClick={() => tu('trennen')} disabled={!!busy} style={css(btn + (busy ? 'opacity:.6;cursor:default' : ''))}>{busy === 'trennen' ? 'Trennt …' : 'Trennen'}</button>
          {meldung && <div style={css('margin-top:10px;font-size:12.5px;color:' + (meldung.ok ? 'var(--ok)' : 'var(--err)'))}>{meldung.text}</div>}
        </section>
      )}
    </div>
  );
}
