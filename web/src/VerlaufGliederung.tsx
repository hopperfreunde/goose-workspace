// Arbeitsverlauf als gegliedertes Log (Schritt S7).
// Der Lauf schreibt weiter freien Text; jedes Ereignis bringt ein paar Felder mit (Vorhaben, Phase, Paket,
// Status, Kennzahlen). Daraus wird hier eine Kopfkarte je Vorhaben, darunter einklappbare Phasen mit
// Zeitspalte, Statuslinie und Kapseln. Einträge ohne Felder (alte Läufe) erscheinen wie bisher.
import React from 'react';
import { css } from './css';
import { Markdown } from './Markdown';
import { oeffneVerweis } from './verweise';
import type { Item, VerlaufMeta } from './transcriptModel';

const mono = "font-family:'JetBrains Mono',monospace;";
const PHASEN = ['Auftrag', 'Planung', 'Umsetzung', 'Prüfung', 'Ergebnis'];
const FARBE: Record<string, string> = { ok: 'var(--ok)', run: 'var(--acc)', wait: 'var(--warn)', fail: 'var(--err)', info: 'var(--mu)' };
const WORD: Record<string, string> = { ok: 'erledigt', run: 'läuft', wait: 'wartet', fail: 'Fehler', info: 'Hinweis' };
const farbe = (st?: string) => FARBE[st || 'info'] || 'var(--mu)';
const uhr = (ts?: number) => (ts ? new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const dauer = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' min'; };
const metaVon = (it: Item) => ((it as any).meta || null) as VerlaufMeta | null;

type Zeile = { it: Item & { text: string }; m: VerlaufMeta | null; ts: number };
type Gruppe = { key: string; vorhaben: string | null; zeilen: Zeile[]; status: string; von: number; bis: number };

// Text ohne die technische Angabe, die schon in den Kapseln steht
function sichtbar(text: string, m: VerlaufMeta | null) {
  let t = text.replace(/^\s*\n/, '');
  if (m?.roh && t.includes(m.roh)) t = t.replace(m.roh, '').replace(/[ \t]+$/, '');
  return t.trim();
}

function Kapseln({ m }: { m: VerlaufMeta }) {
  if (!m.kennzahlen?.length) return null;
  return (
    <div style={css('display:flex;flex-wrap:wrap;gap:4px 6px;margin-top:5px')}>
      {m.kennzahlen.map(([k, w], i) => (
        <span key={k + i} title={k} style={css(mono + 'font-size:11px;color:var(--tx);border:1px solid var(--bd);border-radius:999px;padding:0 8px;background:var(--pan)')}>
          <span style={css('color:var(--mu)')}>{k}</span> {w}
        </span>
      ))}
    </div>
  );
}

function Zeile1({ z, onCopy }: { z: Zeile; onCopy: (t: string) => void }) {
  const st = z.m?.status || 'info';
  const t = sichtbar(z.it.text, z.m);
  return (
    <div style={css('display:grid;grid-template-columns:62px 16px minmax(0,1fr);column-gap:6px;align-items:start;padding:3px 0')}>
      <span title={z.ts ? new Date(z.ts).toLocaleString('de-DE') : ''} style={css(mono + 'font-size:11px;color:var(--mu);text-align:right;line-height:1.7;white-space:nowrap')}>{uhr(z.ts)}</span>
      <span aria-hidden="true" style={css('position:relative;padding-top:6px;display:block;min-height:18px;border-left:1px solid var(--bd);margin-left:7px')}>
        <span style={css('position:absolute;left:-4px;top:7px;width:7px;height:7px;border-radius:50%;background:' + farbe(st) + (st === 'run' ? ';animation:gdp 1.4s infinite' : ''))} />
      </span>
      <div style={css('min-width:0;font-size:13.5px;overflow-wrap:anywhere;line-height:1.55')}>
        {z.m?.paket && <span title="Paket" style={css(mono + 'font-size:11px;color:var(--acc);margin-right:6px')}>{z.m.paket}</span>}
        <span style={css('color:' + (st === 'fail' ? 'var(--bad)' : 'inherit'))}>
          {t ? <Markdown text={t} onCopy={onCopy} /> : null}
        </span>
        {z.m && <Kapseln m={z.m} />}
        {z.m?.roh && (
          <details style={css('margin-top:3px')}>
            <summary style={css('cursor:pointer;font-size:11.5px;color:var(--mu)')}>Details</summary>
            <div style={css(mono + 'margin-top:4px;font-size:11px;color:var(--mu);white-space:pre-wrap;overflow-wrap:anywhere;border-left:2px solid var(--bd);padding-left:8px')}>{z.m.roh}</div>
          </details>
        )}
      </div>
    </div>
  );
}

// Alte Einträge ohne Felder: wie bisher, nur mit Zeitspalte davor
function AltZeile({ z, onCopy }: { z: Zeile; onCopy: (t: string) => void }) {
  return (
    <div style={css('display:grid;grid-template-columns:62px minmax(0,1fr);column-gap:10px;padding:3px 0')}>
      <span style={css(mono + 'font-size:11px;color:var(--mu);text-align:right;line-height:1.7;white-space:nowrap')}>{uhr(z.ts)}</span>
      <div style={css('min-width:0;font-size:13.5px;overflow-wrap:anywhere')}><Markdown text={z.it.text.replace(/^\s*\n/, '')} onCopy={onCopy} /></div>
    </div>
  );
}

