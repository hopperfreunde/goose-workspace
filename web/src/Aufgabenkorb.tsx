// Aufgabenkorb: die Leiter des Prüfstands wächst aus echter Arbeit. Scheitert ein Vorhaben an einer Eskalation, liegt
// der Fall hier als Vorschlag. Ein Knopf macht daraus einen Entwurf; gespielt wird er erst, wenn ein Mensch Aufgabe,
// Hüllen und Prüfdatei geschrieben und «entwurf» in der Datei entfernt hat. So kommt Alltag auf die Leiter, ohne dass
// eine unfertige Aufgabe die ganze Messung verdirbt.
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Vorschlag = { at: string; projekt?: string; paket?: string; kategorie?: string; klasse?: string; begruendung?: string; vorschlagstext?: string };
type Entwurf = { slug: string; name: string; herkunft: string; grund?: string; datei: string };
type Aufgabe = { id: string; name: string; kurz: string; herkunft?: string; klasse?: string; quelle: string; beweis?: boolean; oben?: boolean; platzhalter?: boolean };
type Versuch = { at: string; klasse: string; id?: string; ok: boolean; grund?: string };
type Daten = { aufgaben: Aufgabe[]; entwuerfe: Entwurf[]; abgelehnt: { datei: string; grund: string }[]; vorschlaege: Vorschlag[]; ordner: string; offen?: { klasse: string; anzahl: number }[]; versuche?: Versuch[]; wartet?: { id: string; name: string; grund: string }[] };

const sub = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const btn = 'padding:4px 8px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;white-space:nowrap;';
const mono = "font-family:'JetBrains Mono',monospace;font-size:11px;";
const wann = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };

