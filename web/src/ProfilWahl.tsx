// Wahl des Profils an einem Vorhaben: Quick Fix, Standard, Deep Architecture, Frei. Ohne eigene Wahl gilt der Vorschlag aus der Einschätzung.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

export type ProfilId = 'quick' | 'standard' | 'deep';
const NAMEN: Record<ProfilId, string> = { quick: 'Quick Fix', standard: 'Standard', deep: 'Deep Architecture' };
const HILFE: Record<ProfilId, string> = {
  quick: 'Ein Agent mit kostenlosem Modell, nie Abo oder Guthaben.',
  standard: 'Ein starkes Reasoning Modell plant selbst und setzt um, Abo mit Vorrang.',
  deep: 'Mehrere Agenten mit Entwurf, Paketen, Prüfer und Zusammenführen.',
};
const chip = 'height:24px;padding:0 9px;border:1px solid var(--bd);border-radius:12px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;';

export function ProfilWahl({ profil, eff, vorschlag, grund, offen, onChange }: { profil: ProfilId | null | undefined; eff: ProfilId | undefined; vorschlag: ProfilId | undefined; grund?: string; offen: boolean; onChange: (b: { profil?: ProfilId | null }) => void }) {
  if (!eff || !NAMEN[eff]) return null;
  if (!offen) return <div style={css('font-size:11.5px;color:var(--mu)')}>Teilrezept: {NAMEN[eff]}</div>;
  return (
    <div style={css('display:flex;flex-direction:column;gap:5px')}>
      <div role="radiogroup" aria-label="Teilrezept" style={css('display:flex;flex-wrap:wrap;gap:4px;align-items:center')}>
        <span style={css('font-size:11.5px;color:var(--mu);margin-right:2px')}>Teilrezept</span>
        {(Object.keys(NAMEN) as ProfilId[]).map((id) => (
          <button key={id} role="radio" aria-checked={eff === id} title={HILFE[id]} onClick={() => onChange({ profil: id === vorschlag && !profil ? null : id })}
            style={css(chip + (eff === id ? 'background:var(--acc);color:#04201c;border-color:var(--acc);' : ''))}>{NAMEN[id]}</button>
        ))}
      </div>
      <div style={css('font-size:11.5px;color:var(--mu);line-height:1.45')}>
        {HILFE[eff]} {profil ? (vorschlag && vorschlag !== profil ? <button onClick={() => onChange({ profil: null })} style={css('border:0;background:none;color:var(--acc);cursor:pointer;padding:0;font-size:11.5px')}>Vorschlag war {NAMEN[vorschlag]}, zurücksetzen</button> : null) : 'Vorschlag aus der Einschätzung.'}{!profil && grund ? <div style={css('font-size:11.5px;color:var(--mu);margin-top:2px')}>{grund}</div> : null}
      </div>
    </div>
  );
}

// Rollen der Teilrezepte im Rollenreiter. Die Rolle steht als goose_model im Teilrezept; eine Änderung schreibt die Vorlage (mit Sicherung).
export function ProfilEinstellung({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<any>(null);
  const load = () => api('/api/profile').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!d) return null;
  const set = (id: string, rolle: string) => api('/api/profile', { method: 'PUT', body: { id, rolle } }).then(load).catch((x) => notify(x.message));
  const sel = 'height:28px;border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);font-size:12px;padding:0 6px';
  const anz = (n: string) => n.replace(/^rolle-/, '');
  return (
    <div style={css('border:1px solid var(--bd);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;font-size:12.5px')}>
      <div style={css('font-weight:600')}>Hauptrezept der Vorhaben</div>
      {d.profile.filter((p: any) => p.weg === 'direkt').map((p: any) => (
        <label key={p.id} style={css('display:flex;align-items:center;gap:8px')}>
          <span style={css('width:110px')}>{p.name}</span>
          <select value={p.rolle} onChange={(x) => set(p.id, x.target.value)} style={css(sel)}>
            {!d.rollen.includes(p.rolle) && <option value={p.rolle}>{anz(p.rolle)} (fehlt in LiteLLM)</option>}
            {d.rollen.map((n: string) => <option key={n} value={n}>{anz(n)}</option>)}
          </select>
        </label>
      ))}
      <div style={css('display:flex;align-items:center;gap:8px')}><span style={css('width:110px')}>Deep Architecture</span><span style={css('color:var(--mu)')}>Ablauf mit mehreren Agenten, Rollen in seinen Teilrezepten</span></div>
      {d.vergleich?.gemessen && <div style={css('font-size:11.5px;line-height:1.5;color:' + (d.vergleich.sieger === 'solo' ? 'var(--warn)' : 'var(--mu)') + '')}>
        Weg gemessen: {d.vergleich.text} Danach richtet sich der Vorschlag: solange ein einzelner Agent gleich gut und billiger ist, gilt Standard; die Aufteilung wird nur vorgeschlagen, wenn eine Messung ihr einen Vorsprung belegt.
      </div>}
      <div style={css('font-size:11.5px;color:var(--mu);line-height:1.5')}>
        Die Rolle steht im jeweiligen Teilrezept. Jede Rolle kann ein Abo mit Vorrang bekommen (Rollenreiter oder Modellauswahl); bei Limit oder fehlender Anmeldung läuft der Schritt mit den Zugängen der Rolle. Ein Abo an Quick Fix kostet Abo Guthaben, nicht nur Gratis Kontingent.{d.eingebaut ? ' Noch werden die eingebauten Rezepte benutzt; die erste Änderung legt sie in der Vorlage an.' : ''}
      </div>
    </div>
  );
}
