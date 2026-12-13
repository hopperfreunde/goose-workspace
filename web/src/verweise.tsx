// Verweise im Text (Schritt S6): «Nr. 67» und Pfade auf .md Dateien werden zu Chips.
// Ein Klick meldet nur das Ziel über ein Fensterereignis; was dann aufgeht (Leser, Vorhabenkarte),
// entscheidet der Workspace an einer Stelle (oeffneLeser im Seitenbereich). Deshalb braucht der Text selbst kein Wissen über die Route.
import React from 'react';
import { css } from './css';

const mono = "font-family:'JetBrains Mono',monospace;";

// Das Projekt, zu dem der gerade gelesene Text gehört. Setzt der Chat und der Reiter Slices.
let projekt: string | null = null;
export function setzeProjekt(id: string | null) { projekt = id && id !== 'loose' ? id : null; }
export function aktuellesProjekt() { return projekt; }

export function oeffneVerweis(art: 'vorhaben' | 'doc', wert: string, projektId?: string | null) {
  const pid = projektId === undefined ? projekt : projektId;
  try { window.dispatchEvent(new CustomEvent('webui-verweis', { detail: { art, wert, projekt: pid } })); } catch { /* ohne Fenster kein Verweis */ }
}

// Nr. 67 · Nr.67 · plan/konzepte/umbau-fahrplan.md · PLAN.md
const MUSTER = /(?<![\w/.\\])(Nr\.\s*\d{1,4})(?!\d)|((?:[\w.\-]+\/)*[\w.\-]+\.md)(?![\w.])/g;

function Chip({ art, wert, label }: { art: 'vorhaben' | 'doc'; wert: string; label: string }) {
  const titel = art === 'vorhaben' ? 'Die Vorhabenkarte öffnen' : 'Die Datei im Leser öffnen';
  return (
    <button type="button" onClick={() => oeffneVerweis(art, wert)} title={titel} aria-label={label + ' öffnen'}
      style={css('display:inline;border:1px solid var(--bd);border-radius:6px;background:color-mix(in srgb,var(--acc) 10%,transparent);color:var(--tx);padding:0 5px;margin:0 1px;font-size:inherit;line-height:1.4;cursor:pointer;' + mono)}>{label}</button>
  );
}

// Gibt die Teile mit Chips zurück oder null, wenn der Text keinen Verweis enthält. Aufrufer lassen
// den Text dann unverändert, damit sich an der Darstellung nichts ändert.
export function mitVerweisen(text: string): React.ReactNode[] | null {
  if (!/Nr\.\s*\d|\.md/i.test(text)) return null;
  const re = new RegExp(MUSTER.source, 'g');
  const teile: React.ReactNode[] = [];
  let pos = 0; let m: RegExpExecArray | null; let n = 0; let treffer = 0;
  while ((m = re.exec(text)) !== null) {
    if (!m[0]) { re.lastIndex++; continue; }
    if (m.index > pos) teile.push(<React.Fragment key={'v' + n++}>{text.slice(pos, m.index)}</React.Fragment>);
    const nr = m[1] ? m[1].replace(/\s+/g, ' ') : '';
    const pfad = m[2] || '';
    teile.push(<Chip key={'c' + n++} art={nr ? 'vorhaben' : 'doc'} wert={nr || pfad} label={nr || pfad} />);
    pos = m.index + m[0].length; treffer++;
  }
  if (!treffer) return null;
  if (pos < text.length) teile.push(<React.Fragment key={'v' + n}>{text.slice(pos)}</React.Fragment>);
  return teile;
}
