// Einstellungen > Updates: nachsehen, was bei GitHub bereitliegt, und das Paket einspielen.
// Der Server laedt das Release und uebergibt es dem vorhandenen Einspieler; hier wird nur angezeigt und geklickt.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';

const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px 16px;';
const h3 = 'margin:0 0 6px;font-size:14px;font-weight:600;';
const mu = 'font-size:12.5px;color:var(--mu);';
const mono = "font-family:'JetBrains Mono',monospace;font-size:12px;overflow-wrap:anywhere;";
const btn = 'padding:7px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px;';
const an = 'padding:7px 14px;border:0;border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:13px;font-weight:500;';
const aus = 'padding:7px 14px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--mu);cursor:default;font-size:13px;';

function mb(n: number): string {
  if (!n || n <= 0) return '';
  return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.round(n / 1024) + ' kB';
}

// Ein Datum von GitHub (ISO) als "26.11.2026, 09:12". Unbekanntes bleibt leer.
function wann(iso: string): string {
  const t = Date.parse(iso || '');
  if (!t) return '';
  try { return new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}

export function UpdateBox({ notify }: { notify: (t: string) => void }) {
  const [u, setU] = useState<any>(null);
  const [repo, setRepo] = useState('');
  const [busy, setBusy] = useState('');
  const [meldung, setMeldung] = useState('');
  const load = useCallback(() => api('/api/update').then((r) => { setU(r); setRepo(r.repo || ''); }).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);

  const suchen = async () => {
    setBusy('suchen'); setMeldung('');
    try { const r = await api('/api/update/pruefen', { method: 'POST' }); setU(r); notify(r.fehler ? r.fehler : r.verfuegbar ? 'Es liegt ein Update bereit: ' + r.neueste.tag : 'Die App ist auf dem neuesten Stand.'); }
    catch (e: any) { notify(e.message); } finally { setBusy(''); }
  };

  const einspielen = async () => {
    const tag = u?.neueste?.tag || '';
    if (!window.confirm('Version ' + tag + ' wird eingespielt. Der jetzige Stand wird gesichert, die Dateien werden ersetzt und die App startet neu. Das dauert etwa eine Minute. Fortfahren?')) return;
    setBusy('einspielen'); setMeldung('');
    try {
      const r = await api('/api/update/installieren', { method: 'POST' }); setMeldung(r.meldung || 'Das Paket ist geladen.');
      // Erst warten, bis die App wirklich aus ist, dann, bis sie wieder antwortet. Danach neu laden.
      // Eine Antwort ohne gueltiges Kennzeichen ist auch ein Zeichen, dass der neue Server schon laeuft.
      const aus = async () => { try { await fetch('/api/ping', { headers: { 'x-token': 'pruefung' } }); return false; } catch { return true; } };
      for (let i = 0; i < 90; i++) { await new Promise((f) => setTimeout(f, 2000)); if (await aus()) break; }
      for (let i = 0; i < 120; i++) { await new Promise((f) => setTimeout(f, 2000)); if (!(await aus())) break; }
      location.reload();
    } catch (e: any) { notify(e.message); setBusy(''); }
  };

  const speichern = async () => {
    setBusy('repo');
    try { const r = await api('/api/update/repo', { method: 'PUT', body: { repo } }); setU(r); setRepo(r.repo || ''); notify('Repository gespeichert.'); }
    catch (e: any) { notify(e.message); } finally { setBusy(''); }
  };

  if (!u) return <div style={css(mu)}>Wird geladen …</div>;
  const neueste = u.neueste || null;
  const geprueft = u.geprueft ? wann(new Date(u.geprueft).toISOString()) : '';

  return (
    <div style={css('display:flex;flex-direction:column;gap:14px;max-width:720px')}>
      <section style={css(box)}>
        <h3 style={css(h3)}>Laufende Version</h3>
        <div style={css(mono)}>{u.laeuft || 'Version noch nicht vergeben'}{u.release ? '  ·  Release ' + u.release : ''}</div>
        {u.betreff && <div style={css(mu + 'margin-top:6px')}>{u.betreff}</div>}
        {u.eingespielt && <div style={css(mu + 'margin-top:4px')}>Eingespielt am {wann(u.eingespielt)}</div>}
      </section>

      <section style={css(box)}>
        <div style={css('display:flex;align-items:center;gap:10px;margin-bottom:6px')}>
          <h3 style={css(h3 + 'flex:1 1 0;margin:0')}>Nach Updates suchen</h3>
          <button style={css(busy ? aus : btn)} disabled={!!busy} onClick={suchen}>{busy === 'suchen' ? 'Wird gesucht …' : 'Jetzt suchen'}</button>
        </div>
        <div style={css(mu)}>Beim Start und danach einmal am Tag sieht die App von selbst bei GitHub nach. Dieser Knopf fragt sofort.</div>
        {geprueft && <div style={css(mu + 'margin-top:6px')}>Zuletzt gefragt: {geprueft}</div>}
        {u.fehler && <div style={css('margin-top:8px;font-size:12.5px;color:var(--warn)')}>{u.fehler}</div>}
        {!u.fehler && neueste && !u.verfuegbar && <div style={css('margin-top:8px;font-size:12.5px;color:var(--ok)')}>Alles aktuell. Neuestes Release bei GitHub: {neueste.tag}</div>}
      </section>

      {neueste && u.verfuegbar && (
        <section style={css(box + 'border-color:var(--acc)')}>
          <h3 style={css(h3)}>Update bereit: {neueste.tag}</h3>
          {neueste.titel && <div style={css('font-size:13px;margin-bottom:4px')}>{neueste.titel}</div>}
          <div style={css(mu)}>{[wann(neueste.at), mb(neueste.groesse)].filter(Boolean).join('  ·  ')}</div>
          {neueste.notizen && <div style={css('margin-top:10px;padding:10px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--bg);max-height:240px;overflow:auto;white-space:pre-wrap;font-size:12.5px;line-height:1.5')}>{neueste.notizen}</div>}
          <div style={css('display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap')}>
            <button style={css(busy ? aus : an)} disabled={!!busy || u.unterwegs} onClick={einspielen}>{busy === 'einspielen' ? 'Wird eingespielt …' : 'Update einspielen'}</button>
            <span style={css(mu)}>{u.unterwegs ? 'Es läuft bereits ein Einspielen. Bitte warten, bis die App neu gestartet ist.' : 'Die App sichert vorher den jetzigen Stand. Startet der neue Stand nicht, kehrt sie von selbst zurück.'}</span>
          </div>
          {meldung && <div style={css('margin-top:10px;font-size:12.5px;color:var(--ok)')}>{meldung} Nach dem Neustart lädt diese Seite von selbst neu.</div>}
        </section>
      )}

      <section style={css(box)}>
        <h3 style={css(h3)}>Woher die Updates kommen</h3>
        <div style={css(mu + 'margin-bottom:8px')}>GitHub Repository in der Form Besitzer/Name. Es muss öffentlich sein, damit kein Schlüssel nötig ist. Solange nichts eingetragen ist, sucht die App nicht nach Updates.</div>
        <div style={css('display:flex;gap:8px;flex-wrap:wrap')}>
          <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="besitzer/goose-webui" spellCheck={false} style={css("flex:1 1 220px;min-width:0;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-family:'JetBrains Mono',monospace;font-size:12.5px")} />
          <button style={css(busy || repo === (u.repo || '') ? aus : btn)} disabled={!!busy || repo === (u.repo || '')} onClick={speichern}>Speichern</button>
        </div>
        <div style={css(mu + 'margin-top:8px')}>Gesucht wird das neueste Release. Daran muss eine Zip Datei hängen; ohne Anhang findet die App nichts zum Einspielen.</div>
      </section>
    </div>
  );
}