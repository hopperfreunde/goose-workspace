// Reiter Slices im Agenten Dashboard: links die Karten (Happy Path oben, Tor zwischen den Slices), rechts der Peek Drawer.
// Konzept: plan/konzepte/vertical-slices.md, Abschnitt 5. Reine Anzeige und Bedienung; die Regeln liegen im Server.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { FeatureKopf, SliceKarte, TorZeile } from './SlicesKarten';
import { Parkplatz } from './SlicesParkplatz';
import { SliceDrawer } from './SlicesDrawer';
import { Werkbank } from './SlicesWerkbank';
import { lesen as uiLesen, merken as uiMerken } from './uiState';
import { setzeProjekt } from './verweise';

type Props = { projectId: string | null; projects?: { id: string; name: string }[]; onPick?: (id: string) => void; notify: (m: string) => void };

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const knopf = 'height:28px;padding:0 11px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:12px;';
const rahmen = 'border:1px solid var(--bd);border-radius:14px;background:var(--bg);padding:10px;display:flex;flex-direction:column;gap:8px;';
const kopfZeile = 'font-size:10.5px;letter-spacing:.05em;color:var(--mu);';

// Die beiden Reiter des Dashboards. Der Reiter Slices steht nur da, wenn kein einzelner Chat gewählt ist.
export function DashReiter({ aktiv, pick }: { aktiv: string; pick: (k: string) => void }) {
  const t: [string, string][] = [['uebersicht', 'Übersicht'], ['slices', 'Slices']];
  return (
    <div role="tablist" aria-label="Ansicht des Dashboards" style={css('display:flex;gap:4px;border-bottom:1px solid var(--bd);padding-bottom:0')}>
      {t.map(([k, n]) => (
        <button key={k} role="tab" aria-selected={aktiv === k} onClick={() => pick(k)}
          style={css('border:0;background:transparent;cursor:pointer;padding:7px 12px;font-size:13px;color:' + (aktiv === k ? 'var(--tx)' : 'var(--mu)') + ';font-weight:' + (aktiv === k ? 600 : 400) + ';border-bottom:2px solid ' + (aktiv === k ? 'var(--acc)' : 'transparent') + ';margin-bottom:-1px')}>{n}</button>
      ))}
    </div>
  );
}

