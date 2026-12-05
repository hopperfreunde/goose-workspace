// Hüter im Reiter Rezepte: was er gedreht hat, was gerade gemessen wird und was er dir vorschlägt.
// Reine Anzeige. Gedreht wird nur nach einem Lauf, und eine Änderung wird nach drei Läufen bewertet oder zurückgenommen.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Regler = { schluessel: string; name: string; min: number; max: number; jetzt: number; zweck: string; ruht?: boolean; wert: number; namen?: string[] };
type Zeile = { at: string; art: string; schluessel?: string; alt?: number; neu?: number; rezept?: string; grund?: string; quoteVorher?: number; quoteNachher?: number; versuche?: number };
type OffenRezept = { key: string; von: number; nach: number; rolle?: string };
type Stand = { zaehler: number; seitAenderung: number; letzterVorschlag: number; offen: { schluessel: string; alt: number; neu: number; at: string; quoteVorher: number; versucheVorher: number } | null; offenRezept?: OffenRezept | null };
type Neben = { jetzt: number; lage: { parallel: number; gruppen: number; pakete: number; quote: number; wandSJePaket: number }[]; satz?: string; empfehlung: { wert: number | null; grund: string } };
type Daten = { werte: Regler[]; stand: Stand; verlauf: Zeile[]; vorschlaege: string; lage: { versuche: number; quote: number; urteile: { id: string; status: string; urteil: string }[] }; parallel?: Neben };

const sub = 'font-size:11.5px;color:var(--mu);line-height:1.4;';
const zeileStil = 'display:flex;gap:8px;align-items:baseline;' + sub;
const ART: Record<string, { t: string; c: string }> = {
  vorschlag: { t: 'gedreht', c: 'var(--acc)' }, behalten: { t: 'behalten', c: 'var(--ok)' },
  zurueckgenommen: { t: 'zurückgenommen', c: 'var(--warn)' }, verworfen: { t: 'verworfen', c: 'var(--mu)' }, aenderung: { t: 'gestellt', c: 'var(--acc)' },
};
const wann = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
const name = (d: Daten, s?: string) => d.werte.find((w) => w.schluessel === s)?.name || s || '';

