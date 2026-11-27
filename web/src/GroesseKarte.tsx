// Größenwächter in der Projektkarte: Hinweis, wenn Code-Dateien zu lang werden, und Balkengrafik mit «Kürzen vormerken».
// Gekürzt wird nie automatisch; der Knopf legt nur ein Vorhaben an, das danach den normalen Weg geht.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Datei = { datei: string; zeilen: number; grenze: number; altlast: boolean };
type Stand = { aus: boolean; hinweis: number; sperre: number; dateien: Datei[]; ueberHinweis: number; ueberSperre: number; altlasten: number; vorgemerkt: Record<string, string> };

const sub = 'font-size:11.5px;color:var(--mu);line-height:1.4;';
const knopf = 'height:24px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;white-space:nowrap;';

function Balken({ d, s, onKuerzen, busy }: { d: Datei; s: Stand; onKuerzen: (f: string) => void; busy: boolean }) {
  const max = Math.max(s.sperre * 1.5, ...s.dateien.map((x) => x.zeilen));
  const pct = (n: number) => Math.min(100, (n / max) * 100) + '%';
  const farbe = d.zeilen > s.sperre ? 'var(--err)' : 'var(--warn)';
  const vm = s.vorgemerkt[d.datei];
  const name = d.datei.split('/').pop() || d.datei;
  return (
    <div style={css('display:grid;grid-template-columns:minmax(90px,30%) 1fr auto;align-items:center;gap:8px')}>
      <span title={d.datei} style={css('font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{name}</span>
      <div title={d.zeilen + ' Zeilen' + (d.altlast ? ', große Altdatei: darf nicht wachsen' : '')} style={css('position:relative;height:12px;border-radius:4px;background:var(--bd);overflow:hidden')}>
        <div style={css('height:100%;width:' + pct(d.zeilen) + ';background:' + farbe)} />
        <div style={css('position:absolute;top:0;bottom:0;left:' + pct(s.hinweis) + ';width:1px;background:var(--tx);opacity:.35')} />
        <div style={css('position:absolute;top:0;bottom:0;left:' + pct(s.sperre) + ';width:2px;background:var(--err);opacity:.6')} />
      </div>
      <span style={css('display:flex;align-items:center;gap:6px')}>
        <span style={css(sub + 'font-variant-numeric:tabular-nums;color:var(--tx)')}>{d.zeilen}</span>
        {vm ? <span style={css(sub)} title="Kürzen-Vorhaben liegt in der Vorhabenliste">Nr. {vm.slice(2)} vorgemerkt</span>
          : <button disabled={busy} onClick={() => onKuerzen(d.datei)} style={css(knopf)} title="Legt ein Vorhaben an, das die Datei verhaltensgleich aufteilt. Es startet erst, wenn du es in der Liste freigibst.">Kürzen vormerken</button>}
      </span>
    </div>
  );
}

export function GroesseKarte({ projectId }: { projectId: string }) {
  const [s, setS] = useState<Stand | null>(null);
  const [offen, setOffen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meldung, setMeldung] = useState('');
  const url = '/api/projects/' + projectId + '/plan/groesse';
  useEffect(() => {
    let on = true;
    const load = () => api<Stand>(url).then((r) => { if (on) setS(r); }).catch(() => {});
    load(); const t = setInterval(load, 60000);
    return () => { on = false; clearInterval(t); };
  }, [url]);
  if (!s || s.aus || !s.ueberHinweis) return null;
  const kuerzen = async (datei: string) => {
    setBusy(true); setMeldung('');
    try { const r: any = await api(url + '/kuerzen', { body: { datei } }); setMeldung(r.neu ? 'Vorhaben Nr. ' + String(r.created).slice(2) + ' angelegt. Es steht in der Vorhabenliste und startet erst nach deiner Freigabe.' : 'Dafür gibt es schon Nr. ' + String(r.created).slice(2) + '.'); setS(await api<Stand>(url + '?frisch=1')); }
    catch (e: any) { setMeldung(String(e?.message || e)); }
    setBusy(false);
  };
  const rot = s.ueberSperre > 0;
  const text = rot
    ? s.ueberSperre + (s.ueberSperre === 1 ? ' Datei ist' : ' Dateien sind') + ' über ' + s.sperre + ' Zeilen lang' + (s.altlasten ? ' (dürfen nicht weiter wachsen)' : '')
    : s.ueberHinweis + (s.ueberHinweis === 1 ? ' Datei ist' : ' Dateien sind') + ' über ' + s.hinweis + ' Zeilen lang';
  return (
    <div style={css('border:1px solid ' + (rot ? 'color-mix(in srgb,var(--err) 45%,var(--bd))' : 'var(--bd)') + ';border-radius:10px;padding:8px 12px;display:flex;flex-direction:column;gap:8px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('width:8px;height:8px;border-radius:50%;background:' + (rot ? 'var(--err)' : 'var(--warn)'))} />
        <span style={css('font-size:12.5px;flex:1 1 180px')}>Dateigröße: {text}</span>
        <button onClick={() => setOffen(!offen)} style={css(knopf)}>{offen ? 'Ausblenden' : 'Ansehen'}</button>
      </div>
      {offen && <>
        <span style={css(sub)}>Lange Dateien kosten bei jeder Änderung viele Token. Ab {s.hinweis} Zeilen gibt es einen Hinweis, über {s.sperre} Zeilen lässt die Prüfung neue Dateien durchfallen. Große Altdateien dürfen nicht wachsen. Gekürzt wird nur, wenn du es hier vormerkst.</span>
        {s.dateien.map((d) => <Balken key={d.datei} d={d} s={s} onKuerzen={kuerzen} busy={busy} />)}
        {s.ueberHinweis > s.dateien.length && <span style={css(sub)}>und {s.ueberHinweis - s.dateien.length} weitere über {s.hinweis} Zeilen</span>}
        {meldung && <span style={css(sub + 'color:var(--tx)')}>{meldung}</span>}
      </>}
    </div>
  );
}