function Kopfkarte({ g }: { g: Gruppe }) {
  const nr = (/(Nr\.\s*\d{1,4})/.exec(g.vorhaben || '') || [])[1] || '';
  const titel = g.vorhaben ? g.vorhaben.replace(/(Nr\.\s*\d{1,4})\s*·\s*/, '') : 'Ohne Vorhaben';
  return (
    <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:14px 0 6px;padding:9px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--pan)')}>
      {nr && (
        <button type="button" onClick={() => oeffneVerweis('vorhaben', nr)} title="Die Vorhabenkarte öffnen"
          style={css(mono + 'font-size:12px;font-weight:600;border:1px solid var(--bd);border-radius:6px;background:color-mix(in srgb,var(--acc) 10%,transparent);color:var(--tx);padding:1px 7px;cursor:pointer')}>{nr}</button>
      )}
      <span style={css('min-width:0;flex:1 1 200px;font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={titel}>{titel}</span>
      <span style={css('display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:' + farbe(g.status))}>
        <span style={css('width:7px;height:7px;border-radius:50%;background:' + farbe(g.status))} />{WORD[g.status] || 'Hinweis'}
      </span>
      {g.bis > g.von && <span style={css(mono + 'font-size:11.5px;color:var(--mu)')}>{dauer(g.bis - g.von)}</span>}
    </div>
  );
}

function PhasenGruppe({ name, zeilen, offen, onCopy, letzterStatus }: { name: string; zeilen: Zeile[]; offen: boolean; onCopy: (t: string) => void; letzterStatus: string }) {
  const st = zeilen.length ? zeilen[zeilen.length - 1].m?.status || 'info' : letzterStatus;
  return (
    <details open={offen} style={css('margin:2px 0 2px 0')}>
      <summary style={css('cursor:pointer;list-style:none;display:flex;align-items:center;gap:7px;padding:3px 0;font-size:12px;color:var(--mu)')}>
        <span style={css('width:6px;height:6px;border-radius:50%;background:' + farbe(st))} />
        <span style={css('font-weight:600;letter-spacing:.02em;text-transform:uppercase')}>{name}</span>
        <span style={css(mono + 'font-size:11px')}>{zeilen.length ? zeilen.length + ' Einträge' : 'keine Einträge'}</span>
      </summary>
      <div style={css('padding-left:2px')}>
        {zeilen.map((z, i) => <Zeile1 key={z.it.id + i} z={z} onCopy={onCopy} />)}
      </div>
    </details>
  );
}

export function VerlaufGliederung({ items, onCopy }: { items: Item[]; onCopy: (t: string) => void }) {
  const [nurMs, setNurMs] = React.useState(false);
  const gruppen: Gruppe[] = [];
  const zeilen: Zeile[] = [];
  for (const it of items) {
    if (it.kind !== 'agent') continue; // Werkzeugschritte, Gedanken und eigene Nachrichten zeigt der Chat selbst
    const m = metaVon(it); const ts = (it as any).ts || 0;
    zeilen.push({ it: it as Item & { text: string }, m, ts });
  }
  // Gruppen bilden: neues Vorhaben beginnt einen neuen Abschnitt, alles ohne Vorhaben bleibt zusammen
  for (const z of zeilen) {
    const v = z.m?.vorhaben || null; const last = gruppen[gruppen.length - 1];
    if (!last || (v && v !== last.vorhaben)) { gruppen.push({ key: (v || 'alt') + ':' + gruppen.length, vorhaben: v, zeilen: [z], status: z.m?.status || 'info', von: z.ts, bis: z.ts }); continue; }
    last.zeilen.push(z);
    if (z.m?.status) last.status = z.m.status;
    if (z.ts) { if (!last.von) last.von = z.ts; last.bis = Math.max(last.bis, z.ts); }
  }
  // Fertige Vorhaben zeigen nur Kopfkarte und Ergebnis, laufende alle Phasen
  return (
    <div>
      <div style={css('position:sticky;top:28px;z-index:2;display:flex;justify-content:flex-end;padding:0 0 4px')}>
        <label title="Blendet Paketzeilen aus und lässt Kopfkarten, Fragen, Fehler und Ergebnisse stehen" style={css('display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mu);cursor:pointer;background:color-mix(in srgb,var(--bg) 92%,transparent);border:1px solid var(--bd);border-radius:999px;padding:2px 10px')}>
          <input type="checkbox" checked={nurMs} onChange={(e) => setNurMs(e.target.checked)} style={css('accent-color:var(--acc);width:13px;height:13px')} />
          nur Meilensteine
        </label>
      </div>
      {gruppen.map((g) => {
        const fertig = g.status === 'ok';
        const phasen = new Map<string, Zeile[]>();
        const alt: Zeile[] = [];
        let aktuell = '';
        for (const z of g.zeilen) {
          if (!z.m) { alt.push(z); continue; }
          const ph = z.m.phase || aktuell || 'Auftrag'; aktuell = ph;
          if (!phasen.has(ph)) phasen.set(ph, []);
          if (!nurMs || z.m.meilenstein) phasen.get(ph)!.push(z);
        }
        return (
          <div key={g.key}>
            {g.vorhaben && <Kopfkarte g={g} />}
            {alt.map((z, i) => <AltZeile key={z.it.id + i} z={z} onCopy={onCopy} />)}
            {PHASEN.filter((p) => phasen.has(p)).map((p) => (
              <PhasenGruppe key={p} name={p} zeilen={phasen.get(p)!} offen={fertig ? p === 'Ergebnis' : true} onCopy={onCopy} letzterStatus={g.status} />
            ))}
            {[...phasen.keys()].filter((p) => !PHASEN.includes(p)).map((p) => (
              <PhasenGruppe key={p} name={p} zeilen={phasen.get(p)!} offen onCopy={onCopy} letzterStatus={g.status} />
            ))}
          </div>
        );
      })}
    </div>
  );
}
