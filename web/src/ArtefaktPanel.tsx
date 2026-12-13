// Die Leinwand für Artefakte: schmale Kopfleiste, Bühne mit Zoom, schwebende Werkzeuge und auf schmalen Geräten
// der Chat als Schublade unten. Ersetzt die frühere dritte Spalte, die auf Tablet und Handy zu eng war.
// Gesammeltes (Markierungen, Feinjustierung, Texte, Bausteine) wird zu einem Auftrag an den Chat; der Quelltext
// selbst wird hier nie still verändert.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { buildTranscript } from './transcriptModel';
import { sammle, baueSeite, vorhabenText, type Artefakt } from './artefaktModell';
import { baueAuftrag, type Baustein, type Marker, type TextAenderung } from './artefaktLeinwand';
import { ArtefaktBuehne } from './ArtefaktBuehne';
import { ArtefaktWerkzeug } from './ArtefaktWerkzeug';
import { ArtefaktLeer } from './ArtefaktLeer';
import { ArtefaktKopf } from './ArtefaktKopf';
import { ArtefaktFehler, type Fehler } from './ArtefaktFehler';
import { knopf as btn } from './artefaktStil';
import { ArtefaktBibliothek } from './ArtefaktBibliothek';
import * as bib from './artefaktBibliothek';

const SCHMAL = 1180;

export type ArtefaktPanelProps = {
  chatId: string | null;
  projektId: string | null;
  events: any[];
  want?: string | null;
  notify: (m: string) => void;
  setDraft?: (t: string) => void;
  onClose?: () => void;
};

type Stueck = { kind?: string; text?: string };