export function Aufgabenkorb({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<Daten | null>(null);
  const [arbeitet, setArbeitet] = useState(false);
  const basis = '/api/werkstatt/korb';
  const laden = useCallback(() => api<Daten>(basis).then(setD).catch((e) => notify(e.message)), [basis, notify]);
  useEffect(() => { laden(); }, [laden]);

  const tun = async (pfad: string, body: unknown) => {
    setArbeitet(true);
    try {
      const r = await api<any>(basis + pfad, { body });
      notify(r.text || 'Erledigt');
      if (r.korb) setD(r.korb); else await laden();
    } catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };

  if (!d) return <div style={css(sub)}>Aufgabenkorb wird geladen …</div>;
  const gewachsen = d.aufgaben.filter((a) => a.quelle === 'datei');

  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;border:1px solid var(--bd);border-radius:10px;padding:10px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:13px;font-weight:600')}>Aufgabenkorb</span>
        <span style={css(sub)}>{d.aufgaben.length} Stufen auf der Leiter · {gewachsen.length} davon aus dem Korb</span>
      </div>
      <div style={css(sub)}>
        Scheitert ein Vorhaben an einer Eskalation, wird der Fall hier vorgemerkt – aber nur, wenn er etwas über das Rezept sagt.
        Fehlendes Werkzeug und unklare Anforderungen kommen nicht auf die Leiter.
      </div>

      {(d.offen?.length || 0) > 0 && <div style={css('display:flex;flex-direction:column;gap:4px')}>
        <span style={css(sub + 'color:var(--tx)')}>Fehlschläge ohne Stufe – daraus kann eine Aufgabe gebaut werden</span>
        {(d.offen || []).map((o) => (
          <div key={o.klasse} style={css('display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;font-size:11.5px;padding:4px 0;border-top:1px solid var(--bd)')}>
            <span style={css('min-width:0')}><b>{o.klasse}</b> <span style={css(sub)}>· {o.anzahl} Vorfall/o</span></span>
            <button style={css(btn)} disabled={arbeitet} onClick={() => tun('/bauen', { klasse: o.klasse })}>Aufgabe bauen</button>
          </div>
        ))}
      </div>}

      <div style={css('display:flex;flex-direction:column;gap:4px')}>
        <span style={css(sub + 'color:var(--tx)')}>Vorgemerkte Fehlschläge</span>
        {d.vorschlaege.length === 0 && <span style={css(sub)}>Noch keine. Sobald ein Vorhaben eskaliert, erscheint der Fall hier.</span>}
        {d.vorschlaege.map((v) => (
          <div key={v.at} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:start;font-size:11.5px;padding:4px 0;border-top:1px solid var(--bd)')}>
            <span style={css(sub + 'white-space:nowrap')}>{wann(v.at)}</span>
            <span style={css('min-width:0')}>
              <b>{v.klasse || v.kategorie || 'Fall'}</b>
              {v.projekt ? ' · ' + v.projekt : ''}{v.paket ? ' · ' + v.paket : ''}
              <div style={css(sub)}>{v.begruendung || 'ohne Begründung'}{v.vorschlagstext ? ' → ' + v.vorschlagstext : ''}</div>
            </span>
            <button style={css(btn)} disabled={arbeitet} onClick={() => tun('/entwurf', { at: v.at })}>Entwurf anlegen</button>
          </div>
        ))}
      </div>

      {d.entwuerfe.length > 0 && <div style={css('display:flex;flex-direction:column;gap:4px')}>
        <span style={css(sub + 'color:var(--tx)')}>Entwürfe (werden noch nicht gespielt)</span>
        {d.entwuerfe.map((e) => (
          <div key={e.slug} style={css('display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start;font-size:11.5px;padding:4px 0;border-top:1px solid var(--bd)')}>
            <span style={css('min-width:0')}>
              <b>{e.slug}</b>{e.grund ? ' · ' + e.grund : ''}
              <div style={css(sub)}>{e.herkunft}</div>
              <div style={css(mono + 'color:var(--mu)')}>{e.datei}</div>
            </span>
            <button style={css(btn)} disabled={arbeitet} onClick={() => tun('/entwurf-entfernen', { slug: e.slug })}>Entfernen</button>
          </div>
        ))}
      </div>}

      <div style={css('display:flex;flex-direction:column;gap:2px')}>
        <span style={css(sub + 'color:var(--tx)')}>Stufen auf der Leiter</span>
        {d.aufgaben.map((a) => (
          <div key={a.id} style={css('display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;font-size:11.5px;padding:2px 0;border-top:1px solid var(--bd)')}>
            <b>{a.name}</b>
            <span style={css(sub)}>{a.klasse ? '· ' + a.klasse : ''} {a.quelle === 'fest' ? '· eingebaut' : '· gewachsen'}{a.oben ? ' · oberste Sprosse' : ''}{a.platzhalter ? ' (Platzhalter für den nächsten echten Fall)' : ''}</span>
            {a.beweis === false && <span style={css('font-size:11px;color:var(--warn,#b8860b)')}>· unbewiesen</span>}
            <span style={css(sub + 'min-width:0')}>{a.kurz}</span>
          </div>
        ))}
      </div>

      {(d.wartet?.length || 0) > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
        <span style={css(sub + 'color:var(--tx)')}>Wartet – die Leiter wird nicht länger</span>
        {(d.wartet || []).map((w) => (
          <div key={w.id} style={css(sub)}><b style={css('color:var(--tx)')}>{w.name}</b> · {w.grund}</div>
        ))}
      </div>}

      {(d.versuche?.length || 0) > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
        <span style={css(sub + 'color:var(--tx)')}>Letzte Bauversuche</span>
        {(d.versuche || []).map((v, i) => (
          <div key={i} style={css(sub)}>
            <span style={css(mono)}>{wann(v.at)}</span> · {v.klasse} · {v.ok ? 'Stufe gebaut' : (v.grund || 'gescheitert')}
          </div>
        ))}
      </div>}

      {d.abgelehnt.length > 0 && <div style={css(sub + 'color:var(--err)')}>
        Nicht übernommen: {d.abgelehnt.map((x) => x.datei + ' (' + x.grund + ')').join('; ')}
      </div>}

      <div style={css(sub)}>
        «Aufgabe bauen» lässt den Hüter aus einem echten Fehlschlag eine fertige Stufe schreiben. Eingetragen wird sie erst,
        wenn die Gegenprobe sie bestätigt: die Hüllen scheitern, die Musterlösung besteht, beides zweimal gleich. Ohne diesen
        Beweis gilt eine Stufe als unbewiesen. Von Hand lässt sich dasselbe in <span style={css(mono)}>{d.ordner}</span> schreiben;
        danach <span style={css(mono)}>"entwurf"</span> aus der Datei entfernen.
      </div>
    </div>
  );
}
