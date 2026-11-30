// Prüfstand: derselbe Auftrag läuft durch die ganze Architektur, einmal mit dem jetzigen Rezept und einmal mit
// Vorschlägen des Hüters. Hier sieht man das Ergebnis, den Grund (Beleg) und ob der Prüfstand im Leerlauf messen darf.
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Ergebnis = { variante: string; slug: string; ok: boolean; punkte: number; dauer: number; versuche: number; pakete: number; fehler?: string; beleg?: string };
type Beleg = { at: string; variante: string; ok: boolean; beleg?: string; fehler?: string };
type Stand = { an: boolean; laeuft: boolean; seit?: string; schritt?: string; letzterLauf?: string; key?: string; ergebnisse: Ergebnis[]; gewaehlt?: string; hinweis?: string; belege: Beleg[] };
type Daten = { stand: Stand; belege: Beleg[]; leerlauf: { ruhe: boolean; stilleSek: number }; ziel: string; dateien: { key: string; name: string }[] };

const sub = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const btn = 'padding:5px 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;white-space:nowrap;';
const mono = "font-family:'JetBrains Mono',monospace;font-size:11.5px;";
const wann = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
const dauer = (ms: number) => ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min';

export function Pruefstand({ projectId, notify }: { projectId: string; notify: (t: string) => void }) {
  const [d, setD] = useState<Daten | null>(null);
  const [arbeitet, setArbeitet] = useState(false);
  const basis = '/api/projects/' + projectId + '/pruefstand';

  const laden = useCallback(() => api<Daten>(basis).then(setD).catch((e) => notify(e.message)), [basis, notify]);
  useEffect(() => { laden(); }, [laden]);
  useEffect(() => {
    if (!d?.stand.laeuft) return;
    const t = setInterval(laden, 5000); return () => clearInterval(t);
  }, [d?.stand.laeuft, laden]);

  const starten = async () => {
    setArbeitet(true);
    try { const r = await api<any>(basis + '/start', { body: {} }); notify(r.text); await laden(); }
    catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  const schalter = async (an: boolean) => {
    try { await api(basis + '/an', { body: { an } }); await laden(); } catch (e: any) { notify(e.message); }
  };

  if (!d) return <div style={css(sub)}>Prüfstand wird geladen …</div>;
  const s = d.stand;
  const ruhe = d.leerlauf.ruhe ? 'Gerade ist Ruhe seit ' + Math.round(d.leerlauf.stilleSek / 60) + ' Minuten' : 'Die Modelle sind gerade beschäftigt, der Prüfstand wartet';
  const bester = (r: Ergebnis) => r.ok ? 'bestanden' : 'nicht bestanden';

  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;border:1px solid var(--bd);border-radius:10px;padding:10px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:13px;font-weight:600')}>Prüfstand</span>
        <span style={css(sub)}>Feste Aufgabe · gemessen wird am Befehl, nicht an der Meinung</span>
        <span style={css('flex:1 1 60px')} />
        <button style={css(btn + 'border-color:var(--acc);color:var(--acc)')} disabled={arbeitet || s.laeuft} onClick={starten}>{s.laeuft ? 'läuft …' : 'Jetzt messen'}</button>
      </div>
      <div style={css(sub)}>
        {s.laeuft ? <><b>Läuft:</b> {s.schritt || 'Vorbereitung'} · Rezept <span style={css(mono)}>{s.key}</span></>
          : s.letzterLauf ? <>Letzter Lauf {wann(s.letzterLauf)}: <b>{s.gewaehlt || 'ohne Ergebnis'}</b></> : <>Noch kein Lauf. Gemessen wird mit <span style={css(mono)}>{d.ziel}</span>.</>}
        {' · '}{ruhe}
      </div>
      {s.hinweis && <div style={css(sub + 'color:var(--warn)')}>{s.hinweis}</div>}
      <label style={css('display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
        <input type="checkbox" checked={s.an} onChange={(e) => schalter(e.target.checked)} style={css('width:14px;height:14px;accent-color:var(--acc)')} />
        Im Leerlauf messen. Ohne Vorhaben und ohne Chat läuft die Aufgabe dann von selbst; niemandem wird das Modell weggenommen.
      </label>

      {s.ergebnisse.length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
        {s.ergebnisse.map((r) => (
          <div key={r.slug} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
            <span style={css('color:' + (r.ok ? 'var(--ok)' : 'var(--err)') + ';white-space:nowrap')}>{bester(r)}</span>
            <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={r.beleg || r.fehler}>{r.variante}</span>
            <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums')} title="Punkte: bestanden zählt, wenige Versuche und Tempo helfen">{r.punkte} P · {r.versuche} Versuche · {dauer(r.dauer)}</span>
            <span style={css('white-space:nowrap')}>{r.slug === 'ist' ? 'jetzt' : 'Vorschlag'}</span>
          </div>
        ))}
      </div>}

      {d.belege.filter((b) => !b.ok).length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Belegkasten: woran es zuletzt scheiterte</span>
        {d.belege.filter((b) => !b.ok).slice(0, 5).map((b, i) => (
          <div key={i} style={css(sub)}><span style={css(mono)}>{wann(b.at)}</span> · {b.variante}: {b.beleg || b.fehler || 'ohne Angabe'}</div>
        ))}
      </div>}
    </div>
  );
}
