// Logbuch im Reiter Git (Fahrplan S11, Planung 9.3): der Verlauf als Spuren, je Zeile Betreff, Vorhabenchip,
// Stand Tag und Herkunft, darunter die Karten der parallelen Zweige. Alles lesend bis auf zwei Aktionen:
// «Von hier abzweigen» legt einen neuen Zweig an, und das Löschen eines Zweigs braucht den abgetippten Namen.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { chip } from './SlicesKarten';
import { btn, mono, small } from './vorhabenDaten';
import { GitZweige, type ZweigKarte } from './GitZweige';
import { ZEILE_H, pfad, spurenLegen, striche, tagArt, tagText, zeitKurz, xVon, yVon, type Spur, type Zeile } from './gitSpuren';

type LogAntwort = { haupt: string; zeilen: Zeile[]; spuren: Spur[] };
type ZweigAntwort = { haupt: string; karten: ZweigKarte[] };
const TAG_FARBE: Record<string, string> = { stand: 'var(--acc)', sicherung: 'var(--warn)', version: 'var(--ok)', sonst: 'var(--mu)' };
const HERKUNFT: Record<string, string> = { lauf: 'Lauf', chat: 'Chat', hand: 'von Hand' };

export function GitLogbuch({ projectId, notify }: { projectId: string; notify: (m: string) => void }) {
  const [log, setLog] = useState<LogAntwort | null>(null);
  const [zweige, setZweige] = useState<ZweigAntwort | null>(null);
  const [limit, setLimit] = useState(120);
  const [busy, setBusy] = useState('');
  const [fehler, setFehler] = useState('');

  const laden = useCallback(() => {
    const base = '/api/projects/' + projectId;
    Promise.all([api(base + '/git/log?limit=' + limit), api(base + '/git/zweige')])
      // Fehlt eine Liste in der Antwort, bleibt das Logbuch stehen statt abzustuerzen
      .then(([l, z]) => {
        setLog({ haupt: l?.haupt || '', zeilen: Array.isArray(l?.zeilen) ? l.zeilen : [], spuren: Array.isArray(l?.spuren) ? l.spuren : [] });
        setZweige({ haupt: z?.haupt || '', karten: Array.isArray(z?.karten) ? z.karten : [] });
        setFehler('');
      })
      .catch((e: any) => setFehler(e.message));
  }, [projectId, limit]);
  useEffect(() => { setLog(null); setZweige(null); laden(); }, [laden]);

  const abzweigen = async (z: Zeile) => {
    setBusy(z.id);
    try {
      const r = await api('/api/projects/' + projectId + '/git/zurueck', { method: 'POST', body: { commit: z.id } });
      notify('Neuer Zweig ' + r.zweig + ' ab ' + r.commit + '. Der Hauptzweig bleibt, wie er ist.');
      laden();
    } catch (e: any) { notify(e.message); } finally { setBusy(''); }
  };

  if (fehler) return <div style={css('font-size:12.5px;color:var(--err);line-height:1.5')}>{fehler}</div>;
  if (!log) return <div style={css(small + 'font-size:12.5px')}>Wird geladen …</div>;

  const { lagen, breite } = spurenLegen(log.zeilen, log.spuren);
  const linien = striche(log.zeilen, lagen);
  const spurVon = new Map<string, string>();
  for (const s of log.spuren) for (const c of s.commits) if (!spurVon.has(c)) spurVon.set(c, s.anzeige);

  return (
    <div style={css('display:flex;flex-direction:column;gap:12px;font-size:12.5px')}>
      <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px')}>
        <span style={css('font-size:13px')}>Hauptzweig <span style={css(mono)}>{log.haupt}</span>, {log.zeilen.length} Einträge{log.spuren.length ? ', ' + log.spuren.length + ' Nebenspuren' : ''}</span>
        <button onClick={laden} style={css(btn + 'margin-left:auto')}>Neu laden</button>
        {log.zeilen.length >= limit && <button onClick={() => setLimit(Math.min(1000, limit + 120))} style={css(btn)}>Ältere zeigen</button>}
      </div>

      {zweige && <GitZweige projectId={projectId} karten={zweige.karten} haupt={zweige.haupt} notify={notify} onDone={laden} />}

      <div>
        <div style={css(small + 'font-size:11.5px;margin-bottom:4px')}>Die durchgehende Linie ist der Hauptzweig; Seitenlinien zeigen, wo ein Nebenzweig abgeht.</div>
        <div style={css('position:relative;border-top:1px solid var(--bd)')}>
          <svg width={breite} height={log.zeilen.length * ZEILE_H} aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
            {linien.map((s, i) => <path key={'l' + i} d={pfad(s)} fill="none" stroke={s.haupt ? 'var(--acc)' : 'var(--mu)'} strokeWidth={s.haupt ? 2 : 1.4} strokeLinecap="round" />)}
            {log.zeilen.map((z) => { const l = lagen.get(z.id); if (!l) return null; return <circle key={'p' + z.id} cx={xVon(l.spur)} cy={yVon(l.zeile)} r={l.spur === 0 ? 3.6 : 2.8} fill={l.spur === 0 ? 'var(--acc)' : 'var(--mu)'} />; })}
          </svg>
          {log.zeilen.map((z) => {
            const l = lagen.get(z.id);
            const seite = l && l.spur > 0 ? spurVon.get(z.id) || '' : '';
            return (
              <div key={z.id} style={css('display:flex;align-items:center;gap:6px;height:' + ZEILE_H + 'px;padding-left:' + (breite + 6) + 'px;border-bottom:1px solid var(--bd);box-sizing:border-box;overflow:hidden')}>
                <span title={z.at} style={css(mono + 'flex:0 0 auto;font-size:11px;color:var(--mu)')}>{zeitKurz(z.at)}</span>
                <span style={css(mono + 'flex:0 0 auto;font-size:10.5px;color:var(--mu)')}>{z.kurz}</span>
                {z.nr && <span style={css(chip('var(--acc)') + 'flex:0 0 auto')}>Nr. {z.nr}</span>}
                {z.tags.map((t) => <span key={t} title={tagArt(t) === 'sicherung' ? 'Sicherung vor dem Umbau. Dieser Stand wird nie gelöscht.' : ''} style={css(chip(TAG_FARBE[tagArt(t)]) + 'flex:0 0 auto')}>{tagText(t)}</span>)}
                <span title={z.titel} style={css('flex:1 1 60px;min-width:40px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (z.uebernahme ? '' : 'color:var(--mu)'))}>{z.titel}</span>
                {seite && <span style={css(small + 'flex:0 0 auto;font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:110px')}>{seite}</span>}
                <span style={css(small + 'flex:0 0 auto;font-size:10.5px')}>{HERKUNFT[z.herkunft || 'hand'] || z.herkunft}</span>
                <button disabled={!!busy} onClick={() => abzweigen(z)} title="Legt einen neuen Zweig ab diesem Commit an. Der Hauptzweig wird nicht zurückgespult." style={css('flex:0 0 auto;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:11px;padding:0 4px')}>abzweigen</button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
