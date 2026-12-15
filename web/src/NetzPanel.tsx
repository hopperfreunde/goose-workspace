// Reiter Netz in der rechten Leiste: die Markdown Dokumentation des Projekts als Netz wie in der Graphansicht von Obsidian.
// Knoten sind .md Dateien, Linien sind Verweise ([[Wikilink]], [Text](datei.md), Pfade, «Nr. N»).
// Daten von GET /api/projects/<id>/netz, Grundanordnung in netzLayout.ts, Bewegung in netzPhysik.ts.
// Gezogene Knoten ziehen ihre Nachbarn mit und schwingen danach aus. Gezeichnet wird am React-Baum vorbei,
// damit die Bewegung flüssig bleibt (die Elemente werden über Verweise direkt gesetzt).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';
import { anordnen, rahmen, farbe, type Punkt } from './netzLayout';
import { useNetzGeste, type Sicht } from './netzBedienung';
import { neueLage, schritt, beruhigen, alsBild, knotenRadius, type Lage } from './netzPhysik';
import { oeffneVerweis } from './verweise';

type Knoten = { id: string; titel: string; gruppe: string; groesse: number; tags: string[] };
type Netz = { ordner: string; knoten: Knoten[]; kanten: { von: string; nach: string }[]; abgeschnitten: boolean; vault: boolean };

const mu = 'font-size:12px;color:var(--mu);';
const knopf = 'padding:5px 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px;white-space:nowrap;';
// Schwebende Knöpfe über dem Netz, damit sie auf jedem Untergrund lesbar bleiben
const schwebe = 'display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;padding:0 9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);cursor:pointer;font:inherit;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,.18);';

function obsidianAdresse(ordner: string, datei?: string) {
  const trenn = ordner.includes('\\') ? '\\' : '/';
  const voll = datei ? ordner.replace(/[\\/]+$/, '') + trenn + datei.split('/').join(trenn) : ordner;
  return 'obsidian://open?path=' + encodeURIComponent(voll);
}

