// Karten der parallelen Zweige (Fahrplan S11, Planung 9.3): Abstand zum Hauptzweig, Zustand im Klartext,
// der Vorschlag als Satz und das Löschen, das nur mit abgetipptem Zweignamen geschieht.
// Ein Zweig in einem Arbeitsordner ist nicht löschbar; gesicherte Stände tragen keine Löschaktion.
import { useState } from 'react';
import { api } from './api';
import { css } from './css';
import { chip } from './SlicesKarten';
import { btn, mono, small } from './vorhabenDaten';
import { zustandText } from './gitSpuren';

export type ZweigKarte = {
  name: string; anzeige: string; nr: string | null; titel: string; voraus: number; zurueck: number;
  zustand: 'uebernehmbar' | 'konflikt' | 'nichts-neues' | 'verwaist'; vorschlag: string; arbeit: string; loeschbar: boolean;
};

const FARBE: Record<string, string> = { uebernehmbar: 'var(--ok)', konflikt: 'var(--err)', 'nichts-neues': 'var(--mu)', verwaist: 'var(--warn)' };

export function GitZweige({ projectId, karten, haupt, notify, onDone }: {
  projectId: string; karten: ZweigKarte[]; haupt: string; notify: (m: string) => void; onDone: () => void;
}) {
  const [offen, setOffen] = useState('');
  const [wort, setWort] = useState('');
  const [busy, setBusy] = useState('');

  const loeschen = async (k: ZweigKarte) => {
    setBusy(k.name);
    try {
      await api('/api/projects/' + projectId + '/git/zweige/loeschen', { method: 'POST', body: { zweig: k.name, bestaetigung: wort } });
      notify('Zweig ' + k.name + ' gelöscht, ' + k.voraus + ' Commits sind nur noch im Verlauf zu sehen');
      setOffen(''); setWort(''); onDone();
    } catch (e: any) { notify(e.message); } finally { setBusy(''); }
  };

  if (!karten.length) return <div style={css(small + 'font-size:12.5px')}>Kein Nebenzweig. Alles, was gearbeitet wurde, liegt auf {haupt}.</div>;
  return (
    <div style={css('display:flex;flex-direction:column;gap:8px')}>
      <div style={css('font-size:12px;color:var(--mu)')}>{karten.length === 1 ? 'Ein Nebenzweig' : karten.length + ' Nebenzweige'}</div>
      {karten.map((k) => (
        <div key={k.name} role="group" aria-label={'Zweig ' + k.name} style={css('border:1px solid var(--bd);border-left:3px solid ' + FARBE[k.zustand] + ';border-radius:10px;background:var(--pan);padding:8px 10px;display:flex;flex-direction:column;gap:5px')}>
          <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px')}>
            <span style={css('font-size:13px;font-weight:500;overflow-wrap:anywhere')}>{k.anzeige}</span>
            {k.nr && <span style={css(chip('var(--acc)') + 'flex:0 0 auto')}>Nr. {k.nr}</span>}
            <span style={css(chip(FARBE[k.zustand]) + 'flex:0 0 auto')}>{zustandText(k.zustand)}</span>
            <span style={css(small + 'font-size:11.5px')}>{k.voraus} voraus, {k.zurueck} hinter {haupt}</span>
          </div>
          {k.titel && k.titel !== k.anzeige && <div style={css(small + 'font-size:12px;line-height:1.45')}>{k.titel}</div>}
          <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:6px')}>
            <span style={css('font-size:12.5px;color:' + (k.zustand === 'konflikt' ? 'var(--err)' : 'var(--tx)'))}>{k.vorschlag}</span>
            {k.loeschbar && <button onClick={() => { setOffen(offen === k.name ? '' : k.name); setWort(''); }} style={css(btn + 'margin-left:auto')}>{offen === k.name ? 'Abbrechen' : 'Zweig löschen'}</button>}
          </div>
          {k.arbeit && <div style={css(mono + 'font-size:11px;color:var(--mu);overflow-wrap:anywhere')}>Arbeitsordner: {k.arbeit}</div>}
          {!k.loeschbar && !k.arbeit && <div style={css(small + 'font-size:11.5px')}>Geschützt: dieser Zweig lässt sich hier nicht löschen.</div>}
          {offen === k.name && (
            <div style={css('border-top:1px solid var(--bd);padding-top:7px;display:flex;flex-direction:column;gap:6px')}>
              <div style={css('font-size:12.5px;line-height:1.5')}>Der Zweig verschwindet, seine Commits bleiben im Verlauf lesbar. Zum Bestätigen den Namen abtippen:</div>
              <div style={css(mono + 'font-size:12px;color:var(--acc)')}>{k.name}</div>
              <div style={css('display:flex;gap:6px;align-items:center;flex-wrap:wrap')}>
                <input value={wort} onChange={(e) => setWort(e.target.value)} aria-label="Zweigname zur Bestätigung" style={css('flex:1 1 140px;min-width:120px;padding:5px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px;font-family:inherit')} />
                <button disabled={wort !== k.name || !!busy} onClick={() => loeschen(k)} style={css(btn + (wort === k.name ? 'border-color:var(--err);color:var(--err)' : 'opacity:.45'))}>{busy === k.name ? 'Löscht …' : 'Endgültig löschen'}</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
