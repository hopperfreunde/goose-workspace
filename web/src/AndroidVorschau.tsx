// Android-Vorschau im Reiter Vorschau: das Gerät als Bild, bedienbar mit Maus und Finger.
// Der Emulator wird nur auf Knopfdruck gestartet, das Bild kommt als Videostrom, und jedes Tippen geht an das Gerät.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Stand = {
  sdk: string | null; emulator: boolean; avd: boolean; geraete: string[]; fremd: string[];
  laeuft: boolean; seit: number; meldung: string; geraet: string;
  groesse: { breite: number; hoehe: number } | null;
  sende: { laeuft: boolean; kunden: number; fehler: string } | null;
  androidProjekt: boolean;
  jdk: string | null;
  bau: { laeuft: boolean; seit: number; schritte: string[]; ok: boolean; paket: string } | null;
  zuletzt: { paket: string; zeit: number } | null;
  pruefstandLaeuft: boolean;
  film: { pfad: string | null; holt: boolean; meldung: string; laeuft: boolean; kunden: number; fehler: string; bilder: number; seit: number } | null;
};

const btn = 'height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const token = () => (document.querySelector('meta[name="app-token"]') as HTMLMetaElement | null)?.content || '';

export function AndroidVorschau({ projectId, notify }: { projectId: string; notify: (m: string) => void }) {
  const [stand, setStand] = useState<Stand | null>(null);
  const [fehler, setFehler] = useState('');
  const [beschaeftigt, setBeschaeftigt] = useState('');
  const [text, setText] = useState('');
  const ersterKlick = useRef<{ x: number; y: number; t: number } | null>(null);
  const appVersucht = useRef(false);
  const [ohneBildSeit, setOhneBildSeit] = useState(0);
  // Ein Punkt an der getippten Stelle: ohne ihn sieht man nicht, ob der Tippser am Geraet angekommen ist.
  const [marke, setMarke] = useState<{ x: number; y: number; n: number } | null>(null);
  const markeWeg = useRef<any>(null);
  const zeigeMarke = (x: number, y: number) => {
    setMarke({ x, y, n: Date.now() });
    if (markeWeg.current) clearTimeout(markeWeg.current);
    markeWeg.current = setTimeout(() => setMarke(null), 450);
  };

  const hole = useCallback(async () => {
    try { const s: Stand = await api('/api/android/stand?projekt=' + encodeURIComponent(projectId)); setStand(s); setFehler(''); }
    catch (e: any) { setFehler(e.message); }
  }, [projectId]);

  // Nur fragen, solange jemand hinsieht: ein Reiter im Hintergrund haelt den Emulator sonst am Leben, obwohl
  // niemand schaut. Der Server beendet das Geraet, wenn zehn Minuten lang keine Anfrage mehr kommt.
  useEffect(() => {
    hole();
    let t: any = null;
    const laufen = () => { if (!t) t = setInterval(hole, 4000); };
    const anhalten = () => { if (t) { clearInterval(t); t = null; } };
    const wechsel = () => { if (document.hidden) anhalten(); else { hole(); laufen(); } };
    laufen();
    document.addEventListener('visibilitychange', wechsel);
    return () => { document.removeEventListener('visibilitychange', wechsel); anhalten(); };
  }, [hole]);

  // Das Bild kommt als Folge einzelner Fotos vom Server (ffmpeg macht sie aus der Geräteaufnahme). Der Browser
  // zeigt sie ohne eigenen Videodecoder an; genau daran blieb die Fläche vorher schwarz.
  const filmBild = stand?.film;
  const bilder = filmBild?.bilder || 0;

  // Nach einem Geraetestart zeigt die Vorschau sonst nur den Systemstartbildschirm. Deshalb wird die zuletzt
  // installierte App des Projekts von selbst geoeffnet: kurz nach dem Hochfahren, und bis zu drei Anlaeufe, weil das
  // System beim ersten Versuch oft noch nicht bereit ist.
  useEffect(() => {
    if (!stand?.laeuft) { appVersucht.current = false; return; }
    const paket = stand.zuletzt?.paket;
    if (appVersucht.current || !paket) return;
    appVersucht.current = true;
    let versuche = 0; let lebt = true; let t: any;
    const probier = async () => {
      if (!lebt) return;
      versuche++;
      try { const r: any = await api('/api/android/appstarten', { body: { projekt: projectId } }); if (r?.ok) return; } catch { /* naechster Versuch */ }
      if (versuche < 3 && lebt) t = setTimeout(probier, 8000);
    };
    t = setTimeout(probier, 8000);
    return () => { lebt = false; clearTimeout(t); };
  }, [stand?.laeuft, stand?.zuletzt?.paket, projectId]);

  // Zaehlt mit, wie lange schon kein Bild ankommt: ein schwarzes Rechteck ohne Erklaerung sieht wie ein Fehler aus.
  useEffect(() => {
    if (bilder > 0) { setOhneBildSeit(0); return; }
    const t = setInterval(() => setOhneBildSeit((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [bilder]);

  const tu = async (pfad: string, koerper: any, meldung: string) => {
    setBeschaeftigt(meldung); setFehler('');
    try { const r: any = await api('/api/android/' + pfad, { body: koerper }); if (r.text) notify(r.text); return r; }
    catch (e: any) { setFehler(e.message); return null; }
    finally { setBeschaeftigt(''); }
  };

  const starten = async () => {
    setBeschaeftigt('Emulator startet …');
    try { await api('/api/android/start', { body: {} }); } catch (e: any) { setFehler(e.message); }
    setBeschaeftigt(''); hole();
  };

  const geraetPunkt = (e: React.MouseEvent<HTMLElement>) => {
    const c = e.currentTarget; const r = c.getBoundingClientRect();
    const g = stand?.groesse || { breite: 1080, hoehe: 2400 };
    const x = Math.round(((e.clientX - r.left) / r.width) * g.breite);
    const y = Math.round(((e.clientY - r.top) / r.height) * g.hoehe);
    return { x, y };
  };

  if (!stand) return <div style={css('padding:16px;font-size:13px;color:var(--mu)')}>{fehler || 'Prüfe das Gerät …'}</div>;

  if (!stand.sdk) return <div style={css('padding:16px;font-size:13px;color:var(--mu);line-height:1.5')}>Kein Android-SDK gefunden. Ohne adb und Emulator kann keine Android-Vorschau entstehen.</div>;
  if (!stand.emulator) return <div style={css('padding:16px;font-size:13px;color:var(--mu);line-height:1.5')}>Im SDK fehlt der Emulator (Paket «emulator»). Das SDK liegt in {stand.sdk}.</div>;

  return (
    <div style={css('display:flex;flex-direction:column;flex:1 1 0;min-height:0')}>
      <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
        {!stand.laeuft && <button onClick={starten} style={css(btn + 'background:var(--acc);color:#04201c;border-color:var(--acc);')}>Gerät starten</button>}
        {stand.laeuft && <button onClick={() => tu('stoppen', {}, 'Gerät wird beendet …')} style={css(btn)}>Gerät beenden</button>}
        {stand.laeuft && <button onClick={() => tu('taste', { code: 'zurueck' }, '')} style={css(btn)}>◀ Zurück</button>}
        {stand.laeuft && <button onClick={() => tu('taste', { code: 'home' }, '')} style={css(btn)}>Home</button>}
        {stand.laeuft && <button onClick={() => tu('taste', { code: 'aus' }, '')} style={css(btn)}>Bildschirm</button>}
        {stand.laeuft && <button onClick={() => tu('wischen', { x1: 540, y1: 1800, x2: 540, y2: 600, ms: 250 }, '')} style={css(btn)}>▲ Wischen</button>}
        {stand.laeuft && stand.androidProjekt && (
          stand.jdk ? (
            <button onClick={() => tu('bauen', { projekt: projectId }, 'App wird gebaut …')} disabled={!!stand.bau?.laeuft} style={css(btn + (stand.bau?.laeuft ? 'opacity:.5;' : ''))}>
              {stand.bau?.laeuft ? 'Bau läuft …' : 'App bauen und starten'}
            </button>
          ) : (
            <span style={css('font-size:11.5px;color:#e08a8a;max-width:420px;line-height:1.35')}>Bauen geht nicht: hier fehlt ein Java-Compiler (JDK), installiert ist nur eine Laufzeit. Android Studio bringt eines mit.</span>
          )
        )}
      </div>
      <div style={css('padding:4px 12px;font-size:12px;color:var(--mu)')}>
        {stand.laeuft ? 'Gerät ' + (stand.geraet || (stand.geraete[0] || '')) + ' läuft' + (stand.seit ? ' seit ' + Math.round((Date.now() - stand.seit) / 60000) + ' min' : '') + '.' : (stand.meldung || 'Das Gerät ist aus.')}
        {stand.laeuft ? ' Bild: ' + bilder + ' Bilder.' : ''}
        {stand.laeuft ? ' Tippe oder ziehe direkt ins Bild, um das Gerät zu bedienen.' : ''}
        {stand.laeuft && filmBild && !filmBild.pfad ? (filmBild.holt ? ' Die Bildhilfe (ffmpeg) wird gerade geholt, das dauert ein bis zwei Minuten.' : (filmBild.meldung ? ' ' + filmBild.meldung : '')) : ''}
        {stand.zuletzt ? ' Zuletzt installiert: ' + stand.zuletzt.paket + '.' : ''}
      </div>
      {stand.pruefstandLaeuft && (
        <div style={css('padding:0 12px 6px;font-size:12px;color:#d9a94a;line-height:1.4')}>
          Der Prüfstand misst gerade. Die Vorschau nimmt ihm Rechenzeit weg, die Messung wird dadurch langsamer und ungenauer.
        </div>
      )}
      {stand.bau && stand.bau.schritte.length > 0 && (
        <div style={css('padding:4px 12px 8px;font-size:12px;color:' + (stand.bau.ok ? 'var(--mu)' : '#e08a8a') + ';line-height:1.45')}>
          {stand.bau.schritte.map((s, i) => <div key={i}>· {s}</div>)}
        </div>
      )}
      {(fehler || (stand.laeuft && bilder === 0 && !!filmBild?.fehler)) && (
        <div style={css('padding:0 12px 6px;font-size:12px;color:#e08a8a')}>{fehler || filmBild?.fehler}</div>
      )}
      <div style={css('position:relative;flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px 12px 12px;gap:8px')}>
        {stand.laeuft && bilder === 0 && ohneBildSeit >= 8 && (
          <div style={css('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);max-width:260px;padding:10px 12px;border-radius:10px;background:rgba(20,22,24,.82);color:#d8dadd;font-size:12px;line-height:1.45;text-align:center;pointer-events:none;z-index:2')}>
            Noch kein Bild vom Gerät. Es fährt noch hoch, oder die App zeigt gerade nichts. Mit „Bildschirm" weckst du es, mit „Home" und der App-Schaltfläche holst du die App nach vorn.
          </div>
        )}
        {stand.laeuft ? (
          <div style={css('position:relative;height:100%;max-height:100%;aspect-ratio:' + ((stand.groesse?.breite || 1080) / (stand.groesse?.hoehe || 2400)) + ';border:1px solid var(--bd);border-radius:14px;overflow:hidden;background:#000')}>
            <img key={stand.seit} src={'/api/android/bildstrom?token=' + token()}
              alt="Android-Vorschau"
              onClick={(e) => { const p = geraetPunkt(e); const t = Date.now(); const a = ersterKlick.current;
                if (a && t - a.t < 600 && Math.abs(a.x - p.x) + Math.abs(a.y - p.y) < 25) { ersterKlick.current = null; return; }
                ersterKlick.current = null;
                const r = e.currentTarget.getBoundingClientRect();
                zeigeMarke(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
                tu('tippen', p, ''); }}
              onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); ersterKlick.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, t: Date.now() }; }}
              onPointerUp={(e) => { const a = ersterKlick.current; ersterKlick.current = null; if (!a) return;
                const r = e.currentTarget.getBoundingClientRect();
                const x2 = (e.clientX - r.left) / r.width, y2 = (e.clientY - r.top) / r.height;
                const dx = Math.abs(x2 - a.x) * r.width, dy = Math.abs(y2 - a.y) * r.height;
                if (dx < 15 && dy < 15) return;
                const g = stand.groesse || { breite: 1080, hoehe: 2400 };
                tu('wischen', { x1: Math.round(a.x * g.breite), y1: Math.round(a.y * g.hoehe), x2: Math.round(x2 * g.breite), y2: Math.round(y2 * g.hoehe), ms: 220 }, ''); }}
              style={css('display:block;width:100%;height:100%;object-fit:contain;cursor:pointer;touch-action:none;user-select:none')} />
            {marke && (
              <div key={marke.n} style={css('position:absolute;left:' + marke.x + '%;top:' + marke.y + '%;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;border:2px solid #7fe3c8;background:rgba(127,227,200,.22);pointer-events:none')} />
            )}
          </div>
        ) : (
          <div style={css('flex:1 1 0;min-height:160px;border:1px dashed var(--bd);border-radius:10px;display:flex;align-items:center;justify-content:center;padding:16px;text-align:center;font-size:13px;color:var(--mu);line-height:1.5')}>
            {beschaeftigt || (stand.laeuft ? 'Das Gerät ist bereit, das Bild kommt gleich.' : 'Starte das Gerät, um die App zu sehen und zu bedienen. Der erste Start dauert ein bis zwei Minuten.')}
          </div>
        )}
      </div>
      {stand.laeuft && (
        <form onSubmit={(e) => { e.preventDefault(); if (text) tu('text', { text }, ''); setText(''); }}
          style={css('display:flex;gap:6px;padding:0 12px 10px')}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Text an die App senden"
            style={css('flex:1 1 0;min-width:0;padding:6px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12px')} />
          <button type="submit" style={css(btn)}>Senden</button>
        </form>
      )}
    </div>
  );
}
