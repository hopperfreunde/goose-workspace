// Die Bühne: zeigt eine oder mehrere Fassungen nebeneinander, in der gewählten Gerätegröße, mit Zoom und Verschieben.
// Die Rahmen laufen abgeschottet; angeklickt wird nicht die Seite selbst, sondern der Streifen über jedem Rahmen,
// denn ein Klick in die Seite gehört der Seite.
// Bedienung wie in einem Grafikprogramm: Mausrad zoomt um den Zeiger, Leertaste und mittlere Maustaste schieben,
// Tasten 0 und 1 holen alles ins Bild bzw. setzen 100 Prozent, Esc lässt alles los.
import React, { useEffect, useRef, useState } from 'react';
import { css } from './css';
import type { Artefakt, Fassung } from './artefaktModell';
import { GERAETE, passend, stufe, zoome, zoomAmPunkt, type Marker } from './artefaktLeinwand';
import { ArtefaktNavigator } from './ArtefaktNavigator';
import { imVollbild, vollbildMoeglich, vollbildUmschalten } from './artefaktAnsicht';

export type BuehneProps = {
  artefakt: Artefakt;
  seiten: Record<number, string>;
  nr: number;
  nebeneinander: boolean;
  geraet: string;
  zoom: number;
  versatz: { x: number; y: number };
  markierModus: boolean;
  marker: Marker[];
  wahlIndex: number;
  rahmen: React.MutableRefObject<(HTMLIFrameElement | null)[]>;
  onZoom: (z: number) => void;
  onVersatz: (v: { x: number; y: number }) => void;
  onWahlIndex: (i: number) => void;
  onGeraet: (k: string) => void;
  onNebeneinander: (an: boolean) => void;
  onMarkieren: (an: boolean) => void;
  onGestalten: (an: boolean) => void;
  gestalten: boolean;
  // Ansicht zurück und vor: die letzten Zoom- und Schiebe-Schritte, nicht die Änderungen am Inhalt.
  kannZurueck: boolean;
  kannVor: boolean;
  onAnsichtZurueck: () => void;
  onAnsichtVor: () => void;
  // Der Rahmen ist fertig geladen: Jetzt können Nadeln und Markiermodus nachgereicht werden.
  onBereit: (i: number) => void;
  nonce: number;
};

const geraetVon = (k: string) => GERAETE.find((g) => g.key === k) || GERAETE[2];
// In Feldern tippt man; dort dürfen die Tasten der Leinwand nichts auslösen.
const imFeld = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  if (!e || !e.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable === true;
};

const knopf = 'height:26px;padding:0 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const chip = (an: boolean) => 'height:26px;padding:0 9px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:7px;background:' + (an ? 'var(--acc)' : 'transparent') + ';color:' + (an ? 'var(--onacc)' : 'var(--tx)') + ';cursor:pointer;font-size:12px;';

