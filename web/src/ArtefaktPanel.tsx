// Reiter Artefakte: zeigt die Vorschau-Blöcke aus dem Chat als lebendige Seite im abgeschotteten Rahmen.
// Der Rahmen läuft ohne Zugriff auf die App (sandbox ohne allow-same-origin); gemeldet wird nur über postMessage.
// Fassungen, Fehlerweitergabe an den Chat und die Übergabe in die Vorhabenliste sitzen ebenfalls hier.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { buildTranscript } from './transcriptModel';
import { sammle, baueSeite, vorhabenText, type Artefakt } from './artefaktModell';

const mono = "font-family:'JetBrains Mono',monospace;";
const btn = 'flex:0 0 auto;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const chip = (an: boolean) => 'flex:0 0 auto;height:24px;min-width:38px;padding:0 8px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:999px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--mu)') + ';cursor:pointer;font-size:11.5px;' + mono;

// Bausteine für die leere Ansicht: ein Klick legt einen fertigen Auftrag in die Eingabe des Chats.
const VORSCHLAEGE: { knopf: string; text: string }[] = [
  {
    knopf: 'Webseite',
    text: 'Baue mir eine Startseite für das Café „Kornblume“: Speisekarte, Öffnungszeiten, ein Knopf zum Reservieren, auf Deutsch und mit erfundenen Beispieldaten. '
      + 'Schreib sie als Artefakt (```artefakt titel="Café Kornblume") damit ich sie hier anklicken und ausprobieren kann.',
  },
  {
    knopf: 'Formular',
    text: 'Baue mir ein Anmeldeformular mit Prüfung der Eingaben: leere Felder und ein zu kurzes Passwort werden gemeldet, nach dem Absenden erscheint eine Bestätigung. '
      + 'Schreib es als Artefakt (```artefakt titel="Anmeldung") damit ich es hier ausprobieren kann.',
  },
  {
    knopf: 'Dashboard',
    text: 'Baue mir ein Dashboard mit drei Kennzahlen, einem Balkendiagramm und einem Umschalter zwischen Tag und Woche, mit erfundenen Beispieldaten. '
      + 'Schreib es als Artefakt (```artefakt titel="Dashboard") damit ich es hier anklicken kann.',
  },
];

type Fehler = { art: string; text: string } | null;
export type ArtefaktPanelProps = {
  chatId: string | null;
  projektId: string | null;
  events: any[];
  // Wunsch von außen: diese Karte im Chat soll geöffnet werden
  want?: string | null;
  notify: (m: string) => void;
  setDraft?: (t: string) => void;
};

