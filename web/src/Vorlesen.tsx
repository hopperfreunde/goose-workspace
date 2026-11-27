// Vorlesen mit der Sprachausgabe des Browsers: ein Satz nach dem anderen, damit sich Pause, Stopp, Tempo und Startpunkt sauber steuern lassen.
// Eine Äußerung zugleich verhindert die bekannten Aussetzer von Chromium bei langen Texten und bei der Warteschlange.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { css } from './css';
import { cleanSpeechText, extractReadableText } from './ttsText';

type Status = 'idle' | 'play' | 'pause';
type St = { status: Status; id: string; i: number; n: number; rate: number; fehler: string; quelle: string };
export const TEMPI = [0.75, 1, 1.25, 1.5, 1.75, 2];

const subs = new Set<(s: St) => void>();
let queue: string[] = []; let gen = 0; let lang = 'de-DE'; let lokal = false; let ohneStimme = false; let halt: SpeechSynthesisUtterance | null = null; let wach: any = null; let server = false; let audio: HTMLAudioElement | null = null; let azure: boolean | null = null;
const token = (document.querySelector('meta[name="app-token"]') as HTMLMetaElement | null)?.content || '';
const state: St = { status: 'idle', id: '', i: 0, n: 0, rate: (() => { try { const r = Number(localStorage.getItem('vorlesenTempo')); return TEMPI.includes(r) ? r : 1; } catch { return 1; } })(), fehler: '', quelle: '' };
const emit = () => { const s = { ...state }; subs.forEach((f) => f(s)); };
export const ttsOk = () => typeof window !== 'undefined';
const browserOk = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
function audioStop() { if (audio) { try { audio.pause(); } catch { /* */ } audio = null; } }
// Rückfall: der Server erzeugt den Satz mit der Windows Stimme, der Browser spielt ihn ab (Tempo über die Wiedergaberate)
function konfig(): Promise<void> { return azure !== null ? Promise.resolve() : fetch('/api/tts/settings', { headers: { 'x-token': token } }).then((r) => r.json()).then((c) => { azure = !!c.azure; }).catch(() => { azure = false; }); }
async function ueberServer(my: number) {
  if (my !== gen || state.status !== 'play') return;
  if (state.i >= queue.length) { state.status = 'idle'; state.id = ''; emit(); return; }
  try {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': token }, body: JSON.stringify({ text: queue[state.i], lang }) });
    if (!r.ok) throw new Error('Server ' + r.status);
    const xt = r.headers.get('x-tts') || ''; state.quelle = ({ azure: 'Azure Stimme', eleven: 'ElevenLabs Stimme', openai: 'OpenAI Stimme' } as Record<string, string>)[xt] || 'Windows Stimme'; emit(); console.info('Vorlesen:', state.quelle);
    const url = URL.createObjectURL(await r.blob()); if (my !== gen) { URL.revokeObjectURL(url); return; }
    const a = new Audio(url); a.playbackRate = state.rate; (a as any).preservesPitch = true; audio = a;
    a.onended = () => { URL.revokeObjectURL(url); if (my !== gen) return; state.i++; emit(); ueberServer(my); };
    a.onerror = () => { if (my !== gen) return; state.status = 'idle'; state.id = ''; state.fehler = 'Die Wiedergabe der Windows Stimme schlug fehl.'; emit(); };
    try { await (a as any).setSinkId?.('default'); } catch { /* Standardgerät bleibt Sache des Browsers */ } // immer das in Windows eingestellte Standardgerät
    await a.play();
  } catch (e: any) { if (my !== gen) return; state.status = 'idle'; state.id = ''; state.fehler = 'Sprachausgabe nicht erreichbar: ' + (e && e.message ? e.message : e); emit(); }
}

