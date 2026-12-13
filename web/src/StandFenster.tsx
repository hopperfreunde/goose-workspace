// Detail-Fenster eines Register-Eintrags: Plan mit Ankern (Herkunft jeder Textstelle), dazu Tor, Parkplatz,
// Abnahme und Slices des verknüpften Vorhabens — damit aus der Slices-Ansicht nichts verloren geht.
// In diesem Schritt ist alles nur lesend; geklickt wird nichts geschrieben.
import React, { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';
import { herkunftText, zustandVon, type Kapitel, type StandEintrag } from './standModel';

type Props = { projectId: string; eintragId: string; breite: number; onClose: () => void };
type Daten = {
  eintrag: StandEintrag;
  kapitel: Kapitel[];
  vorhaben: { item: any; verbund: { id: string; titel: string } | null; teile: any[]; abnahme: { ok: number; von: number } | null } | null;
};

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const fach = 'border:1px solid var(--bd);border-radius:10px;background:var(--pan);padding:10px 12px;';
const kopf = 'display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;font-weight:600;color:var(--tx);';
const zeileKlein = 'font-size:11px;color:var(--mu);';
const marke = (c: string) => 'font-size:10.5px;color:' + c + ';border:1px solid ' + c + '55;border-radius:999px;padding:1px 7px;';

function KapitelListe({ liste }: { liste: Kapitel[] }) {
  if (!liste.length) return <div style={css(klein)}>Keine Textstelle gefunden. Der Eintrag hat weder Quelle noch eigene Beschreibung.</div>;
  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;margin-top:10px')}>
      {liste.map((k) => (
        <div key={k.id} style={css('border-left:2px solid ' + (k.gefunden ? 'var(--bd)' : 'var(--err)') + ';padding-left:10px')}>
          <div style={css('display:flex;align-items:baseline;gap:8px;flex-wrap:wrap')}>
            <span style={css('font-size:12.5px;font-weight:600;color:var(--tx)')}>{k.titel}</span>
            {k.herkunft && <span style={css('font-size:10.5px;color:var(--mu)')} title={k.herkunft.datei + ' · ' + k.herkunft.ueberschrift + (k.herkunft.marke ? ' · ' + k.herkunft.marke : '')}>Anker: {herkunftText(k.herkunft)}{k.herkunft.marke ? ' · ' + k.herkunft.marke : ''}</span>}
          </div>
          <div style={css('margin-top:4px;font-size:12.5px;line-height:1.55;overflow-wrap:anywhere')}>
            {k.gefunden ? <Markdown text={k.text} /> : <span style={css('color:var(--err);font-size:12px')}>Die Stelle steht nicht mehr in {k.herkunft?.datei || 'der Datei'} unter «{k.herkunft?.ueberschrift || '?'}».</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function VorhabenTeil({ v }: { v: NonNullable<Daten['vorhaben']> }) {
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

export function StandFenster({ projectId, eintragId, breite, onClose }: Props) {
  const [v, setV] = useState<Daten | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let lebt = true; setV(null); setErr('');
    api<Daten>('/api/projects/' + projectId + '/register/' + encodeURIComponent(eintragId))
      .then((d) => { if (lebt) setV(d); })
      .catch((e) => { if (lebt) setErr(e.message || 'Unbekannter Fehler'); });
    return () => { lebt = false; };
  }, [projectId, eintragId]);

  const rahmen = 'flex:0 0 ' + breite + 'px;width:' + breite + 'px;min-width:300px;max-width:760px;border:1px solid var(--bd);border-radius:12px;background:var(--pan);display:flex;flex-direction:column;max-height:calc(100vh - 40px)';

  if (err) return <aside role="dialog" aria-label="Register-Eintrag" style={css(rahmen)}><div style={css('padding:14px;font-size:12px;color:var(--err)')}>Der Eintrag ist nicht lesbar: {err}</div></aside>;
  if (!v) return <aside role="dialog" aria-label="Register-Eintrag" style={css(rahmen)}><div style={css('padding:14px;' + klein)}>Wird geladen …</div></aside>;

  const e = v.eintrag; const z = zustandVon(e);
  return (
    <aside role="dialog" aria-label={'Register-Eintrag: ' + e.titel} style={css(rahmen)}>
      <div style={css('display:flex;align-items:flex-start;gap:9px;padding:11px 12px;border-bottom:1px solid var(--bd)')}>
        <span style={css('flex:0 0 auto;width:8px;height:8px;border-radius:50%;margin-top:5px;background:' + z.c)} />
        <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:3px')}>
          <span style={css('font-weight:600;font-size:13.5px;color:var(--tx);overflow-wrap:anywhere')}>{e.titel}</span>
          <span style={css(zeileKlein + 'overflow-wrap:anywhere')}>{z.t} · {e.thema} · Ausführer: {e.ausfuehrer ? (e.ausfuehrer.art === 'vorhaben' ? 'Vorhabenliste ' + e.ausfuehrer.id : e.ausfuehrer.art === 'chat' ? 'Chat' : 'Koordinator') : 'niemand'}</span>
        </div>
        <button onClick={onClose} aria-label="Fenster schließen" title="Schließen" style={css('flex:0 0 auto;width:26px;height:26px;border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);cursor:pointer;font-size:15px;line-height:1')}>×</button>
      </div>

      <div style={css('overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px')}>
        {e.text.trim() && <div style={css('font-size:12.5px;line-height:1.55;color:var(--tx);overflow-wrap:anywhere')}><Markdown text={e.text} /></div>}

        <details open style={css(fach)}>
          <summary style={css(kopf)}>Plan und Anker <span style={css('font-weight:400;' + zeileKlein)}>· {v.kapitel.length}</span></summary>
          <KapitelListe liste={v.kapitel} />
        </details>

        {v.vorhaben
          ? <details open style={css(fach)}>
              <summary style={css(kopf)}>Verknüpftes Vorhaben</summary>
              <VorhabenTeil v={v.vorhaben} />
            </details>
          : <div style={css(fach + klein)}>Dieser Eintrag ist mit keinem Vorhaben der Liste verknüpft. Tor, Parkplatz und Slices gehören zum Vorhaben; hier gibt es sie deshalb nicht.</div>}

        <div style={css(klein)}>Nur Ansicht. Geändert wird dieser Stand in diesem Schritt nirgends; Tor und Parkplatz bedienst du weiter im Reiter Vorhaben.</div>
      </div>
    </aside>
  );
}
