// Reiter Lauf in drei Ebenen (Schritt S8):
//   1. "Läuft gerade, alle Projekte" - je arbeitendem Projekt eine Zeile, Subagenten nur gezählt
//   2. "Dieses Projekt im Detail" - alle Rollen, Zeitleiste, arbeitende Chats dieses Projekts
//   3. "Letzte Läufe" - nur für das aktuelle Projekt, mit Ausblenden und Messung verwerfen
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Wer = { text: string; art: string; warn: string; ausweich: boolean; info: string; anbieter?: string; lokal?: boolean } | null;
type Live = { id: string; titel: string; start: number; schritt: string; wer: Wer; schritte: { rolle: string; abo: string | null; rueckfall: boolean; t: number }[]; modelle: { rolle: string; modell: string; req: number; tok: number }[] };
type Hist = { id: string; titel: string; at: string; modus: string; profil: string; netSec: number; tok: number; verworfen?: boolean; wer: { abo: { rolle: string; abo: string; rueckfall: boolean }[]; litellm: { rolle: string; modell: string; req: number; tok: number }[] } | null };
type VRow = { pid: string; projekt: string; itemId: string; nr: string; titel: string; chatId: string; schritt: string; start: number; netSec: number; zustand: 'arbeitet' | 'wartet' | 'haengt'; rolle: string; modell: string; abo: boolean; lokal: boolean; schritte: number; letzteRolle: string };
type LaufChat = { id: string; titel: string; projekt: string | null; projektName: string | null; wartetAufDich: boolean; zustand: string; seit: number; zuletzt: number; jetzt: number; rolle?: string; modell?: string; aufrufe?: number; anbieter?: string; lokal?: boolean };
type LaufDaten = { chats: LaufChat[]; vorhaben: VRow[]; jetzt: number; at: number };

const mu = 'color:var(--mu);font-size:12px;line-height:1.45;';
const kt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : n >= 1000 ? Math.round(n / 1000) + ' k' : String(Math.round(n)));
const dauer = (s: number) => (s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' Min');
const uhr = (t: number | string) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const chip = (c: string) => 'display:inline-block;padding:2px 8px;border-radius:999px;border:1px solid ' + c + ';font-size:12px;color:var(--tx);';
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const knopf = 'border:1px solid var(--bd);background:transparent;color:var(--tx);border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer';
const zustandsText = (z: string, ruhe: number) => (z === 'wartet' ? 'Wartet auf dich' : z === 'haengt' ? 'Seit ' + mmss(ruhe) + ' keine Rückmeldung' : 'Arbeitet');
const zustandsFarbe = (z: string) => (z === 'wartet' ? 'var(--warn)' : z === 'haengt' ? 'var(--err)' : 'var(--acc)');