export function Slices({ projectId, projects, onPick, notify }: Props) {
  const base = '/api/projects/' + projectId + '/plan';
  const [view, setView] = useState<any>(null);
  const [err, setErr] = useState('');
  const [peek, setPeek] = useState<string | null>(null);
  const [zu, setZu] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState('');
  // Breite der Seitenleiste, gemerkt in gw.ui. Gezogen wird am Griff zwischen Liste und Leiste.
  const [breite, setBreite] = useState<number>(() => { const u = uiLesen(); return typeof u.sliceW === 'number' ? u.sliceW : 420; });
  const ziehen = (e: React.PointerEvent) => {
    e.preventDefault(); const startX = e.clientX; const start = breite;
    const bewegen = (ev: PointerEvent) => { const w = Math.min(720, Math.max(260, Math.round(start - (ev.clientX - startX)))); setBreite(w); uiMerken({ sliceW: w }); };
    const los = () => { window.removeEventListener('pointermove', bewegen); window.removeEventListener('pointerup', los); document.body.style.cursor = ''; };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', bewegen); window.addEventListener('pointerup', los);
  };

  const laden = useCallback(async () => {
    if (!projectId) return;
    try { const v = await api(base); setView(v); setErr(''); } catch (e: any) { setErr(e.message); }
  }, [base, projectId]);
  useEffect(() => { setView(null); laden(); const t = setInterval(laden, 20000); return () => clearInterval(t); }, [laden]);
  useEffect(() => { setzeProjekt(projectId); }, [projectId]);

  const torEntscheiden = async (g: any, art: 'weiter' | 'anpassen' | 'verwerfen', text?: string) => {
    if (busy) return; setBusy(g.id);
    try {
      const r: any = await api(base + '/items/' + g.id + '/tor', { method: 'POST', body: { art, text } });
      notify(art === 'weiter' ? 'Tor geöffnet, der nächste Slice darf starten'
        : art === 'anpassen' ? 'Deine Anpassung steht jetzt beim nächsten Slice'
          : 'Rest verworfen, ' + (r.betroffen || []).length + ' Slices sind raus');
      await laden();
    } catch (e: any) { notify(e.message); } finally { setBusy(''); }
  };

  if (!projectId) {
    const liste = projects || [];
    return (
      <div style={css('display:flex;flex-direction:column;gap:12px;max-width:560px')}>
        <div style={css(klein)}>Slices gehören immer zu einem Projekt. Wähle eines, um seine Features mit Slices zu sehen. Lose Chats haben keine Slices.</div>
        {liste.length === 0
          ? <div style={css(klein)}>Es gibt noch kein Projekt. Lege links unter „Neues Projekt“ eines an.</div>
          : (
            <div style={css('display:flex;flex-direction:column;gap:6px')}>
              <div style={css(kopfZeile)}>PROJEKTE</div>
              {liste.map((p) => (
                <button key={p.id} onClick={() => onPick && onPick(p.id)}
                  style={css('text-align:left;padding:10px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:13px')}>{p.name}</button>
              ))}
            </div>
          )}
      </div>
    );
  }
  if (err) return <div style={css(klein)}>Die Vorhabenliste ist nicht lesbar: {err}</div>;
  if (!view) return <div style={css(klein)}>Wird geladen …</div>;

  const items: any[] = Array.isArray(view.items) ? view.items : [];
  const gruppen: any[] = Array.isArray(view.groups) ? view.groups : [];
  const slicen: any = view.slicen || {};
  const abn: Record<string, { ok: number; von: number }> = view.abnahme || {};
  const kinderVon = (g: any) => items.filter((i) => i.eltern === g.id).sort((a, b) => (a.teil || 0) - (b.teil || 0));
  const einzelne = items.filter((i) => !i.eltern);
  const offen = (g: any) => zu[g.id] !== false; // Features sind zu Beginn aufgeklappt
  const gewaehlt = peek ? items.find((i) => i.id === peek) : null;

  const sliceListe = (g: any) => {
    const alle = kinderVon(g);
    // Verworfene Slices sind ausgeblendet, sie bleiben aber nachlesbar (S14).
    const teile = alle.filter((t) => t.status !== 'verworfen');
    const weg = alle.filter((t) => t.status === 'verworfen');
    const torNach = g.tor?.nach;
    return (
      <>
        {teile.map((t, i) => (
          <React.Fragment key={t.id}>
            <SliceKarte it={t} ab={slicen[t.id]} stand={abn[t.id]} aktiv={peek === t.id} onPeek={() => setPeek(t.id)} />
            {torNach === t.id && (
              <TorZeile nach={t.teil ?? i + 1} seitAm={g.tor?.seit} stand={abn[t.id]} busy={busy === g.id} onPeek={() => setPeek(t.id)} onEntscheiden={(art, text) => torEntscheiden(g, art, text)} />
            )}
          </React.Fragment>
        ))}
        {weg.length > 0 && (
          <details style={css('font-size:11.5px;color:var(--mu)')}>
            <summary style={css('cursor:pointer')}>Verworfene Slices ({weg.length})</summary>
            <div style={css('display:flex;flex-direction:column;gap:8px;margin-top:8px')}>
              {weg.map((t) => <SliceKarte key={t.id} it={t} ab={slicen[t.id]} stand={abn[t.id]} aktiv={peek === t.id} onPeek={() => setPeek(t.id)} />)}
            </div>
          </details>
        )}
      </>
    );
  };

  return (
    <div style={css('display:flex;gap:16px;align-items:flex-start;width:100%;min-width:0')}>
      <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:10px')}>
        <div style={css('display:flex;align-items:center;gap:10px;flex-wrap:wrap')}>
          <div style={css(klein + 'flex:1 1 240px')}>Jeder Slice ist ein dünner Durchstich von der Oberfläche bis zu den Daten. Slice 1 ist der Happy Path. Nach jedem umgesetzten Slice hält das Feature am Tor an, bis du entscheidest.</div>
          <button onClick={laden} style={css(knopf)}>Aktualisieren</button>
        </div>

        {gruppen.map((g) => (
          <div key={g.id} style={css(rahmen)}>
            <FeatureKopf g={g} offen={offen(g)} onToggle={() => setZu((z) => ({ ...z, [g.id]: !offen(g) }))} />
            {offen(g) && (
              <>
                {!g.slices && <div style={css(klein)}>Älterer Verbund ohne Slice Angaben. Karten ohne Hill Chart und ohne Tor.</div>}
                {sliceListe(g)}
                {kinderVon(g).length === 0 && <div style={css(klein)}>Dieses Feature hat noch keine Slices.</div>}
                {g.slices && <Parkplatz g={g} base={base} notify={notify} onDone={laden} />}
                <Werkbank g={g} teile={kinderVon(g)} base={base} notify={notify} onDone={laden} />
                {g.torLog && g.torLog.length > 0 && (
                  <details style={css('font-size:11.5px;color:var(--mu)')}>
                    <summary style={css('cursor:pointer')}>Entscheidungen am Tor ({g.torLog.length})</summary>
                    <div style={css('display:flex;flex-direction:column;gap:3px;margin-top:6px')}>
                      {[...g.torLog].reverse().map((t: any, i: number) => (
                        <div key={i} style={css('overflow-wrap:anywhere')}>{new Date(t.at).toLocaleString('de-DE')} · <b>{t.art}</b>{t.text ? ' · ' + t.text : ''}</div>
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
        ))}

        <div style={css(kopfZeile + 'margin-top:4px')}>EINZELNE VORHABEN</div>
        {einzelne.map((i) => <SliceKarte key={i.id} it={i} ab={slicen[i.id]} stand={abn[i.id]} aktiv={peek === i.id} onPeek={() => setPeek(i.id)} />)}
        {einzelne.length === 0 && <div style={css(klein)}>Keine einzelnen Vorhaben.</div>}
        {gruppen.length === 0 && einzelne.length === 0 && <div style={css(klein)}>Die Vorhabenliste ist leer. Beschreibe im Reiter Vorhaben, was du haben möchtest.</div>}
      </div>

      {gewaehlt && (
        <div role="separator" aria-orientation="vertical" aria-label="Breite der Seitenleiste ziehen" title="Ziehen, um die Breite zu ändern"
          onPointerDown={ziehen}
          style={css('flex:0 0 9px;align-self:stretch;cursor:col-resize;border-radius:4px;background:linear-gradient(90deg,transparent 3px,var(--bd) 3px,var(--bd) 6px,transparent 6px)')} />
      )}
      {gewaehlt && <SliceDrawer base={base} it={gewaehlt} breite={breite} notify={notify} onClose={() => setPeek(null)} onDone={laden} />}
    </div>
  );
}