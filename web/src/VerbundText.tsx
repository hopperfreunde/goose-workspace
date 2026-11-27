// Kurze Beschreibung eines Verbunds (Sammelkopf eines aufgeteilten Vorhabens): eine Zeile unter dem Titel,
// damit man in der Liste sofort sieht, worum es in allen Teilen zusammen geht. Anklicken ändert den Text.
// Reine Anzeige und Tastaturbedienung; gespeichert wird über den Aufrufer (PATCH am Sammelkopf).
import { useEffect, useRef, useState } from 'react';
import { css } from './css';

type Props = {
  kurz: string;
  onSave: (text: string) => void | Promise<unknown>;
  onEdit?: (an: boolean) => void; // meldet dem Aufrufer, dass gerade getippt wird (dort pausiert das Ziehen)
};

export function VerbundText({ kurz, onSave, onEdit }: Props) {
  const [text, setText] = useState(kurz);
  const [offen, setOffen] = useState(false);
  const [hover, setHover] = useState(false);
  const feld = useRef<HTMLInputElement | null>(null);

  useEffect(() => { if (!offen) setText(kurz); }, [kurz, offen]);
  useEffect(() => { if (offen) { feld.current?.focus(); feld.current?.select(); } }, [offen]);

  const beginnen = () => { setOffen(true); onEdit?.(true); };
  const sichern = () => {
    const t = text.trim().replace(/\s+/g, ' ');
    setOffen(false); onEdit?.(false);
    if (t !== (kurz || '').trim()) void onSave(t);
  };
  const abbrechen = () => { setText(kurz); setOffen(false); onEdit?.(false); };

  if (offen) return (
    <input ref={feld} value={text} maxLength={300} aria-label="Kurze Beschreibung des Verbunds"
      placeholder="In einem Satz: worum geht es in diesem Verbund?"
      onChange={(e) => setText(e.target.value)} onBlur={sichern} draggable={false}
      onMouseDown={(e) => e.stopPropagation()} onDragStart={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); sichern(); }
        else if (e.key === 'Escape') { e.preventDefault(); abbrechen(); }
      }}
      style={css('box-sizing:border-box;width:100%;padding:2px 6px;border:1px solid var(--acc);border-radius:6px;background:var(--bg);color:var(--tx);font-size:11.5px;font-family:inherit')} />
  );

  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onMouseDown={(e) => e.stopPropagation()}
      onDragStart={(e) => e.preventDefault()} style={css('display:flex;align-items:center;gap:6px;min-width:0')}>
      {kurz
        ? <span onClick={beginnen} title={kurz + ' · anklicken zum Ändern'}
          style={css('flex:1 1 0;min-width:0;font-size:11.5px;line-height:1.4;color:var(--mu);cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{kurz}</span>
        : <span onClick={beginnen} title="In einem Satz sagen, worum es in diesem Verbund geht"
          style={css('flex:1 1 0;min-width:0;font-size:11.5px;line-height:1.4;color:var(--mu);cursor:pointer;opacity:' + (hover ? '.9' : '.6') + ';font-style:italic;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Worum geht es in diesem Verbund?</span>}
      <button onClick={(e) => { e.stopPropagation(); beginnen(); }} aria-label="Kurze Beschreibung des Verbunds ändern"
        title={kurz ? 'Kurze Beschreibung ändern' : 'Kurze Beschreibung eintragen'}
        style={css('flex:0 0 auto;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:11px;padding:0 2px;line-height:1;' + (hover ? '' : 'opacity:.4'))}>✎</button>
    </div>
  );
}
