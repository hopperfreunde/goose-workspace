// Detail-Fenster eines Register-Eintrags: Plan mit Ankern (Herkunft jeder Textstelle), dazu Tor, Parkplatz,
// Abnahme und Slices des verknüpften Vorhabens. Unten ein Eingabefeld, das in den Chat des Eintrags schreibt
// und das gerade gelesene Kapitel voranstellt. Der Chat pausiert dabei, wenn Chris dort schreibt.
import React, { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';
import { herkunftText, zustandVon, type Kapitel, type StandEintrag } from './standModel';
import { KapitelNav, VorhabenTeil, fach, kopf, klein, zeileKlein } from './StandFensterTeile';

type Props = { projectId: string; eintragId: string; breite: number; onClose: () => void };
type Daten = {
  eintrag: StandEintrag;
  kapitel: Kapitel[];
  vorhaben: { item: any; verbund: { id: string; titel: string } | null; teile: any[]; abnahme: { ok: number; von: number } | null } | null;
  // Abnahmezettel: was Chris prüfen muss, bevor der Auftrag abgenommen ist (nur bei laufenden Aufträgen).
  zettel: { kopf: string; punkte: string[]; ort: string; dateien: string[] } | null;
};

export function StandFenster({ projectId, eintragId, breite, onClose }: Props) {
  const [v, setV] = useState<Daten | null>(null);
  const [err, setErr] = useState('');
  const [reiter, setReiter] = useState<'plan' | 'info'>('plan');
  const [aktKap, setAktKap] = useState(''); // id des aktiven Kapitels ('' = Anfang)
  const [blitz, setBlitz] = useState('');
  const [sendenText, setSendenText] = useState('');
  const [sendenLadet, setSendenLadet] = useState(false);
  const [chatHint, setChatHint] = useState('');
  const inhaltRef = useRef<HTMLDivElement>(null);
  const scrollSperre = useRef(0);

  useEffect(() => {
    let lebt = true; setV(null); setErr('');
    api<Daten>('/api/projects/' + projectId + '/register/' + encodeURIComponent(eintragId))
      .then((d) => { if (lebt) setV(d); })
      .catch((e) => { if (lebt) setErr(e.message || 'Unbekannter Fehler'); });
    return () => { lebt = false; };
  }, [projectId, eintragId]);

  // Scroll-Sync: beim Lesen wandert die Markierung in der Kapitelspalte mit.
  const onScroll = () => {
    if (Date.now() < scrollSperre.current) return;
    const dt = inhaltRef.current; if (!dt || !v) return;
    let neu = '';
    for (let i = v.kapitel.length - 1; i >= 0; i--) {
      const el = dt.querySelector('[data-anker="' + v.kapitel[i].id + '"]') as HTMLElement;
      if (el && el.offsetTop <= dt.scrollTop + 60) { neu = v.kapitel[i].id; break; }
    }
    if (neu !== aktKap) setAktKap(neu);
  };

  // Kapitel-Klick: sanft an die Stelle, jeder Anker landet oben.
  const springe = (id: string) => {
    if (reiter !== 'plan') { setReiter('plan'); setTimeout(() => springe(id), 60); return; }
    const dt = inhaltRef.current; if (!dt) return;
    scrollSperre.current = Date.now() + 900;
    const ziel = id ? (dt.querySelector('[data-anker="' + id + '"]') as HTMLElement) : null;
    dt.scrollTo({ top: ziel ? ziel.offsetTop - 8 : 0, behavior: 'smooth' });
    setAktKap(id);
    setBlitz(id);
    setTimeout(() => setBlitz(''), 1000);
  };

  const eintrag = v?.eintrag;
  const ausf = eintrag?.ausfuehrer;
  const chatName = ausf?.art === 'chat' ? 'Chat' : ausf?.art === 'koordinator' ? 'Koordinator' : null;
  const kapTitel = aktKap ? (v?.kapitel.find((k) => k.id === aktKap)?.titel || '') : '';
  const platz = (kapTitel ? 'Zu ' + kapTitel + ': ' : '') + 'in ' + (chatName || 'einen neuen Chat') + ' schreiben';

  // Senden: erst den Chat des Eintrags holen oder anlegen, dann die Nachricht mit Kapitel davor.
  const onSenden = async (ev?: React.FormEvent) => {
    ev?.preventDefault();
    const txt = sendenText.trim(); if (!txt || !eintrag) return;
    setSendenLadet(true);
    try {
      let chatId = ausf?.art === 'chat' ? ausf.id : '';
      if (!chatId) {
        const r = await api<{ chat: { id: string } }>('/api/chats', { body: { projectId, title: eintrag.titel.slice(0, 60), branch: true } });
        chatId = r.chat.id;
        await api('/api/chats/' + chatId + '/prompt', { body: { text: 'Übernimm diesen Eintrag aus dem Register: ' + eintrag.titel + (eintrag.text ? '\n\n' + eintrag.text : '') } }).catch(() => null);
      }
      const betreff = eintrag.titel.split(':')[0];
      await api('/api/chats/' + chatId + '/prompt', { body: { text: 'Zu ' + betreff + (kapTitel ? ', ' + kapTitel : '') + ': ' + txt } });
      if (!ausf || ausf.id !== chatId) {
        await api('/api/projects/' + projectId + '/register/eintrag/' + encodeURIComponent(eintragId), {
          method: 'PATCH', body: { ausfuehrer: { art: 'chat', id: chatId }, zustand: eintrag.zustand === 'wartet' ? 'wartet' : 'inArbeit' }
        });
      }
      setSendenText('');
      setChatHint('Steht jetzt im ' + (chatName || 'Chat') + '. Schreibst du dort selbst, pausiert der Koordinator.');
      setTimeout(() => setChatHint(''), 4000);
    } catch (e: any) {
      setChatHint('Fehler: ' + (e.message || String(e)));
      setTimeout(() => setChatHint(''), 5000);
    } finally { setSendenLadet(false); }
  };

  const rahmen = 'flex:0 0 ' + breite + 'px;width:' + breite + 'px;min-width:300px;max-width:760px;border:1px solid var(--bd);border-radius:12px;background:var(--pan);display:flex;flex-direction:column;max-height:calc(100vh - 40px)';

  if (err) return <aside role="dialog" aria-label="Register-Eintrag" style={css(rahmen)}><div style={css('padding:14px;font-size:12px;color:var(--err)')}>Der Eintrag ist nicht lesbar: {err}</div></aside>;
  if (!v) return <aside role="dialog" aria-label="Register-Eintrag" style={css(rahmen)}><div style={css('padding:14px;' + klein)}>Wird geladen …</div></aside>;

  const e = v.eintrag; const z = zustandVon(e);
  const reiterBtn = (on: boolean) => 'padding:6px 12px;border:0;border-radius:8px 8px 0 0;background:transparent;cursor:pointer;font-size:12.5px;' + (on ? 'color:var(--tx);background:var(--pan2);border-bottom:2px solid var(--acc)' : 'color:var(--mu);border-bottom:2px solid transparent');

  return (
    <aside role="dialog" aria-label={'Register-Eintrag: ' + e.titel} style={css(rahmen)}>
      <div style={css('display:flex;align-items:flex-start;gap:9px;padding:11px 12px 0')}>
        <span style={css('flex:0 0 auto;width:8px;height:8px;border-radius:50%;margin-top:5px;background:' + z.c)} />
        <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:3px')}>
          <span style={css('font-weight:600;font-size:13.5px;color:var(--tx);overflow-wrap:anywhere')}>{e.titel}</span>
          <span style={css(zeileKlein + 'overflow-wrap:anywhere')}>{z.t} · {e.thema} · Ausführer: {ausf ? (ausf.art === 'vorhaben' ? 'Vorhabenliste ' + ausf.id : ausf.art === 'chat' ? 'Chat' : 'Koordinator') : 'niemand'}</span>
        </div>
        <button onClick={onClose} aria-label="Fenster schließen" title="Schließen" style={css('flex:0 0 auto;width:26px;height:26px;border:1px solid var(--bd);border-radius:7px;background:var(--bg);color:var(--tx);cursor:pointer;font-size:15px;line-height:1')}>×</button>
      </div>

      <div role="tablist" aria-label="Ansicht" style={css('display:flex;gap:2px;padding:8px 12px 0;border-bottom:1px solid var(--bd)')}>
        <button role="tab" aria-selected={reiter === 'plan'} onClick={() => setReiter('plan')} style={css(reiterBtn(reiter === 'plan'))}>Plan</button>
        <button role="tab" aria-selected={reiter === 'info'} onClick={() => setReiter('info')} style={css(reiterBtn(reiter === 'info'))}>Details</button>
      </div>

      {reiter === 'plan'
        ? <div style={css('flex:1 1 0;overflow:hidden;display:' + (breite < 540 ? 'flex' : 'flex') + ';flex-direction:' + (breite < 540 ? 'column' : 'row'))}>
            <KapitelNav liste={v.kapitel} aktiv={aktKap} onKlick={springe} breite={breite} />
            <div ref={inhaltRef} onScroll={onScroll} style={css('flex:1 1 0;min-width:0;overflow:auto;padding:12px')}>
              {v.kapitel.length === 0 && <div style={css(klein)}>Keine Textstelle gefunden. Der Eintrag hat weder Quelle noch eigene Beschreibung.</div>}
              {v.kapitel.map((k) => (
                <div key={k.id} data-anker={k.id} style={css('font-size:12.5px;line-height:1.55;overflow-wrap:anywhere;padding:6px 8px;border-radius:8px;margin-bottom:14px;' + (blitz === k.id ? 'background:var(--pan2);box-shadow:inset 3px 0 0 var(--acc);' : ''))}>
                  <div style={css('display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:4px')}>
                    <span style={css('font-size:12.5px;font-weight:600;color:var(--tx)')}>{k.titel}</span>
                    {k.herkunft && <span style={css('font-size:10.5px;color:var(--mu)')} title={k.herkunft.datei + ' · ' + k.herkunft.ueberschrift + (k.herkunft.marke ? ' · ' + k.herkunft.marke : '')}>Anker: {herkunftText(k.herkunft)}{k.herkunft.marke ? ' · ' + k.herkunft.marke : ''}</span>}
                  </div>
                  {k.gefunden ? <Markdown text={k.text} /> : <span style={css('color:var(--err);font-size:12px')}>Die Stelle steht nicht mehr in {k.herkunft?.datei || 'der Datei'} unter «{k.herkunft?.ueberschrift || '?'}».</span>}
                </div>
              ))}
            </div>
          </div>
        : <div style={css('flex:1 1 0;min-height:0;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px')}>
            {v.zettel && (
              <div style={css(fach)}>
                <div style={css(kopf)}>Abnahmezettel</div>
                <div style={css('margin-top:6px;' + klein)}>{v.zettel.kopf}</div>
                <ul style={css('margin:6px 0 0;padding-left:18px;font-size:12.5px;line-height:1.5;color:var(--tx)')}>
                  {v.zettel.punkte.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
                <div style={css('margin-top:6px;' + zeileKlein)}>
                  <span style={css('color:var(--mu)')}>Ergebnis liegt: {v.zettel.ort}</span>
                  {v.zettel.dateien.length > 0 && <span style={css('color:var(--mu)')}> · Beschrieben in {v.zettel.dateien.join(', ')}</span>}
                </div>
              </div>
            )}
            {e.text.trim() && <div style={css('font-size:12.5px;line-height:1.55;color:var(--tx);overflow-wrap:anywhere')}><Markdown text={e.text} /></div>}
            <details open style={css(fach)}>
              <summary style={css(kopf)}>Verknüpftes Vorhaben</summary>
              {v.vorhaben
                ? <VorhabenTeil v={v.vorhaben} />
                : <div style={css('margin-top:8px;' + klein)}>Dieser Eintrag ist mit keinem Vorhaben der Liste verknüpft. Tor, Parkplatz und Slices gehören zum Vorhaben; hier gibt es sie deshalb nicht.</div>}
            </details>
          </div>}

      <div style={css('border-top:1px solid var(--bd);padding:9px 12px;display:flex;flex-direction:column;gap:5px')}>
        {chatName && (
          <button onClick={() => { if (ausf?.art === 'chat') window.dispatchEvent(new CustomEvent('webui-chat', { detail: ausf.id })); }} style={css('align-self:flex-start;padding:0;border:0;background:none;color:var(--acc);cursor:pointer;font-size:11.5px')}>
            Chat öffnen
          </button>
        )}
        <form onSubmit={onSenden} style={css('display:flex;gap:8px')}>
          <input
            id="wunsch"
            value={sendenText}
            onChange={(ev) => setSendenText(ev.target.value)}
            onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) { ev.preventDefault(); onSenden(ev); } }}
            placeholder={platz}
            aria-label={platz}
            disabled={sendenLadet}
            style={css('flex:1 1 0;min-width:0;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font:inherit;font-size:13px')}
          />
          <button type="submit" disabled={sendenLadet || !sendenText.trim()} style={css('flex:0 0 auto;padding:8px 14px;border:0;border-radius:8px;background:var(--acc);color:var(--onacc);cursor:pointer;font-size:13px;font-weight:500' + (sendenLadet || !sendenText.trim() ? ';opacity:.5' : ''))}>Senden</button>
        </form>
        <div style={css('font-size:11px;color:var(--acc);min-height:0;height:' + (chatHint ? '15px' : '0') + ';overflow:hidden')}>{chatHint}</div>
      </div>
    </aside>
  );
}
