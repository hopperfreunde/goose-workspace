// Einspiel-Karte im Chat: prüft zuerst, ob eingespielt werden darf, und startet erst danach den Selbstumbau.
// Sie erscheint unter einer Antwort, die einen Block ```einspielen enthält. Damit kann ein Einspielen aus einem
// Chat heraus ausgelöst werden, ohne dass der Assistent selbst den Neustart anstoßen muss.
// In losen Chats (ohne Projekt) wird der Entwicklungsstand gewählt, aus dem eingespielt wird.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

// Inhalt des Blocks ```einspielen (null, wenn keiner vorhanden ist)
export function parseEinspiel(text: string): string | null {
  const m = /```einspielen[^\n]*\n([\s\S]*?)```/.exec(text);
  return m ? (m[1] || '').trim() : null;
}

type Pruef = { darf: boolean; gruende: string[]; zweig: string; commit: string; betreff: string; live: string };
type Stand = { projektId: string; name: string; ordner: string; zweig: string; commit: string; betreff: string; sauber: boolean };

const knopf = (art: 'pri' | 'sec') => 'display:inline-flex;align-items:center;gap:6px;border-radius:8px;padding:6px 12px;font-size:12.5px;cursor:pointer;'
  + (art === 'pri' ? 'background:var(--acc);color:var(--onacc);border:0;font-weight:600' : 'background:transparent;color:var(--tx);border:1px solid var(--bd)');