function guessLang(t: string): string {
  const de = (t.match(/\b(der|die|das|und|ist|nicht|ein|eine|mit|für|auf|zu|den|dem|von|sie|ich)\b/gi) || []).length;
  const en = (t.match(/\b(the|and|is|are|of|to|in|that|with|for|you|it)\b/gi) || []).length;
  return en > de ? 'en-US' : 'de-DE';
}
export function saetze(text: string): string[] {
  const chunks = text.replace(/\s+/g, ' ').match(/[^.!?:;]+[.!?:;]?\s*/g) || [text];
  const out: string[] = []; let cur = '';
  for (const c of chunks) { if ((cur + c).length > 220 && cur) { out.push(cur.trim()); cur = c; } else cur += c; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// Stimmen laden in Chromium verzögert: bis zu 1,5 s auf die Liste warten
async function stimmen(): Promise<SpeechSynthesisVoice[]> {
  const syn = window.speechSynthesis; let v = syn.getVoices();
  for (let k = 0; k < 15 && !v.length; k++) { await new Promise((r) => setTimeout(r, 100)); v = syn.getVoices(); }
  return v;
}
async function weiter(my: number) {
  if (my !== gen || state.status !== 'play') return;
  if (state.i >= queue.length) { state.status = 'idle'; state.id = ''; emit(); return; }
  await konfig(); if (my !== gen) return;
  if (server || azure || !browserOk()) return ueberServer(my);
  const syn = window.speechSynthesis; const all = await stimmen(); if (my !== gen) return;
  if (!all.length) { server = true; return ueberServer(my); }
  const passend = all.filter((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  const voice = ohneStimme ? undefined : (lokal ? passend.find((v) => v.localService) : passend.find((v) => /natural/i.test(v.name)) || passend.find((v) => v.localService) || passend[0]) || passend[0]; // Edge: die neuronalen Online Stimmen klingen deutlich besser
  const u = new SpeechSynthesisUtterance(queue[state.i]); u.lang = lang; u.rate = state.rate; if (voice) u.voice = voice;
  let gestartet = false; let fertig = false; const t0 = Date.now();
  const ende = () => { if (fertig || my !== gen) return; fertig = true; clearInterval(wach); state.i++; emit(); weiter(my); };
  u.onstart = () => { gestartet = true; };
  u.onend = ende;
  u.onerror = (e) => {
    if (my !== gen || e.error === 'interrupted' || e.error === 'canceled') return;
    fertig = true; clearInterval(wach);
    // Online Stimmen scheitern oft am Netz: erst mit einer lokalen, dann ohne gewählte Stimme wiederholen
    if (!lokal && voice && !voice.localService) { lokal = true; weiter(my); return; }
    if (!ohneStimme && voice) { ohneStimme = true; weiter(my); return; }
    server = true; weiter(my);
  };
  // Wächter: manche Browser melden das Ende nicht oder starten nie
  clearInterval(wach);
  wach = setInterval(() => {
    if (my !== gen || fertig) { clearInterval(wach); return; }
    const dt = Date.now() - t0;
    if (gestartet && dt > 700 && !syn.speaking && !syn.pending) { ende(); return; }
    if (!gestartet && dt > 2000) {
      clearInterval(wach); fertig = true; syn.cancel();
      server = true; weiter(my);
    }
  }, 300);
  halt = u; state.quelle = 'Browserstimme'; emit(); console.info('Vorlesen: Browserstimme', voice && voice.name); syn.speak(u); // Verweis behalten, sonst räumt Chromium die Äußerung mitten im Satz ab
}
function ab(k: number) {
  const syn: any = browserOk() ? window.speechSynthesis : { cancel() { /* ohne Browserstimme */ } }; gen++; const my = gen; audioStop(); if (browserOk()) syn.cancel(); state.i = k; state.status = 'play'; state.fehler = ''; emit();
  setTimeout(() => weiter(my), 80); // direkt nach cancel() verschluckt Chromium sonst die nächste Äußerung
}
export const tts = {
  state: () => ({ ...state }),
  subscribe(f: (s: St) => void) { subs.add(f); return () => { subs.delete(f); }; },
  start(id: string, text: string) { const rein = cleanSpeechText(text); if (!ttsOk() || !rein) return; queue = saetze(rein); lang = guessLang(rein); lokal = false; ohneStimme = false; server = false; state.id = id; state.n = queue.length; ab(0); },
  pause() { if (state.status !== 'play') return; gen++; clearInterval(wach); audioStop(); if (browserOk()) window.speechSynthesis.cancel(); state.status = 'pause'; emit(); },
  resume() { if (state.status === 'pause') ab(state.i); },
  stop() { gen++; clearInterval(wach); audioStop(); if (browserOk()) window.speechSynthesis.cancel(); halt = null; state.status = 'idle'; state.id = ''; emit(); },
  setRate(r: number) { state.rate = r; try { localStorage.setItem('vorlesenTempo', String(r)); } catch { /* ohne Merken */ } if (state.status === 'play') ab(state.i); else emit(); },
};
export function useTts(): St { const [s, setS] = useState<St>(tts.state()); useEffect(() => tts.subscribe(setS), []); return s; }

const ic = (d: string) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
const D = { laut: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>', pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 5l12 7-12 7z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>' };
const knopf = 'display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px;';
export const tempoText = (r: number) => String(r).replace('.', ',') + '×';

function TempoMenue({ x, y, zu }: { x: number; y: number; zu: () => void }) {
  const s = useTts();
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') zu(); }; const d = () => zu(); document.addEventListener('keydown', k); setTimeout(() => document.addEventListener('mousedown', d), 0); return () => { document.removeEventListener('keydown', k); document.removeEventListener('mousedown', d); }; }, []);
  return createPortal(
    <div role="menu" aria-label="Vorlesen" onMouseDown={(e) => e.stopPropagation()} style={css('position:fixed;z-index:60;left:' + Math.min(x, window.innerWidth - 190) + 'px;top:' + Math.max(8, y) + 'px;width:176px;padding:6px;border:1px solid var(--bd);border-radius:10px;background:var(--pan2);box-shadow:0 10px 28px rgba(0,0,0,.4);font-size:13px')}>
      <div style={css('padding:4px 8px 6px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--mu)')}>Geschwindigkeit</div>
      {TEMPI.map((r) => <button key={r} role="menuitemradio" aria-checked={s.rate === r} onClick={() => { tts.setRate(r); zu(); }} style={css('display:flex;width:100%;align-items:center;gap:8px;padding:6px 8px;border:0;border-radius:7px;background:' + (s.rate === r ? 'color-mix(in srgb,var(--acc) 14%,transparent)' : 'transparent') + ';color:var(--tx);cursor:pointer;text-align:left;font-size:13px')}><span style={css('width:14px;color:var(--acc)')}>{s.rate === r ? '✓' : ''}</span>{tempoText(r)}{r === 1 ? <span style={css('color:var(--mu);font-size:11.5px')}>normal</span> : null}</button>)}
    </div>, document.body
  );
}

// Steuerung des globalen Symbols: Play/Pause, Stopp und Tempo an einer Stelle
function SteuerMenue({ x, y, zu }: { x: number; y: number; zu: () => void }) {
  const s = useTts();
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') zu(); }; const d = () => zu(); document.addEventListener('keydown', k); setTimeout(() => document.addEventListener('mousedown', d), 0); return () => { document.removeEventListener('keydown', k); document.removeEventListener('mousedown', d); }; }, []);
  const b = 'display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px;';
  return createPortal(
    <div role="dialog" aria-label="Vorlesen steuern" onMouseDown={(e) => e.stopPropagation()} style={css('position:fixed;z-index:60;left:' + Math.min(Math.max(8, x), Math.max(8, window.innerWidth - 202)) + 'px;top:' + Math.max(8, y) + 'px;width:186px;padding:6px;border:1px solid var(--bd);border-radius:10px;background:var(--pan2);box-shadow:0 10px 28px rgba(0,0,0,.4);font-size:13px')}>
      <div style={css('display:flex;align-items:center;gap:4px;padding:2px 2px 6px')}>
        <button className="ib" onClick={() => (s.status === 'play' ? tts.pause() : tts.resume())} title={s.status === 'play' ? 'Pausieren' : 'Fortsetzen'} aria-label={s.status === 'play' ? 'Pausieren' : 'Fortsetzen'} style={css(b + 'color:var(--acc)')}>{ic(s.status === 'play' ? D.pause : D.play)}</button>
        <button className="ib" onClick={() => { tts.stop(); zu(); }} title="Vorlesen beenden" aria-label="Vorlesen beenden" style={css(b)}>{ic(D.stop)}</button>
        <span style={css('margin-left:auto;padding-right:4px;font-size:11.5px;color:var(--mu);font-variant-numeric:tabular-nums')}>{Math.min(s.i + 1, s.n)}/{s.n}</span>
      </div>
      <div style={css('padding:4px 8px 6px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--mu)')}>Geschwindigkeit</div>
      <div style={css('display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px')}>
        {TEMPI.map((r) => <button key={r} role="menuitemradio" aria-checked={s.rate === r} onClick={() => tts.setRate(r)} title={'Tempo ' + tempoText(r)} style={css('height:28px;border:0;border-radius:7px;background:' + (s.rate === r ? 'color-mix(in srgb,var(--acc) 14%,transparent)' : 'transparent') + ';color:' + (s.rate === r ? 'var(--acc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;font-variant-numeric:tabular-nums')}>{tempoText(r)}</button>)}
      </div>
    </div>, document.body
  );
}

// Globales Symbol oben rechts im Chat: erscheint, sobald irgendwo vorgelesen wird, egal über welchen Startweg
export function VorleseSymbol() {
  const s = useTts(); const [m, setM] = useState<{ x: number; y: number } | null>(null);
  if (!ttsOk() || s.status === 'idle') return null;
  const auf = (e: React.MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setM(m ? null : { x: Math.max(8, r.right - 186), y: r.bottom + 8 }); };
  return (
    <>
      <button className="ib" onClick={auf} aria-expanded={!!m} aria-haspopup="dialog" title={(s.status === 'play' ? 'Vorlesen läuft' : 'Vorlesen pausiert') + ' · ' + tempoText(s.rate) + ' · Klick öffnet die Steuerung'} aria-label="Vorlesen steuern" style={css('position:absolute;right:18px;top:8px;z-index:58;width:44px;height:44px;padding:0;border:1px solid var(--bd);border-radius:50%;background:var(--pan2);color:var(--acc);box-shadow:0 8px 22px rgba(0,0,0,.35);display:inline-flex;align-items:center;justify-content:center;cursor:pointer')}>
        {ic(D.laut)}
        <span aria-hidden="true" style={css('position:absolute;right:7px;bottom:7px;width:8px;height:8px;border-radius:50%;background:' + (s.status === 'play' ? 'var(--acc)' : 'var(--mu)'))} />
      </button>
      {m && <SteuerMenue x={m.x} y={m.y} zu={() => setM(null)} />}
    </>
  );
}

// Knopf unter der Antwort: Klick startet, danach Pause und Stopp; Rechtsklick wählt die Geschwindigkeit
export function VorlesenKnopf({ id, text }: { id: string; text: string }) {
  const s = useTts(); const [m, setM] = useState<{ x: number; y: number } | null>(null);
  if (!ttsOk() || !text) return null;
  const mine = s.id === id && s.status !== 'idle';
  const menu = (e: React.MouseEvent) => { e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setM({ x: r.left, y: Math.max(8, r.top - 8 - (TEMPI.length * 32 + 44)) }); };
  return (
    <span onContextMenu={menu} style={css('display:inline-flex;align-items:center;gap:0')}>
      {!mine && <button className="ib" onClick={() => tts.start(id, text)} title={'Vorlesen mit ' + tempoText(s.rate) + '. Rechtsklick: Geschwindigkeit wählen. Text markieren und «Ab hier vorlesen» wählen startet an einer beliebigen Stelle.' + (s.fehler && s.id === '' ? ' ' + s.fehler : '')} aria-label="Vorlesen" style={css(knopf)}>{ic(D.laut)}</button>}
      {mine && <>
        <button className="ib" onClick={() => (s.status === 'play' ? tts.pause() : tts.resume())} title={s.status === 'play' ? 'Pausieren' : 'Fortsetzen'} aria-label={s.status === 'play' ? 'Pausieren' : 'Fortsetzen'} style={css(knopf + 'color:var(--acc)')}>{ic(s.status === 'play' ? D.pause : D.play)}</button>
        <button className="ib" onClick={() => tts.stop()} title="Vorlesen beenden" aria-label="Vorlesen beenden" style={css(knopf)}>{ic(D.stop)}</button>
        <button className="ib" onClick={menu} onContextMenu={menu} title="Geschwindigkeit wählen" style={css(knopf + 'font-variant-numeric:tabular-nums')}>{tempoText(s.rate)}</button>
        <span style={css('font-size:11.5px;color:var(--mu);margin-left:4px;font-variant-numeric:tabular-nums')}>{Math.min(s.i + 1, s.n)}/{s.n}{s.quelle ? ' · ' + s.quelle : ''}</span>
      </>}
      {s.fehler && !mine && s.id === '' && <span role="alert" style={css('font-size:11.5px;color:var(--err);margin-left:6px;max-width:320px')}>{s.fehler}</span>}
      {m && <TempoMenue x={m.x || 20} y={m.y || 120} zu={() => setM(null)} />}
    </span>
  );
}

// Eigene Leiste über markiertem Text, statt der Minileiste des Browsers
export type Auswahl = { x: number; y: number; nur: string; ab: string };
export function AuswahlLeiste({ a, onCopy, zu }: { a: Auswahl; onCopy: (t: string) => void; zu: () => void }) {
  const s = useTts();
  const b = 'display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px;white-space:nowrap;';
  const go = (f: () => void) => () => { f(); window.getSelection()?.removeAllRanges(); zu(); };
  return (
    <div role="toolbar" aria-label="Auswahl" onMouseDown={(e) => e.preventDefault()} style={css('position:fixed;z-index:55;left:' + Math.max(8, Math.min(a.x - 150, window.innerWidth - 400)) + 'px;top:' + Math.max(8, a.y - 44) + 'px;display:flex;align-items:center;gap:2px;padding:4px;border:1px solid var(--bd);border-radius:11px;background:var(--pan2);box-shadow:0 10px 28px rgba(0,0,0,.4)')}>
      <button className="ib" onClick={go(() => tts.start('auswahl', a.ab))} title={'Liest vom Anfang der Markierung bis zum Ende dieser Nachricht vor, mit ' + tempoText(s.rate)} style={css(b)}>{ic(D.laut)}Ab hier vorlesen</button>
      <button className="ib" onClick={go(() => tts.start('auswahl', a.nur))} title="Liest nur den markierten Text vor" style={css(b)}>Nur Auswahl</button>
      <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
      <button className="ib" onClick={go(() => onCopy(a.nur))} title="Markierten Text kopieren" style={css(b)}>Kopieren</button>
    </div>
  );
}
// Auswahl lesen: markierter Text und der Rest der Nachricht ab dem Beginn der Markierung (ohne Codeblöcke und Knöpfe)
export function leseAuswahl(root: HTMLElement | null): Auswahl | null {
  const sel = window.getSelection(); if (!root || !sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const r = sel.getRangeAt(0); const nur = sel.toString().trim(); if (nur.length < 2) return null;
  if (!root.contains(r.commonAncestorContainer)) return null;
  const el = (r.startContainer.nodeType === 1 ? r.startContainer as Element : r.startContainer.parentElement); const msg = el && el.closest('.msg');
  let ab = nur;
  if (msg) { const rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEnd(msg, msg.childNodes.length); ab = extractReadableText(rest.cloneContents()) || nur; }
  const rect = r.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top, nur, ab };
}
