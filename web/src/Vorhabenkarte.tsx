// Eine Vorhabenkarte: dieselben Abschnitte überall (Vorhabenliste, Reiter Slices, später Prüfkarte).
// Modi: «einschaetzung» (offene Vorhaben), «spezifikation» (Slice, Beschreibung steht offen),
// «pruefung» (umgesetzt oder fertig, Urteil und Ergebnis zählen mehr als die Schätzung).
// Was von außen dazukommt (Slice-Teile, Laufleiste, Knöpfe), steckt in kopfExtra und fuss.
import { useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { css } from './css';
import { FassungWahl } from './Fassung';
import { Markdown } from './Markdown';
import { MACH, STATUS, SCHWERE, ArtIcon, Dot, btn, btnOn, dur1, effort, field, ghost, gcol, kt, kurzAusDoc, mono, nrOf, price, small, usd, type Estimate, type Group, type Item } from './vorhabenDaten';

export type KarteModus = 'einschaetzung' | 'spezifikation' | 'pruefung';

type Props = {
  base: string; item: Item; modus?: KarteModus;
  group?: Group | null;
  doppelt?: { id: string; nr: string; titel: string; wert: number }[];
  onOpen?: (id: string) => void;
  // Titel bearbeiten: fehlt der Rückruf, ist der Titel nur zu lesen (Seitenleiste, Prüfkarte)
  onTitel?: (t: string) => void;
  // Beschreibung bearbeiten: fehlt der Rückruf, ist sie gesperrt oder nur zu lesen
  onDocSave?: (text: string) => Promise<boolean>;
  // Gespräch: «anzeigen» zeigt den Verlauf, mit onGespraech bekommt er ein Eingabefeld
  gespraech?: boolean;
  onGespraech?: (text: string) => Promise<void>;
  kopfExtra?: ReactNode;
  fuss?: ReactNode;
};

export function Vorhabenkarte({ base, item, modus = 'einschaetzung', group, doppelt, onOpen, onTitel, onDocSave, gespraech = true, onGespraech, kopfExtra, fuss }: Props) {
  const [doc, setDoc] = useState<string | null>(null); const [orig, setOrig] = useState('');
  const [offen, setOffen] = useState(modus === 'spezifikation'); const [edit, setEdit] = useState(false);
  const [titel, setTitel] = useState(item.titel); const [text, setText] = useState(''); const [busy, setBusy] = useState(false);
  // Nach dem Übernehmen einer Fassung muss die Beschreibung neu geladen werden.
  const [tick, setTick] = useState(0);
  const e: Estimate | null = item.schaetzung?.machbarkeit ? item.schaetzung : null;
  const talk = item.schaetzung?.diskussion || [];
  const locked = item.status === 'fertig' || item.status === 'umgesetzt';
  const kurz = kurzAusDoc(doc);
  const gc = item.eltern ? gcol(item.eltern) : null;

  useEffect(() => { let weg = false; setDoc(null); api(base + '/items/' + item.id + '/doc').then((r: any) => { if (weg) return; setDoc(String(r.text ?? '')); setOrig(String(r.text ?? '')); }).catch(() => { if (!weg) setDoc(''); }); return () => { weg = true; }; }, [base, item.id, item.status, e?.at, tick, item.vorschlag?.at]);
  useEffect(() => { setTitel(item.titel); }, [item.titel]);

  const speichern = async () => {
    if (!onDocSave || doc === null || busy) return; setBusy(true);
    try { if (await onDocSave(doc)) { setOrig(doc); setEdit(false); } } finally { setBusy(false); }
  };
  const senden = async () => {
    const t = text.trim(); if (!t || !onGespraech || busy) return; setBusy(true);
    try { await onGespraech(t); setText(''); } finally { setBusy(false); }
  };

  return (
    <div style={css('display:flex;flex-direction:column;gap:10px;min-width:0')}>
      <div style={css('display:flex;flex-direction:column;gap:3px')}>
        <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:2px 6px;white-space:nowrap;' + small)}>
          <span style={css(mono + 'font-weight:600;color:var(--tx)')}>Nr. {nrOf(item.id)}</span>
          <ArtIcon art={item.art} /><span>{item.art === 'fehler' ? 'Fehler' : 'Feature'}</span><span>·</span><span>{STATUS[item.status]}</span>
          {item.direkt && <><span>·</span><span title="Direkt aus dem Chat: nicht eingeschätzt und nicht über den Vorhabenweg gelaufen. Ein Chat hat es selbst gemacht und hier gemeldet." style={css('font-weight:700;color:#fff;background:var(--acc);border-radius:999px;padding:1px 8px')}>direkt aus dem Chat{item.commit ? ' · ' + item.commit.slice(0, 7) : ''}</span></>}
          {item.art === 'fehler' && item.schwere && <><span>·</span><span>{SCHWERE[item.schwere]}</span></>}
        </div>
        {onTitel ? (
          <input aria-label="Titel" value={titel} maxLength={200} onChange={(x) => setTitel(x.target.value)}
            onBlur={() => titel.trim() && titel !== item.titel && onTitel(titel)}
            onKeyDown={(x) => x.key === 'Enter' && (x.target as HTMLInputElement).blur()}
            style={css('box-sizing:border-box;width:100%;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--tx);font-size:15px;font-weight:600;padding:2px 4px;margin-left:-4px;')} />
        ) : <div style={css('font-size:15px;font-weight:600;overflow-wrap:anywhere')}>{item.titel}</div>}
        {group && item.teil != null && <div style={css('font-size:11.5px;color:' + gc)}>Teil {item.teil} von {group.total} · {group.titel}</div>}
        {kurz && <div style={css('font-size:12px;color:var(--mu);line-height:1.45')}>{kurz}</div>}
        {(item.paket || (item.tags && item.tags.length > 0)) && (
          <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:11px;color:var(--mu)')}>
            <span>Teilrezept:</span>
            {item.paket && <span style={css('border:1px solid var(--bd);border-radius:999px;padding:0 7px;' + mono)}>{item.paket}</span>}
            {(item.tags || []).map((t) => <span key={t} style={css('border:1px solid var(--bd);border-radius:999px;padding:0 7px')}>{t}</span>)}
          </div>
        )}
        {doppelt && doppelt.length > 0 && (
          <div style={css('display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;font-size:11.5px;color:var(--warn)')}>
            <span style={css('font-weight:600')}>Ähnlich zu</span>
            {doppelt.map((x) => <button key={x.id} onClick={() => onOpen && onOpen(x.id)} title={'Nr. ' + x.nr + ': ' + x.titel + ' (' + Math.round(x.wert * 100) + ' % Wortgleichheit)'} style={css(ghost + 'padding:0 4px;color:var(--warn)')}>Nr. {x.nr} · {x.titel}</button>)}
          </div>
        )}
      </div>

      {kopfExtra}

      {e && modus !== 'spezifikation' && (
        <div style={css('border:1px solid var(--bd);border-radius:10px;padding:9px 10px;display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:1.5')}>
          <div style={css('display:flex;align-items:center;gap:6px')}><Dot m={e.machbarkeit} size={8} /><span style={css('font-weight:600;color:' + MACH[e.machbarkeit].c)}>{MACH[e.machbarkeit].t}</span></div>
          {e.kosten && <div style={css(small)}>{effort(e.kosten)} · {price(e.kosten)} · Risiko {Math.round(e.problemrisiko * 100)} %{e.kosten.kalibriert ? ' · Spanne ' + (e.kosten.kalibriert.qLo != null && e.kosten.kalibriert.qHi != null ? '€ ' + e.kosten.kalibriert.qLo.toFixed(2).replace('.', ',') + ' bis € ' + e.kosten.kalibriert.qHi.toFixed(2).replace('.', ',') + ' geweitet aus ' : 'aus ') + e.kosten.kalibriert.n + (e.kosten.kalibriert.n === 1 ? ' Messung' : ' Messungen') : ''}{e.kosten.weitung ? ' · enge Spanne auf das ' + e.kosten.weitung.toFixed(1).replace('.', ',') + 'fache gestreckt' : ''}</div>}
          {item.schaetzung?.ist && <div style={css(small + 'color:var(--tx)')} title={item.schaetzung.istUnscharf ? 'Unscharf: während des Laufs liefen andere Chats, oder LiteLLM hatte keine Einträge. Fließt nicht in die Kalibrierung ein.' : 'Gemessen über LiteLLM, einschließlich Subagenten'}>Gemessen: {kt(item.schaetzung.ist.tok)} Tokens{item.schaetzung.ist.usd > 0 ? ' · ' + usd(item.schaetzung.ist.usd) : ''} · {dur1(item.schaetzung.ist.netSec)} reine Laufzeit{item.schaetzung.ist.waitSec > 0 ? ' (' + dur1(item.schaetzung.ist.waitSec) + ' Warten auf dich)' : ''}{item.schaetzung.istUnscharf ? ' · unscharf' : ''}</div>}
          {e.rueckmeldung && <div>{e.rueckmeldung}</div>}
          {item.art !== 'fehler' && e.loesungsweg && <div><b>Lösungsweg:</b> {e.loesungsweg}</div>}
          {item.art === 'fehler' && (e.problem || e.loesung) && <div>{e.problem && <div><b>Problem:</b> {e.problem}</div>}{e.loesung && <div><b>Lösung:</b> {e.loesung}</div>}</div>}
          {modus === 'einschaetzung' && e.machbarkeit !== 'machbar' && (item.status === 'offen' || item.status === 'bearbeitung') && <div style={css('color:var(--warn);font-size:11.5px')}>Der Einschätzer sieht Vorbehalte. Schreib unten dein Argument oder einen anderen Ansatz, dann prüft er neu.</div>}
        </div>
      )}

      <div style={css('display:flex;flex-direction:column;gap:6px')}>
        <button onClick={() => setOffen(!offen)} aria-expanded={offen} style={css(ghost + 'align-self:flex-start;padding-left:0;font-size:10.5px;letter-spacing:.04em')}>BESCHREIBUNG {offen ? '▾' : '▸'}</button>
        <FassungWahl base={base} id={item.id} gesperrt={locked} onNeu={() => setTick((x) => x + 1)} />
        {offen && !edit && (
          <>
            <div style={css('font-size:12px;line-height:1.55;overflow-wrap:anywhere;border-left:2px solid var(--bd);padding-left:9px')}>
              {doc === null ? 'Lade …' : doc ? <Markdown text={doc} /> : <span style={css(small)}>(leer)</span>}
            </div>
            {onDocSave && !locked && doc !== null && <button onClick={() => setEdit(true)} style={css(btn + 'align-self:flex-start')}>Bearbeiten</button>}
          </>
        )}
        {offen && edit && (
          <>
            <textarea value={doc ?? ''} onChange={(x) => setDoc(x.target.value)} rows={12} spellCheck={false} style={css(field + mono + 'line-height:1.5;resize:vertical;font-size:12px;')} />
            <div style={css('display:flex;gap:6px')}>
              <button disabled={doc === orig || busy} onClick={speichern} style={css((doc !== orig ? btnOn : btn) + (doc === orig ? 'opacity:.5;cursor:default;' : ''))}>Speichern</button>
              <button onClick={() => { setDoc(orig); setEdit(false); }} style={css(btn)}>Abbrechen</button>
            </div>
          </>
        )}
      </div>

      {gespraech && (talk.length > 0 || onGespraech) && (
        <div style={css('display:flex;flex-direction:column;gap:6px')}>
          <div style={css(small + 'font-size:10.5px;letter-spacing:.04em')}>GESPRÄCH</div>
          {talk.length === 0 && <div style={css(small)}>Noch kein Gespräch. Was du schreibst, landet in der Beschreibung, wenn du es als Änderung übernimmst.</div>}
          {talk.map((t, k) => {
            const chg = t.wer === 'du' && t.text.startsWith('Änderung nachgetragen: ');
            const du = t.wer === 'du';
            if (du && (t.text.startsWith('Verworfen') || t.text === 'Wiederhergestellt')) return <div key={k} style={css('align-self:center;text-align:center;font-size:11px;color:var(--mu);padding:2px 8px;border-radius:999px;border:1px solid var(--bd);max-width:92%')}>{t.text} · {new Date(t.at).toLocaleDateString('de-DE')}</div>;
            return (
              <div key={k} style={css('max-width:92%;align-self:' + (du ? 'flex-end' : 'flex-start') + ';padding:6px 9px;border-radius:10px;font-size:12px;line-height:1.5;'
                + (du ? 'background:color-mix(in srgb,var(--acc) 14%,var(--pan));' : 'background:var(--bg);') + (chg ? 'border:1px dashed var(--acc);' : ''))}>
                {chg && <div style={css(small + 'font-size:10.5px')}>Änderung</div>}
                <span style={css('white-space:pre-wrap;overflow-wrap:anywhere')}>{chg ? t.text.slice('Änderung nachgetragen: '.length) : t.text}</span>
              </div>
            );
          })}
          {onGespraech && (
            <>
              <textarea value={text} onChange={(x) => setText(x.target.value)} rows={2} maxLength={6000} aria-label="Nachricht zum Vorhaben"
                placeholder="Zum Beispiel: der zweite Schritt soll auch ohne Anmeldung gehen" style={css(field)} />
              <div style={css('display:flex;align-items:center;gap:8px')}>
                <button onClick={senden} disabled={busy || !text.trim()} style={css(btn + 'border-color:var(--acc);color:var(--acc)' + (text.trim() ? '' : ';opacity:.45;cursor:default'))}>{busy ? 'Sendet …' : 'Senden'}</button>
                <span style={css(small)}>Der Agent liest nur die Beschreibung, nie diesen Chat.</span>
              </div>
            </>
          )}
        </div>
      )}

      {fuss}
    </div>
  );
}
