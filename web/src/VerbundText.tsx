// Kurze Beschreibung eines Verbunds (Sammelkopf eines aufgeteilten Vorhabens) und sein Leitziel:
// eine Zeile unter dem Titel, damit man in der Liste sofort sieht, worum es in allen Teilen zusammen geht,
// und darunter auf Wunsch das gemeinsame Ziel, auf das alle Scheiben zulaufen. Anklicken ändert den Text.
// Reine Anzeige und Tastaturbedienung; gespeichert wird über den Aufrufer (PATCH am Sammelkopf).
import { useEffect, useRef, useState } from 'react';
import { css } from './css';

type Props = {
  kurz: string;
  leitziel?: string;
  onSave: (text: string) => void | Promise<unknown>;
  onSaveLeitziel?: (text: string) => void | Promise<unknown>;
  onEdit?: (an: boolean) => void; // meldet dem Aufrufer, dass gerade getippt wird (dort pausiert das Ziehen)
};

// Eine bearbeitbare Zeile: Klick öffnet das Feld, Enter sichert, Escape verwirft. Mehrzeilig nur, wenn `zeilen` > 1.
function Zeile({ wert, platzhalter, aria, max, zeilen = 1, onSave, onEdit }: { wert: string; platzhalter: string; aria: string; max: number; zeilen?: number; onSave: (t: string) => void | Promise<unknown>; onEdit?: (an: boolean) => void }) {
  const [text, setText] = useState(wert);
  const [offen, setOffen] = useState(false);
  const [hover, setHover] = useState(false);
  const feld = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => { if (!offen) setText(wert); }, [wert, offen]);
  useEffect(() => { if (offen) { feld.current?.focus(); feld.current?.select(); } }, [offen]);

  const beginnen = () => { setOffen(true); onEdit?.(true); };
  const sichern = () => {
    const t = text.trim().replace(/\s+/g, ' ');
    setOffen(false); onEdit?.(false);
    if (t !== (wert || '').trim()) void onSave(t);
  };
  const abbrechen = () => { setText(wert); setOffen(false); onEdit?.(false); };

  if (offen) {
    const st = 'box-sizing:border-box;width:100%;padding:2px 6px;border:1px solid var(--acc);border-radius:6px;background:var(--bg);color:var(--tx);font-size:11.5px;font-family:inherit;line-height:1.4';
    const gemeinsam = {
      ref: (e: any) => { feld.current = e; }, value: text, maxLength: max, 'aria-label': aria, placeholder: platzhalter, draggable: false,
      onChange: (e: any) => setText(e.target.value), onBlur: sichern,
      onMouseDown: (e: any) => e.stopPropagation(), onDragStart: (e: any) => e.preventDefault(),
      onKeyDown: (e: any) => {
        e.stopPropagation();
        if (e.key === 'Enter' && (zeilen === 1 || e.ctrlKey || e.metaKey)) { e.preventDefault(); sichern(); }
        else if (e.key === 'Escape') { e.preventDefault(); abbrechen(); }
      },
    };
    return zeilen > 1 ? <textarea {...gemeinsam} rows={zeilen} style={css(st + ';resize:vertical')} /> : <input {...gemeinsam} style={css(st)} />;
  }

  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onMouseDown={(e) => e.stopPropagation()}
      onDragStart={(e) => e.preventDefault()} style={css('display:flex;align-items:flex-start;gap:6px;min-width:0')}>
      {wert
        ? <span onClick={beginnen} title={wert + ' · anklicken zum Ändern'}
          style={css('flex:1 1 0;min-width:0;font-size:11.5px;line-height:1.4;color:var(--mu);cursor:pointer;overflow-wrap:anywhere')}>{wert}</span>
        : <span onClick={beginnen} title={platzhalter}
          style={css('flex:1 1 0;min-width:0;font-size:11.5px;line-height:1.4;color:var(--mu);cursor:pointer;font-style:italic;overflow-wrap:anywhere;opacity:' + (hover ? '.9' : '.55'))}>{platzhalter}</span>}
      <button onClick={(e) => { e.stopPropagation(); beginnen(); }} aria-label={aria} title={wert ? aria : platzhalter}
        style={css('flex:0 0 auto;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:11px;padding:0 2px;line-height:1;' + (hover ? '' : 'opacity:.4'))}>✎</button>
    </div>
  );
}

export function VerbundText({ kurz, leitziel = '', onSave, onSaveLeitziel, onEdit }: Props) {
  // Das Leitziel steht unter der Kurzzeile, sobald es eines gibt. Fehlt es, erscheint der Platz dafür erst beim
  // Überfahren, damit die Liste ruhig bleibt und man es trotzdem nachtragen kann.
  const [hover, setHover] = useState(false);
  const zeigeLeit = !!onSaveLeitziel && (!!leitziel || hover);
  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={css('display:flex;flex-direction:column;gap:3px;min-width:0')}>
      <Zeile wert={kurz} max={300} aria="Kurze Beschreibung des Verbunds" platzhalter="In einem Satz: worum geht es in diesem Verbund?"
        onSave={onSave} onEdit={onEdit} />
      {zeigeLeit && (
        <div style={css('display:flex;align-items:flex-start;gap:5px;min-width:0')}>
          <span style={css('flex:0 0 auto;font-size:10px;letter-spacing:.03em;text-transform:uppercase;color:var(--mu);padding-top:2px')}>Leitziel</span>
          <div style={css('flex:1 1 0;min-width:0')}>
            <Zeile wert={leitziel} max={600} zeilen={3} aria="Leitziel des Verbunds" platzhalter="Wohin der ganze Verbund will: was danach am Gerät möglich ist"
              onSave={onSaveLeitziel!} onEdit={onEdit} />
          </div>
        </div>
      )}
      {!onSaveLeitziel && leitziel && (
        <div style={css('font-size:11.5px;line-height:1.4;color:var(--mu);overflow-wrap:anywhere')}>Leitziel: {leitziel}</div>
      )}
    </div>
  );
}
