// Die Bibliothek als Schubfach über der Leinwand: alle Vorschauen aus allen Chats, durchsuchbar,
// mit Stern für Häufiges und einem Klick zum Ansehen. Sie sammelt sich von selbst, sobald eine Vorschau
// im Chat erscheint; hier wird nichts doppelt angelegt.
import React, { useEffect, useState } from 'react';
import { css } from './css';
import type { Artefakt } from './artefaktModell';
import * as bib from './artefaktBibliothek';

export type BibliothekProps = {
  offen: boolean;
  chatId: string | null;
  onSchliessen: () => void;
  onOeffnen: (a: Artefakt, g: bib.Gruppe) => void;
  notify: (m: string) => void;
  // Zählt hoch, wenn im Chat eine neue Vorschau entstanden ist, damit die Liste nachzieht.
  zaehler: number;
};



export function ArtefaktBibliothek(p: BibliothekProps) {
  const [frage, setFrage] = useState('');
  const [gruppen, setGruppen] = useState<bib.Gruppe[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    if (!p.offen) return;
    let weg = false;
    setLaeuft(true);
    const t = setTimeout(() => {
      bib.liste(frage).then((z) => { if (!weg) { setGruppen(bib.gruppiere(z)); setFehler(''); } })
        .catch((e) => { if (!weg) { setFehler(e.message); setGruppen([]); } })
        .finally(() => { if (!weg) setLaeuft(false); });
    }, frage ? 220 : 0);
    return () => { weg = true; clearTimeout(t); };
  }, [p.offen, frage, p.zaehler]);

  // Escape schließt das Schubfach, wie man es von Überlagerungen kennt.
  useEffect(() => {
    if (!p.offen) return;
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onSchliessen(); };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [p.offen, p.onSchliessen]);

  if (!p.offen) return null;

  const oeffnen = async (g: bib.Gruppe) => {
    try {
      const a = await bib.laden(g.chat_id, g.key);
      if (!a) { p.notify('Diese Vorschau hat keinen Quelltext mehr'); return; }
      p.onOeffnen(a, g);
    } catch (e: any) { p.notify(e.message); }
  };
  const merken = async (g: bib.Gruppe, an: boolean) => {
    try {
      await Promise.all(g.zeilen.map((z) => bib.stern(z.id, an)));
      setGruppen((alt) => (alt || []).map((x) => (x.chat_id === g.chat_id && x.key === g.key ? { ...x, stern: an ? 1 : 0 } : x)));
    } catch (e: any) { p.notify(e.message); }
  };
  const wegwerfen = async (g: bib.Gruppe) => {
    const n = g.zeilen.length;
    if (!confirm('«' + g.titel + '» mit ' + n + (n === 1 ? ' Fassung' : ' Fassungen') + ' aus der Bibliothek entfernen? Im Chat bleibt der Quelltext stehen.')) return;
    try {
      await Promise.all(g.zeilen.map((z) => bib.entfernen(z.id)));
      setGruppen((alt) => (alt || []).filter((x) => !(x.chat_id === g.chat_id && x.key === g.key)));
      p.notify('Aus der Bibliothek entfernt');
    } catch (e: any) { p.notify(e.message); }
  };

  return (
    <>
      <div onClick={p.onSchliessen} aria-hidden="true" style={css('position:absolute;inset:0;background:rgba(0,0,0,.28);z-index:20')} />
      <div role="dialog" aria-label="Artefakt-Bibliothek" style={css('position:absolute;left:0;top:0;bottom:0;width:min(380px,94%);z-index:21;display:flex;flex-direction:column;background:var(--pan);border-right:1px solid var(--bd);box-shadow:0 10px 30px rgba(0,0,0,.25)')}>
        <div style={css('display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--bd)')}>
          <div style={css('flex:1 1 0;min-width:0')}>
            <div style={css('font-size:13px;font-weight:600')}>Bibliothek</div>
            <div style={css('font-size:11px;color:var(--mu)')}>Alle Vorschauen aus allen Chats</div>
          </div>
          <button onClick={p.onSchliessen} aria-label="Bibliothek schließen" title="Schließen" style={css('width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>
        </div>

        <div style={css('padding:8px 10px;border-bottom:1px solid var(--bd)')}>
          <input value={frage} onChange={(e) => setFrage(e.target.value)} placeholder="Titel oder Chat durchsuchen" aria-label="In der Bibliothek suchen"
            style={css('width:100%;box-sizing:border-box;height:30px;padding:0 9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px')} />
        </div>

        <div style={css('flex:1 1 0;overflow:auto;padding:6px')}>
          {fehler && <div style={css('margin:6px;padding:8px;border:1px solid var(--err);border-radius:8px;font-size:12px;color:var(--err)')}>{fehler}</div>}
          {!gruppen && <div style={css('padding:10px;font-size:12.5px;color:var(--mu)')}>Wird geladen …</div>}
          {gruppen && gruppen.length === 0 && (
            <div style={css('padding:10px;font-size:12.5px;color:var(--mu);line-height:1.5')}>
              {frage ? 'Dazu ist nichts gespeichert.' : 'Noch keine Vorschau gesammelt. Sobald im Chat eine Oberfläche als Artefakt entsteht, erscheint sie hier – auch aus anderen Chats.'}
            </div>
          )}
          {(gruppen || []).map((g) => (
            <div key={g.chat_id + '|' + g.key} style={css('margin:4px 2px;border:1px solid var(--bd);border-radius:10px;background:var(--bg)')}>
              <div style={css('display:flex;align-items:flex-start;gap:6px;padding:8px 9px')}>
                <button onClick={() => oeffnen(g)} title="Diese Vorschau auf der Leinwand ansehen" style={css('flex:1 1 0;min-width:0;text-align:left;border:0;background:transparent;color:var(--tx);cursor:pointer;padding:0')}>
                  <div style={css('font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>{g.stern ? '★ ' : ''}{g.titel}</div>
                  <div style={css('font-size:11px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap')}>
                    {g.chat_titel} · {g.art === 'board' ? 'Whiteboard' : g.art === 'react' ? 'React' : 'HTML'} · {g.zeilen.length} {g.zeilen.length === 1 ? 'Fassung' : 'Fassungen'}
                  </div>
                  <div style={css('font-size:10.5px;color:var(--mu);margin-top:2px')}>{bib.wann(g.ts)}{p.chatId === g.chat_id ? ' · dieser Chat' : ''}</div>
                </button>
                <div style={css('display:flex;flex-direction:column;gap:4px')}>
                  <button onClick={() => merken(g, !g.stern)} title={g.stern ? 'Stern entfernen' : 'Merken: steht dann oben in der Liste'}
                    style={css('height:26px;width:26px;padding:0;border:1px solid ' + (g.stern ? '#d8a300' : 'var(--bd)') + ';border-radius:8px;background:transparent;color:' + (g.stern ? '#d8a300' : 'var(--tx)') + ';cursor:pointer;font-size:11.5px')}>★</button>
                  <button onClick={() => wegwerfen(g)} title="Aus der Bibliothek entfernen" style={css('height:26px;width:26px;padding:0;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:11.5px')}>×</button>
                </div>
              </div>
              <div style={css('display:flex;flex-wrap:wrap;gap:4px;padding:0 9px 8px')}>
                {g.zeilen.map((z) => (
                  <span key={z.id} style={css('font-size:10.5px;padding:1px 6px;border:1px solid var(--bd);border-radius:999px;color:var(--mu);font-family:\'JetBrains Mono\',monospace')}>v{z.faellung}</span>
                ))}
              </div>
            </div>
          ))}
          {laeuft && <div style={css('padding:4px 10px;font-size:11px;color:var(--mu)')}>Sucht …</div>}
        </div>

        <div style={css('padding:8px 10px;border-top:1px solid var(--bd);font-size:11px;color:var(--mu);line-height:1.45')}>
          Jede Vorschau aus jedem Chat sammelt sich hier von selbst. Öffnen zeigt sie auf der Leinwand, ohne den Chat zu wechseln.
        </div>
      </div>
    </>
  );
}
