// Kopf des Reiters Stand: die Zielzeile und genau ein Eingabefeld für Idee, Frage und Auftrag.
// Darunter steht, was der Server aus der Eingabe gelesen hat, mit «Rückgängig».
import React, { useState } from 'react';
import { css } from './css';
import { Markdown } from './Markdown';
import { deutungSatz, zustandVon, type StandEintrag } from './standModel';
import type { Antwort } from './standDaten';

type Props = {
  ziel: { vorhanden: boolean; text: string };
  beschaeftigt: boolean;
  antwort: Antwort | null;
  onSenden: (text: string) => void;
  onRueckgaengig: () => void;
  onAntwortZu: () => void;
  aufEintrag: (id: string) => void;
};

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const knopf = 'height:30px;padding:0 13px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:12.5px;';
const haupt = 'height:30px;padding:0 14px;border:1px solid var(--acc);border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:12.5px;font-weight:600;';

function Zielzeile({ ziel }: { ziel: Props['ziel'] }) {
  const [auf, setAuf] = useState(false);
  const kurz = String(ziel.text || '').replace(/\s+/g, ' ').trim();
  return (
    <div style={css('border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:6px 8px')}>
      <div style={css('display:flex;align-items:center;gap:8px')}>
        <button onClick={() => setAuf((a) => !a)} aria-expanded={auf} title="Ziel aufklappen"
          style={css('flex:1 1 0;min-width:0;display:flex;align-items:center;gap:7px;border:0;background:none;color:var(--tx);cursor:pointer;text-align:left;padding:4px 2px;font-size:13px')}>
          <span style={css('color:var(--mu);transition:transform .2s;transform:rotate(' + (auf ? '90deg' : '0deg') + ')')}>▸</span>
          <b style={css('flex:0 0 auto')}>Ziel</b>
          <span style={css('flex:1 1 0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--mu);font-size:12.5px')}>
            {ziel.vorhanden ? kurz : 'noch nicht festgehalten'}
          </span>
        </button>
      </div>
      {auf && (
        <div style={css('padding:6px 4px 2px;font-size:12.5px;line-height:1.55;overflow-wrap:anywhere')}>
          {ziel.vorhanden
            ? <Markdown text={ziel.text} />
            : <span style={css(klein)}>Das Projekt hat noch keine Datei <code>plan/ziel.md</code>. Anlegen und ändern darf sie nur Chris.</span>}
        </div>
      )}
    </div>
  );
}

function Treffer({ liste, aufEintrag }: { liste: StandEintrag[]; aufEintrag: (id: string) => void }) {
  return (
    <div style={css('display:flex;flex-direction:column;gap:4px;margin-top:6px')}>
      {liste.slice(0, 6).map((e) => {
        const z = zustandVon(e);
        return (
          <button key={e.id} onClick={() => aufEintrag(e.id)}
            style={css('text-align:left;display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px solid var(--bd);border-radius:9px;background:var(--pan2);color:var(--tx);cursor:pointer;font-size:12.5px')}>
            <span style={css('color:' + z.c)}>•</span>
            <span style={css('flex:1 1 0;min-width:0;overflow-wrap:anywhere')}>{e.titel}</span>
            <span style={css('font-size:10.5px;color:var(--mu);white-space:nowrap')}>{z.t}</span>
          </button>
        );
      })}
    </div>
  );
}

function AntwortKasten({ antwort, onRueckgaengig, onAntwortZu, aufEintrag }: {
  antwort: Antwort; onRueckgaengig: () => void; onAntwortZu: () => void; aufEintrag: (id: string) => void;
}) {
  const d = antwort.deutung;
  const gemacht = !!(antwort.eintrag || antwort.eingang);
  return (
    <div role="status" style={css('border:1px solid ' + (gemacht ? 'var(--bd)' : 'var(--bd)') + ';border-radius:12px;background:var(--pan);padding:10px 12px;display:flex;flex-direction:column;gap:4px')}>
      <div style={css('display:flex;align-items:flex-start;gap:8px')}>
        <div style={css('flex:1 1 0;min-width:0;font-size:12.5px;line-height:1.55;overflow-wrap:anywhere')}>
          <div style={css('color:var(--mu);font-size:11.5px')}>{deutungSatz(d)}</div>
          {antwort.grund && <div style={css('margin-top:2px')}>{antwort.grund}</div>}
          {antwort.eintrag && (
            <button onClick={() => aufEintrag(antwort.eintrag!.id)}
              style={css('margin-top:5px;text-align:left;border:0;background:none;padding:0;color:var(--acc);cursor:pointer;font-size:12.5px;text-decoration:underline')}>
              {antwort.eintrag.titel}
            </button>
          )}
          {antwort.antwort && <Treffer liste={antwort.antwort} aufEintrag={aufEintrag} />}
        </div>
        <button onClick={onAntwortZu} aria-label="Antwort schließen" title="Schließen"
          style={css('flex:0 0 auto;width:24px;height:24px;border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);cursor:pointer;line-height:1')}>×</button>
      </div>
      {gemacht && <button onClick={onRueckgaengig} style={css('align-self:flex-start;' + knopf + 'height:26px;padding:0 10px;font-size:11.5px;color:var(--mu)')}>Rückgängig</button>}
    </div>
  );
}

export function StandKopf({ ziel, beschaeftigt, antwort, onSenden, onRueckgaengig, onAntwortZu, aufEintrag }: Props) {
  const [text, setText] = useState('');
  const los = () => {
    const t = text.trim(); if (!t || beschaeftigt) return;
    setText(''); onSenden(t);
  };
  return (
    <div style={css('display:flex;flex-direction:column;gap:10px')}>
      <Zielzeile ziel={ziel} />
      <div style={css('display:flex;gap:8px;align-items:center')}>
        <input
          value={text}
          onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); los(); } }}
          placeholder="Idee, Frage oder Auftrag"
          aria-label="Idee, Frage oder Auftrag"
          style={css('flex:1 1 0;min-width:0;background:var(--bg);border:1px solid var(--bd);border-radius:9px;padding:8px 11px;color:var(--tx);font-size:13px')}
        />
        <button onClick={los} disabled={beschaeftigt || !text.trim()} style={css(haupt + (beschaeftigt || !text.trim() ? 'opacity:.55;cursor:default;' : ''))}>
          {beschaeftigt ? 'Liest …' : 'Senden'}
        </button>
      </div>
      {antwort && <AntwortKasten antwort={antwort} onRueckgaengig={onRueckgaengig} onAntwortZu={onAntwortZu} aufEintrag={aufEintrag} />}
    </div>
  );
}
