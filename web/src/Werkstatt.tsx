// Werkstatt: die Rezepte eines Projekts als lebende Dateien. Links die Dateien, rechts die gewählte Datei mit
// Fassungen, Zeilenbilanz, Wirkung (Erfolgsquote vorher → nachher) und dem Knopf zurück auf eine alte Fassung.
// Geändert wird entweder hier von Hand oder vom Hüter nach einem Lauf; beide Wege laufen über dieselbe Prüfung.
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { Pruefstand } from './Pruefstand';

type Datei = { key: string; name: string; groesse: number; fassungen: number };
type Delta = { plus: number; minus: number; gleich: number };
type Fassung = { n: number; at: string; grund: string; art: string; vorher?: number; nachher?: number; versuche?: number; urteil?: string; delta: Delta | null };
type Ordner = { rezepte: string; quelle: string };
type Wirksam = { profile: boolean; agenten: boolean };
type Uebersicht = { projekt: { id: string; name: string }; ordner: Ordner; wirksam: Wirksam; hueter: boolean; dateien: Datei[]; verlauf: { at: string; key: string; art: string; grund?: string; delta?: Delta }[] };
type Detail = { key: string; text: string; ordner: Ordner; wirksam: Wirksam; hueter: boolean; fassungen: Fassung[] };

const sub = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const btn = 'padding:5px 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;white-space:nowrap;';
const mono = "font-family:'JetBrains Mono',monospace;font-size:11.5px;line-height:1.5;";
const wann = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
const ART: Record<string, string> = { ausgang: 'Ausgangsstand', hand: 'von Hand', hueter: 'Hüter', zurueck: 'zurückgesprungen', aenderung: 'geändert' };
const URTEIL: Record<string, { t: string; c: string }> = {
  verbessert: { t: 'verbessert', c: 'var(--ok)' }, verschlechtert: { t: 'verschlechtert', c: 'var(--err)' },
  gehalten: { t: 'gehalten', c: 'var(--mu)' }, offen: { t: 'wird noch gemessen', c: 'var(--warn)' },
};

// Zeilenvergleich zweier Stände (längste gemeinsame Folge). Für Rezeptdateien klein genug und ohne Zusatzpaket.
function vergleich(a: string, b: string): { t: ' ' | '+' | '-'; s: string }[] {
  const A = a.replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n').slice(0, 800);
  const B = b.replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n').slice(0, 800);
  const n = A.length, m = B.length; const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let k = m - 1; k >= 0; k--) dp[i][k] = A[i] === B[k] ? dp[i + 1][k + 1] + 1 : Math.max(dp[i + 1][k], dp[i][k + 1]);
  const out: { t: ' ' | '+' | '-'; s: string }[] = []; let i = 0, k = 0;
  while (i < n && k < m) {
    if (A[i] === B[k]) { out.push({ t: ' ', s: A[i] }); i++; k++; }
    else if (dp[i + 1][k] >= dp[i][k + 1]) { out.push({ t: '-', s: A[i] }); i++; }
    else { out.push({ t: '+', s: B[k] }); k++; }
  }
  while (i < n) out.push({ t: '-', s: A[i++] }); while (k < m) out.push({ t: '+', s: B[k++] });
  return out;
}

