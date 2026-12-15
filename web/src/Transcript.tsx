import React, { useEffect, useRef } from 'react';
import { type Rueckfrage } from './Rueckfrage';
import { parseFragen } from './Dock';
import { EinspielKarte, parseEinspiel } from './EinspielKarte';
import { ArtefaktKarte } from './ArtefaktKarte';
import { sammle } from './artefaktModell';
import { css } from './css';
import { istBetrieb, ohneBetrieb, spurKarte } from './verlaufSpur';
import { renderMarkdown, kleineLogs, type Item, type Tool } from './transcriptModel';
import { Markdown } from './Markdown';
import { setzeProjekt } from './verweise';
import { VorlesenKnopf, AuswahlLeiste, leseAuswahl, type Auswahl } from './Vorlesen';
import { VerlaufGliederung } from './VerlaufGliederung';

export type Anchor = { key: string; label: string; title: string; state: 'done' | 'run' | 'wait' | 'stop' };
export type TranscriptProps = {
  // Freigabe: schreibt der Chat einen Block ```vorhaben … ```, erscheint darunter ein Panel zur Übergabe an die Vorhabenliste
  uebergabe?: { einschaetzen: (t: string) => void; notieren: (t: string) => void } | null;
  // Einspielen: schreibt der Chat einen Block ```einspielen ```, erscheint darunter eine Karte, die erst prüft und dann einspielt
  einspielen?: { projektId: string; notify: (m: string) => void } | null;
  // Artefakt: der Chat liefert eine Vorschau, die Karte darunter öffnet sie im Reiter Artefakte
  artefakt?: { open: (key: string) => void } | null;
  anchors?: Anchor[] | null; jump?: string | null; onJumped?: () => void;
  // Arbeitsverlauf und fruehere Laeufe behalten die bisherige Darstellung
  altAnsicht?: boolean;
  // Arbeitsverlauf: gegliederte Anzeige mit Kopfkarte je Vorhaben, Phasen und Kapseln (Schritt S7)
  verlaufAnsicht?: boolean;
  items: Item[];
  // Karte über der Eingabe am Ende des Verlaufs zeigen (Freigabe, Frage, Rückfrage, Fertig, Unterbrochen):
  // auf kleinen Bildschirmen scrollt sie dann mit dem Chat, auf großen bleibt sie über der Eingabe sichtbar.
  unten?: () => React.ReactNode;
  showThinking: boolean;
  // Im Koordinator-Chat: 'chat' zeigt das Gespräch mit dem Nutzer, 'log' den Betrieb (fertige Chats,
  // Anstupser). Ohne Angabe bleibt der Verlauf gemischt wie in jedem anderen Chat.
  spur?: 'chat' | 'log';
  hasChat: boolean;
  loading: boolean;
  // Sitzung wird gerade angelegt: das ist kein Ladefehler, sondern ein kurzer Zustand vor der ersten Nachricht
  creating?: boolean;
  isLoose: boolean;
  isRecipe: boolean;
  folder: string;
  // Verweise im Text («Nr. N», Pfade auf .md Dateien) gehören zu diesem Projekt
  projektId?: string | null;
  permission: { rid: string; toolCall: any; options: { optionId: string; name: string; kind: string }[] } | null;
  rueckfrage?: Rueckfrage | null;
  onRueckfrage?: (id: string, antworten: { id: string; optionId?: string; text?: string }[]) => Promise<void> | void;
  // Schon abgeschickte Nachrichten, die Goose im laufenden Durchgang noch nicht aufgegriffen hat
  // weg: leer = wartet, 'eingefuegt' = liegt im Durchgang, 'durchgang' = neuer Durchgang gestartet
  wartend?: { id: string; text: string; ts: number; ab: number; weg?: string }[];
  // Eine wartende Nachricht von Hand sofort an den Agenten geben
  onWartenSofort?: (id: string) => void;
  // Eine wartende Nachricht loeschen, damit sie nie gesendet wird
  onWartenLoeschen?: (id: string) => void;
  // Den laufenden Schritt abbrechen, damit der Agent diese Nachricht sofort liest
  onWartenUnterbrechen?: (id: string) => void;
  error: string | null;
  running: boolean;
  actSel: string | null;
  actOpen: boolean;
  onChip: (toolId: string) => void;
  onPerm: (optionId: string) => void;
  onRetry: () => void;
  onCopy: (text: string) => void;
  onRewind: (index: number, original: string, text: string) => void;
  onBranch: (index: number, original: string, text: string, run: boolean) => void;
  now: number;
};

export function kindOf(t: Tool): string {
  const n = (t.tool || '').split('__').pop() || '';
  const map: Record<string, string> = { shell: 'Shell', edit: 'Edit', write: 'Write', delegate: 'Delegate', read_image: 'Bild', read: 'Read' };
  if (map[n]) return map[n];
  if (n) return n.charAt(0).toUpperCase() + n.slice(1);
  const first = (t.title || '').split(' ')[0];
  return first || 'Werkzeug';
}

const clock = (ts?: number) => (ts ? new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '');
const full = (ts?: number) => (ts ? new Date(ts).toLocaleString('de-DE') : '');
const clockS = (ts?: number) => (ts ? new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const dur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' min'; };

// Vorlesen mit der Sprachausgabe des Browsers: nur Fliesstext, Codebloecke bleiben stumm.
function plainSpeech(parts: Item[]): string {
  // Zwischenmeldungen und Gedanken (kleine Logs) bleiben stumm, vorgelesen wird nur der eigentliche Antworttext
  const logs = kleineLogs(parts);
  return parts.filter((i) => i.kind === 'agent' && !logs.has(i.id)).map((i: any) => renderMarkdown(i.text).filter((b) => b.type === 'text').map((b) => b.value).join(' ')).join('\n')
    .replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
}

const mono = "font-family:'JetBrains Mono',monospace;";

