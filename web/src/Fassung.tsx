// Versionierte Beschreibung (S13): je Vorhaben eine gültige Fassung, Änderungen erst als Vorschlag.
// Diese Zeile zeigt die Fassungsnummer, den offenen Vorschlag zum Übernehmen oder Verwerfen und den Verlauf.
import { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';
import { btn, btnOn, ghost, mono, small } from './vorhabenDaten';

type Stand = {
  fassung: number;
  vorschlag: { grund: string; von: string; at: string; text: string } | null;
  verlauf: { n: number; at: string }[];
};

const VON: Record<string, string> = { aenderung: 'Nachtrag', revision: 'Abnahme', tor: 'Tor', hand: 'von Hand' };
const datum = (at: string) => { const d = new Date(at); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE'); };

export function FassungWahl({ base, id, onNeu, gesperrt }: { base: string; id: string; onNeu?: () => void; gesperrt?: boolean }) {
  const [st, setSt] = useState<Stand | null>(null);
  const [vOffen, setVOffen] = useState(false);
  const [hOffen, setHOffen] = useState(false);
  const [altText, setAltText] = useState<{ n: number; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [fehler, setFehler] = useState('');

  useEffect(() => {
    let weg = false;
    setVOffen(false); setHOffen(false); setAltText(null);
    api<Stand>(base + '/items/' + id + '/fassung').then((r) => { if (!weg) setSt(r); }).catch(() => { if (!weg) setSt(null); });
    return () => { weg = true; };
  }, [base, id]);

  if (!st) return null;
  const n = st.fassung; const v = st.vorschlag;

  const tun = async (was: 'annehmen' | 'verwerfen') => {
    setBusy(was); setFehler('');
    try {
      await api(base + '/items/' + id + '/fassung', { method: was === 'annehmen' ? 'POST' : 'DELETE', body: {} });
      const r = await api<Stand>(base + '/items/' + id + '/fassung');
      setSt(r); setVOffen(false); setAltText(null); onNeu?.();
    } catch (e: any) { setFehler(e.message); } finally { setBusy(''); }
  };

  const zeigeAlt = (nr: number) => {
    if (altText?.n === nr) { setAltText(null); return; }
    api<{ n: number; text: string }>(base + '/items/' + id + '/fassung/' + nr)
      .then((r) => setAltText({ n: nr, text: r.text })).catch((e) => setFehler(e.message));
  };

  return (
    <div style={css('display:flex;flex-direction:column;gap:6px')}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;' + small)}>
        <span title="Gültige Beschreibung dieses Vorhabens" style={css(mono + 'font-weight:600')}>Fassung {n}</span>
        {v && (
          <button onClick={() => setVOffen(!vOffen)} aria-expanded={vOffen}
            title={'Vorschlag für Fassung ' + (n + 1) + ', entstanden aus: ' + VON[v.von] + (v.grund ? ' · ' + v.grund : '')}
            style={css('font-weight:700;color:var(--warn);border:1px solid var(--warn);border-radius:999px;padding:0 8px;background:transparent;cursor:pointer;font-size:11px')}>
            Vorschlag für Fassung {n + 1} {vOffen ? '▾' : '▸'}
          </button>
        )}
        {st.verlauf.length > 0 && (
          <button onClick={() => setHOffen(!hOffen)} aria-expanded={hOffen} style={css(ghost + 'padding:0 4px;font-size:11px')}>
            {st.verlauf.length === 1 ? 'eine frühere Fassung' : st.verlauf.length + ' frühere Fassungen'} {hOffen ? '▾' : '▸'}
          </button>
        )}
      </div>

      {fehler && <div style={css(small + 'color:var(--warn)')}>{fehler}</div>}

      {v && vOffen && (
        <div style={css('border:1px dashed var(--warn);border-radius:9px;padding:8px 10px;display:flex;flex-direction:column;gap:6px')}>
          <div style={css(small)}>{VON[v.von] || v.von} · {datum(v.at)}{v.grund ? ' · ' + v.grund : ''}</div>
          <div style={css('font-size:12px;line-height:1.55;max-height:280px;overflow:auto;overflow-wrap:anywhere')}><Markdown text={v.text} /></div>
          <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px')}>
            {!gesperrt && <button disabled={!!busy} onClick={() => tun('annehmen')} style={css(btnOn + 'padding:4px 10px;font-size:12px;')}>{busy === 'annehmen' ? 'Übernimmt …' : 'Übernehmen'}</button>}
            {!gesperrt && <button disabled={!!busy} onClick={() => tun('verwerfen')} style={css(btn + 'padding:4px 10px;font-size:12px;')}>{busy === 'verwerfen' ? 'Verwirft …' : 'Verwerfen'}</button>}
            <span style={css(small)}>Die gültige Fassung bleibt bis dahin stehen; die alte wandert beim Übernehmen in den Verlauf.</span>
          </div>
        </div>
      )}

      {hOffen && st.verlauf.length > 0 && (
        <div style={css('display:flex;flex-wrap:wrap;gap:4px')}>
          {st.verlauf.map((x) => (
            <button key={x.n} onClick={() => zeigeAlt(x.n)} style={css((altText?.n === x.n ? btnOn : btn) + 'padding:2px 8px;font-size:11px;')}>Fassung {x.n}{x.at ? ' · ' + datum(x.at) : ''}</button>
          ))}
        </div>
      )}

      {hOffen && altText && (
        <div style={css('border-left:2px solid var(--warn);padding-left:9px;font-size:12px;line-height:1.55;max-height:320px;overflow:auto;overflow-wrap:anywhere')}>
          <div style={css(small + 'font-weight:600')}>So lautete Fassung {altText.n}, nur zum Lesen</div>
          <Markdown text={altText.text} />
        </div>
      )}
    </div>
  );
}