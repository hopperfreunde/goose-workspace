// Peek Drawer der Slice Ansicht: dieselbe Vorhabenkarte wie in der Vorhabenliste, dazu links oben
// die Slice Eigenschaften (Happy Path, Abnahmekriterien, No Gos) und das Revisions Gespräch.
// Grundsatz: Der Chat ist zum Diskutieren da, der Agent liest nur die Beschreibungsdatei, nie den Chat.
import { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { abschnitt, abgehakt, STATUS_KURZ } from './slicesModel';
import { Vorhabenkarte, type KarteModus } from './Vorhabenkarte';
import { btn, field } from './vorhabenDaten';

const mono = "font-family:'JetBrains Mono',monospace;";
const klein = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const kopfZeile = 'font-size:10.5px;font-weight:600;letter-spacing:.05em;color:var(--mu);margin-bottom:5px;';

type Props = { base: string; it: any; breite?: number; notify: (m: string) => void; onClose: () => void; onDone: () => void };

export function SliceDrawer({ base, it, breite = 420, notify, onClose, onDone }: Props) {
  const [doc, setDoc] = useState(''); const [hakt, setHakt] = useState('');
  // Revision aus der Abnahme: der Prüfer hat bestätigt, der Nutzer sieht ein Kriterium nicht erfüllt.
  const [rev, setRev] = useState(''); const [revBusy, setRevBusy] = useState(false);
  const st = STATUS_KURZ[it.status] || STATUS_KURZ.offen;
  // Umgesetzt oder fertig: die Prüfkarte zählt, vorher die Spezifikation. So wie in der Vorhabenliste.
  const modus: KarteModus = it.status === 'umgesetzt' || it.status === 'fertig' ? 'pruefung' : 'spezifikation';

  useEffect(() => { let weg = false; setDoc(''); api(base + '/items/' + it.id + '/doc').then((r: any) => { if (!weg) setDoc(String(r.text || '')); }).catch(() => { /* Beschreibung fehlt, dann steht dort ein Hinweis */ }); return () => { weg = true; }; }, [base, it.id, it.geaendert]);

  const happy = String(it.slice?.happy || '').trim() || abschnitt(doc, 'Ziel').split('\n').filter(Boolean)[0] || '';
  const noGos: string[] = Array.isArray(it.slice?.nogos) && it.slice.nogos.length ? it.slice.nogos : abschnitt(doc, 'Grenzen').split('\n').map((x) => x.replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const stand = abgehakt(doc, it.abnahme); const krit = stand.liste;

  // Haken setzen oder entfernen. Landet im eigenen Feld abnahme; das Urteil des Prüfers bleibt unberührt.
  const haken = async (kriterium: string, an: boolean, key: string) => {
    if (hakt) return; setHakt(key);
    try { await api(base + '/items/' + it.id + '/abnahme', { method: 'POST', body: { text: kriterium, an, k: key } }); onDone(); }
    catch (e: any) { notify(e.message); } finally { setHakt(''); }
  };

  // Gespräch am Slice: geht denselben Weg wie in der Vorhabenliste.
  const senden = async (t: string) => {
    await api(base + '/items/' + it.id + '/discuss', { method: 'POST', body: { text: t } });
    // In der Abnahme reiht das Gespraech allein nichts ein. Damit niemand das umsonst schreibt, steht der Text
    // danach schon im Revisionskasten und wird mit einem Klick zur Revision.
    if (it.status === 'umgesetzt') setRev((r) => (r.trim() ? r : t));
    onDone();
  };
  const revZu = (k: string) => setRev((r) => (r ? r + '\n' : '') + k + ' ist nicht erfüllt: ');
  // Einreihen ist eine Statusaenderung, keine Bitte an den Einschaetzer: deshalb die eigene Route, nicht der Chat.
  const revision = async () => {
    const t = rev.trim(); if (!t || revBusy) return; setRevBusy(true);
    try {
      await api(base + '/items/' + it.id + '/revision', { method: 'POST', body: { text: t, art: 'unzufrieden' } });
      notify('Nr. ' + it.id.replace(/^v-/, '') + ' ist als Revision wieder in der Vorhabenliste'); setRev(''); onDone();
    } catch (e: any) { notify(e.message); } finally { setRevBusy(false); }
  };

  const teile = (
    <>
      {happy && (
        <div style={css('border-left:3px solid var(--acc);background:color-mix(in srgb,var(--acc) 10%,transparent);border-radius:0 9px 9px 0;padding:8px 10px;display:flex;flex-direction:column;gap:3px')}>
          <span style={css('font-size:10.5px;letter-spacing:.05em;color:var(--acc);font-weight:700')}>HAPPY PATH</span>
          <span style={css('font-size:12.5px;line-height:1.45;overflow-wrap:anywhere')}>{happy}</span>
        </div>
      )}
      <div style={css('display:grid;grid-template-columns:1.15fr .85fr;gap:10px')}>
        <div>
          <div style={css(kopfZeile)}>ABNAHMEKRITERIEN {krit.length ? '· ' + stand.ok + ' von ' + krit.length + ' abgehakt' : ''}</div>
          {krit.length === 0 && <div style={css(klein)}>Keine Kriterien in der Beschreibung gefunden.</div>}
          <div style={css('display:flex;flex-direction:column;gap:4px')}>
            {krit.map((k, i) => {
              const marke = (k.text.match(/^\[([^\]]+)\]/) || [])[1] || '';
              const rest = marke ? k.text.replace(/^\[[^\]]+\]\s*/, '') : k.text;
              return (
                <button key={i} role="checkbox" aria-checked={k.drin} disabled={!!hakt} onClick={() => haken(k.text, !k.drin, k.key)}
                  title={k.drin ? 'Haken entfernen' : 'Als von dir geprüft abhaken'}
                  style={css('display:flex;gap:6px;align-items:flex-start;text-align:left;width:100%;box-sizing:border-box;border:1px solid ' + (k.drin ? 'color-mix(in srgb,var(--ok) 45%,transparent)' : 'transparent') + ';background:' + (k.drin ? 'color-mix(in srgb,var(--ok) 12%,transparent)' : 'transparent') + ';border-radius:7px;padding:3px 5px;cursor:pointer;font-family:inherit;color:var(--tx);font-size:12px;line-height:1.45;' + (hakt === k.key ? 'opacity:.6;' : ''))}>
                  <span aria-hidden="true" style={css('flex:0 0 auto;width:12px;height:12px;margin-top:2px;border-radius:3px;border:1px solid ' + (k.drin ? 'var(--ok)' : 'var(--mu)') + ';background:' + (k.drin ? 'var(--ok)' : 'transparent') + ';color:var(--bg);font-size:10px;line-height:11px;text-align:center;font-weight:700')}>{k.drin ? '✓' : ''}</span>
                  <span style={css('min-width:0;overflow-wrap:anywhere;' + (k.drin ? '' : 'color:var(--mu);'))}>
                    <span style={css('font-size:10px;color:var(--mu);margin-right:4px;' + mono)}>{k.id}</span>
                    {marke && <span style={css('font-size:9.5px;letter-spacing:.03em;color:var(--mu);border:1px solid var(--bd);border-radius:5px;padding:0 4px;margin-right:4px')}>{marke}</span>}
                    {rest}
                  </span>
                </button>
              );
            })}
          </div>
          {krit.length > 0 && <div style={css(klein + 'margin-top:5px;font-size:11px')}>Nur dein eigener Stand. Der Prüfer prüft unabhängig davon gegen den Diff.</div>}
        </div>
        <div>
          <div style={css(kopfZeile)}>NO GOS</div>
          {noGos.length === 0 && <div style={css(klein)}>Nichts eingetragen.</div>}
          <div style={css('display:flex;flex-direction:column;gap:5px')}>
            {noGos.map((n, i) => (
              <div key={i} style={css('font-size:11.5px;line-height:1.45;color:var(--mu);text-decoration:line-through;overflow-wrap:anywhere')}>{n}</div>
            ))}
          </div>
        </div>
      </div>
      {it.status === 'umgesetzt' && (
        <div style={css('border:1px solid var(--warn);border-radius:9px;padding:8px 9px;display:flex;flex-direction:column;gap:6px')}>
          <div style={css(kopfZeile + 'color:var(--warn)')}>NICHT ZUFRIEDEN? REVISION</div>
          <div style={css(klein)}>Der Prüfer hat bestätigt und du siehst es anders? Antippe das Kriterium, das nicht erfüllt ist, beschreibe kurz was fehlt und reihe es ein. Erst damit kommt das Vorhaben zurück in die Vorhabenliste.</div>
          {krit.length > 0 && (
            <div style={css('display:flex;flex-wrap:wrap;gap:4px')}>
              {krit.map((k) => (
                <button key={k.id} onClick={() => revZu(k.id)} title={'«' + k.id + ' ist nicht erfüllt» in den Text übernehmen'} style={css('border:1px solid var(--bd);background:transparent;color:var(--warn);border-radius:999px;padding:1px 8px;font-size:11px;cursor:pointer;font-family:inherit')}>{k.id} ✗</button>
              ))}
            </div>
          )}
          <textarea value={rev} onChange={(x) => setRev(x.target.value)} rows={3} maxLength={6000} aria-label="Was ist nicht erfüllt?" placeholder="K1 ist nicht erfüllt: …" style={css(field)} />
          <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
            <button onClick={revision} disabled={revBusy || !rev.trim()} style={css(btn + 'border-color:var(--warn);color:var(--warn)' + (rev.trim() ? '' : ';opacity:.45;cursor:default'))}>{revBusy ? 'Reiht ein …' : 'Als Revision einreihen'}</button>
            <span style={css(klein)}>Zurück in die Vorhabenliste, dort wird nachgebessert.</span>
          </div>
        </div>
      )}
    </>
  );

  return (
    <aside aria-label="Slice und Gespräch" className="sbscroll"
      style={css('flex:0 0 ' + breite + 'px;max-width:52%;min-width:0;align-self:flex-start;position:sticky;top:0;max-height:calc(100vh - 130px);overflow-y:auto;border:1px solid var(--bd);border-radius:14px;background:var(--pan);padding:14px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box')}>
      <div style={css('display:flex;align-items:center;gap:8px')}>
        <span style={css('flex:1 1 0;min-width:0;font-size:11px;color:var(--mu)')}>
          {it.teil ? 'Slice ' + it.teil : 'Einzelnes Vorhaben'}{st ? ' · ' + st.t : ''}
        </span>
        <button onClick={onClose} aria-label="Seitenleiste schließen" title="Schließen" style={css('flex:0 0 auto;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:16px;line-height:1;padding:2px 4px')}>×</button>
      </div>
      <Vorhabenkarte base={base} item={it} modus={modus} kopfExtra={teile} onGespraech={senden} />
    </aside>
  );
}