export function ArtefaktPanel({ chatId, projektId, events, want, notify, setDraft, onClose }: ArtefaktPanelProps) {
  const stuecke = useMemo<Stueck[]>(() => buildTranscript(events || []).items as any, [events]);
  const artefakte = useMemo<Artefakt[]>(() => sammle(stuecke), [stuecke]);
  const [wahl, setWahl] = useState('');
  const [fassungen, setFassungen] = useState<Record<string, number>>({});
  const [nebeneinander, setNebeneinander] = useState(false);
  const [geraet, setGeraet] = useState('breit');
  const [zoom, setZoom] = useState(1);
  const [versatz, setVersatz] = useState({ x: 0, y: 0 });
  const [markierModus, setMarkierModus] = useState(false);
  const [marker, setMarker] = useState<Marker[]>([]);
  const [wahlIndex, setWahlIndex] = useState(0);
  const [texte, setTexte] = useState<TextAenderung[]>([]);
  const [bausteine, setBausteine] = useState<Baustein[]>([]);
  const [nonce, setNonce] = useState(0);
  const [fehler, setFehler] = useState<Fehler>(null);
  const [schmal, setSchmal] = useState(false);
  const [schublade, setSchublade] = useState(false);
  const [uebernehmen, setUebernehmen] = useState<'ruhe' | 'laeuft' | 'fertig'>('ruhe');
  const [aktivNr, setAktivNr] = useState(0);
  // Die Bibliothek sammelt sich still im Hintergrund; geöffnet wird sie als Schubfach über der Leinwand.
  const [bibOffen, setBibOffen] = useState(false);
  const [bibZaehler, setBibZaehler] = useState(0);
  const [fremd, setFremd] = useState<{ a: Artefakt; aus: string } | null>(null);
  const schon = useRef(new Set<string>());
  const rahmen = useRef<(HTMLIFrameElement | null)[]>([]);
  const idx = useRef(0); idx.current = wahlIndex;

  // Ein Wunsch von außen (Klick auf die Karte im Chat) hat Vorrang; sonst gilt die eigene Wahl, zuletzt das erste Artefakt.
  useEffect(() => { if (want && artefakte.some((x) => x.key === want)) setWahl(want); }, [want, artefakte]);
  useEffect(() => { if (!artefakte.some((x) => x.key === wahl)) setWahl(artefakte.length ? artefakte[0].key : ''); }, [artefakte, wahl]);
  useEffect(() => {
    const m = () => setSchmal(typeof window !== 'undefined' && window.innerWidth < SCHMAL);
    m(); window.addEventListener('resize', m); return () => window.removeEventListener('resize', m);
  }, []);

  // Was im Chat entstanden ist, geht einmal an die Bibliothek, damit es chatübergreifend auffindbar bleibt.
  useEffect(() => {
    if (!chatId || !artefakte.length) return;
    let weg = false;
    bib.sichere(chatId, projektId, artefakte, schon.current)
      .then((n) => { if (n && !weg) setBibZaehler((x) => x + 1); })
      .catch(() => { /* die Vorschau bleibt auch ohne Bibliothek nutzbar */ });
    return () => { weg = true; };
  }, [chatId, projektId, artefakte]);
  // Beim Chatwechsel zurück auf die Vorschauen dieses Chats.
  useEffect(() => { setFremd(null); setBibOffen(false); }, [chatId]);

  const chatA = artefakte.find((x) => x.key === wahl) || (artefakte.length ? artefakte[0] : null);
  const a = fremd ? fremd.a : chatA;
  // Vorschauen aus der Bibliothek bekommen einen eigenen Platz in der Fassungswahl, sonst übernähme ein
  // gleichnamiges Artefakt aus dem Chat die gewählte Fassung.
  const merke = a ? (fremd ? 'bib:' : '') + a.key : '';
  const nr = a ? (fassungen[merke] || a.fassungen.length) : 0;
  const f = a ? (a.fassungen.find((x) => x.nr === nr) || a.fassungen[a.fassungen.length - 1]) : null;
  const projektFuerVorhaben = fremd ? null : projektId;
  const seiten = useMemo<Record<number, string>>(() => {
    const m: Record<number, string> = {};
    (a ? a.fassungen : []).forEach((x) => { m[x.nr] = baueSeite(x.code, a!.art); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, nonce]);

  // Beim Wechsel des Artefakts oder der Fassung beginnt die Sammlung von vorn: Markierungen gehören zu einer Fassung.
  useEffect(() => { setMarker([]); setTexte([]); setMarkierModus(false); setWahlIndex(0); setFehler(null); }, [merke, nr]);

  const sende = (msg: any, i?: number) => { try { rahmen.current[i ?? idx.current]?.contentWindow?.postMessage(msg, '*'); } catch { /* Rahmen noch nicht bereit */ } };
  const anAlle = (msg: any) => rahmen.current.forEach((r) => { try { r?.contentWindow?.postMessage(msg, '*'); } catch { /* egal */ } });
  const nadeln = (liste: Marker[]) => anAlle({ gooseArtefakt: 'befehl', art: 'nadeln', marken: liste.map((m) => ({ nr: m.nr, selector: m.selector, notiz: m.notiz, text: m.text })) });

  // Meldungen aus den Rahmen: angeklickte Elemente und Laufzeitfehler.
  useEffect(() => {
    const h = (e: MessageEvent) => {
      const d = (e as any).data;
      if (!d || !d.gooseArtefakt) return;
      const i = rahmen.current.findIndex((r) => r && r.contentWindow === e.source);
      if (i < 0) return;
      if (d.gooseArtefakt === 'fehler') { setFehler({ art: String(d.art || 'Fehler'), text: String(d.text || '').slice(0, 1200) }); return; }
      if (d.gooseArtefakt !== 'ziel') return;
      if (idx.current !== i) setWahlIndex(i);
      setMarker((alt) => {
        const m: Marker = { nr: alt.length + 1, selector: String(d.selector || ''), tag: String(d.tag || ''), text: String(d.text || ''), notiz: '', masse: d.masse || { abstand: 0, ecken: 0, schrift: 14 }, stil: {} };
        const liste = [...alt, m];
        setTimeout(() => nadeln(liste), 0);
        return liste;
      });
      setMarkierModus(false);
      sende({ gooseArtefakt: 'befehl', art: 'markieren', an: false }, i);
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Nach jedem Laden eines Rahmens: Nadeln und Markiermodus nachreichen, sonst ginge die Sammlung beim Neuladen verloren.
  const bereit = (i: number) => {
    try { rahmen.current[i]?.contentWindow?.postMessage({ gooseArtefakt: 'befehl', art: 'nadeln', marken: marker.map((m) => ({ nr: m.nr, selector: m.selector, notiz: m.notiz, text: m.text })) }, '*'); } catch { /* egal */ }
    if (i === idx.current) {
      sende({ gooseArtefakt: 'befehl', art: 'markieren', an: markierModus }, i);
      marker.forEach((m) => { if (Object.keys(m.stil).length) sende({ gooseArtefakt: 'befehl', art: 'stil', selector: m.selector, werte: m.stil }, i); });
      texte.forEach((t) => sende({ gooseArtefakt: 'befehl', art: 'text', selector: t.selector, text: t.neu }, i));
    }
  };

  const markerSetzen = (liste: Marker[]) => { setMarker(liste); nadeln(liste); };
  const notiz = (n: number, text: string) => markerSetzen(marker.map((m) => (m.nr === n ? { ...m, notiz: text } : m)));
  const weg = (n: number) => markerSetzen(marker.filter((m) => m.nr !== n).map((m, i) => ({ ...m, nr: i + 1 })));
  const stil = (n: number, feld: 'abstand' | 'ecken' | 'schrift', wert: number) => {
    const m = marker.find((x) => x.nr === n); if (!m) return;
    const stil2 = { ...m.stil, [feld]: wert };
    markerSetzen(marker.map((x) => (x.nr === n ? { ...x, stil: stil2 } : x)));
    sende({ gooseArtefakt: 'befehl', art: 'stil', selector: m.selector, werte: { [feld]: wert } });
  };
  const textAendern = (selector: string, alt: string, neu: string) => {
    const ohne = texte.filter((t) => t.selector !== selector);
    setTexte(neu === alt ? ohne : [...ohne, { selector, alt, neu }]);
    sende({ gooseArtefakt: 'befehl', art: 'text', selector, text: neu });
  };
  const zurueck = () => {
    anAlle({ gooseArtefakt: 'befehl', art: 'zurueck' });
    setMarker(marker.map((m) => ({ ...m, stil: {} }))); setTexte([]); setMarkierModus(false);
  };
  const markieren = (an: boolean) => { setMarkierModus(an); sende({ gooseArtefakt: 'befehl', art: 'markieren', an }); };
  const baustein = (b: Baustein) => setBausteine((l) => (l.some((x) => x.key === b.key) ? l.filter((x) => x.key !== b.key) : [...l, b]));
  // Die zuletzt markierte Stelle steht in der Feinjustierung oben; sie ist die, an der gerade gearbeitet wird.
  useEffect(() => { if (marker.length) setAktivNr(marker[marker.length - 1].nr); }, [marker.length]);
  const aktiv = marker.find((m) => m.nr === aktivNr) || marker[0] || null;

  const auftrag = (): string => (a && f ? baueAuftrag({ titel: a.titel, nr: f.nr, react: a.art === 'react', marker, texte, bausteine }) : '');
  const inDenChat = () => {
    const t = auftrag();
    if (!t) return;
    if (!setDraft) { notify('Bitte im Chat darum bitten, dann erscheint die Vorschau hier.'); return; }
    setDraft(t); notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken');
  };
  const gesammelt = marker.filter((m) => m.notiz.trim() || Object.keys(m.stil).length).length + texte.length + bausteine.length;

  const kopieren = async () => { if (!f) return; try { await navigator.clipboard.writeText(f.code); notify('Quelltext kopiert'); } catch { notify('Kopieren nicht möglich'); } };
  const neuerTab = () => {
    const seite = f ? baueSeite(f.code, a!.art) : '';
    if (!seite) return;
    try { const u = URL.createObjectURL(new Blob([seite], { type: 'text/html' })); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    catch { notify('Öffnen im neuen Tab nicht möglich'); }
  };
  const alsVorhaben = async () => {
    if (!a || !f) return;
    if (!projektFuerVorhaben) { notify('Ein Vorhaben braucht einen Chat in einem Projekt. Vorschauen aus der Bibliothek lassen sich erst dort übernehmen.'); return; }
    setUebernehmen('laeuft');
    try {
      const r = await api<{ created: string }>('/api/projects/' + projektFuerVorhaben + '/plan/items', { body: { art: 'feature', titel: 'Artefakt «' + a.titel + '» übernehmen', beschreibung: vorhabenText(a, f), chat: chatId } });
      setUebernehmen('fertig'); notify('Als Vorhaben Nr. ' + String(r.created || '').replace(/^v-/, '') + ' in die Liste aufgenommen');
      window.dispatchEvent(new CustomEvent('webui-plan', { detail: projektId }));
    } catch (e: any) { setUebernehmen('ruhe'); notify(e.message); }
  };

  // Eine Vorschau aus der Bibliothek auf die Bühne holen; der Chat bleibt, wo er ist.
  const bibOeffnen = (x: Artefakt, g: bib.Gruppe) => {
    setFremd({ a: x, aus: g.chat_titel });
    setFassungen((m) => ({ ...m, ['bib:' + x.key]: x.fassungen.length }));
    setBibOffen(false);
  };
  const vorschlag = (t: string) => { if (!setDraft) { notify('Bitte im Chat darum bitten, dann erscheint die Vorschau hier.'); return; } setDraft(t); notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken'); };
  if (!chatId) return <div style={css('padding:16px;font-size:13px;color:var(--mu)')}>Die Vorschau gehört zu einem Chat. Wähle links einen Chat.</div>;
  const schubfach = (
    <ArtefaktBibliothek offen={bibOffen} chatId={chatId} onSchliessen={() => setBibOffen(false)} zaehler={bibZaehler}
      notify={notify} onOeffnen={bibOeffnen} />
  );
  if (!a || !f) return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;position:relative')}>
      <ArtefaktLeer onVorschlag={vorschlag} onClose={onClose} onBibliothek={() => setBibOffen(true)} />
      {schubfach}
    </div>
  );

  const letzte = stuecke.filter((s) => s.text && s.kind !== 'tool').slice(-2);
  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;position:relative')}>
      <ArtefaktKopf titel={a.titel} art={a.art} anzahl={a.fassungen.length} fassungen={a.fassungen.map((x) => x.nr)} nr={nr}
        fremdAus={fremd ? fremd.aus : null} gesammelt={gesammelt} vorhaben={uebernehmen} vorhabenMoeglich={!!projektFuerVorhaben}
        schmal={schmal} schublade={schublade} onFassung={(n) => setFassungen((m) => ({ ...m, [merke]: n }))} onNeu={() => setNonce((n) => n + 1)}
        onKopieren={kopieren} onTab={neuerTab} onVorhaben={alsVorhaben} onZurueck={() => setFremd(null)} onBibliothek={() => setBibOffen(true)}
        onChat={() => setSchublade((x) => !x)} onInDenChat={inDenChat} onClose={onClose} />

      <ArtefaktFehler fehler={fehler} titel={a.titel} fassung={f.nr} onAusblenden={() => setFehler(null)}
        onAnChat={setDraft ? (t) => { setDraft(t); notify('Der Fehlerbericht liegt in der Eingabe'); } : undefined} />

      <ArtefaktBuehne artefakt={a} seiten={seiten} nr={nr} nebeneinander={nebeneinander} geraet={geraet} zoom={zoom} versatz={versatz}
        markierModus={markierModus} marker={marker} wahlIndex={wahlIndex} rahmen={rahmen} nonce={nonce}
        onZoom={setZoom} onVersatz={setVersatz} onWahlIndex={(i) => { setWahlIndex(i); }} onGeraet={setGeraet}
        onNebeneinander={setNebeneinander} onBereit={bereit} />

      <ArtefaktWerkzeug marker={marker} aktiv={aktiv} markierModus={markierModus} texte={texte} bausteine={bausteine}
        onMarkieren={markieren} onNotiz={notiz} onWeg={weg} onStil={stil} onText={textAendern} onZurueck={zurueck} onBaustein={baustein} />

      {schubfach}

      {schmal && schublade && (
        <div style={css('border-top:1px solid var(--bd);background:var(--pan);padding:8px 10px;display:flex;flex-direction:column;gap:6px;max-height:34vh;overflow:auto;z-index:7')}>
          <div style={css('display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
            <span style={css('flex:1 1 0')}>Der Chat läuft weiter, während die Leinwand offen ist.</span>
            <button onClick={() => setSchublade(false)} style={css(btn)}>Zuklappen</button>
            {onClose && <button onClick={onClose} style={css(btn)}>Zum Chat</button>}
          </div>
          {letzte.length === 0 && <div style={css('font-size:12px;color:var(--mu)')}>Noch keine Nachrichten.</div>}
          {letzte.map((s, i) => (
            <div key={i} style={css('padding:6px 8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);font-size:12px;color:' + (s.kind === 'user' ? 'var(--tx)' : 'var(--mu)') + ';white-space:pre-wrap;overflow-wrap:anywhere;max-height:90px;overflow:hidden')}>
              <div style={css('font-size:10.5px;color:var(--mu);margin-bottom:2px')}>{s.kind === 'user' ? 'Du' : 'Goose'}</div>
              {String(s.text || '').replace(/```artefakt[\s\S]*?```/g, '(Vorschau, siehe Leinwand)').slice(0, 400)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
