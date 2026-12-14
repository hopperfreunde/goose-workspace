// Die Bedienleiste des Whiteboards und die Ebenenliste. Sie liegen getrennt, damit die Fläche
// (ArtefaktBoard.tsx) überschaubar bleibt.
import React from 'react';
import { css } from './css';
import { ARTEN, beschreibe, type BoardArt, type BoardElement, type BoardStand } from './artefaktBoardDaten';
import { AUFRAEUMEN } from './artefaktBoardAuftrag';

export type BoardWerkzeug = 'zeiger' | 'hand' | 'ausschnitt' | BoardArt;
export type { BoardStand };

const knopf = 'height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const chip = (an: boolean) => 'height:28px;padding:0 9px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;';

export type KopfProps = {
  titel: string;
  werkzeug: BoardWerkzeug;
  zoom: number;
  stand: BoardStand;
  undoTiefe: number;
  onWerkzeug: (w: BoardWerkzeug) => void;
  onZoom: (faktor: number) => void;
  onPassend: () => void;
  onUndo: () => void;
  onSichern: () => void;
  onFassung: () => void;
  // Der Zusatz ist für «Skizze aufräumen» gedacht; «In den Chat» ruft ohne Zusatz.
  onAuftrag: (zusatz?: string) => void;
  onFolien?: () => void;
  // Anzahl der Freihandstriche: nur dann erscheint der Knopf zum Aufräumen.
  striche?: number;
  onSchliessen?: () => void;
};

const STAND: Record<BoardStand, string> = {
  ruhe: 'gespeichert', speichert: 'sichert …', gesichert: 'gespeichert', fehler: 'nicht gespeichert',
};

