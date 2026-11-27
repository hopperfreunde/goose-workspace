// Leser und Karte für Verweise (Schritt S6): öffnet rechts ein Panel, ohne die Ansicht zu verlassen.
// Zwei Fälle: ein Pfad auf eine .md Datei des Projekts zeigt den Markdown Text,
// «Nr. N» zeigt dieselbe Vorhabenkarte wie die Vorhabenliste. Angesteuert über 'webui-verweis'.
import { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';
import { Vorhabenkarte } from './Vorhabenkarte';
import { type Item } from './vorhabenDaten';
import { aktuellesProjekt } from './verweise';

const mono = "font-family:'JetBrains Mono',monospace;";
const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';

type Doc = { pfad: string; text: string } | null;
type Karte = { base: string; item: Item } | null;

export function DocFenster() {
  const [doc, setDoc] = useState<Doc>(null);
  const [karte, setKarte] = useState<Karte>(null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);

  const zu = () => { setDoc(null); setKarte(null); setFehler(''); setLaedt(false); };

  useEffect(() => {
    const hoeren = (ev: Event) => {
      const d: any = (ev as CustomEvent).detail || {};
      const pid = String(d.projekt || aktuellesProjekt() || '');
      const wert = String(d.wert || '').trim();
      setDoc(null); setKarte(null); setFehler('');
      if (!pid) { setFehler('Dieser Verweis gehört zu keinem Projekt. Öffne den Chat in einem Projekt, dann führt der Verweis weiter.'); return; }
      setLaedt(true);
      if (d.art === 'doc') {
        api('/api/projects/' + pid + '/doc?pfad=' + encodeURIComponent(wert))
          .then((r: any) => setDoc({ pfad: String(r.pfad || wert), text: String(r.text ?? '') }))
          .catch((e: any) => setFehler(e.message)).finally(() => setLaedt(false));
        return;
      }
      const nr = wert.replace(/^Nr\.\s*/i, '');
      api('/api/projects/' + pid + '/plan')
        .then((v: any) => {
          const items: Item[] = Array.isArray(v.items) ? v.items : [];
          const it = items.find((i) => i.id.slice(2) === nr || i.id === wert);
          if (!it) throw new Error('Nr. ' + nr + ' gibt es in diesem Projekt nicht');
          setKarte({ base: '/api/projects/' + pid + '/plan', item: it });
        })
        .catch((e: any) => setFehler(e.message)).finally(() => setLaedt(false));
    };
    window.addEventListener('webui-verweis', hoeren);
    return () => window.removeEventListener('webui-verweis', hoeren);
  }, []);

  const offen = !!(doc || karte || fehler);
  useEffect(() => {
    if (!offen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') zu(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [offen]);

  if (!offen) return null;
  const modus = karte && (karte.item.status === 'umgesetzt' || karte.item.status === 'fertig') ? 'pruefung' : 'spezifikation';

  return (
    <aside aria-label="Leser für Verweise" className="sbscroll"
      style={css('position:fixed;top:0;right:0;bottom:0;width:min(560px,94vw);z-index:60;display:flex;flex-direction:column;gap:10px;background:var(--pan);border-left:1px solid var(--bd);box-shadow:-18px 0 40px rgba(0,0,0,.35);padding:14px;box-sizing:border-box;overflow-y:auto')}>
      <div style={css('display:flex;align-items:center;gap:8px')}>
        <div style={css('flex:1 1 0;min-width:0;font-size:11px;color:var(--mu);overflow-wrap:anywhere;' + mono)}>{doc ? doc.pfad : karte ? 'Nr. ' + karte.item.id.slice(2) : 'Verweis'}</div>
        <button onClick={zu} aria-label="Schließen" title="Schließen (Esc)" style={css('flex:0 0 auto;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:18px;line-height:1;padding:2px 6px')}>×</button>
      </div>
      {laedt && <div style={css(klein)}>Wird geladen …</div>}
      {fehler && <div style={css(klein + 'color:var(--warn)')}>{fehler}</div>}
      {doc && (doc.text.trim() ? <div style={css('font-size:13px;line-height:1.6;overflow-wrap:anywhere')}><Markdown text={doc.text} /></div> : <div style={css(klein)}>Diese Datei ist leer.</div>)}
      {karte && <Vorhabenkarte base={karte.base} item={karte.item} modus={modus} gespraech={false} />}
      {doc && <div style={css(klein + 'font-size:11px')}>Nur lesen. Geändert wird die Datei im Chat oder mit dem Editor im Reiter Dateien.</div>}
    </aside>
  );
}
