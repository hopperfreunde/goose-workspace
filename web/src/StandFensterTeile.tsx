// Bausteine des Stand-Fensters: die Kapitelspalte (schmal links, bei wenig Breite oben) und der
// Abschnitt «Verknüpftes Vorhaben» mit Tor, Parkplatz, Abnahme und Slices.
import React from 'react';
import { css } from './css';
import type { Kapitel } from './standModel';

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const fach = 'border:1px solid var(--bd);border-radius:10px;background:var(--pan);padding:10px 12px;';
const kopf = 'display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;font-weight:600;color:var(--tx);';
const zeileKlein = 'font-size:11px;color:var(--mu);';
const marke = (c: string) => 'font-size:10.5px;color:' + c + ';border:1px solid ' + c + '55;border-radius:999px;padding:1px 7px;';

export { klein, fach, kopf, zeileKlein };

export function KapitelNav({ liste, aktiv, onKlick, breite }: { liste: Kapitel[]; aktiv: string; onKlick: (id: string) => void; breite: number }) {
  const istSchmal = breite < 540;
  const container = istSchmal
    ? 'flex:0 0 auto;display:flex;gap:4px;overflow-x:auto;padding:8px 6px;border-bottom:1px solid var(--bd);scrollbar-width:thin;scrollbar-color:var(--bd) transparent;'
    : 'flex:0 0 168px;overflow:auto;border-right:1px solid var(--bd);padding:8px;display:flex;flex-direction:column;gap:3px;background:var(--pan);';
  const btn = (on: boolean) =>
    'border:0;background:none;text-align:left;padding:6px 8px;border-radius:0 7px 7px 0;font-size:12.5px;' +
    (on ? 'color:var(--tx);background:var(--pan2);border-left:2px solid var(--acc);' : 'color:var(--mu);border-left:2px solid transparent;');
  return (
    <nav style={css(container)} role="navigation" aria-label="Kapitel">
      <button onClick={() => onKlick('')} style={css(btn(aktiv === ''))} title="Anfang des Dokuments">Anfang</button>
      {liste.map((k) => (
        <button key={k.id} onClick={() => onKlick(k.id)} style={css(btn(aktiv === k.id))} title={k.titel}>
          <b>{k.titel}</b>
        </button>
      ))}
    </nav>
  );
}

type Vorhaben = {
  item: any; verbund: { id: string; titel: string } | null;
  teile: any[]; abnahme: { ok: number; von: number } | null;
};

export function VorhabenTeil({ v }: { v: Vorhaben }) {
  const it = v.item || {};
  const teile: any[] = v.teile || [];
  const parkplatz: any[] = it.parkplatz || [];
  const tor = it.tor || null;
  const log: any[] = it.torLog || [];
  const kriterien: any[] = it.kriterien || [];
  return (
    <div style={css('display:flex;flex-direction:column;gap:10px;margin-top:10px')}>
      <div style={css(zeileKlein)}>
        Verknüpft mit Vorhaben <strong style={css('color:var(--tx)')}>{it.id}</strong> «{it.titel}» · Zustand {it.status || '—'}
        {it.bereich ? ' · ' + it.bereich : ''}
      </div>
      {v.verbund && <div style={css(zeileKlein)}>Gehört zum Verbund «{v.verbund.titel}». Tor und Parkplatz werden dort geführt und erscheinen hier mit.</div>}

      <div style={css('border-top:1px solid var(--bd);padding-top:8px')}>
        <div style={css('font-size:11px;letter-spacing:.05em;color:var(--mu)')}>TOR</div>
        {tor
          ? <div style={css('margin-top:4px;font-size:12.5px;color:var(--tx)')}>Offen nach Slice <strong>{tor.nach}</strong>. Am Tor entscheidest du: weiter, anpassen oder verwerfen.</div>
          : <div style={css('margin-top:4px;' + klein)}>Kein Tor offen.</div>}
        {log.length > 0 && (
          <div style={css('margin-top:6px;display:flex;flex-direction:column;gap:2px')}>
            {log.slice(-4).map((l: any, i: number) => (
              <div key={i} style={css('font-size:11px;color:var(--mu);overflow-wrap:anywhere')}>· {String(l.at || '').slice(0, 10)} {l.art}{l.text ? ': ' + l.text : ''}</div>
            ))}
          </div>
        )}
      </div>

      <div style={css('border-top:1px solid var(--bd);padding-top:8px')}>
        <div style={css('font-size:11px;letter-spacing:.05em;color:var(--mu)')}>PARKPLATZ {parkplatz.length ? '· ' + parkplatz.length : ''}</div>
        {parkplatz.length
          ? <ul style={css('margin:4px 0 0;padding-left:18px;font-size:12.5px;color:var(--tx);display:flex;flex-direction:column;gap:3px')}>
              {parkplatz.map((k: any) => <li key={k.id} style={css('overflow-wrap:anywhere')}>{k.text}</li>)}
            </ul>
          : <div style={css('margin-top:4px;' + klein)}>Leer. Beim Testen aufgefallene Abweichungen landen hier.</div>}
      </div>

      <div style={css('border-top:1px solid var(--bd);padding-top:8px')}>
        <div style={css('font-size:11px;letter-spacing:.05em;color:var(--mu)')}>ABNAHME</div>
        <div style={css('margin-top:4px;font-size:12.5px;color:var(--tx)')}>
          {v.abnahme ? v.abnahme.ok + ' von ' + v.abnahme.von + ' Kriterien abgenommen' : 'Noch nicht abgenommen'}
          {kriterien.length ? ' · ' + kriterien.length + ' Kriterien in der Beschreibung' : ''}
        </div>
      </div>

      <div style={css('border-top:1px solid var(--bd);padding-top:8px')}>
        <div style={css('font-size:11px;letter-spacing:.05em;color:var(--mu)')}>SLICES {teile.length ? '· ' + teile.length : ''}</div>
        {teile.length
          ? <div style={css('margin-top:4px;display:flex;flex-direction:column;gap:3px')}>
              {teile.map((s: any) => {
                const fertig = s.status === 'fertig' || s.status === 'umgesetzt';
                const c = fertig ? 'var(--ok)' : s.status === 'verworfen' ? 'var(--mu)' : s.status === 'inArbeit' ? 'var(--warn)' : 'var(--acc)';
                return (
                  <div key={s.id} style={css('display:flex;align-items:baseline;gap:7px;font-size:12px;color:var(--tx)')}>
                    <span style={css(marke(c))}>{s.status}</span>
                    <span style={css('flex:1 1 0;min-width:0;overflow-wrap:anywhere')}>{s.titel}</span>
                    {s.tor && <span style={css('font-size:10.5px;color:var(--acc)')}>Tor</span>}
                  </div>
                );
              })}
            </div>
          : <div style={css('margin-top:4px;' + klein)}>Dieses Vorhaben ist kein Feature mit Slices.</div>}
      </div>
    </div>
  );
}