export function HueterKarte({ titel, onWerkstatt }: { titel?: string; onWerkstatt?: () => void }) {
  const [d, setD] = useState<Daten | null>(null);
  const [offen, setOffen] = useState(false);
  // Der Hüter arbeitet für alle Projekte an einem Rezeptsatz; sein Stand liegt einmal unter data/werkstatt/hueter.
  const url = '/api/werkstatt/hueter';
  useEffect(() => {
    let on = true;
    const load = () => api<Daten>(url).then((r) => { if (on) setD(r); }).catch(() => {});
    load(); const t = setInterval(load, 60000);
    return () => { on = false; clearInterval(t); };
  }, [url]);
  // Auch solange er noch nichts gedreht hat, steht der Hüter da: sonst wäre die Anzeige unsichtbar und es sähe aus,
  // als gäbe es ihn nicht. Seine Stellschrauben klappen auf Wunsch auf.
  if (!d) return null;
  const o = d.stand.offen; const rz = d.stand.offenRezept;
  const griffe = d.verlauf.filter((z) => z.art !== 'verworfen');
  const rezepte = griffe.filter((z) => z.rezept).length; const zahlen = griffe.length - rezepte;
  const satz = o
    ? name(d, o.schluessel) + ' steht auf ' + o.neu + ' statt ' + o.alt + ', wird nach drei weiteren Läufen gemessen'
    : rz ? 'hat die Anweisung von ' + rz.key.split('/').pop() + ' geändert (Fassung ' + rz.von + ' → ' + rz.nach + (rz.rolle ? ', ' + rz.rolle : '') + '), wird nach drei weiteren Läufen gemessen'
    : griffe.length ? 'hat bisher ' + [zahlen ? zahlen + (zahlen === 1 ? ' Stellschraube' : ' Stellschrauben') : '', rezepte ? rezepte + (rezepte === 1 ? ' Rezeptanweisung' : ' Rezeptanweisungen') : ''].filter(Boolean).join(' und ') + ' geändert'
      : 'hat noch nichts geändert und sammelt Messungen';
  const quote = d.lage.versuche ? Math.round(d.lage.quote * 100) + ' %' : 'noch keine Messung';
  return (
    <div style={css('border:1px solid var(--bd);border-radius:10px;padding:8px 12px;display:flex;flex-direction:column;gap:8px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:12.5px;font-weight:600')}>Hüter{titel ? ' · ' + titel : ''}</span>
        <span style={css(sub + 'flex:1 1 180px;min-width:0')}>{satz}</span>
        <span style={css(sub + 'white-space:nowrap')} title="Gemessene Umsetzerversuche und wie viele davon erfolgreich waren">Umsetzer {d.lage.versuche} Versuche · {quote}</span>
        <button onClick={() => setOffen(!offen)} style={css('height:24px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px')}>{offen ? 'zuklappen' : d.verlauf.length ? 'Verlauf' : 'Stellschrauben'}</button>
        {onWerkstatt && <button onClick={onWerkstatt} title="Die Rezepte, mit denen alle Projekte laufen, als lebende Dateien: Fassungen, Wirkung und Zurückspringen" style={css('height:24px;padding:0 10px;border:1px solid var(--acc);border-radius:7px;background:transparent;color:var(--acc);cursor:pointer;font-size:11.5px;white-space:nowrap')}>Werkstatt →</button>}
      </div>
      {offen && (
        <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:8px')}>
          <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px')}>
            {d.werte.map((w) => (
              <span key={w.schluessel} title={w.zweck + ' (Grenzen ' + w.min + ' bis ' + w.max + ')'} style={css(sub + 'display:flex;justify-content:space-between;gap:8px')}>
                <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{w.name}</span>
                <span style={css('color:var(--tx);white-space:nowrap;text-align:right')} title={'Wert ' + w.wert + ' von ' + w.min + ' bis ' + w.max}>{w.namen?.[w.wert] || w.wert}</span>
              </span>
            ))}
          </div>
          {d.verlauf.length > 0 && <div style={css('display:flex;flex-direction:column;gap:3px;margin-top:2px')}>
            {d.verlauf.map((z, i) => (
              <div key={i} style={css(zeileStil)}>
                <span style={css('color:' + (ART[z.art]?.c || 'var(--mu)') + ';flex:0 0 auto;min-width:86px')}>{ART[z.art]?.t || z.art}</span>
                <span style={css('flex:0 0 auto;color:var(--tx);font-variant-numeric:tabular-nums')}>{z.rezept ? 'Rezept ' + z.rezept.split('/').pop() + (z.alt != null ? ' ' + z.alt + ' → ' + z.neu : '') : z.schluessel ? name(d, z.schluessel) + (z.alt != null ? ' ' + z.alt + ' → ' + z.neu : '') : ''}</span>
                <span style={css('flex:1 1 80px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={z.grund}>{z.grund || ''}</span>
                <span style={css('flex:0 0 auto')}>{wann(z.at)}</span>
              </div>
            ))}
          </div>}
          {d.parallel && d.parallel.lage.length > 0 && <div style={css(sub + 'border-top:1px dashed var(--bd);padding-top:6px')} title={d.parallel.satz || 'Gemessen an echten Läufen: wie lange ein Paket bei welcher Zahl gleichzeitiger Umsetzer braucht'}>
            <b style={css('color:var(--tx);font-weight:600')}>Nebenläufigkeit</b> · eingestellt {d.parallel.jetzt} · {d.parallel.lage.map((x) => x.parallel + '× ' + x.wandSJePaket + ' s je Paket, ' + Math.round(x.quote * 100) + ' % erledigt (' + x.gruppen + ' Gruppen)').join(' · ')}
            {d.parallel.empfehlung.wert != null && d.parallel.empfehlung.wert !== d.parallel.jetzt && <span style={css('color:var(--acc)')}> → {d.parallel.empfehlung.wert}</span>}
          </div>}
          {d.vorschlaege && <div style={css(sub + 'border-top:1px dashed var(--bd);padding-top:6px;white-space:pre-wrap')} title="Vorschläge, die keine Stellschraube waren und dich brauchen">{d.vorschlaege.trim().slice(-600)}</div>}
          <div style={css(sub)}>Geändert wird nur nach einem Lauf, immer eine Schraube: eine Zahl der Architektur oder die Anweisung eines Rezepts, beides innerhalb fester Grenzen. Wird der Erfolg nicht besser, nimmt der Hüter die Änderung selbst zurück.</div>
        </div>
      )}
    </div>
  );
}
