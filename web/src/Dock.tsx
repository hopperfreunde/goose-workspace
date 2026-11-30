// Dialoge über dem Eingabefeld: Freigabe, Frage mit Auswahl, Rückfrage des Planers.
// Sie stehen nicht im Verlauf, sondern in einem Block über der Eingabe, und verschwinden, sobald sie beantwortet oder weggeklickt sind.
import React, { useState } from 'react';
import { css } from './css';
import { RueckfrageKarte, type Rueckfrage } from './Rueckfrage';
import { AktionKarte, type Aktion } from './AktionKarte';
import { api } from './api';

export type Frage = { id: string; frage: string; warum: string; optionen: { id: string; text: string; empfohlen: boolean }[] };

// Format, das Goose in einer Antwort schreiben kann (steht auch im Hinweisblock):
//   ```frage
//   Frage: Wie soll die Statuszeile aussehen?
//   Warum: Das entscheidet, ob Hänger auffallen.
//   - Nur Punkte (empfohlen)
//   - Zusätzlich die Zeit
//   ```
// Mehrere Fragen: weitere «Frage:» Zeilen im selben Block oder weitere Blöcke.
export function parseFragen(text: string): Frage[] {
  const out: Frage[] = [];
  const re = /```frage[^\n]*\n([\s\S]*?)(?:```|$)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let cur: Frage | null = null;
    for (const raw of m[1].split('\n')) {
      const l = raw.trim(); if (!l) continue;
      const f = /^Frage:\s*(.+)$/i.exec(l); const w = /^Warum:\s*(.+)$/i.exec(l); const o = /^[-*•]\s+(.+)$/.exec(l);
      if (f) { cur = { id: 'f' + out.length, frage: f[1].trim(), warum: '', optionen: [] }; out.push(cur); }
      else if (cur && w) cur.warum = w[1].trim();
      else if (cur && o) { const rec = /\s*\((empfohlen|Empfehlung)\)\s*$/i.test(o[1]); cur.optionen.push({ id: 'o' + cur.optionen.length, text: o[1].replace(/\s*\((empfohlen|Empfehlung)\)\s*$/i, '').trim(), empfohlen: rec }); }
    }
  }
  return out.filter((f) => f.optionen.length >= 2);
}