export function ArtefaktPanel({ chatId, projektId, events, want, notify, setDraft }: ArtefaktPanelProps) {
  const artefakte = useMemo<Artefakt[]>(() => sammle(buildTranscript(events || []).items as any), [events]);
  const [wahl, setWahl] = useState<string>('');
  const [fassungen, setFassungen] = useState<Record<string, number>>({});
  const [nonce, setNonce] = useState(0);
  const [fehler, setFehler] = useState<Fehler>(null);
  const [uebernehmen, setUebernehmen] = useState<'ruhe' | 'laeuft' | 'fertig'>('ruhe');
  const rahmen = useRef<HTMLIFrameElement>(null);

  // Ein Wunsch von außen (Klick auf die Karte im Chat) hat Vorrang vor der eigenen Wahl
  useEffect(() => { if (want && artefakte.some((a) => a.key === want)) setWahl(want); }, [want, artefakte]);
  // Ohne Wahl oder nach einem Chatwechsel: das erste Artefakt zeigen
  useEffect(() => { if (!artefakte.some((a) => a.key === wahl)) setWahl(artefakte.length ? artefakte[0].key : ''); }, [artefakte, wahl]);

  // Beim allerersten Anzeigen ist noch nichts gewählt: dann gilt sofort das erste Artefakt.
  // Ohne diesen Rückfall wäre die Auswahl in der ersten Darstellung leer und die Fläche stürzte beim Zeichnen ab.
  const a = artefakte.find((x) => x.key === wahl) || (artefakte.length ? artefakte[0] : null);
  const nr = a ? (fassungen[a.key] || a.fassungen.length) : 0;
  const f = a ? (a.fassungen.find((x) => x.nr === nr) || a.fassungen[a.fassungen.length - 1]) : null;
  const seite = f ? baueSeite(f.code, a!.art) : '';

  // Fehlermeldungen aus dem Rahmen einsammeln; bei jedem neuen Aufbau wieder leeren
  useEffect(() => { setFehler(null); setUebernehmen('ruhe'); }, [wahl, nr, nonce]);
  useEffect(() => {
    const h = (e: MessageEvent) => {
      const d = (e as any).data;
      if (!d || d.gooseArtefakt !== 'fehler') return;
      if (rahmen.current && e.source && e.source !== rahmen.current.contentWindow) return;
      setFehler({ art: String(d.art || 'Fehler'), text: String(d.text || '').slice(0, 1200) });
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []);

  const kopieren = async () => {
    if (!f) return;
    try { await navigator.clipboard.writeText(f.code); notify('Quelltext kopiert'); }
    catch { notify('Kopieren nicht möglich'); }
  };

  const neuerTab = () => {
    if (!seite) return;
    try {
      const u = URL.createObjectURL(new Blob([seite], { type: 'text/html' }));
      window.open(u, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch { notify('Öffnen im neuen Tab nicht möglich'); }
  };

  const anChat = () => {
    if (!fehler || !a || !f) return;
    const text = 'Im Artefakt «' + a.titel + '» (Fassung v' + f.nr + ') tritt ein Fehler auf: ' + fehler.text + '\n\n'
      + 'Bitte behebe ihn und schreibe den Block ```artefakt titel="' + a.titel + '" erneut. Der übrige Teil der Vorschau soll unverändert bleiben.';
    if (setDraft) { setDraft(text); notify('Der Fehlerbericht liegt in der Eingabe, du kannst ihn losschicken'); }
    else notify('Fehlerbericht: ' + fehler.text);
  };

  const alsVorhaben = async () => {
    if (!a || !f) return;
    if (!projektId) { notify('Ein Vorhaben braucht ein Projekt. Dieser Chat hängt an keinem.'); return; }
    setUebernehmen('laeuft');
    try {
      const r = await api<{ created: string }>('/api/projects/' + projektId + '/plan/items', {
        body: { art: 'feature', titel: 'Artefakt «' + a.titel + '» übernehmen', beschreibung: vorhabenText(a, f), chat: chatId },
      });
      setUebernehmen('fertig');
      notify('Als Vorhaben Nr. ' + String(r.created || '').replace(/^v-/, '') + ' in die Liste aufgenommen');
      window.dispatchEvent(new CustomEvent('webui-plan', { detail: projektId }));
    } catch (e: any) {
      setUebernehmen('ruhe');
      notify(e.message);
    }
  };

  if (!chatId) return <div style={css('padding:16px;font-size:13px;color:var(--mu)')}>Die Vorschau gehört zu einem Chat. Wähle links einen Chat.</div>;
  const vorschlag = (t: string) => {
    if (!setDraft) { notify('Bitte im Chat darum bitten, dann erscheint die Vorschau hier.'); return; }
    setDraft(t); notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken');
  };

  if (!artefakte.length) {
    return (
      <div style={css('padding:16px;display:flex;flex-direction:column;gap:12px;font-size:13px;color:var(--mu)')}>
        <div style={css('display:flex;flex-direction:column;gap:8px')}>
          <div style={css('font-weight:600;color:var(--tx)')}>Hier entstehen die Vorschauen aus diesem Chat</div>
          <div>Diese Fläche ist immer da, auch wenn noch nichts gebaut ist. Bittet man im Chat um eine Oberfläche, eine Seite oder einen Prototyp, schreibt Goose einen Block mit dem Kennzeichen „artefakt“. Er erscheint dann hier als lebendige Seite, in der man klicken, tippen und blättern kann.</div>
        </div>
        <div style={css('display:flex;flex-direction:column;gap:6px')}>
          <div style={css('font-size:12px;font-weight:600;color:var(--tx)')}>Oder gleich einen Vorschlag in die Eingabe legen</div>
          <div style={css('display:flex;flex-wrap:wrap;gap:6px')}>
            {VORSCHLAEGE.map((w) => (
              <button key={w.knopf} onClick={() => vorschlag(w.text)} title="Setzt einen fertigen Auftrag in das Eingabefeld des Chats"
                style={css('height:28px;padding:0 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px')}>
                {w.knopf}
              </button>
            ))}
          </div>
          <div style={css('font-size:11.5px;color:var(--mu)')}>Der Vorschlag landet nur in der Eingabe. Abschicken entscheidest du.</div>
        </div>
      </div>
    );
  }

  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0')}>
      {artefakte.length > 1 && (
        <div style={css('display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
          {artefakte.map((x) => (
            <button key={x.key} onClick={() => setWahl(x.key)} aria-pressed={x.key === wahl} title={x.titel}
              style={css('padding:4px 10px;border:1px solid ' + (x.key === wahl ? 'var(--acc)' : 'var(--bd)') + ';border-radius:8px;background:' + (x.key === wahl ? 'var(--acc)' : 'transparent') + ';color:' + (x.key === wahl ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:180px')}>
              {x.titel}
            </button>
          ))}
        </div>
      )}

      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
        <div style={css('flex:1 1 120px;min-width:0')}>
          <div style={css('font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{a!.titel}</div>
          <div style={css('font-size:11.5px;color:var(--mu)')}>{(a!.art === 'react' ? 'React' : 'HTML') + ' · ' + a!.fassungen.length + (a!.fassungen.length === 1 ? ' Fassung' : ' Fassungen')}</div>
        </div>
        {a!.fassungen.map((x) => (
          <button key={x.nr} onClick={() => setFassungen((m) => ({ ...m, [a!.key]: x.nr }))} aria-pressed={x.nr === nr} title={'Fassung ' + x.nr + ' zeigen'} style={css(chip(x.nr === nr))}>v{x.nr}</button>
        ))}
        <button onClick={() => setNonce((n) => n + 1)} title="Neu laden" aria-label="Neu laden" style={css(btn)}>Neu laden</button>
        <button onClick={kopieren} title="Quelltext in die Zwischenablage" style={css(btn)}>Quelltext</button>
        <button onClick={neuerTab} title="In einem eigenen Tab öffnen. Dort gilt die Abschottung des Rahmens nicht: nur zum Prüfen eigener Vorschauen." style={css(btn)}>Neuer Tab</button>
      </div>

      <div style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:8px;padding:8px 12px 12px')}>
        {fehler && (
          <div role="alert" style={css('display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;padding:8px 10px;border:1px solid var(--err);border-radius:9px;background:color-mix(in srgb, var(--err) 12%, transparent);font-size:12.5px')}>
            <div style={css('flex:1 1 160px;min-width:0;overflow-wrap:anywhere')}>
              <div style={css('font-weight:600;color:var(--err)')}>{fehler.art}</div>
              <div style={css(mono + 'font-size:11.5px;color:var(--tx);margin-top:2px')}>{fehler.text}</div>
            </div>
            {setDraft && <button onClick={anChat} style={css(btn)}>An den Chat senden</button>}
            <button onClick={() => setFehler(null)} aria-label="Fehler ausblenden" style={css(btn)}>Ausblenden</button>
          </div>
        )}
        <iframe ref={rahmen} key={a!.key + ':' + nr + ':' + nonce} srcDoc={seite} title={'Vorschau ' + a!.titel}
          sandbox="allow-scripts allow-modals allow-forms allow-popups" referrerPolicy="no-referrer"
          style={css('flex:1 1 0;min-height:360px;width:100%;border:1px solid var(--bd);border-radius:10px;background:#fff')} />
        <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
          <span style={css('flex:1 1 140px;min-width:0')}>Die Vorschau läuft abgeschottet und kennt nur die Beispieldaten aus dem Chat. React und Tailwind kommen aus dem Netz. „Neuer Tab“ öffnet sie ohne diese Abschottung.</span>
          <button onClick={alsVorhaben} disabled={uebernehmen === 'laeuft' || !projektId} title={projektId ? 'Dieses Artefakt als Vorhaben in die Liste des Projekts eintragen' : 'Nur in einem Projektchat möglich'}
            style={css('height:28px;padding:0 12px;border:1px solid var(--acc);border-radius:7px;background:transparent;color:var(--acc);cursor:' + (projektId ? 'pointer' : 'not-allowed') + ';font-size:12px;' + (projektId ? '' : 'opacity:.5;'))}>
            {uebernehmen === 'laeuft' ? 'Wird eingetragen …' : uebernehmen === 'fertig' ? 'Eingetragen' : 'Als Vorhaben übernehmen'}
          </button>
        </div>
      </div>
    </div>
  );
}