export function ArtefaktBoardKopf(p: KopfProps) {
  return (
    <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--bd);background:var(--pan)')}>
      <div style={css('flex:1 1 150px;min-width:0')}>
        <div style={css('font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{p.titel}</div>
        <div style={css('font-size:11px;color:' + (p.stand === 'fehler' ? 'var(--err)' : 'var(--mu)') + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Whiteboard · {STAND[p.stand]}</div>
      </div>
      <button onClick={() => p.onWerkzeug('zeiger')} aria-pressed={p.werkzeug === 'zeiger'} title="Zeiger (V): auswählen und verschieben" style={css(chip(p.werkzeug === 'zeiger'))}>Zeiger</button>
      <button onClick={() => p.onWerkzeug('hand')} aria-pressed={p.werkzeug === 'hand'} title="Hand (H): Fläche schieben" style={css(chip(p.werkzeug === 'hand'))}>Hand</button>
      <button onClick={() => p.onWerkzeug('ausschnitt')} aria-pressed={p.werkzeug === 'ausschnitt'} title="Ausschnitt (A): einen Bereich aufziehen und dazu fragen" style={css(chip(p.werkzeug === 'ausschnitt'))}>Ausschnitt</button>
      <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
      {ARTEN.map((a) => (
        <button key={a.key} onClick={() => p.onWerkzeug(a.key)} aria-pressed={p.werkzeug === a.key}
          title={a.name + ' (' + a.taste.toUpperCase() + ')'} style={css(chip(p.werkzeug === a.key))}>{a.name}</button>
      ))}
      <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
      <button onClick={() => p.onZoom(1 / 1.15)} aria-label="Kleiner" title="Kleiner" style={css(knopf)}>−</button>
      <button onClick={() => p.onZoom(0)} title="Alles ins Bild holen" style={css(knopf + 'min-width:48px;')}>{Math.round(p.zoom * 100)} %</button>
      <button onClick={() => p.onZoom(1.15)} aria-label="Größer" title="Größer" style={css(knopf)}>+</button>
      <button onClick={p.onPassend} title="Alles ins Bild holen" style={css(knopf)}>Passend</button>
      <button onClick={p.onUndo} disabled={p.undoTiefe === 0} title="Letzten Schritt zurücknehmen (Strg und Z)"
        style={css(knopf + (p.undoTiefe ? '' : 'opacity:.45;cursor:not-allowed;'))}>Zurück</button>
      <button onClick={p.onSichern} title="Jetzt speichern" style={css(knopf)}>Sichern</button>
      <button onClick={p.onFassung} title="Eine neue Fassung anlegen, die alte bleibt erhalten" style={css(knopf)}>Fassung</button>
      <button onClick={() => p.onAuftrag()} title="Das Board als Auftrag in die Eingabe des Chats legen" style={css(knopf)}>In den Chat</button>
      <button onClick={() => p.onFolien?.()} title="Aus dem Board eine Präsentation machen lassen" style={css(knopf)}>Als Folien</button>
      {(p.striche || 0) > 0 && (
        <button onClick={() => p.onAuftrag(AUFRAEUMEN)} title="Die Striche als Skizze in den Chat geben und daraus einen sauberen Entwurf machen"
          style={css(knopf + 'border-color:var(--acc);')}>Skizze aufräumen</button>
      )}
      {p.onSchliessen && <button onClick={p.onSchliessen} aria-label="Whiteboard schließen" title="Schließen" style={css('width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>}
    </div>
  );
}

export type EbenenProps = {
  elemente: BoardElement[];
  gewaehlt: string;
  onWaehlen: (id: string) => void;
  onHoch: (id: string) => void;
  onRunter: (id: string) => void;
  onWeg: (id: string) => void;
  onDoppel: (el: BoardElement) => void;
};

// Die Ebenenliste: oben steht, was vorne liegt. Deshalb läuft die Anzeige gegen die Zeichenreihenfolge.
export function BoardEbenen(p: EbenenProps) {
  const liste = p.elemente.slice().reverse();
  return (
    <div style={css('width:184px;flex:0 0 auto;display:flex;flex-direction:column;border-left:1px solid var(--bd);background:var(--pan);min-height:0')}>
      <div style={css('padding:6px 9px;border-bottom:1px solid var(--bd);font-size:12px;font-weight:600')}>Ebenen</div>
      <div style={css('flex:1 1 0;overflow:auto;padding:6px;display:flex;flex-direction:column;gap:4px')}>
        {liste.length === 0 && <div style={css('padding:6px;font-size:11.5px;color:var(--mu);line-height:1.45')}>Noch nichts auf dem Board. Wähle oben ein Werkzeug und ziehe auf die Fläche.</div>}
        {liste.map((el) => (
          <div key={el.id} onClick={() => p.onWaehlen(el.id)} style={css('display:flex;align-items:center;gap:3px;padding:4px 5px;border:1px solid ' + (p.gewaehlt === el.id ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:var(--bg);cursor:pointer')}>
            <button onClick={(e) => { e.stopPropagation(); p.onDoppel(el); }} title="Beschriftung ändern"
              style={css('flex:1 1 0;min-width:0;text-align:left;border:0;background:transparent;color:var(--tx);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:text;padding:0')}>{beschreibe(el)}</button>
            <button onClick={(e) => { e.stopPropagation(); p.onHoch(el.id); }} title="Eine Ebene nach vorn" style={css('width:18px;height:20px;border:0;border-radius:5px;background:transparent;color:var(--mu);cursor:pointer;font-size:11px;padding:0')}>↑</button>
            <button onClick={(e) => { e.stopPropagation(); p.onRunter(el.id); }} title="Eine Ebene nach hinten" style={css('width:18px;height:20px;border:0;border-radius:5px;background:transparent;color:var(--mu);cursor:pointer;font-size:11px;padding:0')}>↓</button>
            <button onClick={(e) => { e.stopPropagation(); p.onWeg(el.id); }} aria-label="Element entfernen" title="Entfernen" style={css('width:18px;height:20px;border:0;border-radius:5px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px;padding:0')}>×</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Die Merkregel unter dem Board: kurz, damit sie nicht stört.
export const BOARD_HILFE = 'Werkzeug wählen und auf die Fläche ziehen. Doppelklick ändert den Text, Entf löscht, Strg+Z nimmt zurück.';
