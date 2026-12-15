// Vorlesen und Diktat als eigener Bereich, aus SettingsExtra herausgeloest, damit die Altdatei nicht waechst.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { box, h3, mu, mono, btn, inp, loading } from './SettingsExtra';

const ANB = [
  { id: 'azure', name: 'Azure Speech', hinweis: 'Schlüssel und Region aus dem Azure Portal (Speech Services).' },
  { id: 'eleven', name: 'ElevenLabs', hinweis: 'API Schlüssel von elevenlabs.io (Developers, API Keys). Der Schlüssel braucht die Rechte Text to Speech und Voices lesen.' },
  { id: 'openai', name: 'OpenAI', hinweis: 'API Schlüssel von platform.openai.com. Verwendet wird das Modell gpt-4o-mini-tts.' }
];
const ANB_NAME: Record<string, string> = { azure: 'Azure Speech', eleven: 'ElevenLabs', openai: 'OpenAI', windows: 'Windows Stimme', browser: 'Browserstimme' };
function VorlesenStimme({ notify }: { notify: (t: string) => void }) {
  const [c, setC] = useState<any>(null); const [sl, setSl] = useState('azure'); const [key, setKey] = useState(''); const [region, setRegion] = useState(''); const [voice, setVoice] = useState('');
  const [vs, setVs] = useState<any[]>([]); const [probe, setProbe] = useState('Guten Tag, so klingt diese Stimme. Der Hauptchat ist bereit.'); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/api/tts/settings').then(setC).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (c) { setVoice(c.voice[sl]); setRegion(c.region); setKey(''); } }, [c, sl]);
  useEffect(() => { if (c) api('/api/tts/voices?slot=' + sl).then((x) => setVs(x.voices || [])).catch(() => setVs([])); }, [sl, c && c.haben[sl]]);
  if (!c) return loading;
  const tok = (document.querySelector('meta[name="app-token"]') as HTMLMetaElement | null)?.content || '';
  const save = (b: any) => api('/api/tts/settings', { method: 'PUT', body: b }).then((x) => { setC(x); notify('Gespeichert'); }).catch((e) => notify(e.message));
  const hat = !!c.haben[sl]; const info = ANB.find((x) => x.id === sl)!;
  const hoeren = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/tts/test', { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': tok }, body: JSON.stringify({ slot: sl, voice, text: probe, play: true }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Fehler ' + r.status); }
      const u = URL.createObjectURL(await r.blob()); const a: any = new Audio(u); try { await a.setSinkId?.('default'); } catch { /* Standardgerät bleibt */ } a.onended = () => URL.revokeObjectURL(u); await a.play();
    } catch (e: any) { notify(e.message); } finally { setBusy(false); }
  };
  const gruppen: Record<string, any[]> = {}; vs.forEach((v) => { (gruppen[v.locale] = gruppen[v.locale] || []).push(v); });
  const orte = Object.keys(gruppen).sort((a, b) => (a.startsWith('de-') ? 0 : 1) - (b.startsWith('de-') ? 0 : 1) || a.localeCompare(b));
  const bekannt = vs.some((v) => v.id === voice);
  const zeile = 'display:flex;gap:8px;align-items:center';
  return (
    <section style={css(box)}>
      <h3 style={css(h3)}>Vorlesen (Stimme)</h3>
      <div style={css(mu + 'margin-bottom:10px')}>Hier legst du fest, womit vorgelesen wird, und hinterlegst die Schlüssel der Anbieter. Schlüssel liegen nur auf dem Rechner, der Browser bekommt sie nie zurück. Fällt ein Anbieter aus, liest die Windows Stimme weiter.</div>
      <div style={css(zeile + ';margin-bottom:12px;flex-wrap:wrap')}>
        <span style={css('font-size:13px;font-weight:600')}>Aktives Vorleseprogramm</span>
        <select value={c.anbieter} onChange={(e) => save({ anbieter: e.target.value })} style={css(inp)}>
          <option value="auto">Automatisch (erster eingerichteter Anbieter)</option>
          <option value="browser">Browserstimme (Edge)</option>
          <option value="windows">Windows Stimme</option>
          {ANB.map((x) => <option key={x.id} value={x.id} disabled={!c.haben[x.id]}>{x.name}{c.haben[x.id] ? '' : ' (kein Schlüssel)'}</option>)}
        </select>
        <span style={css(mu)}>Gerade in Verwendung: {ANB_NAME[c.aktiv] || c.aktiv}</span>
      </div>
      <div style={css('display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start')}>
        <div style={css('flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:8px')}>
          <div style={css('font-size:13px;font-weight:600')}>{info.name} einrichten</div>
          <div style={css(mu)}>{info.hinweis}</div>
          <div style={css(zeile)}><span style={css('width:90px;font-size:13px')}>Schlüssel</span><input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={hat ? 'gespeichert, zum Ändern neu eintragen' : 'noch kein Schlüssel'} style={css(inp + 'flex:1')} autoComplete="off" /></div>
          {sl === 'azure' && <div style={css(zeile)}><span style={css('width:90px;font-size:13px')}>Region</span><input value={region} onChange={(e) => setRegion(e.target.value)} style={css(inp + 'flex:1')} /></div>}
          <div style={css(zeile)}><span style={css('width:90px;font-size:13px')}>Stimme</span>
            {vs.length ? <select value={voice} onChange={(e) => setVoice(e.target.value)} style={css(inp + 'flex:1')}>{!bekannt && <option value={voice}>{voice}</option>}{orte.map((o) => <optgroup key={o} label={o}>{gruppen[o].map((v) => <option key={v.id} value={v.id}>{v.name}{v.gender ? ' (' + v.gender + ')' : ''}{/Multilingual/.test(v.id) ? ' · mehrsprachig' : ''}</option>)}</optgroup>)}</select>
              : <input value={voice} onChange={(e) => setVoice(e.target.value)} style={css(inp + 'flex:1')} />}</div>
          <div style={css(zeile)}><span style={css('width:90px;font-size:13px')}>Beispiel</span><input value={probe} onChange={(e) => setProbe(e.target.value)} style={css(inp + 'flex:1')} /><button disabled={!hat || busy} onClick={hoeren} title={hat ? 'Spielt den Beispielsatz mit der gewählten Stimme' : 'Dafür wird ein Schlüssel gebraucht'} style={css(btn + 'padding:5px 12px;' + (hat && !busy ? '' : 'opacity:.55;'))}>{busy ? 'Spielt …' : 'Anhören'}</button></div>
          <div style={css(zeile + ';flex-wrap:wrap')}>
            <button onClick={() => save({ slot: sl, key: key || undefined, region: sl === 'azure' ? region : undefined, voice })} style={css(btn + 'padding:5px 12px;')}>Speichern</button>
            {hat && <button onClick={() => save({ slot: sl, key: '' })} style={css(btn + 'padding:5px 12px;')}>Schlüssel entfernen</button>}
          </div>
        </div>
        <div style={css('flex:0 1 230px;min-width:200px;display:flex;flex-direction:column;gap:6px')}>
          <div style={css('font-size:13px;font-weight:600')}>Anbieter</div>
          {ANB.map((x) => {
            const an = sl === x.id; const ak = c.aktiv === x.id;
            return (
              <button key={x.id} onClick={() => setSl(x.id)} aria-pressed={an} style={css('all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:10px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)'))}>
                <span style={css('font-size:13px;font-weight:600;display:flex;gap:8px;align-items:center')}>{x.name}{ak && <span style={css('font-size:11px;font-weight:600;color:var(--onacc);background:var(--acc);border-radius:999px;padding:1px 7px')}>aktiv</span>}</span>
                <span style={css(mu)}>{c.haben[x.id] ? 'eingerichtet · ' + String(c.voice[x.id]).replace(/Neural$/, '').slice(0, 26) : 'nicht eingerichtet'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
export function Speech({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [prompt, setPrompt] = useState('');
  useEffect(() => { if (d) setPrompt(d.cleanPrompt || ''); }, [d && d.cleanPrompt]);
  const load = useCallback(() => api('/api/dictation').then(setD).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  if (!d) return loading;
  const set = (b: any) => api('/api/dictation/settings', { method: 'PUT', body: b }).then(load).catch((e) => notify(e.message));
  const dl = (modelId: string) => api('/api/dictation/download', { body: { modelId } }).then(() => { notify('Download gestartet'); setTimeout(load, 3000); }).catch((e) => notify(e.message));
  const models: any[] = (d.models || []).filter((m: any) => /^(tiny|base|small|medium)$/.test(m.id));
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      <VorlesenStimme notify={notify} />
      <section style={css(box)}>
        <h3 style={css(h3)}>Diktat</h3>
        <div style={css('display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap')}>
          <span style={css('font-size:13px')}>Erkennung</span>
          <select value={d.sttEngine || 'auto'} onChange={(e) => set({ sttEngine: e.target.value })} style={css(inp)}><option value="auto">Azure, wenn Schlüssel vorhanden (sonst lokal)</option><option value="eleven">ElevenLabs (Scribe), sonst Azure oder lokal</option><option value="whisper">Nur lokales Whisper</option></select>
          <span style={css(mu)}>{d.sttEngine === 'eleven' ? (!d.eleven ? 'Es ist noch kein ElevenLabs Schlüssel hinterlegt (bei der Sprachausgabe eintragen), bis dahin läuft die Erkennung wie bei Auto' : d.elevenAbgelehnt ? 'Der ElevenLabs Schlüssel wird abgelehnt. Bis ein gültiger hinterlegt ist, erkennt Azure, längere Aufnahmen das lokale Whisper.' : 'Das Diktat geht an ElevenLabs, bei einem Fehler an Azure oder das lokale Whisper') : d.azure ? (d.sttEngine === 'whisper' ? 'Azure Schlüssel vorhanden, wird für das Diktat nicht benutzt' : 'Aufnahmen bis etwa 60 Sekunden gehen an Azure, längere an das lokale Whisper') : 'Ohne Azure Schlüssel läuft die Erkennung lokal'}</span>
        </div>
        <div style={css('display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap')}>
          <span style={css('font-size:13px')}>Textbereinigung</span>
          <select value={d.cleanRole || 'rolle-diktat'} onChange={(e) => set({ cleanRole: e.target.value })} style={css(inp)}>
            <option value="aus">Aus (Rohtext übernehmen)</option>
            {[...new Set([...(d.roles || []), d.cleanRole || 'rolle-diktat'])].map((r: string) => <option key={r} value={r}>{r}</option>)}
          </select>
          <span style={css(mu)}>Eine Modellrolle räumt den erkannten Text auf (Füllwörter, Satzzeichen, Absätze). Dauert das länger als zwölf Sekunden oder schlägt fehl, bleibt der Rohtext. Der offene Satz am Ende eines Aufnahmeblocks bleibt zurück und geht in den nächsten Block mit, damit Sätze über die Blockgrenze hinweg zusammenpassen.</span>
        </div>
        <div style={css('margin-bottom:10px')}>
          <div style={css('font-size:13px;margin-bottom:4px')}>Eigene Anweisung für die Textbereinigung</div>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onBlur={() => { if (prompt !== (d.cleanPrompt || '')) set({ cleanPrompt: prompt }); }}
            rows={4}
            placeholder={'Zum Beispiel: Schreibe in der Sie-Form. Behalte Aufzählungen als Liste. Keine Schachtelsätze bilden.'}
            style={css('width:100%;box-sizing:border-box;padding:8px;border:1px solid #cbd5e1;border-radius:6px;font:inherit;font-size:13px;line-height:1.5;resize:vertical')}
          />
          <div style={css(mu + 'margin-top:4px')}>Diese Anweisung wird an die eingebaute Regel angehängt und gilt zusätzlich: Rechtschreibung richten, Füllwörter weg, Zeichensetzung nach dem Gesagten (kein Fragezeichen ohne echte Frage), nichts hinzufügen und keine Schlussformeln erfinden. Leer lassen heißt: nur die eingebaute Regel. Gespeichert wird beim Verlassen des Feldes.</div>
        </div>
        <div style={css(mu + 'margin-bottom:10px')}>Die Spracherkennung läuft vollständig auf dem Rechner. Größere Modelle erkennen besser, brauchen aber mehr Platz und Zeit. Im Test brauchte base für fünf Sekunden Sprache 0,34 Sekunden.</div>
        {models.map((m) => {
          const on = d.model === m.id;
          return (
            <div key={m.id} style={css('border-top:1px solid var(--bd);padding:8px 0;display:flex;gap:10px;align-items:center')}>
              <div style={css('flex:1;min-width:0')}><div style={css(mono + 'font-weight:600')}>{m.id}</div><div style={css(mu)}>{m.sizeMb ? m.sizeMb + ' MB, ' : ''}{m.downloaded ? 'geladen' : 'nicht geladen'}</div></div>
              {!m.downloaded && <button onClick={() => dl(m.id)} style={css(btn + 'padding:4px 9px;font-size:12px;')}>Laden</button>}
              <button disabled={!m.downloaded || on} onClick={() => set({ model: m.id })} style={css(btn + 'padding:4px 9px;font-size:12px;' + ((!m.downloaded || on) ? 'opacity:.55;' : ''))}>{on ? 'In Verwendung' : 'Verwenden'}</button>
            </div>
          );
        })}
        <div style={css('display:flex;gap:8px;align-items:center;margin-top:10px')}>
          <span style={css('font-size:13px')}>Sprache</span>
          <select value={d.language || ''} onChange={(e) => set({ language: e.target.value })} style={css(inp)}>
            {!d.language && <option value="">nicht gesetzt</option>}
            {[['de', 'Deutsch'], ['en', 'Englisch'], ['fr', 'Französisch'], ['it', 'Italienisch'], ['es', 'Spanisch']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </div>
        <div style={css(mu + 'margin-top:6px')}>Ohne feste Sprache übersetzt Whisper Deutsch gelegentlich ins Englische.</div>
      </section>
    </div>
  );
}
