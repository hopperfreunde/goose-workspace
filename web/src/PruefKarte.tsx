// Prüfkarte (Fahrplan S10, Prüfbericht B4/B7): das Urteil des Prüfers mit einem Belegabzeichen je Abnahmekriterium,
// der eigene Haken «selbst geprüft» und der Parkplatz für alles, was beim Testen auffällt und nicht hierher gehört.
// Die Karte liest nur. Geändert wird über die vorhandenen Routen: /abnahme (Haken), /vormerken, /parkplatz, Status.
// Grün ist ein Kriterium nur mit Maschine, Browser oder eigenem Haken; «nur im Diff» bleibt gelb, unbelegt grau.
import { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { chip } from './SlicesKarten';
import { Parkplatz } from './SlicesParkplatz';
import { lesen } from '../../server/kriterien.ts';
import { wirksam } from '../../server/pruefkarte.ts';
import { btn, ghost, mono, nrOf, small, type Item } from './vorhabenDaten';

type Beleg = 'maschine' | 'diff' | 'browser' | 'keiner';
type Kriterium = { k: string; text: string; erfuellt: boolean | null; beleg: Beleg; grund?: string; fundstelle?: string };
type Karte = { urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'; at: string; mitPruefer: boolean; abgeschnitten?: boolean; kriterien: Kriterium[] };

const BELEG_NAME: Record<Beleg, string> = { maschine: 'Maschine', diff: 'nur im Diff', browser: 'Browser', keiner: 'nicht belegt' };
const BELEG_FARBE: Record<Beleg, string> = { maschine: 'var(--ok)', diff: 'var(--warn)', browser: 'var(--ok)', keiner: 'var(--mu)' };
const BELEG_TITEL: Record<Beleg, string> = {
  maschine: 'Durch Typprüfung, Build oder einen Test belegt',
  browser: 'Im Browser gesehen und dort bestätigt',
  diff: 'Nur im Diff gelesen: wahrscheinlich richtig, aber nicht ausgeführt',
  keiner: 'Nicht belegt. Das musst du selbst prüfen.',
};

// Zählung wie in server/pruefkarte.ts: grün nur bei Maschine, Browser oder eigenem Haken
function zaehlen(ks: Kriterium[], haken: Set<string>) {
  const o = { gruen: 0, gelb: 0, grau: 0, rot: 0 };
  for (const k of ks) {
    if (haken.has(k.k) || (k.erfuellt !== false && (k.beleg === 'maschine' || k.beleg === 'browser'))) o.gruen++;
    else if (k.erfuellt === false) o.rot++;
    else if (k.beleg === 'diff') o.gelb++;
    else o.grau++;
  }
  return o;
}

export function PruefKarte({ base, item, notify, onDone, onRevision, offenStart = false, onEinspielen, einspielGrund = '', onMenu }: {
  base: string; item: Item; notify: (m: string) => void; onDone: () => void; onRevision?: (vorschlag?: string) => void; offenStart?: boolean; onEinspielen?: () => void; einspielGrund?: string;
  // Rechtsklick und der Knopf «…» öffnen dasselbe Menü wie in der Vorhabenliste: Revision, verwerfen, endgültig löschen.
  onMenu?: (el: Element) => void;
}) {
  const karte = (item as any).pruefung as Karte | null | undefined;
  const haken = new Set<string>(((item as any).abnahme || []).map((x: any) => String(x.k)));
  const [offen, setOffen] = useState(offenStart);
  // Zweistufig wie der große Einspielknopf: ein Klick fragt nach, der zweite spielt ein.
  const [sureEin, setSureEin] = useState(false);
  const [doc, setDoc] = useState<string | null>(null);
  const [busy, setBusy] = useState('');

  // Ohne Prüfkarte (Quick Fix oder alter Lauf) kommen die Kriterien aus der Beschreibung, alle ohne Beleg
  useEffect(() => {
    if (!offen || karte || doc !== null) return;
    let weg = false;
    api(base + '/items/' + item.id + '/doc').then((r: any) => { if (!weg) setDoc(String(r?.text ?? '')); }).catch(() => { if (!weg) setDoc(''); });
    return () => { weg = true; };
  }, [offen, karte, doc, base, item.id]);

  const ks: Kriterium[] = karte?.kriterien?.length
    ? karte.kriterien
    : (doc ? lesen(doc).map((x) => ({ k: x.id, text: x.text, erfuellt: null as boolean | null, beleg: 'keiner' as Beleg })) : []);
  const z = zaehlen(ks, haken);

  const lauf = async (name: string, f: () => Promise<any>) => { if (busy) return; setBusy(name); try { await f(); } catch (e: any) { notify(e.message); } finally { setBusy(''); } };
  const hakenSetzen = (k: Kriterium, an: boolean) => lauf('h' + k.k, async () => {
    await api(base + '/items/' + item.id + '/abnahme', { method: 'POST', body: { text: k.text, an, k: k.k } });
    notify(an ? 'K' + k.k.replace(/^K/, '') + ' hast du selbst geprüft' : 'Haken bei ' + k.k + ' entfernt');
    onDone();
  });
  const vormerken = () => lauf('v', async () => {
    await api(base + '/items/' + item.id + '/vormerken', { method: 'POST', body: { an: true } });
    notify('Nr. ' + nrOf(item.id) + ' ist für den Hauptzweig vorgemerkt'); onDone();
  });
  const passt = () => lauf('p', async () => {
    await api(base + '/items/' + item.id, { method: 'PATCH', body: { status: 'fertig' } });
    notify('Nr. ' + nrOf(item.id) + ' ist fertig'); onDone();
  });

  // Genau ein Hauptknopf, passend zum Zustand: nicht bestätigt heisst Revision, eingespielt heisst Passt,
  // noch nicht vorgemerkt heisst vormerken. «Ungeprüft» blockiert nicht, wird aber als Abzeichen deutlich gezeigt.
  // Alles andere steckt im aufgeklappten Teil.
  let haupt: { t: string; run: () => void; farbe?: string } | null = null;
  if (item.status === 'umgesetzt') {
    if (karte?.urteil === 'FAIL' && onRevision) haupt = { t: 'Revision beschreiben', run: () => onRevision(), farbe: 'var(--warn)' };
    else if (item.eingespielt || item.direkt || item.uebernommen) haupt = { t: 'Passt', run: passt, farbe: 'var(--ok)' };
    else haupt = { t: 'Für den Hauptzweig vormerken', run: vormerken, farbe: 'var(--acc)' };
  }
  const teile = [z.gruen ? z.gruen + ' grün' : '', z.gelb ? z.gelb + ' nur im Diff' : '', z.grau ? z.grau + ' nicht belegt' : '', z.rot ? z.rot + ' nicht erfüllt' : ''].filter(Boolean);

  return (
    <div role="group" aria-label={'Prüfkarte Nr. ' + nrOf(item.id)} onContextMenu={onMenu ? (e) => { e.preventDefault(); e.stopPropagation(); onMenu(e.currentTarget); } : undefined}
      style={css('border:1px solid var(--bd);border-left:3px solid ' + (karte ? (karte.urteil === 'FAIL' ? 'var(--err)' : karte.urteil === 'UNGEPRUEFT' ? 'var(--warn)' : 'var(--ok)') : 'var(--bd)') + ';border-radius:10px;background:var(--pan);padding:7px 9px;display:flex;flex-direction:column;gap:6px')}>
      <div style={css('display:flex;align-items:center;flex-wrap:wrap;gap:4px 7px')}>
        <button onClick={() => setOffen(!offen)} aria-expanded={offen} title={offen ? 'Zuklappen' : 'Aufklappen: Kriterien, Haken und Parkplatz'} style={css(ghost + 'padding:0 4px;font-size:12px')}>{offen ? '▾' : '▸'}</button>
        <span style={css(mono + 'flex:0 0 auto;font-size:11px;font-weight:600;color:var(--mu)')}>Nr. {nrOf(item.id)}</span>
        <span role="button" tabIndex={0} onClick={() => setOffen(true)} onKeyDown={(e) => { if (e.key === 'Enter') setOffen(true); }} style={css('flex:1 1 60px;min-width:60px;font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer')}>{item.titel}</span>
        {karte ? <span style={css(chip(karte.urteil === 'FAIL' ? 'var(--err)' : karte.urteil === 'UNGEPRUEFT' ? 'var(--warn)' : 'var(--ok)'))} title={karte.urteil === 'UNGEPRUEFT' ? 'Niemand hat bisher nachgewiesen, dass die Kriterien wirklich funktionieren. Das Vorhaben ist nicht abgelehnt, gilt aber als ungeprüft.' : ''}>{karte.urteil === 'FAIL' ? 'nicht bestätigt' : karte.urteil === 'UNGEPRUEFT' ? 'ungeprüft' : 'bestätigt'}</span> : <span style={css(chip('var(--mu)'))}>ohne Prüfer</span>}
        {onMenu && <button onClick={(e) => { e.stopPropagation(); onMenu(e.currentTarget); }} aria-haspopup="menu" title="Weitere Aktionen: Revision beschreiben, verwerfen, endgültig löschen" style={css(ghost + 'flex:0 0 auto;padding:0 6px;font-size:13px;line-height:1')}>⋯</button>}
        {teile.map((t) => <span key={t} style={css(small + 'font-size:11px')}>{t}</span>)}
        {karte?.abgeschnitten && <span style={css(chip('var(--warn)'))} title="Der Diff war für den Prüfer gekürzt. Was nicht gezeigt wurde, ist ungeprüft.">Diff gekürzt</span>}
        {/* Einspielen je Vorhaben: nötig für alles, was schon im Hauptzweig liegt (Direktvorhaben aus Chats und vorgemerkte),
            dort gab es bisher nur «Passt». Mitgespielt werden immer alle vorgemerkten Vorhaben zugleich. */}
        {item.status === 'umgesetzt' && !item.eingespielt && (item.uebernommen || item.direkt) && onEinspielen && (
          <button onClick={() => { if (sureEin) { setSureEin(false); onEinspielen(); } else { setSureEin(true); setTimeout(() => setSureEin(false), 4000); } }} disabled={!!busy || !!einspielGrund}
            title={einspielGrund || 'Führt die vorgemerkten Vorhaben in den Hauptzweig zusammen und ersetzt dann die laufende App. Sie startet dabei neu.'}
            style={css(btn + 'flex:0 0 auto;' + (einspielGrund ? 'opacity:.5;cursor:default;' : 'border-color:var(--acc);color:var(--acc)'))}>{busy === 'ein' ? '…' : sureEin ? 'Wirklich einspielen?' : 'Einspielen'}</button>
        )}
        {/* Der Prüfer kann sich irren oder nur den Diff gesehen haben. Dieser Knopf sagt: ein Kriterium ist doch nicht erfüllt. */}
        {item.status === 'umgesetzt' && onRevision && karte?.urteil !== 'FAIL' && (
          <button onClick={() => onRevision()} title="Ein Abnahmekriterium ist doch nicht erfüllt: beschreibe es in der Revision, dann kommt das Vorhaben zurück in die Vorhabenliste."
            style={css(btn + 'flex:0 0 auto;border-color:var(--warn);color:var(--warn)')}>✗ Nicht erfüllt</button>
        )}
        {haupt && <button onClick={haupt.run} disabled={!!busy} title={karte?.urteil === 'FAIL' ? 'Der Prüfer hat Kriterien nicht bestätigt. Beschreibe in der Revision, was fehlt.' : ''} style={css(btn + 'flex:0 0 auto;border-color:' + (haupt.farbe || 'var(--bd)') + ';color:' + (haupt.farbe || 'var(--tx)') + ';font-weight:600' + (haupt.farbe === 'var(--acc)' ? ';background:var(--acc);color:var(--onacc)' : ''))}>{busy ? '…' : haupt.t}</button>}
      </div>

      {offen && (
        <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:7px')}>
          {!ks.length && <div style={css(small + 'font-size:12.5px;line-height:1.5')}>Keine Abnahmekriterien gefunden. Beschreibe im Vorhaben, woran du es erkennen willst.</div>}
          {ks.map((k) => {
            const drin = haken.has(k.k);
            const gr = drin || (k.erfuellt !== false && (k.beleg === 'maschine' || k.beleg === 'browser'));
            return (
              <div key={k.k} style={css('display:flex;flex-direction:column;gap:2px')}>
                <div style={css('display:flex;align-items:flex-start;flex-wrap:wrap;gap:4px 7px')}>
                  <span title={BELEG_TITEL[k.beleg]} style={css(chip(BELEG_FARBE[k.beleg]) + 'flex:0 0 auto')}>{BELEG_NAME[k.beleg]}</span>
                  <span style={css('flex:1 1 120px;min-width:120px;font-size:13px;line-height:1.45;overflow-wrap:anywhere;' + (k.erfuellt === false ? 'color:var(--err)' : gr ? 'color:var(--tx)' : 'color:var(--mu)'))}>{k.erfuellt === false ? '✗ ' : gr ? '✓ ' : '· '}{k.text}</span>
                  <label title="Du hast es selbst angesehen oder ausprobiert. Gilt unabhängig vom Urteil des Prüfers." style={css('flex:0 0 auto;display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--mu);cursor:pointer')}>
                    <input type="checkbox" checked={drin} disabled={!!busy} onChange={(e) => hakenSetzen(k, e.target.checked)} style={css('margin:0')} />selbst geprüft
                  </label>
                  {onRevision && k.erfuellt !== false && (
                    <button onClick={() => onRevision(k.k + ' ist nicht erfüllt: ')} title={'Melden, dass ' + k.k + ' nicht erfüllt ist: öffnet die Revision mit diesem Kriterium im Text'}
                      aria-label={'K' + k.k.replace(/^K/, '') + ' als nicht erfüllt melden'} style={css(ghost + 'flex:0 0 auto;padding:0 4px;color:var(--warn);font-size:12px;line-height:1.2')}>✗</button>
                  )}
                </div>
                {(k.grund || k.fundstelle) && <div style={css('font-size:11.5px;color:var(--mu);line-height:1.45;padding-left:2px')}>{k.grund}{k.fundstelle ? (k.grund ? ' · ' : '') + k.fundstelle : ''}</div>}
              </div>
            );
          })}
          {karte?.abgeschnitten && <div style={css('font-size:11.5px;color:var(--warn);line-height:1.45')}>Der Diff war länger als die Grenze. Der Prüfer hat nur den Anfang gesehen; die nicht gezeigten Teile sind ungeprüft.</div>}
          {!karte && <div style={css(small + 'font-size:11.5px;line-height:1.45')}>Dieses Vorhaben lief ohne Prüfer. Die Punkte oben stammen aus der Beschreibung; ein Test hat sie nicht bestätigt.</div>}
          {item.status !== 'verworfen' && <Parkplatz g={item} base={base} notify={notify} onDone={onDone} einzeln />}
        </div>
      )}
    </div>
  );
}
