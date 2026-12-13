// Inhalt des Lesers im Seitenbereich: Markdown einer Projektdatei oder Vorhabenkarte zu «Nr. N».
// Die Fläche selbst (Breite, Seite, Kopfzeile mit Schließen) gehört zum Layout; hier steht nur der Inhalt.
import { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Markdown } from './Markdown';
import { Vorhabenkarte } from './Vorhabenkarte';
import { type Item } from './vorhabenDaten';

const mono = "font-family:'JetBrains Mono',monospace;";
const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';

type Doc = { pfad: string; text: string };
type Karte = { base: string; item: Item };

export function DocLeser({ art, ziel, projekt }: { art: string; ziel: string; projekt: string | null }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [karte, setKarte] = useState<Karte | null>(null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);

  useEffect(() => {
    let weg = false;
    setDoc(null); setKarte(null); setFehler('');
    if (!projekt) { setFehler('Dieser Verweis gehört zu keinem Projekt. Öffne den Chat in einem Projekt, dann führt der Verweis weiter.'); return; }
    setLaedt(true);
    if (art === 'doc') {
      api('/api/projects/' + projekt + '/doc?pfad=' + encodeURIComponent(ziel))
        .then((r: any) => { if (!weg) setDoc({ pfad: String(r.pfad || ziel), text: String(r.text ?? '') }); })
        .catch((e: any) => { if (!weg) setFehler(e.message); })
        .finally(() => { if (!weg) setLaedt(false); });
      return;
    }
    const nr = ziel.replace(/^Nr\.\s*/i, '');
    api('/api/projects/' + projekt + '/plan')
      .then((v: any) => {
        const items: Item[] = Array.isArray(v.items) ? v.items : [];
        const it = items.find((i) => i.id.slice(2) === nr || i.id === ziel);
        if (!it) throw new Error('Nr. ' + nr + ' gibt es in diesem Projekt nicht');
        if (!weg) setKarte({ base: '/api/projects/' + projekt + '/plan', item: it });
      })
      .catch((e: any) => { if (!weg) setFehler(e.message); })
      .finally(() => { if (!weg) setLaedt(false); });
    return () => { weg = true; };
  }, [art, ziel, projekt]);

  if (laedt) return <div style={css(klein)}>Wird geladen …</div>;
  if (fehler) return <div style={css(klein + 'color:var(--warn)')}>{fehler}</div>;
  if (doc) {
    return (
      <>
        <div style={css('font-size:11px;color:var(--mu);margin-bottom:10px;overflow-wrap:anywhere;' + mono)}>{doc.pfad}</div>
        {doc.text.trim() ? (
          <div style={css('font-size:13.5px;line-height:1.65;overflow-wrap:anywhere')}><Markdown text={doc.text} /></div>
        ) : (
          <div style={css(klein)}>Diese Datei ist leer.</div>
        )}
        <div style={css(klein + 'font-size:11px;margin-top:16px')}>Nur lesen. Geändert wird die Datei im Chat oder mit dem Editor im Reiter Dateien.</div>
      </>
    );
  }
  if (karte) {
    const modus = karte.item.status === 'umgesetzt' || karte.item.status === 'fertig' ? 'pruefung' : 'spezifikation';
    return <Vorhabenkarte base={karte.base} item={karte.item} modus={modus} gespraech={false} />;
  }
  return null;
}
