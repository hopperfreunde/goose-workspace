// Einstellungen Chatverhalten: Schalter «Regler auch für Prüferberichte» und eine Vorschau des Berichts am Ende eines Laufs.
// Der Bericht wird im Server gebaut (server/bericht.ts), die Vorschau zeigt ein festes Beispiel in der Stufe der Regler.
import React, { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';

const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px 16px;';
const mu = 'font-size:13px;color:var(--mu);';

export function BerichtVorschau({ fach, laenge, an, setzen, notify }: { fach: number; laenge: number; an: boolean; setzen: (b: boolean) => void; notify: (t: string) => void }) {
  const [text, setText] = useState('');
  const f = an ? fach : 50; const l = an ? laenge : 50;
  useEffect(() => {
    const t = setTimeout(() => { api('/api/bericht/vorschau?fach=' + f + '&laenge=' + l).then((r: any) => setText(String(r.text || ''))).catch((e) => notify(e.message)); }, 200);
    return () => clearTimeout(t);
  }, [f, l]);
  return (
    <section style={css(box + 'display:flex;flex-direction:column;gap:10px')}>
      <label style={css('display:flex;align-items:center;gap:10px;font-size:14px;cursor:pointer')}>
        <input type="checkbox" checked={an} onChange={(e) => setzen(e.target.checked)} style={css('accent-color:var(--acc);width:16px;height:16px')} />
        <span style={css('font-weight:600')}>Regler auch für Prüferberichte</span>
      </label>
      <div style={css(mu)}>{an ? 'Der Bericht am Ende eines Laufs folgt der Fachlichkeit und Länge oben. In einfacher Sprache stehen darin keine Dateinamen und keine Befehle.' : 'Aus: Prüferberichte erscheinen immer in der mittleren Stufe.'} Der Bericht steht nur im Arbeitsverlauf und geht nicht an die Agenten.</div>
      <div style={css('font-size:13px;font-weight:600;margin-top:4px')}>Vorschau mit einem Beispiel</div>
      <div style={css('border:1px dashed var(--bd);border-radius:10px;background:var(--bg);padding:10px 14px;font-size:14px;max-height:420px;overflow:auto')}>
        {text ? <Markdown text={text} /> : <span style={css(mu)}>Wird geladen …</span>}
      </div>
    </section>
  );
}
