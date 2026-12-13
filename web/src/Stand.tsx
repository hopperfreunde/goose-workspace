// Reiter Stand im Agenten Dashboard: Zielzeile, dann nur «Wartet auf dich», «Läuft» und «Als Nächstes».
// Alles andere ist eingeklappt. Ein Klick öffnet rechts das Fenster mit Plan und Ankern (StandFenster).
// In diesem Schritt ist alles nur lesend; geschrieben wird im Register nichts.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';
import { setzeProjekt } from './verweise';
import { StandFenster } from './StandFenster';
import { GEWICHT, offenText, unterzeile, zustandVon, type StandEintrag } from './standModel';

type Props = { projectId: string | null; projects?: { id: string; name: string }[]; onPick?: (id: string) => void; notify: (m: string) => void };
type Ansicht = { ziel: { vorhanden: boolean; text: string }; frisch: number; g: Record<string, StandEintrag[]>; zaehl: Record<string, number>; fehler: string | null };

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const knopf = 'height:28px;padding:0 11px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:12px;';
const kopfZeile = 'font-size:10.5px;letter-spacing:.05em;color:var(--mu);';
const zeile = 'width:100%;box-sizing:border-box;text-align:left;display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid var(--bd);border-radius:11px;background:var(--pan);color:var(--tx);cursor:pointer;font-family:inherit;font-size:13px;';

// Die beiden Reiter des Dashboards. Stand steht an der Stelle von Slices.
export function DashReiter({ aktiv, pick }: { aktiv: string; pick: (k: string) => void }) {
  const t: [string, string][] = [['uebersicht', 'Übersicht'], ['stand', 'Stand']];
  return (
    <div role="tablist" aria-label="Ansicht des Dashboards" style={css('display:flex;gap:4px;border-bottom:1px solid var(--bd);padding-bottom:0')}>
      {t.map(([k, n]) => (
        <button key={k} role="tab" aria-selected={aktiv === k} onClick={() => pick(k)}
          style={css('border:0;background:transparent;cursor:pointer;padding:7px 12px;font-size:13px;color:' + (aktiv === k ? 'var(--tx)' : 'var(--mu)') + ';font-weight:' + (aktiv === k ? 600 : 400) + ';border-bottom:2px solid ' + (aktiv === k ? 'var(--acc)' : 'transparent') + ';margin-bottom:-1px')}>{n}</button>
      ))}
    </div>
  );
}

function Zeile({ e, aktiv, auf }: { e: StandEintrag; aktiv: boolean; auf: () => void }) {
  const z = zustandVon(e);
  return (
    <button onClick={auf} aria-pressed={aktiv} style={css(zeile + 'border-color:' + (aktiv ? 'var(--acc)' : 'var(--bd)') + ';' + (aktiv ? 'background:color-mix(in srgb,var(--acc) 9%,var(--pan));' : ''))}>
      <span style={css('flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:' + z.c)} />
      <span style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px')}>
        <span style={css('font-weight:600;overflow-wrap:anywhere')}>{e.titel}</span>
        <span style={css('font-size:11px;color:var(--mu);overflow-wrap:anywhere')}>{unterzeile(e)}{offenText(e) ? ' · ' + offenText(e) : ''}</span>
      </span>
      <span style={css('flex:0 0 auto;font-size:10.5px;color:var(--mu)')}>{GEWICHT[e.gewicht] || ''}</span>
      <span style={css('flex:0 0 auto;font-size:10.5px;color:' + z.c + ';border:1px solid ' + z.c + '55;border-radius:999px;padding:1px 7px')}>{z.t}</span>
    </button>
  );
}

function Gruppe({ titel, liste, hinweis, gewaehlt, auf }: { titel: string; liste: StandEintrag[]; hinweis: string; gewaehlt: string | null; auf: (id: string) => void }) {
  return (
    <div style={css('display:flex;flex-direction:column;gap:6px')}>
      <div style={css(kopfZeile)}>{titel} <span style={css('color:var(--mu)')}>{liste.length ? '· ' + liste.length : ''}</span></div>
      {liste.length === 0 && <div style={css(klein)}>{hinweis}</div>}
      {liste.map((e) => <Zeile key={e.id} e={e} aktiv={gewaehlt === e.id} auf={() => auf(e.id)} />)}
    </div>
  );
}

