// Bug Parkplatz eines Features mit Slices: Abweichungen aus dem Test sammeln und gesammelt an den Einschätzer geben.
// Konzept: plan/konzepte/vertical-slices.md, Abschnitt 5. Die Texte bleiben am Feature, bis sie übernommen oder gelöscht sind.
import { useState } from 'react';
import { api } from './api';
import { css } from './css';
import { chip } from './SlicesKarten';

const knopf = 'height:27px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:11.5px;';
const klein = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const eingabe = 'flex:1 1 0;min-width:0;box-sizing:border-box;padding:6px 9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12px;font-family:inherit;';

type Props = { g: any; base: string; notify: (m: string) => void; onDone: () => void; einzeln?: boolean };

export function Parkplatz({ g, base, notify, onDone, einzeln = false }: Props) {
  const l: any[] = Array.isArray(g.parkplatz) ? g.parkplatz : [];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [drafts, setDrafts] = useState<any[] | null>(null);
  const [hinweis, setHinweis] = useState('');
  const lauf = async (k: string, f: () => Promise<any>) => { if (busy) return; setBusy(k); try { await f(); } catch (e: any) { notify(e.message); } finally { setBusy(''); } };

  const hinzu = () => lauf('add', async () => {
    const t = text.trim(); if (!t) { notify('Bitte beschreibe kurz die Abweichung'); return; }
    await api(base + '/items/' + g.id + '/parkplatz', { method: 'POST', body: { text: t } });
    setText(''); onDone();
  });
  const weg = (id: string) => lauf('del' + id, async () => {
    await api(base + '/items/' + g.id + '/parkplatz', { method: 'DELETE', body: { id } }); onDone();
  });
  // Gesammelt an den Einschätzer: er schlägt daraus Slices vor, übernommen wird erst nach deinem Blick auf die Vorschläge.
  const einschaetzen = () => lauf('neu', async () => {
    const r: any = await api(base + '/items/' + g.id + '/parkplatz-text');
    const e: any = await api(base + '/evaluate', { method: 'POST', body: { text: r.text } });
    setDrafts(Array.isArray(e.drafts) ? e.drafts : []); setHinweis(String(e.hinweis || ''));
  });
  const uebernehmen = () => lauf('ok', async () => {
    const e: any = await api(base + '/accept', { method: 'POST', body: { entries: drafts || [] } });
    notify('Als Vorhaben übernommen: ' + (e.created || []).length + ' Einträge'); setDrafts(null); setHinweis(''); onDone();
  });

  return (
    <div role="group" aria-label="Parkplatz" style={css('border:1px dashed var(--bd);border-radius:11px;padding:9px 11px;display:flex;flex-direction:column;gap:7px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:11px;font-weight:600;color:var(--mu);letter-spacing:.03em')}>{einzeln ? 'PARKPLATZ' : 'BUG PARKPLATZ'}</span>
        <span style={css(chip(l.length ? 'var(--warn)' : 'var(--mu)'))}>{l.length}</span>
        <span style={css('flex:1 1 0')} />
        {l.length > 0 && <span style={css('font-size:11px;color:var(--mu)')}>{einzeln ? 'Was auffiel und nicht in dieses Vorhaben gehört' : 'Was beim Testen auffiel und nicht in diesen Slice gehört'}</span>}
      </div>
      {l.map((k) => (
        <div key={k.id} style={css('display:flex;align-items:flex-start;gap:8px')}>
          <span style={css('flex:1 1 0;min-width:0;font-size:12px;line-height:1.45;overflow-wrap:anywhere')}>{k.text}</span>
          <button onClick={() => weg(k.id)} disabled={!!busy} aria-label={'Eintrag löschen: ' + k.text} title="Löschen" style={css(knopf + 'flex:0 0 auto;padding:0 7px;color:var(--mu)')}>×</button>
        </div>
      ))}
      <div style={css('display:flex;gap:6px;align-items:center')}>
        <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') hinzu(); }}
          placeholder="Abweichung notieren, Enter zum Parken" aria-label="Abweichung notieren" style={css(eingabe)} />
        <button onClick={hinzu} disabled={!!busy || !text.trim()} style={css(knopf + (text.trim() ? '' : 'opacity:.45;cursor:default'))}>Parken</button>
      </div>
      {l.length > 0 && !drafts && (
        <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
          <button onClick={einschaetzen} disabled={!!busy} style={css(knopf + 'border-color:var(--acc);color:var(--acc)')}>{busy === 'neu' ? 'Der Einschätzer prüft …' : einzeln ? 'Als Nachbesserung einschätzen' : 'Als neue Slices einschätzen'}</button>
          <span style={css(klein)}>{einzeln ? 'Gibt die ' + l.length + ' Punkte an den Einschätzer. Er schlägt Nachbesserungen vor, nichts wird ohne dein Ja übernommen.' : 'Gibt die ' + l.length + ' Punkte gesammelt an den Einschätzer. Er schlägt neue Slices vor, nichts wird ohne dein Ja übernommen.'}</span>
        </div>
      )}
      {drafts && (
        <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:7px')}>
          <div style={css('font-size:11.5px;color:var(--tx);font-weight:600')}>{drafts.length} Vorschläge{hinweis ? ': ' + hinweis : ''}</div>
          {drafts.map((d, i) => (
            <div key={i} style={css('display:flex;flex-direction:column;gap:2px;border:1px solid var(--bd);border-radius:9px;padding:6px 9px;background:var(--pan)')}>
              <div style={css('display:flex;align-items:center;gap:6px;flex-wrap:wrap')}>
                <span style={css('font-size:12px;font-weight:600;overflow-wrap:anywhere')}>{d.titel}</span>
                {d.gruppe && <span style={css(chip('var(--acc)'))}>{d.gruppe} · Teil {d.teil ?? '?'}</span>}
                {d.slice?.happy && <span style={css(klein)}>{d.slice.happy}</span>}
              </div>
            </div>
          ))}
          <div style={css('display:flex;gap:7px;flex-wrap:wrap')}>
            <button onClick={uebernehmen} disabled={!!busy || !drafts.length} style={css(knopf + 'border-color:var(--ok);color:var(--ok)')}>{busy === 'ok' ? 'Wird übernommen …' : 'Vorschläge übernehmen'}</button>
            <button onClick={() => { setDrafts(null); setHinweis(''); }} disabled={!!busy} style={css(knopf + 'color:var(--mu)')}>Verwerfen</button>
          </div>
        </div>
      )}
    </div>
  );
}