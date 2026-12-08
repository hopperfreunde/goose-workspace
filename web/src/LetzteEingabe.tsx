// Leiste über dem Eingabefeld im Arbeitsverlauf: die zuletzt geschickte eigene Nachricht, damit man sieht,
// dass sie angekommen ist, wann sie kam, an welches Vorhaben sie geheftet wurde und wie sie aufgenommen wurde.
// Zugeklappt ist sie nur eine schmale Zeile; ein Knopf rollt den Nachrichtentext darunter auf, mit eigener
// Bildlaufhöhe. Reine Anzeige: der gegliederte Verlauf darunter bleibt unverändert.
import React, { useState } from 'react';
import { css } from './css';

const STATUS: Record<string, { l: string; c: string }> = {
  aufgenommen: { l: 'aufgenommen', c: 'var(--ok)' },
  notiert: { l: 'notiert', c: 'var(--acc)' },
  unterwegs: { l: 'wird zugestellt', c: 'var(--acc)' },
  antwort: { l: 'als Antwort übernommen', c: 'var(--ok)' },
  revision: { l: 'als Überarbeitung', c: 'var(--warn)' },
  wartet: { l: 'nicht verarbeitet', c: 'var(--err)' },
  unbekannt: { l: 'aus dem Protokoll', c: 'var(--mu)' }
};

// «Heute» braucht kein Datum, ältere Nachrichten schon, damit der Zeitstempel eindeutig ist.
function zeitText(ts: number, jetzt: number): string {
  if (!ts) return '';
  const x = new Date(ts); const jetztD = new Date(jetzt || Date.now());
  const uhr = x.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const tag = x.toDateString() === jetztD.toDateString() ? '' : x.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ';
  return tag + uhr;
}

const PFEIL_RUNTER = '<path d="M6 9l6 6 6-6"/>'; const PFEIL_HOCH = '<path d="M6 15l6-6 6 6"/>';

export function LetzteEingabe({ eintrag, jetzt }: { eintrag: any; jetzt?: number }) {
  const [offen, setOffen] = useState(false);
  const text = String(eintrag?.text || '');
  const st = STATUS[String(eintrag?.status || '')] || STATUS.unbekannt;
  const vorhaben = eintrag?.vorhaben ? String(eintrag.vorhaben) : '';
  const chip = 'display:inline-flex;align-items:center;gap:5px;padding:1px 8px;border-radius:999px;font-size:11.5px;';
  const knopf = 'display:inline-flex;align-items:center;gap:4px;margin-left:auto;flex:0 0 auto;padding:1px 8px;border:1px solid var(--bd);border-radius:999px;background:transparent;color:var(--mu);cursor:pointer;font-size:11.5px';
  return (
    <div style={css('margin-top:10px;border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:8px 10px')}>
      <div style={css('display:flex;align-items:center;gap:7px;flex-wrap:wrap;row-gap:4px;font-size:11.5px;color:var(--mu)')}>
        <span>{"Zuletzt gesendet"}</span>
        {!!eintrag?.ts && <span style={css("font-family:'JetBrains Mono',monospace")} title={new Date(Number(eintrag.ts)).toLocaleString('de-DE')}>{zeitText(Number(eintrag.ts), Number(jetzt || Date.now()))}</span>}
        <span style={css(chip + (vorhaben ? 'border:1px solid var(--bd);color:var(--tx);background:var(--bg)' : 'border:1px dashed var(--bd);color:var(--mu)'))} title={vorhaben ? 'An dieses Vorhaben wurde die Nachricht geheftet' : 'Die Nachricht hing an keinem Vorhaben'}>
          {vorhaben || 'kein Vorhaben'}
        </span>
        <span style={css(chip + 'border:1px solid ' + st.c + ';color:' + st.c)}>
          <span aria-hidden="true" style={css('width:6px;height:6px;border-radius:50%;background:' + st.c)}></span>
          {st.l}
        </span>
        <button onClick={() => setOffen(!offen)} aria-expanded={offen} aria-label={offen ? 'Nachricht zuklappen' : 'Nachricht aufklappen'} title={offen ? 'Nur die schmale Leiste zeigen' : 'Die Nachricht ansehen'} style={css(knopf)}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: offen ? PFEIL_HOCH : PFEIL_RUNTER }} />
          {offen ? 'zuklappen' : 'aufklappen'}
        </button>
      </div>
      {offen && (<>
        <div style={css('margin-top:8px;max-height:min(32vh,260px);overflow-y:auto;overscroll-behavior:contain;padding-right:4px;font-size:13.5px;line-height:1.45;color:var(--tx);white-space:pre-wrap;overflow-wrap:anywhere')}>{text || 'Die Nachricht ist leer geblieben.'}</div>
        {!!eintrag?.hinweis && <div style={css('margin-top:6px;font-size:11.5px;color:var(--mu)')}>{String(eintrag.hinweis)}</div>}
      </>)}
    </div>
  );
}