export function Stand({ projectId, projects, onPick, notify }: Props) {
  const [v, setV] = useState<Ansicht | null>(null);
  const [err, setErr] = useState('');
  const [offen, setOffen] = useState<string | null>(null);
  const [breite, setBreite] = useState(440);
  const base = '/api/projects/' + projectId + '/register';

  const laden = useCallback(async () => {
    if (!projectId) return;
    try { setV(await api<Ansicht>(base)); setErr(''); } catch (e: any) { setErr(e.message); }
  }, [base, projectId]);
  useEffect(() => { setV(null); setOffen(null); laden(); const t = setInterval(laden, 30000); return () => clearInterval(t); }, [laden]);
  useEffect(() => { setzeProjekt(projectId); }, [projectId]);

  const ziehen = (ev: React.PointerEvent) => {
    ev.preventDefault(); const startX = ev.clientX; const start = breite;
    const bewegen = (x: PointerEvent) => setBreite(Math.min(760, Math.max(300, Math.round(start - (x.clientX - startX)))));
    const los = () => { window.removeEventListener('pointermove', bewegen); window.removeEventListener('pointerup', los); document.body.style.cursor = ''; };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', bewegen); window.addEventListener('pointerup', los);
  };

  if (!projectId) {
    const liste = projects || [];
    return (
      <div style={css('display:flex;flex-direction:column;gap:12px;max-width:560px')}>
        <div style={css(klein)}>Der Stand gehört immer zu einem Projekt. Wähle eines, um seinen Stand zu sehen. Lose Chats haben keinen Stand.</div>
        {liste.length === 0
          ? <div style={css(klein)}>Es gibt noch kein Projekt. Lege links unter „Neues Projekt“ eines an.</div>
          : <div style={css('display:flex;flex-direction:column;gap:6px')}>
              <div style={css(kopfZeile)}>PROJEKTE</div>
              {liste.map((p) => (
                <button key={p.id} onClick={() => onPick && onPick(p.id)}
                  style={css('text-align:left;padding:10px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:13px')}>{p.name}</button>
              ))}
            </div>}
      </div>
    );
  }
  if (err) return <div style={css(klein)}>Der Stand ist nicht lesbar: {err}</div>;
  if (!v) return <div style={css(klein)}>Wird geladen …</div>;

  const g = v.g || ({} as any); const z = v.zaehl || ({} as any);
  return (
    <div style={css('display:flex;gap:12px;align-items:flex-start;width:100%;min-width:0')}>
      <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:12px')}>
        <details style={css('border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:10px 12px')}>
          <summary style={css('cursor:pointer;font-size:12px;font-weight:600;color:var(--tx)')}>
            Projektziel {v.ziel.vorhanden ? '' : '· noch nicht festgehalten'}<span style={css('font-weight:400;color:var(--mu)')}> — aufklappen</span>
          </summary>
          <div style={css('margin-top:8px;font-size:12.5px;line-height:1.55;overflow-wrap:anywhere')}>
            {v.ziel.vorhanden
              ? <Markdown text={v.ziel.text} />
              : <span style={css(klein)}>Das Projekt hat noch keine Datei <code>plan/ziel.md</code>. Ändern darf sie nur Chris.</span>}
          </div>
        </details>

        {v.fehler && <div style={css('border:1px solid var(--err);border-radius:10px;padding:8px 10px;font-size:12px;color:var(--err)')}>In der Registerdatei stimmt etwas nicht: {v.fehler}</div>}
        {v.frisch > 0 && <div style={css('border:1px solid var(--bd);border-radius:10px;padding:8px 10px;font-size:12px;color:var(--mu)')}>Erstbefüllung: {v.frisch} Einträge aus der Vorhabenliste übernommen und in <code>plan/register.json</code> abgelegt.</div>}

        <Gruppe titel="WARTET AUF DICH" liste={g.wartet || []} hinweis="Nichts wartet auf deine Abnahme." gewaehlt={offen} auf={setOffen} />
        <Gruppe titel="LÄUFT" liste={g.laeuft || []} hinweis="Gerade läuft nichts." gewaehlt={offen} auf={setOffen} />
        <Gruppe titel="ALS NÄCHSTES" liste={g.naechstes || []} hinweis="Die Vorhabenliste ist leer. Beschreibe im Reiter Vorhaben, was du haben möchtest." gewaehlt={offen} auf={setOffen} />

        <details style={css('font-size:12px;color:var(--mu)')}>
          <summary style={css('cursor:pointer')}>Alles andere ({(z.eingeklappt || 0)}) — Ideen, Abgenommenes, Zurückgestelltes</summary>
          <div style={css('display:flex;flex-direction:column;gap:6px;margin-top:8px')}>
            {(g.eingeklappt || []).map((e) => <Zeile key={e.id} e={e} aktiv={offen === e.id} auf={() => setOffen(e.id)} />)}
            {(z.eingeklappt || 0) === 0 && <div style={css(klein)}>Nichts eingeklappt.</div>}
          </div>
        </details>

        <div style={css('display:flex;align-items:center;gap:10px;flex-wrap:wrap')}>
          <div style={css(klein + 'flex:1 1 240px')}>{z.eintraege || 0} Einträge im Register. Gezählt wird nur, was in der Vorhabenliste steht; das Register verweist darauf.</div>
          <button onClick={laden} style={css(knopf)}>Aktualisieren</button>
        </div>
      </div>

      {offen && (
        <div role="separator" aria-orientation="vertical" aria-label="Breite des Fensters ziehen" title="Ziehen, um die Breite zu ändern"
          onPointerDown={ziehen}
          style={css('flex:0 0 9px;align-self:stretch;cursor:col-resize;border-radius:4px;background:linear-gradient(90deg,transparent 3px,var(--bd) 3px,var(--bd) 6px,transparent 6px)')} />
      )}
      {offen && <StandFenster projectId={projectId} eintragId={offen} breite={breite} onClose={() => setOffen(null)} />}
    </div>
  );
}
