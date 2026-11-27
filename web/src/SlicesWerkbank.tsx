// Slices Werkbank (Fahrplan S14): verwerfen mit Grund, offene Slices umsortieren, hinzufügen, teilen und einen alten
// Verbund nach Nutzerwert umschneiden. Die Regeln liegen im Server (server/werkbank.ts), hier nur Bedienung und Vorschau.
import React, { useState } from 'react';
import { api } from './api';
import { css } from './css';

type Vorschlag = { titel: string; happy?: string; kriterien?: string[] };
type Vor = { art: 'umschneiden' | 'hinzufuegen' | 'teilen'; slices: Vorschlag[]; hinweis?: string; sliceId?: string } | null;

const knopf = 'height:26px;padding:0 9px;border:1px solid var(--bd);border-radius:7px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:11.5px;';
const klein = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const feld = 'height:26px;padding:0 8px;border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);font-size:12px;';
const titelStil = 'font-size:10.5px;letter-spacing:.05em;color:var(--mu);';

export function Werkbank({ g, teile, base, notify, onDone }: { g: any; teile: any[]; base: string; notify: (m: string) => void; onDone: () => Promise<void> | void }) {
  const [offen, setOffen] = useState(false);
  const [busy, setBusy] = useState('');
  const [grund, setGrund] = useState<Record<string, string>>({});
  const [fragtGrund, setFragtGrund] = useState('');
  const [wunsch, setWunsch] = useState('');
  const [nach, setNach] = useState('');
  const [vor, setVor] = useState<Vor>(null);

  const offene = teile.filter((t) => t.status === 'offen');
  // Umsortieren und Zuschnitt ändern sind gesperrt, sobald ein Slice begonnen hat (Server prüft dasselbe).
  const gesperrt = teile.some((t) => t.status !== 'offen' && t.status !== 'verworfen');
  const gruppe = !!(g.gruppe || g.slices);

  const ruf = async (pfad: string, body: any) => {
    setBusy(pfad);
    try {
      const r: any = await api(pfad, { method: 'POST', body });
      await onDone();
      return r;
    } finally { setBusy(''); }
  };

  const verwerfen = async (t: any) => {
    const t0 = (grund[t.id] || '').trim();
    if (!t0) { notify('Bitte nenne einen Grund, damit der Schnitt nachvollziehbar bleibt'); return; }
    try {
      await ruf(base + '/items/' + t.id + '/slices-verwerfen', { grund: t0 });
      setFragtGrund(''); setGrund((x) => ({ ...x, [t.id]: '' }));
      notify('Slice ' + (t.teil ?? '') + ' verworfen');
    } catch (e: any) { notify(e.message); }
  };

  const schieben = async (i: number, d: -1 | 1) => {
    const ids = offene.map((t) => t.id);
    const j = i + d; if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { await ruf(base + '/items/' + g.id + '/slices-reihenfolge', { ids }); notify('Reihenfolge geändert'); }
    catch (e: any) { notify(e.message); }
  };

  const vorschlag = async (art: 'umschneiden' | 'hinzufuegen' | 'teilen', sliceId?: string) => {
    setVor(null);
    try {
      const body: any = art === 'hinzufuegen' ? { text: wunsch.trim(), nach: nach || undefined } : {};
      const r: any = await ruf(base + '/items/' + (sliceId || g.id) + '/slices/' + art, body);
      setVor({ art, slices: Array.isArray(r?.slices) ? r.slices : [], hinweis: r?.hinweis, sliceId });
    } catch (e: any) { notify(e.message); }
  };

  const uebernehmen = async () => {
    if (!vor || !vor.slices.length) return;
    try {
      const r: any = await ruf(base + '/items/' + (vor.sliceId || g.id) + '/slices/' + vor.art + '/uebernehmen', { slices: vor.slices });
      notify('Übernommen, ' + (r?.created || []).length + ' neue Slices');
      setVor(null); setWunsch(''); setNach('');
    } catch (e: any) { notify(e.message); }
  };

  return (
    <div style={css('border-top:1px solid var(--bd);padding-top:8px;display:flex;flex-direction:column;gap:8px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <button onClick={() => setOffen((o) => !o)} aria-expanded={offen} style={css(knopf)}>{offen ? 'Werkbank schließen' : 'Werkbank öffnen'}</button>
        <span style={css(klein)}>Verwerfen, umsortieren, hinzufügen, teilen und umschneiden. {gesperrt ? 'Seit dem Start des ersten Slice ist die Reihenfolge gesperrt.' : ''}</span>
      </div>

      {offen && (
        <div style={css('display:flex;flex-direction:column;gap:10px')}>
          {g.slices && offene.length > 0 && (
            <div style={css('display:flex;flex-direction:column;gap:5px')}>
              <div style={css(titelStil)}>OFFENE SLICES, REIHENFOLGE</div>
              {offene.map((t, i) => (
                <div key={t.id} style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap;border:1px solid var(--bd);border-radius:9px;padding:6px 8px')}>
                  <span style={css('font-size:11.5px;color:var(--mu);flex:0 0 auto')}>{t.teil ?? i + 1}.</span>
                  <span style={css('flex:1 1 140px;min-width:0;font-size:12.5px;overflow-wrap:anywhere')}>{t.titel}</span>
                  <button title="nach vorn" disabled={i === 0 || gesperrt || !!busy} onClick={() => schieben(i, -1)} style={css(knopf)}>↑</button>
                  <button title="nach hinten" disabled={i === offene.length - 1 || gesperrt || !!busy} onClick={() => schieben(i, 1)} style={css(knopf)}>↓</button>
                  {fragtGrund === t.id ? (
                    <>
                      <input autoFocus value={grund[t.id] || ''} onChange={(e) => setGrund((x) => ({ ...x, [t.id]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') verwerfen(t); if (e.key === 'Escape') setFragtGrund(''); }}
                        placeholder="Grund für das Verwerfen" style={css(feld + 'flex:1 1 180px;min-width:0')} />
                      <button disabled={!!busy} onClick={() => verwerfen(t)} style={css(knopf + 'border-color:var(--err,#c55)')}>Verwerfen</button>
                      <button onClick={() => setFragtGrund('')} style={css(knopf)}>Abbrechen</button>
                    </>
                  ) : (
                    <>
                      <button disabled={!!busy} onClick={() => { setFragtGrund(t.id); setVor(null); }} style={css(knopf)}>Verwerfen</button>
                      <button disabled={!!busy || gesperrt} onClick={() => vorschlag('teilen', t.id)} style={css(knopf)}>Teilen</button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {g.slices && (
            <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap')}>
              <div style={css(titelStil + 'flex:1 1 100%')}>SLICE HINZUFÜGEN</div>
              <input value={wunsch} onChange={(e) => setWunsch(e.target.value)} placeholder="Wunsch, was der neue Slice leisten soll (optional)" style={css(feld + 'flex:1 1 220px;min-width:0')} />
              <select value={nach} onChange={(e) => setNach(e.target.value)} style={css(feld)}>
                <option value="">ans Ende</option>
                {offene.map((t) => <option key={t.id} value={t.id}>{'hinter ' + (t.teil ?? '') + '. ' + t.titel}</option>)}
              </select>
              <button disabled={!!busy || gesperrt} onClick={() => vorschlag('hinzufuegen')} style={css(knopf)}>Vorschlag holen</button>
            </div>
          )}

          {gruppe && (
            <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap')}>
              <div style={css(titelStil + 'flex:1 1 100%')}>VERBUND NEU SCHNEIDEN</div>
              <span style={css(klein + 'flex:1 1 220px')}>Der Einschätzer schneidet den ganzen Verbund nach Nutzerwert neu. Die bisherigen Slices bleiben als verworfen nachlesbar.</span>
              <button disabled={!!busy || (g.slices && gesperrt)} onClick={() => vorschlag('umschneiden')} style={css(knopf)}>Umschneiden vorschlagen</button>
            </div>
          )}

          {vor && (
            <div style={css('border:1px solid var(--acc,#69c);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--pan)')}>
              <div style={css('font-size:11px;letter-spacing:.05em;color:var(--mu)')}>VORSCHLAG · {vor.art === 'umschneiden' ? 'neuer Zuschnitt' : vor.art === 'teilen' ? 'geteilter Slice' : 'neuer Slice'}</div>
              {vor.slices.map((v, i) => (
                <div key={i} style={css('border:1px solid var(--bd);border-radius:8px;padding:6px 8px;background:var(--bg)')}>
                  <div style={css('font-size:12.5px;font-weight:600;overflow-wrap:anywhere')}>{i + 1}. {v.titel}</div>
                  {v.happy && <div style={css(klein)}>{v.happy}</div>}
                  {!!(v.kriterien || []).length && <div style={css(klein + 'margin-top:2px')}>{(v.kriterien || []).map((k, n) => <div key={n}>· {k}</div>)}</div>}
                </div>
              ))}
              {vor.hinweis && <div style={css(klein)}>{vor.hinweis}</div>}
              <div style={css('display:flex;gap:6px;flex-wrap:wrap')}>
                <button disabled={!!busy || !vor.slices.length} onClick={uebernehmen} style={css(knopf + 'border-color:var(--acc,#69c);font-weight:600')}>Übernehmen</button>
                <button onClick={() => setVor(null)} style={css(knopf)}>Verwerfen</button>
                <span style={css(klein + 'flex:1 1 200px;align-self:center')}>Erst mit Übernehmen ändert sich die Vorhabenliste.</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