export function EinspielKarte({ projektId, text, notify }: { projektId: string; text: string; notify: (m: string) => void }) {
  // Im Projekt-Chat steht der Entwicklungsstand fest. In einem losen Chat wird er aus den bekannten Ständen gewählt.
  const [id, setId] = useState(projektId || '');
  const [staende, setStaende] = useState<Stand[] | null>(null);
  const [pruef, setPruef] = useState<Pruef | null>(null);
  const [busy, setBusy] = useState('');
  const [meldung, setMeldung] = useState('');
  const base = id ? '/api/projects/' + id + '/plan' : '';

  // Ohne Projekt: die Entwicklungsstände holen; gibt es genau einen, ist er gleich ausgewählt.
  useEffect(() => {
    if (projektId) return;
    let weg = false;
    (async () => {
      try {
        const r: any = await api('/api/einspielen/staende');
        if (weg) return;
        const l: Stand[] = (r && r.kandidaten) || [];
        setStaende(l);
        if (l.length === 1) setId(l[0].projektId);
      } catch { if (!weg) setStaende([]); }
    })();
    return () => { weg = true; };
  }, [projektId]);

  const waehlen = (neu: string) => { setId(neu); setPruef(null); setMeldung(''); };
  const gewaehlt = (staende || []).find((s) => s.projektId === id) || null;

  // Erste Stufe: nur prüfen. Das Ergebnis steht als Liste da, auch wenn etwas fehlt.
  const pruefen = async () => {
    if (!id) { notify('Es ist kein Entwicklungsstand gewählt'); return; }
    setBusy('p'); setMeldung('');
    try { setPruef(await api(base + '/einspielen/pruefen')); } catch (e: any) { notify(e.message); }
    setBusy('');
  };

  // Zweite Stufe: erst nach bestandener Prüfung einspielen, dann wie im Reiter Einspielen ein paar Mal nachfragen
  const starten = async () => {
    if (!id) { notify('Es ist kein Entwicklungsstand gewählt'); return; }
    setBusy('s'); setMeldung('');
    const vorher = new Date().toISOString();
    // warten: der Neustart kommt zeitversetzt, damit die laufende Antwort nicht mitten im Satz abreißt
    try { await api(base + '/einspielen', { method: 'POST', body: { warten: 45 } }); }
    catch (e: any) { notify(e.message); setBusy(''); return; }
    setMeldung('Der Stand wird geprüft und in etwa 45 Sekunden eingespielt. Die App startet dann neu, diese Seite lädt danach von selbst.');
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const v: any = await api(base);
        const l = v && v.selbst && v.selbst.letzte;
        if (l && !v.selbst.laeuft && l.ende && String(l.ende) >= vorher) {
          setMeldung((l.ok ? 'Eingespielt: ' : 'Nicht eingespielt: ') + l.grund);
          if (l.ok) setTimeout(() => window.location.reload(), 1800);
          setBusy(''); return;
        }
      } catch { /* die App startet gerade neu */ }
    }
    setMeldung('Noch kein Ergebnis. Schau später in .runtime/einspielen.log.');
    setBusy('');
  };

  const keineAuswahl = !projektId && staende !== null && staende.length === 0;

  return (
    <div role="group" aria-label="Einspielen" style={css('margin:0 0 10px;border:1px solid var(--bd);border-top:3px solid var(--acc);background:var(--pan2);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:10px')}>
      <div>
        <div style={css('font-weight:600;font-size:14px')}>In die laufende App einspielen</div>
        {text ? <div style={css('font-size:12.5px;color:var(--mu);margin-top:3px;white-space:pre-wrap;line-height:1.45')}>{text}</div> : null}
      </div>
      {!projektId && staende && staende.length > 1 && (
        <label style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12.5px')}>
          <span style={css('color:var(--mu)')}>Aus welchem Entwicklungsstand?</span>
          <select value={id} disabled={!!busy} onChange={(e) => waehlen(e.target.value)}
            style={css('background:var(--bg);color:var(--tx);border:1px solid var(--bd);border-radius:8px;padding:5px 8px;font-size:12.5px;max-width:100%')}>
            <option value="">– bitte wählen –</option>
            {staende.map((s) => <option key={s.projektId} value={s.projektId}>{s.name + ' (' + s.ordner + ')'}</option>)}
          </select>
        </label>
      )}
      {keineAuswahl && (
        <div style={css('font-size:12.5px;color:var(--err);line-height:1.45')}>
          Kein Entwicklungsstand gefunden. Einspielen geht nur aus einem Projektordner, in dem die Weboberfläche selbst liegt (package.json goose-webui und server/main.ts).
        </div>
      )}
      {gewaehlt && (
        <div style={css('font-size:12px;color:var(--mu);line-height:1.45')}>
          {'Aus ' + gewaehlt.ordner + (gewaehlt.commit ? ' · ' + (gewaehlt.betreff || 'ohne Beschreibung') + ' (' + String(gewaehlt.commit).slice(0, 7) + ')' : '')}
        </div>
      )}
      {pruef && (
        <div style={css('font-size:12.5px;line-height:1.5;display:flex;flex-direction:column;gap:3px')}>
          <div style={css('color:' + (pruef.darf ? 'var(--ok)' : 'var(--err)') + ';font-weight:600')}>
            {pruef.darf ? 'Es darf eingespielt werden.' : 'Es darf noch nicht eingespielt werden:'}
          </div>
          {pruef.gruende.map((g, i) => <div key={i} style={css('color:var(--err)')}>{'✕ ' + g}</div>)}
          {pruef.commit ? <div style={css('color:var(--mu)')}>{'Zweig ' + (pruef.zweig || '?') + ': ' + (pruef.betreff || 'ohne Beschreibung') + ' (' + String(pruef.commit).slice(0, 7) + ')'}</div> : null}
        </div>
      )}
      {meldung ? <div style={css('font-size:12.5px;line-height:1.45')}>{meldung}</div> : null}
      <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center')}>
        <button disabled={!!busy || !id} onClick={pruefen} title="Prüft nur: sauberer Projektordner, Hauptzweig, kein laufendes Vorhaben, kein Einspielen unterwegs. Es wird nichts verändert." style={css(knopf('sec'))}>{busy === 'p' ? 'Prüft …' : pruef ? 'Noch einmal prüfen' : 'Prüfen'}</button>
        <button disabled={!!busy || !pruef || !pruef.darf} onClick={starten} title="Prüft den Stand (Typprüfung, Build), sichert die laufende App, ersetzt sie und startet neu. Bei einem Fehlstart kehrt die App selbst zurück." style={css(knopf('pri') + (pruef && pruef.darf ? '' : 'opacity:.45;cursor:default;'))}>{busy === 's' ? 'Läuft …' : 'Jetzt einspielen'}</button>
        {!pruef ? <span style={css('font-size:12px;color:var(--mu)')}>Erst prüfen, dann einspielen.</span> : null}
      </div>
    </div>
  );
}