export function NetzPanel({ projectId, notify }: { projectId: string | null; notify: (m: string) => void }) {
  const [netz, setNetz] = useState<Netz | null>(null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);
  const [suche, setSuche] = useState('');
  const [aus, setAus] = useState<Record<string, boolean>>({});
  const [einzeln, setEinzeln] = useState(true);
  const [wahl, setWahl] = useState<string | null>(null);
  const [pos, setPos] = useState<Record<string, Punkt>>({});
  const [sicht, setSicht] = useState<Sicht>({ x: -100, y: -100, w: 200, h: 200 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wurzelRef = useRef<HTMLDivElement | null>(null);
  // Wenig Hoehe (Tablet quer, kleines Fenster): Leisten kompakt halten, damit Netz und Auswahl Platz haben
  const [eng, setEng] = useState(false);
  const eingepasst = useRef(false);
  // Einpassen, das bei noch geschlossener Leiste ausfaellt, wird ueber den Beobachter nachgeholt
  const nachpassen = useRef<(() => void) | null>(null);
  // Knoten unter dem Zeiger: bekommt einen Ring, damit die groessere Trefferflaeche sichtbar wird
  const [ueber, setUeber] = useState<string | null>(null);
  // Zuletzt gewaehlter Knoten bleibt stehen, damit die Karte beim Schliessen weich zusammenfaehrt
  const [gezeigt, setGezeigt] = useState<Knoten | null>(null);

  // Bewegung: die Lage ist die Wahrheit, pos nur der Einstieg fürs erste Zeichnen
  const lage = useRef<Lage>(new Map());
  const waerme = useRef(0);
  const laufSim = useRef<number | null>(null);
  const kreise = useRef(new Map<string, { c: SVGCircleElement | null; t: SVGTextElement | null; r: number }>());
  const linien = useRef(new Map<number, { l: SVGLineElement | null; von: string; nach: string }>());
  const kantenRef = useRef<{ von: string; nach: string }[]>([]);

  const laden = () => {
    if (!projectId) return;
    setLaedt(true); setFehler('');
    api<Netz>('/api/projects/' + projectId + '/netz').then((n) => setNetz(n)).catch((e) => setFehler(e.message)).finally(() => setLaedt(false));
  };
  useEffect(laden, [projectId]);

  // Auswahlkarte: gezeigter Knoten weich uebernehmen, damit beim Schliessen nicht schlagartig verschwindet
  useEffect(() => {
    const k = wahl && netz?.knoten.find((x) => x.id === wahl);
    if (k) setGezeigt(k);
  }, [wahl, netz]);

  const gruppen = useMemo(() => [...new Set((netz?.knoten || []).map((k) => k.gruppe))].sort(), [netz]);
  const grad = useMemo(() => { const g: Record<string, number> = {}; for (const k of netz?.kanten || []) { g[k.von] = (g[k.von] || 0) + 1; g[k.nach] = (g[k.nach] || 0) + 1; } return g; }, [netz]);
  const sichtbar = useMemo(() => (netz?.knoten || []).filter((k) => !aus[k.gruppe] && (einzeln || grad[k.id])), [netz, aus, einzeln, grad]);
  const ids = useMemo(() => sichtbar.map((k) => k.id), [sichtbar]);
  const kanten = useMemo(() => { const s = new Set(ids); return (netz?.kanten || []).filter((k) => s.has(k.von) && s.has(k.nach)); }, [netz, ids]);
  kantenRef.current = kanten;

  // Gezeichnete Elemente auf die gerechnete Lage setzen
  const zeichnen = useCallback(() => {
    const l = lage.current;
    for (const [id, o] of kreise.current) {
      const p = l.get(id); if (!p) continue;
      if (o.c) { o.c.setAttribute('cx', String(p.x)); o.c.setAttribute('cy', String(p.y)); }
      if (o.t) { o.t.setAttribute('x', String(p.x)); o.t.setAttribute('y', String(p.y + o.r + 9)); }
    }
    for (const [, e] of linien.current) {
      const a = l.get(e.von), b = l.get(e.nach);
      if (!a || !b || !e.l) continue;
      e.l.setAttribute('x1', String(a.x)); e.l.setAttribute('y1', String(a.y));
      e.l.setAttribute('x2', String(b.x)); e.l.setAttribute('y2', String(b.y));
    }
  }, []);

  // Bewegung anwerfen: Wärme aufdrehen und Schritte rechnen, bis sie ausklingt
  // Radien je Knoten: sie bestimmen, wie weit zwei Knoten mindestens auseinanderliegen müssen.
  const groesseRef = useRef<Record<string, number>>({});
  const letzte = useRef(0);
  const starte = useCallback((w = 1) => {
    waerme.current = Math.max(waerme.current, w);
    if (laufSim.current !== null) return;
    letzte.current = 0;
    const lauf = (t: number) => {
      // Echte Zeit seit dem letzten Bild, begrenzt: so läuft es auf jedem Gerät gleich schnell
      const dt = letzte.current ? Math.min(0.05, Math.max(0.004, (t - letzte.current) / 1000)) : 1 / 60;
      letzte.current = t;
      waerme.current = schritt(lage.current, kantenRef.current, waerme.current, dt, groesseRef.current);
      zeichnen();
      if (waerme.current > 0) laufSim.current = requestAnimationFrame(lauf);
      else laufSim.current = null;
    };
    laufSim.current = requestAnimationFrame(lauf);
  }, [zeichnen]);

  useEffect(() => () => { if (laufSim.current !== null) cancelAnimationFrame(laufSim.current); }, []);

  // Bedienung wie in Obsidian: Ziehen mit Nachlauf, Handzeiger, Zoom auf den Zeiger, zwei Finger, «Alles zeigen»
  const geste = useNetzGeste({
    flaeche: svgRef,
    sicht,
    setSicht,
    knotenZug: (id, x, y, vx, vy) => {
      const k = lage.current.get(id); if (!k) return;
      // Der gehaltene Knoten folgt genau dem Zeiger und wird von der Physik nicht weggeschoben.
      // Die Zeigergeschwindigkeit bleibt als Schwung gespeichert, damit er nach dem Loslassen kurz nachläuft.
      k.fest = true;
      k.x = x; k.y = y;
      // Schwung begrenzen: ein hektischer Wischer soll den Knoten nach dem Loslassen
      // nicht quer durchs Bild reißen.
      k.vx = Math.max(-2.5, Math.min(2.5, vx)); k.vy = Math.max(-2.5, Math.min(2.5, vy));
      // Nur so viel Wärme wie nötig: die Nachbarn machen Platz, das übrige Netz bleibt ruhig.
      // Mit 0.9 zuckte beim Ziehen das ganze Netz um den gehaltenen Knoten herum.
      starte(0.55);
    },
    knotenLos: (id, bewegt) => {
      const k = lage.current.get(id);
      if (k) { k.fest = false; if (!bewegt) { k.vx = 0; k.vy = 0; } }
      if (bewegt) starte(0.8);
      else setWahl((w) => (w === id ? null : id));
    },
    knotenLage: (id) => { const k = lage.current.get(id); return k ? { x: k.x, y: k.y } : null; },
    flaecheKlick: () => setWahl(null),
  });

  // Neu anordnen, wenn sich die sichtbare Menge aendert; danach alles ins Bild holen
  useEffect(() => {
    const p = anordnen(ids, kanten);
    const gr: Record<string, number> = {};
    for (const k of sichtbar) gr[k.id] = knotenRadius(grad[k.id] || 0);
    groesseRef.current = gr;
    lage.current = neueLage(p, lage.current);
    // Erst zur Ruhe bringen, dann einpassen: sonst schiebt die Physik die Knoten nach dem
    // Einpassen noch auseinander und das Netz sitzt schief im Bild.
    beruhigen(lage.current, kanten, gr);
    kreise.current.clear(); linien.current.clear();
    const ruhe = alsBild(lage.current) as Record<string, Punkt>;
    setPos(ruhe);
    // erst nach dem naechsten Bild einpassen, dann steht die Groesse der Flaeche fest
    nachpassen.current = () => geste.passeAn(rahmen(ruhe, ids), false);
    const r = requestAnimationFrame(() => {
      zeichnen();
      const b = svgRef.current?.getBoundingClientRect();
      if (!b || b.width < 8 || b.height < 8) return; // Leiste noch zu: der Nachholer unten passt an
      eingepasst.current = true;
      nachpassen.current?.();
    });
    return () => cancelAnimationFrame(r);
  }, [ids.join('|'), kanten.length]);

  // Solange die Leiste noch keine Groesse hat (Reiter gerade geoeffnet), das Einpassen nachholen
  useEffect(() => {
    if (eingepasst.current) return;
    let n = 0;
    const t = setInterval(() => {
      const b = svgRef.current?.getBoundingClientRect();
      if (b && b.width > 8 && b.height > 8 && nachpassen.current) { eingepasst.current = true; nachpassen.current(); clearInterval(t); }
      else if (++n > 40) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, [ids.join('|')]);

  useEffect(() => {
    const el = wurzelRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const beob = new ResizeObserver(() => {
      setEng(el.clientHeight < 560);
      const b = svgRef.current?.getBoundingClientRect();
      if (!eingepasst.current && b && b.width > 8 && b.height > 8 && nachpassen.current) {
        eingepasst.current = true;
        nachpassen.current();
      }
    });
    beob.observe(el);
    return () => beob.disconnect();
  }, []);

  // Flächenänderung (Auswahlkarte auf/zu, Fenster): Maßstab halten, Ausschnitt nur sanft nachziehen
  // damit nicht das ganze Netz kleiner wird, wenn die Karte aufgeht.
  const flaeche = useRef<{ w: number; h: number } | null>(null);
  const sichtAktuell = useRef(sicht);
  sichtAktuell.current = sicht;
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const beob = new ResizeObserver(() => {
      const b = el.getBoundingClientRect();
      if (b.width < 8 || b.height < 8) return;
      const alt = flaeche.current;
      flaeche.current = { w: b.width, h: b.height };
      if (!eingepasst.current || !alt || alt.w < 8 || alt.h < 8) return;
      const fw = b.width / alt.w, fh = b.height / alt.h;
      if (Math.abs(fw - 1) < 0.001 && Math.abs(fh - 1) < 0.001) return;
      const s = sichtAktuell.current;
      const w = s.w * fw, h = s.h * fh;
      const mx = s.x + s.w / 2, my = s.y + s.h / 2;
      setSicht({ x: mx - w / 2, y: my - h / 2, w, h });
    });
    beob.observe(el);
    return () => beob.disconnect();
  }, []);

  const treffer = suche.trim().toLowerCase();
  const passt = (k: Knoten) => !treffer || k.titel.toLowerCase().includes(treffer) || k.id.toLowerCase().includes(treffer) || k.tags.some((t) => t.includes(treffer));
  const nachbarn = useMemo(() => { const s = new Set<string>(); if (wahl) for (const k of kanten) { if (k.von === wahl) s.add(k.nach); if (k.nach === wahl) s.add(k.von); } return s; }, [wahl, kanten]);

  const tresor = () => {
    if (!projectId) return;
    api('/api/projects/' + projectId + '/netz/tresor', { body: {} }).then(() => { notify('Ordner .obsidian angelegt. In Obsidian einmal «Ordner als Tresor öffnen» wählen.'); laden(); }).catch((e) => notify(e.message));
  };
  const kopieren = (t: string) => { try { navigator.clipboard.writeText(t); notify('Pfad kopiert'); } catch { notify(t); } };

  if (!projectId) return <div style={css('padding:16px;' + mu)}>Wähle einen Chat in einem Projekt, dann zeigt dieser Reiter das Netz seiner Dokumentation.</div>;

  const gewaehlt = wahl ? netz?.knoten.find((k) => k.id === wahl) : null;
  const titelVon = (id: string) => netz?.knoten.find((k) => k.id === id)?.titel || id;
  const linie = Math.max(0.4, sicht.w / 900);
  // Lage eines Knotens fürs Zeichnen: die gerechnete, sonst die Grundanordnung
  const stelle = (id: string) => lage.current.get(id) || pos[id];

  return (
    <div ref={wurzelRef} style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0')}>
      <div style={css('display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
        <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen (Titel, Pfad, #Tag)" aria-label="Im Netz suchen" style={css('flex:1 1 140px;min-width:0;padding:6px 9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font:inherit;font-size:13px')} />
        <button onClick={laden} disabled={laedt} style={css(knopf)}>{laedt ? 'Lädt …' : 'Neu einlesen'}</button>
        {netz && <a href={obsidianAdresse(netz.ordner)} style={css(knopf + 'text-decoration:none')} title="Öffnet den Projektordner in Obsidian (muss dort einmal als Tresor geöffnet worden sein)">In Obsidian öffnen</a>}
      </div>
      {netz && !netz.vault && (
        <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 12px;border-bottom:1px solid var(--bd);' + mu)}>
          <span title="Einrichten legt nur den leeren Ordner .obsidian an, keine Inhalte werden verändert." style={css('flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>Noch kein Obsidian-Tresor</span>
          <button onClick={tresor} style={css(knopf)}>Als Tresor einrichten</button>
          <button onClick={() => kopieren(netz.ordner)} style={css(knopf)}>Pfad kopieren</button>
        </div>
      )}
      {gruppen.length > 0 && (
        <div style={css('display:flex;align-items:center;flex-wrap:nowrap;gap:5px;padding:6px 12px;border-bottom:1px solid var(--bd);overflow-x:auto;overflow-y:hidden;scrollbar-width:thin')}>
          {gruppen.map((g) => (
            <button key={g} onClick={() => setAus((a) => ({ ...a, [g]: !a[g] }))} aria-pressed={!aus[g]} title={aus[g] ? 'Einblenden' : 'Ausblenden'} style={css('flex:0 0 auto;align-self:center;display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border:1px solid var(--bd);border-radius:999px;background:transparent;cursor:pointer;font-size:11.5px;line-height:1.5;color:' + (aus[g] ? 'var(--mu);opacity:.55' : 'var(--tx)'))}>
              <span style={css('width:8px;height:8px;border-radius:50%;background:' + farbe(g, gruppen))} />{g === '.' ? 'Wurzel' : g}
            </button>
          ))}
          <label title="Nur Dateien mit Verweisen anzeigen" style={css('flex:0 0 auto;align-self:center;display:inline-flex;align-items:center;gap:5px;font-size:11.5px;line-height:1.5;color:var(--mu);cursor:pointer;white-space:nowrap')}><input type="checkbox" checked={einzeln} onChange={() => setEinzeln(!einzeln)} style={css('accent-color:var(--acc);margin:0')} />ohne Verweise</label>
        </div>
      )}
      {fehler && <div style={css('padding:12px 16px;font-size:13px;color:var(--err)')}>{fehler}</div>}
      <div style={css('position:relative;flex:1 1 0;min-height:' + (eng ? 150 : 200) + 'px;background:var(--bg)')}>
        <svg ref={svgRef} viewBox={sicht.x + ' ' + sicht.y + ' ' + sicht.w + ' ' + sicht.h} onWheel={geste.rad} onPointerDown={geste.runter} onPointerMove={geste.bewegen} onPointerUp={geste.hoch} onPointerCancel={geste.hoch} style={css('position:absolute;top:0;left:0;width:100%;height:100%;touch-action:none;cursor:' + (geste.zieht ? 'grabbing' : 'grab') + ';user-select:none')} role="img" aria-label="Netz der Projektdokumentation">
          {kanten.map((k, i) => { const a = stelle(k.von); const b = stelle(k.nach); if (!a || !b) return null; const hell = wahl && (k.von === wahl || k.nach === wahl);
            return <line key={i} ref={(el) => { linien.current.set(i, { l: el, von: k.von, nach: k.nach }); }} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hell ? 'var(--acc)' : 'var(--bd)'} strokeWidth={hell ? linie * 2 : linie} opacity={wahl && !hell ? 0.35 : 0.9} />; })}
          {sichtbar.map((k) => { const p = stelle(k.id); if (!p) return null;
            // Massstab der Zeichenflaeche: Bildpunkte je Welteinheit, bei rundem Massstab in beide Richtungen gleich.
            const flaeche = svgRef.current; const pxPro = Math.min((flaeche?.clientWidth || 360) / Math.max(1, sicht.w), (flaeche?.clientHeight || 360) / Math.max(1, sicht.h));
            const sPro = Math.min(20, Math.max(0.02, pxPro));
            // Punkte bleiben auf dem Bildschirm mindestens 9 Pixel gross, sonst sind sie beim Herauszoomen nur noch Striche.
            const r = Math.max(knotenRadius(grad[k.id] || 0), 4.5 / sPro);
            // Trefferflaeche: mindestens 22 Pixel Radius (44 Pixel Durchmesser), bei grossen Punkten 4 Pixel mehr als der Punkt.
            const rHit = Math.max(r + 4 / sPro, 22 / sPro);
            const blass = (wahl && k.id !== wahl && !nachbarn.has(k.id)) || (treffer && !passt(k));
            const zeigeText = k.id === wahl || nachbarn.has(k.id) || (treffer && passt(k)) || (grad[k.id] || 0) >= 4;
            return (
              <g key={k.id} onPointerDown={(e) => geste.knotenRunter(e, k.id)} onPointerEnter={() => setUeber(k.id)} onPointerLeave={() => setUeber((u) => (u === k.id ? null : u))} style={css('cursor:grab')} opacity={blass ? 0.2 : 1}>
                {ueber === k.id && <circle cx={p.x} cy={p.y} r={r + 5 / sPro} fill="none" stroke="var(--acc)" strokeWidth={1.6 / sPro} opacity={0.75} style={css('pointer-events:none')} />}
                <circle cx={p.x} cy={p.y} r={rHit} fill="#000" fillOpacity={0} style={css('pointer-events:all')} />
                <circle ref={(el) => { const alt = kreise.current.get(k.id); kreise.current.set(k.id, { c: el, t: alt?.t || null, r }); }} cx={p.x} cy={p.y} r={r} fill={farbe(k.gruppe, gruppen)} stroke={k.id === wahl ? 'var(--tx)' : 'none'} strokeWidth={1.5} />
                <title>{k.titel + '\n' + k.id}</title>
                {zeigeText && <text ref={(el) => { const alt = kreise.current.get(k.id); kreise.current.set(k.id, { c: alt?.c || null, t: el, r }); }} x={p.x} y={p.y + r + 9} textAnchor="middle" fontSize={Math.max(8, sicht.w / 70)} fill="var(--tx)" style={css('pointer-events:none')}>{k.titel.length > 28 ? k.titel.slice(0, 27) + '…' : k.titel}</text>}
              </g>
            ); })}
        </svg>
        {netz && (
          <div style={css('position:absolute;left:10px;bottom:8px;' + mu + 'pointer-events:none')}>
            {sichtbar.length + ' Dokumente · ' + kanten.length + ' Verweise' + (netz.abgeschnitten ? ' · nur die ersten 800 Dateien' : '')}
          </div>
        )}
        {netz && sichtbar.length > 0 && (
          <div style={css('position:absolute;right:10px;bottom:10px;display:flex;gap:6px;align-items:center')}>
            <button onClick={() => geste.zoome(1 / 1.35)} title="Näher heran (auch Mausrad)" aria-label="Näher heran" style={css(schwebe)}>−</button>
            <button onClick={() => geste.zoome(1.35)} title="Weiter weg (auch Mausrad)" aria-label="Weiter weg" style={css(schwebe)}>+</button>
            <button onClick={() => geste.passeAn(rahmen(alsBild(lage.current), ids), true)} title="Das ganze Netz wieder ins Bild holen" style={css(schwebe + 'font-size:12.5px')}>Alles zeigen</button>
          </div>
        )}
        {netz && netz.knoten.length === 0 && <div style={css('position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center;' + mu)}>In diesem Projekt gibt es noch keine Markdown Dateien.</div>}
      </div>
      {gezeigt && (
        <div style={css('flex:0 0 auto;overflow:hidden;max-height:' + (gewaehlt ? (eng ? '52%' : '46%') : '0px') + ';opacity:' + (gewaehlt ? 1 : 0) + ';transition:max-height .3s ease,opacity .22s ease')}>
          <div style={css('padding:10px 14px;border-top:1px solid var(--bd);display:flex;flex-direction:column;gap:6px;min-height:' + (eng ? 104 : 132) + 'px;max-height:' + (eng ? '52%' : '46%') + ';overflow:auto')}>
          <div style={css('font-weight:600;font-size:13.5px;overflow-wrap:anywhere')}>{gezeigt.titel}</div>
          <div style={css(mu + "font-family:'JetBrains Mono',monospace;overflow-wrap:anywhere")}>{gezeigt.id}</div>
          {gezeigt.tags.length > 0 && <div style={css(mu)}>{gezeigt.tags.map((t) => '#' + t).join(' ')}</div>}
          <div style={css('display:flex;flex-wrap:wrap;gap:6px')}>
            <button onClick={() => oeffneVerweis('doc', gezeigt.id, projectId)} style={css(knopf)}>Lesen</button>
            {netz && <a href={obsidianAdresse(netz.ordner, gezeigt.id)} style={css(knopf + 'text-decoration:none')}>In Obsidian öffnen</a>}
          </div>
          {nachbarn.size > 0 && <div style={css(mu)}>Verbunden mit:</div>}
          <div style={css('display:flex;flex-wrap:wrap;gap:4px')}>
            {[...nachbarn].map((id) => <button key={id} onClick={() => setWahl(id)} style={css('padding:2px 8px;border:1px solid var(--bd);border-radius:999px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{titelVon(id)}</button>)}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
