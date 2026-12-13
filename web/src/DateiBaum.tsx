// Baum des Projektordners für den Reiter Dateien: Verbindungslinien je Ebene, Ordner- und Dateisymbole
// nach Art der Datei, Anzahl der Dateien im Ordner und Änderungsmarken. Nur Darstellung, keine Daten.
import React from 'react';
import { css } from './css';
import { form, FARBE, type Form } from './dateiArten';

export type Knoten = { name: string; path: string; dir: boolean; kids: Knoten[] };
export type Marke = 'A' | 'M' | 'D' | 'R';

const mono = "font-family:'JetBrains Mono',monospace;";
export const MARKE: Record<Marke, { t: string; c: string; tip: string }> = {
  A: { t: 'A', c: 'var(--ok)', tip: 'neu' }, M: { t: 'M', c: 'var(--warn)', tip: 'geändert' },
  D: { t: 'D', c: 'var(--err)', tip: 'gelöscht' }, R: { t: 'R', c: 'var(--acc)', tip: 'umbenannt' },
};

function Symbol({ form: f, farbe, offen }: { form: Form; farbe: string; offen?: boolean }) {
  const g = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: farbe, strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, style: { flex: '0 0 auto' } };
  if (f === 'ordner') return offen ? <svg {...g}><path d="M3 7h6l2 2h10v3H3z" /><path d="M3 12h17l-2 8H5z" /></svg> : <svg {...g}><path d="M3 6h6l2 2h10v11H3z" /></svg>;
  if (f === 'bild') return <svg {...g}><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="M4 17l5-5 4 4 2.5-2.5L20 17" /></svg>;
  if (f === 'video') return <svg {...g}><rect x="3" y="6" width="12" height="12" rx="2" /><path d="M15 11l5-3v8l-5-3z" /></svg>;
  if (f === 'audio') return <svg {...g}><path d="M9 17V6l10-2v11" /><circle cx="6.5" cy="17.5" r="2.5" /><circle cx="16.5" cy="15.5" r="2.5" /></svg>;
  if (f === 'pdf') return <svg {...g}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 14h1.5a1.5 1.5 0 010 3H9v-3zm0 0v5" /></svg>;
  if (f === 'md') return <svg {...g}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h4" /></svg>;
  if (f === 'code') return <svg {...g}><path d="M9 8l-4 4 4 4M15 8l4 4-4 4" /></svg>;
  if (f === 'daten') return <svg {...g}><path d="M8 4c-2 2-2 4 0 8-2 4-2 6 0 8M16 4c2 2 2 4 0 8 2 4 2 6 0 8" /></svg>;
  if (f === 'archiv') return <svg {...g}><path d="M3 7h18v4H3z" /><path d="M5 11v9h14v-9" /><path d="M10 15h4" /></svg>;
  return <svg {...g}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></svg>;
}

function zaehle(k: Knoten): number { return k.dir ? k.kids.reduce((s, x) => s + zaehle(x), 0) : 1; }

export function DateiBaum({ baum, offen, allesOffen, marken, sel, onOrdner, onDatei }: {
  baum: Knoten[];
  offen: Record<string, boolean>;
  allesOffen: boolean;
  marken: Record<string, Marke>;
  sel: string;
  onOrdner: (p: string) => void;
  onDatei: (p: string) => void;
}) {
  const hatMarke = (p: string) => Object.keys(marken).some((c) => c.startsWith(p + '/'));
  const linien = (tiefe: number) => Array.from({ length: tiefe }).map((_, i) => (
    <span key={i} aria-hidden="true" style={css('position:absolute;top:0;bottom:0;width:1px;background:var(--mu);opacity:.45;left:' + (15 + i * 15) + 'px')} />
  ));

  const zeile = (n: Knoten, tiefe: number): React.ReactNode => {
    const einzug = 8 + tiefe * 15;
    const basis = 'position:relative;display:flex;align-items:center;gap:6px;border-radius:6px;' + mono + 'font-size:12.5px;padding:3px 8px 3px ' + einzug + 'px;cursor:pointer;';
    if (n.dir) {
      const auf = allesOffen || !!offen[n.path];
      const zahl = zaehle(n);
      return (
        <React.Fragment key={n.path}>
          <div className="dateiZeile" role="button" tabIndex={0} aria-expanded={auf} onClick={() => onOrdner(n.path)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOrdner(n.path); } }}
            style={css(basis)}>
            {linien(tiefe)}
            <span style={css('width:9px;color:var(--mu);font-size:10px;flex:0 0 auto')}>{auf ? '▾' : '▸'}</span>
            <Symbol form="ordner" farbe={FARBE.ordner} offen={auf} />
            <span style={css('flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500')}>{n.name}</span>
            <span style={css('flex:0 0 auto;font-size:11px;color:var(--mu);opacity:.75')}>{zahl}</span>
            {hatMarke(n.path) && <span title="enthält Änderungen" style={css('width:6px;height:6px;border-radius:50%;background:var(--warn);flex:0 0 auto')} />}
          </div>
          {auf && n.kids.map((k) => zeile(k, tiefe + 1))}
        </React.Fragment>
      );
    }
    const f = form(n.name);
    const marke = marken[n.path] ? MARKE[marken[n.path]] : null;
    const an = sel === n.path;
    return (
      <div key={n.path} className="dateiZeile" role="button" tabIndex={0} onClick={() => onDatei(n.path)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDatei(n.path); } }}
        title={n.path}
        style={css(basis + (an ? 'background:var(--pan2);' : ''))}>
        {linien(tiefe)}
        <span style={css('width:9px;flex:0 0 auto')} />
        <Symbol form={f} farbe={FARBE[f]} />
        <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' + (marken[n.path] === 'D' ? ';text-decoration:line-through;color:var(--mu)' : ''))}>{n.name}</span>
        {marke && <span title={marke.tip} style={css('flex:0 0 auto;font-size:11px;font-weight:600;color:' + marke.c)}>{marke.t}</span>}
      </div>
    );
  };

  return <div style={css('display:flex;flex-direction:column')}>{baum.map((n) => zeile(n, 0))}</div>;
}

// Dateibaum aus einer Liste von Pfaden. Ordner stehen vor Dateien, beide alphabetisch.
export function baue(pfade: string[]): Knoten[] {
  const wurzel: Knoten = { name: '', path: '', dir: true, kids: [] };
  for (const p of pfade) {
    let cur = wurzel; const teile = p.split('/');
    teile.forEach((s, i) => {
      const pfad = teile.slice(0, i + 1).join('/'); const letzte = i === teile.length - 1;
      let n = cur.kids.find((k) => k.name === s && k.dir === !letzte);
      if (!n) { n = { name: s, path: pfad, dir: !letzte, kids: [] }; cur.kids.push(n); }
      cur = n;
    });
  }
  const sortiere = (n: Knoten) => { n.kids.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1)); n.kids.forEach(sortiere); };
  sortiere(wurzel);
  return wurzel.kids;
}
