// Die Leinwand für Artefakte: schmale Kopfleiste, Bühne mit Zoom, schwebende Werkzeuge und auf schmalen Geräten
// der Chat als Schublade unten. Ersetzt die frühere dritte Spalte, die auf Tablet und Handy zu eng war.
// Gesammeltes (Markierungen, Feinjustierung, Texte, Bausteine) wird zu einem Auftrag an den Chat; der Quelltext
// selbst wird hier nie still verändert.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { buildTranscript } from './transcriptModel';
import { sammle, baueSeite, type Artefakt } from './artefaktModell';
import { type Baustein, type Marker, type TextAenderung } from './artefaktLeinwand';
import { ArtefaktBuehne } from './ArtefaktBuehne';
import { ArtefaktWerkzeug } from './ArtefaktWerkzeug';
import { ArtefaktLeer } from './ArtefaktLeer';
import { ArtefaktKopf } from './ArtefaktKopf';
import { ArtefaktFehler, type Fehler } from './ArtefaktFehler';
import { ArtefaktBibliothek } from './ArtefaktBibliothek';
import { ArtefaktSchublade } from './ArtefaktSchublade';
import * as bib from './artefaktBibliothek';
import { sende, anAlle, nadeln, auffrischen } from './artefaktRahmen.ts';
import { merkeLage, type GestaltAenderung } from './artefaktGestaltWerte.ts';
import { verbindeRahmen } from './artefaktNachrichten.ts';
import { ArtefaktFolien } from './ArtefaktFolien';
import { ArtefaktAusgabe } from './ArtefaktAusgabe';
import { istFolienArt } from './artefaktFolienDaten';
import { ArtefaktBoard } from './ArtefaktBoard';
import { boardAusArtefakt } from './artefaktBoardSpeichern';
import { useAnsichtVerlauf } from './artefaktAnsichtVerlauf';
import { useBoard } from './artefaktBoardHaken';
import { leinwandAktionen } from './artefaktPanelAktionen';
import { useSammlung } from './artefaktSammlung';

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
  const [gestalten, setGestalten] = useState(false);
  const [marker, setMarker] = useState<Marker[]>([]);
  const [wahlIndex, setWahlIndex] = useState(0);
  const [texte, setTexte] = useState<TextAenderung[]>([]);
  const [bausteine, setBausteine] = useState<Baustein[]>([]);
  const [nonce, setNonce] = useState(0);
  const [gestalt, setGestalt] = useState<GestaltAenderung[]>([]);
  const [fehler, setFehler] = useState<Fehler>(null);
  const [schmal, setSchmal] = useState(false);
  const [schublade, setSchublade] = useState(false);
  const [uebernehmen, setUebernehmen] = useState<'ruhe' | 'laeuft' | 'fertig'>('ruhe');
  const [aktivNr, setAktivNr] = useState(0);
  // Die offene Folie, damit die Ausgabe das Bild genau dieser Seite macht.
  const [folienSeite, setFolienSeite] = useState(0);
  // Die Bibliothek sammelt sich still im Hintergrund; geöffnet wird sie als Schubfach über der Leinwand.
  const [bibOffen, setBibOffen] = useState(false);
  const [bibZaehler, setBibZaehler] = useState(0);
  const [fremd, setFremd] = useState<{ a: Artefakt; aus: string } | null>(null);
  // Ein Whiteboard ist keine Seite im Rahmen, sondern eine eigene Fläche. Es liegt trotzdem in der
  // Artefakt-Sammlung, damit es Fassungen hat und in der Bibliothek auftaucht. Anlegen, Ändern und
  // Sichern stecken in einem eigenen Haken.
  const { board, setBoard, stand: boardStand, setStand: setBoardStand, sichern: sichereBoard,
    aendern: boardAendern, neues: neuesBoard, fassung: neueBoardFassung, auftrag: boardAuftrag } = useBoard({
      chatId, projektId, notify, setDraft,
      aufNeu: () => setBibZaehler((x) => x + 1),
      aufSchliessen: () => setBibOffen(false),
    });
  const schon = useRef(new Set<string>());
  const rahmen = useRef<(HTMLIFrameElement | null)[]>([]);
  const idx = useRef(0); idx.current = wahlIndex;
  // Zoom und Schieben lassen sich schrittweise zurücknehmen (Komma und Punkt in der Bühne).
  const ansicht = useAnsichtVerlauf(zoom, versatz, (n) => { setZoom(n.zoom); setVersatz({ x: n.versatz.x, y: n.versatz.y }); });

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
  const folien = a ? istFolienArt(a.art) : false;
  const seiten = useMemo<Record<number, string>>(() => {
    const m: Record<number, string> = {};
    // Folien laufen nicht im Rahmen: Sie werden als Blätter gezeichnet, der Quelltext ist JSON.
    if (a && istFolienArt(a.art)) return m;
    (a ? a.fassungen : []).forEach((x) => { m[x.nr] = baueSeite(x.code, a!.art); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, nonce]);

  // Beim Wechsel des Artefakts oder der Fassung beginnt die Sammlung von vorn: Markierungen gehören zu einer Fassung.
  useEffect(() => { setMarker([]); setTexte([]); setMarkierModus(false); setGestalten(false); setWahlIndex(0); setFehler(null); }, [merke, nr]);

  // Kurzformen: ohne Angabe geht ein Befehl an den gerade gewählten Rahmen.
  const sendeAn = (msg: any, i?: number) => sende(rahmen, msg, i ?? idx.current);
  const anAlleR = (msg: any) => anAlle(rahmen, msg);
  const nadelnR = (liste: Marker[]) => nadeln(rahmen, liste);

  // Meldungen aus den Rahmen: angeklickte Elemente, Fehler, angefasste und geänderte Elemente.
  useEffect(() => verbindeRahmen({
    rahmen,
    aktuell: () => idx.current,
    aufIndex: setWahlIndex,
    aufFehler: setFehler,
    setMarker,
    nadeln: nadelnR,
    sende: (msg, i) => sendeAn(msg, i),
    setMarkierModus,
    merke: (g) => setGestalt((alt) => merkeLage(alt, g)),
    text: (selector, alt, n) => textAendern(selector, alt, n),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  // Nach jedem Laden eines Rahmens: Nadeln und Markiermodus nachreichen, sonst ginge die Sammlung beim Neuladen verloren.
  const bereit = (i: number) => {
    auffrischen(rahmen, i, { gewaehlt: i === idx.current, markieren: markierModus, gestalten: gestalten, marker, texte, gestalt });
  };

  // Die Sammlung (Notizen, Eigenschaften, Texte, Lagen) steckt in einem eigenen Haken.
  const { notiz, weg, stil, stilZurueck, textAendern, zurueck, gestaltWeg, markieren, gestaltenAn } = useSammlung({
    marker, texte, setMarker, setTexte, setMarkierModus, setGestalten, setGestalt,
    nadeln: nadelnR, sende: (m) => sendeAn(m), anAlle: anAlleR,
  });
  const baustein = (b: Baustein) => setBausteine((l) => (l.some((x) => x.key === b.key) ? l.filter((x) => x.key !== b.key) : [...l, b]));
  // Die zuletzt markierte Stelle steht in der Feinjustierung oben; sie ist die, an der gerade gearbeitet wird.
  useEffect(() => { if (marker.length) setAktivNr(marker[marker.length - 1].nr); }, [marker.length]);
  const aktiv = marker.find((m) => m.nr === aktivNr) || marker[0] || null;

  const boardZu = () => {
    setBoard(null);
    setFremd((x) => (x && x.a.art === 'board' ? null : x));
  };

  // Auftrag, Kopieren, neuer Tab und Vorhaben liegen in artefaktPanelAktionen.ts.
  const { inDenChat, vorschlag, kopieren, neuerTab, alsVorhaben } = leinwandAktionen({
    a, f, folien, chatId, projektId: projektFuerVorhaben, notify, setDraft, setUebernehmen, marker, texte, bausteine, gestalt,
  });
  const gesammelt = marker.filter((m) => m.notiz.trim() || Object.keys(m.stil).length).length + texte.length + bausteine.length;

  // Eine Vorschau aus der Bibliothek auf die Bühne holen; der Chat bleibt, wo er ist.
  const bibOeffnen = (x: Artefakt, g: bib.Gruppe) => {
    if (x.art === 'board') {
      const d = boardAusArtefakt(x, x.fassungen.length, g.chat_id);
      if (d) { setBoard(d); setBoardStand('ruhe'); setFremd({ a: x, aus: g.chat_titel }); setBibOffen(false); return; }
    }
    setBoard(null);
    setFremd({ a: x, aus: g.chat_titel });
    setFassungen((m) => ({ ...m, ['bib:' + x.key]: x.fassungen.length }));
    setBibOffen(false);
  };
  const schubfach = (
    <ArtefaktBibliothek offen={bibOffen} chatId={chatId} onSchliessen={() => setBibOffen(false)} zaehler={bibZaehler}
      notify={notify} onOeffnen={bibOeffnen} />
  );
  // Board offen: eigene Fläche statt Bühne. Der Chat bleibt als Schublade erreichbar.
  if (board) return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;position:relative')}>
      <ArtefaktBoard board={board.board} onChange={boardAendern} stand={boardStand} schmal={schmal}
        titel={board.board.titel} onSichern={() => { void sichereBoard(board); }} onFassung={() => { void neueBoardFassung(); }}
        onAuftrag={boardAuftrag} onSchliessen={boardZu} />
      {schubfach}
      {schmal && schublade && <ArtefaktSchublade stuecke={stuecke} onZu={() => setSchublade(false)} onZumChat={onClose} />}
    </div>
  );

  if (!a || !f) return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;position:relative')}>
      <ArtefaktLeer onVorschlag={vorschlag} onClose={onClose} onBibliothek={() => setBibOffen(true)} ohneChat={!chatId} onBoard={neuesBoard} />
      {schubfach}
    </div>
  );

  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;position:relative')}>
      <ArtefaktKopf titel={a.titel} art={a.art} anzahl={a.fassungen.length} fassungen={a.fassungen.map((x) => x.nr)} nr={nr}
        fremdAus={fremd ? fremd.aus : null} gesammelt={gesammelt} vorhaben={uebernehmen} vorhabenMoeglich={!!projektFuerVorhaben}
        schmal={schmal} schublade={schublade} onFassung={(n) => setFassungen((m) => ({ ...m, [merke]: n }))} onNeu={() => setNonce((n) => n + 1)}
        onKopieren={kopieren} onTab={neuerTab} onVorhaben={alsVorhaben} onZurueck={() => setFremd(null)} onBibliothek={() => setBibOffen(true)}
        onChat={() => setSchublade((x) => !x)} onInDenChat={inDenChat} onClose={onClose} onBoard={neuesBoard}
        ausgabe={<ArtefaktAusgabe titel={a.titel} art={a.art} code={f.code} folie={folienSeite} notify={notify} />} />

      <ArtefaktFehler fehler={fehler} titel={a.titel} fassung={f.nr} onAusblenden={() => setFehler(null)}
        onAnChat={setDraft ? (t) => { setDraft(t); notify('Der Fehlerbericht liegt in der Eingabe'); } : undefined} />

      {folien ? (
        <ArtefaktFolien titel={a.titel} code={f.code} nr={f.nr} schmal={schmal} onSeite={setFolienSeite}
          onAuftrag={(t) => { if (!setDraft) { notify('Bitte im Chat darum bitten, dann erscheint die Vorschau hier.'); return; } setDraft(t); notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken'); }} />
      ) : (
      <ArtefaktBuehne artefakt={a} seiten={seiten} nr={nr} nebeneinander={nebeneinander} geraet={geraet} zoom={zoom} versatz={versatz}
        markierModus={markierModus} marker={marker} wahlIndex={wahlIndex} rahmen={rahmen} nonce={nonce}
        onZoom={setZoom} onVersatz={setVersatz} onWahlIndex={(i) => { setWahlIndex(i); }} onGeraet={setGeraet}
        onNebeneinander={setNebeneinander} onBereit={bereit}
        gestalten={gestalten} onGestalten={gestaltenAn} onMarkieren={markieren}
        kannZurueck={ansicht.kannZurueck} kannVor={ansicht.kannVor} onAnsichtZurueck={ansicht.zurueck} onAnsichtVor={ansicht.vor} />
      )}

      {!folien && <ArtefaktWerkzeug marker={marker} aktiv={aktiv} markierModus={markierModus} texte={texte} bausteine={bausteine} gestalt={gestalt}
        onMarkieren={markieren} onNotiz={notiz} onWeg={weg} onStil={stil} onStilZurueck={stilZurueck} onText={textAendern} onZurueck={zurueck} onBaustein={baustein}
        onGestaltWeg={gestaltWeg} notify={notify} />}

      {schubfach}

      {schmal && schublade && <ArtefaktSchublade stuecke={stuecke} onZu={() => setSchublade(false)} onZumChat={onClose} />}
    </div>
  );
}
