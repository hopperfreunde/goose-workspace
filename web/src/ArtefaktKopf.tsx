// Die Kopfleiste der Leinwand: Titel, Fassungen und die wenigen Befehle, die immer erreichbar sein sollen.
// Sie liegt getrennt, damit ArtefaktPanel.tsx überschaubar bleibt.
import React from 'react';
import { css } from './css';
import { knopf as btn, chip } from './artefaktStil';


export type KopfProps = {
  titel: string;
  art: string;
  anzahl: number;
  fassungen: number[];
  nr: number;
  // Gesetzt, wenn die Vorschau aus der Bibliothek kommt: dann führt „Zurück“ in den eigenen Chat.
  fremdAus: string | null;
  gesammelt: number;
  vorhaben: 'ruhe' | 'laeuft' | 'fertig';
  vorhabenMoeglich: boolean;
  schmal: boolean;
  schublade: boolean;
  onFassung: (nr: number) => void;
  onNeu: () => void;
  onKopieren: () => void;
  onTab: () => void;
  onVorhaben: () => void;
  onZurueck: () => void;
  onBibliothek: () => void;
  onChat: () => void;
  // Das Ausgabemenü (PDF, PNG, PowerPoint) reicht die Leinwand herein; die Kopfleiste kennt nur seinen Platz.
  ausgabe?: React.ReactNode;
  // Eigenes Whiteboard öffnen: eine freie Fläche für Skizzen, unabhängig von dieser Vorschau.
  onBoard?: () => void;
  onInDenChat: () => void;
  onClose?: () => void;
};

export function ArtefaktKopf(p: KopfProps) {
  return (
    <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--bd);background:var(--pan)')}>
      <div style={css('flex:1 1 140px;min-width:0')}>
        <div style={css('font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{p.titel}</div>
        <div style={css('font-size:11px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>
          {(p.art === 'react' ? 'React' : p.art === 'slides' || p.art === 'folien' ? 'Folien' : p.art === 'board' ? 'Whiteboard' : 'HTML') + ' · ' + p.anzahl + (p.anzahl === 1 ? ' Fassung' : ' Fassungen')
            + (p.fremdAus ? ' · aus der Bibliothek: ' + p.fremdAus : '')}
        </div>
      </div>
      {p.fremdAus && <button onClick={p.onZurueck} title="Zurück zu den Vorschauen dieses Chats" style={css(btn)}>Zurück</button>}
      <button onClick={p.onBibliothek} title="Alle Vorschauen aus allen Chats ansehen" style={css(btn)}>Bibliothek</button>
      {p.onBoard && <button onClick={p.onBoard} title="Ein eigenes Whiteboard öffnen: Formen, Zettel, Pfeile, Bereiche" style={css(btn)}>Board</button>}
      {p.fassungen.map((nr) => (
        <button key={nr} onClick={() => p.onFassung(nr)} aria-pressed={nr === p.nr} title={'Fassung ' + nr + ' zeigen'} style={css(chip(nr === p.nr))}>v{nr}</button>
      ))}
      {p.ausgabe}
      <button onClick={p.onNeu} title="Neu laden" style={css(btn)}>Neu laden</button>
      <button onClick={p.onKopieren} title="Quelltext in die Zwischenablage" style={css(btn)}>Quelltext</button>
      <button onClick={p.onTab} title="In einem eigenen Tab öffnen. Dort gilt die Abschottung des Rahmens nicht: nur zum Prüfen eigener Vorschauen." style={css(btn)}>Neuer Tab</button>
      <button onClick={p.onVorhaben} disabled={p.vorhaben === 'laeuft' || !p.vorhabenMoeglich}
        title={p.vorhabenMoeglich ? 'Dieses Artefakt als Vorhaben in die Liste des Projekts eintragen' : 'Nur für Vorschauen aus einem Projektchat'}
        style={css(btn + (p.vorhabenMoeglich ? '' : 'opacity:.5;'))}>{p.vorhaben === 'laeuft' ? 'Wird eingetragen …' : p.vorhaben === 'fertig' ? 'Eingetragen' : 'Vorhaben'}</button>
      {p.schmal && <button onClick={p.onChat} aria-pressed={p.schublade} title="Chat als Schublade zeigen" style={css(btn)}>Chat</button>}
      {p.onClose && <button onClick={p.onClose} aria-label="Leinwand schließen" title="Schließen" style={css('width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>}
      <button onClick={p.onInDenChat} disabled={p.gesammelt === 0}
        title={p.gesammelt ? 'Markierungen, Feinjustierung, Texte und Bausteine als Auftrag in die Eingabe legen' : 'Noch nichts gesammelt'}
        style={css('height:28px;padding:0 12px;border:1px solid var(--acc);border-radius:8px;background:' + (p.gesammelt ? 'var(--acc)' : 'transparent') + ';color:' + (p.gesammelt ? 'var(--onacc)' : 'var(--acc)') + ';cursor:' + (p.gesammelt ? 'pointer' : 'not-allowed') + ';font-size:12px;' + (p.gesammelt ? '' : 'opacity:.5;'))}>
        {'In den Chat' + (p.gesammelt ? ' · ' + p.gesammelt : '')}
      </button>
    </div>
  );
}