export function ArtefaktBuehne(p: BuehneProps) {
  const ganz = useRef<HTMLDivElement>(null);
  const flaeche = useRef<HTMLDivElement>(null);
  const [platte, setPlatte] = useState({ w: 0, h: 0 });   // Größe der Fläche, für die Übersichtskarte
  const [voll, setVoll] = useState(false);                // Vollbild an
  const [hand, setHand] = useState(false);
  const [leer, setLeer] = useState(false);       // Leertaste gehalten
  const [zieht, setZieht] = useState(false);     // gerade am Schieben
  const g = geraetVon(p.geraet);
  // Welche Fassungen stehen auf der Bühne? Bei «nebeneinander» alle bis zur gewählten, sonst nur die gewählte.
  const zeigen: Fassung[] = p.nebeneinander ? p.artefakt.fassungen : p.artefakt.fassungen.filter((f) => f.nr === p.nr);

  // Beim ersten Zeigen und bei jedem Wechsel von Gerät oder Anzahl: so groß machen, dass alles zu sehen ist.
  const anzahl = zeigen.length;
  const passendMachen = () => {
    const el = flaeche.current; if (!el) return;
    const r = el.getBoundingClientRect();
    p.onZoom(passend(r.width, r.height, g.breite, Math.min(g.hoehe, r.height - 40), anzahl));
    p.onVersatz({ x: 0, y: 0 });
  };
  useEffect(() => {
    passendMachen();
    setHand(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.geraet, anzahl, p.nebeneinander]);

  // Die Fläche messen: Die Übersichtskarte braucht ihre Größe, und im Vollbild ändert sie sich.
  useEffect(() => {
    const el = flaeche.current; if (!el) return;
    const messen = () => { const r = el.getBoundingClientRect(); setPlatte({ w: Math.round(r.width), h: Math.round(r.height) }); };
    messen();
    const beobachter = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(messen) : null;
    beobachter?.observe(el);
    window.addEventListener('resize', messen);
    const vollWechsel = () => { setVoll(imVollbild()); messen(); };
    document.addEventListener('fullscreenchange', vollWechsel);
    document.addEventListener('webkitfullscreenchange', vollWechsel);
    return () => {
      beobachter?.disconnect(); window.removeEventListener('resize', messen);
      document.removeEventListener('fullscreenchange', vollWechsel);
      document.removeEventListener('webkitfullscreenchange', vollWechsel);
    };
  }, []);
  // Vollbild ein und aus. Der ganze Bereich der Bühne wird groß; die Leinwand bleibt bedienbar.
  const vollUmschalten = async () => { setVoll(await vollbildUmschalten(ganz.current)); };

  // Zoomen um einen Punkt der Fläche. (px, py) wird vom Mittelpunkt aus gemessen, weil der Inhalt mittig sitzt.
  const zoomPunkt = (faktor: number, px: number, py: number) => {
    const neu = zoome(p.zoom, faktor);
    const v = zoomAmPunkt(p.zoom, neu, p.versatz, px, py);
    p.onZoom(neu); p.onVersatz({ x: Math.round(v.x), y: Math.round(v.y) });
  };
  const rad = (e: React.WheelEvent) => {
    e.preventDefault();
    const r = flaeche.current?.getBoundingClientRect(); if (!r) return;
    const px = e.clientX - (r.left + r.width / 2);
    const py = e.clientY - (r.top + r.height / 2);
    // Feine Stufen: bei kleinen Bewegungen langsamer zoomen, mit Strg zusätzlich feiner.
    const faktor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomPunkt(faktor, px, py);
  };

  // Schieben: mittlere Maustaste, Leertaste gehalten, Handwerkzeug oder ein Zug auf freier Fläche.
  const ziehen = (e: React.PointerEvent) => {
    const schieben = e.button === 1 || leer || hand || !(e.target as HTMLElement).closest('[data-rahmen]');
    if (!schieben) return;
    e.preventDefault();
    setZieht(true);
    const x0 = e.clientX, y0 = e.clientY;
    const v0 = { ...p.versatz };
    const move = (ev: PointerEvent) => p.onVersatz({ x: v0.x + (ev.clientX - x0), y: v0.y + (ev.clientY - y0) });
    const up = () => { setZieht(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  // Tasten wie im Grafikprogramm. Sie gelten nur, solange der Fokus nicht in einem Eingabefeld steckt.
  useEffect(() => {
    const runter = (e: KeyboardEvent) => {
      if (imFeld(e.target)) return;
      if (e.key === ' ') { if (!e.repeat) setLeer(true); e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '0') { e.preventDefault(); passendMachen(); return; }
        if (e.key === '1') { e.preventDefault(); p.onZoom(1); return; }
        if (e.key === '+' || e.key === '=') { e.preventDefault(); p.onZoom(stufe(p.zoom, true)); return; }
        if (e.key === '-') { e.preventDefault(); p.onZoom(stufe(p.zoom, false)); return; }
        return;
      }
      const k = e.key.toLowerCase();
      if (e.key === ',') { e.preventDefault(); p.onAnsichtZurueck(); return; }
      if (e.key === '.') { e.preventDefault(); p.onAnsichtVor(); return; }
      if (k === 'f') { e.preventDefault(); void vollUmschalten(); return; }
      if (k === 'v') { setHand(false); p.onMarkieren(false); p.onGestalten(false); return; }
      if (k === 'h') { setHand(true); p.onMarkieren(false); p.onGestalten(false); return; }
      if (k === 'n') { setHand(false); p.onGestalten(false); p.onMarkieren(true); return; }
      if (k === 'd') { setHand(false); p.onMarkieren(false); p.onGestalten(!p.gestalten); return; }
      if (e.key === 'Escape') { setHand(false); p.onMarkieren(false); p.onGestalten(false); return; }
      if (e.key.startsWith('Arrow')) {
        const s = e.shiftKey ? 40 : 12;
        const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key] as [number, number] | undefined;
        if (!d) return;
        e.preventDefault();
        p.onVersatz({ x: p.versatz.x + d[0], y: p.versatz.y + d[1] });
      }
    };
    const hoch = (e: KeyboardEvent) => { if (e.key === ' ') setLeer(false); };
    window.addEventListener('keydown', runter);
    window.addEventListener('keyup', hoch);
    return () => { window.removeEventListener('keydown', runter); window.removeEventListener('keyup', hoch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.zoom, p.versatz, p.gestalten]);

  const werkzeug = p.markierModus ? 'nadel' : hand ? 'hand' : p.gestalten ? 'gestalten' : 'zeiger';
  const cursor = zieht ? 'grabbing' : leer || hand ? 'grab' : p.markierModus ? 'crosshair' : p.gestalten ? 'default' : 'default';

  return (
    <div ref={ganz} style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0;background:var(--bg)')}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--bd);background:var(--pan)')}>
        {GERAETE.map((x) => (
          <button key={x.key} onClick={() => p.onGeraet(x.key)} aria-pressed={x.key === p.geraet} title={x.name + ' · ' + x.breite + ' px breit'}
            style={css(chip(x.key === p.geraet))}>{x.name}</button>
        ))}
        <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
        <button onClick={() => zoomPunkt(1 / 1.15, 0, 0)} aria-label="Kleiner" title="Kleiner (oder Strg und Minus)" style={css(knopf)}>−</button>
        <button onClick={() => p.onZoom(1)} title="Originalgröße (Strg und 1)" style={css(knopf + 'min-width:48px;')}>{Math.round(p.zoom * 100)} %</button>
        <button onClick={() => zoomPunkt(1.15, 0, 0)} aria-label="Größer" title="Größer (oder Strg und Plus)" style={css(knopf)}>+</button>
        <button onClick={passendMachen} title="Alles ins Bild holen (Strg und 0)" style={css(knopf)}>Passend</button>
        <button onClick={p.onAnsichtZurueck} disabled={!p.kannZurueck} title="Letzte Ansicht zurück (Komma)"
          style={css(knopf + (p.kannZurueck ? '' : 'opacity:.4;cursor:default;'))}>↶</button>
        <button onClick={p.onAnsichtVor} disabled={!p.kannVor} title="Ansicht wieder vor (Punkt)"
          style={css(knopf + (p.kannVor ? '' : 'opacity:.4;cursor:default;'))}>↷</button>
        {vollbildMoeglich() && (
          <button onClick={() => { void vollUmschalten(); }} aria-pressed={voll} title="Vollbild (F)"
            style={css(chip(voll))}>{voll ? 'Vollbild aus' : 'Vollbild'}</button>
        )}
        <span style={css('width:1px;height:18px;background:var(--bd);margin:0 2px')} />
        <button onClick={() => { setHand(false); p.onMarkieren(false); p.onGestalten(false); }} aria-pressed={werkzeug === 'zeiger'}
          title="Zeiger (V): die Seite bedienen" style={css(chip(werkzeug === 'zeiger'))}>Zeiger</button>
        <button onClick={() => { setHand(true); p.onMarkieren(false); p.onGestalten(false); }} aria-pressed={werkzeug === 'hand'}
          title="Hand (H): Fläche schieben, ohne die Seite anzufassen" style={css(chip(werkzeug === 'hand'))}>Hand</button>
        <button onClick={() => { setHand(false); p.onGestalten(false); p.onMarkieren(true); }} aria-pressed={werkzeug === 'nadel'}
          title="Nadel (N): Element markieren und Wünsche dazu notieren" style={css(chip(werkzeug === 'nadel'))}>Nadel</button>
        <button onClick={() => { setHand(false); p.onMarkieren(false); p.onGestalten(!p.gestalten); }} aria-pressed={werkzeug === 'gestalten'}
          title="Gestalten (D): Elemente anfassen, verschieben und in der Größe ändern" style={css(chip(werkzeug === 'gestalten'))}>Gestalten</button>
        {p.artefakt.fassungen.length > 1 && (
          <button onClick={() => p.onNebeneinander(!p.nebeneinander)} aria-pressed={p.nebeneinander}
            title="Alle Fassungen nebeneinander zeigen und vergleichen" style={css(chip(p.nebeneinander))}>Nebeneinander</button>
        )}
      </div>

      <div ref={flaeche} data-flaeche onPointerDown={ziehen} onWheel={rad} onContextMenu={(e) => e.preventDefault()}
        style={css('position:relative;flex:1 1 0;min-height:0;overflow:hidden;cursor:' + cursor + ';background:radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--mu) 22%, transparent) 1px, transparent 0) 0 0/18px 18px, var(--bg)')}>
        <div style={css('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) translate(' + p.versatz.x + 'px,' + p.versatz.y + 'px) scale(' + p.zoom + ');transform-origin:center center;display:flex;align-items:flex-start;gap:20px;will-change:transform')}>
          {zeigen.map((f, i) => (
            <div key={f.nr + ':' + p.nonce} style={css('flex:0 0 auto;display:flex;flex-direction:column;gap:6px')}>
              <button data-rahmen onClick={() => p.onWahlIndex(i)} title="Diese Fassung bedienen: Markierungen und Werkzeuge wirken auf sie"
                style={css('display:flex;align-items:center;gap:6px;align-self:flex-start;padding:3px 9px;border:1px solid ' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--bd)') + ';border-radius:999px;background:var(--pan);color:' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--mu)') + ';cursor:pointer;font-size:12px')}>
                <span style={css('width:6px;height:6px;border-radius:50%;background:' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--bd)'))} aria-hidden="true" />
                {'v' + f.nr + (f.nr === p.artefakt.fassungen.length ? ' · neueste' : '')}
              </button>
              <div data-rahmen style={css('position:relative;width:' + g.breite + 'px;height:' + g.hoehe + 'px;background:#fff;border:1px solid ' + (p.wahlIndex === i ? 'var(--acc)' : 'var(--bd)') + ';border-radius:12px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.28)')}>
                <iframe ref={(el) => { p.rahmen.current[i] = el; }} title={'Vorschau v' + f.nr + ' · ' + p.artefakt.titel}
                  srcDoc={p.seiten[f.nr] || ''} onLoad={() => p.onBereit(i)} sandbox="allow-scripts allow-modals allow-forms allow-popups" referrerPolicy="no-referrer"
                  style={css('width:100%;height:100%;border:0;display:block;background:#fff')} />
                {p.markierModus && <div style={css('position:absolute;inset:0;pointer-events:none;border:2px dashed var(--acc);border-radius:12px')} />}
                {p.gestalten && <div style={css('position:absolute;inset:0;pointer-events:none;border:2px solid #22c55e;border-radius:12px;opacity:.6')} />}
              </div>
            </div>
          ))}
        </div>
        {platte.w > 0 && (
          <ArtefaktNavigator anzahl={anzahl} breite={g.breite} hoehe={g.hoehe} platte={platte} zoom={p.zoom}
            versatz={p.versatz} onVersatz={p.onVersatz} />
        )}
        {p.markierModus && <div style={css('position:absolute;left:10px;bottom:10px;z-index:4;padding:5px 10px;border-radius:999px;background:var(--acc);color:var(--onacc);font-size:12px;pointer-events:none')}>Markieren: klicke in die Vorschau auf das Element, um das es geht</div>}
        {p.gestalten && <div style={css('position:absolute;left:10px;bottom:10px;z-index:4;padding:5px 10px;border-radius:999px;background:#22c55e;color:#04240f;font-size:12px;pointer-events:none')}>Gestalten: Element anklicken, ziehen, an den Griffen skalieren</div>}
        {leer && <div style={css('position:absolute;right:10px;bottom:10px;z-index:4;padding:5px 10px;border-radius:999px;background:var(--pan);border:1px solid var(--bd);color:var(--mu);font-size:12px;pointer-events:none')}>Leertaste: ziehen zum Schieben</div>}
      </div>
    </div>
  );
}