// Leiste der Vorhaben im Arbeitsverlauf: ein Eintrag mit Pfeilen zum Blättern und eine Liste aller Vorhaben zum Auswählen,
// damit sie auch bei vielen Vorhaben übersichtlich bleibt (früher eine Reihe Chips, die sich nicht scrollen ließ).
function AnkerLeiste({ anchors, goTo }: { anchors: Anchor[]; goTo: (key: string, occ?: number) => boolean }) {
  // Ein Vorhaben kann mehrere Anker haben (Nr. 2 dreimal), deshalb zählt die Stelle in der Liste, nicht der Schlüssel
  const [open, setOpen] = React.useState(false); const [sel, setSel] = React.useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const autoIdx = (() => { const r = anchors.findIndex((a) => a.state === 'run'); if (r >= 0) return r; const w = anchors.findIndex((a) => a.state === 'wait'); return w >= 0 ? w : anchors.length - 1; })();
  const idx = sel !== null && sel >= 0 && sel < anchors.length ? sel : autoIdx;
  const cur = anchors[idx];
  const spring = (k: number) => { const a = anchors[k]; return goTo(a.key, anchors.slice(0, k).filter((x) => x.key === a.key).length); };
  const farbe = (st: Anchor['state']) => (st === 'done' ? 'var(--ok)' : st === 'wait' ? 'var(--warn)' : st === 'run' ? 'var(--acc)' : 'var(--mu)');
  const text = (st: Anchor['state']) => (st === 'done' ? 'fertig' : st === 'wait' ? 'wartet' : st === 'run' ? 'läuft' : 'angehalten');
  const go = (k: number) => { const j = Math.max(0, Math.min(anchors.length - 1, k)); setSel(j); spring(j); };
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const nBtn = 'flex:0 0 auto;width:28px;height:28px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:14px;line-height:1;padding:0;';
  const zahl = (st: Anchor['state']) => anchors.filter((a) => a.state === st).length;
  return (
    <div ref={box} role="navigation" aria-label="Vorhaben im Arbeitsverlauf" style={css('position:sticky;top:-28px;z-index:3;margin:-28px -24px 14px;padding:8px 24px;background:color-mix(in srgb,var(--bg) 94%,transparent);backdrop-filter:blur(6px);border-bottom:1px solid var(--bd)')}>
      <div style={css('display:flex;align-items:center;gap:6px')}>
        <button aria-label="Vorheriges Vorhaben" disabled={idx === 0} onClick={() => go(idx - 1)} style={css(nBtn + (idx === 0 ? 'opacity:.4;cursor:default;' : ''))}>‹</button>
        <button onClick={() => { setSel(idx); spring(idx); }} title={cur.label + ' · ' + cur.title} style={css('flex:1 1 0;min-width:0;display:flex;align-items:center;gap:8px;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:13px;text-align:left')}>
          <span style={css('flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:' + farbe(cur.state) + (cur.state === 'run' ? ';animation:gdp 1.4s infinite' : ''))} />
          <span style={css('flex:0 0 auto;font-weight:600')}>{cur.label}</span>
          <span style={css('min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mu)')}>{cur.title}</span>
        </button>
        <button aria-label="Nächstes Vorhaben" disabled={idx === anchors.length - 1} onClick={() => go(idx + 1)} style={css(nBtn + (idx === anchors.length - 1 ? 'opacity:.4;cursor:default;' : ''))}>›</button>
        <button aria-expanded={open} onClick={() => setOpen(!open)} title="Alle Vorhaben dieses Verlaufs" style={css('flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:1px solid ' + (open ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:12.5px')}>
          <span style={css('font-variant-numeric:tabular-nums')}>{idx + 1} von {anchors.length}</span><span style={css('font-size:10px;color:var(--mu)')}>{open ? '▴' : '▾'}</span>
        </button>
      </div>
      {open && (
        <div className="sbscroll" style={css('position:absolute;left:24px;right:24px;top:100%;margin-top:6px;z-index:4;max-height:min(60vh,420px);overflow-y:auto;padding:6px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);box-shadow:0 10px 28px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:2px')}>
          <div style={css('display:flex;gap:12px;padding:4px 8px 6px;font-size:11.5px;color:var(--mu)')}>
            {(['run', 'wait', 'done', 'stop'] as const).filter((st) => zahl(st) > 0).map((st) => <span key={st} style={css('display:inline-flex;align-items:center;gap:5px')}><span style={css('width:7px;height:7px;border-radius:50%;background:' + farbe(st))} />{zahl(st)} {text(st)}</span>)}
          </div>
          {anchors.map((a, k) => (
            <button key={a.key + ":" + k} onClick={() => { go(k); setOpen(false); }} style={css('display:flex;align-items:center;gap:8px;padding:7px 8px;border:0;border-radius:7px;cursor:pointer;text-align:left;font-size:13px;color:var(--tx);background:' + (k === idx ? 'color-mix(in srgb,var(--acc) 14%,transparent)' : 'transparent'))}>
              <span style={css('flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:' + farbe(a.state) + (a.state === 'run' ? ';animation:gdp 1.4s infinite' : ''))} />
              <span style={css('flex:0 0 auto;font-weight:600')}>{a.label}</span>
              <span style={css('flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mu)')} title={a.title}>{a.title}</span>
              <span style={css('flex:0 0 auto;font-size:11.5px;color:' + farbe(a.state))}>{text(a.state)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  const circ = 'width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:var(--tx);padding:0;';
  return (
    <div role="dialog" aria-label="Bild vergrößert" onClick={onClose} style={css('position:fixed;inset:0;z-index:60;background:rgba(5,8,12,.88);display:flex;align-items:center;justify-content:center;padding:40px')}>
      <img src={src} alt="" onClick={(e) => e.stopPropagation()} style={css('max-width:92vw;max-height:80vh;border-radius:10px;border:1px solid var(--bd);background:var(--bg)')} />
      <div onClick={(e) => e.stopPropagation()} style={css('position:absolute;right:20px;top:20px;display:flex;flex-direction:column;gap:10px')}>
        <button onClick={onClose} aria-label="Schließen" title="Schließen (Esc)" style={css(circ + 'border:1px solid var(--acc);background:var(--bg)')}><Pict d='<path d="M6 6l12 12M18 6L6 18"/>' size={18} /></button>
        <a href={src} download="bild" aria-label="Herunterladen" title="Herunterladen" style={css(circ + 'border:0;background:transparent;text-decoration:none')}><Pict d='<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>' size={18} /></a>
      </div>
      <div style={css('position:absolute;left:0;right:0;bottom:16px;text-align:center;font-size:11.5px;color:var(--mu)')}>Bild vergrößert, Esc schließt</div>
    </div>
  );
}

// Eine Zeile fuer zusammenhaengende Schritte: Schrittpille und, wenn der Denkprozess an ist, ein Knopf fuer Gedanken und Zwischenmeldungen
function SchrittZeile({ pill, notes }: { pill: React.ReactNode; notes: Item[] }) {
  const [open, setOpen] = React.useState(false);
  const n = notes.length;
  return (
    <div style={css('display:flex;flex-direction:column;gap:6px;align-items:flex-start')}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px')}>
        {pill}
        {n > 0 && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} title="Gedanken und Zwischenmeldungen, auch im Reiter Aktivität"
            style={css('display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;background:transparent;cursor:pointer;font-size:12px;border:1px dashed var(--bd);color:var(--mu)')}>
            {'Gedanken · ' + n}<Pict d={open ? '<path d="M6 15l6-6 6 6"/>' : '<path d="M6 9l6 6 6-6"/>'} size={13} />
          </button>
        )}
      </div>
      {open && (
        <div data-tts-think="" style={css('display:flex;flex-direction:column;gap:6px;max-width:100%;padding:2px 0 2px 10px;border-left:1px solid var(--bd);color:var(--mu);font-size:12.5px;line-height:1.5')}>
          {notes.map((x: any) => <div key={x.id} style={css('white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow-y:auto')}>{String(x.text || '').trim()}</div>)}
        </div>
      )}
    </div>
  );
}

// Die Trennlinie nach einem Schnitt. Der alte Verlauf darüber bleibt lesbar, ans Modell geht er nicht mehr.
// Das Übergabeprotokoll steht dahinter und wird erst auf Klick gezeigt: es ist für die Maschine geschrieben.
function SchnittLinie({ item }: { item: Item & { kind: 'schnitt' } }) {
  const [offen, setOffen] = React.useState(false);
  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;margin:6px 0')}>
      <div style={css('display:flex;align-items:center;gap:10px;color:var(--mu);font-size:12px')}>
        <div style={css('flex:1 1 0;height:1px;background:var(--bd)')} />
        <span title="Alles darüber bleibt zum Nachlesen stehen, wird aber nicht mehr an das Modell geschickt">
          {'Schnitt' + (item.nummer && item.nummer > 1 ? ' ' + item.nummer : '') + ' · darüber nur noch zum Lesen'}
        </span>
        {item.protokoll ? (
          <button onClick={() => setOffen(!offen)} aria-expanded={offen}
            title="Zeigt das Übergabeprotokoll, das der Koordinator als Einziges aus dem alten Verlauf mitbekommen hat"
            style={css('padding:2px 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--mu);cursor:pointer;font-size:11.5px;font-family:inherit')}>
            {offen ? 'Protokoll zuklappen' : 'Protokoll ansehen'}
          </button>
        ) : null}
        <div style={css('flex:1 1 0;height:1px;background:var(--bd)')} />
      </div>
      {offen && item.protokoll ? (
        <div style={css('max-height:340px;overflow-y:auto;padding:10px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);font-size:12.5px;line-height:1.5;color:var(--tx);white-space:pre-wrap;overflow-wrap:anywhere')}>
          {item.protokoll}
        </div>
      ) : null}
    </div>
  );
}

export function Transcript(p: TranscriptProps) {
  useEffect(() => { setzeProjekt(p.projektId ?? null); }, [p.projektId]);
  const [zoom, setZoom] = React.useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [away, setAway] = React.useState(false);
  const [auswahl, setAuswahl] = React.useState<Auswahl | null>(null);
  const lies = () => setTimeout(() => setAuswahl(leseAuswahl(scroller.current)), 10);
  const toEnd = () => { const el = scroller.current; if (!el) return; stick.current = true; el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); setAway(false); };
  const [edit, setEdit] = React.useState<{ id: string; text: string } | null>(null);
  const canRewind = !p.running && !p.permission && !p.loading;
  // Die Karte (Freigabe, Frage, Fertig, Unterbrochen) steht auf kleinen Bildschirmen im Verlauf.
  // Sie wird hier einmal erzeugt, damit der Sprung ans Ende auch dann greift, wenn nur die Karte
  // neu ist und sich sonst kein Eintrag geaendert hat.
  const untenInhalt = p.unten?.() ?? null;
  const karteDa = !!untenInhalt;
  // Neue Nutzernachricht: immer ans Ende springen, auch wenn zuvor nach oben gescrollt wurde
  const userCount = p.items.reduce((n, i) => n + (i.kind === 'user' ? 1 : 0), 0);
  const prevUser = useRef(userCount);
  const prevKarte = useRef(karteDa);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const neu = userCount > prevUser.current; prevUser.current = userCount;
    const karteNeu = karteDa && !prevKarte.current; prevKarte.current = karteDa;
    if ((neu || karteNeu) && !p.jump) { stick.current = true; setAway(false); el.scrollTop = el.scrollHeight; return; }
    if (stick.current && !p.jump) el.scrollTop = el.scrollHeight;
  }, [p.items, p.permission, p.error, karteDa]);
  // Sprungmarken im Arbeitsverlauf: Abschnitt eines Vorhabens anhand seiner Überschrift «▶ Nr. N · …» finden
  const goTo = (key: string, occ = 0) => {
    const el = scroller.current; if (!el) return false;
    // Textknoten mit der Marke suchen, die Anzeige rendert die Meldungen als einfachen Text. Ein Vorhaben kann mehrfach starten (Wiederholung), occ zählt die Vorkommen.
    let h: HTMLElement | undefined; let seen = 0; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { if ((n.nodeValue || '').includes('▶ ' + key + ' ·')) { if (seen++ === occ) { h = n.parentElement || undefined; break; } } }
    if (!h) return false;
    stick.current = false; el.scrollTo({ top: h.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 54, behavior: 'smooth' });
    h.animate?.([{ backgroundColor: 'color-mix(in srgb,var(--acc) 25%,transparent)' }, { backgroundColor: 'transparent' }], { duration: 1600 });
    return true;
  };
  useEffect(() => { if (!p.jump) return; const t = setTimeout(() => { goTo(p.jump!); p.onJumped?.(); }, 120); return () => clearTimeout(t); }, [p.jump, p.items.length]);

  // Zuerst zu Abschnitten gruppieren: Nutzernachricht, Assistentenblock (Text mit Schrittmarken, Fehler)
  type Block = { kind: 'user'; item: Item & { kind: 'user' } } | { kind: 'schnitt'; item: Item & { kind: 'schnitt' } } | { kind: 'assistant'; parts: Item[] };
  const blocks: Block[] = [];
  const userIdx = new Map<string, number>();
  p.items.forEach((it) => { if (it.kind === 'user') userIdx.set(it.id, userIdx.size); });
  const logs = p.altAnsicht ? new Set<string>() : kleineLogs(p.items);
  // Im Arbeitsverlauf stehen eigene Nachrichten nie im Verlauf: sie gehören in die Leiste über dem Eingabefeld (LetzteEingabe).
  const ohneEigene0 = p.verlaufAnsicht ? p.items.filter((i) => i.kind !== 'user') : p.items;
  // Zwei Spuren: die Zuordnung hängt an der auslösenden Nachricht. Eine Betriebsmeldung nimmt ihre Antwort
  // mit in die Protokollspur, damit Frage und Reaktion zusammen bleiben.
  const spurVon = p.spur ? spurKarte(p.items) : null;
  const ohneEigene = spurVon ? ohneEigene0.filter((i) => (spurVon.get(i.id) || 'chat') === p.spur) : ohneEigene0;
  const shown = (p.showThinking ? ohneEigene : ohneEigene.filter((i) => i.kind !== 'think' && !logs.has(i.id))).filter((i: any) => !(i.kind === 'agent' && /^Ran into this error/.test(String(i.text || '').trim())));
  for (const it of shown) {
    if (it.kind === 'user') blocks.push({ kind: 'user', item: it });
    else if (it.kind === 'schnitt') blocks.push({ kind: 'schnitt', item: it as Item & { kind: 'schnitt' } });
    else {
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'assistant') last.parts.push(it); else blocks.push({ kind: 'assistant', parts: [it] });
    }
  }

  // Nur im Arbeitsverlauf (ein Protokoll, das lesbar bleiben soll) bleibt von mehreren Nutzernachrichten
  // hintereinander die letzte stehen; sie sagt dort, wie viele fruehere sie ersetzt. Im normalen Chat
  // stehen alle Nachrichten einzeln untereinander, so wie sie geschickt wurden.
  const ersetzt = new Map<string, number>();
  const sicht: Block[] = [];
  if (!p.verlaufAnsicht) sicht.push(...blocks);
  else for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === 'user') {
      let j = i; while (j + 1 < blocks.length && blocks[j + 1].kind === 'user') j++;
      if (j > i) { const letzte = blocks[j] as Block & { kind: 'user' }; ersetzt.set(letzte.item.id, j - i); sicht.push(letzte); i = j; continue; }
    }
    sicht.push(b);
  }

  const prevUserTs = new Map<number, number>();
  sicht.forEach((b, i) => { if (b.kind === 'assistant') { const u = sicht[i - 1]; if (u && u.kind === 'user') prevUserTs.set(i, (u.item as any).ts || 0); } });

  // Schritte gebündelt: eine ruhige Zeile statt vieler Marken. Ein Klick öffnet den Reiter Aktivität an der ersten Stelle des Bündels.
  const bundle = (chips: Tool[]) => {
    if (!chips.length) return null;
    const on = p.actOpen && chips.some((c) => c.id === p.actSel);
    const files = new Set(chips.filter((c) => ['Edit', 'Write'].includes(kindOf(c))).map((c) => String((c.input && (c.input.path || c.input.file_path || c.input.target_file)) || c.id)));
    const label = chips.length + (chips.length === 1 ? ' Schritt' : ' Schritte') + (files.size ? ' · ' + files.size + (files.size === 1 ? ' Datei geändert' : ' Dateien geändert') : '');
    const failed = chips.some((c) => c.status === 'failed');
    return (
      <button key={'b' + chips[0].id} onClick={() => p.onChip(chips[0].id)} title="Öffnet den Reiter Aktivität"
        style={css('flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;background:transparent;cursor:pointer;font-size:12px;border:1px solid ' + (on ? 'var(--acc)' : failed ? 'var(--err)' : 'var(--bd)') + ';color:' + (on ? 'var(--acc)' : 'var(--mu)'))}>
        {label}<Pict d='<path d="M9 6l6 6-6 6"/>' size={13} />
      </button>
    );
  };

  // Ruhige Darstellung: Text ohne Einrueckung, Uhrzeit (nur Stunde:Minute) in der Randspalte und nur bei Wechsel,
  // Schritte, Gedanken und Zwischenmeldungen gebuendelt in einer Zeile unter dem Text
  const neueZeilen = (parts: Item[], bi: number, multi: boolean) => {
    const rows: React.ReactNode[] = [];
    const istNotiz = (x: Item) => x.kind === 'think' || (x.kind === 'agent' && logs.has(x.id));
    let lastMin = '';
    let i = 0;
    while (i < parts.length) {
      const it = parts[i];
      if (it.kind === 'agent' && !logs.has(it.id)) {
        const ts = (it as any).ts as number | undefined;
        const min = clock(ts);
        const zeigeZeit = multi && !!min && min !== lastMin; if (zeigeZeit) lastMin = min;
        rows.push(
          <div key={it.id + bi} style={css('position:relative;font-size:14px;line-height:1.55;min-width:0;overflow-wrap:anywhere')}>
            {zeigeZeit && <span title={full(ts)} style={css(mono + 'position:absolute;right:calc(100% + 24px);top:3px;font-size:11px;line-height:1.4;color:var(--mu);white-space:nowrap')}>{min}</span>}
            <Markdown text={it.text.replace(/^\s*\n/, '')} onCopy={p.onCopy} skipLang={parseFragen(it.text).length ? ['frage', 'artefakt'] : ['artefakt']} />
          </div>
        );
        i++;
      } else if (it.kind === 'error') {
        rows.push(<ErrorCard key={it.id} title="Fehler im Lauf" text={it.text} onRetry={p.onRetry} />);
        i++;
      } else {
        const chips: Tool[] = []; const notes: Item[] = [];
        let j = i;
        while (j < parts.length && (parts[j].kind === 'tool' || istNotiz(parts[j]))) { const x = parts[j]; if (x.kind === 'tool') chips.push(x as Tool); else notes.push(x); j++; }
        if (j === i) { i++; continue; }
        rows.push(<SchrittZeile key={'g' + parts[i].id + bi} pill={bundle(chips)} notes={notes} />);
        i = j;
      }
    }
    return rows;
  };

  const assistant = (parts: Item[], bi: number) => {
    // Im Arbeitsverlauf übernimmt die gegliederte Anzeige alle Meldungen auf einmal (Kopfkarten und Phasen)
    if (p.verlaufAnsicht) return <></>;
    // Text mit den folgenden Werkzeugschritten bis zum nächsten Text in einer Zeile
    const rows: React.ReactNode[] = [];
    // Besteht der Block aus mehreren Textmeldungen (Ablauf, Lauflog), trägt jede ihre eigene Uhrzeit und den Abstand zur vorigen
    const multi = parts.filter((x) => x.kind === 'agent').length > 1;
    if (!p.altAnsicht) rows.push(...neueZeilen(parts, bi, multi));
    let i = p.altAnsicht ? 0 : parts.length;
    while (i < parts.length) {
      const it = parts[i];
      if (it.kind === 'agent') {
        const chips: Tool[] = [];
        let j = i + 1;
        while (j < parts.length && parts[j].kind === 'tool') { chips.push(parts[j] as Tool); j++; }
        rows.push(
          <div key={it.id + bi} style={css('display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px')}>
            {multi && (it as any).ts ? (() => {
              const prev = parts.slice(0, i).reverse().find((x) => x.kind === 'agent') as any; const gap = prev?.ts ? (it as any).ts - prev.ts : 0;
              return <span title={full((it as any).ts)} style={css(mono + 'flex:0 0 auto;font-size:11.5px;color:var(--mu)')}>{clockS((it as any).ts)}{gap >= 1000 ? ' · +' + dur(gap) : ''}</span>;
            })() : null}
            <div style={css('font-size:15px;min-width:0;overflow-wrap:anywhere;flex:1 1 280px')}>
              <Markdown text={multi ? it.text.replace(/^\s*\n/, '') : it.text} onCopy={p.onCopy} skipLang={parseFragen(it.text).length ? ['frage', 'artefakt'] : ['artefakt']} />
            </div>
            {bundle(chips)}
          </div>
        );
        i = j;
      } else if (it.kind === 'tool') {
        const chips: Tool[] = [];
        let j = i;
        while (j < parts.length && parts[j].kind === 'tool') { chips.push(parts[j] as Tool); j++; }
        rows.push(<div key={'t' + it.id} style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px')}>{bundle(chips)}</div>);
        i = j;
      } else if (it.kind === 'think') {
        rows.push(
          <details key={it.id} data-tts-think="" style={css('border-left:2px solid var(--bd);padding:0 0 0 12px;color:var(--mu);font-size:13px')}>
            <summary style={css('cursor:pointer;list-style:none')}>{'Denkprozess' + (it.ts ? ' · ' + dur((p.running && parts[parts.length - 1] === it ? Math.max(p.now, it.te || it.ts) : (it.te || it.ts)) - it.ts) : '')}</summary>
            <div style={css('white-space:pre-wrap;overflow-wrap:anywhere;margin-top:4px')}>{it.text.trim()}</div>
          </details>
        );
        i++;
      } else if (it.kind === 'error') {
        rows.push(<ErrorCard key={it.id} title="Fehler im Lauf" text={it.text} onRetry={p.onRetry} />);
        i++;
      } else i++;
    }
    const t0 = parts.map((x: any) => x.ts).find(Boolean) as number | undefined;
    const t1 = Math.max(0, ...parts.map((x: any) => x.te || x.ts || 0));
    const tu = prevUserTs.get(bi);
    const live = p.running && bi === sicht.length - 1;
    const lastTs = live ? Math.max(p.now, t1) : t1;
    const took = tu && lastTs ? lastTs - tu : 0;
    const say = plainSpeech(parts);
    const raw = parts.filter((x) => x.kind === 'agent').map((x: any) => String(x.text || '')).join('\n\n').trim();
    const vorschlag = ((/```vorhaben[^\n]*\n([\s\S]*?)```/.exec(raw) || [])[1] || '').trim();
    const einspielText = parseEinspiel(raw);
    const artefakte = p.artefakt && !live ? sammle([{ kind: 'agent', text: raw }]) : [];
    const prevUser = (() => { const ub = sicht[bi - 1]; return ub && ub.kind === 'user' ? ub.item : null; })();
    const freigabeId = String((parts.find((x) => x.kind === 'agent') as any)?.id || bi);
    return (
      <div key={'a' + bi} className="msg" style={css('display:flex;flex-direction:column;gap:' + (p.altAnsicht ? '12px' : '10px;margin-left:48px;padding-left:14px;border-left:2px solid var(--bd)'))}>
        {rows}
        {p.uebergabe && !live && vorschlag && <Freigabe text={vorschlag} id={freigabeId} on={p.uebergabe} />}
        {p.einspielen && !live && einspielText !== null && <EinspielKarte projektId={p.einspielen.projektId} text={einspielText} notify={p.einspielen.notify} />}
        {p.artefakt && artefakte.map((x) => <ArtefaktKarte key={x.key} a={x} onOeffnen={() => p.artefakt!.open(x.key)} />)}
        {(t0 || say) && !live && (
          <div data-tts-meta="" style={css('display:flex;align-items:center;gap:2px;color:var(--mu);font-size:12px;margin:-4px 0 0 -6px;opacity:.8')}>
            {(() => { const ti = parts.reduce((a, x: any) => a + (x.kind === 'agent' ? Number(x.tokIn) || 0 : 0), 0); const to = parts.reduce((a, x: any) => a + (x.kind === 'agent' ? Number(x.tokOut) || 0 : 0), 0); return ti + to > 0 ? <span title={'Vom Anbieter gemeldete Tokens dieser Antwort: ' + ti.toLocaleString('de-DE') + ' Eingabe, ' + to.toLocaleString('de-DE') + ' Ausgabe'} style={css('margin-left:8px')}>{(ti + to).toLocaleString('de-DE') + ' Tokens'}</span> : null; })()}
            {raw ? <CopyButton onCopy={() => p.onCopy(raw)} label="Antwort kopieren" /> : null}
            {canRewind && prevUser ? <ActionButton label="Wiederholen" title="Antwort neu erzeugen. Liegt danach noch Verlauf, wird er nicht gelöscht, sondern als Zweig (neuer Chat) fortgesetzt" onClick={() => p.onRewind(userIdx.get(prevUser.id) ?? 0, prevUser.text, prevUser.text)} /> : null}
            <VorlesenKnopf id={"a" + bi} text={say} />
            {t0 ? <span title={full(t0)} style={css('margin-left:8px')}>{multi ? 'Seit ' + clock(t0) + (took > 0 ? ' · gesamt ' + dur(took) : '') : clock(t0) + (took > 0 ? ' · ' + dur(took) : '')}</span> : null}
          </div>
        )}
      </div>
    );
  };

  const empty = shown.length === 0 && !p.loading && !p.permission && !p.error;

  return (
    <div style={css('position:relative;flex:1 1 0;min-height:0;display:flex;flex-direction:column')}>
    <div ref={scroller} className="sbscroll" onMouseUp={lies} onKeyUp={(e) => { if (e.shiftKey) lies(); }} onMouseDown={() => setAuswahl(null)} onContextMenu={(e) => { const a = leseAuswahl(scroller.current); if (a) { e.preventDefault(); setAuswahl({ ...a, x: e.clientX, y: e.clientY }); } }} onScroll={(e) => { setAuswahl(null); const el = e.currentTarget; const d = el.scrollHeight - el.scrollTop - el.clientHeight; stick.current = d < 80; setAway(d > 240); }}
      style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:28px 24px 12px')}>
      {p.anchors && p.anchors.length > 0 && <AnkerLeiste anchors={p.anchors} goTo={goTo} />}
      <div style={css('max-width:780px;margin:0 auto;display:flex;flex-direction:column;gap:26px')}>
        {!p.hasChat && (
          <div style={css('padding:60px 0;text-align:center;color:var(--mu)')}>
            <div style={css('font-weight:600;color:var(--tx);margin-bottom:6px')}>Kein Chat ausgewählt</div>
            <div style={css('font-size:13.5px')}><span className="nurWeit">Wähle links einen Chat oder lege ein Projekt oder einen losen Chat an.</span><span className="nurHandy">Öffne oben links das Menü und wähle einen Chat, oder lege einen neuen an.</span></div>
          </div>
        )}
        {p.hasChat && p.loading && shown.length === 0 && (
          <div style={css('padding:60px 0;text-align:center;color:var(--mu);font-size:13.5px')}>Verlauf wird von Goose geladen</div>
        )}
        {p.hasChat && empty && (
          <div style={css('padding:40px 0;text-align:center')}>
            <div style={css('font-weight:600;font-size:18px;margin-bottom:8px')}>{p.isLoose ? 'Loser Chat' : 'Chat im Projekt'}</div>
            <p style={css('margin:0 0 14px;color:var(--mu)')}>{p.spur === 'log' ? 'Noch nichts im Betrieb: Sobald ein Chat fertig wird, steht die Meldung hier.' : p.creating ? 'Die Sitzung wird gerade angelegt. Danach schreibst du hier die erste Nachricht.' : 'Noch keine Nachrichten.'} {p.isLoose ? 'Ohne Projektbindung. Goose arbeitet im Arbeitsverzeichnis dieses Chats, es gibt kein Rezept und keinen Auftrag.' : 'Goose arbeitet im Projektordner.'}</p>
            <div style={css(mono + 'display:inline-block;max-width:100%;box-sizing:border-box;padding:6px 12px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);font-size:12.5px;color:var(--mu);overflow-wrap:anywhere')}>{p.folder}</div>
            <p style={css('margin:14px 0 0;font-size:13px;color:var(--mu)')}>Goose vergibt den Titel nach der ersten Nachricht, Umbenennen geht jederzeit.</p>
          </div>
        )}
        {p.verlaufAnsicht && <VerlaufGliederung items={shown} onCopy={p.onCopy} />}
        {sicht.map((b, bi) => b.kind === 'user'
          ? (
            <div key={b.item.id} className="msg" style={css('display:flex;flex-direction:column;align-items:flex-end;gap:6px')}>
              {edit && edit.id === b.item.id ? (
                <div style={css('width:86%;display:flex;flex-direction:column;gap:8px')}>
                  <textarea autoFocus value={edit.text} onChange={(e) => setEdit({ id: edit.id, text: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Escape') setEdit(null); }}
                    rows={Math.min(12, Math.max(3, edit.text.split('\n').length + 1))}
                    style={css('width:100%;box-sizing:border-box;padding:10px 14px;border-radius:14px;background:var(--pan);border:1px solid var(--acc);color:var(--tx);font:inherit;resize:vertical')} />
                  <div style={css('display:flex;justify-content:flex-end;align-items:center;gap:8px')}>
                    <span style={css('flex:1 1 0;font-size:11.5px;color:var(--mu);text-align:right')}>Alles ab dieser Nachricht wird verworfen, Dateiänderungen bleiben bestehen.</span>
                    <button onClick={() => setEdit(null)} style={css('padding:6px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;cursor:pointer;font-size:13px')}>Abbrechen</button>
                    {!p.isRecipe && (userIdx.get(b.item.id) ?? 0) > 0 && <button disabled={!edit.text.trim()} title="Legt einen neuen Chat mit dem Verlauf bis vor dieser Nachricht an und sendet den geänderten Text dort. Dieser Chat bleibt unverändert." onClick={() => { const t = edit.text; setEdit(null); p.onBranch(userIdx.get(b.item.id) ?? 0, b.item.text, t, true); }}
                      style={css('padding:6px 12px;border:1px solid var(--acc);border-radius:8px;background:transparent;color:var(--acc);cursor:pointer;font-size:13px')}>Als Zweig senden</button>}
                    <button disabled={!edit.text.trim()} onClick={() => { const t = edit.text; setEdit(null); p.onRewind(userIdx.get(b.item.id) ?? 0, b.item.text, t); }}
                      style={css('padding:6px 14px;border:0;border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:13px;font-weight:500')}>Senden und neu starten</button>
                  </div>
                </div>
              ) : (
                <>
                  <div style={css('max-width:86%;padding:10px 14px;border-radius:14px;background:color-mix(in srgb,var(--acc) 7%,var(--pan2));border:1px solid color-mix(in srgb,var(--acc) 22%,var(--bd));overflow-wrap:anywhere;display:flex;flex-direction:column;gap:10px')}>
                    {(b.item as any).images && (b.item as any).images.length > 0 && (
                      <div style={css('display:flex;flex-wrap:wrap;gap:8px')}>
                        {(b.item as any).images.map((im: { src: string }, k: number) => <img key={k} src={im.src} alt={'Bild ' + (k + 1)} onClick={() => setZoom(im.src)} style={css('width:120px;height:96px;object-fit:cover;border-radius:10px;border:1px solid var(--bd);cursor:zoom-in')} />)}
                      </div>
                    )}
                    {b.item.text.trim() && (istBetrieb(b.item.text)
                      ? <><div style={css('font-size:11px;color:var(--mu);margin-bottom:-4px')}>{'Meldung aus dem Betrieb'}</div><div style={css('white-space:pre-wrap')}>{ohneBetrieb(b.item.text)}</div></>
                      : <div style={css('white-space:pre-wrap')}>{b.item.text}</div>)}
                  </div>
                  {ersetzt.get(b.item.id) ? <span style={css('font-size:11.5px;color:var(--mu)')}>{ersetzt.get(b.item.id)} frühere {ersetzt.get(b.item.id) === 1 ? 'Nachricht' : 'Nachrichten'} ersetzt</span> : null}
                  <div className="tb" style={css('display:flex;gap:2px;transition:opacity .12s')}>
                    {b.item.ts ? <span title={full(b.item.ts)} style={css('align-self:center;padding:0 8px;font-size:12px;color:var(--mu)')}>{clock(b.item.ts)}</span> : null}
                    <CopyButton onCopy={() => p.onCopy(b.item.text)} />
                    {canRewind && <ActionButton label="Bearbeiten" onClick={() => setEdit({ id: b.item.id, text: b.item.text })} />}
                    {canRewind && !p.isRecipe && (userIdx.get(b.item.id) ?? 0) > 0 && <ActionButton label="Zweig ab hier" title="Neuer Chat mit dem Verlauf bis vor dieser Nachricht. Der Text kommt ins Eingabefeld, dieser Chat bleibt unverändert." onClick={() => p.onBranch(userIdx.get(b.item.id) ?? 0, b.item.text, b.item.text, false)} />}
                    {canRewind && <ActionButton label="Wiederholen" title="Diese Nachricht erneut senden. Liegt danach noch Verlauf, wird er nicht gelöscht, sondern als Zweig (neuer Chat) fortgesetzt" onClick={() => p.onRewind(userIdx.get(b.item.id) ?? 0, b.item.text, b.item.text)} />}
                  </div>
                </>
              )}
            </div>
          )
          : b.kind === 'schnitt'
            ? <SchnittLinie key={b.item.id} item={b.item} />
            : assistant(b.parts, bi))}
        {/* Im Arbeitsverlauf erscheint eine wartende Nachricht nicht als Sprechblase, sondern in der Leiste über dem Eingabefeld. */}
        {(p.verlaufAnsicht ? [] : (p.wartend || [])).map((w) => (
          <div key={w.id} className="msg" style={css('display:flex;flex-direction:column;align-items:flex-end;gap:6px')}>
            <div style={css('max-width:86%;padding:10px 14px;border-radius:14px;background:color-mix(in srgb,var(--acc) 7%,var(--pan2));border:1px dashed color-mix(in srgb,var(--acc) 34%,var(--bd));overflow-wrap:anywhere;white-space:pre-wrap;color:var(--tx)')}>{w.text}</div>
            <div style={css('display:flex;align-items:center;gap:5px;padding:0 8px;font-size:11.5px;color:var(--acc)')}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" strokeDasharray="6 5"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="2.4s" repeatCount="indefinite" /></circle></svg>
              <span>{w.weg === 'eingefuegt' ? 'eingefügt, wird beim nächsten Schritt gelesen'
                : w.weg === 'unterbrochen' ? 'Schritt unterbrochen, der Agent liest sie jetzt'
                : w.weg === 'durchgang' ? 'als neuer Durchgang gestartet'
                : 'wartet auf Verarbeitung'}</span>
              {p.verlaufAnsicht && (p.wartend || []).length > 1 ? <span style={css('color:var(--mu)')}>· {(p.wartend || []).length - 1} frühere ersetzt</span> : null}
              {/* Wartet die Nachricht noch, gibt es alle drei Wege: freundlich einreihen, den Schritt unterbrechen, löschen.
                  Liegt sie schon im Durchgang, hilft nur noch unterbrechen; löschen ginge dort ins Leere. */}
              {p.onWartenSofort && (!w.weg || w.weg === 'spaeter') && (<button onClick={() => p.onWartenSofort?.(w.id)} title="Diese Nachricht sofort an den Agenten geben, ohne auf den naechsten Abhol-Takt zu warten" style={css('padding:2px 9px;border:1px solid var(--bd);border-radius:7px;background:var(--pan2);color:var(--tx);cursor:pointer;font-size:11px;font-family:inherit')}>{"Direkt senden"}</button>)}
              {p.onWartenUnterbrechen && (!w.weg || w.weg === 'spaeter' || w.weg === 'eingefuegt') && (<button onClick={() => p.onWartenUnterbrechen?.(w.id)} title="Bricht den laufenden Schritt ab, damit der Agent die Nachricht sofort liest. Ein halb fertiger Bau oder Schreibvorgang kann dabei abbrechen." style={css('padding:2px 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11px;font-family:inherit')}>{"Jetzt unterbrechen"}</button>)}
              {p.onWartenLoeschen && (!w.weg || w.weg === 'spaeter') && (<button onClick={() => p.onWartenLoeschen?.(w.id)} title="Diese Nachricht löschen. Sie wird dann nicht gesendet." style={css('padding:2px 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--mu);cursor:pointer;font-size:11px;font-family:inherit')}>{"Löschen"}</button>)}
            </div>
          </div>
        ))}
        {p.error && !p.running && !p.items.some((i) => i.kind === 'error') && <ErrorCard title="Verbindung oder Lauf fehlgeschlagen" text={p.error} onRetry={p.onRetry} />}
        {/* Karte über der Eingabe: auf kleinen Bildschirmen steht sie hier im Verlauf und scrollt mit, auf großen bleibt sie über der Eingabe. */}
        {untenInhalt ? <div className="dockImVerlauf">{untenInhalt}</div> : null}
      </div>
    </div>
    {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    {auswahl && <AuswahlLeiste a={auswahl} onCopy={p.onCopy} zu={() => setAuswahl(null)} />}
    {away && (
      <button onClick={toEnd} aria-label="Zur letzten Nachricht" title="Zur letzten Nachricht"
        style={css('position:absolute;left:50%;bottom:12px;transform:translateX(-50%);width:38px;height:38px;border-radius:50%;border:1px solid var(--bd);background:var(--pan2);color:var(--tx);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;box-shadow:0 4px 14px rgba(0,0,0,.45)')}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
      </button>
    )}
    </div>
  );
}

const ICONS: Record<string, string> = {
  Kopieren: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  Kopiert: '<path d="M5 12l5 5 9-10"/>',
  Wiederholen: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  Vorlesen: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  Stopp: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  Bearbeiten: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  'Zweig ab hier': '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 4-6 3-12 6"/>',
};
export function Pict({ d, size = 16 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}
function ActionButton({ label, title, onClick }: { label: string; title?: string; onClick: () => void }) {
  const d = ICONS[label];
  return (
    <button className="ib" onClick={onClick} title={title || label} aria-label={label}
      style={css('display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px')}>{d ? <Pict d={d} /> : label}</button>
  );
}

function CopyButton({ onCopy, label = 'Kopieren' }: { onCopy: () => void; label?: string }) {
  const [ok, setOk] = React.useState(false);
  return (
    <button className="ib" onClick={() => { onCopy(); setOk(true); setTimeout(() => setOk(false), 1500); }} aria-label={label} title={ok ? 'Kopiert' : label}
      style={css('display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;padding:0 6px;border:0;border-radius:8px;background:transparent;cursor:pointer;color:' + (ok ? 'var(--acc)' : 'var(--mu)'))}>
      <Pict d={ok ? ICONS.Kopiert : ICONS.Kopieren} />
    </button>
  );
}

function ErrorCard({ title, text, onRetry }: { title: string; text: string; onRetry: () => void }) {
  return (
    <div role="alert" style={css('border:1px solid var(--err);border-radius:12px;background:var(--pan);padding:12px 14px;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px')}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={css('color:var(--err)')}><circle cx="12" cy="12" r="9" /><line x1="12" y1="8" x2="12" y2="13" /><line x1="12" y1="16.5" x2="12" y2="16.6" /></svg>
      <div style={css('flex:1 1 260px;font-size:13.5px;min-width:0')}>
        <div style={css('font-weight:500')}>{title}</div>
        {text && <details style={css('margin-top:2px')}><summary style={css('cursor:pointer;color:var(--mu);font-size:12px;list-style:none')}>Details</summary><div style={css('color:var(--mu);font-size:12.5px;overflow-wrap:anywhere;margin-top:4px')}>{text}</div></details>}
      </div>
      <button onClick={onRetry} style={css('display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:0;border-radius:9px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:13px;font-weight:500')}>Wiederholen</button>
    </div>
  );
}

// Freigabepanel unter einer Antwort mit Vorschlag für die Vorhabenliste. Einmal entschieden, bleibt nur eine kurze Notiz stehen.
function Freigabe({ text, id, on }: { text: string; id: string; on: { einschaetzen: (t: string) => void; notieren: (t: string) => void } }) {
  const key = 'gw.freigabe.' + id;
  const [done, setDone] = React.useState<string | null>(() => { try { return localStorage.getItem(key); } catch { return null; } });
  const [more, setMore] = React.useState(false);
  const mark = (v: string) => { setDone(v); try { localStorage.setItem(key, v); } catch { /* */ } };
  if (done) return <div style={css('font-size:12px;color:var(--mu)')}>{done === 'e' ? '✓ An den Einschätzer übergeben' : done === 'n' ? '✓ Im Notizheft notiert' : 'Nicht übernommen'}</div>;
  const lines = text.split('\n'); const short = lines.length > 6 && !more;
  return (
    <div role="group" aria-label="Vorschlag für die Vorhabenliste" style={css('border:1px solid color-mix(in srgb,var(--acc) 45%,var(--bd));border-radius:12px;padding:12px 14px;background:color-mix(in srgb,var(--acc) 6%,var(--pan));display:flex;flex-direction:column;gap:9px')}>
      <div style={css('font-size:12.5px;font-weight:600')}>Vorschlag für die Vorhabenliste</div>
      <div style={css('font-size:12.5px;line-height:1.5;white-space:pre-wrap;color:var(--tx)')}>{short ? lines.slice(0, 6).join('\n') + ' …' : text}</div>
      {lines.length > 6 && <button onClick={() => setMore(!more)} style={css('align-self:flex-start;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:11.5px;padding:0')}>{more ? 'weniger' : 'alles zeigen'}</button>}
      <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center')}>
        <button onClick={() => { on.einschaetzen(text); mark('e'); }} title="Der Einschätzer teilt den Vorschlag in Vorhaben auf und schätzt Aufwand und Kosten. Danach übernimmst du die Einträge im Vorhabenreiter." style={css('height:30px;padding:0 12px;border:0;border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:12.5px')}>Einschätzen lassen</button>
        <button onClick={() => { on.notieren(text); mark('n'); }} title="Nur als Idee ins Notizheft, ohne Kosten" style={css('height:30px;padding:0 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px')}>Nur notieren</button>
        <button onClick={() => mark('x')} style={css('border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:12px')}>Nicht übernehmen</button>
      </div>
    </div>
  );
}