const Pi = ({ d, s = 16 }: { d: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
const X = '<path d="M6 6l12 12M18 6L6 18"/>';
const mono = "font-family:'JetBrains Mono',monospace;";
const rahmen = (farbe: string) => 'margin:0 0 10px;border:1px solid var(--bd);border-top:3px solid ' + farbe + ';background:var(--pan2);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:12px';
const knopf = (kind: 'pri' | 'sec' | 'gho') => 'display:inline-flex;align-items:center;gap:6px;border-radius:8px;padding:7px 13px;font-size:12.5px;cursor:pointer;' + (kind === 'pri' ? 'background:var(--acc);color:var(--onacc);border:0;font-weight:600' : kind === 'sec' ? 'background:transparent;color:var(--tx);border:1px solid var(--bd)' : 'background:transparent;color:var(--mu);border:0');

export type Perm = { rid: string; toolCall: any; options: { optionId: string; name: string; kind: string }[] };

function FreigabeBlock({ perm, onPerm }: { perm: Perm; onPerm: (optionId: string) => void }) {
  const cmd = perm.toolCall?.rawInput?.command || perm.toolCall?.rawInput?.path || perm.toolCall?.title || '';
  const has = (k: string) => perm.options.some((o) => o.optionId === k);
  return (
    <div role="group" aria-label="Freigabe angefragt" className="dockkarte" style={css(rahmen('var(--warn)'))}>
      <div style={css('display:flex;align-items:flex-start;gap:8px')}>
        <div style={css('flex:1 1 0;min-width:0')}>
          <div style={css('font-weight:600;font-size:14px')}>Goose möchte etwas ausführen</div>
          <div style={css('font-size:12px;color:var(--mu);margin-top:2px')}>Ohne Freigabe geht er nicht weiter.</div>
        </div>
        {has('reject_once') && <button className="ib" onClick={() => onPerm('reject_once')} aria-label="Ablehnen" title="Ablehnen" style={css('width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center')}><Pi d={X} /></button>}
      </div>
      <div style={css(mono + 'font-size:12.5px;background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:8px 10px;overflow-wrap:anywhere;white-space:pre-wrap;max-height:160px;overflow-y:auto')}>{cmd}</div>
      <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center')}>
        {has('allow_once') && <button onClick={() => onPerm('allow_once')} style={css(knopf('pri'))}><Pi d='<path d="M5 12l5 5 9-10"/>' s={14} />Erlauben</button>}
        {has('allow_always') && <button onClick={() => onPerm('allow_always')} title="Gilt danach für dieses Werkzeug in allen Chats und wird in Goose gespeichert" style={css(knopf('sec'))}>Immer erlauben</button>}
        <span style={css('flex:1 1 0')} />
        {has('reject_once') && <button onClick={() => onPerm('reject_once')} style={css(knopf('gho'))}>Ablehnen</button>}
        {has('reject_always') && <button onClick={() => onPerm('reject_always')} title="Gilt danach für dieses Werkzeug in allen Chats" style={css(knopf('gho') + 'text-decoration:underline')}>Immer ablehnen</button>}
      </div>
    </div>
  );
}

function FrageBlock({ fragen, onSend, onClose }: { fragen: Frage[]; onSend: (text: string) => void; onClose: () => void }) {
  const [idx, setIdx] = useState(0);
  const [pick, setPick] = useState<Record<string, string>>(() => Object.fromEntries(fragen.map((f) => [f.id, (f.optionen.find((o) => o.empfohlen) || { id: '' }).id])));
  const [free, setFree] = useState<Record<string, string>>({});
  const f = fragen[idx]; const last = idx === fragen.length - 1;
  const antwort = (q: Frage) => (pick[q.id] === 'skip' ? 'Entscheide du.' : pick[q.id] === 'frei' ? (free[q.id] || '').trim() : (q.optionen.find((o) => o.id === pick[q.id]) || { text: '' }).text);
  const ok = (q: Frage) => pick[q.id] === 'skip' || (pick[q.id] === 'frei' ? (free[q.id] || '').trim().length > 0 : !!pick[q.id]);
  const send = () => { onSend(fragen.length === 1 ? antwort(fragen[0]) : fragen.map((q, i) => (i + 1) + '. ' + q.frage + ' → ' + antwort(q)).join('\n')); };
  const weiter = () => { if (last) send(); else setIdx(idx + 1); };
  const row = (sel: boolean) => 'display:flex;align-items:flex-start;gap:10px;padding:9px 11px;border:1px solid ' + (sel ? 'var(--acc)' : 'var(--bd)') + ';border-radius:10px;cursor:pointer;background:' + (sel ? 'color-mix(in srgb,var(--acc) 12%,transparent)' : 'transparent') + ';text-align:left;color:var(--tx);font:inherit;font-size:13.5px;width:100%';
  const dot = (sel: boolean) => <span style={css('flex:0 0 auto;margin-top:2px;width:16px;height:16px;border-radius:50%;border:2px solid ' + (sel ? 'var(--acc)' : 'var(--bd)') + ';display:inline-flex;align-items:center;justify-content:center')}>{sel && <span style={css('width:8px;height:8px;border-radius:50%;background:var(--acc)')} />}</span>;
  return (
    <div role="group" aria-label="Frage von Goose" className="dockkarte" style={css(rahmen('var(--acc)'))}>
      <div style={css('display:flex;align-items:flex-start;gap:8px')}>
        <div style={css('flex:1 1 0;min-width:0')}>
          <div style={css('font-weight:600;font-size:14px')}>{f.frage}</div>
          {f.warum && <div style={css('font-size:12px;color:var(--mu);margin-top:2px')}>{f.warum}</div>}
        </div>
        {fragen.length > 1 && (
          <span style={css('display:inline-flex;gap:4px;align-items:center;flex:0 0 auto;margin-top:4px')} aria-label={'Frage ' + (idx + 1) + ' von ' + fragen.length}>
            {fragen.map((q, i) => <span key={q.id} style={css('height:6px;border-radius:3px;background:' + (i <= idx ? 'var(--acc)' : 'var(--bd)') + ';width:' + (i === idx ? '22px' : '8px'))} />)}
            <span style={css('font-size:11.5px;color:var(--mu);margin-left:6px;white-space:nowrap')}>Frage {idx + 1} von {fragen.length}</span>
          </span>
        )}
        <button className="ib" onClick={onClose} aria-label="Wegklicken" title="Wegklicken, ohne zu antworten" style={css('flex:0 0 auto;width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center')}><Pi d={X} /></button>
      </div>
      {f.optionen.map((o) => (
        <button key={o.id} onClick={() => setPick({ ...pick, [f.id]: o.id })} style={css(row(pick[f.id] === o.id))}>
          {dot(pick[f.id] === o.id)}<span style={css('flex:1 1 0')}>{o.text}</span>
          {o.empfohlen && <span style={css('flex:0 0 auto;font-size:11px;color:var(--acc);border:1px solid var(--acc);border-radius:999px;padding:0 7px')}>empfohlen</span>}
        </button>
      ))}
      <button onClick={() => setPick({ ...pick, [f.id]: 'frei' })} style={css(row(pick[f.id] === 'frei'))}>{dot(pick[f.id] === 'frei')}<span style={css('flex:1 1 0')}>Etwas anderes</span></button>
      {pick[f.id] === 'frei' && <textarea autoFocus rows={2} value={free[f.id] || ''} onChange={(e) => setFree({ ...free, [f.id]: e.target.value })} placeholder="Schreib in eigenen Worten, was du willst" style={css('width:100%;box-sizing:border-box;border:1px solid var(--bd);border-radius:10px;background:var(--bg);color:var(--tx);font:inherit;font-size:13px;padding:9px 11px;resize:vertical')} />}
      <div style={css('display:flex;gap:8px;align-items:center')}>
        {idx > 0 && <button onClick={() => setIdx(idx - 1)} style={css(knopf('gho'))}>Zurück</button>}
        <span style={css('flex:1 1 0')} />
        <button onClick={() => { setPick({ ...pick, [f.id]: 'skip' }); if (last) { onSend(fragen.length === 1 ? 'Entscheide du.' : fragen.map((q, i) => (i + 1) + '. ' + q.frage + ' → ' + (q.id === f.id ? 'Entscheide du.' : antwort(q))).join('\n')); } else setIdx(idx + 1); }} style={css(knopf('sec'))}>Überspringen</button>
        <button disabled={!ok(f)} onClick={weiter} style={css(knopf('pri') + (ok(f) ? '' : 'opacity:.45;cursor:default;'))}>{last ? 'Senden' : 'Weiter'}</button>
      </div>
    </div>
  );
}

export type Zweig = { da: boolean; offen?: boolean; basis?: string; branch?: string; anzahl?: number; ungesichert?: number; konflikt?: string; selbst?: boolean; vorschau?: { url: string } | null };

// «Goose ist fertig»: nur bei Chats mit eigenem Arbeitszweig und offenen Änderungen. Verschwindet nach Übernehmen, per X oder bei der nächsten Nachricht.
export function FertigBlock({ chatId, refresh, onClose, onGit, onUebernommen, notify }: { chatId: string; refresh: string; onClose: () => void; onGit: () => void; onUebernommen: (selbst: boolean) => void; notify: (m: string) => void }) {
  const [z, setZ] = useState<Zweig | null>(null); const [busy, setBusy] = useState('');
  const load = () => api('/api/chats/' + chatId + '/zweig').then(setZ).catch(() => setZ(null));
  React.useEffect(() => { setZ(null); load(); }, [chatId, refresh]);
  if (!z || !z.da || !z.offen) return null;
  const run = async (k: string, f: () => Promise<any>) => { setBusy(k); try { await f(); } catch (e: any) { notify(e.message); } setBusy(''); load(); };
  const testen = () => run('t', async () => { const r = await api('/api/chats/' + chatId + '/zweig/vorschau', { method: 'POST', body: {} }); window.dispatchEvent(new CustomEvent('webui-aenderung', { detail: { url: r.url } })); });
  const uebernehmen = () => run('u', async () => { const r = await api('/api/chats/' + chatId + '/zweig/uebernehmen', { method: 'POST', body: {} }); onUebernommen(!!r.selbst); });
  const n = z.anzahl || 0;
  return (
    <div role="group" aria-label="Goose ist fertig" className="dockkarte" style={css(rahmen('var(--ok)'))}>
      <div style={css('display:flex;align-items:flex-start;gap:8px')}>
        <div style={css('flex:1 1 0;min-width:0')}>
          <div style={css('font-weight:600;font-size:14px')}>Goose ist fertig</div>
          <div style={css('font-size:12px;color:var(--mu);margin-top:2px')}>{n ? n + (n === 1 ? ' Datei geändert' : ' Dateien geändert') : 'Änderungen im Arbeitszweig'}{z.ungesichert ? ', ' + z.ungesichert + ' noch nicht gesichert' : ''}. Sie liegen auf einem eigenen Zweig und berühren den Hauptzweig erst nach Übernehmen.</div>
        </div>
        <button className="ib" onClick={onClose} aria-label="Schließen" title="Später" style={css('width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center')}><Pi d={X} s={16} /></button>
      </div>
      {z.konflikt && <div style={css('font-size:12.5px;color:var(--warn)')}>Konflikt mit {z.basis}: {z.konflikt}</div>}
      <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center')}>
        {z.selbst && (z.vorschau
          ? <><button onClick={() => window.dispatchEvent(new CustomEvent('webui-aenderung', { detail: { url: z.vorschau!.url } }))} style={css(knopf('sec'))}>Test öffnen</button><button disabled={!!busy} onClick={() => run('s', () => api('/api/chats/' + chatId + '/zweig/vorschau', { method: 'DELETE', body: {} }))} style={css(knopf('gho'))}>Test beenden</button></>
          : <button disabled={!!busy} onClick={testen} title="Startet den Code dieses Zweigs im Änderungsserver mit einer Kopie deiner Daten" style={css(knopf('sec'))}>{busy === 't' ? 'Startet…' : 'Testen'}</button>)}
        <button disabled={!!busy || !!z.konflikt} onClick={uebernehmen} title="Führt den Zweig in den Hauptzweig zusammen" style={css(knopf('pri'))}><Pi d='<path d="M5 12l5 5 9-10"/>' s={14} />{busy === 'u' ? 'Übernimmt…' : 'Übernehmen'}</button>
        <button onClick={onGit} style={css(knopf('gho'))}>Änderungen ansehen</button>
        <span style={css('flex:1 1 0')} />
        <button onClick={onClose} style={css(knopf('gho'))}>Später</button>
      </div>
    </div>
  );
}

export type Unterbrochen = { art: string; at: string; titel: string };

// Nach einem Einspielen oder einem Ausfall von LiteLLM wurde ein Durchgang abgerissen. Der Chat bleibt
// angehalten, bis der Nutzer entscheidet; Fortsetzen kostet wieder einen vollen Kontextdurchlauf.
export function UnterbrochenBlock({ chatId, u, onClose, notify }: { chatId: string; u: Unterbrochen; onClose: () => void; notify: (m: string) => void }) {
  const [busy, setBusy] = useState('');
  const grund = u.art === 'litellm' ? 'LiteLLM war kurz nicht erreichbar.' : u.art === 'einspielen' ? 'Beim Einspielen neuer Änderungen wurde der Server neu gestartet.' : 'Der Durchgang wurde abgerissen.';
  const wann = (() => { const d = new Date(u.at); return isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' Uhr'; })();
  const geh = async (k: 'f' | 'v', pfad: string) => {
    setBusy(k);
    try { await api('/api/chats/' + chatId + pfad, { method: 'POST', body: {} }); onClose(); }
    catch (e: any) { notify(e.message); setBusy(''); }
  };
  return (
    <div role="group" aria-label="Chat unterbrochen" className="dockkarte" style={css(rahmen('var(--warn)'))}>
      <div style={css('display:flex;align-items:flex-start;gap:8px')}>
        <div style={css('flex:1 1 0;min-width:0')}>
          <div style={css('font-weight:600;font-size:14px')}>Unterbrochen</div>
          <div style={css('font-size:12px;color:var(--mu);margin-top:2px')}>{grund}{wann ? ' Stand ' + wann + '.' : ''} Der Chat arbeitet nicht weiter, bis du ihn startest.</div>
        </div>
        <button className="ib" disabled={!!busy} onClick={() => geh('v', '/unterbrochen/verwerfen')} aria-label="Wegklicken" title="Wegklicken, ohne fortzufahren" style={css('width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center')}><Pi d={X} /></button>
      </div>
      <div style={css('font-size:12px;color:var(--mu)')}>Fortsetzen setzt einen kurzen Text an Goose und kostet wieder einen vollen Kontextdurchlauf.</div>
      <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center')}>
        <button disabled={!!busy} onClick={() => geh('f', '/fortsetzen')} style={css(knopf('pri'))}><Pi d='<path d="M5 12l5 5 9-10"/>' s={14} />{busy === 'f' ? 'Setzt fort…' : 'Fortsetzen'}</button>
        <span style={css('flex:1 1 0')} />
        <button disabled={!!busy} onClick={() => geh('v', '/unterbrochen/verwerfen')} style={css(knopf('gho'))}>{busy === 'v' ? 'Verwirft…' : 'Verwerfen'}</button>
      </div>
    </div>
  );
}

export function Dock(p: {
  perm: Perm | null; onPerm: (optionId: string) => void;
  rueckfrage: Rueckfrage | null; onRueckfrage: (id: string, a: any[]) => Promise<void> | void;
  aktion?: Aktion | null; onAktion: (id: string, option: string, text?: string) => Promise<void> | void;
  frage: { id: string; fragen: Frage[] } | null; onFrage: (text: string) => void; onFrageWeg: (id: string) => void;
  unterbrochen?: { chatId: string; u: Unterbrochen } | null; onUnterbrochenWeg?: () => void; notify?: (m: string) => void;
  fertig?: React.ReactNode;
}) {
  // Der Inhalt steckt in einem eigenen Halter, damit die Oberfläche dieselbe Karte an zwei Stellen zeigen kann:
  // über der Eingabe (große Bildschirme) oder am Ende des Verlaufs (kleine Bildschirme, gescrollt wird der Chat).
  // Sichtbar ist immer nur eine der beiden Fassungen, gesteuert über .dockhalter und .dockImVerlauf in styles.css.
  let inhalt: React.ReactNode = null;
  if (p.perm) inhalt = <FreigabeBlock perm={p.perm} onPerm={p.onPerm} />;
  else if (p.aktion) inhalt = <div style={css('margin:0 0 10px')}><AktionKarte key={p.aktion.id} ak={p.aktion} onSend={(option, text) => p.onAktion(p.aktion!.id, option, text)} /></div>;
  else if (p.rueckfrage) inhalt = <div style={css('margin:0 0 10px')}><RueckfrageKarte key={p.rueckfrage.id} rf={p.rueckfrage} onSend={(a) => p.onRueckfrage(p.rueckfrage!.id, a)} /></div>;
  else if (p.frage) inhalt = <FrageBlock key={p.frage.id} fragen={p.frage.fragen} onSend={p.onFrage} onClose={() => p.onFrageWeg(p.frage!.id)} />;
  else if (p.unterbrochen) inhalt = <UnterbrochenBlock key={p.unterbrochen.chatId + p.unterbrochen.u.at} chatId={p.unterbrochen.chatId} u={p.unterbrochen.u} onClose={() => p.onUnterbrochenWeg?.()} notify={(m) => p.notify?.(m)} />;
  else inhalt = p.fertig || null;
  if (!inhalt) return null;
  return <div className="dockhalter">{inhalt}</div>;
}

export type Kontext = { used: number; schwelle: number; limit: number; anteil: number; summary: number; komp?: { von: number; auf: number; at: number } | null; pending?: boolean; pendingSeit?: number };

// Der Füllstand des Kontexts wird nicht dauerhaft angezeigt. Nur während Goose den Verlauf
// zusammenfasst, steht hier ein Balken mit Prozentwert; danach verschwindet er wieder und es bleibt
// kurz die Zeile stehen, worauf die Zusammenfassung geführt hat. Ob gerade zusammengefasst wird,
// meldet Goose selbst (autoCompactionPending), der Server reicht es als pending durch.
export function KontextBalken({ k }: { k: Kontext | null | undefined }) {
  const z = (n: number) => Number(n || 0).toLocaleString('de-DE');
  if (!k || !k.schwelle) return null;
  const frisch = !k.pending && k.komp && Date.now() - k.komp.at < 60 * 1000 ? k.komp : null;
  if (frisch) {
    return <div style={css('margin:0 0 8px;font-size:11.5px;color:var(--ok)')}>{'Kontext zusammengefasst: ' + z(frisch.von) + ' → ' + z(frisch.auf) + ' Tokens'}</div>;
  }
  if (!k.pending) return null;
  // Sicherheitsnetz: laeuft die Zusammenfassung laenger als 90 Sekunden, bleibt der Balken nicht stehen.
  if (k.pendingSeit && Date.now() - k.pendingSeit > 90 * 1000) return null;
  const pct = Math.min(100, Math.max(0, Math.round(((k.used || 0) / k.schwelle) * 100)));
  return (
    <div style={css('display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:11.5px;color:var(--warn)')} title={'Goose fasst den Verlauf zusammen. Stand ' + z(k.used) + ' von ' + z(k.schwelle) + ' Tokens, Fenster ' + z(k.limit) + ' Tokens. Danach beginnt der Verlauf verkleinert von vorn, der alte Verlauf bleibt oben lesbar.'}>
      <span style={css('white-space:nowrap')}>{'Kontext wird zusammengefasst'}</span>
      <span style={css('flex:1 1 0;min-width:60px;height:6px;border-radius:3px;background:var(--bd);overflow:hidden;display:block')}><span style={css('display:block;height:100%;width:' + pct + '%;background:var(--warn);animation:gpulse 1.6s ease-in-out infinite')} /></span>
      <span style={css('white-space:nowrap')}>{pct + ' %'}</span>
    </div>
  );
}