export function Werkstatt({ projectId, titel, notify, onBack }: { projectId: string; titel?: string; notify: (t: string) => void; onBack: () => void }) {
  const [u, setU] = useState<Uebersicht | null>(null);
  const [sel, setSel] = useState('');
  const [d, setD] = useState<Detail | null>(null);
  const [ansicht, setAnsicht] = useState<{ art: 'text' | 'diff' | 'edit'; n?: number }>({ art: 'text' });
  const [buf, setBuf] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const basis = '/api/projects/' + projectId + '/werkstatt';

  const ladeUebersicht = useCallback(() => api<Uebersicht>(basis).then((r) => { setU(r); setSel((s) => s || r.dateien[0]?.key || ''); }).catch((e) => notify(e.message)), [basis, notify]);
  useEffect(() => { ladeUebersicht(); }, [ladeUebersicht]);
  const ladeDatei = useCallback((key: string) => {
    if (!key) { setD(null); return; }
    api<Detail>(basis + '/datei?key=' + encodeURIComponent(key)).then((r) => { setD(r); setBuf(r.text); setAnsicht({ art: 'text' }); }).catch((e) => notify(e.message));
  }, [basis, notify]);
  useEffect(() => { ladeDatei(sel); }, [sel, ladeDatei]);

  if (!u) return <div style={css(sub)}>Werkstatt wird geladen …</div>;
  const frisch = (r: { fassungen?: Fassung[] }) => { if (r.fassungen && d) setD({ ...d, fassungen: r.fassungen }); ladeUebersicht(); };

  const speichern = async () => {
    if (!d) return; setArbeitet(true);
    try {
      const r = await api<any>(basis + '/datei', { body: { key: d.key, text: buf, grund: 'In der Werkstatt von Hand geändert' } });
      notify('Neue Fassung ' + r.nach + ' gespeichert'); frisch(r); ladeDatei(d.key);
    } catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  const zurueck = async (n: number) => {
    if (!d || !window.confirm('Auf Fassung ' + n + ' zurückspringen? Der jetzige Stand bleibt als eigene Fassung erhalten.')) return;
    setArbeitet(true);
    try {
      const r = await api<any>(basis + '/zurueck', { body: { key: d.key, n } });
      notify('Zurück auf Fassung ' + n + ', jetzt Fassung ' + r.nach); frisch(r); ladeDatei(d.key);
    } catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  const schalter = async (an: boolean) => {
    try { await api(basis + '/hueter', { body: { an } }); setU({ ...u, hueter: an }); if (d) setD({ ...d, hueter: an }); } catch (e: any) { notify(e.message); }
  };

  return (
    <div style={css('display:flex;flex-direction:column;gap:10px;max-width:1000px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <button onClick={onBack} style={css(btn)}>← Rezepte</button>
        <span style={css('font-size:14px;font-weight:600')}>Werkstatt{titel ? ' · ' + titel : ''}</span>
        <span style={css('flex:1 1 120px')} />
        <span style={css(sub + 'white-space:nowrap;color:' + (u.wirksam.profile && u.wirksam.agenten ? 'var(--ok)' : 'var(--warn)'))}>
          {u.wirksam.profile && u.wirksam.agenten ? 'Läufe lesen diese Dateien' : 'Wird noch nicht von den Läufen benutzt'}
        </span>
      </div>
      <div style={css(sub)}>Diese Rezepte liegen ausserhalb des Git-Repositorys von <b>{u.projekt.name}</b> in <span style={css(mono)}>{u.ordner.rezepte}</span>. Sie überstehen ein Einspielen des Programms. Jede Änderung wird als Fassung gesichert; zurückgesprungen wird mit einem Knopf, auch das ist wieder eine Fassung.</div>
      <label style={css('display:flex;align-items:center;gap:9px;font-size:12.5px;padding:7px 10px;border:1px solid var(--bd);border-radius:9px')}>
        <input type="checkbox" checked={u.hueter} onChange={(e) => schalter(e.target.checked)} style={css('width:15px;height:15px;accent-color:var(--acc)')} />
        <span style={css('flex:1 1 0;min-width:0')}>Der Hüter darf die Anweisungen dieser Rezepte selbst fortschreiben. Jede Änderung erscheint hier als Fassung und wird nach drei Läufen gemessen; wird die Rolle schlechter, springt die Datei zurück.</span>
      </label>

      <Pruefstand projectId={projectId} notify={notify} />

      <div style={css('display:grid;grid-template-columns:230px minmax(0,1fr);gap:10px;align-items:start')}>
        <div style={css('display:flex;flex-direction:column;gap:2px;border:1px solid var(--bd);border-radius:10px;padding:6px;max-height:70vh;overflow:auto')}>
          <div style={css(sub + 'padding:2px 6px 4px')}>{u.dateien.length} Dateien</div>
          {u.dateien.map((x) => (
            <button key={x.key} onClick={() => setSel(x.key)} style={css('text-align:left;display:flex;gap:6px;align-items:baseline;padding:5px 7px;border:0;border-radius:7px;cursor:pointer;font-size:12px;background:' + (x.key === sel ? 'var(--bd)' : 'transparent') + ';color:var(--tx)')}>
              <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{x.key}</span>
              <span style={css('color:var(--mu);font-size:11px;flex:0 0 auto')}>{x.fassungen || ''}</span>
            </button>
          ))}
        </div>

        <div style={css('display:flex;flex-direction:column;gap:8px;min-width:0')}>
          {!d ? <div style={css(sub)}>Keine Datei gewählt.</div> : <>
            <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
              <span style={css(mono + 'font-size:12.5px;font-weight:600')}>{d.key}</span>
              <span style={css(sub)}>{Math.round(d.text.length / 1024 * 10) / 10} kB · {d.fassungen.length} Fassungen</span>
              <span style={css('flex:1 1 60px')} />
              {ansicht.art !== 'edit' ? <button style={css(btn)} onClick={() => { setBuf(d.text); setAnsicht({ art: 'edit' }); }}>Bearbeiten</button>
                : <><button style={css(btn)} onClick={() => { setBuf(d.text); setAnsicht({ art: 'text' }); }}>Verwerfen</button>
                  <button style={css(btn + 'border-color:var(--acc);color:var(--acc)')} disabled={arbeitet || buf === d.text} onClick={speichern}>{arbeitet ? 'speichert …' : 'Als Fassung sichern'}</button></>}
            </div>

            {d.fassungen.length > 0 && <div style={css('display:flex;flex-direction:column;gap:3px;border:1px solid var(--bd);border-radius:9px;padding:6px 8px')}>
              {[...d.fassungen].reverse().map((x) => {
                const ur = x.urteil ? URTEIL[x.urteil] || { t: x.urteil, c: 'var(--mu)' } : URTEIL.offen;
                return (
                  <div key={x.n} style={css('display:grid;grid-template-columns:auto auto minmax(0,1fr) auto auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
                    <span style={css('color:var(--tx);font-variant-numeric:tabular-nums;white-space:nowrap')}>Fassung {x.n}</span>
                    <span style={css('white-space:nowrap')} title={wann(x.at)}>{wann(x.at)}</span>
                    <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={x.grund}>{(ART[x.art] || x.art) + (x.grund ? ' · ' + x.grund : '')}</span>
                    <span style={css('white-space:nowrap;color:' + ur.c)} title={x.versuche ? x.versuche + ' gemessene Versuche nach der Änderung' : ''}>
                      {x.vorher != null && x.nachher != null ? x.vorher + ' → ' + x.nachher + ' \u2009% · ' : ''}{ur.t}
                    </span>
                    <span style={css('display:flex;gap:4px')}>
                      <button style={css(btn + 'padding:2px 7px')} onClick={() => setAnsicht({ art: 'diff', n: x.n })}>Diff</button>
                      <button style={css(btn + 'padding:2px 7px')} disabled={arbeitet} onClick={() => zurueck(x.n)}>zurück</button>
                    </span>
                  </div>
                );
              })}
            </div>}

            {ansicht.art === 'edit'
              ? <textarea value={buf} onChange={(e) => setBuf(e.target.value)} spellCheck={false} style={css(mono + 'width:100%;box-sizing:border-box;height:46vh;padding:10px;border:1px solid var(--acc);border-radius:9px;background:var(--bg);color:var(--tx);resize:vertical')} />
              : <Ansicht projectId={projectId} d={d} art={ansicht.art} n={ansicht.n} />}
          </>}
        </div>
      </div>
    </div>
  );
}

// Text einer Datei oder Vergleich zweier Fassungen. Der Diff zeigt nur den Unterschied, damit ein kleiner Wandel
// auch klein aussieht; unveränderte Zeilen bleiben blass als Zusammenhang stehen.
function Ansicht({ projectId, d, art, n }: { projectId: string; d: Detail; art: 'text' | 'diff' | 'edit'; n?: number }) {
  const [alt, setAlt] = useState<string | null>(null);
  const [neu, setNeu] = useState<string | null>(null);
  const basis = '/api/projects/' + projectId + '/werkstatt';
  useEffect(() => {
    let on = true;
    if (art !== 'diff' || n == null) { setAlt(null); setNeu(null); return; }
    const lade = (nr: number) => api<{ text: string }>(basis + '/fassung?key=' + encodeURIComponent(d.key) + '&n=' + nr).then((r) => r.text);
    Promise.all([n > 1 ? lade(n - 1).catch(() => '') : Promise.resolve(''), lade(n).catch(() => '')])
      .then(([a, b]) => { if (on) { setAlt(a); setNeu(b); } }).catch(() => {});
    return () => { on = false; };
  }, [art, n, d.key, basis]);
  if (art === 'text') return <pre style={css(mono + 'margin:0;height:46vh;overflow:auto;padding:10px;border:1px solid var(--bd);border-radius:9px;background:var(--bg);white-space:pre-wrap;overflow-wrap:anywhere')}>{d.text}</pre>;
  if (alt == null || neu == null) return <div style={css(sub + 'padding:8px')}>Vergleich wird geladen …</div>;
  const z = vergleich(alt, neu);
  return <div style={css(mono + 'height:46vh;overflow:auto;padding:8px 0;border:1px solid var(--bd);border-radius:9px;background:var(--bg)')}>
    {z.map((x, i) => (
      <div key={i} style={css('padding:0 10px;white-space:pre-wrap;overflow-wrap:anywhere;color:' + (x.t === '+' ? 'var(--ok)' : x.t === '-' ? 'var(--err)' : 'var(--mu)') + ';background:' + (x.t === '+' ? 'rgba(60,180,110,.10)' : x.t === '-' ? 'rgba(220,80,80,.10)' : 'transparent'))}>
        {(x.t === '+' ? '+ ' : x.t === '-' ? '− ' : '  ') + x.s}
      </div>
    ))}
  </div>;
}