// Schlüssel fürs lokale Ausblenden: eine Messung ist durch Vorhaben und Zeitpunkt eindeutig
const AUS_KEY = 'gw.lauf.aus';
const liesAus = (): string[] => { try { const a = JSON.parse(localStorage.getItem(AUS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

// Rolle zu einer Farbe: Prüfer grün, Planer gedämpft, alles andere Akzent
const rollenFarbe = (r: string) => (/prüf|pruef/i.test(r) ? 'var(--ok)' : /plan/i.test(r) ? 'var(--bd)' : 'var(--acc)');

// Zeitleiste der Rollen als waagrechte Balken: ein Balken je Schritt, Breite nach Dauer
function Zeitleiste({ L, jetzt }: { L: Live; jetzt: number }) {
  if (!L.schritte.length) return null;
  const ende = jetzt || Date.now(); const von0 = L.start || L.schritte[0].t;
  const seg = L.schritte.map((s, i) => ({ rolle: s.rolle, von: s.t, bis: i + 1 < L.schritte.length ? L.schritte[i + 1].t : ende }));
  const ges = Math.max(1, ende - von0);
  return (
    <div style={css('display:flex;flex-direction:column;gap:4px;margin-top:6px')}>
      <span style={css(mu)}>Rollen in diesem Lauf</span>
      <div style={css('display:flex;width:100%;height:16px;border-radius:6px;overflow:hidden;border:1px solid var(--bd)')}>
        {seg.map((s, i) => (
          <div key={i} title={s.rolle + ': ' + dauer(Math.max(0, (s.bis - s.von) / 1000))} style={css('flex:' + Math.max(1, s.bis - s.von) + ' 1 0;background:' + rollenFarbe(s.rolle) + ';min-width:3px')} />
        ))}
      </div>
      <div style={css('display:flex;flex-wrap:wrap;gap:8px')}>{seg.map((s, i) => <span key={i} style={css(mu)}><span style={css('display:inline-block;width:7px;height:7px;border-radius:2px;background:' + rollenFarbe(s.rolle) + ';margin-right:4px')} />{s.rolle} {dauer(Math.max(0, (s.bis - s.von) / 1000))}</span>)}</div>
      <span style={css(mu + 'font-family:ui-monospace,Consolas,monospace')}>{uhr(von0)} bis {uhr(ende)} · {dauer(Math.round(ges / 1000))}</span>
    </div>
  );
}

export function LaufPanel({ projectId, onOpen, onVerlauf, runChats }: { looseChats?: { id: string; titel: string; laeuft: boolean }[]; projectId: string | null; onOpen?: (id: string) => void; onVerlauf?: (nr: string) => void; runChats?: Record<string, string> }) {
  const [offen, setOffen] = useState<Record<string, boolean>>({});
  const [d, setD] = useState<{ live: Live | null; verlauf: Hist[] } | null>(null);
  // Arbeitende Vorhaben und Chats: alle 3 Sekunden vom Server, dazwischen läuft die Anzeige selbst weiter
  const [ld, setLd] = useState<LaufDaten>({ chats: [], vorhaben: [], jetzt: 0, at: 0 });
  const [, setTick] = useState(0);
  const [aus, setAus] = useState<string[]>(liesAus);
  const [nurNeu, setNurNeu] = useState(true);
  useEffect(() => { const f = () => api('/api/lauf').then((r: any) => setLd({ chats: r.chats || [], vorhaben: r.vorhaben || [], jetzt: r.jetzt || Date.now(), at: Date.now() })).catch(() => { /* Anzeige nur */ }); f(); const iv = setInterval(f, 3000); return () => clearInterval(iv); }, []);
  useEffect(() => { if (!ld.chats.length && !ld.vorhaben.length) return; const iv = setInterval(() => setTick((n) => n + 1), 1000); return () => clearInterval(iv); }, [ld.chats.length, ld.vorhaben.length]);
  const load = useCallback(() => { if (!projectId) return; api('/api/projects/' + projectId + '/modelle').then(setD).catch(() => { /* Anzeige nur, Fehler stören nicht */ }); }, [projectId]);
  useEffect(() => { setD(null); load(); const iv = setInterval(load, 4000); const ev = (e: any) => { if (!e.detail || e.detail === projectId) load(); }; window.addEventListener('webui-plan', ev); return () => { clearInterval(iv); window.removeEventListener('webui-plan', ev); }; }, [load, projectId]);

  const ausBlenden = (k: string) => { const n = [...aus, k]; setAus(n); try { localStorage.setItem(AUS_KEY, JSON.stringify(n)); } catch { /* Speicher voll */ } };
  const alleEinblenden = () => { setAus([]); try { localStorage.removeItem(AUS_KEY); } catch { /* egal */ } };
  const verwerfen = (h: Hist) => { if (!projectId) return; api('/api/projects/' + projectId + '/messungen/verwerfen', { method: 'POST', body: { id: h.id, at: h.at } }).then(load).catch(() => { /* Meldung kommt vom Server */ }); };

  const off = Date.now() - ld.at;
  const projektLaeufe = ld.vorhaben;
  const chatLose = ld.chats.filter((c) => !c.projektName);
  const chatProjekt = ld.chats.filter((c) => !!c.projektName);
  const summe = projektLaeufe.length + chatProjekt.length + chatLose.length;

  const zeile = (schluessel: string, kopf: string, titel: string, z: string, ruhe: number, extra: string, klick?: () => void, unter?: string) => (
    <button key={schluessel} onClick={klick} disabled={!klick} title={klick ? 'Öffnet den Chat dieses Laufs' : titel} style={css('all:unset;box-sizing:border-box;' + (klick ? 'cursor:pointer;' : 'cursor:default;') + 'display:flex;flex-direction:column;gap:3px;padding:8px 10px;border:1px solid ' + zustandsFarbe(z) + ';border-radius:10px;min-width:0')}>
      <div style={css('display:flex;align-items:center;gap:8px;min-width:0;width:100%')}>
        <span style={css('flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:' + zustandsFarbe(z) + ';' + (z === 'arbeitet' ? 'animation:gdp 1.2s infinite ease-in-out;' : ''))} />
        <span style={css('font-size:12px;color:var(--mu);flex:0 0 auto;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{kopf}</span>
        <span style={css('font-size:13px;flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={titel}>{titel}</span>
        <span style={css('font-size:12px;flex:0 0 auto;color:' + zustandsFarbe(z))}>{zustandsText(z, ruhe)}</span>
      </div>
      <div style={css('display:flex;flex-wrap:wrap;gap:6px;align-items:center')}>{extra ? <span style={css(mu)}>{extra}</span> : null}{unter ? <span style={css(mu)}>{unter}</span> : null}</div>
    </button>
  );

  const uebersicht = (
    <section style={css('display:flex;flex-direction:column;gap:8px')}>
      <div style={css('font-size:12.5px;font-weight:600')}>Läuft gerade, alle Projekte</div>
      {!summe && <div style={css(mu)}>Gerade arbeitet nichts.</div>}
      {projektLaeufe.map((v) => zeile(v.pid, v.projekt, 'Nr. ' + v.nr + ' · ' + v.titel, v.zustand, Math.max(0, (ld.jetzt - (v.start || ld.jetzt)) + off), [v.rolle, v.modell, v.schritte ? v.schritte + (v.schritte === 1 ? ' Schritt' : ' Schritte') : '', v.schritte ? 'zuletzt ' + v.letzteRolle : ''].filter(Boolean).join(' · '), onOpen ? () => onOpen(v.chatId) : undefined, v.schritt))}
      {chatProjekt.map((c) => zeile(c.id, c.projektName || '', c.titel, c.wartetAufDich ? 'wartet' : 'arbeitet', c.zuletzt ? c.jetzt - c.zuletzt + off : 0, [c.modell, c.rolle, c.modell ? 'seit ' + mmss(c.seit ? c.jetzt - c.seit + off : 0) : ''].filter(Boolean).join(' · '), onOpen ? () => onOpen(c.id) : undefined))}
      {chatLose.length > 0 && <>
        <div style={css('font-size:12.5px;font-weight:600;margin-top:4px')}>Lose Chats</div>
        {chatLose.map((c) => zeile(c.id, 'Ohne Projekt', c.titel, c.wartetAufDich ? 'wartet' : 'arbeitet', c.zuletzt ? c.jetzt - c.zuletzt + off : 0, [c.modell, c.rolle].filter(Boolean).join(' · '), onOpen ? () => onOpen(c.id) : undefined))}
      </>}
    </section>
  );

  const detailChats = ld.chats.filter((c) => c.projekt === projectId);
  const L = d?.live || null;
  const detail = projectId && (
    <section style={css('display:flex;flex-direction:column;gap:8px')}>
      <div style={css('font-size:12.5px;font-weight:600')}>Dieses Projekt im Detail</div>
      {!L ? <div style={css(mu)}>Es läuft gerade kein Vorhaben dieses Projekts.</div> : (
        <div style={css('border:1px solid var(--bd);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;background:var(--pan)')}>
          <div style={css('font-size:13px')}><span style={css('font-family:ui-monospace,Consolas,monospace;font-weight:600')}>Nr. {L.id.replace(/^v-/, '')}</span> {L.titel}</div>
          {L.schritt && <div style={css(mu)}>{L.schritt}</div>}
          {L.wer && <div style={css('display:flex;flex-direction:column;gap:3px')}>
            <span style={css(chip(L.wer.warn ? 'var(--err)' : L.wer.ausweich ? 'var(--warn)' : 'var(--acc)') + 'align-self:flex-start;font-size:14px;font-weight:600')}>{L.wer.text}{L.wer.warn ? ' ⚠' : ''}</span>
            {L.wer.anbieter ? <span title="Anbieter, über den das Modell angebunden ist" style={css(chip(L.wer.lokal ? 'var(--ok)' : L.wer.art === 'abo' ? 'var(--acc)' : 'var(--bd)') + 'align-self:flex-start')}>Anbieter: {L.wer.anbieter} · {L.wer.lokal ? 'lokal' : L.wer.art === 'abo' ? 'Abo' : 'API-Schlüssel'}</span> : null}
            <span style={css(mu)}>{L.wer.info}</span>
            {L.wer.warn && <span style={css(mu + 'color:var(--err)')}>{L.wer.warn}</span>}
          </div>}
          <Zeitleiste L={L} jetzt={Date.now()} />
          {L.schritte.length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px;margin-top:4px')}>
            <span style={css(mu)}>Schritte in diesem Lauf</span>
            {L.schritte.map((s, i) => <div key={i} style={css('font-size:12.5px;display:flex;gap:8px')}><span style={css(mu + 'min-width:64px')}>{uhr(s.t)}</span><span>{s.rolle}</span><span style={css(mu)}>{s.rueckfall ? 'Rückfall auf LiteLLM' : s.abo ? s.abo + ' (Abo)' : 'LiteLLM'}</span></div>)}
          </div>}
          {L.modelle.length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px;margin-top:4px')}>
            <span style={css(mu)}>Bisherige LiteLLM Aufrufe seit Start</span>
            {L.modelle.map((m, i) => <div key={i} style={css('font-size:12.5px;display:flex;gap:8px;flex-wrap:wrap')}><span>{m.modell.replace(/^.*\//, '')}</span><span style={css(mu)}>{m.req} Aufrufe, {kt(m.tok)} Tokens, Rolle {m.rolle}</span></div>)}
          </div>}
        </div>
      )}
      {detailChats.length > 0 && <>
        <div style={css(mu)}>Chats dieses Projekts, die gerade arbeiten</div>
        {detailChats.map((c) => zeile('d-' + c.id, c.projektName || 'Projekt', c.titel, c.wartetAufDich ? 'wartet' : 'arbeitet', c.zuletzt ? c.jetzt - c.zuletzt + off : 0, [c.modell, c.rolle].filter(Boolean).join(' · '), onOpen ? () => onOpen(c.id) : undefined))}
      </>}
    </section>
  );

  const letzte = (d?.verlauf || []).filter((h) => !aus.includes(h.id + ':' + h.at));
  const gezeigt = nurNeu ? letzte.slice(0, 5) : letzte;
  const letzteEbene = projectId && (
    <section style={css('display:flex;flex-direction:column;gap:8px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:12.5px;font-weight:600;flex:1 1 0')}>Letzte Läufe</span>
        {letzte.length > 5 && <button onClick={() => setNurNeu((n) => !n)} style={css(knopf)}>{nurNeu ? 'Ältere zeigen' : 'Nur die letzten fünf'}</button>}
        {aus.length > 0 && <button onClick={alleEinblenden} title="Alle ausgeblendeten Messungen wieder anzeigen" style={css(knopf)}>{aus.length} eingeblendet…</button>}
      </div>
      {!d && <div style={css(mu)}>Wird geladen …</div>}
      {d && letzte.length === 0 && <div style={css(mu)}>{aus.length ? 'Alle Messungen dieses Projekts sind ausgeblendet.' : 'Noch keine gemessenen Läufe.'}</div>}
      {gezeigt.map((h, i) => {
        const k = h.id + ':' + h.at; const auf = !!offen[k]; const nr = h.id.replace(/^v-/, ''); const rc = runChats && runChats[h.id];
        const hatWer = !!h.wer && (h.wer.abo.length > 0 || h.wer.litellm.length > 0);
        return (
          <div key={k + i} style={css('border:1px solid ' + (h.verworfen ? 'var(--warn)' : 'var(--bd)') + ';border-radius:10px;display:flex;flex-direction:column;' + (h.verworfen ? 'opacity:.75;' : ''))}>
            <button onClick={() => setOffen({ ...offen, [k]: !auf })} aria-expanded={auf} title={auf ? 'Zuklappen' : 'Aufklappen'} style={css('all:unset;box-sizing:border-box;cursor:pointer;padding:8px 10px;display:flex;gap:8px;align-items:baseline;min-width:0')}>
              <span style={css('flex:0 0 auto;font-size:10px;color:var(--mu);width:10px')}>{auf ? '▾' : '▸'}</span>
              <span style={css('font-family:ui-monospace,Consolas,monospace;font-size:12px;font-weight:600;flex:0 0 auto')}>Nr. {nr}</span>
              <span style={css('font-size:13px;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={h.titel}>{h.titel}</span>
              {h.verworfen && <span style={css(chip('var(--warn)') + 'flex:0 0 auto')}>verworfen</span>}
              <span style={css(mu + 'flex:0 0 auto')}>{new Date(h.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            </button>
            {auf && <div style={css('padding:0 10px 10px 28px;display:flex;flex-direction:column;gap:6px')}>
              <div style={css(mu)}>{[h.profil, h.modus].filter(Boolean).join(', ')}{h.netSec ? ' · ' + dauer(h.netSec) : ''}{h.tok ? ' · ' + kt(h.tok) + ' Tokens' : ''}</div>
              {hatWer ? (
                <div style={css('display:flex;gap:6px;flex-wrap:wrap')}>
                  {h.wer!.abo.filter((x) => x.abo).map((x, q) => <span key={'a' + q} style={css(chip('var(--acc)'))}>{x.abo.replace(/^.*, /, '')} · Abo · {x.rolle}</span>)}
                  {h.wer!.abo.some((x) => x.rueckfall) && <span style={css(chip('var(--warn)'))}>Rückfall auf LiteLLM</span>}
                  {h.wer!.litellm.map((l, q) => <span key={'l' + q} title={kt(l.tok) + ' Tokens'} style={css(chip('var(--bd)'))}>{l.modell.replace(/^.*\//, '')} · {l.req}× · {l.rolle}</span>)}
                </div>
              ) : <div style={css(mu)}>Keine Angabe, wer gearbeitet hat (älterer Lauf).</div>}
              {h.verworfen && <div style={css(mu)}>Diese Messung ist verworfen: Sie bleibt in der Messdatei stehen, zählt aber nicht mehr zur Kalibrierung.</div>}
              <div style={css('display:flex;gap:6px;flex-wrap:wrap')}>
                {onVerlauf && <button onClick={() => onVerlauf(nr)} title="Öffnet den Arbeitsverlauf und springt zu diesem Vorhaben" style={css(knopf)}>Im Verlauf ansehen</button>}
                {rc && onOpen && <button onClick={() => onOpen(rc)} title="Öffnet den Chat dieses Laufs mit allen Ausgaben des Modells" style={css(knopf)}>Zum Chat des Laufs</button>}
                <button onClick={() => ausBlenden(k)} title="Blendet nur diesen Eintrag aus, die Messung bleibt erhalten" style={css(knopf)}>Ausblenden</button>
                {!h.verworfen && <button onClick={() => verwerfen(h)} title="Markiert die Messung als verworfen; sie zählt dann nicht mehr zur Kalibrierung" style={css(knopf)}>Messung verwerfen</button>}
              </div>
            </div>}
          </div>
        );
      })}
    </section>
  );

  return <div style={css('padding:14px 16px;display:flex;flex-direction:column;gap:16px')}>{uebersicht}{detail}{letzteEbene}</div>;
}
